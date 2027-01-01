import { makeRng, clamp } from './util.js';
import { GRAINS } from './noises.js';

// What you hear. The video sends out small events ("the machine closes", "a ball
// touched the border", "these balls doubled"). Each belongs to one of four parts,
// and every part has its own sound, its own switch and its own volume.
//
//   bg    background sound: the machine
//   pop   every time balls double
//   wall  every time a ball touches the border
//   boom  the explosion and what leads up to it

export const PARTS = {
  bg: { label: 'Background sound', hint: 'The machine, in time with every move' },
  pop: { label: 'Pop sound', hint: 'Every time balls double' },
  wall: { label: 'Border sound', hint: 'Every time a ball touches the border' },
  boom: { label: 'Explosion sound', hint: 'The big ending' },
};
export const PART_IDS = Object.keys(PARTS);

// Machines, made of real recordings. bed: motors that never stop, as [sound, loudness,
// speed]. up: it starts to close. hit: steel meets steel, never the same one twice.
// push: how hard the pump works during the crush. step: a few balls give way. down: it opens.
const MACHINES = {
  hydraulic: { label: 'Hydraulic press', bed: [['pump', 0.14, 1]], up: ['valve', 0.2, 0.8], hit: ['strike', 'clunk', 'clank'], hard: 0.62, push: [0.42, 1], step: ['snap', 'punch'], down: ['exhaust', 0.26, 0.85] },
  air: { label: 'Air press', bed: [['pump', 0.075, 1.3]], up: ['valve', 0.36, 1.1], hit: ['clank', 'punch', 'clunk'], hard: 0.55, push: [0.26, 1.25], step: ['snap'], down: ['exhaust', 0.42, 1.1] },
  punch: { label: 'Punch press', bed: [['strokes', 0.15, 1.1], ['pump', 0.07, 0.9]], up: ['valve', 0.14, 1.2], hit: ['punch', 'clunk', 'punch', 'clank'], hard: 0.66, push: [0.26, 1.1], step: ['punch', 'snap'], down: ['exhaust', 0.18, 1.2] },
  motor: { label: 'Triple press', bed: [] }, // made in sound.js: a motor that winds up, a heavy slam, and back
  gears: { label: 'Gear machine', bed: [['strokes', 0.24, 0.9], ['pump', 0.1, 0.8]], up: ['valve', 0.12, 0.7], hit: ['clunk', 'clank'], hard: 0.45, push: [0.22, 0.85], step: ['snap'], down: ['exhaust', 0.16, 0.8] },
};
// Which one each machine of the video is, and how deep it sounds.
const BODY = { triple: ['motor', 1], rams: ['hydraulic', 1], jaws: ['hydraulic', 0.88], star: ['hydraulic', 0.94], beads: ['hydraulic', 1.06], bloom: ['punch', 0.95], scissors: ['punch', 1.15], relay: ['air', 1.08], crane: ['air', 1], carousel: ['air', 0.92], mill: ['gears', 1], roller: ['gears', 0.88], oval: ['gears', 0.94], nails: ['air', 1.12], spiral: ['punch', 0.9], zipper: ['hydraulic', 1.02], wreckers: ['punch', 0.8], piano: ['air', 1.04] };

