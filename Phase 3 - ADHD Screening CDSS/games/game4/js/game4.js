// ── Audio engine ────────────────────────────────────────────
let _audioCtx = null;

function audioCtx() {
  if (!_audioCtx) {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (_audioCtx.state === "suspended") _audioCtx.resume();
  return _audioCtx;
}

// Digit → piano note frequency (C4 … E5, pentatonic-ish spread)
const DIGIT_FREQS = {
  0: 261.63,
  1: 293.66,
  2: 329.63,
  3: 369.99,
  4: 415.3,
  5: 440.0,
  6: 493.88,
  7: 523.25,
  8: 587.33,
  9: 659.25,
};

function playNote(
  freq,
  { type = "sine", gain = 0.32, attack = 0.008, decay = 0.55, t } = {},
) {
  const ctx = audioCtx();
  const when = t ?? ctx.currentTime;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  // Slight harmonic mix for piano timbre
  const osc2 = ctx.createOscillator();
  const amp2 = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(gain, when + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + decay + 0.05);

  osc2.type = "triangle";
  osc2.frequency.setValueAtTime(freq * 2, when);
  amp2.gain.setValueAtTime(0, when);
  amp2.gain.linearRampToValueAtTime(gain * 0.18, when + attack);
  amp2.gain.exponentialRampToValueAtTime(0.0001, when + decay * 0.6);
  osc2.connect(amp2);
  amp2.connect(ctx.destination);
  osc2.start(when);
  osc2.stop(when + decay * 0.6 + 0.05);
}

/** Short percussive click for response key presses */
function playTapSound() {
  const ctx = audioCtx();
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(900, t);
  osc.frequency.exponentialRampToValueAtTime(300, t + 0.06);
  amp.gain.setValueAtTime(0.22, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}

/** Piano tone for each digit tile lighting up */
function playTileSound(digit) {
  const freq = DIGIT_FREQS[digit] ?? 440;
  playNote(freq, { gain: 0.3, attack: 0.006, decay: 0.5 });
}

/** Ascending arpeggio: C–E–G–C5 */
function playTransitionJingle() {
  return new Promise((resolve) => {
    const ctx = audioCtx();
    const notes = [261.63, 329.63, 392.0, 523.25];
    const step = 0.2;
    notes.forEach((freq, i) => {
      playNote(freq, {
        gain: 0.28,
        attack: 0.01,
        decay: 0.3,
        t: ctx.currentTime + i * step,
      });
    });
    setTimeout(resolve, (notes.length * step + 0.35) * 1000);
  });
}

/** Short triumphant fanfare: G–C5–E5 → C5+E5+G5 chord */
function playCompletionFanfare() {
  return new Promise((resolve) => {
    const ctx = audioCtx();
    const now = ctx.currentTime;
    const melody = [
      { freq: 392.0, t: 0.0, decay: 0.25 },
      { freq: 523.25, t: 0.22, decay: 0.25 },
      { freq: 659.25, t: 0.44, decay: 0.25 },
    ];
    const chord = [523.25, 659.25, 783.99]; // C5 E5 G5
    melody.forEach(({ freq, t, decay }) =>
      playNote(freq, { gain: 0.28, attack: 0.01, decay, t: now + t }),
    );
    chord.forEach((freq) =>
      playNote(freq, { gain: 0.22, attack: 0.015, decay: 0.8, t: now + 0.68 }),
    );
    setTimeout(resolve, 1600);
  });
}

// ── Storage key ──────────────────────────────────────────────
const STORAGE_KEY = "g4_session_state";
const THEME_STORAGE_KEY = "g4_theme";
const PAGE = document.body?.dataset.page ?? "intro";
const DIGIT_INTERVAL_MS = 1200;
const FIXATION_MS = 300;
const DIGIT_SHOW_MS = Math.max(100, DIGIT_INTERVAL_MS - FIXATION_MS);
const START_DELAY_MS = 650;
const PHASE_CONFIG = {
  forward: { maxSpan: 9, nextPage: "backward.html", title: "Forward Recall" },
  backward: { maxSpan: 8, nextPage: "results.html", title: "Backward Recall" },
};

const EXPLAINED_DEMO = {
  forward: {
    sequence: [4, 1, 7],
    explanation:
      "Forward means same order: copy the sequence exactly as shown from left to right.",
  },
  backward: {
    sequence: [6, 2, 9],
    explanation:
      "Backward means reverse order: start from the last tile and move back to the first.",
  },
};

let state = loadState();
const elements = {};
const runtime = {
  startTrialId: null,
  revealToken: 0,
  persistState: true,
};

function now() {
  return Date.now();
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function generateSessionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return String(now());
}

function generateDigit() {
  return Math.floor(Math.random() * 10);
}

function generateSequence(length) {
  const sequence = [];
  for (let index = 0; index < length; index += 1) {
    let nextDigit = generateDigit();
    while (index > 0 && nextDigit === sequence[index - 1]) {
      nextDigit = generateDigit();
    }
    sequence.push(nextDigit);
  }
  return sequence;
}

function saveState() {
  if (state && runtime.persistState) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}

function loadState() {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function clearState() {
  sessionStorage.removeItem(STORAGE_KEY);
}

function makeFreshState() {
  const startedAt = now();
  return {
    sessionId: generateSessionId(),
    startedAt,
    phase: "forward",
    phaseStatus: "idle",
    phaseStartedAt: startedAt,
    currentSpan: 3,
    trialNumberInSpan: 1,
    currentSequence: [],
    revealIndex: 0,
    displayDigit: "",
    responseDigits: [],
    responseStartedAt: null,
    trialStartedAt: null,
    currentTrialSubmitted: false,
    inPractice: false,
    practiceDone: {
      forward: false,
      backward: false,
    },
    trialLog: [],
    eventLog: [],
    result: null,
  };
}

function resetRuntime() {
  if (runtime.startTrialId) {
    clearTimeout(runtime.startTrialId);
    runtime.startTrialId = null;
  }
  runtime.revealToken += 1;
}

function logEvent(eventType, payload = {}) {
  if (!state) return;
  state.eventLog.push({ event_type: eventType, timestamp: now(), ...payload });
  saveState();
}

function phaseConfig(phase) {
  return PHASE_CONFIG[phase];
}

function expectedResponse(sequence, phase) {
  return phase === "backward" ? clone(sequence).reverse() : clone(sequence);
}

async function flushGame4Checkpoint() {
  if (!window.SC) return false;

  try {
    const patch = SC.collectPatch(["game4_features", "game4_log"]);
    if (!patch.game4_log) return false;

    const postPromise = SC.postPartialPatch(patch);
    const timeoutPromise = new Promise((resolve) => {
      window.setTimeout(() => resolve(false), 1200);
    });

    return await Promise.race([postPromise, timeoutPromise]);
  } catch {
    return false;
  }
}

async function persistAndExitGame4() {
  if (state) {
    const features =
      state.result?.features ?? calculateFeatures(state.trialLog);
    sessionStorage.setItem("game4_features", JSON.stringify(features));
    sessionStorage.setItem(
      "game4_log",
      JSON.stringify({ trials: state.trialLog, events: state.eventLog }),
    );
    if (window.SC) {
      SC.setAndMirrorFromSession("game4_features");
      SC.setAndMirrorFromSession("game4_log");
      await flushGame4Checkpoint();
    }
  }
  clearState();
  window.location.href = "/session-complete";
}

function routeTo(page) {
  window.location.href = page;
}

function shouldRedirectIntro() {
  if (!state) return false;
  if (state.phase === "forward") {
    routeTo("forward.html");
    return true;
  }
  if (state.phase === "backward_pending") {
    routeTo("transition.html");
    return true;
  }
  if (state.phase === "backward") {
    routeTo("backward.html");
    return true;
  }
  if (state.phase === "done") {
    persistAndExitGame4();
    return true;
  }
  return false;
}

function shouldRedirectPhase(pagePhase) {
  if (!state) {
    routeTo("index.html");
    return true;
  }
  if (state.phase === "backward_pending") {
    routeTo("transition.html");
    return true;
  }
  if (state.phase === "done") {
    persistAndExitGame4();
    return true;
  }
  if (state.phase !== pagePhase) {
    routeTo(state.phase === "backward" ? "backward.html" : "forward.html");
    return true;
  }
  return false;
}

function startSession() {
  state = makeFreshState();
  saveState();
  routeTo("forward.html");
}

function sleep(ms) {
  return new Promise((resolve) => {
    runtime.startTrialId = window.setTimeout(resolve, ms);
  });
}

function setIntroListeners() {
  const startBtn = document.getElementById("startBtn");
  if (startBtn) {
    startBtn.addEventListener("click", startSession);
  }
}

function applyTheme(theme) {
  if (theme === "light") {
    document.body.classList.add("light-theme");
  } else {
    document.body.classList.remove("light-theme");
  }
}

function getSavedTheme() {
  return localStorage.getItem(THEME_STORAGE_KEY) || "dark";
}

function setTheme(theme) {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  applyTheme(theme);
  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.textContent = theme === "light" ? "Dark Theme" : "Light Theme";
  }
}

function initThemeToggle() {
  applyTheme(getSavedTheme());
  const btn = document.createElement("button");
  btn.id = "themeToggleBtn";
  btn.type = "button";
  btn.className = "theme-toggle-btn";
  btn.textContent = getSavedTheme() === "light" ? "Dark Theme" : "Light Theme";
  btn.addEventListener("click", () => {
    const next = getSavedTheme() === "light" ? "dark" : "light";
    setTheme(next);
  });
  document.body.appendChild(btn);
}

function startBackwardPhase() {
  if (!state || state.phase !== "backward_pending") {
    routeTo("index.html");
    return;
  }

  state.phase = "backward";
  state.phaseStatus = "idle";
  state.phaseStartedAt = now();
  state.currentSpan = 3;
  state.trialNumberInSpan = 1;
  state.currentSequence = [];
  state.revealIndex = 0;
  state.displayDigit = "";
  state.responseDigits = [];
  state.responseStartedAt = null;
  state.currentTrialSubmitted = false;
  state.inPractice = false;
  saveState();
  routeTo("backward.html");
}

function initTransitionPage() {
  if (!state) {
    routeTo("index.html");
    return;
  }
  if (state.phase === "forward") {
    routeTo("forward.html");
    return;
  }
  if (state.phase === "backward") {
    routeTo("backward.html");
    return;
  }
  if (state.phase === "done") {
    persistAndExitGame4();
    return;
  }

  const startBackwardBtn = document.getElementById("startBackwardBtn");
  if (startBackwardBtn) {
    startBackwardBtn.addEventListener("click", startBackwardPhase);
  }
}

function bindPhaseElements() {
  elements.phaseLabel = document.getElementById("phaseLabel");
  elements.spanChip = document.getElementById("spanChip");
  elements.trialChip = document.getElementById("trialChip");
  elements.sequencePanel = document.getElementById("sequencePanel");
  elements.sequenceLabel = document.getElementById("sequenceLabel");
  elements.sequenceDisplay = document.getElementById("sequenceDisplay");
  elements.sequenceSubtext = document.getElementById("sequenceSubtext");
  elements.explainPanel = document.getElementById("explainPanel");
  elements.explainTitle = document.getElementById("explainTitle");
  elements.demoShownTiles = document.getElementById("demoShownTiles");
  elements.demoAnswerTiles = document.getElementById("demoAnswerTiles");
  elements.demoExplanation = document.getElementById("demoExplanation");
  elements.explainContinueBtn = document.getElementById("explainContinueBtn");
  elements.responsePanel = document.getElementById("responsePanel");
  elements.responseCounter = document.getElementById("responseCounter");
  elements.responseDisplay = document.getElementById("responseDisplay");
  elements.practiceFeedback = document.getElementById("practiceFeedback");
  elements.retryPracticeBtn = document.getElementById("retryPracticeBtn");
  elements.keypad = document.getElementById("keypad");
  elements.backspaceBtn = document.getElementById("backspaceBtn");
  elements.clearBtn = document.getElementById("clearBtn");
  elements.submitBtn = document.getElementById("submitBtn");
}

function clearPracticeFeedback() {
  if (!elements.practiceFeedback) return;
  elements.practiceFeedback.hidden = true;
  elements.practiceFeedback.textContent = "";
  elements.practiceFeedback.classList.remove("practice-feedback--error");
}

function showPracticeError(message) {
  if (!elements.practiceFeedback) return;
  elements.practiceFeedback.textContent = message;
  elements.practiceFeedback.hidden = false;
  elements.practiceFeedback.classList.add("practice-feedback--error");
}

function retryPracticeTrial() {
  if (!state || (state.phase !== "forward" && state.phase !== "backward"))
    return;
  state.phaseStatus = "idle";
  state.currentTrialSubmitted = false;
  state.responseDigits = [];
  state.responseStartedAt = null;
  state.currentSequence = [];
  state.displayDigit = "";
  saveState();
  renderPhasePage();
  runtime.startTrialId = window.setTimeout(beginTrial, 300);
}

function bindResultsElements() {
  elements.phaseLabel = document.getElementById("phaseLabel");
  elements.forwardMax = document.getElementById("forwardMax");
  elements.backwardMax = document.getElementById("backwardMax");
  elements.spanRatio = document.getElementById("spanRatio");
  elements.dsbPerseverationCount = document.getElementById(
    "dsbPerseverationCount",
  );
  elements.rawScore = document.getElementById("rawScore");
  elements.resultsGrid = document.getElementById("resultsGrid");
  elements.trialLogOutput = document.getElementById("trialLogOutput");
  elements.eventLogOutput = document.getElementById("eventLogOutput");
  elements.copyFeaturesBtn = document.getElementById("copyFeaturesBtn");
  elements.copyLogBtn = document.getElementById("copyLogBtn");
  elements.restartBtn = document.getElementById("restartBtn");
}

function renderDigitResponse() {
  if (!elements.responseDisplay) return;
  if (!state?.responseDigits?.length) {
    elements.responseDisplay.textContent = "_";
    return;
  }

  // Keep typed digits on a single line to avoid layout stretch.
  elements.responseDisplay.textContent = state.responseDigits.join(" ");
}

function renderDemoTiles(container, digits) {
  if (!container) return;
  container.innerHTML = "";
  digits.forEach((digit) => {
    const tile = document.createElement("span");
    tile.className = "demo-tile";
    tile.textContent = String(digit);
    container.appendChild(tile);
  });
}

function renderPhasePage() {
  if (!state) return;

  const currentPhase = state.phase;
  const config = phaseConfig(currentPhase);
  if (!config) return;

  if (elements.phaseLabel) {
    elements.phaseLabel.textContent = config.title;
  }
  if (elements.spanChip) {
    const displayedSpan = state.inPractice ? 3 : state.currentSpan;
    elements.spanChip.textContent = `Digit count: ${displayedSpan}`;
  }
  if (elements.trialChip) {
    elements.trialChip.textContent = state.inPractice
      ? "Practice"
      : `Trial ${state.trialNumberInSpan} / 2`;
  }
  if (elements.sequenceLabel) {
    elements.sequenceLabel.textContent =
      currentPhase === "forward" ? "Forward stream" : "Backward stream";
  }
  if (elements.sequenceDisplay) {
    const el = elements.sequenceDisplay;
    if (state.phaseStatus === "showing") {
      const isBeat = state.displayDigit === "...";
      if (isBeat) {
        el.textContent = "";
        el.classList.remove("tile--lit");
        // Force reflow so the animation restarts each beat
        void el.offsetWidth;
        el.classList.add("tile--beat");
      } else {
        el.textContent = String(state.displayDigit ?? "");
        el.classList.remove("tile--beat");
        void el.offsetWidth;
        el.classList.add("tile--lit");
      }
    } else if (state.phaseStatus === "answering") {
      el.textContent = "";
      el.classList.remove("tile--lit", "tile--beat");
    } else {
      el.textContent = "";
      el.classList.remove("tile--lit", "tile--beat");
    }
  }
  if (elements.sequenceSubtext) {
    elements.sequenceSubtext.textContent =
      state.phaseStatus === "answering" && state.inPractice
        ? "Practice trial: the correct answer is prefilled. You can edit it before submitting."
        : "";
  }
  if (elements.retryPracticeBtn) {
    elements.retryPracticeBtn.hidden = state.phaseStatus !== "practice_error";
  }
  if (elements.explainPanel) {
    elements.explainPanel.hidden = true;
  }
  if (elements.explainTitle) {
    elements.explainTitle.textContent =
      currentPhase === "forward" ? "Forward demo" : "Backward demo";
  }
  if (state.phaseStatus === "explained_demo") {
    const shown = clone(state.currentSequence || []);
    renderDemoTiles(elements.demoShownTiles, shown);
    renderDemoTiles(
      elements.demoAnswerTiles,
      expectedResponse(shown, currentPhase),
    );
    if (elements.demoExplanation) {
      elements.demoExplanation.textContent =
        EXPLAINED_DEMO[currentPhase]?.explanation || "";
    }
  }
  if (elements.sequencePanel) {
    elements.sequencePanel.hidden = state.phaseStatus === "answering";
  }
  if (elements.responsePanel) {
    elements.responsePanel.hidden =
      state.phaseStatus !== "answering" &&
      state.phaseStatus !== "practice_error";
  }
  if (elements.responseCounter) {
    elements.responseCounter.textContent = `${state.responseDigits.length} digit${state.responseDigits.length === 1 ? "" : "s"}`;
  }
  renderDigitResponse();
  if (elements.backspaceBtn) {
    elements.backspaceBtn.disabled =
      state.phaseStatus !== "answering" || !state.responseDigits.length;
  }
  if (elements.clearBtn) {
    elements.clearBtn.disabled =
      state.phaseStatus !== "answering" || !state.responseDigits.length;
  }
  if (elements.submitBtn) {
    elements.submitBtn.disabled =
      state.phaseStatus !== "answering" || !state.responseDigits.length;
  }
}

function renderResultsPage() {
  if (!state) return;

  const features = state.result?.features ?? calculateFeatures(state.trialLog);
  if (elements.phaseLabel) {
    elements.phaseLabel.textContent = "Complete";
  }
  if (elements.forwardMax) {
    elements.forwardMax.textContent = String(features.g4_forward_span_max);
  }
  if (elements.backwardMax) {
    elements.backwardMax.textContent = String(features.g4_backward_span_max);
  }
  if (elements.spanRatio) {
    elements.spanRatio.textContent = features.g4_span_ratio.toFixed(2);
  }
  if (elements.rawScore) {
    elements.rawScore.textContent = String(features.g4_total_raw_score);
  }

  const cards = [
    {
      label: "Forward span max",
      value: features.g4_forward_span_max,
      note: "Longest correctly recalled forward sequence.",
    },
    {
      label: "Backward span max",
      value: features.g4_backward_span_max,
      note: "Longest correctly recalled backward sequence.",
    },
    {
      label: "Span ratio",
      value: features.g4_span_ratio.toFixed(2),
      note: "Backward span divided by forward span.",
    },
    {
      label: "Total raw score",
      value: features.g4_total_raw_score,
      note: "Number of correct trials across both phases.",
    },
  ];

  if (elements.resultsGrid) {
    elements.resultsGrid.innerHTML = "";
    cards.forEach((card) => {
      const article = document.createElement("article");
      article.className = "result-item";
      article.innerHTML = `
        <span class="result-label">${card.label}</span>
        <div class="result-value">${card.value}</div>
        <p class="result-note">${card.note}</p>
      `;
      elements.resultsGrid.appendChild(article);
    });
  }

  if (elements.trialLogOutput) {
    elements.trialLogOutput.textContent = JSON.stringify(
      state.trialLog,
      null,
      2,
    );
  }
  if (elements.eventLogOutput) {
    elements.eventLogOutput.textContent = JSON.stringify(
      state.eventLog,
      null,
      2,
    );
  }
}

function createKeypad() {
  if (!elements.keypad) return;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  elements.keypad.innerHTML = "";

  digits.forEach((digit) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "key-btn";
    button.textContent = String(digit);
    button.addEventListener("click", () => {
      playTapSound();
      pushDigit(digit);
    });
    elements.keypad.appendChild(button);
  });

  const leftSpacer = document.createElement("div");
  leftSpacer.className = "keypad-spacer";
  leftSpacer.setAttribute("aria-hidden", "true");

  const zeroButton = document.createElement("button");
  zeroButton.type = "button";
  zeroButton.className = "key-btn";
  zeroButton.textContent = "0";
  zeroButton.addEventListener("click", () => {
    playTapSound();
    pushDigit(0);
  });

  const rightSpacer = document.createElement("div");
  rightSpacer.className = "keypad-spacer";
  rightSpacer.setAttribute("aria-hidden", "true");

  elements.keypad.appendChild(leftSpacer);
  elements.keypad.appendChild(zeroButton);
  elements.keypad.appendChild(rightSpacer);
}

function startPhasePage(phaseName) {
  if (!state) {
    routeTo("index.html");
    return;
  }

  if (shouldRedirectPhase(phaseName)) return;

  bindPhaseElements();
  createKeypad();

  if (elements.submitBtn) {
    elements.submitBtn.addEventListener("click", () => {
      playTapSound();
      submitResponse();
    });
  }
  if (elements.backspaceBtn) {
    elements.backspaceBtn.addEventListener("click", () => {
      playTapSound();
      backspace();
    });
  }
  if (elements.clearBtn) {
    elements.clearBtn.addEventListener("click", () => {
      playTapSound();
      clearResponse();
    });
  }

  window.addEventListener("keydown", handlePhaseKeydown);

  renderPhasePage();

  if (state.phaseStatus === "idle") {
    runtime.startTrialId = window.setTimeout(beginTrial, START_DELAY_MS);
  } else if (state.phaseStatus === "showing") {
    resumeRevealLoop();
  }
}

function beginTrial() {
  if (!state || state.phase === "done") return;

  clearPracticeFeedback();

  state.inPractice = !state.practiceDone[state.phase];
  const spanLength = state.inPractice ? 3 : state.currentSpan;
  state.phaseStatus = "showing";
  state.currentTrialSubmitted = false;
  if (state.inPractice) {
    const demoSequence = EXPLAINED_DEMO[state.phase]?.sequence;
    state.currentSequence = demoSequence
      ? clone(demoSequence)
      : generateSequence(spanLength);
  } else {
    state.currentSequence = generateSequence(spanLength);
  }
  state.revealIndex = 0;
  state.displayDigit = state.currentSequence[0] ?? "";
  state.responseDigits = [];
  state.responseStartedAt = null;
  state.trialStartedAt = now();
  logEvent("trial_start", {
    phase: state.phase,
    span_length: spanLength,
    trial_number: state.trialNumberInSpan,
    is_practice: state.inPractice,
    sequence_shown: clone(state.currentSequence),
  });
  saveState();
  renderPhasePage();
  resumeRevealLoop();
}

function resumeRevealLoop() {
  if (!state || state.phaseStatus !== "showing") return;
  const token = ++runtime.revealToken;

  (async () => {
    while (
      state &&
      state.phaseStatus === "showing" &&
      state.revealIndex < state.currentSequence.length
    ) {
      if (token !== runtime.revealToken) return;

      state.displayDigit = state.currentSequence[state.revealIndex];
      playTileSound(state.displayDigit);
      logEvent("digit_shown", {
        phase: state.phase,
        index: state.revealIndex,
        digit: state.displayDigit,
        span_length: state.inPractice ? 3 : state.currentSpan,
        trial_number: state.trialNumberInSpan,
        is_practice: state.inPractice,
      });
      saveState();
      renderPhasePage();

      await sleep(DIGIT_SHOW_MS);
      if (!state || token !== runtime.revealToken) return;

      if (state.revealIndex < state.currentSequence.length - 1) {
        state.displayDigit = "...";
        logEvent("fixation_cross", {
          phase: state.phase,
          index_after_digit: state.revealIndex,
          span_length: state.inPractice ? 3 : state.currentSpan,
          trial_number: state.trialNumberInSpan,
          duration_ms: FIXATION_MS,
          is_practice: state.inPractice,
        });
        saveState();
        renderPhasePage();
        await sleep(FIXATION_MS);
        if (!state || token !== runtime.revealToken) return;
      }

      state.revealIndex += 1;
      saveState();
    }

    if (
      !state ||
      token !== runtime.revealToken ||
      state.phaseStatus !== "showing"
    )
      return;
    openAnswerPhase();
  })();
}

function openAnswerPhase() {
  if (!state || state.phaseStatus !== "showing") return;
  state.phaseStatus = "answering";
  state.displayDigit = "";
  state.responseDigits = state.inPractice
    ? expectedResponse(state.currentSequence, state.phase)
    : [];
  state.responseStartedAt = now();
  logEvent("response_open", {
    phase: state.phase,
    span_length: state.inPractice ? 3 : state.currentSpan,
    trial_number: state.trialNumberInSpan,
    is_practice: state.inPractice,
  });
  saveState();
  renderPhasePage();
}

function pushDigit(digit) {
  if (
    !state ||
    state.phaseStatus !== "answering" ||
    state.currentTrialSubmitted
  )
    return;
  if (state.responseDigits.length >= 10) return;
  state.responseDigits.push(digit);
  logEvent("digit_input", {
    phase: state.phase,
    digit,
    response_so_far: clone(state.responseDigits),
    span_length: state.inPractice ? 3 : state.currentSpan,
    trial_number: state.trialNumberInSpan,
    is_practice: state.inPractice,
  });
  saveState();
  renderPhasePage();
}

function backspace() {
  if (
    !state ||
    state.phaseStatus !== "answering" ||
    !state.responseDigits.length
  )
    return;
  state.responseDigits.pop();
  logEvent("response_edit", {
    action: "backspace",
    phase: state.phase,
    response_so_far: clone(state.responseDigits),
  });
  saveState();
  renderPhasePage();
}

function clearResponse() {
  if (
    !state ||
    state.phaseStatus !== "answering" ||
    !state.responseDigits.length
  )
    return;
  state.responseDigits = [];
  logEvent("response_edit", {
    action: "clear",
    phase: state.phase,
  });
  saveState();
  renderPhasePage();
}

function finalizeIncompleteTrial(reason) {
  if (!state || state.currentTrialSubmitted || !state.currentSequence.length)
    return;

  const spanLength = state.inPractice ? 3 : state.currentSpan;

  state.trialLog.push({
    phase: state.phase,
    span_length: spanLength,
    trial_number: state.trialNumberInSpan,
    sequence_shown: clone(state.currentSequence),
    response_given: clone(state.responseDigits),
    correct: false,
    response_time_ms: state.responseStartedAt
      ? Math.max(0, now() - state.responseStartedAt)
      : null,
    incomplete: true,
    reason,
    is_practice: state.inPractice,
  });

  logEvent("trial_timeout", {
    phase: state.phase,
    span_length: spanLength,
    trial_number: state.trialNumberInSpan,
    reason,
    response_given: clone(state.responseDigits),
    is_practice: state.inPractice,
  });

  state.currentTrialSubmitted = true;
  saveState();
}

function submitResponse() {
  if (
    !state ||
    state.phaseStatus !== "answering" ||
    state.currentTrialSubmitted
  )
    return;

  const sequence = clone(state.currentSequence);
  const response = clone(state.responseDigits);
  const spanLength = state.inPractice ? 3 : state.currentSpan;
  const isPractice = state.inPractice;
  const expected = expectedResponse(sequence, state.phase);
  const correct =
    response.length === expected.length &&
    response.every((value, index) => value === expected[index]);
  const responseTimeMs = state.responseStartedAt
    ? Math.max(0, now() - state.responseStartedAt)
    : null;

  state.trialLog.push({
    phase: state.phase,
    span_length: spanLength,
    trial_number: state.trialNumberInSpan,
    sequence_shown: sequence,
    response_given: response,
    correct,
    response_time_ms: responseTimeMs,
    is_practice: isPractice,
  });

  logEvent("trial_submit", {
    phase: state.phase,
    span_length: spanLength,
    trial_number: state.trialNumberInSpan,
    correct,
    response_time_ms: responseTimeMs,
    response_given: response,
    expected_response: expected,
    is_practice: isPractice,
  });

  state.currentTrialSubmitted = true;
  state.phaseStatus = "idle";
  state.responseDigits = [];
  state.responseStartedAt = null;
  state.currentSequence = [];
  state.displayDigit = "";
  saveState();

  if (isPractice) {
    if (!correct) {
      // Keep participant in practice until they retry correctly.
      state.practiceDone[state.phase] = false;
      state.inPractice = true;
      state.phaseStatus = "practice_error";
      state.currentTrialSubmitted = true;
      saveState();
      showPracticeError(
        "Practice answer is incorrect. Please follow the shown rule and press 'Try Practice Again'.",
      );
      renderPhasePage();
      return;
    }

    state.practiceDone[state.phase] = true;
    state.inPractice = false;
    state.currentSpan = 3;
    state.trialNumberInSpan = 1;
    saveState();
    renderPhasePage();
    runtime.startTrialId = window.setTimeout(beginTrial, 350);
    return;
  }

  const phaseTrials = state.trialLog.filter(
    (trial) =>
      trial.phase === state.phase &&
      !trial.is_practice &&
      trial.span_length === state.currentSpan,
  );
  const failedBothAtSpan =
    phaseTrials.length >= 2 && phaseTrials.every((trial) => !trial.correct);
  const config = phaseConfig(state.phase);

  if (state.trialNumberInSpan < 2 && !failedBothAtSpan) {
    state.trialNumberInSpan += 1;
    saveState();
    renderPhasePage();
    runtime.startTrialId = window.setTimeout(beginTrial, 350);
    return;
  }

  if (state.currentSpan >= config.maxSpan || failedBothAtSpan) {
    completePhase(failedBothAtSpan ? "failed_both_trials" : "max_span_reached");
    return;
  }

  state.currentSpan += 1;
  state.trialNumberInSpan = 1;
  saveState();
  renderPhasePage();
  runtime.startTrialId = window.setTimeout(beginTrial, 350);
}

function calculateFeatures(trials) {
  const forwardCorrect = trials
    .filter(
      (trial) =>
        trial.phase === "forward" && trial.correct && !trial.is_practice,
    )
    .map((trial) => trial.span_length);
  const backwardCorrect = trials
    .filter(
      (trial) =>
        trial.phase === "backward" && trial.correct && !trial.is_practice,
    )
    .map((trial) => trial.span_length);
  const forwardMax = forwardCorrect.length ? Math.max(...forwardCorrect) : 0;
  const backwardMax = backwardCorrect.length ? Math.max(...backwardCorrect) : 0;
  const dsbPerseverationCount = trials.filter((trial) => {
    if (trial.phase !== "backward" || trial.is_practice) return false;
    if (
      !Array.isArray(trial.sequence_shown) ||
      !Array.isArray(trial.response_given)
    )
      return false;
    if (trial.sequence_shown.length !== trial.response_given.length)
      return false;

    return trial.sequence_shown.every(
      (digit, index) => trial.response_given[index] === digit,
    );
  }).length;

  return {
    g4_forward_span_max: forwardMax,
    g4_backward_span_max: backwardMax,
    g4_span_ratio: forwardMax > 0 ? backwardMax / forwardMax : 0,
    g4_dsb_perseveration_count: dsbPerseverationCount,
    g4_total_raw_score: trials.filter(
      (trial) => trial.correct && !trial.is_practice,
    ).length,
  };
}

function completePhase(reason) {
  if (!state || state.phase === "done") return;

  resetRuntime();
  finalizeIncompleteTrial(reason);
  logEvent("phase_end", { phase: state.phase, reason });

  if (state.phase === "forward") {
    state.phase = "backward_pending";
    state.phaseStatus = "idle";
    state.currentSpan = 3;
    state.trialNumberInSpan = 1;
    state.currentSequence = [];
    state.revealIndex = 0;
    state.displayDigit = "";
    state.responseDigits = [];
    state.responseStartedAt = null;
    state.currentTrialSubmitted = false;
    state.inPractice = false;
    saveState();
    playTransitionJingle().then(() => routeTo("transition.html"));
    return;
  }

  const features = calculateFeatures(state.trialLog);
  state.phase = "done";
  state.phaseStatus = "done";
  state.result = {
    finished_at: now(),
    reason,
    features,
    trial_count: state.trialLog.length,
    event_count: state.eventLog.length,
    session_duration_seconds: Math.max(
      0,
      Math.round((now() - state.startedAt) / 1000),
    ),
  };
  logEvent("session_end", { reason, features });
  saveState();
  playCompletionFanfare().then(() => persistAndExitGame4());
}

function renderFeatureSummary(features) {
  if (elements.forwardMax) {
    elements.forwardMax.textContent = String(features.g4_forward_span_max);
  }
  if (elements.backwardMax) {
    elements.backwardMax.textContent = String(features.g4_backward_span_max);
  }
  if (elements.spanRatio) {
    elements.spanRatio.textContent = features.g4_span_ratio.toFixed(2);
  }
  if (elements.dsbPerseverationCount) {
    elements.dsbPerseverationCount.textContent = String(
      features.g4_dsb_perseveration_count,
    );
  }
  if (elements.rawScore) {
    elements.rawScore.textContent = String(features.g4_total_raw_score);
  }
}

async function copyText(text) {
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to the legacy copy path below.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);

  if (!copied) {
    throw new Error("Copy to clipboard failed");
  }
}

