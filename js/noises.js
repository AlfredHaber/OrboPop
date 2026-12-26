import { TAU, clamp } from './util.js';
import { RATE, make, loop, osc, low, high, dec, bump } from './synth.js';

// The sound of every machine, sounds that repeat for ever, and the small sounds
// one ball makes. All of it is maths, nothing is recorded.

// from, to: the motor's pitch while it closes. harm: its overtones. buzz: how rough
// it is. air: hiss. click: a ratchet, clicks a second. ring: the steel, as
// [pitch, loudness, how fast it fades]. swish: blades. sub: the deep thump of the
// crush. hum, wind, ticks: what you hear all the time.
const MACHINES = {
  rams: { from: 70, to: 190, harm: [1, 0.3, 0.1], air: 0.1, ring: [[250, 0.5, 9], [380, 0.45, 10], [700, 0.6, 14], [790, 0.55, 13], [1430, 0.4, 18], [3900, 0.22, 26]], sub: 48, hum: 65, wind: 0.2 },
  bloom: { from: 150, to: 330, harm: [1, 0.1, 0.22], air: 0.3, ring: [[660, 0.5, 7], [990, 0.4, 8], [1650, 0.4, 9], [2640, 0.3, 11], [4200, 0.18, 14]], swish: 0.5, sub: 60, hum: 98, wind: 0.35 },
  jaws: { from: 46, to: 118, harm: [1, 0.5, 0.3], buzz: 0.35, air: 0.06, ring: [[112, 1, 8], [178, 0.7, 9], [333, 0.5, 12], [870, 0.3, 20], [2150, 0.15, 30]], sub: 40, hum: 49, wind: 0.15 },
  mill: { from: 90, to: 150, harm: [1, 0.4, 0.2], click: 22, air: 0.05, ring: [[420, 0.6, 20], [1130, 0.5, 28], [2300, 0.3, 40]], sub: 55, hum: 55, wind: 0.1, ticks: 11 },
  relay: { from: 240, to: 380, harm: [0.5, 0.1], air: 1, ring: [[910, 0.7, 24], [1530, 0.6, 30], [2350, 0.4, 38]], sub: 66, hum: 73, wind: 0.4 },
  scissors: { from: 190, to: 520, harm: [0.35], air: 0.5, swish: 1, ring: [[2100, 0.5, 11], [3310, 0.45, 13], [5120, 0.3, 16], [7400, 0.16, 22]], sub: 64, hum: 82, wind: 0.3 },
  crane: { from: 210, to: 340, harm: [0.7, 0, 0.35, 0, 0.18], click: 46, air: 0.05, ring: [[520, 0.7, 17], [1240, 0.5, 22], [2900, 0.3, 32]], sub: 57, hum: 110, wind: 0.12 },
  carousel: { from: 120, to: 260, harm: [1, 0.25], air: 0.55, wobble: 13, ring: [[480, 0.6, 18], [1190, 0.5, 24], [2050, 0.35, 30]], times: 3, sub: 54, hum: 87, wind: 0.45 },
  star: { from: 80, to: 230, harm: [1, 0.2, 0.15], click: 30, air: 0.15, ring: [[196, 0.7, 5], [294, 0.6, 6], [440, 0.5, 7], [587, 0.45, 8], [1175, 0.3, 12], [3100, 0.15, 24]], sub: 45, hum: 73.5, wind: 0.2 },
  roller: { from: 60, to: 110, harm: [1, 0.4, 0.3], click: 18, air: 0.08, ring: [[300, 0.6, 16], [760, 0.5, 22], [1900, 0.3, 34]], sub: 50, hum: 41, wind: 0.3, ticks: 16 },
  beads: { from: 110, to: 220, harm: [1, 0.3], air: 0.2, ring: [[523, 0.6, 6], [784, 0.5, 7], [1568, 0.3, 10]], sub: 55, hum: 110, wind: 0.25 },
};
export const MACHINE_NOISES = Object.keys(MACHINES);
export const STEPS = ['up', 'hit', 'press', 'down', 'bed'];