// Instruments. inst: made in sound.js. key: steps up or down. up: how high the
// small hits sing. road: the chords, one after the other.
const I = [0, 4, 7, 12], VI = [-3, 0, 4, 9], IV = [-7, 0, 5, 9], V = [-5, 2, 7, 11], III = [-8, -1, 4, 7];
const TUNED = {
  // line: a melody of its own. Every ball that pops plays the next note.
  popsong: { label: 'Pop melody', inst: 'popnote', key: 0, up: 0, gain: 0.95, road: [VI, IV, I, V], line: [-3, 0, 4, 7, 4, 0, 2, 4, -5, -1, 2, 7, 5, 4, 2, -1, -7, -3, 0, 5, 4, 0, -3, 0, -5, -1, 2, 4, 2, -1, -5, 2] },
  musicbox: { label: 'Music box', inst: 'musicbox', key: 0, up: 0, gain: 0.6, road: [I, VI, IV, V] },
  kalimba: { label: 'Kalimba', inst: 'kalimba', key: 2, up: 12, gain: 0.72, road: [I, IV, VI, V] },
  marimba: { label: 'Marimba', inst: 'marimba', key: -3, up: 12, gain: 0.78, road: [VI, IV, I, V] },
  harp: { label: 'Harp', inst: 'harp', key: 5, up: 12, gain: 0.72, road: [I, III, IV, V] },
  handpan: { label: 'Handpan', inst: 'handpan', key: -5, up: 12, gain: 0.7, road: [VI, I, III, IV] },
  crystal: { label: 'Crystal', inst: 'crystal', key: 3, up: 0, gain: 0.55, road: [IV, I, V, VI] },
  dream: { label: 'Dream', inst: 'dream', key: -2, up: 12, gain: 0.66, road: [IV, V, VI, I] },
};
const tuned = Object.entries(TUNED).map(([id, m]) => [id, m.label]), grains = Object.entries(GRAINS).map(([id, g]) => [id, g[0]]);
// The samples of each part.
export const SAMPLES = {
  bg: Object.entries(MACHINES).map(([id, m]) => [id, m.label]),
  pop: [['rise', 'Rising pops'], ...grains, ['ting', 'Glass ting'], ['classic', 'Classic'], ...tuned, ['song', 'Guess the song'], ['storm', 'Song storm']],
  wall: [['tap', 'Soft tap'], ['glass', 'Glass ticks'], ['clicks', 'Tiny clicks'], ...grains, ...tuned, ['song', 'Guess the song']],
  boom: [['classic', 'Big boom'], ['bass', 'Deep bass'], ['fireworks', 'Fireworks'], ['sparkle', 'Sparkle'], ['heat', 'Red hot blast']],
};
export const usual = (part, machine) => ({ bg: BODY[machine][0], pop: machine === 'oval' ? 'popsong' : machine === 'triple' ? 'rise' : 'bubbles', wall: machine === 'triple' ? 'clicks' : 'tap', boom: machine === 'triple' ? 'heat' : 'classic' })[part];
// Every crush climbs four steps, and the next one starts a step higher.
const CLIMB = [-5, -3, 0, 2, 4, 7, 9, 12, 14, 16];
// How the tiny clicks are tuned, compared with the one that is made.
const CLICKS = [0.762, 1, 1.191, 1.389, 1.677, 2.003];
export const clipId = (kind) => (/^clip:\d+$/.test(kind) ? +kind.slice(5) : 0);

