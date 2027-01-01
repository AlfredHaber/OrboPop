import { TAU, clamp, makeRng } from './util.js';
import { RATE, make, osc, low, high, dec, bump } from './synth.js';
import { noise } from './noises.js';
import { opening } from './packs.js';

// The machines are real recordings (see noises.js), every other sound is made here.
// Preview and saved file go through the same mixer, so they sound the same.

export { RATE };
export const LEVEL = 0.95;

// Instruments. All play middle C (or the C above) and are tuned by the packs.
const C4 = 261.63;
// Partials: [times the note, loudness, how fast it fades].
const chimes = (sec, f, parts, o = {}) => make(sec, (t, s) => { let v = 0; for (const [k, a, d] of parts) v += a * Math.sin(TAU * f * k * t) * dec(t, d); return v * Math.min(1, t / (o.soft || 0.001)) + (o.tap ? o.tap * low(s, s.noise(), 3200) * dec(t, 170) : 0); });
const pluck = (k) => Math.sin(k * Math.PI * 0.29) / k ** 1.35;
const INSTRUMENTS = {
  bead: () => make(0.55, (t, s) => osc(s, 523.25) * dec(t, 9) + 0.35 * Math.sin(TAU * 523.25 * 3.93 * t) * dec(t, 26) + 0.12 * Math.sin(TAU * 523.25 * 9.2 * t) * dec(t, 60) + 0.12 * s.noise() * dec(t, 500)),
  piano: () => make(1.3, (t) => { let v = 0; for (let k = 1; k < 9; k++) v += (Math.sin(TAU * C4 * k * Math.sqrt(1 + 0.0004 * k * k) * t) / k ** 1.25) * dec(t, 2.1 + 1.1 * k); return v * (1 + 0.5 * dec(t, 40)); }),
  musicbox: () => chimes(1.7, C4 * 2, [[1, 1, 3.4], [2, 0.16, 5], [3, 0.1, 8], [5.4, 0.16, 17], [8.9, 0.06, 34]], { tap: 0.25 }),
  // A soft bubble that lands on a clear note.
  popnote: () => make(0.42, (t, s) => (osc(s, C4 * (1 - 0.35 * dec(t, 130))) * dec(t, 13) + 0.22 * osc(s, C4 * 2.01, 'q') * dec(t, 30)) * Math.min(1, t / 0.003) + 0.16 * low(s, s.noise(), 3000) * dec(t, 190)),
  // The triple press. A pop is four of these notes, each a little higher.
  risenote: () => make(0.34, (t, s) => osc(s, 523.25) * dec(t, 18.5) * Math.min(1, t / 0.003)),
  // A ball touches steel: shorter than a blink.
  click: () => make(0.04, (t, s) => osc(s, 2093) * dec(t, 225) * Math.min(1, t / 0.0012) + 0.3 * s.noise() * dec(t, 700)),
  'motor-up': () => make(1.0, (t, s) => { osc(s, 66 + 94 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / 0.95)))); const a = s.p * TAU; return (Math.sin(a) + 0.36 * Math.sin(2 * a) + 0.15 * Math.sin(3 * a)) * Math.min(1, t / 0.22) * Math.min(1, (1.0 - t) / 0.16); }),
  'motor-down': () => make(0.72, (t, s) => { osc(s, 158 - 92 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / 0.68)))); const a = s.p * TAU; return (Math.sin(a) + 0.36 * Math.sin(2 * a) + 0.15 * Math.sin(3 * a)) * Math.min(1, t / 0.1) * Math.min(1, (0.72 - t) / 0.14); }),
  slam: () => make(0.5, (t, s) => osc(s, 95 * dec(t, 1.5)) * dec(t, 11.5) * Math.min(1, t / 0.002) + 0.2 * Math.sin(TAU * 307 * t) * dec(t, 20) + 0.15 * Math.sin(TAU * 756 * t) * dec(t, 20) + 0.13 * Math.sin(TAU * 1899 * t) * dec(t, 32) + 0.1 * s.noise() * dec(t, 260)),
  stairs: () => make(2.0, (t, s) => { const u = t / 0.109, k = Math.floor(u); return osc(s, 404 + 48 * k) * (0.45 + 0.55 * t / 2) * Math.min(1, (u - k) * 20) * dec((u - k) * 0.109, 6) * Math.min(1, (2 - t) / 0.03); }),
  rip: () => make(0.42, (t, s) => s.noise() * dec(t, 15) * Math.min(1, t / 0.001) + 0.5 * osc(s, 138) * dec(t, 8)),
  blast: () => make(2.0, (t, s) => Math.tanh(1.5 * (osc(s, 16 * dec(t, 1.2) + 35) * dec(t, 2) * 0.9 + s.noise() * dec(t, 3.6) * 0.5 + low(s, s.noise(), 3000 * dec(t, 3) + 200) * dec(t, 2.4) * 0.7))),
  kalimba: () => chimes(1.2, C4, [[1, 1, 4.6], [2, 0.2, 7], [3, 0.08, 10], [5.42, 0.16, 26], [8.9, 0.05, 45]], { soft: 0.0015, tap: 0.6 }),
  marimba: () => chimes(1.0, C4, [[1, 1, 6.2], [3.98, 0.3, 17], [9.2, 0.1, 40]], { soft: 0.002, tap: 0.4 }),
  harp: () => make(2.0, (t) => { let v = 0; for (let k = 1; k < 13; k++) v += pluck(k) * Math.sin(TAU * C4 * k * (1 + 0.00012 * k * k) * t) * dec(t, 1.7 + 0.75 * k); return v * Math.min(1, t / 0.002); }),
  handpan: () => chimes(2.2, C4, [[1, 1, 2.1], [1.003, 0.25, 2.1], [2, 0.6, 2.9], [2.006, 0.18, 2.9], [3.01, 0.32, 4.2], [4.1, 0.08, 9]], { soft: 0.003, tap: 0.7 }),
  crystal: () => chimes(2.2, C4 * 2, [[1, 1, 2.3], [1.004, 0.45, 2.3], [2.32, 0.2, 4.2], [4.25, 0.08, 8]], { soft: 0.006 }),
  dream: () => make(1.9, (t) => { let v = 0; for (let k = 1; k < 11; k++) { const a = dec(t, 1.5 + 1.15 * (k - 1)) / k; v += a * (Math.sin(TAU * C4 * k * t) + 0.6 * Math.sin(TAU * C4 * 1.0045 * k * t + k) + 0.6 * Math.sin(TAU * C4 * 0.9955 * k * t + 2 * k)); } return v * Math.min(1, t / 0.007); }),
  // Builds up to the explosion and stops just before it.
  swell: () => make(2.0, (t) => { const u = t / 2; let v = 0; [0.5, 1, 1.25992, 1.49831, 2, 2.51984, 2.99661, 4].forEach((k, i) => { v += clamp(u * 9 - i) * (0.75 + 0.25 * Math.sin(TAU * (4 + 7 * u) * t + i)) * (Math.sin(TAU * C4 * k * t) + 0.3 * u * Math.sin(TAU * C4 * k * 2 * t)) / (1 + 0.25 * i); }); return v * (0.15 + 0.85 * u * u) * (t > 1.86 ? Math.max(0, 1 - (t - 1.86) / 0.06) : 1); }),
};
// The opening of a melody as one sound, for the song storm.
async function tune(id) {
  const { notes, seconds } = opening(id), key = await getSound('piano'), out = new Float32Array(Math.ceil((seconds + 0.5) * RATE));
  for (const [at, n] of notes) { const from = Math.floor(at * RATE), k = 2 ** (n / 12); for (let i = from; i < out.length; i++) { const p = (i - from) * k, a = Math.floor(p); if (a + 1 >= key.length) break; out[i] += key[a] + (key[a + 1] - key[a]) * (p - a); } }
  let peak = 0.0001; for (const v of out) peak = Math.max(peak, Math.abs(v));
  return out.map((v, i) => ((v * 0.9) / peak) * Math.min(1, (out.length - i) / 9600));
}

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
export const SOUND_NAMES = [...Object.keys(RECIPES), ...Object.keys(INSTRUMENTS)];
// Building a sound takes a moment, so it happens once, and only when it is needed.
async function getSound(name) {
  if (!bank.has(name)) { const build = RECIPES[name] || INSTRUMENTS[name] || (name.startsWith('tune-') && (() => tune(name.slice(5)))) || (() => noise(name)); let d; try { d = await build(); } catch { return null; } if (!d) return null; if (!RECIPES[name]) even(d); bank.set(name, d); await nap(); }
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

  const live = new Set(), latest = {}, SOFT = 0.012;
  return {
    master, load,
    // delay: starts later. offset, length: only a piece of the sound. cut: ends the one before.
    // loop: goes on until another event says end (how many seconds it takes to fade), or until stop.
    play(e, when) {
      if (e.end) { const old = latest[e.name]; if (old) { old.g.gain.setValueAtTime(old.loud, when); old.g.gain.linearRampToValueAtTime(0, when + e.end); old.src.stop(when + e.end); delete latest[e.name]; } return; }
      const buf = buffers[e.name]; if (!buf) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = e.rate;
      const g = ctx.createGain(), loud = e.gain * (e.name === 'boom' ? 0.95 : e.name === 'tick' ? 0.85 : 1.1); g.gain.value = loud;
      const p = ctx.createStereoPanner(); p.pan.value = clamp(e.pan, -1, 1);
      src.connect(g); g.connect(p); p.connect(input);
      let at = when + (e.delay || 0);
      if (e.loop) {
        src.loop = true; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.08); src.start(at, (e.offset || 0) % buf.duration); latest[e.name] = { g, src, loud };
        if (e.stop) { g.gain.setValueAtTime(loud, at + e.stop - 0.5); g.gain.linearRampToValueAtTime(0, at + e.stop); src.stop(at + e.stop); }
      } else if (e.length) {
        // Pieces of a song follow each other without a gap, melting into the next one.
        const end = latest[e.name]; if (end && Math.abs(at - end) < 0.1) at = end; latest[e.name] = at + e.length;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + SOFT); g.gain.setValueAtTime(loud, at + e.length); g.gain.linearRampToValueAtTime(0, at + e.length + SOFT);
        src.start(at, e.offset, e.length + SOFT);
      } else src.start(at);
      if (e.cut) { const old = latest[e.name]; if (old) { old.g.gain.setValueAtTime(old.loud, at); old.g.gain.linearRampToValueAtTime(0, at + SOFT); old.src.stop(at + SOFT); } latest[e.name] = { g, src, loud }; }
      live.add(src); src.onended = () => live.delete(src);
    },
    // Ends everything that is still sounding.
    stop() { for (const s of live) { try { s.stop(); } catch { /* already over */ } } live.clear(); for (const k in latest) delete latest[k]; },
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
