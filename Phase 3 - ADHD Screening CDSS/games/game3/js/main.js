import { StroopEngine, getGame3Config } from "./stroop-engine.js";
import {
  computeGame3Features,
  toRoundedFeatureRow,
} from "./feature-calculator.js";
import {
  unlockAudio,
  playButtonPress,
  playMiss,
  playCompletion,
} from "./audio.js";

const introCard = document.getElementById("introCard");
const gameCard = document.getElementById("gameCard");
const doneCard = document.getElementById("doneCard");

const startBtn = document.getElementById("startBtn");
const trialCounter = document.getElementById("trialCounter");
const blockCounter = document.getElementById("blockCounter");
const fixation = document.getElementById("fixation");
const stimulusArea = document.getElementById("stimulusArea");
const chameleonWrap = document.getElementById("chameleonWrap");
const wordLabel = document.getElementById("wordLabel");
const feedback = document.getElementById("feedback");
const practiceActions = document.getElementById("practiceActions");
const beginActualBtn = document.getElementById("beginActualBtn");
const retryPracticeBtn = document.getElementById("retryPracticeBtn");

const responseButtons = Array.from(document.querySelectorAll(".color-btn"));

let engine = null;
let practiceTrial = null;
let practiceMode = false;

const PRACTICE_FIXATION_MS = 350;
const PRACTICE_TRIAL = {
  ink_colour: "green",
  word_shown: "RED",
};

function setPracticeActionButtons({ showBegin, showRetry }) {
  if (!practiceActions) {
    return;
  }
  practiceActions.classList.toggle("hidden", !showBegin && !showRetry);
  if (beginActualBtn) {
    beginActualBtn.style.display = showBegin ? "" : "none";
  }
  if (retryPracticeBtn) {
    retryPracticeBtn.style.display = showRetry ? "" : "none";
  }
}

function setButtonsDisabled(disabled) {
  responseButtons.forEach((button) => {
    button.disabled = disabled;
  });
}

function showFixationPhase() {
  fixation.classList.remove("hidden");
  stimulusArea.classList.add("hidden");
  setButtonsDisabled(true);
}

function showStimulusPhase(trial) {
  fixation.classList.add("hidden");
  chameleonWrap.dataset.colour = trial.ink_colour;
  wordLabel.textContent = trial.word_shown;
  stimulusArea.style.opacity = "0";
  stimulusArea.classList.remove("hidden");
  void stimulusArea.offsetWidth; // force reflow so transition fires
  stimulusArea.style.transition = "opacity 0.18s ease";
  stimulusArea.style.opacity = "1";
  setButtonsDisabled(false);
}

function resetPracticeFeedback() {
  feedback.textContent = "";
  feedback.classList.remove("is-visible", "is-success", "is-error");
}

function showPracticeFeedback(message, isSuccess) {
  feedback.textContent = message;
  feedback.classList.add("is-visible");
  feedback.classList.toggle("is-success", isSuccess);
  feedback.classList.toggle("is-error", !isSuccess);
}

function runPracticeTrial() {
  practiceTrial = { ...PRACTICE_TRIAL };
  trialCounter.textContent = "Practice";
  blockCounter.textContent = "-";
  showFixationPhase();
  resetPracticeFeedback();
  setTimeout(() => {
    if (!practiceMode) {
      return;
    }
    showStimulusPhase(practiceTrial);
  }, PRACTICE_FIXATION_MS);
}

function startPractice() {
  practiceMode = true;
  introCard.classList.add("hidden");
  doneCard.classList.add("hidden");
  gameCard.classList.remove("hidden");
  setPracticeActionButtons({ showBegin: false, showRetry: false });
  runPracticeTrial();
}