// Old melodies that belong to everyone, as steps above middle C. beats and speed
// give the rhythm of the opening, which is all that the storm plays.
const SONGS = {
  elise: { label: 'Für Elise', notes: [16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 8, 11, 12, 4, 16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 12, 11, 9], beats: [1, 1, 1, 1, 1, 1, 1, 1, 4], speed: 0.18 },
  king: { label: 'Mountain King', notes: [9, 11, 12, 14, 16, 12, 16, 15, 11, 15, 14, 10, 14, 9, 11, 12, 14, 16, 12, 16, 21, 19, 16, 12, 16, 19], beats: [1, 1, 1, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2], speed: 0.17 },
  joy: { label: 'Ode to Joy', notes: [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, 0, 0], beats: [1, 1, 1, 1, 1, 1, 1, 2], speed: 0.28 },
  twinkle: { label: 'Twinkle Twinkle', notes: [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0, 7, 7, 5, 5, 4, 4, 2, 7, 7, 5, 5, 4, 4, 2], beats: [1, 1, 1, 1, 1, 1, 2], speed: 0.3 },
  bells: { label: 'Jingle Bells', notes: [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 4, 2, 2, 4, 2, 7], beats: [1, 1, 2, 1, 1, 2, 1, 1, 1.5, 0.5, 3], speed: 0.18 },
  birthday: { label: 'Happy Birthday', notes: [0, 0, 2, 0, 5, 4, 0, 0, 2, 0, 7, 5, 0, 0, 12, 9, 5, 4, 2, 10, 10, 9, 5, 7, 5], beats: [0.75, 0.25, 1, 1, 1, 2], speed: 0.42 },
  cancan: { label: 'Can-Can', notes: [0, 2, 5, 4, 2, 7, 7, 7, 9, 4, 5, 2, 2, 2, 5, 4, 2, 0, 12, 11, 9, 7, 5, 4, 2], beats: [4, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 2], speed: 0.13 },
  jacques: { label: 'Frère Jacques', notes: [0, 2, 4, 0, 0, 2, 4, 0, 4, 5, 7, 4, 5, 7, 7, 9, 7, 5, 4, 0, 7, 9, 7, 5, 4, 0, 0, -5, 0, 0, -5, 0], beats: [1, 1, 1, 1, 1, 1, 1, 1], speed: 0.29 },
  turkish: { label: 'Turkish March', notes: [11, 9, 8, 9, 12, 14, 12, 11, 12, 16, 17, 16, 15, 16, 23, 21, 20, 21, 23, 21, 20, 21, 24], beats: [1, 1, 1, 1, 4, 1, 1, 1, 1, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3], speed: 0.115 },
  fifth: { label: "Beethoven's Fifth", notes: [7, 7, 7, 3, 5, 5, 5, 2, 7, 7, 7, 3, 8, 8, 8, 7, 15, 15, 15, 12], beats: [1, 1, 1, 5, 1, 1, 1, 5], speed: 0.17 },
  swan: { label: 'Swan Lake', notes: [16, 9, 11, 12, 14, 16, 12, 16, 12, 16, 9, 12, 9, 5, 12, 9], beats: [4, 1, 1, 1, 1, 3, 1, 3, 1, 3], speed: 0.16 },
  entertainer: { label: 'The Entertainer', notes: [2, 3, 4, 12, 4, 12, 4, 12, 12, 14, 15, 16, 12, 14, 16, 11, 14, 12], beats: [1, 1, 1, 2, 1, 2, 1, 4], speed: 0.17 },
};
export const SONG_LIST = Object.entries(SONGS).map(([id, s]) => [id, s.label]);
export const songOf = (seed) => SONG_LIST[seed % SONG_LIST.length][0];
export const usesSong = (r) => ['pop', 'wall'].some((p) => r.mix[p].on && ['song', 'storm'].includes(r.mix[p].kind));
// When each note of the opening plays: [seconds, steps], and how long it lasts.
export function opening(id) { const s = SONGS[id], notes = []; let t = 0; s.beats.forEach((b, i) => { notes.push([t, s.notes[i]]); t += b * s.speed; }); return { notes, seconds: t + 0.35 }; }

// Your own sounds: when each one plays, and how it behaves when pops pile up.
export const MOMENTS = {
  bg: { loop: 'Always repeating', work: 'Every time the machine closes' },
  pop: { split: 'Every pop' }, wall: { bounce: 'Every touch' },
  boom: { boom: 'At the explosion', full: 'When it is full' },
};
export const partOf = (when) => PART_IDS.find((p) => when in MOMENTS[p]) || 'pop';
export const once = (when) => partOf(when) === 'boom' || partOf(when) === 'bg';
export const WAYS = {
  stack: ['Pile up', 'Every time, it starts again on top of the last one.'],
  restart: ['Restart', 'Every time, it is cut and starts again.'],
  flow: ['Keep going', 'Every time, it plays a bit more of the song.'],
};

const OWNER = {
  'm-up': 'bg', 'm-hit': 'bg', 'm-press': 'bg', 'm-down': 'bg', 'm-step': 'bg', 'm-turn': 'bg', 'm-thud': 'bg', 'm-grind': 'bg', knock: 'bg', broke: 'bg', back: 'bg',
  burst: 'pop', pop: 'pop', bounce: 'wall', tick: 'wall', clack: 'wall', bead: 'wall', touch: 'wall',
  brim: 'boom', riser: 'boom', heart: 'boom', crack: 'boom', jam: 'boom', boom: 'boom', firework: 'boom',
};
const PENTA = [0, 2, 4, 7, 9];
const step = (n) => PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5);

