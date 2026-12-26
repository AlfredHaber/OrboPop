import { TAU, clamp } from './util.js';
import { RATE, make, osc, low, high, dec, bump } from './synth.js';

// ---- the machines ---------------------------------------------------------------------

// Recordings of real presses, cut into single moves. They are in the audio folder and
// free for everybody to use (public domain, CC0). Names here start with steel-.
//   pump, strokes     running motors, they repeat for ever
//   valve, exhaust    air going in and out
//   strike, clunk, clank, punch, snap   steel on steel
//   squeeze           the pump under load, stop: the pump running down
async function steel(name) {
  const r = await fetch(new URL(`../audio/${name}.wav`, import.meta.url)); if (!r.ok) throw new Error(`${name} is missing`);
  return (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await r.arrayBuffer())).getChannelData(0);
}

// ---- one ball --------------------------------------------------------------------------

// Each of these also exists as a small and a big crowd, because every ball pops.
export const GRAINS = {
  bubbles: ['Bubbles', 0.13, (t, s) => osc(s, 430 + 270 * (1 - dec(t, 42))) * dec(t, 34) * Math.min(1, t / 0.002) + 0.3 * high(s, s.noise(), 1800) * dec(t, 420)],
  drops: ['Water drops', 0.2, (t, s) => osc(s, 760 + 1050 * (t / 0.09) ** 1.6 * (t < 0.09 ? 1 : (0.09 / t) ** 1.6)) * dec(t, 27) * Math.min(1, t / 0.004)],
  wrap: ['Bubble wrap', 0.09, (t, s) => 0.9 * high(s, s.noise(), 1300) * dec(t, 170) + osc(s, 1150 * dec(t, 26) + 190) * dec(t, 60)],
  marbles: ['Marbles', 0.22, (t, s) => 0.8 * Math.sin(TAU * 2140 * t) * dec(t, 48) + 0.6 * Math.sin(TAU * 3420 * t) * dec(t, 60) + 0.35 * Math.sin(TAU * 5310 * t) * dec(t, 85) + 0.25 * s.noise() * dec(t, 500)],
  wood: ['Wood', 0.14, (t, s) => osc(s, 470 + 60 * dec(t, 60)) * dec(t, 42) + 0.5 * Math.sin(TAU * 1290 * t) * dec(t, 75) + 0.2 * s.noise() * dec(t, 380)],
  keys: ['Keyboard', 0.13, (t, s) => 0.9 * osc(s, 210 + 90 * dec(t, 70)) * dec(t, 48) + 0.45 * low(s, s.noise(), 2600) * dec(t, 85) + 0.4 * high(s, s.noise(), 2500, 'c') * (dec(t, 260) + 0.5 * bump(t, 0.055, 0.004))],
};
// Glass. glass: one ball touching the border, very short and dry. ting: a crush.
const GLASS = {
  glass: [0.07, (t) => (0.8 * Math.sin(TAU * 1240 * t) + 0.19 * Math.sin(TAU * 3290 * t) * dec(t, 40)) * dec(t, 150) * Math.min(1, t / 0.0006)],
  ting: [0.16, (t) => (0.68 * Math.sin(TAU * 2560 * t) + 0.21 * Math.sin(TAU * 3765 * t) + 0.05 * Math.sin(TAU * 7800 * t) * dec(t, 60) + 0.05 * Math.sin(TAU * 11600 * t) * dec(t, 90)) * dec(t, 56) * Math.min(1, t / 0.0004)],
};
const CROWDS = { some: [0.42, 30], many: [1.25, 150] };
function crowd(grain, seconds, count) {
  const one = grain(), out = new Float32Array(Math.ceil((seconds + 0.3) * RATE)); let seed = count * 7919;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < count; i++) {
    // Thick at first, then the last ones follow one by one.
    const at = Math.floor(seconds * ((i + rnd()) / count) ** 1.35 * RATE), k = 0.78 + 0.6 * rnd(), a = (0.45 + 0.55 * rnd()) * (1 - 0.35 * i / count);
    for (let n = 0; n < one.length / k - 1; n++) { const p = n * k, q = Math.floor(p); if (at + n >= out.length) break; out[at + n] += a * (one[q] + ((one[q + 1] || 0) - one[q]) * (p - q)); }
  }
  let peak = 0.0001; for (const v of out) peak = Math.max(peak, Math.abs(v)); return out.map((v) => clamp((v * 1.25) / peak, -0.95, 0.95));
}

// Everything by name, for example steel-pump, bubbles, bubbles-many.
export function noise(name) {
  const [a, b] = name.split('-');
  if (a === 'steel') return steel(b);
  if (GLASS[a]) return make(...GLASS[a]);
  if (!GRAINS[a]) return null;
  const grain = () => make(GRAINS[a][1], GRAINS[a][2]); return b ? crowd(grain, ...CROWDS[b]) : grain();
}