function persistOutputs(events, sessionMeta) {
  const features = toRoundedFeatureRow(computeGame3Features(events));

  sessionStorage.setItem("game3_log", JSON.stringify(events));
  sessionStorage.setItem("game3_features", JSON.stringify(features));
  sessionStorage.setItem("game3_meta", JSON.stringify(sessionMeta));

  if (window.SC) {
    SC.setAndMirrorFromSession("game3_log");
    SC.setAndMirrorFromSession("game3_features");
    SC.setAndMirrorFromSession("game3_meta");
    SC.postPartialPatch(
      SC.collectPatch(["game3_log", "game3_features", "game3_meta"]),
    );
  }
}

function finishUi() {
  gameCard.classList.add("hidden");
  doneCard.classList.remove("hidden");
  setButtonsDisabled(true);
  // Brief pause so the completion fanfare can finish, then proceed to game 4
  setTimeout(() => {
    window.location.href = "../game4/index.html";
  }, 1200);
}

function setupEngine() {
  engine = new StroopEngine({
    onSessionStart: ({ totalTrials }) => {
      trialCounter.textContent = `0 / ${totalTrials}`;
      blockCounter.textContent = "1";
    },
    onTrialReady: ({ trial, trialNumber, totalTrials }) => {
      trialCounter.textContent = `${trialNumber} / ${totalTrials}`;
      blockCounter.textContent = String(trial.block);
      showFixationPhase();
    },
    onStimulusShown: ({ trial }) => {
      showStimulusPhase(trial);
    },
    onTrialSettled: ({ event }) => {
      setButtonsDisabled(true);
      if (event.response_colour == null) {
        playMiss();
      }
      // fade out the chameleon, then swap to fixation
      stimulusArea.style.transition = "opacity 0.15s ease";
      stimulusArea.style.opacity = "0";
      setTimeout(() => {
        stimulusArea.classList.add("hidden");
        stimulusArea.style.opacity = "";
        stimulusArea.style.transition = "";
        fixation.classList.remove("hidden");
      }, 160);
    },
    onFinished: ({
      reason,
      events,
      expectedTrials,
      completedTrials,
      sessionStartEpochMs,
      sessionEndEpochMs,
    }) => {
      const sessionMeta = {
        reason,
        expected_trials: expectedTrials,
        completed_trials: completedTrials,
        session_start_epoch_ms: sessionStartEpochMs,
        session_end_epoch_ms: sessionEndEpochMs,
        session_duration_seconds: Math.max(
          0,
          Math.round((sessionEndEpochMs - sessionStartEpochMs) / 1000),
        ),
        config: getGame3Config(),
      };

      persistOutputs(events, sessionMeta);
      playCompletion();
      finishUi();
    },
  });
}

function startSession() {
  practiceMode = false;
  practiceTrial = null;
  resetPracticeFeedback();
  setPracticeActionButtons({ showBegin: false, showRetry: false });
  setupEngine();
  engine.start();
}

startBtn.addEventListener("click", startPractice);
startBtn.addEventListener("click", unlockAudio);

if (beginActualBtn) {
  beginActualBtn.addEventListener("click", () => {
    unlockAudio();
    startSession();
  });
}

if (retryPracticeBtn) {
  retryPracticeBtn.addEventListener("click", () => {
    playButtonPress();
    setPracticeActionButtons({ showBegin: false, showRetry: false });
    runPracticeTrial();
  });
}

responseButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (practiceMode) {
      playButtonPress();
      const selectedColour = button.dataset.colour;
      const correct = selectedColour === practiceTrial.ink_colour;
      if (correct) {
        setButtonsDisabled(true);
        showPracticeFeedback(
          "Correct. You responded to the colour (Green), not the word. Click 'Begin Actual Game'.",
          true,
        );
        setPracticeActionButtons({ showBegin: true, showRetry: false });
      } else {
        showPracticeFeedback(
          "Not quite. Ignore the word and respond to the chameleon colour. Try again.",
          false,
        );
        setButtonsDisabled(true);
        setPracticeActionButtons({ showBegin: false, showRetry: true });
      }
      return;
    }

    if (!engine) {
      return;
    }
    playButtonPress();
    engine.answer(button.dataset.colour);
  });
});