function motor(m, seconds, pitch, loud) {
  return make(seconds, (t, s) => {
    const u = t / seconds, f = pitch(u) * (m.wobble ? 1 + 0.06 * Math.sin(TAU * m.wobble * t) : 1); osc(s, f);
    let v = 0; m.harm.forEach((a, i) => { v += a * Math.sin(s.p * TAU * (i + 1)); });
    if (m.buzz) v += m.buzz * low(s, ((s.p % 1) * 2 - 1), 900, 'c');
    if (m.click) v += 0.7 * s.noise() * dec((t * m.click) % 1, 9) + 0.35 * Math.sin(TAU * 1250 * t) * dec((t * m.click) % 1, 12);
    return (v + m.air * 2.2 * low(s, high(s, s.noise(), 700), 1500 + 4500 * u)) * loud(u);
  });
}
const machine = (m) => ({
  up: () => motor(m, 0.42, (u) => m.from * (m.to / m.from) ** u, (u) => 0.3 + 0.7 * u),
  down: () => motor(m, 0.62, (u) => m.to * 0.72 * (m.from / m.to / 0.72 * 0.95) ** u, (u) => Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.14)) ** 0.8),
  hit: () => make(0.6, (t, s) => {
    let v = 0; for (let k = 0; k < (m.times || 1); k++) { const q = t - k * 0.05; if (q < 0) continue; for (const [f, a, d] of m.ring) v += a * (1 - 0.2 * k) * Math.sin(TAU * f * (1 + 0.04 * k) * q) * dec(q, d); v += 0.9 * s.noise() * dec(q, 190); }
    return v + 0.8 * osc(s, 120 * dec(t, 20) + 46) * dec(t, 17) + (m.swish ? m.swish * 1.6 * high(s, s.noise(), 3800) * bump(t, 0.045, 0.03) : 0);
  }),
  // Two hundred kilos of steel: a deep push, then the room rumbles for a second.
  press: () => make(1.3, (t, s) => 1.2 * osc(s, m.sub * (1 + 1.7 * dec(t, 24))) * dec(t, 3.4) + 1.1 * low(s, s.noise(), 1900 * dec(t, 7) + 170) * dec(t, 3.6) + 0.25 * s.noise() * dec(t, 110)),
  bed: () => loop(4, (t, s) => {
    const f = Math.round(m.hum * 4) / 4, tick = m.ticks ? (t * m.ticks) % 1 / m.ticks : 9;
    return (Math.sin(TAU * f * t) + 0.45 * Math.sin(TAU * f * 2 * t + 1) + 0.18 * Math.sin(TAU * f * 3 * t)) * (0.8 + 0.2 * Math.sin(TAU * 0.5 * t)) * 0.5 + m.wind * 1.3 * low(s, s.noise(), 420)
      + (m.ticks ? 0.8 * (Math.sin(TAU * 690 * tick) * dec(tick, 90) + 0.5 * Math.sin(TAU * 1730 * tick) * dec(tick, 140)) * (Math.floor(t * m.ticks) % 2 ? 0.75 : 1) : 0);
  }),
});

// ---- always repeating ---------------------------------------------------------------

