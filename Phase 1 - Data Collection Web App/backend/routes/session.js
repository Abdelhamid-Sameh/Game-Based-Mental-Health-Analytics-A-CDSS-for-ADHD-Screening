const express = require("express");
const pool = require("../db");
const {
  sanitizeParticipantInfo,
  sanitizeBoundedInteger,
  sanitizeBinaryInteger,
  sanitizeSessionStartTime,
} = require("../utils/rawLogValidation");

const router = express.Router();

const ALLOWED_PATCH_KEYS = new Set([
  "session_start_time",
  "participant_info",
  "asrs_score",
  "asrs_label",
  "pss10_score",
  "game1_log",
  "game2_log",
  "game3_log",
  "game3_features",
  "game3_meta",
  "game4_log",
  "game4_features",
]);

router.get("/progress", async (req, res) => {
  const token = req.query.token;

  if (!token || typeof token !== "string") {
    return res.status(400).json({ error: "token is required." });
  }

  try {
    const result = await pool.query(
      `SELECT submitted_at, raw_log
       FROM participants
       WHERE session_token = $1
       LIMIT 1`,
      [token],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Session not found." });
    }

    const row = result.rows[0];
    const rawLog = row.raw_log || {};

    const completed_games = [];
    if (rawLog.game1_log) completed_games.push("game1");
    if (rawLog.game2_log) completed_games.push("game2");
    if (rawLog.game3_log) completed_games.push("game3");
    if (rawLog.game4_log) completed_games.push("game4");

    return res.status(200).json({
      submitted: row.submitted_at !== null,
      completed_games,
      raw_log: rawLog,
    });
  } catch (err) {
    console.error("Session progress error:", err.message);
    return res.status(500).json({ error: "Server error. Please try again." });
  }
});

router.post("/partial", async (req, res) => {
  const { token, patch } = req.body;

  if (!token || typeof token !== "string") {
    return res.status(400).json({ error: "token is required." });
  }

  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return res.status(400).json({ error: "patch object is required." });
  }

  const safePatch = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!ALLOWED_PATCH_KEYS.has(key)) continue;
    if (value === undefined) continue;

    if (key === "participant_info") {
      const result = sanitizeParticipantInfo(value);
      if (!result.ok) {
        return res.status(400).json({ error: result.reason });
      }
      safePatch[key] = result.value;
      continue;
    }

    if (key === "asrs_score") {
      const result = sanitizeBoundedInteger(value, 0, 24, "asrs_score");
      if (!result.ok) {
        return res.status(400).json({ error: result.reason });
      }
      safePatch[key] = result.value;
      continue;
    }

    if (key === "asrs_label") {
      const result = sanitizeBinaryInteger(value, "asrs_label");
      if (!result.ok) {
        return res.status(400).json({ error: result.reason });
      }
      safePatch[key] = result.value;
      continue;
    }

    if (key === "pss10_score") {
      const result = sanitizeBoundedInteger(value, 0, 40, "pss10_score");
      if (!result.ok) {
        return res.status(400).json({ error: result.reason });
      }
      safePatch[key] = result.value;
      continue;
    }

    if (key === "session_start_time") {
      const result = sanitizeSessionStartTime(value);
      if (!result.ok) {
        return res.status(400).json({ error: result.reason });
      }
      safePatch[key] = result.value;
      continue;
    }

    safePatch[key] = value;
  }

  if (Object.keys(safePatch).length === 0) {
    return res
      .status(400)
      .json({ error: "No allowed patch keys were provided." });
  }

  try {
    const result = await pool.query(
      `UPDATE participants
       SET raw_log = COALESCE(raw_log, '{}'::jsonb) || $1::jsonb
       WHERE session_token = $2 AND submitted_at IS NULL
       RETURNING id`,
      [safePatch, token],
    );

    if (result.rowCount === 0) {
      return res
        .status(409)
        .json({ error: "Invalid token or session already submitted." });
    }

    return res.status(200).json({ message: "Partial session data saved." });
  } catch (err) {
    console.error("Session partial save error:", err.message);
    return res.status(500).json({ error: "Server error. Please try again." });
  }
});

module.exports = router;
