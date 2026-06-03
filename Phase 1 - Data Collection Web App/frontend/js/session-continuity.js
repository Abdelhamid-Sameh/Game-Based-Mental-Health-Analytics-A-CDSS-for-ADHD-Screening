(function () {
  const STORAGE_KEYS = [
    "session_token",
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
  ];

  const GAME_KEYS = ["game1_log", "game2_log", "game3_log", "game4_log"];

  function toStoredString(key, value) {
    if (value === null || value === undefined) return null;

    if (
      key === "session_start_time" ||
      key === "asrs_score" ||
      key === "asrs_label" ||
      key === "pss10_score"
    ) {
      return String(value);
    }

    if (typeof value === "string") return value;
    return JSON.stringify(value);
  }

  function copyLocalToSession(key) {
    const localVal = localStorage.getItem(key);
    if (localVal !== null && sessionStorage.getItem(key) === null) {
      sessionStorage.setItem(key, localVal);
    }
  }

  function copySessionToLocal(key) {
    const sessionVal = sessionStorage.getItem(key);
    if (sessionVal !== null) {
      localStorage.setItem(key, sessionVal);
    }
  }

  function completedGamesFromStorage() {
    const out = [];
    if (sessionStorage.getItem("game1_log")) out.push("game1");
    if (sessionStorage.getItem("game2_log")) out.push("game2");
    if (sessionStorage.getItem("game3_log")) out.push("game3");
    if (sessionStorage.getItem("game4_log")) out.push("game4");
    return out;
  }

  function hasSurveyData() {
    return (
      sessionStorage.getItem("participant_info") &&
      sessionStorage.getItem("asrs_score") &&
      sessionStorage.getItem("asrs_label") &&
      sessionStorage.getItem("pss10_score")
    );
  }

  function nextPathFromState() {
    if (!hasSurveyData()) return "/survey.html";
    if (!sessionStorage.getItem("game1_log")) return "/game1/index.html";
    if (!sessionStorage.getItem("game2_log")) return "/game2/index.html";
    if (!sessionStorage.getItem("game3_log")) return "/game3/index.html";
    if (!sessionStorage.getItem("game4_log")) return "/game4/index.html";
    return "/results.html";
  }

  function pageGameIndex() {
    const p = window.location.pathname.toLowerCase();
    if (p.includes("/game1/")) return 1;
    if (p.includes("/game2/")) return 2;
    if (p.includes("/game3/")) return 3;
    if (p.includes("/game4/")) return 4;
    return null;
  }

  function renderProgressBanner() {
    const idx = pageGameIndex();
    if (!idx) return;

    const existing = document.getElementById("session-progress-banner");
    if (existing) existing.remove();

    const banner = document.createElement("div");
    banner.id = "session-progress-banner";
    banner.textContent = `Game ${idx} of 4 - you can close and return on this same device/browser.`;
    banner.style.position = "fixed";
    banner.style.right = "12px";
    banner.style.bottom = "12px";
    banner.style.zIndex = "9999";
    banner.style.padding = "8px 12px";
    banner.style.borderRadius = "10px";
    banner.style.background = "rgba(0,0,0,0.75)";
    banner.style.color = "#fff";
    banner.style.fontSize = "12px";
    banner.style.fontFamily = "Arial, sans-serif";
    banner.style.maxWidth = "340px";
    banner.style.lineHeight = "1.4";

    document.body.appendChild(banner);
  }

  async function postPartialPatch(patch) {
    const token =
      sessionStorage.getItem("session_token") ||
      localStorage.getItem("session_token");
    if (!token || typeof BACKEND_URL === "undefined") return false;

    try {
      const res = await fetch(`${BACKEND_URL}/session/partial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, patch }),
      });
      return res.ok;
    } catch (_err) {
      return false;
    }
  }

  async function syncProgressFromBackend() {
    const token =
      localStorage.getItem("session_token") ||
      sessionStorage.getItem("session_token");
    if (!token || typeof BACKEND_URL === "undefined") return null;

    sessionStorage.setItem("session_token", token);
    localStorage.setItem("session_token", token);

    try {
      const res = await fetch(
        `${BACKEND_URL}/session/progress?token=${encodeURIComponent(token)}`,
      );
      if (!res.ok) return null;

      const data = await res.json();
      if (data.submitted) return data;

      const raw = data.raw_log || {};
      for (const key of STORAGE_KEYS) {
        if (raw[key] === undefined) continue;
        const stored = toStoredString(key, raw[key]);
        if (stored === null) continue;
        sessionStorage.setItem(key, stored);
        localStorage.setItem(key, stored);
      }

      return data;
    } catch (_err) {
      return null;
    }
  }

  function restoreFromLocalStorage() {
    for (const key of STORAGE_KEYS) {
      copyLocalToSession(key);
    }
  }

  function mirrorKnownSessionKeysToLocal() {
    for (const key of STORAGE_KEYS) {
      copySessionToLocal(key);
    }
  }

  function clearLocalSessionState() {
    for (const key of STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  }

  async function tryResumeFromIndex() {
    const token = localStorage.getItem("session_token");
    if (!token) return false;

    restoreFromLocalStorage();
    const data = await syncProgressFromBackend();
    if (data && data.submitted) {
      clearLocalSessionState();
      return false;
    }

    const next = nextPathFromState();
    const current = window.location.pathname.toLowerCase();
    if (next && !current.endsWith(next.toLowerCase())) {
      window.location.href = next;
      return true;
    }

    return false;
  }

  async function ensureSessionReady(requiredKeys, fallbackPath) {
    restoreFromLocalStorage();
    await syncProgressFromBackend();

    const missing = requiredKeys.filter((k) => !sessionStorage.getItem(k));
    if (missing.length > 0) {
      window.location.href = fallbackPath;
      return false;
    }

    mirrorKnownSessionKeysToLocal();
    return true;
  }

  function storeSessionToken(token) {
    sessionStorage.setItem("session_token", token);
    localStorage.setItem("session_token", token);
  }

  function setAndMirror(key, value) {
    const stored = toStoredString(key, value);
    if (stored === null) return;
    sessionStorage.setItem(key, stored);
    localStorage.setItem(key, stored);
  }

  function setAndMirrorFromSession(key) {
    copySessionToLocal(key);
  }

  function collectPatch(keys) {
    const patch = {};
    for (const key of keys) {
      const val = sessionStorage.getItem(key);
      if (val === null) continue;

      try {
        patch[key] = JSON.parse(val);
      } catch {
        patch[key] = val;
      }
    }
    return patch;
  }

  window.SC = {
    GAME_KEYS,
    clearLocalSessionState,
    collectPatch,
    completedGamesFromStorage,
    ensureSessionReady,
    hasSurveyData,
    mirrorKnownSessionKeysToLocal,
    nextPathFromState,
    postPartialPatch,
    renderProgressBanner,
    restoreFromLocalStorage,
    setAndMirror,
    setAndMirrorFromSession,
    storeSessionToken,
    syncProgressFromBackend,
    tryResumeFromIndex,
  };
})();
