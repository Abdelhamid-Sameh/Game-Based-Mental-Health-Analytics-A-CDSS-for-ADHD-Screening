const COLOURS = ["red", "blue", "green", "yellow"];
const WORDS = ["RED", "BLUE", "GREEN", "YELLOW"];

const BLOCK_SPECS = [
  { block: 1, isiMs: 1800, baseline: 5, congruent: 5, incongruent: 6 },
  { block: 2, isiMs: 1400, baseline: 4, congruent: 4, incongruent: 8 },
  { block: 3, isiMs: 1200, baseline: 3, congruent: 3, incongruent: 10 },
];

const FIXATION_MS = 350;
const RESPONSE_WINDOW_MS = 2000;

function shuffle(array) {
  const clone = array.slice();
  for (let i = clone.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone;
}

function buildTrialList() {
  const trials = [];
  let trialId = 1;

  for (const spec of BLOCK_SPECS) {
    const blockTrials = [];

    for (let i = 0; i < spec.baseline; i += 1) {
      const inkIndex = Math.floor(Math.random() * COLOURS.length);
      blockTrials.push({
        trial_id: trialId,
        block: spec.block,
        isi_ms: spec.isiMs,
        trial_type: "baseline",
        word_shown: "XXXX",
        ink_colour: COLOURS[inkIndex],
      });
      trialId += 1;
    }

    for (let i = 0; i < spec.congruent; i += 1) {
      const index = Math.floor(Math.random() * COLOURS.length);
      blockTrials.push({
        trial_id: trialId,
        block: spec.block,
        isi_ms: spec.isiMs,
        trial_type: "congruent",
        word_shown: WORDS[index],
        ink_colour: COLOURS[index],
      });
      trialId += 1;
    }

    for (let i = 0; i < spec.incongruent; i += 1) {
      const inkIndex = Math.floor(Math.random() * COLOURS.length);
      let wordIndex = Math.floor(Math.random() * WORDS.length);
      while (wordIndex === inkIndex) {
        wordIndex = Math.floor(Math.random() * WORDS.length);
      }

      blockTrials.push({
        trial_id: trialId,
        block: spec.block,
        isi_ms: spec.isiMs,
        trial_type: "incongruent",
        word_shown: WORDS[wordIndex],
        ink_colour: COLOURS[inkIndex],
      });
      trialId += 1;
    }

    trials.push(...shuffle(blockTrials));
  }

  return trials;
}

export class StroopEngine {
  constructor(callbacks = {}) {
    this.onSessionStart = callbacks.onSessionStart || (() => {});
    this.onTrialReady = callbacks.onTrialReady || (() => {});
    this.onStimulusShown = callbacks.onStimulusShown || (() => {});
    this.onTrialSettled = callbacks.onTrialSettled || (() => {});
    this.onFinished = callbacks.onFinished || (() => {});

    this.trials = buildTrialList();
    this.events = [];
    this.currentIndex = -1;
    this.currentTrial = null;
    this.active = false;
    this.awaitingResponse = false;

    this.sessionStartEpochMs = null;
    this.responseTimeout = null;
    this.isiTimeout = null;
    this.fixationTimeout = null;
  }

  start() {
    if (this.active) {
      return;
    }

    this.active = true;
    this.sessionStartEpochMs = Date.now();

    this.onSessionStart({
      totalTrials: this.trials.length,
    });

    this.nextTrial(0);
  }

  nextTrial(delayMs) {
    this.isiTimeout = setTimeout(() => {
      if (!this.active) {
        return;
      }

      this.currentIndex += 1;
      if (this.currentIndex >= this.trials.length) {
        this.finish("all_trials_completed");
        return;
      }

      this.currentTrial = this.trials[this.currentIndex];
      this.awaitingResponse = true;
      this.currentTrial.timestamp_appear = null;

      this.onTrialReady({
        trial: this.currentTrial,
        trialNumber: this.currentIndex + 1,
        totalTrials: this.trials.length,
        timeLeftMs: Math.max(this.sessionEndEpochMs - Date.now(), 0),
        fixationMs: FIXATION_MS,
      });

      this.fixationTimeout = setTimeout(() => {
        if (!this.active || !this.awaitingResponse || !this.currentTrial) {
          return;
        }

        this.currentTrial.timestamp_appear = Date.now();
        this.onStimulusShown({
          trial: this.currentTrial,
          trialNumber: this.currentIndex + 1,
          totalTrials: this.trials.length,
        });

        this.responseTimeout = setTimeout(() => {
          this.commitTrial(null);
        }, RESPONSE_WINDOW_MS);
      }, FIXATION_MS);
    }, delayMs);
  }

  answer(colour) {
    if (!this.active || !this.awaitingResponse || !this.currentTrial) {
      return;
    }
    this.commitTrial(colour);
  }

  commitTrial(responseColour) {
    if (!this.awaitingResponse || !this.currentTrial) {
      return;
    }

    this.awaitingResponse = false;
    clearTimeout(this.responseTimeout);

    const timestampResponse = responseColour ? Date.now() : null;
    const reactionTimeMs =
      timestampResponse &&
      typeof this.currentTrial.timestamp_appear === "number"
        ? timestampResponse - this.currentTrial.timestamp_appear
        : null;
    const correct = responseColour
      ? responseColour === this.currentTrial.ink_colour
      : false;

    const event = {
      trial_id: this.currentTrial.trial_id,
      block: this.currentTrial.block,
      trial_type: this.currentTrial.trial_type,
      word_shown: this.currentTrial.word_shown,
      ink_colour: this.currentTrial.ink_colour,
      response_colour: responseColour,
      correct,
      reaction_time_ms: reactionTimeMs,
      timestamp_appear: this.currentTrial.timestamp_appear,
      timestamp_response: timestampResponse,
    };

    this.events.push(event);
    this.onTrialSettled({
      event,
      trialNumber: this.currentIndex + 1,
      totalTrials: this.trials.length,
    });

    this.nextTrial(this.currentTrial.isi_ms);
  }

  finish(reason) {
    if (!this.active) {
      return;
    }

    this.active = false;
    this.awaitingResponse = false;
    clearTimeout(this.responseTimeout);
    clearTimeout(this.isiTimeout);
    clearTimeout(this.fixationTimeout);

    this.onFinished({
      reason,
      events: this.events.slice(),
      expectedTrials: this.trials.length,
      completedTrials: this.events.length,
      sessionStartEpochMs: this.sessionStartEpochMs,
      sessionEndEpochMs: Date.now(),
    });
  }
}

export function getGame3Config() {
  return {
    colours: COLOURS.slice(),
    words: WORDS.slice(),
    blockSpecs: BLOCK_SPECS.map((x) => ({ ...x })),
    fixationMs: FIXATION_MS,
    responseWindowMs: RESPONSE_WINDOW_MS,
    totalPlannedTrials: 48,
  };
}
