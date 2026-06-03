const express = require("express");
const pool = require("../db");
const { createRateLimiter } = require("../middleware/rateLimit");
const {
  enforceCooldown,
  trackFailure,
  trackSuccess,
} = require("../middleware/abuseShield");
const {
  sanitizeRawLogMetadata,
  sanitizeFeatureRowMetadata,
  sanitizeSessionDurationSeconds,
  validateFinalRawLogCompleteness,
} = require("../utils/rawLogValidation");

const router = express.Router();

const submitLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 40,
  message: "Too many submit attempts. Please try again later.",
});

const REQUIRED_SERVER_CHECKPOINT_KEYS = [
  "session_start_time",
  "participant_info",
  "asrs_score",
  "asrs_label",
  "pss10_score",
  "game1_log",
  "game2_log",
  "game3_log",
  "game4_log",
];

function logVercelCheckpointAnomaly(req, token, missingKeys) {
  if (process.env.VERCEL !== "1") return;

  const forwarded = req.headers["x-forwarded-for"];
  const clientIp =
    typeof forwarded === "string" && forwarded.trim() !== ""
      ? forwarded.split(",")[0].trim()
      : req.ip || "unknown";
  const ua = String(req.headers["user-agent"] || "unknown");
  const tokenSuffix =
    typeof token === "string" && token.length >= 8 ? token.slice(-8) : "short";

  console.warn(
    `[vercel-checkpoint-anomaly] submit_incomplete_server_progress token_suffix=${tokenSuffix} missing_keys=${missingKeys.join("|")} ip=${clientIp} ua=${ua}`,
  );
}

function stripKeyDeep(value, keyToStrip) {
  if (Array.isArray(value)) {
    return value.map((item) => stripKeyDeep(item, keyToStrip));
  }

  if (value && typeof value === "object") {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (key === keyToStrip) continue;
      out[key] = stripKeyDeep(child, keyToStrip);
    }
    return out;
  }

  return value;
}

router.post("/", submitLimiter, async (req, res) => {
  const blocked = enforceCooldown(req, res, "submit");
  if (blocked) return blocked;

  const { token, feature_row, raw_log, session_duration_seconds } = req.body;

  if (!token || !feature_row || !raw_log) {
    trackFailure(req, "submit", "missing_required_fields");
    return res
      .status(400)
      .json({ error: "token, feature_row, and raw_log are required." });
  }

  if (typeof token !== "string") {
    trackFailure(req, "submit", "invalid_token_type");
    return res.status(400).json({ error: "token must be a string." });
  }

  if (
    !feature_row ||
    typeof feature_row !== "object" ||
    Array.isArray(feature_row)
  ) {
    trackFailure(req, "submit", "invalid_feature_row_type");
    return res
      .status(400)
      .json({ error: "feature_row must be a JSON object." });
  }

  const rawLogResult = sanitizeRawLogMetadata(raw_log);
  if (!rawLogResult.ok) {
    trackFailure(req, "submit", "invalid_raw_log_metadata");
    return res.status(400).json({ error: rawLogResult.reason });
  }

  const featureRowResult = sanitizeFeatureRowMetadata(feature_row);
  if (!featureRowResult.ok) {
    trackFailure(req, "submit", "invalid_feature_row_metadata");
    return res.status(400).json({ error: featureRowResult.reason });
  }

  const completenessResult = validateFinalRawLogCompleteness(
    rawLogResult.value,
  );
  if (!completenessResult.ok) {
    trackFailure(req, "submit", "incomplete_raw_log");
    return res.status(400).json({ error: completenessResult.reason });
  }

  const durationResult = sanitizeSessionDurationSeconds(
    session_duration_seconds,
  );
  if (!durationResult.ok) {
    trackFailure(req, "submit", "invalid_session_duration");
    return res.status(400).json({ error: durationResult.reason });
  }

  try {
    const checkpointResult = await pool.query(
      `SELECT raw_log
       FROM participants
       WHERE session_token = $1 AND submitted_at IS NULL
       LIMIT 1`,
      [token],
    );

    if (checkpointResult.rowCount === 0) {
      trackFailure(req, "submit", "invalid_or_submitted_token");
      return res
        .status(409)
        .json({ error: "Invalid token or data already submitted." });
    }

    const existingRawLog = checkpointResult.rows[0].raw_log || {};
    const missingCheckpointKeys = REQUIRED_SERVER_CHECKPOINT_KEYS.filter(
      (key) => !Object.prototype.hasOwnProperty.call(existingRawLog, key),
    );

    if (missingCheckpointKeys.length > 0) {
      logVercelCheckpointAnomaly(req, token, missingCheckpointKeys);
      trackFailure(req, "submit", "missing_server_checkpoint_keys");
      return res.status(400).json({
        error:
          "Session progress is incomplete on the server. Please continue through the normal game flow.",
      });
    }

    const sanitizedFeatureRow = stripKeyDeep(
      featureRowResult.value,
      "g3_quality_checks",
    );

    const result = await pool.query(
      `UPDATE participants
       SET feature_row = $1, raw_log = $2, session_duration_seconds = $3, submitted_at = NOW()
       WHERE session_token = $4 AND submitted_at IS NULL
       RETURNING id`,
      [sanitizedFeatureRow, rawLogResult.value, durationResult.value, token],
    );

    if (result.rowCount === 0) {
      // Token not found, or already submitted
      trackFailure(req, "submit", "update_no_rows");
      return res
        .status(409)
        .json({ error: "Invalid token or data already submitted." });
    }

    trackSuccess(req, "submit");
    return res.status(200).json({ message: "Data recorded successfully." });
  } catch (err) {
    trackFailure(req, "submit", "server_error");
    console.error("Submit error:", err.message);
    return res.status(500).json({ error: "Server error. Please try again." });
  }
});

module.exports = router;
