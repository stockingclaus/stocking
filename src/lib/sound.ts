"use client";

/*
 * Small sounds made in the browser with WebAudio (no audio files): a soft bell for Enter and a choice, a tick while text types
 * itself. Off by default; the header toggle turns them on and the choice is kept in this browser.
 */
const KEY = "stocking-sound";
let ctx: AudioContext | null = null;

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // storage blocked: the toggle still works for this page
  }
  window.dispatchEvent(new CustomEvent("stocking-sound", { detail: on }));
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!A) return null;
    ctx = new A();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, gain: number, type: OscillatorType = "sine", at = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function bell() {
  if (!soundOn()) return;
  tone(1046.5, 1.4, 0.08);
  tone(1568, 1.0, 0.04, "sine", 0.02);
  tone(2093, 0.7, 0.02, "sine", 0.04);
}

export function tick() {
  if (!soundOn()) return;
  tone(2200 + Math.random() * 400, 0.04, 0.02, "triangle");
}
