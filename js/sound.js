import { TAU, clamp, smooth, makeRng } from './util.js';

// Every sound is generated here from maths, so there is nothing to license.
// Preview and saved file go through the same mixer, so they sound the same.

export const RATE = 48000;
export const LEVEL = 0.95;

function make(seconds, fn) {
  const n = Math.floor(seconds * RATE), out = new Float32Array(n), rng = makeRng(n);
  const st = { p: 0, q: 0, a: 0, b: 0, noise: () => rng.f() * 2 - 1 };
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    out[i] = fn(t, st) * Math.min(1, i / 48) * Math.min(1, (n - i) / 480);
  }
  let peak = 0.0001; for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] *= 0.9 / peak;
  return out;
}
// Oscillator with a moving pitch, and one-pole filters for noise.
const osc = (s, f, k = 'p') => { s[k] += f / RATE; return Math.sin(s[k] * TAU); };
const low = (s, v, f, k = 'a') => (s[k] += (v - s[k]) * (1 - Math.exp((-TAU * f) / RATE)));
const high = (s, v, f, k = 'b') => v - low(s, v, f, k);
const dec = (t, r) => Math.exp(-t * r);
const bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2));

// Follows a list of [time, value] points.
const path = (t, pts) => { let i = 1; while (i < pts.length - 1 && t > pts[i][0]) i++; const [a, u] = pts[i - 1], [b, v] = pts[i]; return u + (v - u) * smooth((t - a) / (b - a)); };
const hump = (t, a, b, soft = 0.03) => (t <= a || t >= b ? 0 : Math.min(1, (t - a) / soft, (b - t) / soft));
// A resonance, like the hollow of a mouth.
const ring = (s, k, x, f, w) => { const r = Math.exp((-Math.PI * w) / RATE), y = (1 - r * r) * x + 2 * r * Math.cos((TAU * f) / RATE) * (s[k + 1] || 0) - r * r * (s[k + 2] || 0); s[k + 2] = s[k + 1] || 0; s[k + 1] = y; return y; };
// A little throat: buzzing vocal cords shaped by three resonances.
const VOWELS = { a: [820, 1250, 2650], e: [520, 1850, 2600], i: [300, 2350, 3050], o: [480, 880, 2500], u: [330, 780, 2350], m: [240, 900, 2200], ae: [720, 1700, 2500] };
const mouth = (t, pts) => { let i = 1; while (i < pts.length - 1 && t > pts[i][0]) i++; const [a, p] = pts[i - 1], [b, q] = pts[i], u = smooth((t - a) / (b - a)); return VOWELS[p].map((v, k) => v + (VOWELS[q][k] - v) * u); };
const say = (s, f0, F, { size = 1, air = 0.06, k = 'v' } = {}) => {
  s[k] = (s[k] || 0) + f0 / RATE; const p = s[k] % 1, open = p < 0.5 ? 0.5 - 0.5 * Math.cos(TAU * p) : p < 0.6 ? Math.cos((Math.PI * (p - 0.5)) / 0.2) : 0;
  // The cords snap shut once per wave; breath only passes while they are open.
  const snap = ((open - (s[k + 'd'] || 0)) * RATE) / (f0 * 5) + air * 0.7 * s.noise() * (0.25 + open); s[k + 'd'] = open;
  return 0.05 * open + 0.13 * ring(s, k + 'a', snap, F[0] * size, 90) + 0.34 * ring(s, k + 'b', snap, F[1] * size, 120) + 0.42 * ring(s, k + 'c', snap, F[2] * size, 180);
};
const square = (s, f, k = 'p') => { s[k] += f / RATE; return s[k] % 1 < 0.5 ? 1 : -1; };
// Air pushed through something floppy: single puffs, never perfectly regular.
const puff = (s, f, wild) => { s.p += (f * (s.j || 1)) / RATE; if (s.p >= 1) { s.p -= 1; s.j = 1 + wild * s.noise(); } return Math.exp(-s.p * 5) - 0.2; };
const fart = (sec, f, wild = 0.35, wet = 0.25) => make(sec, (t, s) => { const x = puff(s, f(t / sec), wild) + wet * s.noise() * Math.exp(-s.p * 3); return Math.tanh(1.7 * (0.12 * ring(s, 'x', x, 330, 160) + 0.5 * ring(s, 'y', x, 780, 220) + 0.7 * ring(s, 'z', x, 1650, 450))) * hump(t, 0, sec, 0.02) * (1 - 0.4 * (t / sec)); });
const burp = (sec, f, F) => make(sec, (t, s) => { const u = t / sec; s.w = (s.w || 0) + ((s.noise() * 0.5) - (s.w || 0)) * 0.002; return Math.tanh(1.6 * say(s, f(u) * (1 + 6 * s.w), mouth(u, F), { size: 0.82, air: 0.3 })) * hump(t, 0, sec, 0.05) * (0.75 + 0.25 * Math.sin(TAU * 27 * t)); });
const shout = (sec, f, F, size = 1.35, o = {}) => make(sec, (t, s) => say(s, f(t / sec, t), mouth(t / sec, F), { size, ...o }) * hump(t, 0, sec, Math.min(0.05, sec / 5)));
const laugh = (sec, n, f, v, size) => make(sec, (t, s) => { const u = (t / sec) * n, k = Math.floor(u), q = u - k; return say(s, f(k, q), VOWELS[v], { size, air: 0.35 }) * (q < 0.62 ? Math.sin((Math.PI * q) / 0.62) ** 0.7 : 0) * (1 - (0.5 * k) / n) + 0.18 * high(s, s.noise(), 2200) * (q > 0.6 ? 0.6 : 0.2); });
// Angry nonsense: random syllables that never become a word.
const mumble = (sec, base, seed) => { const r = makeRng(seed), n = Math.round(sec * 7.5), V = ['a', 'o', 'u', 'e', 'ae'], syl = Array.from({ length: n }, () => [r.pick(V), r.pick(V), r.range(0.86, 1.24), r.f() < 0.5]);
  return make(sec, (t, s) => { const u = Math.min(n - 1e-6, (t / sec) * n), k = Math.floor(u), q = u - k, [a, b, p, hard] = syl[k]; return (say(s, base * p * (1.08 - 0.2 * q), mouth(q, [[0, a], [1, b]]), { size: 1.12, air: 0.1 }) * Math.min(1, q / 0.18, (1 - q) / 0.12) + (hard ? 0.35 * high(s, s.noise(), 2600) * dec(q, 14) : 0)); }); };