function initIntroPage() {
  if (shouldRedirectIntro()) return;
  setIntroListeners();
}

function initPhasePage(phaseName) {
  if (shouldRedirectPhase(phaseName)) return;
  bindPhaseElements();
  createKeypad();

  if (elements.submitBtn)
    elements.submitBtn.addEventListener("click", () => {
      playTapSound();
      submitResponse();
    });
  if (elements.backspaceBtn)
    elements.backspaceBtn.addEventListener("click", () => {
      playTapSound();
      backspace();
    });
  if (elements.clearBtn)
    elements.clearBtn.addEventListener("click", () => {
      playTapSound();
      clearResponse();
    });
  if (elements.retryPracticeBtn)
    elements.retryPracticeBtn.addEventListener("click", () => {
      playTapSound();
      clearPracticeFeedback();
      retryPracticeTrial();
    });

  window.addEventListener("keydown", handlePhaseKeydown);

  renderPhasePage();

  if (state.phaseStatus === "idle") {
    runtime.startTrialId = window.setTimeout(beginTrial, START_DELAY_MS);
  } else if (state.phaseStatus === "showing") {
    resumeRevealLoop();
  }
}

function initBackwardPage() {
  initPhasePage("backward");
}

function initForwardPage() {
  initPhasePage("forward");
}