// Turns the events of one video into sounds, always the same way for the same
// video, so the saved file sounds exactly like the preview.
export class Director {
  constructor(recipe, clips = []) {
    this.recipe = recipe; this.rng = makeRng(recipe.seed ^ 0xb0b); this.last = {}; this.note = 0;
    this.live = []; this.heads = {}; this.chord = -1; this.walk = 5; this.count = 0; this.gone = false; this.turn = 0; this.deep = BODY[recipe.machine][1];
    this.on = {}; this.kind = {}; this.vol = {}; this.clip = {};
    for (const p of PART_IDS) {
      const m = recipe.mix[p], id = clipId(m.kind), own = id && clips.find((c) => c.id === id);
      this.on[p] = m.on; this.vol[p] = m.vol; this.kind[p] = id && !own ? usual(p, recipe.machine) : m.kind; this.clip[p] = own || null;
    }
    if (this.kind.pop === 'storm') this.clip.pop = { name: `tune-${recipe.song}`, how: 'stack', seconds: opening(recipe.song).seconds };
    // Everything that sings stays in one key, so any mix of hits sounds right together.
    this.music = (this.on.pop && TUNED[this.kind.pop]) || null; this.tone = this.music || TUNED[this.kind.wall];
  }
  // All sounds this video can need, besides the usual ones.
  static needs(recipe) {
    const out = [];
    for (const p of PART_IDS) {
      const m = recipe.mix[p]; if (!m.on) continue;
      const k = clipId(m.kind) ? usual(p, recipe.machine) : m.kind;
      if (k === 'motor') out.push('motor-up', 'motor-down', 'slam', 'click'); else if (k === 'rise') out.push('risenote'); else if (k === 'clicks') out.push('click'); else if (k === 'heat') out.push('stairs', 'rip', 'blast');
      else if (p === 'bg') { const m = MACHINES[k]; out.push(...[...m.bed.map((b) => b[0]), m.up[0], ...m.hit, ...m.step, m.down[0], 'squeeze', 'stop'].map((s) => `steel-${s}`)); }
      else if (k === 'ting' || k === 'glass') out.push('glass', 'ting');
      else if (GRAINS[k]) out.push(k, ...(p === 'pop' ? [`${k}-some`, `${k}-many`] : []));
      else if (TUNED[k]) out.push(TUNED[k].inst, 'swell'); else if (k === 'song') out.push('piano'); else if (k === 'storm') out.push(`tune-${recipe.song}`);
    }
    return [...new Set(out)];
  }

  wait(key, t, gap) { if (t - (this.last[key] ?? -9) < gap) return true; this.last[key] = t; return false; }

  // What has to be running at second t, whatever happens in the video.
  bed(t = 0) {
    const m = MACHINES[this.kind.bg], c = this.clip.bg; if (!this.on.bg) return [];
    if (c) return c.when === 'loop' ? [{ name: c.name, gain: 0.42 * this.vol.bg, rate: 1, pan: 0, loop: true, offset: t }] : [];
    return this.gone ? [] : m.bed.map(([s, gain, rate]) => ({ name: `steel-${s}`, gain: gain * this.vol.bg, rate: rate * (0.5 + 0.5 * this.deep), pan: 0, loop: true, offset: t }));
  }

  play(events, t) {
    const all = []; this.counted = events.some((e) => e.name === 'touch');
    for (const e of events) {
      const p = OWNER[e.name] || 'boom'; // creatures, and everything else in an ending
      if (e.name === 'broke' || e.name === 'back') this.gone = e.name === 'broke';
      if (!this.on[p]) continue;
      const out = []; this[p](e, t, out);
      for (const o of out) { o.gain *= this.vol[p]; all.push(o); }
      if (e.name === 'back') all.push(...this.bed(t));
    }
    return all;
  }

  // ---- the machine -------------------------------------------------------------------

