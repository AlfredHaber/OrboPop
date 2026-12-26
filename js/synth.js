import { TAU, makeRng } from './util.js';

// The tools every sound is built with.

export const RATE = 48000;

function level(out) { let peak = 0.0001; for (const v of out) peak = Math.max(peak, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak; return out; }
const state = (seed) => { const rng = makeRng(seed); return { p: 0, q: 0, a: 0, b: 0, c: 0, noise: () => rng.f() * 2 - 1 }; };

export function make(seconds, fn) {
  const n = Math.floor(seconds * RATE), out = new Float32Array(n), st = state(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / RATE, st) * Math.min(1, i / 48) * Math.min(1, (n - i) / 480);
  return level(out);
}
// A sound that can repeat for ever: its end melts into its beginning.
export function loop(seconds, fn) {
  const n = Math.round(seconds * RATE), extra = Math.min(n >> 2, 12000), raw = new Float32Array(n + extra), st = state(n);
  for (let i = 0; i < n + extra; i++) raw[i] = fn(i / RATE, st);
  for (let i = 0; i < extra; i++) { const u = i / extra; raw[i] = raw[i] * u + raw[n + i] * (1 - u); }
  return level(raw.slice(0, n));
}
// Oscillator with a moving pitch, and one-pole filters for noise.
export const osc = (s, f, k = 'p') => { s[k] += f / RATE; return Math.sin(s[k] * TAU); };
export const low = (s, v, f, k = 'a') => (s[k] += (v - s[k]) * (1 - Math.exp((-TAU * f) / RATE)));
export const high = (s, v, f, k = 'b') => v - low(s, v, f, k);
export const dec = (t, r) => Math.exp(-t * r);
export const bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2));
