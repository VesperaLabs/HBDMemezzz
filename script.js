const CONFIG = {
  pin: "2025",
  pinHint: "The year i saw u",
  recipientName: "Mh Thila bbh",
  lockSubtitle: "A MIDNIGHT WISH FROM YOUR LOVE",
  sinhalaTitle: "සුබ උපන්දිනයක් වේවා වස්තූ ! ✨",
  sinhalaMessage:
    "කාලය කොච්චර ගියත්, මගේ ලෝකේ ලස්සනම කතාව ඔයා විතරයි.\nහැමදාම හිනාවෙලා ඉන්න... ඔයාගේ හැම හීනයක්ම හැබෑ වෙන්න ඕනේ.\nසුබම සුබ උපන්දිනයක් මගේ දෝනී! 🥺❤️👀🫂🔒😾🫀",
  audioPath: "./bgm.mp3",
  images: [
    "./images/IMG-20260924-WA0015.jpg",
    "./images/IMG-20261114-WA0022.jpg",
    "./images/IMG-20261114-WA0023.jpg",
    "./images/IMG-20261114-WA0025.jpg",
    "./images/IMG-20261114-WA0027.jpg",
    "./images/IMG-20261114-WA0030.jpg",
    "./images/IMG-20261128-WA0004.jpg",
    "./images/IMG-20261129-WA0001.jpg",
  ],
};

const HOLD_DURATION_MS = 3000;
const RING_CIRCUMFERENCE = 2 * Math.PI * 62; // r = 62 -> ~389.56
const SCRATCH_REVEAL_THRESHOLD = 0.55;

const BEAT_DROP_TIME_SEC = 12.0;
const INTRO_END_SEC = 11.5;
const MIN_SWAP_INTERVAL_SEC = 3.4;
const TARGET_SWAP_INTERVAL_SEC = 4.0;
const MAX_SWAP_INTERVAL_SEC = 4.6;

const state = {
  currentStage: "lockscreen",
  holdActive: false,
  holdInputSource: null,
  holdPointerId: null,
  holdRafId: null,
  holdStartTime: 0,
  unlockedBiometric: false,
  pinInput: "",
  pinLocked: false,
  scratchInitialized: false,
  isScratching: false,
  scratchPointerId: null,
  lastScratchPoint: null,
  strokeMoveCount: 0,
  isRevealed: false,
  lastCanvasCssWidth: 0,
  lastCanvasCssHeight: 0,

  // Web Audio + Memory Reel state
  audioCtx: null,
  analyser: null,
  gainNode: null,
  sourceNode: null,
  freqData: null,
  audioUnlocked: false,
  audioPrimed: false,
  bgmShouldPlay: false,
  isBgmPlaying: false,
  isMuted: false,

  reelBuilt: false,
  slideEls: [],
  barEls: [],
  activeSlideIndex: 0,
  exitingTimerId: null,
  hasDroppedThisLoop: false,
  prevSongTime: 0,
  lastSwapSongTime: 0,
  smoothedBass: 0,
  rollingBassAvg: 0,
  lastPeakWallMs: 0,
  reelRafId: null,

  particles: [],
  particleCtx: null,
  particleViewportW: 0,
  particleViewportH: 0,
  authDustRafId: null,
};

const elements = {
  authAmbient: document.getElementById("auth-ambient"),
  liveStatus: document.getElementById("live-status"),
  liveAlert: document.getElementById("live-alert"),
  stages: {
    lockscreen: document.getElementById("stage-lockscreen"),
    pin: document.getElementById("stage-pin"),
    reveal: document.getElementById("stage-reveal"),
  },
  lockClock: document.getElementById("lock-clock"),
  lockDate: document.getElementById("lock-date"),
  lockRecipient: document.getElementById("lock-recipient"),
  biometricBtn: document.getElementById("biometric-btn"),
  progressRingBar: document.getElementById("progress-ring-bar"),
  biometricProgressText: document.getElementById("biometric-progress-text"),
  pinTitle: document.getElementById("pin-title"),
  pinHint: document.getElementById("pin-hint"),
  pinDots: document.getElementById("pin-dots"),
  pinError: document.getElementById("pin-error"),
  keypad: document.querySelector(".keypad"),
  revealWrapper: document.getElementById("reveal-wrapper"),
  birthdayCard: document.getElementById("birthday-card"),
  cardRecipient: document.getElementById("card-recipient"),
  cardTitle: document.getElementById("card-title"),
  cardMessage: document.getElementById("card-message"),
  memoryReel: document.getElementById("memory-reel"),
  reelBassLayer: document.getElementById("reel-bass-layer"),
  reelSlides: document.getElementById("reel-slides"),
  reelDropFlash: document.getElementById("reel-drop-flash"),
  reelBars: document.getElementById("reel-progress-bars"),
  reelControls: document.getElementById("reel-controls"),
  bgmToggleBtn: document.getElementById("bgm-toggle-btn"),
  bgmMuteBtn: document.getElementById("bgm-mute-btn"),
  bgmAudio: document.getElementById("bgm-audio"),
  scratchCanvas: document.getElementById("scratch-canvas"),
  accessibleRevealBtn: document.getElementById("accessible-reveal-btn"),
  particleCanvas: document.getElementById("particle-canvas"),
};