  bg(e, t, out) {
    const m = MACHINES[this.kind.bg], c = this.clip.bg, n = e.name;
    if (c) {
      // The gears never close, so there it follows the crushing.
      const cue = ['mill', 'roller', 'oval'].includes(this.recipe.machine) ? 'm-press' : 'm-up';
      if (c.when === 'work' && n === cue && !this.wait('work', t, 0.15)) out.push({ name: c.name, gain: 0.9, rate: 1, pan: 0, cut: true });
      return;
    }
    if (this.kind.bg === 'motor') {
      const put = (name, gain, rate = 1, o = {}) => out.push({ name, gain, rate, pan: 0, ...o }), quiet = () => { for (const s of ['motor-up', 'motor-down']) out.push({ name: s, gain: 1, rate: 1, pan: 0, end: 0.04 }); };
      // The motor is as long as the move, so it always ends in the slam.
      if (n === 'm-up' && !this.wait(n, t, 0.05)) put('motor-up', 0.27, clamp(1 / (e.k || 1), 0.8, 1.7), { cut: true });
      else if (n === 'm-hit' && !this.wait(n, t, 0.05)) { quiet(); put('slam', 1.15, this.rng.range(0.98, 1.02)); }
      else if (n === 'm-down' && !this.wait(n, t, 0.2)) put('motor-down', 0.27, 1, { cut: true });
      else if (n === 'broke') { quiet(); put('slam', 1, 0.8); } else if (n === 'm-thud') put('slam', 0.5, 1.2);
      else if (n === 'knock' && !(this.on.wall && this.kind.wall === 'clicks') && !this.wait(n, t, 0.03)) put('click', 0.15 + 0.15 * this.rng.f(), this.rng.pick(CLICKS) * this.rng.range(0.985, 1.015), { pan: e.pan });
      return;
    }
    // Real steel never sounds the same twice.
    const say = (s, gain, rate = 1, o = {}) => out.push({ name: `steel-${s}`, gain, rate: rate * this.deep * this.rng.range(0.95, 1.05), pan: e.pan * 0.7, ...o });
    if (n === 'broke') { for (const [s] of m.bed) out.push({ name: `steel-${s}`, gain: 1, rate: 1, pan: 0, end: 0.35 }); out.push({ name: 'steel-squeeze', gain: 1, rate: 1, pan: 0, end: 0.1 }); say('stop', 0.6); }
    else if (n === 'm-up') { if (!this.wait(n, t, 0.05)) say(m.up[0], m.up[1] * e.gain, m.up[2]); }
    else if (n === 'm-turn') say(m.up[0], 0.55 * m.up[1] * e.gain, 0.75 * m.up[2]);
    else if (n === 'm-hit') { if (this.wait(n, t, 0.05)) return; say(m.hit[this.turn++ % m.hit.length], m.hard * e.gain); out.push({ name: 'thud', gain: 0.3 * e.gain, rate: 0.9 * this.deep, pan: 0 }); }
    else if (n === 'm-press') { if (!this.wait(n, t, 0.12)) say('squeeze', m.push[0] * e.gain, m.push[1], { cut: true }); }
    else if (n === 'm-step') { if (!this.wait(n, t, 0.05)) say(m.step[this.turn++ % m.step.length], 0.34 * e.gain, this.rng.range(0.75, 1.15)); }
    else if (n === 'm-down') { if (this.wait(n, t, 0.05)) return; out.push({ name: 'steel-squeeze', gain: 1, rate: 1, pan: 0, end: 0.14 }); say(m.down[0], m.down[1] * e.gain, m.down[2]); }
    else if (n === 'm-thud') say('clunk', 0.42 * e.gain, 0.85); else if (n === 'm-grind') say('snap', 0.5 * e.gain, 0.6);
    else if (n === 'knock' && !this.wait(n, t, 0.07)) out.push({ ...e, name: 'tick', gain: 0.32 * e.gain, rate: e.rate * 0.6 });
  }

  // ---- balls doubling -------------------------------------------------------------------