function initResultsPage() {
  if (!state) {
    routeTo("index.html");
    return;
  }
  if (state.phase === "forward") {
    routeTo("forward.html");
    return;
  }
  if (state.phase === "backward") {
    routeTo("backward.html");
    return;
  }

  bindResultsElements();
  const features = state.result?.features ?? calculateFeatures(state.trialLog);
  state.result = state.result ?? {
    finished_at: now(),
    reason: "loaded_results",
    features,
    trial_count: state.trialLog.length,
    event_count: state.eventLog.length,
    session_duration_seconds: Math.max(
      0,
      Math.round((now() - state.startedAt) / 1000),
    ),
  };
  saveState();
  renderFeatureSummary(features);
  renderResultsPage();

  if (elements.copyFeaturesBtn) {
    elements.copyFeaturesBtn.addEventListener("click", async () => {
      await copyText(JSON.stringify(state.result.features, null, 2));
    });
  }
  if (elements.copyLogBtn) {
    elements.copyLogBtn.addEventListener("click", async () => {
      await copyText(
        {
          label: "DSB perseveration count",
          value: features.g4_dsb_perseveration_count,
          note: "Backward trials answered in forward order.",
        },
        JSON.stringify(
          { trials: state.trialLog, events: state.eventLog },
          null,
          2,
        ),
      );
    });
  }
  if (elements.restartBtn) {
    elements.restartBtn.addEventListener("click", () => {
      runtime.persistState = false;
      clearState();
      state = null;
      routeTo("index.html");
    });
  }
}