const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    supportsDisplayTransition = false;
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function announce(message, urgent = false) {
  const region = urgent ? elements.liveAlert : elements.liveStatus;
  if (!region) return;
  region.textContent = "";
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}

function vibrate(pattern) {
  if (typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore environments blocking vibrate
    }
  }
}

/* ================= Initialization ================= */
function applyConfig() {
  const name = (CONFIG.recipientName || "").trim();
  const lockSubtitle = (CONFIG.lockSubtitle || "").trim();
  document.title = name ? `Happy Birthday, ${name}` : "A Birthday Surprise";

  if (lockSubtitle) {
    elements.lockRecipient.textContent = lockSubtitle.toUpperCase();
    elements.lockRecipient.hidden = false;
  } else if (name) {
    elements.lockRecipient.textContent = `FOR ${name.toUpperCase()}`;
    elements.lockRecipient.hidden = false;
  }

  if (name) {
    elements.cardRecipient.textContent = `FOR ${name.toUpperCase()}`;
    elements.cardRecipient.hidden = false;
  }

  elements.pinHint.textContent = CONFIG.pinHint || "";
  elements.pinHint.hidden = !CONFIG.pinHint;
  elements.cardTitle.textContent = CONFIG.sinhalaTitle;
  elements.cardMessage.textContent = CONFIG.sinhalaMessage;

  if (CONFIG.audioPath) {
    elements.bgmAudio.src = CONFIG.audioPath;
  }

  renderPinDots();
}

/* ================= Live Clock & Date ================= */
const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
});

function updateClock() {
  const now = new Date();
  elements.lockClock.textContent = timeFormatter.format(now);
  elements.lockClock.setAttribute("datetime", now.toISOString());
  elements.lockDate.textContent = dateFormatter.format(now);
}

/* ================= Stage Transitions ================= */
async function hideStage(el) {
  if (canTransitionDisplay()) {
    el.hidden = true;
  } else {
    el.setAttribute("data-closing", "");
  }

  const animations = el.getAnimations ? el.getAnimations() : [];
  if (animations.length > 0) {
    await Promise.race([
      Promise.allSettled(animations.map((a) => a.finished)),
      new Promise((resolve) => setTimeout(resolve, 800)),
    ]);
  }

  if (el.hasAttribute("data-closing")) {
    el.removeAttribute("data-closing");
    el.hidden = true;
  }
}

async function transitionToStage(nextStage) {
  if (state.currentStage === nextStage) return;

  const prevEl = elements.stages[state.currentStage];
  const nextEl = elements.stages[nextStage];
  if (!nextEl) return;

  state.currentStage = nextStage;

  if (prevEl) {
    await hideStage(prevEl);
  }

  nextEl.removeAttribute("data-closing");
  nextEl.hidden = false;

  if (nextStage === "pin") {
    buildMemoryReel();
    elements.pinTitle.setAttribute("tabindex", "-1");
    elements.pinTitle.focus({ preventScroll: true });
    announce("Unlocked. Enter your passcode.");
  } else if (nextStage === "reveal") {
    stopAuthDustLoop();
    elements.authAmbient?.classList.add("is-inactive");
    buildMemoryReel();
    requestAnimationFrame(() => {
      initScratchCanvas();
      announce("Passcode accepted. Scratch gently to unveil your birthday surprise.");
    });
  }
}

/* ================= Web Audio API Engine ================= */
function initAudioGraph() {
  if (state.audioCtx) return true;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return false;

  try {
    const ctx = new AudioContextClass();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;

    const gainNode = ctx.createGain();
    gainNode.gain.value = state.isMuted ? 0 : 1;

    const sourceNode = ctx.createMediaElementSource(elements.bgmAudio);
    sourceNode.connect(analyser);
    analyser.connect(gainNode);
    gainNode.connect(ctx.destination);

    state.audioCtx = ctx;
    state.analyser = analyser;
    state.gainNode = gainNode;
    state.sourceNode = sourceNode;
    state.freqData = new Uint8Array(analyser.frequencyBinCount);
    return true;
  } catch {
    return false;
  }
}

function unlockAudioOnGesture({ primeMedia = false } = {}) {
  initAudioGraph();

  if (state.audioCtx && state.audioCtx.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }

  state.audioUnlocked = true;

  if (primeMedia && !state.audioPrimed && !state.bgmShouldPlay && CONFIG.audioPath) {
    state.audioPrimed = true;
    const audio = elements.bgmAudio;
    const wasMuted = audio.muted;
    audio.muted = true;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          if (!state.bgmShouldPlay) {
            audio.pause();
            audio.currentTime = 0;
          }
          if (!state.isMuted || state.gainNode) {
            audio.muted = wasMuted;
          }
        })
        .catch(() => {
          audio.muted = wasMuted;
        });
    } else {
      audio.muted = wasMuted;
    }
  }
}

function syncAudioUi() {
  elements.bgmToggleBtn.classList.toggle("is-playing", state.isBgmPlaying);
  elements.bgmToggleBtn.setAttribute(
    "aria-label",
    state.isBgmPlaying ? "Pause music" : "Play music"
  );

  elements.memoryReel.classList.toggle("is-paused", !state.isBgmPlaying);

  elements.bgmMuteBtn.classList.toggle("is-muted", state.isMuted);
  elements.bgmMuteBtn.setAttribute(
    "aria-label",
    state.isMuted ? "Unmute music" : "Mute music"
  );
}