  pop(e, t, out) {
    const { pop } = this.kind, c = this.clip.pop, k = e.k || 1, next = e.more ? { ...e, name: 'pop' } : e; // the same handful going on is a smaller hit
    if (c) { this.own(c, next, t, out); return; }
    if (this.music) { this.tune(this.music, next, t, out); return; }
    if (pop === 'song') { this.melody(e, t, out); return; }
    if (pop === 'rise') {
      const note = (i, gain, delay) => out.push({ name: 'risenote', gain, rate: 2 ** (CLIMB[Math.min(i, CLIMB.length - 1)] / 12), pan: e.pan * 0.4, delay });
      if (next.name === 'pop') { if (e.name === 'pop' && !this.wait('rise', t, 0.09)) note(3 + (this.note++ % 6), 0.2, 0); return; }
      if (this.wait('rise', t, 0.16)) return; const from = Math.min(6, this.count++); for (let i = 0; i < 4; i++) note(from + i, 0.24 + 0.035 * i, i * 0.05); return;
    }
    if (pop === 'ting') {
      if (e.name === 'pop') out.push({ name: 'glass', gain: 0.4, rate: this.rng.range(0.8, 1.3), pan: e.pan });
      else {
        // One clear ting for every crush, then the balls trickle out.
        if (!this.wait('ting', t, e.more ? 0.45 : 0.05)) out.push({ name: 'ting', gain: 0.8, rate: this.rng.range(0.95, 1.07), pan: e.pan * 0.6 });
        for (let i = 0, late = 0.02; i < Math.min(6, k); i++) { out.push({ name: 'glass', gain: 0.34, rate: 2 ** this.rng.range(-0.38, 0.38), pan: e.pan + this.rng.range(-0.3, 0.3), delay: late }); late += this.rng.range(0.012, 0.04); }
      }
      return;
    }
    if (e.name === 'pop') { out.push({ ...e, name: GRAINS[pop] ? pop : 'pop', gain: e.gain * 0.8 }); return; }
    this.count++;
    if (pop === 'classic' && e.more) { out.push({ ...e, gain: e.gain * 0.5 }); for (let i = 0; i < Math.min(4, k); i++) out.push({ name: 'pop', gain: 0.35, rate: 0.8 + this.rng.f() * 0.7, pan: e.pan, delay: i * 0.03 }); }
    else if (pop === 'classic') {
      out.push(e, { name: 'chime', gain: 0.3, rate: 2 ** (PENTA[this.count % 5] / 12 + Math.floor(this.count / 5) % 6 * 0.25 - 0.25), pan: e.pan });
      for (let i = 0; i < Math.min(5, k); i++) out.push({ name: 'pop', gain: 0.35, rate: 0.8 + this.rng.f() * 0.7, pan: e.pan });
    } else if (k <= 6) {
      // Few balls: you hear every single one of them.
      for (let i = 0, late = 0; i < 2 * k; i++) { out.push({ name: pop, gain: 0.85, rate: 0.85 + 0.45 * this.rng.f(), pan: e.pan + (this.rng.f() - 0.5) * 0.5, delay: late }); late += this.rng.range(0.022, 0.06) * (k > 3 ? 0.6 : 1); }
    } else out.push({ name: `${pop}-${k < 45 || e.more ? 'some' : 'many'}`, gain: e.more ? 0.68 : 0.85, rate: 0.94 + 0.14 * this.rng.f(), pan: e.pan * 0.6 });
  }

  // ---- balls touching the border ------------------------------------------------------------

  wall(e, t, out) {
    const { wall } = this.kind, c = this.clip.wall, many = e.name === 'tick';
    // Glass: every single touch is heard, each a little higher or lower, until it rains.
    // Tiny clicks: every ball that touches anything, until it sounds like a shower.
    if (!c && wall === 'clicks' && (e.name === 'touch' || e.name === 'clack')) {
      if (this.last.click === t) return; this.last.click = t; const k = e.k > 2 ? 1 + (this.rng.f() < 0.75) : this.rng.f() < 0.85 ? 1 : 0;
      for (let i = 0; i < k; i++) out.push({ name: 'click', gain: 0.25 * this.rng.range(0.55, 1.25), rate: this.rng.pick(CLICKS) * this.rng.range(0.985, 1.015), pan: clamp(e.pan * 0.5 + this.rng.range(-0.3, 0.3), -0.8, 0.8), delay: this.rng.f() / 60 });
      return;
    }
    if (e.name === 'clack') return;
    if (e.name === 'touch') {
      if (c || wall !== 'glass') return;
      this.rain = (this.rain || 0) * 0.9 + Math.min(3, e.k) * 0.1; const gain = 0.5 / (1 + this.rain) ** 0.8;
      for (let i = 0; i < Math.min(2, e.k); i++) out.push({ name: 'glass', gain: gain * this.rng.range(0.7, 1.15), rate: 2 ** this.rng.range(-0.38, 0.38), pan: clamp(e.pan + this.rng.range(-0.3, 0.3), -0.8, 0.8), delay: e.k > 1 ? this.rng.f() / 60 : 0 });
      return;
    }
    if (!c && wall === 'glass' && e.name !== 'bead') { if (!this.counted) out.push({ name: 'glass', gain: 0.5, rate: e.rate, pan: e.pan }); return; }
    if (!c && wall === 'clicks') { if (!this.counted && !this.wait('bead', t, 0.02)) out.push({ name: 'click', gain: 0.27, rate: this.rng.pick(CLICKS), pan: e.pan }); return; }
    if (c) { this.own(c, e, t, out); return; }
    if (TUNED[wall]) { this.tune({ ...this.tone, inst: TUNED[wall].inst, up: TUNED[wall].up, gain: TUNED[wall].gain }, e, t, out); return; }
    if (wall === 'song') { this.melody(e, t, out); return; }
    if (e.name === 'bead') { if (wall === 'tap') out.push(e); else if (!this.wait('bead', t, 0.03)) out.push({ ...e, name: wall, rate: 0.7 + 0.35 * e.rate }); return; }
    if (this.wait('touch', t, many ? 0.11 : 0.04)) return;
    if (wall === 'tap') out.push({ ...e, name: many ? 'tick' : 'bounce', gain: e.gain * (many ? 1 : 1.35) }); else out.push({ ...e, name: wall, gain: (many ? 0.6 : 1.1) * (0.35 + e.gain) });
  }