function handlePhaseKeydown(event) {
  if (!state || state.phaseStatus !== "answering") return;
  if (event.key >= "0" && event.key <= "9") {
    playTapSound();
    pushDigit(Number(event.key));
  } else if (event.key === "Backspace") {
    playTapSound();
    backspace();
  } else if (event.key === "Escape") {
    playTapSound();
    clearResponse();
  } else if (event.key === "Enter") {
    playTapSound();
    submitResponse();
  }
}

function init() {
  initThemeToggle();

  if (window.SC) {
    SC.restoreFromLocalStorage();
    if (PAGE === "intro") {
      SC.renderProgressBanner();
    }
  }

  if (state && state.phaseStatus === "explained_demo") {
    state.phaseStatus = "idle";
    state.currentTrialSubmitted = false;
    saveState();
  }

  if (PAGE === "intro") {
    initIntroPage();
    return;
  }

  if (PAGE === "transition") {
    initTransitionPage();
    return;
  }

  if (!state) {
    routeTo("index.html");
    return;
  }

  if (PAGE === "forward") {
    initForwardPage();
    return;
  }

  if (PAGE === "backward") {
    initBackwardPage();
    return;
  }

  if (PAGE === "results") {
    initResultsPage();
  }
}

window.addEventListener("beforeunload", saveState);
document.addEventListener("DOMContentLoaded", init);
