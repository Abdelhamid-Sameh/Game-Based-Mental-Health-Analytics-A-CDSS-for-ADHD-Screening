let ctx = null;

function createAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  return new AudioCtx();
}

function getCtx() {
  if (!ctx) {
    ctx = createAudioContext();
  }
  if (!ctx) {
    return null;
  }
  if (ctx.state === "suspended") {
    ctx.resume();
  }
  return ctx;
}

export function unlockAudio() {
  const ac = getCtx();
  if (!ac) {
    return;
  }
  // A near-silent blip ensures the context is considered user-activated.
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const t = ac.currentTime;

  osc.type = "sine";
  osc.frequency.setValueAtTime(440, t);
  gain.gain.setValueAtTime(0.0001, t);

  osc.connect(gain);
  gain.connect(ac.destination);

  osc.start(t);
  osc.stop(t + 0.01);
}

function scheduleTone(ac, options) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const t = ac.currentTime + (options.startDelay || 0);
  const attack = options.attack ?? 0.005;
  const duration = options.duration ?? 0.1;
  const peak = options.gainPeak ?? 0.12;

  osc.connect(gain);
  gain.connect(ac.destination);

  osc.type = options.type || "sine";
  osc.frequency.setValueAtTime(options.frequency, t);
  if (typeof options.frequencyEnd === "number") {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(1, options.frequencyEnd),
      t + duration,
    );
  }

  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  osc.start(t);
  osc.stop(t + duration + 0.01);
}

// Crisp tactile click using two ultra-short transients.
export function playButtonPress() {
  const ac = getCtx();
  if (!ac) {
    return;
  }
  scheduleTone(ac, {
    frequency: 1500,
    frequencyEnd: 900,
    duration: 0.04,
    type: "triangle",
    gainPeak: 0.25,
    attack: 0.002,
  });
  scheduleTone(ac, {
    frequency: 2400,
    frequencyEnd: 1300,
    duration: 0.022,
    type: "square",
    gainPeak: 0.12,
    startDelay: 0.004,
    attack: 0.001,
  });
}

// Negative two-step down glide for misses.
export function playMiss() {
  const ac = getCtx();
  if (!ac) {
    return;
  }
  scheduleTone(ac, {
    frequency: 420,
    frequencyEnd: 250,
    duration: 0.16,
    type: "sawtooth",
    gainPeak: 0.28,
    attack: 0.004,
  });
  scheduleTone(ac, {
    frequency: 230,
    frequencyEnd: 125,
    duration: 0.24,
    type: "triangle",
    gainPeak: 0.25,
    startDelay: 0.09,
    attack: 0.003,
  });
}

function playJingleNote(ac, frequency, startDelay) {
  scheduleTone(ac, {
    frequency,
    duration: 0.2,
    type: "triangle",
    gainPeak: 0.28,
    startDelay,
    attack: 0.004,
  });
  scheduleTone(ac, {
    frequency: frequency * 2,
    duration: 0.12,
    type: "sine",
    gainPeak: 0.14,
    startDelay,
    attack: 0.003,
  });
}

// Bright completion motif with a resolved final note.
export function playCompletion() {
  const ac = getCtx();
  if (!ac) {
    return;
  }
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
  notes.forEach((freq, i) => {
    playJingleNote(ac, freq, i * 0.12);
  });
}
