// Tiny WebAudio synth: scan pings, survey chimes, dock clunks. No audio
// files; every sound is an oscillator blip. Audio starts lazily on the first
// user gesture and every call is guarded so headless runs stay silent & safe.

let context = null;
let masterGain = null;

function ensureContext() {
  try {
    if (!context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      context = new AudioCtor();
      masterGain = context.createGain();
      masterGain.gain.value = 0.16;
      masterGain.connect(context.destination);
    }
    if (context.state === "suspended") context.resume();
    return context;
  } catch {
    return null;
  }
}

function blip(frequency, duration, type = "sine", volume = 1, slideTo = null, delay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  } catch {
    // Sound is decoration; never let it break the game.
  }
}

export const sfx = {
  scan() { blip(520, 0.35, "sine", 0.7, 1180); },
  blipFound() { blip(880, 0.12, "triangle", 0.8); },
  identified() { blip(660, 0.14, "triangle", 0.8); blip(990, 0.18, "triangle", 0.7, null, 0.09); },
  surveyTick(progress) { blip(500 + progress * 500, 0.06, "sine", 0.35); },
  surveyDone() {
    blip(523, 0.16, "triangle", 0.9);
    blip(659, 0.16, "triangle", 0.9, null, 0.1);
    blip(784, 0.3, "triangle", 0.9, null, 0.2);
  },
  wonderDone() {
    blip(392, 0.2, "triangle", 0.9);
    blip(523, 0.2, "triangle", 0.9, null, 0.12);
    blip(659, 0.2, "triangle", 0.9, null, 0.24);
    blip(1046, 0.45, "triangle", 1, null, 0.36);
  },
  dock() { blip(180, 0.18, "square", 0.5, 120); blip(440, 0.12, "triangle", 0.6, null, 0.12); },
  buy() { blip(740, 0.1, "triangle", 0.8); blip(1108, 0.16, "triangle", 0.8, null, 0.07); },
  denied() { blip(220, 0.16, "square", 0.45, 160); },
  alarm() { blip(980, 0.12, "square", 0.4); blip(980, 0.12, "square", 0.4, null, 0.16); },
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => blip(f, 0.35, "triangle", 0.9, null, i * 0.13));
  },
  lose() { blip(392, 0.5, "sawtooth", 0.35, 98); },
};