  // ---- the explosion ----------------------------------------------------------------------------

  boom(e, t, out) {
    const { boom } = this.kind, c = this.clip.boom, n = e.name;
    if (c) {
      if ((c.when === 'full' && n === 'brim') || (c.when === 'boom' && n === 'boom')) out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0 });
      if (n === 'boom') out.push({ ...e, gain: e.gain * (c.when === 'boom' ? 0.6 : 1) }); else if (!(c.when === 'full' && n === 'riser')) out.push(e);
      return;
    }
    if (boom === 'heat' && ['brim', 'heart', 'jam', 'riser', 'crack', 'boom'].includes(n)) {
      // A tone climbs in steps while the ring tears open, then one deep blast.
      if (n === 'riser') out.push({ name: 'stairs', gain: 0.4, rate: e.rate, pan: 0 }); else if (n === 'crack') out.push({ name: 'rip', gain: 1.7 * e.gain, rate: e.rate, pan: e.pan * 0.5 }); else if (n === 'boom') out.push({ name: 'blast', gain: 1.15 * e.gain, rate: 1, pan: 0 }); return;
    }
    if (n === 'riser' && this.music) { out.push({ name: 'swell', gain: 0.9, rate: e.rate * 2 ** (this.music.key / 12), pan: 0 }); return; }
    if (n !== 'boom') { out.push(e); return; }
    if (boom === 'classic') out.push(e);
    else if (boom === 'bass') out.push({ ...e, gain: e.gain * 1.15, rate: e.rate * 0.6 }, { ...e, name: 'thud', gain: 0.9, rate: 0.5 });
    else if (boom === 'fireworks') { out.push({ ...e, gain: e.gain * 0.55, rate: 1.4 }); [0, 0.13, 0.3, 0.42, 0.62].forEach((d, i) => out.push({ name: 'firework', gain: 0.95 - 0.1 * i, rate: 0.8 + 0.17 * ((i * 3) % 5), pan: (i % 2 ? 1 : -1) * 0.2 * i, delay: d })); }
    else { out.push({ ...e, gain: e.gain * 0.6, rate: 1.25 }); [0, 0.16, 0.34].forEach((d, i) => out.push({ name: 'sparkle', gain: 0.8 - 0.15 * i, rate: 1 + 0.25 * i, pan: 0.4 * (i - 1), delay: d })); }
    if (this.music) [-12, 0, 4, 7, 12, 16, 19, 24].forEach((s, i) => out.push({ name: this.music.inst, gain: 0.9 * this.music.gain, rate: 2 ** ((s + this.music.key) / 12), pan: (i - 3.5) * 0.15, delay: 0.05 + i * 0.05 }));
  }

  // ---- music ---------------------------------------------------------------------------------------

  // Every hit plays the next note. Pops and touches share the same song.
  melody(e, t, out) {
    const gain = { bounce: 0.75, tick: 0.62, bead: 0.7, burst: 0.85, pop: 0.6 }[e.name], { notes } = SONGS[this.recipe.song];
    if (!this.wait('song', t, e.name === 'tick' || e.name === 'pop' ? 0.13 : 0.1)) out.push({ name: 'piano', gain: gain * (0.7 + 0.5 * Math.min(1, e.gain)), rate: 2 ** (notes[this.note++ % notes.length] / 12), pan: e.pan * 0.4 });
  }

  tune(m, e, t, out) {
    const sing = (n, gain, delay = 0, pan = 0) => out.push({ name: m.inst, gain: m.gain * gain, rate: 2 ** ((n + m.key) / 12), pan, delay });
    if (e.name === 'bead') {
      if (this.wait('bead', t, 0.04)) return;
      const n = 12 * Math.log2(e.rate); let best = 0; for (let k = -10; k < 16; k++) if (Math.abs(step(k) - n) < Math.abs(step(best) - n)) best = k;
      sing(step(best), 0.55 * (0.6 + 0.4 * Math.min(1, e.gain)), 0, e.pan * 0.6);
    } else if (m.line && (e.name === 'burst' || e.name === 'pop')) {
      if (this.wait('line', t, 0.085)) return;
      for (let i = 0, k = Math.min(3, e.name === 'pop' ? 1 : e.k || 1); i < k; i++) { sing(m.line[this.note++ % m.line.length], e.name === 'pop' ? 0.7 : 0.95, i * 0.09, clamp(e.pan * 0.6, -0.7, 0.7)); this.last.line = t + i * 0.09; }
    } else if (e.name === 'burst') {
      if (this.wait('chord', t, 0.1)) return;
      if (!this.wait('road', t, 0.7)) this.chord++;
      const c = m.road[this.chord % m.road.length]; c.forEach((n, i) => sing(n + (i || m.up ? 0 : -12), 0.85 - 0.08 * i, i * 0.045, (i - 1.5) * 0.2));
      sing(c[1 + (this.chord % 3)] + 12, 0.6, 0.19, e.pan * 0.4);
    } else {
      const small = e.name !== 'bounce'; if (this.wait(`hit${e.name === 'pop'}`, t, small ? 0.12 : 0.08)) return;
      this.walk += this.rng.pick([-2, -1, 1, 1, 2]); if (this.walk > 9) this.walk = 6; if (this.walk < 0) this.walk = 3;
      sing(step(this.walk) + m.up, small ? 0.42 : 0.62, 0, e.pan * 0.6);
    }
  }

  // ---- your own sounds -----------------------------------------------------------------------------------

  own(c, e, t, out) {
    const small = e.name !== 'burst'; if (e.name === 'pop' && this.wait('few', t, 0.25)) return;
    this.start(c, small, t, out);
    // The first pops play alone. Later more and more balls of the handful join
    // in, one just after the other, until it sounds like a whole crowd.
    if (!small) { const more = c.how === 'stack' ? Math.min(9, Math.floor(this.count / 2)) : 0; this.count++; for (let k = 1, late = 0; k <= more; k++) { late += this.rng.range(0.05, 0.16); this.voice(c, t, late, out); } }
  }
  start(c, small, t, out) {
    if (c.how === 'flow') {
      const head = (this.heads[c.name] ||= { at: 0, until: 0 }), from = Math.max(t, head.until), to = t + (small ? 0.5 : 0.95); let left = to - from, delay = from - t;
      if (left < 0.05) return;
      while (left > 0.001) { const part = Math.min(left, c.seconds - head.at); out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0, delay, offset: head.at, length: part }); head.at += part; delay += part; left -= part; if (head.at > c.seconds - 0.02) head.at = 0; }
      head.until = to; return;
    }
    if (c.how === 'restart') { if (!this.wait(c.name, t, small ? 0.16 : 0.22)) out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0, cut: true }); return; }
    if (!this.wait(c.name, t, small ? Math.min(1, Math.max(0.12, c.seconds * 0.35)) : 0.07)) this.voice(c, t, 0, out);
  }
  voice(c, t, delay, out) {
    this.live = this.live.filter((end) => end > t); if (this.live.length >= 26) return;
    out.push({ name: c.name, gain: 1.05 / (1 + this.live.length) ** 0.16, rate: 1, pan: this.live.length ? this.rng.f() - 0.5 : 0, delay }); this.live.push(t + delay + c.seconds);
  }
}