async function startBgmPlayback() {
  state.bgmShouldPlay = true;
  unlockAudioOnGesture({ primeMedia: false });

  if (state.gainNode && state.audioCtx) {
    state.gainNode.gain.setValueAtTime(state.isMuted ? 0 : 1, state.audioCtx.currentTime);
    elements.bgmAudio.muted = false;
  } else {
    elements.bgmAudio.muted = state.isMuted;
  }

  try {
    await elements.bgmAudio.play();
    state.isBgmPlaying = true;
  } catch {
    state.isBgmPlaying = false;
  }
  syncAudioUi();
}

function toggleBgmPlay() {
  unlockAudioOnGesture({ primeMedia: false });
  const audio = elements.bgmAudio;
  if (audio.paused) {
    state.bgmShouldPlay = true;
    audio
      .play()
      .then(() => {
        state.isBgmPlaying = true;
        syncAudioUi();
      })
      .catch(() => {
        state.isBgmPlaying = false;
        syncAudioUi();
      });
  } else {
    state.bgmShouldPlay = false;
    audio.pause();
    state.isBgmPlaying = false;
    syncAudioUi();
  }
}

function toggleBgmMute() {
  state.isMuted = !state.isMuted;
  if (state.gainNode && state.audioCtx) {
    elements.bgmAudio.muted = false;
    state.gainNode.gain.setTargetAtTime(
      state.isMuted ? 0 : 1,
      state.audioCtx.currentTime,
      0.02
    );
  } else {
    elements.bgmAudio.muted = state.isMuted;
  }
  syncAudioUi();
}

/* ================= Stage 1: Biometric Hold-to-Unlock ================= */
function setRingProgress(progress) {
  const clamped = Math.max(0, Math.min(1, progress));
  const offset = RING_CIRCUMFERENCE * (1 - clamped);
  elements.progressRingBar.style.strokeDashoffset = offset.toFixed(2);
}

function stepHoldProgress(now) {
  if (!state.holdActive) return;

  const elapsed = now - state.holdStartTime;
  const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
  setRingProgress(progress);

  const remainingSeconds = Math.max(0, Math.ceil((HOLD_DURATION_MS - elapsed) / 1000));
  elements.biometricProgressText.textContent =
    progress < 1 ? `Verifying · ${remainingSeconds}s` : "Unlocked";

  if (progress >= 1) {
    completeBiometricUnlock();
    return;
  }

  state.holdRafId = requestAnimationFrame(stepHoldProgress);
}

function startHold(source, pointerId = null) {
  if (state.unlockedBiometric || state.currentStage !== "lockscreen" || state.holdActive) {
    return;
  }

  unlockAudioOnGesture({ primeMedia: true });

  state.holdActive = true;
  state.holdInputSource = source;
  state.holdPointerId = pointerId;
  state.holdStartTime = performance.now();

  elements.biometricBtn.classList.add("is-holding");
  elements.biometricProgressText.textContent = "Verifying · 3s";

  if (state.holdRafId) {
    cancelAnimationFrame(state.holdRafId);
  }
  state.holdRafId = requestAnimationFrame(stepHoldProgress);
}

function cancelHold(source) {
  if (!state.holdActive || state.unlockedBiometric) return;
  if (source && state.holdInputSource && source !== state.holdInputSource) return;

  state.holdActive = false;
  state.holdInputSource = null;
  state.holdPointerId = null;

  if (state.holdRafId) {
    cancelAnimationFrame(state.holdRafId);
    state.holdRafId = null;
  }

  elements.biometricBtn.classList.remove("is-holding");
  elements.biometricProgressText.textContent = "Hold to unlock";
  setRingProgress(0);
}

function completeBiometricUnlock() {
  state.holdActive = false;
  state.unlockedBiometric = true;

  if (state.holdRafId) {
    cancelAnimationFrame(state.holdRafId);
    state.holdRafId = null;
  }

  setRingProgress(1);
  elements.biometricBtn.classList.remove("is-holding");
  elements.biometricBtn.classList.add("is-complete");
  elements.biometricProgressText.textContent = "Unlocked";
  vibrate(50);

  setTimeout(() => {
    transitionToStage("pin");
  }, 180);
}

function setupStage1Events() {
  const btn = elements.biometricBtn;
  setRingProgress(0);

  btn.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  btn.addEventListener(
    "touchstart",
    (event) => {
      event.preventDefault();
      startHold("touch");
    },
    { passive: false }
  );

  btn.addEventListener("touchend", () => cancelHold("touch"));
  btn.addEventListener("touchcancel", () => cancelHold("touch"));

  btn.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.pointerType === "touch") {
      startHold("touch", event.pointerId);
      return;
    }
    try {
      btn.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    startHold("pointer", event.pointerId);
  });

  btn.addEventListener("pointerup", (event) => {
    if (event.pointerType === "touch") {
      cancelHold("touch");
    } else {
      cancelHold("pointer");
    }
  });

  btn.addEventListener("pointercancel", () => cancelHold());
  btn.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && state.holdInputSource === "pointer") {
      cancelHold("pointer");
    }
  });

  btn.addEventListener("keydown", (event) => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      startHold("keyboard");
    }
  });

  btn.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      cancelHold("keyboard");
    }
  });

  btn.addEventListener("blur", () => cancelHold());
}

