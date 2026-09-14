/** Procedural squash / release sounds for the frog (Web Audio API). */

let ctx: AudioContext | null = null;
let releaseStop: (() => void) | null = null;
let compressStop: (() => void) | null = null;

function audioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

export function unlockMiogamesAudio(): void {
  const c = audioCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
}

function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(c.sampleRate * seconds));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Soft rubber squish when the user starts squeezing. */
export function playMiogamesCompress(): void {
  const c = audioCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  stopMiogamesRelease();
  compressStop?.();

  const now = c.currentTime;
  const master = c.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.22, now + 0.02);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  master.connect(c.destination);

  const osc = c.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(180, now);
  osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);
  const oscGain = c.createGain();
  oscGain.gain.setValueAtTime(0.55, now);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
  osc.connect(oscGain);
  oscGain.connect(master);
  osc.start(now);
  osc.stop(now + 0.28);

  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 0.2);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(900, now);
  filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);
  const noiseGain = c.createGain();
  noiseGain.gain.setValueAtTime(0.35, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  src.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(master);
  src.start(now);
  src.stop(now + 0.22);

  compressStop = () => {
    try {
      master.gain.cancelScheduledValues(c.currentTime);
      master.gain.setValueAtTime(0.0001, c.currentTime);
    } catch {
      /* ignore */
    }
    compressStop = null;
  };
  window.setTimeout(() => {
    if (compressStop) compressStop = null;
  }, 320);
}

/** Longer soft hiss while the frog slowly expands. */
export function playMiogamesRelease(durationSec = 1.7): void {
  const c = audioCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  stopMiogamesRelease();
  compressStop?.();
  compressStop = null;

  const now = c.currentTime;
  const dur = Math.max(0.4, durationSec);
  const master = c.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
  master.gain.exponentialRampToValueAtTime(0.08, now + dur * 0.45);
  master.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  master.connect(c.destination);

  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(90, now);
  osc.frequency.exponentialRampToValueAtTime(210, now + dur);
  const oscGain = c.createGain();
  oscGain.gain.setValueAtTime(0.28, now);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(oscGain);
  oscGain.connect(master);
  osc.start(now);
  osc.stop(now + dur + 0.02);

  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, dur + 0.05);
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(280, now);
  filter.frequency.exponentialRampToValueAtTime(1100, now + dur);
  const noiseGain = c.createGain();
  noiseGain.gain.setValueAtTime(0.4, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(master);
  src.start(now);
  src.stop(now + dur + 0.02);

  releaseStop = () => {
    const t = c.currentTime;
    try {
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    } catch {
      /* ignore */
    }
    try {
      osc.stop(t + 0.06);
      src.stop(t + 0.06);
    } catch {
      /* ignore */
    }
    releaseStop = null;
  };
}

export function stopMiogamesRelease(): void {
  releaseStop?.();
  releaseStop = null;
}