const every = (t, at, long) => ((t - at) % long + long) % long;
const CHORDS = [[220, 261.63, 329.63, 440], [174.61, 220, 261.63, 349.23], [130.81, 196, 261.63, 329.63], [196, 246.94, 293.66, 392]];
export const LOOPS = {
  rain: ['Rain', () => loop(6, (t, s) => { if (s.noise() > 0.9985) { s.e = 0.5 + 0.5 * Math.abs(s.noise()); s.f = 900 + 1500 * Math.abs(s.noise()); } s.e = (s.e || 0) * 0.9988; return 0.5 * low(s, high(s, s.noise(), 700), 5200) + s.e * 0.35 * osc(s, s.f || 900); })],
  ocean: ['Ocean', () => loop(8, (t, s) => { const w = Math.sin((Math.PI * t) / 8) ** 2; return low(s, s.noise(), 260 + 1900 * w * w) * (0.3 + 0.9 * w) + 0.12 * w * w * high(s, s.noise(), 3000); })],
  fire: ['Fireplace', () => loop(6, (t, s) => { if (s.noise() > 0.9994) s.e = 0.4 + 0.6 * Math.abs(s.noise()); s.e = (s.e || 0) * 0.994; return 0.75 * low(s, s.noise(), 150) * (0.8 + 0.2 * Math.sin(TAU * t / 3)) + s.e * high(s, s.noise(), 1200) * 0.8; })],
  train: ['Train', () => loop(1.6, (t, s) => { let v = 0.4 * low(s, s.noise(), 130); [[0, 1], [0.16, 0.7], [0.8, 0.9], [0.96, 0.62]].forEach(([at, a]) => { const q = every(t, at, 1.6); v += a * (0.9 * Math.sin(TAU * 92 * q) * dec(q, 20) + 0.4 * Math.sin(TAU * 410 * q) * dec(q, 45)); }); return v; })],
  clock: ['Clock', () => loop(1, (t) => { let v = 0; [[0, 1], [0.5, 0.8]].forEach(([at, k]) => { const q = every(t, at, 1); v += Math.sin(TAU * 2350 * k * q) * dec(q, 130) + 0.7 * Math.sin(TAU * 980 * k * q) * dec(q, 75) + 0.4 * Math.sin(TAU * 260 * k * q) * dec(q, 45); }); return v; })],
  heartbeat: ['Heartbeat', () => loop(1, (t) => { let v = 0; [[0, 1], [0.27, 0.72]].forEach(([at, a]) => { const q = every(t, at, 1); v += a * (Math.sin(TAU * (48 * q + 2.2 * (1 - dec(q, 20)))) * dec(q, 13)) * Math.min(1, q / 0.006); }); return v; })],
  chords: ['Calm chords', () => loop(8, (t) => { const k = Math.floor(t / 2) % 4, q = t % 2, e = Math.min(1, q / 0.35, (2 - q) / 0.3); let v = 0; for (const f of CHORDS[k]) v += Math.sin(TAU * f * q) + 0.6 * Math.sin(TAU * f * 1.004 * q + 1) + 0.25 * Math.sin(TAU * f * 2 * q); return v * e * e * (3 - 2 * e); })],
  beat: ['Soft beat', () => loop(8 / 3, (t, s) => {
    const b = 2 / 3; let v = 0; [0, 1.5, 2].forEach((at) => { const q = every(t, at * b, 4 * b); v += Math.sin(TAU * (46 * q + 3 * (1 - dec(q, 26)))) * dec(q, 8.5) * Math.min(1, q / 0.003); });
    [1, 3].forEach((at) => { const q = every(t, at * b, 4 * b); v += 0.5 * high(s, s.noise(), 1500) * dec(q, 24); }); const h = every(t, 0, b / 2); v += 0.16 * high(s, s.noise(), 6000, 'c') * dec(h, 60);
    const n = [55, 55, 65.41, 49][Math.floor(t / b) % 4], q = every(t, 0, b); return v + 0.38 * Math.sin(TAU * n * q) * Math.min(1, q / 0.02, (b - q) / 0.05);
  })],
};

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

// Everything by name, for example rams-up, rain, bubbles, bubbles-many.
export function noise(name) {
  const [a, b] = name.split('-');
  if (MACHINES[a] && STEPS.includes(b)) return machine(MACHINES[a])[b]();
  if (LOOPS[a]) return LOOPS[a][1]();
  if (!GRAINS[a]) return null;
  const grain = () => make(GRAINS[a][1], GRAINS[a][2]); return b ? crowd(grain, ...CROWDS[b]) : grain();
}
