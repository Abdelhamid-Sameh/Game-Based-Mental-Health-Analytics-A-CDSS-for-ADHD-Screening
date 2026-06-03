const express = require("express");
const crypto = require("crypto");
const pool = require("../db");
const { createRateLimiter } = require("../middleware/rateLimit");
const {
  enforceCooldown,
  trackFailure,
  trackSuccess,
} = require("../middleware/abuseShield");

const router = express.Router();

const registerLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 20,
  message: "Too many registration attempts. Please try again later.",
});

const VALID_REF_CODES = {
  [process.env.PSYCHIATRIST_REF_CODE]: "adhd_clinical",
};

router.post("/", registerLimiter, async (req, res) => {
  const blocked = enforceCooldown(req, res, "register");
  if (blocked) return blocked;

  const { email, ref } = req.body;

  if (!email || typeof email !== "string" || !email.includes("@")) {
    trackFailure(req, "register", "invalid_email");
    return res.status(400).json({ error: "Valid email required." });
  }

  const cohort =
    ref && typeof ref === "string" && VALID_REF_CODES[ref.trim()]
      ? VALID_REF_CODES[ref.trim()]
      : "general";

  const emailHash = crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");

  const userAgent = req.headers["user-agent"] || "";
  const platform = /android|iphone|ipad|mobile/i.test(userAgent)
    ? "mobile"
    : "desktop";

  try {
    // Check if this email hash already exists
    const existing = await pool.query(
      "SELECT submitted_at FROM participants WHERE email_hash = $1",
      [emailHash],
    );

    if (existing.rowCount > 0) {
      if (existing.rows[0].submitted_at !== null) {
        // Completed session — permanent lock
        return res.status(409).json({
          error:
            "You have already participated. Each email address may only be used once.",
        });
      }
      // Incomplete session (tab was closed before finishing) — delete stale row and allow re-registration
      await pool.query("DELETE FROM participants WHERE email_hash = $1", [
        emailHash,
      ]);
    }

    const sessionToken = crypto.randomUUID();
    await pool.query(
      "INSERT INTO participants (email_hash, session_token, user_agent, platform, cohort) VALUES ($1, $2, $3, $4, $5)",
      [emailHash, sessionToken, userAgent, platform, cohort],
    );
    trackSuccess(req, "register");
    return res.status(201).json({ token: sessionToken });
  } catch (err) {
    trackFailure(req, "register", "server_error");
    console.error("Register error:", err.message);
    return res.status(500).json({ error: "Server error. Please try again." });
  }
});

module.exports = router;