const metal = (sec, modes, r) => make(sec, (t, s) => { let v = 0.5 * s.noise() * dec(t, 160); for (const [f, a, d] of modes) v += a * Math.sin(TAU * f * t + f) * dec(t, d * r); return v; });
const PIPE = [[418, 0.7, 3.2], [1086, 1, 4], [1131, 0.6, 3.6], [2071, 0.8, 5.5], [3310, 0.6, 7.5], [4790, 0.4, 11], [6420, 0.25, 16]];
const crowd = (sec, f, F, n, size) => make(sec, (t, s) => { let v = 0; for (let k = 0; k < n; k++) { const q = 0.82 + (k * 0.137) % 0.5; v += say(s, f(t / sec) * q * (1 + 0.03 * Math.sin(TAU * (5 + k * 0.7) * t + k)), mouth(t / sec, F), { size: size * (0.94 + (k * 0.073) % 0.2), air: 0.12, k: 'v' + k }); } return v * hump(t, 0, sec, 0.12); });
// Everything that builds up to the explosion stops just before it.
const rise = (t) => (0.35 + 0.65 * Math.min(1, t / 1.5)) * (t > 1.86 ? Math.max(0, 1 - (t - 1.86) / 0.06) : 1);
const RISE = 2.0;

const WEIRD = {
  bead: () => make(0.55, (t, s) => osc(s, 523.25) * dec(t, 9) + 0.35 * Math.sin(TAU * 523.25 * 3.93 * t) * dec(t, 26) + 0.12 * Math.sin(TAU * 523.25 * 9.2 * t) * dec(t, 60) + 0.12 * s.noise() * dec(t, 500)),
  piano: () => make(1.3, (t) => { let v = 0; for (let k = 1; k < 9; k++) v += (Math.sin(TAU * 261.63 * k * Math.sqrt(1 + 0.0004 * k * k) * t) / k ** 1.25) * dec(t, 2.1 + 1.1 * k); return v * (1 + 0.5 * dec(t, 40)); }),
  // Kisses: lips part with a squeak and a snap.
  kiss: () => make(0.17, (t, s) => 0.8 * osc(s, 1100 + 1900 * (t / 0.1) ** 2) * hump(t, 0, 0.1, 0.03) * (t / 0.1) + 0.5 * high(s, s.noise(), 1800) * bump(t, 0.1, 0.007) * 2 + osc(s, 620 * dec(t - 0.1, 20) + 260, 'q') * (t > 0.1 ? dec(t - 0.1, 60) : 0)),
  kiss2: () => make(0.13, (t, s) => 0.7 * osc(s, 1700 + 1700 * (t / 0.07) ** 2) * hump(t, 0, 0.07, 0.02) * (t / 0.07) + high(s, s.noise(), 2400) * bump(t, 0.07, 0.006) * 1.6 + osc(s, 900 * dec(Math.max(0, t - 0.07), 18) + 300, 'q') * (t > 0.07 ? dec(t - 0.07, 75) : 0)),
  smooch: () => make(0.42, (t, s) => 0.7 * osc(s, 700 + 1500 * (t / 0.34) ** 2 + 60 * Math.sin(TAU * 31 * t)) * hump(t, 0, 0.34, 0.08) * (0.6 + 0.4 * Math.sin(TAU * 24 * t)) + 0.25 * high(s, s.noise(), 2000) * hump(t, 0, 0.34, 0.1) + 1.3 * s.noise() * bump(t, 0.35, 0.008)),
  mwah: () => make(0.58, (t, s) => say(s, path(t, [[0, 260], [0.16, 300], [0.3, 390], [0.58, 230]]), mouth(t, [[0, 'm'], [0.17, 'm'], [0.27, 'a'], [0.58, 'a']]), { size: 1.2, air: 0.12 }) * hump(t, 0, 0.58, 0.07) * (t < 0.17 ? 0.6 : 1) + 1.6 * high(s, s.noise(), 1500) * bump(t, 0.18, 0.008)),
  mwah2: () => make(0.45, (t, s) => say(s, path(t, [[0, 340], [0.12, 390], [0.22, 520], [0.45, 300]]), mouth(t, [[0, 'm'], [0.12, 'm'], [0.2, 'a'], [0.45, 'a']]), { size: 1.35, air: 0.12 }) * hump(t, 0, 0.45, 0.05) * (t < 0.12 ? 0.6 : 1) + 1.6 * high(s, s.noise(), 1700) * bump(t, 0.13, 0.008)),
  bigkiss: () => make(RISE, (t, s) => { const u = t / RISE, w = 6 + 16 * u; return (0.7 * osc(s, 500 + 2300 * u * u + 120 * Math.sin(TAU * w * t)) + 0.35 * high(s, s.noise(), 1700)) * (0.55 + 0.45 * Math.sin(TAU * w * t)) * rise(t); }),
  // Tiny people
  ow: () => shout(0.24, (u) => 520 - 190 * u, [[0, 'a'], [0.45, 'a'], [1, 'u']]),
  ah: () => shout(0.18, (u) => 610 - 120 * u, [[0, 'a'], [1, 'a']], 1.4),
  oh: () => shout(0.2, (u) => 440 + 60 * Math.sin(Math.PI * u), [[0, 'o'], [1, 'o']], 1.4),
  uhoh: () => make(0.5, (t, s) => say(s, t < 0.2 ? 430 : 330, VOWELS[t < 0.2 ? 'a' : 'o'], { size: 1.35 }) * (hump(t, 0, 0.17, 0.025) + hump(t, 0.24, 0.5, 0.04))),
  wee: () => shout(0.6, (u) => 480 + 620 * Math.sin(Math.PI * Math.min(1, u * 0.8)), [[0, 'u'], [0.22, 'i'], [1, 'i']]),
  yay: () => crowd(0.75, (u) => 520 + 160 * Math.sin(Math.PI * u), [[0, 'e'], [0.4, 'ae'], [1, 'i']], 3, 1.35),
  crowd: () => { const c = crowd(RISE, (u) => 420 + 520 * u * u, [[0, 'o'], [0.4, 'a'], [1, 'a']], 6, 1.3); return c.map((v, i) => v * rise(i / RATE)); },
  // Censored: someone very angry, and a bleep right on top of the last word.
  grunt: () => shout(0.15, (u) => 190 - 60 * u, [[0, 'a'], [1, 'u']], 1.1, { air: 0.2 }),
  grunt2: () => shout(0.13, (u) => 230 - 50 * u, [[0, 'e'], [1, 'o']], 1.1, { air: 0.2 }),
  mumble: () => mumble(0.62, 205, 11), mumble2: () => mumble(0.5, 240, 23), mumble3: () => mumble(0.74, 180, 47),
  bleep: () => make(0.5, (t, s) => (osc(s, 1000) + 0.12 * Math.sin(s.p * TAU * 3)) * hump(t, 0, 0.5, 0.004)),
  rant: () => { const m = mumble(RISE, 250, 91); let p = 0; return m.map((v, i) => { const t = i / RATE; p += 1000 / RATE; const on = (t > 0.45 && t < 0.72) || (t > 1.0 && t < 1.2) || (t > 1.4 && t < 1.86); return on ? 0.5 * Math.sin(p * TAU) : v * rise(t); }); },
  fart: () => fart(0.2, (u) => 150 - 50 * u), fart2: () => fart(0.13, (u) => 210 + 60 * u, 0.3, 0.15),
  fart3: () => fart(0.75, (u) => 95 + 45 * Math.sin(u * 9) - 25 * u, 0.4, 0.4), fart4: () => fart(0.55, (u) => 130 + 190 * u * u, 0.25, 0.2),
  bigfart: () => { const m = fart(RISE, (u) => 62 + 30 * Math.sin(u * 17) + 210 * u * u * u, 0.4, 0.45); return m.map((v, i) => v * rise(i / RATE)); },
  slurp: () => make(0.2, (t, s) => { const n = high(s, s.noise(), 900); return ring(s, 'x', n, 700 + 2600 * (t / 0.2), 260) * (0.5 + 0.5 * Math.sin(TAU * 38 * t)) * hump(t, 0, 0.2, 0.04) * 2; }),
  burp: () => burp(0.62, (u) => 98 - 30 * u, [[0, 'o'], [0.35, 'a'], [1, 'o']]), burp2: () => burp(0.4, (u) => 125 - 40 * u, [[0, 'u'], [0.4, 'ae'], [1, 'a']]),
  bigburp: () => { const m = burp(RISE, (u) => 70 + 34 * Math.sin(u * 5) + 40 * u * u, [[0, 'u'], [0.3, 'o'], [0.6, 'a'], [1, 'ae']]); return m.map((v, i) => v * rise(i / RATE)); },
  mew: () => shout(0.2, (u) => 820 + 260 * Math.sin(Math.PI * u) - 130 * u, [[0, 'i'], [0.5, 'e'], [1, 'u']], 1.4), mew2: () => shout(0.16, (u) => 1000 + 200 * u, [[0, 'e'], [1, 'i']], 1.45),
  meow: () => shout(0.72, (u) => path(u, [[0, 520], [0.3, 790], [0.6, 700], [1, 410]]), [[0, 'm'], [0.12, 'i'], [0.45, 'a'], [0.75, 'a'], [1, 'u']], 1.25), meow2: () => shout(0.55, (u) => path(u, [[0, 640], [0.35, 930], [1, 560]]), [[0, 'i'], [0.5, 'ae'], [1, 'u']], 1.35),
  yowl: () => { const m = shout(RISE, (u, t) => 420 + 520 * u * u + (20 + 90 * u) * Math.sin(TAU * (4 + 4 * u) * t), [[0, 'u'], [0.3, 'o'], [0.65, 'a'], [1, 'ae']], 1.2, { air: 0.2 }); return m.map((v, i) => v * rise(i / RATE)); },
  baa: () => make(0.24, (t, s) => say(s, 390 + 25 * Math.sin(TAU * 19 * t), VOWELS.ae, { size: 1.15, air: 0.15 }) * hump(t, 0, 0.24, 0.03) * (0.6 + 0.4 * Math.sin(TAU * 19 * t))),
  goat: () => make(0.95, (t, s) => Math.tanh(1.3 * say(s, path(t, [[0, 360], [0.15, 470], [0.95, 380]]) + 34 * Math.sin(TAU * 11 * t), VOWELS.ae, { size: 1.12, air: 0.25 })) * hump(t, 0, 0.95, 0.05) * (0.62 + 0.38 * Math.sin(TAU * 11 * t))),
  goat2: () => make(0.8, (t, s) => Math.tanh(2 * say(s, path(t, [[0, 520], [0.2, 760], [0.8, 640]]), mouth(t, [[0, 'e'], [0.2, 'a'], [0.8, 'a']]), { size: 1.05, air: 0.4 })) * hump(t, 0, 0.8, 0.04)),
  biggoat: () => { const m = make(RISE, (t, s) => { const u = t / RISE; return Math.tanh(1.8 * say(s, 380 + 470 * u * u + 30 * Math.sin(TAU * 10 * t), mouth(u, [[0, 'ae'], [0.6, 'a'], [1, 'a']]), { size: 1.08, air: 0.4 })) * (0.7 + 0.3 * (1 - u) * Math.sin(TAU * 10 * t)); }); return m.map((v, i) => v * rise(i / RATE)); },
  ha: () => shout(0.16, (u) => 430 - 80 * u, [[0, 'a'], [1, 'a']], 1.35, { air: 0.5 }), he: () => shout(0.14, (u) => 560 - 70 * u, [[0, 'e'], [1, 'i']], 1.4, { air: 0.5 }),
  giggle: () => laugh(0.72, 6, (k, q) => 640 - 34 * k - 90 * q, 'i', 1.4), giggle2: () => laugh(0.8, 5, (k, q) => 470 - 26 * k - 80 * q, 'a', 1.35),
  evil: () => { const m = laugh(RISE, 9, (k, q) => 190 + 32 * k - 50 * q, 'a', 0.95); return m.map((v, i) => v * rise(i / RATE)); },
  squeak: () => make(0.2, (t, s) => { const f = path(t, [[0, 880], [0.07, 1650], [0.13, 1450], [0.2, 700]]); return (osc(s, f) + 0.55 * Math.sin(s.p * TAU * 2) + 0.4 * Math.sin(s.p * TAU * 3) + 0.2 * high(s, s.noise(), 2500)) * hump(t, 0, 0.2, 0.02); }),
  squeak2: () => make(0.14, (t, s) => { const f = path(t, [[0, 1300], [0.05, 2050], [0.14, 1100]]); return (osc(s, f) + 0.5 * Math.sin(s.p * TAU * 2) + 0.35 * Math.sin(s.p * TAU * 3)) * hump(t, 0, 0.14, 0.015); }),
  quack: () => make(0.3, (t, s) => Math.tanh(2 * say(s, 270 - 90 * t, mouth(t, [[0, 'e'], [0.1, 'ae'], [0.3, 'a']]), { size: 1.2, air: 0.3 })) * hump(t, 0, 0.3, 0.02)), quack2: () => make(0.42, (t, s) => Math.tanh(2 * say(s, 330 - 60 * t, VOWELS.ae, { size: 1.25, air: 0.3 })) * (hump(t, 0, 0.17, 0.02) + hump(t, 0.22, 0.42, 0.02))),
  bigduck: () => make(RISE, (t, s) => { const u = t / RISE, w = 3 + 13 * u, q = Math.sin(TAU * w * t), f = 700 + 900 * u + 420 * q; return (osc(s, f) + 0.55 * Math.sin(s.p * TAU * 2) + 0.4 * Math.sin(s.p * TAU * 3)) * (0.6 + 0.4 * q) * rise(t); }),
  pipe: () => metal(1.5, PIPE, 1), pipe2: () => metal(0.7, PIPE.map(([f, a, d]) => [f * 1.32, a, d]), 2.2),
  pipes: () => { const m = metal(2.2, PIPE, 0.8), out = m.slice(); for (const [at, g] of [[0.19, 0.6], [0.31, 0.42], [0.39, 0.3], [0.45, 0.22]]) { const o = Math.floor(at * RATE); for (let i = o; i < out.length; i++) out[i] += m[i - o] * g; } return out.map((v) => v * 0.6); },
  boing: () => make(0.6, (t, s) => { const w = 15 * dec(t, 0.8); return (osc(s, 165 + 95 * Math.sin(TAU * w * t) * dec(t, 3) + 60 * t) + 0.5 * Math.sin(s.p * TAU * 2) + 0.35 * Math.sin(s.p * TAU * 3.01)) * dec(t, 5.5); }), boing2: () => make(0.32, (t, s) => (osc(s, 260 + 420 * t + 110 * Math.sin(TAU * 21 * t)) + 0.45 * Math.sin(s.p * TAU * 2)) * dec(t, 9)),
  bonk: () => make(0.2, (t, s) => osc(s, 540 * dec(t, 5) + 120) * dec(t, 26) + 0.6 * Math.sin(TAU * 1180 * t) * dec(t, 55) + 0.3 * s.noise() * dec(t, 300)),
  splat: () => make(0.4, (t, s) => 1.4 * low(s, s.noise(), 2600 * dec(t, 9) + 250) * dec(t, 11) + 0.7 * osc(s, 260 * dec(t, 14) + 60) * dec(t, 14) + 0.7 * high(s, s.noise(), 900) * (bump(t, 0.06, 0.01) + 0.6 * bump(t, 0.12, 0.012))), zip: () => make(0.34, (t, s) => osc(s, 300 + 2300 * (t / 0.34) ** 1.6) * hump(t, 0, 0.34, 0.05)),
  slideup: () => make(RISE, (t, s) => { const u = t / RISE; return (osc(s, 260 * 2 ** (2.7 * u) * (1 + 0.025 * Math.sin(TAU * 7 * t))) + 0.15 * Math.sin(s.p * TAU * 2) + 0.12 * s.noise()) * rise(t); }),
  blip: () => make(0.09, (t, s) => square(s, 660) * dec(t, 26)), jump: () => make(0.16, (t, s) => square(s, 280 + 3400 * t) * (1 - t / 0.16)),
  coin: () => make(0.5, (t, s) => square(s, t < 0.075 ? 988 : 1319) * (t < 0.075 ? 1 : dec(t - 0.075, 7))), power: () => make(0.48, (t, s) => square(s, [392, 494, 587, 784, 988, 1175, 1568, 1568][Math.min(7, Math.floor(t / 0.06))]) * hump(t, 0, 0.48, 0.03)),
  zap: () => make(0.22, (t, s) => square(s, 1700 * dec(t, 13) + 90) * dec(t, 9)), alarm: () => make(RISE, (t, s) => { const u = t / RISE, w = 4 + 12 * u; return square(s, 420 + 900 * u + ((t * w) % 1) * 380) * rise(t); }),
  gameover: () => make(1.3, (t, s) => square(s, [523, 494, 466, 440, 349, 262][Math.min(5, Math.floor(t / 0.16))]) * (t < 0.8 ? 0.8 : 0.8 * dec(t - 0.8, 5))),
  bloop: () => make(0.16, (t, s) => osc(s, 260 + 900 * (t / 0.16) ** 1.7) * hump(t, 0, 0.16, 0.03)), bloop2: () => make(0.12, (t, s) => osc(s, 520 + 1300 * (t / 0.12) ** 1.5) * hump(t, 0, 0.12, 0.02)),
  bubbles: () => { const r = makeRng(3), b = Array.from({ length: 16 }, (_, i) => [i * 0.045 + r.range(0, 0.03), r.range(280, 900), r.range(0.05, 0.13)]); return make(0.95, (t) => { let v = 0; for (const [at, f, d] of b) { const u = t - at; if (u > 0 && u < d) v += Math.sin(TAU * (f * u + (f * 1.3 * u * u) / d)) * Math.sin((Math.PI * u) / d); } return v; }); },
  drain: () => make(RISE, (t, s) => { const u = t / RISE, w = 7 + 15 * u; return (osc(s, 150 + 420 * u + 130 * Math.sin(TAU * w * t)) * 0.9 + 0.6 * low(s, s.noise(), 500 + 1800 * u)) * (0.55 + 0.45 * Math.sin(TAU * w * t + 1)) * rise(t); }),
  zorp: () => make(0.2, (t, s) => osc(s, 700 + 520 * Math.sin(TAU * 26 * t) + 900 * t) * dec(t, 11)), zorp2: () => make(0.16, (t, s) => osc(s, 1500 - 5200 * t + 260 * Math.sin(TAU * 44 * t)) * dec(t, 12)),
  alien: () => make(0.62, (t, s) => say(s, 300 + 170 * Math.sin(TAU * 13 * t), mouth(t, [[0, 'u'], [0.2, 'i'], [0.4, 'o'], [0.62, 'i']]), { size: 1.7 }) * Math.sin(TAU * 71 * t) * hump(t, 0, 0.62, 0.04)), alien2: () => make(0.5, (t, s) => say(s, 520 - 420 * t + 120 * Math.sin(TAU * 17 * t), mouth(t, [[0, 'i'], [0.25, 'a'], [0.5, 'u']]), { size: 1.6 }) * Math.sin(TAU * 53 * t) * hump(t, 0, 0.5, 0.04)),
  ufo: () => make(RISE, (t, s) => { const u = t / RISE; return (osc(s, 380 + 700 * u + (110 + 160 * u) * Math.sin(TAU * (5 + 9 * u) * t)) + 0.4 * Math.sin(s.p * TAU * 1.5)) * rise(t); }),
};

