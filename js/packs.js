import { makeRng } from './util.js';

// Sound packs. The video sends out small events ("a ball hit a wall", "the
// machine crushed something", "it is full"). A pack says what each one sounds like.
//
//   classic  the normal sounds
//   song     every hit plays the next note of a melody
//   storm    every pop starts the melody again, on top of the last one
//   music    every hit plays a note that fits, every pop a chord
//
// inst: instrument (made in sound.js). key: steps up or down. up: how high the
// small hits sing. road: the chords, one after the other.

const I = [0, 4, 7, 12], VI = [-3, 0, 4, 9], IV = [-7, 0, 5, 9], V = [-5, 2, 7, 11], III = [-8, -1, 4, 7];
export const PACKS = {
  classic: { label: 'Classic' },
  song: { label: 'Guess the song' },
  storm: { label: 'Song storm' },
  musicbox: { label: 'Music box', music: { inst: 'musicbox', key: 0, up: 0, gain: 0.6, road: [I, VI, IV, V] } },
  kalimba: { label: 'Kalimba', music: { inst: 'kalimba', key: 2, up: 12, gain: 0.72, road: [I, IV, VI, V] } },
  marimba: { label: 'Marimba', music: { inst: 'marimba', key: -3, up: 12, gain: 0.78, road: [VI, IV, I, V] } },
  harp: { label: 'Harp', music: { inst: 'harp', key: 5, up: 12, gain: 0.72, road: [I, III, IV, V] } },
  handpan: { label: 'Handpan', music: { inst: 'handpan', key: -5, up: 12, gain: 0.7, road: [VI, I, III, IV] } },
  crystal: { label: 'Crystal', music: { inst: 'crystal', key: 3, up: 0, gain: 0.55, road: [IV, I, V, VI] } },
  dream: { label: 'Dream', music: { inst: 'dream', key: -2, up: 12, gain: 0.66, road: [IV, V, VI, I] } },
};
export const PACK_IDS = Object.keys(PACKS);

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
export const usesSong = (sound) => sound === 'song' || sound === 'storm';
// When each note of the opening plays: [seconds, steps], and how long it lasts.
export function opening(id) { const s = SONGS[id], notes = []; let t = 0; s.beats.forEach((b, i) => { notes.push([t, s.notes[i]]); t += b * s.speed; }); return { notes, seconds: t + 0.35 }; }

// Your own sounds: when each one may play, and how it behaves when pops pile up.
export const MOMENTS = { split: 'Every pop', hit: 'Every pop and bounce', bounce: 'Every bounce', full: 'When it is full', boom: 'At the explosion' };
export const WAYS = {
  stack: ['Pile up', 'Every pop starts it again, on top of the last one.'],
  restart: ['Restart', 'Every pop cuts it and starts it again.'],
  flow: ['Keep going', 'Every pop plays a bit more of the song.'],
};
const AT = { bounce: ['bounce', 'hit'], tick: ['bounce', 'hit'], bead: ['bounce', 'hit', 'split'], burst: ['split', 'hit'], brim: ['full'], boom: ['boom'] };
// Kept quiet so that only the chosen sound is heard.
const SMALL = new Set(['servo', 'tick', 'drop', 'bounce', 'clank', 'crunch', 'chime', 'pop', 'burst', 'stretch', 'bead', 'thud', 'sparkle', 'draw', 'jam']);
const PENTA = [0, 2, 4, 7, 9];
const step = (n) => PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5);

// Turns the events of one video into sounds, always the same way for the same
// video, so the saved file sounds exactly like the preview.
export class Director {
  constructor(recipe, clips = []) {
    this.recipe = recipe; this.music = PACKS[recipe.sound]?.music; this.rng = makeRng(recipe.seed ^ 0xb0b); this.last = {}; this.note = 0;
    this.clips = recipe.sound === 'mine' ? clips : recipe.sound === 'storm' ? [{ name: `tune-${recipe.song}`, when: 'split', how: 'stack', seconds: opening(recipe.song).seconds }] : [];
    this.alone = this.clips.some((c) => ['split', 'hit', 'bounce'].includes(c.when));
    this.pops = 0; this.turn = 0; this.live = []; this.heads = {}; this.chord = -1; this.walk = 5;
  }
  // All sounds this video can need, besides the normal ones.
  static needs(recipe) { const m = PACKS[recipe.sound]?.music; return m ? [m.inst, 'swell'] : recipe.sound === 'song' ? ['piano'] : recipe.sound === 'storm' ? [`tune-${recipe.song}`] : []; }

  wait(key, t, gap) { if (t - (this.last[key] ?? -9) < gap) return true; this.last[key] = t; return false; }

  play(events, t) {
    const out = [];
    for (const e of events) {
      if (this.clips.length) this.own(e, t, out);
      else if (this.music) this.tune(e, t, out);
      else if (this.recipe.sound === 'song') this.melody(e, t, out);
      else out.push(e);
    }
    return out;
  }