/* ================= Stage 2: Secret PIN Keypad ================= */
function getExpectedPin() {
  return String(CONFIG.pin ?? "2025").trim() || "2025";
}

function renderPinDots() {
  const expectedLength = getExpectedPin().length;
  elements.pinDots.innerHTML = "";
  for (let i = 0; i < expectedLength; i += 1) {
    const dot = document.createElement("span");
    dot.className = "pin-dot";
    elements.pinDots.appendChild(dot);
  }
  updatePinDots();
}

function updatePinDots() {
  const expectedLength = getExpectedPin().length;
  const dots = elements.pinDots.querySelectorAll(".pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("is-filled", idx < state.pinInput.length);
  });
  elements.pinDots.setAttribute(
    "aria-label",
    `PIN entry: ${state.pinInput.length} of ${expectedLength} digits entered`
  );
}

function handlePinDigit(digit) {
  if (state.pinLocked || state.currentStage !== "pin") return;
  const expectedPin = getExpectedPin();
  if (state.pinInput.length >= expectedPin.length) return;

  elements.pinError.hidden = true;
  elements.pinDots.classList.remove("is-error", "is-success");

  state.pinInput += digit;
  updatePinDots();

  if (state.pinInput.length === expectedPin.length) {
    validatePinEntry(expectedPin);
  }
}

function handlePinBackspace() {
  if (state.pinLocked || state.currentStage !== "pin" || state.pinInput.length === 0) return;
  elements.pinError.hidden = true;
  elements.pinDots.classList.remove("is-error");
  state.pinInput = state.pinInput.slice(0, -1);
  updatePinDots();
}

function handlePinClear() {
  if (state.pinLocked || state.currentStage !== "pin" || state.pinInput.length === 0) return;
  elements.pinError.hidden = true;
  elements.pinDots.classList.remove("is-error");
  state.pinInput = "";
  updatePinDots();
}

function validatePinEntry(expectedPin) {
  state.pinLocked = true;

  if (state.pinInput === expectedPin) {
    elements.pinDots.classList.add("is-success");
    vibrate(50);
    setTimeout(() => {
      state.pinLocked = false;
      transitionToStage("reveal");
    }, 240);
    return;
  }

  setTimeout(() => {
    elements.pinDots.classList.add("is-error");
    elements.pinError.hidden = false;
    vibrate([45, 55, 45]);
    announce("Incorrect passcode", true);

    setTimeout(() => {
      state.pinInput = "";
      elements.pinDots.classList.remove("is-error");
      updatePinDots();
      state.pinLocked = false;
    }, 550);
  }, 110);
}

function setupStage2Events() {
  elements.keypad.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    unlockAudioOnGesture({ primeMedia: true });

    const { digit, action } = button.dataset;
    if (digit !== undefined) {
      handlePinDigit(digit);
    } else if (action === "backspace") {
      handlePinBackspace();
    } else if (action === "clear") {
      handlePinClear();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (state.currentStage !== "pin") return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      handlePinDigit(event.key);
    } else if (event.key === "Backspace") {
      event.preventDefault();
      handlePinBackspace();
    } else if (event.key === "Escape" || event.key === "Delete") {
      event.preventDefault();
      handlePinClear();
    }
  });
}

/* ================= Stage 3: Memory Reel + Story Bars + Bass Reactivity ================= */
function buildMemoryReel() {
  if (state.reelBuilt) return;
  const images = Array.isArray(CONFIG.images) ? CONFIG.images : [];
  if (images.length === 0) return;

  elements.reelSlides.innerHTML = "";
  elements.reelBars.innerHTML = "";
  state.slideEls = [];
  state.barEls = [];

  images.forEach((src, index) => {
    const slide = document.createElement("div");
    slide.className = "reel-slide";
    slide.dataset.kb = String(index % 4);
    if (index === 0) {
      slide.classList.add("is-active");
    }

    const bgImg = document.createElement("img");
    bgImg.className = "reel-photo-bg";
    bgImg.alt = "";
    bgImg.setAttribute("aria-hidden", "true");
    bgImg.decoding = "async";
    bgImg.loading = "eager";
    bgImg.hidden = true;

    const fgImg = document.createElement("img");
    fgImg.className = "reel-photo";
    fgImg.alt = `Birthday memory ${index + 1} of ${images.length}`;
    fgImg.decoding = "async";
    fgImg.loading = "eager";
    if (index === 0) {
      fgImg.setAttribute("fetchpriority", "high");
    }

    fgImg.addEventListener("load", () => {
      const isLandscape = fgImg.naturalWidth > fgImg.naturalHeight;
      slide.classList.toggle("is-landscape", isLandscape);
      if (isLandscape) {
        bgImg.src = src;
        bgImg.hidden = false;
      }
    });

    fgImg.src = src;

    slide.appendChild(bgImg);
    slide.appendChild(fgImg);
    elements.reelSlides.appendChild(slide);
    state.slideEls.push(slide);

    const bar = document.createElement("div");
    bar.className = "reel-bar";
    if (index === 0) {
      bar.classList.add("is-active");
    }
    const fill = document.createElement("span");
    fill.className = "reel-bar-fill";
    bar.appendChild(fill);
    elements.reelBars.appendChild(bar);
    state.barEls.push(bar);
  });

  state.reelBuilt = true;
}

