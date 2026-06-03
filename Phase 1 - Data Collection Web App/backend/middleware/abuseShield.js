const ROUTE_POLICIES = {
  register: {
    failureWindowMs: 10 * 60 * 1000,
    maxFailures: 8,
    blockMs: 15 * 60 * 1000,
  },
  submit: {
    failureWindowMs: 10 * 60 * 1000,
    maxFailures: 10,
    blockMs: 20 * 60 * 1000,
  },
};

const state = new Map();

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim() !== "") {
    return forwarded.split(",")[0].trim();
  }

  return req.ip || "unknown";
}

function keyFor(req, routeName) {
  return `${routeName}:${getClientIp(req)}`;
}

function enforceCooldown(req, res, routeName) {
  const key = keyFor(req, routeName);
  const now = Date.now();
  const existing = state.get(key);

  if (existing && existing.blockedUntil && now < existing.blockedUntil) {
    return res.status(429).json({
      error: "Too many requests. Please try again later.",
    });
  }

  return null;
}

function trackFailure(req, routeName, reason) {
  const policy = ROUTE_POLICIES[routeName];
  if (!policy) return;

  const key = keyFor(req, routeName);
  const now = Date.now();
  const existing = state.get(key);

  if (!existing || now - existing.windowStart > policy.failureWindowMs) {
    state.set(key, {
      failures: 1,
      windowStart: now,
      blockedUntil: 0,
    });
    return;
  }

  existing.failures += 1;
  if (existing.failures >= policy.maxFailures) {
    existing.blockedUntil = now + policy.blockMs;
    console.warn(
      `[abuse-shield] cooldown applied route=${routeName} ip=${getClientIp(req)} reason=${reason || "unknown"}`,
    );
  }
}

function trackSuccess(req, routeName) {
  const key = keyFor(req, routeName);
  state.delete(key);
}

module.exports = {
  enforceCooldown,
  trackFailure,
  trackSuccess,
};