  melody(e, t, out) {
    const gain = { bounce: 0.75, tick: 0.62, bead: 0.7, burst: 0.8 }[e.name], { notes } = SONGS[this.recipe.song];
    if (gain) { if (!this.wait(e.name === 'tick' ? 'bounce' : e.name, t, e.name === 'tick' ? 0.13 : 0.11)) out.push({ name: 'piano', gain: gain * (0.7 + 0.5 * Math.min(1, e.gain)), rate: 2 ** (notes[this.note++ % notes.length] / 12), pan: e.pan * 0.4 }); return; }
    if (e.name === 'clank') out.push({ ...e, gain: e.gain * 0.35 }); else if (!SMALL.has(e.name) || e.name === 'jam' || e.name === 'thud') out.push(e);
  }

  // Everything stays inside one key, so any mix of hits sounds right together.
  tune(e, t, out) {
    const m = this.music, sing = (n, gain, delay = 0, pan = 0) => out.push({ name: m.inst, gain: m.gain * gain, rate: 2 ** ((n + m.key) / 12), pan, delay });
    if (e.name === 'bounce' || e.name === 'tick') {
      if (this.wait('hit', t, e.name === 'tick' ? 0.12 : 0.08)) return;
      this.walk += this.rng.pick([-2, -1, 1, 1, 2]); if (this.walk > 9) this.walk = 6; if (this.walk < 0) this.walk = 3;
      sing(step(this.walk) + m.up, e.name === 'tick' ? 0.42 : 0.62, 0, e.pan * 0.6);
    } else if (e.name === 'bead') {
      if (this.wait('bead', t, 0.04)) return;
      const n = 12 * Math.log2(e.rate); let best = 0; for (let k = -10; k < 16; k++) if (Math.abs(step(k) - n) < Math.abs(step(best) - n)) best = k;
      sing(step(best), 0.55 * (0.6 + 0.4 * Math.min(1, e.gain)), 0, e.pan * 0.6);
    } else if (e.name === 'burst') {
      if (this.wait('chord', t, 0.1)) return;
      if (!this.wait('road', t, 0.7)) this.chord++;
      const c = m.road[this.chord % m.road.length]; c.forEach((n, i) => sing(n + (i || m.up ? 0 : -12), 0.85 - 0.08 * i, i * 0.045, (i - 1.5) * 0.2));
      sing(c[1 + (this.chord % 3)] + 12, 0.6, 0.19, e.pan * 0.4);
    } else if (e.name === 'riser') out.push({ name: 'swell', gain: 0.9, rate: e.rate * 2 ** (m.key / 12), pan: 0 });
    else if (e.name === 'boom') { out.push(e); [-12, 0, 4, 7, 12, 16, 19, 24].forEach((n, i) => sing(n, 0.9, 0.05 + i * 0.05, (i - 3.5) * 0.15)); }
    else if (e.name === 'clank' || e.name === 'thud') { if (!this.wait('low', t, 0.12)) out.push({ ...e, name: 'thud', gain: e.gain * 0.35 }); }
    else if (!SMALL.has(e.name) && e.name !== 'crack') out.push(e);
  }

  // Own sounds. The small noises go quiet, so everyone hears the sound itself.
  own(e, t, out) {
    const fit = this.clips.filter((c) => AT[e.name]?.includes(c.when)); if (e.name === 'riser' && this.clips.some((c) => c.when === 'full')) return;
    if (!fit.length) { if (!this.alone || !SMALL.has(e.name)) out.push(e); return; }
    const c = fit[this.turn % fit.length]; if (this.start(c, e, t, out)) this.turn++;
    // The first pops play alone. Later more and more balls of the handful join
    // in, one just after the other, until it sounds like a whole crowd.
    if (e.name === 'burst') { const more = c.how === 'stack' ? Math.min(9, Math.floor(this.pops / 2)) : 0; this.pops++; for (let k = 1, late = 0; k <= more; k++) { late += this.rng.range(0.05, 0.16); this.voice(c, t, late, out); } }
  }
  start(c, e, t, out) {
    const small = e.name === 'bead' || e.name === 'tick' || e.name === 'bounce';
    if (e.name === 'brim' || e.name === 'boom') { out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0 }); if (e.name === 'boom') out.push({ ...e, gain: e.gain * 0.6 }); return true; }
    if (c.how === 'flow') {
      const head = (this.heads[c.name] ||= { at: 0, until: 0 }), from = Math.max(t, head.until), to = t + (small ? 0.5 : 0.95); let left = to - from, delay = from - t;
      if (left < 0.05) return true;
      while (left > 0.001) { const part = Math.min(left, c.seconds - head.at); out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0, delay, offset: head.at, length: part }); head.at += part; delay += part; left -= part; if (head.at > c.seconds - 0.02) head.at = 0; }
      head.until = to; return true;
    }
    if (c.how === 'restart') { if (this.wait(c.name, t, small ? 0.4 : 0.22)) return false; out.push({ name: c.name, gain: 0.95, rate: 1, pan: 0, cut: true }); return true; }
    if (this.wait(c.name, t, small ? Math.min(1, Math.max(0.14, c.seconds * 0.35)) : 0.07)) return false;
    return this.voice(c, t, 0, out);
  }
  voice(c, t, delay, out) {
    this.live = this.live.filter((end) => end > t); if (this.live.length >= 26) return false;
    out.push({ name: c.name, gain: 1.05 / (1 + this.live.length) ** 0.16, rate: 1, pan: this.live.length ? this.rng.f() - 0.5 : 0, delay }); this.live.push(t + delay + c.seconds); return true;
  }
}