function syncStoryProgressBars(songTime) {
  if (state.barEls.length === 0) return;

  let progress = 0;
  if (!state.hasDroppedThisLoop && songTime < BEAT_DROP_TIME_SEC) {
    progress = Math.max(0, Math.min(1, songTime / BEAT_DROP_TIME_SEC));
  } else {
    const elapsed = Math.max(0, songTime - state.lastSwapSongTime);
    progress = Math.max(0, Math.min(1, elapsed / TARGET_SWAP_INTERVAL_SEC));
  }

  state.barEls.forEach((bar, index) => {
    const isComplete = index < state.activeSlideIndex;
    const isActive = index === state.activeSlideIndex;
    bar.classList.toggle("is-complete", isComplete);
    bar.classList.toggle("is-active", isActive);
    if (isActive) {
      bar.style.setProperty("--bar-progress", progress.toFixed(3));
    } else {
      bar.style.removeProperty("--bar-progress");
    }
  });
}

function advanceReelSlide(nextIdx = null) {
  if (state.slideEls.length <= 1) return;

  const prevIndex = state.activeSlideIndex;
  const targetIndex =
    nextIdx !== null ? nextIdx % state.slideEls.length : (prevIndex + 1) % state.slideEls.length;
  if (prevIndex === targetIndex) return;

  const prevSlide = state.slideEls[prevIndex];
  const nextSlide = state.slideEls[targetIndex];

  if (state.exitingTimerId) {
    clearTimeout(state.exitingTimerId);
    state.slideEls.forEach((s, i) => {
      if (i !== targetIndex) {
        s.classList.remove("is-exiting");
      }
    });
  }

  prevSlide.classList.remove("is-active");
  prevSlide.classList.add("is-exiting");

  nextSlide.classList.remove("is-exiting", "is-active");
  void nextSlide.offsetWidth;
  nextSlide.classList.add("is-active");

  state.activeSlideIndex = targetIndex;

  state.exitingTimerId = setTimeout(() => {
    prevSlide.classList.remove("is-exiting");
    state.exitingTimerId = null;
  }, 1350);
}

function triggerDropFlash() {
  const flash = elements.reelDropFlash;
  if (!flash || reducedMotionQuery.matches) return;
  flash.classList.remove("is-flashing");
  void flash.offsetWidth;
  flash.classList.add("is-flashing");
}

function sampleBassEnergy() {
  if (!state.analyser || !state.freqData || !state.isBgmPlaying || state.audioCtx?.state !== "running") {
    return 0;
  }

  state.analyser.getByteFrequencyData(state.freqData);

  const weights = [1.25, 1.15, 1.0, 0.8, 0.6];
  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = 0; i < weights.length; i += 1) {
    weightedSum += (state.freqData[i] / 255) * weights[i];
    weightTotal += weights[i];
  }
  return weightTotal > 0 ? weightedSum / weightTotal : 0;
}

function setupParticleCanvasSize() {
  const canvas = elements.particleCanvas;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width !== state.particleViewportW || height !== state.particleViewportH) {
    state.particleViewportW = width;
    state.particleViewportH = height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.particleCtx = ctx;
  }
}

function spawnParticleBatch(count, originRect, burst = false) {
  if (reducedMotionQuery.matches) return;

  // Delicate floating champagne-gold dust motes
  const colors = [
    "rgba(230, 207, 167,",
    "rgba(246, 232, 205,",
    "rgba(214, 186, 138,",
    "rgba(255, 250, 240,",
  ];

  const centerX = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const centerY = originRect ? originRect.top + originRect.height * 0.45 : window.innerHeight * 0.45;
  const spreadW = originRect ? originRect.width : window.innerWidth * 0.8;
  const spreadH = originRect ? originRect.height : window.innerHeight * 0.6;

  for (let i = 0; i < count; i += 1) {
    if (state.particles.length >= 64) break;
    if (burst) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.7 + Math.random() * 2.2;
      state.particles.push({
        x: centerX + (Math.random() - 0.5) * spreadW * 0.65,
        y: centerY + (Math.random() - 0.5) * spreadH * 0.45,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (0.6 + Math.random() * 1.1),
        radius: 0.9 + Math.random() * 1.6,
        colorPrefix: colors[Math.floor(Math.random() * colors.length)],
        alpha: 0.65,
        decay: 0.0045 + Math.random() * 0.0045,
        drift: (Math.random() - 0.5) * 0.015,
        ambient: false,
      });
    } else {
      state.particles.push({
        x: Math.random() * window.innerWidth,
        y: window.innerHeight + 10,
        vx: (Math.random() - 0.5) * 0.24,
        vy: -(0.28 + Math.random() * 0.48),
        radius: 0.8 + Math.random() * 1.35,
        colorPrefix: colors[Math.floor(Math.random() * colors.length)],
        alpha: 0.14 + Math.random() * 0.34,
        decay: 0.0012 + Math.random() * 0.0012,
        drift: (Math.random() - 0.5) * 0.009,
        ambient: true,
      });
    }
  }
}

