const DEFAULT_BLOCKED_UA_SUBSTRINGS = [
  "windowspowershell",
  "powershell",
  "postmanruntime",
  "insomnia",
  "curl/",
  "wget/",
  "python-requests",
  "httpie",
];

function blockedSubstringsFromEnv() {
  const raw = process.env.BLOCKED_UA_SUBSTRINGS;
  if (!raw || typeof raw !== "string") {
    return DEFAULT_BLOCKED_UA_SUBSTRINGS;
  }

  const parsed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return parsed.length > 0 ? parsed : DEFAULT_BLOCKED_UA_SUBSTRINGS;
}

function createUserAgentGuard() {
  const blocked = blockedSubstringsFromEnv();

  return function userAgentGuard(req, res, next) {
    const ua = String(req.headers["user-agent"] || "").toLowerCase();

    for (const marker of blocked) {
      if (ua.includes(marker)) {
        console.warn(
          `[ua-guard] blocked request ip=${req.ip || "unknown"} marker=${marker}`,
        );
        return res.status(403).json({
          error: "Request could not be processed.",
        });
      }
    }

    return next();
  };
}

module.exports = { createUserAgentGuard };
