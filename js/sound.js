import { TAU, clamp, makeRng } from './util.js';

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

const RECIPES = {
  bounce: () => make(0.22, (t, s) => osc(s, 620 + 260 * dec(t, 60)) * dec(t, 24) + 0.35 * osc(s, 1900, 'q') * dec(t, 70)),
  tick: () => make(0.07, (t, s) => osc(s, 2300) * dec(t, 95) + 0.5 * osc(s, 3650, 'q') * dec(t, 130) + 0.25 * s.noise() * dec(t, 400)),
  pop: () => make(0.13, (t, s) => osc(s, 340 + 620 * (1 - dec(t, 38))) * dec(t, 34) + 0.2 * s.noise() * dec(t, 260)),
  drop: () => make(0.3, (t, s) => osc(s, 760 - 1100 * t + 200 * dec(t, 40)) * dec(t, 13)),
  wind: () => make(0.42, (t, s) => low(s, high(s, s.noise(), 300), 500 + 3000 * t) * Math.sin(Math.PI * Math.min(1, t / 0.42)) ** 2),
  whoosh: () => make(0.4, (t, s) => low(s, high(s, s.noise(), 400), 3200 * dec(t, 6) + 300) * dec(t, 9)),
  stretch: () => make(0.42, (t, s) => { const f = 130 + 340 * t; return (osc(s, f) + 0.5 * Math.sin(s.p * TAU * 2.01)) * (0.55 + 0.45 * Math.sin(t * 190)) * Math.sin((Math.PI * t) / 0.42); }),
  tongue: () => make(0.2, (t, s) => osc(s, 1500 * dec(t, 16) + 160) * dec(t, 18) + 0.6 * high(s, s.noise(), 1500) * bump(t, 0.02, 0.014)),
  gulp: () => make(0.34, (t, s) => osc(s, 190 + 240 * bump(t, 0.09, 0.05) + 620 * bump(t, 0.24, 0.05)) * (bump(t, 0.08, 0.05) + 0.9 * bump(t, 0.23, 0.05))),
  slap: () => make(0.26, (t, s) => high(s, s.noise(), 900) * dec(t, 55) + 0.8 * osc(s, 210 * dec(t, 10) + 70) * dec(t, 20)),
  inhale: () => make(0.44, (t, s) => low(s, high(s, s.noise(), 500), 900 + 3800 * t * t * 5) * (t / 0.44) ** 1.5 + 0.25 * osc(s, 240 + 500 * t) * (t / 0.44)),
  sneeze: () => make(0.6, (t, s) => low(s, high(s, s.noise(), 700), 7000 * dec(t, 5) + 500) * dec(t, 8) + 0.55 * osc(s, 620 * dec(t, 7) + 120) * dec(t, 10)),
  servo: () => make(0.42, (t, s) => { const f = 210 + 900 * t; osc(s, f); return (((s.p % 1) * 2 - 1) * 0.4 + Math.sin(s.p * TAU * 3) * 0.35) * Math.sin((Math.PI * t) / 0.42) * 0.8; }),
  clank: () => make(0.6, (t, s) => { let v = 0.9 * osc(s, 130 * dec(t, 14) + 48) * dec(t, 16); for (const [f, r, a] of [[523, 11, 0.4], [1187, 14, 0.35], [1911, 19, 0.28], [3270, 28, 0.2]]) v += Math.sin(TAU * f * t) * dec(t, r) * a; return v + 0.7 * s.noise() * dec(t, 120); }),
  lever: () => make(0.4, (t, s) => 0.6 * s.noise() * bump(t, 0.03, 0.006) + 0.35 * osc(s, 95 + 60 * t) * Math.sin((Math.PI * t) / 0.4) + 0.25 * Math.sin(TAU * 2900 * t) * bump(t % 0.05, 0.004, 0.002)),
  ding: () => make(1.3, (t, s) => { let v = 0; for (const [f, r, a] of [[2093, 3.6, 0.6], [4190, 5.5, 0.3], [5652, 8, 0.18], [1046, 5, 0.2]]) v += Math.sin(TAU * f * t) * dec(t, r) * a; return v + 0.7 * osc(s, 170 * dec(t, 18) + 60) * dec(t, 20); }),
  spinup: () => make(0.44, (t, s) => { const f = 150 + 1500 * t * t * 3; return osc(s, f) * (0.5 + 0.5 * Math.sin(TAU * (9 + 42 * t) * t)) * (t / 0.44); }),
  fling: () => make(0.5, (t, s) => low(s, high(s, s.noise(), 500), 5200 * dec(t, 7) + 400) * dec(t, 8) + 0.5 * osc(s, 980 * dec(t, 5) + 140) * dec(t, 9) * (0.6 + 0.4 * Math.sin(TAU * 26 * t))),
  zap: () => make(0.45, (t, s) => { osc(s, 1500 * dec(t, 11) + 90); return (((s.p % 1) * 2 - 1) * 0.55 + Math.sin(s.p * TAU) * 0.6) * dec(t, 9); }),
  boing: () => make(0.46, (t, s) => osc(s, 190 + 330 * t + 60 * Math.sin(TAU * 17 * t) * dec(t, 4)) * dec(t, 5)),
  stomp: () => make(0.5, (t, s) => osc(s, 150 * dec(t, 13) + 42) * dec(t, 9) + 0.4 * low(s, s.noise(), 900) * dec(t, 24)),
  thud: () => make(0.5, (t, s) => osc(s, 120 * dec(t, 11) + 38) * dec(t, 9) + 0.35 * low(s, s.noise(), 600) * dec(t, 26)),
  coins: () => make(0.6, (t) => { let v = 0; for (let i = 0; i < 6; i++) { const u = t - i * 0.055; if (u > 0) v += (Math.sin(TAU * (3100 + i * 410) * u) + 0.6 * Math.sin(TAU * (4700 + i * 530) * u)) * dec(u, 24); } return v; }),
  // Tension
  alarm: () => make(0.5, (t, s) => osc(s, t % 0.25 < 0.125 ? 740 : 560) * 0.6 * Math.min(1, dec(t - 0.3, 12))),
  riser: () => make(2.75, (t, s) => {
    const u = t / 2.75, f = 90 * 2 ** (u * 3.2);
    const tone = osc(s, f) * 0.45 + osc(s, f * 1.505, 'q') * 0.3;
    const air = low(s, high(s, s.noise(), 400), 500 + 7500 * u * u) * 0.75;
    const trem = 0.65 + 0.35 * Math.sin(TAU * (5 + 13 * u) * t);
    return (tone + air) * trem * (0.12 + 0.88 * u * u) * (t > 2.58 ? Math.max(0, 1 - (t - 2.58) / 0.07) : 1); // a beat of silence before the boom
  }),
  heart: () => make(0.34, (t, s) => osc(s, 88 * dec(t, 9) + 44) * (bump(t, 0.04, 0.035) + 0.75 * bump(t, 0.19, 0.04))),
  crack: () => make(0.4, (t, s) => high(s, s.noise(), 1800) * (dec(t, 60) + 0.7 * bump(t, 0.06, 0.006) + 0.5 * bump(t, 0.11, 0.008) + 0.35 * bump(t, 0.19, 0.006)) + 0.3 * Math.sin(TAU * 2700 * t) * dec(t, 40)),
  // Explosion and endings
  boom: () => make(2.8, (t, s) => Math.tanh(1.8 * (osc(s, 130 * dec(t, 6) + 31) * dec(t, 1.9) * 1.1 + low(s, s.noise(), 5200 * dec(t, 4.2) + 130) * dec(t, 2.2) * 1.5 + s.noise() * dec(t, 42) * 0.8))),
  splat: () => make(0.6, (t, s) => low(s, s.noise(), 1500 * dec(t, 7) + 260) * dec(t, 9) * 1.6 + osc(s, 170 * dec(t, 14) + 52) * dec(t, 12) + 0.6 * high(s, s.noise(), 3000) * (dec(t, 80) + 0.6 * bump(t, 0.05, 0.008))),
  squeak: () => make(1.35, (t, s) => osc(s, 1050 - 420 * t + 70 * Math.sin(TAU * 7 * t) + 26 * Math.sin(TAU * 43 * t)) * (0.6 + 0.4 * Math.sin(TAU * 43 * t)) * Math.sin((Math.PI * t) / 1.35) * 0.6),
  suck: () => make(1.65, (t, s) => { const u = t / 1.65; return (low(s, high(s, s.noise(), 250), 350 + 5200 * u ** 3) * 1.1 + osc(s, 60 + 620 * u ** 3) * 0.5) * u ** 1.6; }),
  sparkle: () => make(1.1, (t) => { let v = 0; [1568, 2093, 2637, 3136, 4186].forEach((f, i) => { const u = t - i * 0.06; if (u > 0) v += Math.sin(TAU * f * u) * dec(u, 5) * 0.4; }); return v; }),
  cough: () => make(0.55, (t, s) => low(s, high(s, s.noise(), 350), 1700) * (bump(t, 0.05, 0.035) + 0.85 * bump(t, 0.27, 0.05)) * 1.3 + 0.35 * osc(s, 170) * (bump(t, 0.05, 0.03) + bump(t, 0.27, 0.045))),
  rattle: () => make(0.45, (t, s) => high(s, s.noise(), 1500) * Math.max(0, Math.sin(TAU * 21 * t)) ** 6 * Math.sin((Math.PI * t) / 0.45)),
  launch: () => make(1.0, (t, s) => low(s, high(s, s.noise(), 250), 900 + 3500 * t) * dec(t, 2.3) + 0.4 * osc(s, 300 + 1500 * t) * dec(t, 2.6) * 0.6),
  firework: () => make(1.0, (t, s) => osc(s, 150 * dec(t, 13) + 48) * dec(t, 9) + low(s, s.noise(), 4000 * dec(t, 6) + 300) * dec(t, 9) + 0.32 * s.noise() * (Math.sin(t * 9000 + 40 * Math.sin(t * 700)) > 0.93 ? 1 : 0) * dec(t, 3)),
  draw: () => make(0.6, (t, s) => osc(s, 420 + 900 * t) * Math.sin((Math.PI * t) / 0.6) ** 2 * 0.5 + 0.2 * low(s, s.noise(), 4000) * Math.sin((Math.PI * t) / 0.6) ** 2),
  popin: () => make(0.24, (t, s) => osc(s, 260 + 700 * (1 - dec(t, 22))) * dec(t, 15)),
};