function updateAndRenderParticles(bassLevel) {
  if (reducedMotionQuery.matches) return;
  setupParticleCanvasSize();
  const ctx = state.particleCtx;
  if (!ctx) return;

  ctx.clearRect(0, 0, state.particleViewportW, state.particleViewportH);

  if (state.isBgmPlaying && state.particles.length < 24 && Math.random() < 0.16 + bassLevel * 0.32) {
    spawnParticleBatch(1, null, false);
  }

  const speedMultiplier = 1 + bassLevel * 1.8;

  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    if (p.alpha <= 0 || p.y < -20) {
      state.particles.splice(i, 1);
      continue;
    }

    p.vx += p.drift;
    if (!p.ambient) {
      p.vx *= 0.985;
      p.vy = p.vy * 0.988 + 0.012;
    }

    p.x += p.vx * speedMultiplier;
    p.y += p.vy * speedMultiplier;
    p.alpha -= p.decay;

    const safeAlpha = Math.max(0, p.alpha);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + bassLevel * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = `${p.colorPrefix} ${safeAlpha.toFixed(3)})`;
    ctx.shadowColor = `${p.colorPrefix} 0.42)`;
    ctx.shadowBlur = 5 + bassLevel * 5;
    ctx.fill();
  }
}

function startReelLoop() {
  if (state.reelRafId) return;

  const tick = (wallNow) => {
    const rawBass = sampleBassEnergy();

    const alpha = rawBass > state.smoothedBass ? 0.32 : 0.1;
    state.smoothedBass = state.smoothedBass * (1 - alpha) + rawBass * alpha;
    state.rollingBassAvg = state.rollingBassAvg * 0.92 + rawBass * 0.08;

    const isBassPeak =
      rawBass - state.rollingBassAvg > 0.11 &&
      rawBass > 0.36 &&
      wallNow - state.lastPeakWallMs > 340;

    if (isBassPeak) {
      state.lastPeakWallMs = wallNow;
    }

    if (!reducedMotionQuery.matches) {
      const bassGlow = Math.min(1, state.smoothedBass * 1.25);
      const bassScale = 1 + Math.min(1, state.smoothedBass * 1.15) * 0.035;
      elements.birthdayCard.style.setProperty("--bass-glow", bassGlow.toFixed(3));
      elements.reelBassLayer.style.setProperty("--bass-scale", bassScale.toFixed(4));
    } else {
      elements.birthdayCard.style.setProperty("--bass-glow", "0");
      elements.reelBassLayer.style.setProperty("--bass-scale", "1");
    }

    if (state.isBgmPlaying && state.slideEls.length > 1) {
      const songTime = elements.bgmAudio.currentTime || 0;

      if (songTime < state.prevSongTime - 2) {
        state.hasDroppedThisLoop = false;
        state.lastSwapSongTime = songTime;
      }

      if (songTime >= BEAT_DROP_TIME_SEC && !state.hasDroppedThisLoop) {
        state.hasDroppedThisLoop = true;
        state.lastSwapSongTime = songTime;
        triggerDropFlash();
        spawnParticleBatch(22, elements.revealWrapper.getBoundingClientRect(), true);
        advanceReelSlide();
      } else if (state.hasDroppedThisLoop && songTime > INTRO_END_SEC) {
        const elapsedSinceSwap = songTime - state.lastSwapSongTime;
        const shouldSwapOnPeak =
          elapsedSinceSwap >= MIN_SWAP_INTERVAL_SEC &&
          (isBassPeak || elapsedSinceSwap >= TARGET_SWAP_INTERVAL_SEC);
        const shouldSwapFallback = elapsedSinceSwap >= MAX_SWAP_INTERVAL_SEC;

        if (shouldSwapOnPeak || shouldSwapFallback) {
          state.lastSwapSongTime = songTime;
          advanceReelSlide();
        }
      }

      syncStoryProgressBars(songTime);
      state.prevSongTime = songTime;
    }

    updateAndRenderParticles(state.smoothedBass);

    if (state.isRevealed) {
      state.reelRafId = requestAnimationFrame(tick);
    } else {
      state.reelRafId = null;
    }
  };

  state.reelRafId = requestAnimationFrame(tick);
}

