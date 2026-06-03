// Audio
const start_sfx = new Audio("./css/start.mp3");
const hit_sfx = new Audio("./css/hit.mp3");
const hit2_sfx = new Audio("./css/hit2.mp3");
const peep_sfx = new Audio("./css/peep.mp3");
const ding_sfx = new Audio("./css/ding.mp3");
const pam_sfx = new Audio("./css/pam.mp3");
const pum_sfx = new Audio("./css/pum.mp3");

// DOM Elements
const holes = Array.from(document.querySelectorAll(".view main > .hole"));
const start = document.querySelector(".start");
const timer = document.querySelector(".time span");
const volumeLevelDOM = document.querySelector(".volume-level");
const sessionEndEl = document.getElementById("session-end");
const retry = document.querySelector(".retry");

// State
let volume_level = 1;
let lastHole;
let timeUp = false;
let started = false;
let time = 0;
let countdown;

// Event log
let game1_log = [];
let trial_id = 0;
const activeTrials = new Map(); // hole element → current trial object (not yet tapped)
const tappedTrials = new Map(); // hole element → trial object (first tap recorded, window still open)

// Modal — dismisses on START click; game begins on in-game START
const modal = document.querySelector(".modal");
const modalStartBtn = document.querySelector(".modal .start-btn");

modalStartBtn.addEventListener("click", () => {
  modal.classList.add("hide");
});

// Event Listeners
start.addEventListener("click", startTime);
retry.addEventListener("click", () => {
  window.location.href = "../game2/index.html";
});
holes.forEach((hole) => hole.addEventListener("mousedown", up));
holes.forEach((hole) => hole.addEventListener("touchstart", up));
volumeLevelDOM.addEventListener("click", changeVolumeLevel);

// Functions
function up(e) {
  e.preventDefault();

  const hole = this;
  const isMole = hole.classList.contains("up");
  const isRabbit = hole.classList.contains("up-rabbit");

  if (!isMole && !isRabbit) return; // Nothing visible on this hole

  const now = Date.now();

  if (activeTrials.has(hole)) {
    // First tap during the appearance window
    const trial = activeTrials.get(hole);
    trial.response = "tap";
    trial.timestamp_response = now;
    trial.reaction_time_ms = now - trial.timestamp_appear;
    trial.correct = isMole; // mole = correct hit; rabbit = commission error
    trial.double_hit_count = 0;

    if (volume_level) {
      const x = Math.round(Math.random() * (2 - 1) + 1);
      if (x === 1) {
        hit_sfx.currentTime = 0;
        hit_sfx.play();
      } else {
        hit2_sfx.currentTime = 0.1;
        hit2_sfx.play();
      }
    }

    // Push the reference — double_hit_count updates in-place if tapped again
    game1_log.push(trial);
    tappedTrials.set(hole, trial);
    activeTrials.delete(hole);

    // NOTE: class is intentionally NOT removed here.
    // The stimulus stays visible for its full displayTime window (CPT convention).
    // The timeout in peep() removes the class and cleans up tappedTrials.
  } else if (tappedTrials.has(hole)) {
    // Second+ tap on the same stimulus — impulsivity / double-hit signal
    tappedTrials.get(hole).double_hit_count++;
  }
  // else: stale tap after the timeout cleared both maps — ignore
}

function getBlock() {
  if (time < 100) return 1;
  if (time < 200) return 2;
  return 3;
}

// Returns the display duration (ms) for the current block based on elapsed seconds
function getISI() {
  if (time < 100) return 1200; // Block 1:   0–99 s
  if (time < 200) return 900; // Block 2: 100–199 s
  return 600; // Block 3: 200–299 s
}

function peep() {
  if (!holes.length) return;

  const displayTime = getISI();
  const hole = randomHole(holes);
  if (!hole) return;
  const spawnRabbit = Math.random() < 0.3;

  // Create trial entry
  trial_id++;
  const trial = {
    trial_id,
    block: getBlock(),
    timestamp_appear: Date.now(),
    entity_type: spawnRabbit ? "distractor" : "target",
    response: "none",
    timestamp_response: null,
    reaction_time_ms: null,
    correct: null,
    double_hit_count: 0,
  };
  activeTrials.set(hole, trial);

  // Ensure transitions restart consistently and exactly one entity class is active.
  hole.classList.remove("up", "up-rabbit");
  void hole.offsetWidth;
  hole.classList.add(spawnRabbit ? "up-rabbit" : "up");

  if (volume_level) {
    peep_sfx.currentTime = 0;
    peep_sfx.play();
  }

  setTimeout(() => {
    hole.classList.remove("up");
    hole.classList.remove("up-rabbit");

    // Finalise trial if the player never tapped (still in activeTrials)
    if (activeTrials.has(hole)) {
      const t = activeTrials.get(hole);
      // target missed = incorrect (omission); distractor ignored = correct
      t.correct = t.entity_type === "distractor";
      game1_log.push(t);
      activeTrials.delete(hole);
    }

    // Clean up tapped reference (trial object already lives in game1_log)
    tappedTrials.delete(hole);

    if (!timeUp) peep();
  }, displayTime);
}

function randomHole(holes) {
  if (!holes.length) return null;
  if (holes.length === 1) {
    lastHole = holes[0];
    return holes[0];
  }

  let hole = holes[Math.floor(Math.random() * holes.length)];
  let tries = 0;
  while (hole === lastHole && tries < 8) {
    hole = holes[Math.floor(Math.random() * holes.length)];
    tries += 1;
  }

  if (hole === lastHole) {
    const fallbackIndex = (holes.indexOf(lastHole) + 1) % holes.length;
    hole = holes[fallbackIndex];
  }

  lastHole = hole;
  return hole;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function startTime() {
  if (started) return;

  if (volume_level) {
    start_sfx.currentTime = 0.125;
    start_sfx.play();
  }

  // Reset state
  timeUp = false;
  time = 0;
  started = true;
  game1_log = [];
  trial_id = 0;
  activeTrials.clear();
  tappedTrials.clear();

  timer.textContent = formatTime(300);
  timer.style.color = "inherit";

  peep();

  countdown = setInterval(() => {
    time++;
    const remaining = 300 - time;
    timer.textContent = formatTime(remaining);
    timer.style.color = remaining === 3 || remaining === 1 ? "#f33" : "inherit";

    if (time >= 300) {
      clearInterval(countdown);
      timeUp = true;
      started = false;

      if (volume_level) {
        ding_sfx.currentTime = 0;
        ding_sfx.play();
      }

      setTimeout(() => {
        // Write event log to sessionStorage
        sessionStorage.setItem("game1_log", JSON.stringify(game1_log));
        if (window.SC) {
          SC.setAndMirrorFromSession("game1_log");
          SC.postPartialPatch(SC.collectPatch(["game1_log"]));
        }

        timer.textContent = formatTime(0);
        sessionEndEl.classList.add("show");
      }, 1000);
    }
  }, 1000);
}

function changeVolumeLevel() {
  const element = volumeLevelDOM.children[1];
  const currentLevel = element.textContent;
  switch (currentLevel) {
    case "X":
      element.textContent = "";
      volume_level = 1;
      break;
    default:
      element.textContent = "X";
      volume_level = 0;
      break;
  }
  if (volume_level) {
    start_sfx.currentTime = 0.125;
    start_sfx.play();
  }
}