let bank = null;
// Building all sounds takes a moment, so it happens once and in small slices.
export async function loadBank() {
  bank ||= (async () => {
    const out = {};
    for (const [name, build] of Object.entries(RECIPES)) { out[name] = build(); await new Promise((r) => setTimeout(r)); }
    return out;
  })();
  return bank;
}

export async function makeMixer(ctx) {
  const raw = await loadBank(), buffers = {};
  for (const [name, data] of Object.entries(raw)) { const b = ctx.createBuffer(1, data.length, RATE); b.copyToChannel(data, 0); buffers[name] = b; }

  const input = ctx.createGain(), master = ctx.createGain(), squash = ctx.createDynamicsCompressor();
  input.gain.value = 0.8; master.gain.value = LEVEL;
  Object.assign(squash.threshold, { value: -7 }); squash.ratio.value = 3.5; squash.attack.value = 0.003; squash.release.value = 0.16;
  // A short room echo glues the dry sounds together.
  const len = Math.floor(RATE * 0.9), ir = ctx.createBuffer(2, len, RATE), rng = makeRng(5);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (rng.f() * 2 - 1) * Math.exp((-6.5 * i) / len); }
  const room = ctx.createConvolver(); room.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.13;
  input.connect(squash); input.connect(room); room.connect(wet); wet.connect(squash); squash.connect(master); master.connect(ctx.destination);

  return {
    master,
    play(e, when) {
      const buf = buffers[e.name]; if (!buf) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = e.rate;
      const g = ctx.createGain(); g.gain.value = e.gain * (e.name === 'boom' ? 1.25 : 1.1);
      const p = ctx.createStereoPanner(); p.pan.value = clamp(e.pan, -1, 1);
      src.connect(g); g.connect(p); p.connect(input); src.start(when);
    },
  };
}

// The whole soundtrack of one video, rendered faster than real time.
export async function renderSoundtrack(events, seconds) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const mixer = await makeMixer(ctx);
  for (const e of events) mixer.play(e, Math.max(0, e.t));
  const buf = await ctx.startRendering();
  // Safety limiter so the boom never crackles.
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.97) for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= 0.97 / peak; }
  return buf;
}