const RECIPES = {
  bounce: () => make(0.22, (t, s) => osc(s, 620 + 260 * dec(t, 60)) * dec(t, 24) + 0.35 * osc(s, 1900, 'q') * dec(t, 70)),
  tick: () => make(0.07, (t, s) => osc(s, 2300) * dec(t, 95) + 0.5 * osc(s, 3650, 'q') * dec(t, 130) + 0.25 * s.noise() * dec(t, 400)),
  pop: () => make(0.13, (t, s) => osc(s, 340 + 620 * (1 - dec(t, 38))) * dec(t, 34) + 0.2 * s.noise() * dec(t, 260)),
  drop: () => make(0.3, (t, s) => osc(s, 760 - 1100 * t + 200 * dec(t, 40)) * dec(t, 13)),
  stretch: () => make(0.42, (t, s) => { const f = 130 + 340 * t; return (osc(s, f) + 0.5 * Math.sin(s.p * TAU * 2.01)) * (0.55 + 0.45 * Math.sin(t * 190)) * Math.sin((Math.PI * t) / 0.42); }),
  servo: () => make(0.42, (t, s) => { const f = 210 + 900 * t; osc(s, f); return (((s.p % 1) * 2 - 1) * 0.4 + Math.sin(s.p * TAU * 3) * 0.35) * Math.sin((Math.PI * t) / 0.42) * 0.8; }),
  clank: () => make(0.6, (t, s) => { let v = 0.9 * osc(s, 130 * dec(t, 14) + 48) * dec(t, 16); for (const [f, r, a] of [[523, 11, 0.4], [1187, 14, 0.35], [1911, 19, 0.28], [3270, 28, 0.2]]) v += Math.sin(TAU * f * t) * dec(t, r) * a; return v + 0.7 * s.noise() * dec(t, 120); }),
  thud: () => make(0.5, (t, s) => osc(s, 120 * dec(t, 11) + 38) * dec(t, 9) + 0.35 * low(s, s.noise(), 600) * dec(t, 26)),
  // Balls crackling together under the steel, then bursting out as twice as many.
  crunch: () => make(0.42, (t, s) => { const n = s.noise(); s.hit = n > 0.985 - 0.05 * t ? 1 : (s.hit || 0) * 0.985; return high(s, s.noise(), 900) * s.hit * (0.35 + 1.5 * t) + 0.45 * osc(s, 95 + 120 * t) * Math.sin((Math.PI * t) / 0.42) * 0.6; }),
  burst: () => make(0.5, (t, s) => osc(s, 210 * dec(t, 15) + 52) * dec(t, 10) + 0.55 * osc(s, 420 + 900 * (1 - dec(t, 30)), 'q') * dec(t, 26) + 0.5 * low(s, high(s, s.noise(), 600), 6000 * dec(t, 9) + 400) * dec(t, 15)),
  chime: () => make(0.9, (t) => { let v = 0; for (const [f, r, a] of [[784, 5, 0.6], [1568, 7, 0.32], [2352, 10, 0.16], [3920, 16, 0.08]]) v += Math.sin(TAU * f * t) * dec(t, r) * a; return v; }),
  jam: () => make(0.9, (t, s) => { osc(s, 150 * dec(t, 2.2) + 34); return (((s.p % 1) * 2 - 1) * 0.4 + Math.sin(s.p * TAU) * 0.6) * dec(t, 3.6) * (0.7 + 0.3 * Math.sin(TAU * 24 * t)) + 0.5 * Math.sin(TAU * 610 * t) * dec(t, 12); }),
  // Tension
  riser: () => make(2.0, (t, s) => {
    const u = t / 2.0, f = 90 * 2 ** (u * 3.2);
    const tone = osc(s, f) * 0.45 + osc(s, f * 1.505, 'q') * 0.3;
    const air = low(s, high(s, s.noise(), 400), 500 + 7500 * u * u) * 0.75;
    const trem = 0.65 + 0.35 * Math.sin(TAU * (5 + 13 * u) * t);
    return (tone + air) * trem * (0.12 + 0.88 * u * u) * (t > 1.86 ? Math.max(0, 1 - (t - 1.86) / 0.06) : 1); // a beat of silence before the boom
  }),
  heart: () => make(0.34, (t, s) => osc(s, 88 * dec(t, 9) + 44) * (bump(t, 0.04, 0.035) + 0.75 * bump(t, 0.19, 0.04))),
  crack: () => make(0.4, (t, s) => high(s, s.noise(), 1800) * (dec(t, 60) + 0.7 * bump(t, 0.06, 0.006) + 0.5 * bump(t, 0.11, 0.008) + 0.35 * bump(t, 0.19, 0.006)) + 0.3 * Math.sin(TAU * 2700 * t) * dec(t, 40)),
  // Explosion and endings
  boom: () => make(2.8, (t, s) => Math.tanh(1.8 * (osc(s, 130 * dec(t, 6) + 31) * dec(t, 1.9) * 1.1 + low(s, s.noise(), 5200 * dec(t, 4.2) + 130) * dec(t, 2.2) * 1.5 + s.noise() * dec(t, 42) * 0.8))),
  suck: () => make(1.65, (t, s) => { const u = t / 1.65; return (low(s, high(s, s.noise(), 250), 350 + 5200 * u ** 3) * 1.1 + osc(s, 60 + 620 * u ** 3) * 0.5) * u ** 1.6; }),
  sparkle: () => make(1.1, (t) => { let v = 0; [1568, 2093, 2637, 3136, 4186].forEach((f, i) => { const u = t - i * 0.06; if (u > 0) v += Math.sin(TAU * f * u) * dec(u, 5) * 0.4; }); return v; }),
  firework: () => make(1.0, (t, s) => osc(s, 150 * dec(t, 13) + 48) * dec(t, 9) + low(s, s.noise(), 4000 * dec(t, 6) + 300) * dec(t, 9) + 0.32 * s.noise() * (Math.sin(t * 9000 + 40 * Math.sin(t * 700)) > 0.93 ? 1 : 0) * dec(t, 3)),
  growl: () => make(0.9, (t, s) => { const f = 62 + 26 * Math.sin(t * 5) + 9 * Math.sin(t * 70); osc(s, f); return Math.tanh(2.6 * (((s.p % 1) * 2 - 1) * 0.6 + low(s, s.noise(), 420) * 0.9)) * Math.sin(Math.PI * Math.min(1, t / 0.9)) ** 0.6 * 0.75; }),
  gulp: () => make(0.3, (t, s) => osc(s, 420 * dec(t, 9) + 90 + 160 * bump(t, 0.17, 0.04)) * (dec(t, 12) + 0.8 * bump(t, 0.17, 0.04))),
  bite: () => make(0.26, (t, s) => 0.9 * osc(s, 190 * dec(t, 30) + 70) * dec(t, 20) + high(s, s.noise(), 1500) * dec(t, 60) * 0.9 + Math.sin(TAU * 1450 * t) * dec(t, 55) * 0.5),
  huh: () => make(0.34, (t, s) => { const f = t < 0.13 ? 330 : 470 + 260 * (t - 0.13); return (osc(s, f) + 0.35 * Math.sin(s.p * TAU * 2)) * (t < 0.13 ? Math.sin((Math.PI * t) / 0.13) : Math.sin((Math.PI * (t - 0.13)) / 0.21)) * 0.6; }),
  whistle: () => make(0.62, (t, s) => osc(s, 1500 * (260 / 1500) ** (t / 0.62) * (1 + 0.02 * Math.sin(t * 60))) * Math.sin((Math.PI * t) / 0.62) ** 0.4 * 0.55),
  lick: () => make(0.14, (t, s) => osc(s, 300 + 1500 * (t / 0.14) ** 2) * Math.sin((Math.PI * t) / 0.14) * 0.6 + high(s, s.noise(), 2500) * dec(t, 40) * 0.25),
  hiss: () => make(0.6, (t, s) => high(s, s.noise(), 3200) * Math.sin((Math.PI * t) / 0.6) * (0.7 + 0.3 * Math.sin(t * 130)) * 0.6),
  draw: () => make(0.6, (t, s) => osc(s, 420 + 900 * t) * Math.sin((Math.PI * t) / 0.6) ** 2 * 0.5 + 0.2 * low(s, s.noise(), 4000) * Math.sin((Math.PI * t) / 0.6) ** 2),
};

