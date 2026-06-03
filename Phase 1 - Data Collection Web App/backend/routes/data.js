const express = require('express');
const pool = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
  if (req.query.password !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }

  try {
    const result = await pool.query(
      `SELECT feature_row, submitted_at, platform, session_duration_seconds, user_agent, cohort
       FROM participants
       WHERE submitted_at IS NOT NULL
       ORDER BY submitted_at ASC`
    );

    if (result.rows.length === 0) {
      return res.status(200).send('No submissions yet.\n');
    }

    // Collect all unique keys from all feature_rows to build CSV header
    const allKeys = new Set();
    result.rows.forEach(row => {
      Object.keys(row.feature_row || {}).forEach(k => allKeys.add(k));
    });
    const keys = [...allKeys];

    const csvEscape = v => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = ['submitted_at', 'cohort', 'platform', 'session_duration_seconds', 'user_agent', ...keys].join(',');
    const lines = result.rows.map(row => {
      const fr = row.feature_row || {};
      const values = [
        row.submitted_at.toISOString(),
        csvEscape(row.cohort || 'general'),
        csvEscape(row.platform),
        row.session_duration_seconds !== null && row.session_duration_seconds !== undefined
          ? row.session_duration_seconds : '',
        csvEscape(row.user_agent),
        ...keys.map(k => csvEscape(fr[k])),
      ];
      return values.join(',');
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="participants.csv"');
    return res.status(200).send([header, ...lines].join('\n') + '\n');
  } catch (err) {
    console.error('Data export error:', err.message);
    return res.status(500).json({ error: 'Server error.' });
  }
});

module.exports = router;