/* ================= Stage 3: Matte Obsidian Scratch-Off Foil ================= */
function paintMetallicFoil(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";

  // Matte dark obsidian base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, "#050506");
  baseGrad.addColorStop(0.35, "#0d0c10");
  baseGrad.addColorStop(0.65, "#09090b");
  baseGrad.addColorStop(1, "#040405");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle champagne metallic sheen
  const sheenGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    width * 0.04,
    width * 0.5,
    height * 0.46,
    Math.max(width, height) * 0.65
  );
  sheenGrad.addColorStop(0, "rgba(230, 207, 167, 0.07)");
  sheenGrad.addColorStop(0.55, "rgba(230, 207, 167, 0.025)");
  sheenGrad.addColorStop(1, "rgba(0, 0, 0, 0.25)");
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, 0, width, height);

  // Fine champagne metallic micro-grain
  const grainCount = Math.min(2600, Math.round((width * height) / 140));
  for (let i = 0; i < grainCount; i += 1) {
    const gx = Math.random() * width;
    const gy = Math.random() * height;
    const isChampagne = i % 3 === 0;
    ctx.fillStyle = isChampagne
      ? `rgba(230, 207, 167, ${(0.015 + Math.random() * 0.035).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.01 + Math.random() * 0.025).toFixed(3)})`;
    ctx.fillRect(gx, gy, 1, 1);
  }

  // Minimal centered editorial typography
  const titleSize = Math.max(18, Math.min(24, Math.round(width * 0.056)));
  ctx.font = `italic 400 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillText("Scratch gently to unveil", width / 2, height / 2 + 1);

  ctx.fillStyle = "rgba(230, 207, 167, 0.85)";
  ctx.fillText("Scratch gently to unveil", width / 2, height / 2);

  // Delicate hairline underline accent
  ctx.strokeStyle = "rgba(230, 207, 167, 0.24)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 28, height / 2 + titleSize * 0.95);
  ctx.lineTo(width / 2 + 28, height / 2 + titleSize * 0.95);
  ctx.stroke();

  ctx.restore();
}

function initScratchCanvas() {
  if (state.isRevealed) return;

  const canvas = elements.scratchCanvas;
  const rect = elements.revealWrapper.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  if (
    state.scratchInitialized &&
    Math.abs(rect.width - state.lastCanvasCssWidth) < 2 &&
    Math.abs(rect.height - state.lastCanvasCssHeight) < 2
  ) {
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let snapshot = null;

  if (state.scratchInitialized && canvas.width > 0 && canvas.height > 0) {
    snapshot = document.createElement("canvas");
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    snapshot.getContext("2d").drawImage(canvas, 0, 0);
  }

  state.lastCanvasCssWidth = rect.width;
  state.lastCanvasCssHeight = rect.height;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (snapshot) {
    ctx.drawImage(snapshot, 0, 0, rect.width, rect.height);
  } else {
    paintMetallicFoil(ctx, rect.width, rect.height);
  }

  state.scratchInitialized = true;
}

function getLocalPoint(clientX, clientY) {
  const rect = elements.scratchCanvas.getBoundingClientRect();
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  };
}

function eraseFoilAt(point) {
  const canvas = elements.scratchCanvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const brushSize = Math.max(46, Math.min(64, state.lastCanvasCssWidth * 0.15));

  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = brushSize;

  if (state.lastScratchPoint) {
    ctx.beginPath();
    ctx.moveTo(state.lastScratchPoint.x, state.lastScratchPoint.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(point.x, point.y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  state.lastScratchPoint = point;
}

function computeScratchedRatio() {
  const canvas = elements.scratchCanvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { width, height } = canvas;
  if (!width || !height) return 0;

  const { data } = ctx.getImageData(0, 0, width, height);
  const stride = 16;
  let cleared = 0;
  let sampled = 0;

  for (let i = 3; i < data.length; i += 4 * stride) {
    sampled += 1;
    if (data[i] < 128) {
      cleared += 1;
    }
  }

  return sampled > 0 ? cleared / sampled : 0;
}

function maybeCompleteScratch() {
  if (state.isRevealed) return;
  if (computeScratchedRatio() >= SCRATCH_REVEAL_THRESHOLD) {
    revealBirthdayCard();
  }
}

function revealBirthdayCard() {
  if (state.isRevealed) return;
  state.isRevealed = true;
  state.isScratching = false;

  try {
    window.getSelection()?.removeAllRanges?.();
  } catch {
    // Ignore selection API issues
  }

  const canvas = elements.scratchCanvas;
  canvas.classList.add("is-fading");

  elements.birthdayCard.removeAttribute("inert");
  elements.accessibleRevealBtn.hidden = true;
  elements.reelControls.hidden = false;

  vibrate(50);
  announce("Birthday memories revealed!");

  spawnParticleBatch(30, elements.revealWrapper.getBoundingClientRect(), true);
  startBgmPlayback();
  startReelLoop();

  setTimeout(() => {
    canvas.hidden = true;
  }, 880);
}

function setupStage3Events() {
  const canvas = elements.scratchCanvas;

  const resizeObserver = new ResizeObserver(() => {
    if (state.currentStage === "reveal" && !state.isRevealed) {
      initScratchCanvas();
    }
  });
  resizeObserver.observe(elements.revealWrapper);

  canvas.addEventListener(
    "touchstart",
    (event) => {
      if (state.isRevealed) return;
      event.preventDefault();
      unlockAudioOnGesture({ primeMedia: false });

      const touch = event.changedTouches[0];
      if (!touch) return;
      state.isScratching = true;
      state.lastScratchPoint = null;
      state.strokeMoveCount = 0;
      eraseFoilAt(getLocalPoint(touch.clientX, touch.clientY));
    },
    { passive: false }
  );

  canvas.addEventListener(
    "touchmove",
    (event) => {
      if (!state.isScratching || state.isRevealed) return;
      event.preventDefault();
      const touch = event.changedTouches[0];
      if (!touch) return;
      eraseFoilAt(getLocalPoint(touch.clientX, touch.clientY));
      state.strokeMoveCount += 1;
      if (state.strokeMoveCount % 6 === 0) {
        maybeCompleteScratch();
      }
    },
    { passive: false }
  );

  canvas.addEventListener("touchend", () => {
    if (!state.isScratching) return;
    state.isScratching = false;
    state.lastScratchPoint = null;
    maybeCompleteScratch();
  });

  canvas.addEventListener("touchcancel", () => {
    state.isScratching = false;
    state.lastScratchPoint = null;
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (state.isRevealed || event.pointerType === "touch") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    event.preventDefault();
    unlockAudioOnGesture({ primeMedia: false });

    state.isScratching = true;
    state.scratchPointerId = event.pointerId;
    state.lastScratchPoint = null;
    state.strokeMoveCount = 0;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    eraseFoilAt(getLocalPoint(event.clientX, event.clientY));
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!state.isScratching || state.isRevealed || event.pointerType === "touch") return;
    const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
    for (const sample of events) {
      eraseFoilAt(getLocalPoint(sample.clientX, sample.clientY));
    }
    state.strokeMoveCount += 1;
    if (state.strokeMoveCount % 6 === 0) {
      maybeCompleteScratch();
    }
  });

  const stopPointerScratch = (event) => {
    if (!state.isScratching || event.pointerType === "touch") return;
    state.isScratching = false;
    state.scratchPointerId = null;
    state.lastScratchPoint = null;
    maybeCompleteScratch();
  };

  canvas.addEventListener("pointerup", stopPointerScratch);
  canvas.addEventListener("pointercancel", stopPointerScratch);

  elements.accessibleRevealBtn.addEventListener("click", () => {
    unlockAudioOnGesture({ primeMedia: false });
    revealBirthdayCard();
  });

  elements.bgmToggleBtn.addEventListener("click", toggleBgmPlay);
  elements.bgmMuteBtn.addEventListener("click", toggleBgmMute);

  elements.bgmAudio.addEventListener("play", () => {
    state.isBgmPlaying = true;
    syncAudioUi();
  });

  elements.bgmAudio.addEventListener("pause", () => {
    if (!elements.bgmAudio.ended) {
      state.isBgmPlaying = false;
      syncAudioUi();
    }
  });
}

/* ================= Auth Stage Drifting Gold Dust ================= */
function stopAuthDustLoop() {
  if (state.authDustRafId) {
    cancelAnimationFrame(state.authDustRafId);
    state.authDustRafId = null;
  }
  state.particles = [];
  if (state.particleCtx) {
    state.particleCtx.clearRect(0, 0, state.particleViewportW, state.particleViewportH);
  }
}

function startAuthDustLoop() {
  if (reducedMotionQuery.matches || state.authDustRafId || state.currentStage === "reveal") {
    return;
  }

  const dustColors = [
    "rgba(230, 207, 167,",
    "rgba(246, 232, 205,",
    "rgba(255, 250, 240,",
  ];

  // Seed subtle initial dust motes across the viewport
  setupParticleCanvasSize();
  for (let i = 0; i < 14; i += 1) {
    state.particles.push({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.16,
      vy: -(0.14 + Math.random() * 0.28),
      radius: 0.75 + Math.random() * 1.15,
      colorPrefix: dustColors[Math.floor(Math.random() * dustColors.length)],
      alpha: 0.08 + Math.random() * 0.2,
      decay: 0.0005 + Math.random() * 0.0006,
      drift: (Math.random() - 0.5) * 0.004,
      ambient: true,
    });
  }

  const renderDust = () => {
    if (state.currentStage === "reveal" || reducedMotionQuery.matches) {
      stopAuthDustLoop();
      return;
    }

    setupParticleCanvasSize();
    const ctx = state.particleCtx;
    if (ctx) {
      ctx.clearRect(0, 0, state.particleViewportW, state.particleViewportH);

      if (state.particles.length < 18 && Math.random() < 0.09) {
        state.particles.push({
          x: Math.random() * window.innerWidth,
          y: window.innerHeight + 8,
          vx: (Math.random() - 0.5) * 0.18,
          vy: -(0.16 + Math.random() * 0.3),
          radius: 0.75 + Math.random() * 1.15,
          colorPrefix: dustColors[Math.floor(Math.random() * dustColors.length)],
          alpha: 0.08 + Math.random() * 0.22,
          decay: 0.0006 + Math.random() * 0.0006,
          drift: (Math.random() - 0.5) * 0.005,
          ambient: true,
        });
      }

      for (let i = state.particles.length - 1; i >= 0; i -= 1) {
        const p = state.particles[i];
        if (p.alpha <= 0 || p.y < -16) {
          state.particles.splice(i, 1);
          continue;
        }
        p.vx += p.drift;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        const safeAlpha = Math.max(0, p.alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${p.colorPrefix} ${safeAlpha.toFixed(3)})`;
        ctx.fill();
      }
    }

    state.authDustRafId = requestAnimationFrame(renderDust);
  };

  state.authDustRafId = requestAnimationFrame(renderDust);
}

/* ================= Boot ================= */
function init() {
  applyConfig();
  updateClock();
  setInterval(updateClock, 1000);
  startAuthDustLoop();
  setupStage1Events();
  setupStage2Events();
  setupStage3Events();
}

init();
