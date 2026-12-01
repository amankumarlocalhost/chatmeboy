"use client";

let ctx = null;
function audio() {
  if (typeof window === "undefined") return null;
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

function tone(freq, start, duration, gain = 0.06) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + duration);
  osc.connect(g).connect(a.destination);
  osc.start(a.currentTime + start);
  osc.stop(a.currentTime + start + duration + 0.05);
}

/** Short two-note chime for new messages (synthesised; no audio assets). */
export function playMessageSound() {
  try {
    tone(880, 0, 0.12);
    tone(1320, 0.09, 0.16);
  } catch {
    /* audio blocked until user gesture */
  }
}

let ringTimer = null;
/** Repeating ringtone for incoming calls. */
export function startRingtone() {
  stopRingtone();
  const ring = () => {
    try {
      tone(660, 0, 0.35, 0.08);
      tone(880, 0.4, 0.35, 0.08);
    } catch {
      /* ignore */
    }
  };
  ring();
  ringTimer = setInterval(ring, 2000);
}
export function stopRingtone() {
  if (ringTimer) clearInterval(ringTimer);
  ringTimer = null;
}

/** Resume audio after the first user interaction (browser autoplay policy). */
export function unlockAudio() {
  audio()?.resume?.().catch(() => {});
}