const bank = new Map(), nap = () => new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = () => { m.port1.close(); r(); }; m.port2.postMessage(0); });
// Makes a constant noise as loud to the ear as a short one.
function even(d) { let e = 0; for (const v of d) e += v * v; const k = Math.min(1, 0.27 / Math.sqrt(e / d.length)); for (let i = 0; i < d.length; i++) d[i] *= k; }
export const SOUND_NAMES = [...Object.keys(RECIPES), ...Object.keys(WEIRD)];
// Building a sound takes a moment, so it happens once, and only when it is needed.
async function getSound(name) {
  if (!bank.has(name)) { const build = RECIPES[name] || WEIRD[name]; if (!build) return null; const d = build(); if (WEIRD[name]) even(d); bank.set(name, d); await nap(); }
  return bank.get(name);
}

// names: extra sounds this video needs. clips: your own sounds, as audio buffers.
export async function makeMixer(ctx, names = [], clips = []) {
  const buffers = {};
  const load = async (list, own = []) => {
    for (const name of [...Object.keys(RECIPES), 'bead', ...list]) { if (buffers[name]) continue; const data = await getSound(name); if (!data) continue; const b = ctx.createBuffer(1, data.length, RATE); b.copyToChannel(data, 0); buffers[name] = b; }
    for (const c of own) buffers[c.name] = c.buffer;
  };
  await load(names, clips);

  const input = ctx.createGain(), master = ctx.createGain(), squash = ctx.createDynamicsCompressor();
  input.gain.value = 2; master.gain.value = LEVEL;
  Object.assign(squash.threshold, { value: -7 }); squash.ratio.value = 3.5; squash.attack.value = 0.003; squash.release.value = 0.16;
  // A short room echo glues the dry sounds together.
  const len = Math.floor(RATE * 0.9), ir = ctx.createBuffer(2, len, RATE), rng = makeRng(5);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (rng.f() * 2 - 1) * Math.exp((-6.5 * i) / len); }
  const room = ctx.createConvolver(); room.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.13;
  input.connect(squash); input.connect(room); room.connect(wet); wet.connect(squash); squash.connect(master); master.connect(ctx.destination);

  return {
    master, load,
    play(e, when) {
      const buf = buffers[e.name]; if (!buf) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = e.rate;
      const g = ctx.createGain(); g.gain.value = e.gain * (e.name === 'boom' ? 0.95 : e.name === 'tick' ? 0.85 : 1.1);
      const p = ctx.createStereoPanner(); p.pan.value = clamp(e.pan, -1, 1);
      src.connect(g); g.connect(p); p.connect(input); src.start(when);
    },
  };
}

// The whole soundtrack of one video, rendered faster than real time.
export async function renderSoundtrack(events, seconds, names, clips) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const mixer = await makeMixer(ctx, names, clips);
  for (const e of events) mixer.play(e, Math.max(0, e.t));
  const buf = await ctx.startRendering();
  // Safety limiter so the boom never crackles.
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.97) for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= 0.97 / peak; }
  return buf;
}
