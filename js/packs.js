import { makeRng } from './util.js';

// Sound packs. The video sends out small events ("a ball hit a wall", "the
// machine crushed something", "it is full"). A pack says what each one sounds like.
//
//   use    sounds to pick from (made in sound.js)
//   gain   how loud
//   gap    seconds before the same thing may be heard again
//   rate   pitch, or 'follow' to keep the pitch of the video
//   song   every hit plays the next note of a melody
//   null   silent. Anything not listed keeps its normal sound.

const quiet = { servo: null, tick: null, drop: null };
const hits = (use, o = {}) => ({ use, gain: 0.6, gap: 0.09, ...o });

export const PACKS = {
  classic: { label: 'Classic', map: {} },
  kisses: { label: 'Kisses', map: { ...quiet, bounce: hits(['kiss', 'kiss2']), tick: hits(['kiss', 'kiss2'], { gain: 0.4, gap: 0.11 }), clank: { use: ['smooch'], gain: 0.7, gap: 0.3 }, crunch: null, burst: { use: ['mwah', 'mwah2'], gain: 0.8, gap: 0.35 }, chime: null, pop: hits(['kiss2'], { gain: 0.35 }), riser: { use: ['bigkiss'], gain: 1 }, bead: hits(['kiss', 'kiss2'], { gain: 0.45, gap: 0.05, rate: 'follow' }) } },
  people: { label: 'Tiny people', map: { ...quiet, bounce: hits(['ow', 'ah', 'oh']), tick: hits(['ow', 'ah', 'oh'], { gain: 0.38, gap: 0.1 }), clank: { use: ['uhoh'], gain: 0.6, gap: 0.7 }, burst: { use: ['wee', 'yay'], gain: 0.65, gap: 0.35 }, pop: null, riser: { use: ['crowd'], gain: 1 }, bead: hits(['ah', 'oh'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  censored: { label: 'Censored', map: { ...quiet, bounce: hits(['grunt', 'grunt2'], { gap: 0.12 }), tick: hits(['grunt', 'grunt2'], { gain: 0.36, gap: 0.14 }), clank: { use: ['mumble', 'mumble2', 'mumble3'], gain: 0.8, gap: 1.0 }, burst: { use: ['bleep'], gain: 0.42, gap: 0.5 }, chime: null, riser: { use: ['rant'], gain: 1 }, bead: hits(['grunt', 'grunt2'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  farts: { label: 'Farts', map: { ...quiet, bounce: hits(['fart', 'fart2']), tick: hits(['fart', 'fart2'], { gain: 0.36, gap: 0.12 }), burst: { use: ['fart3', 'fart4'], gain: 0.75, gap: 0.4 }, chime: null, riser: { use: ['bigfart'], gain: 1 }, bead: hits(['fart', 'fart2'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  burps: { label: 'Hungry', map: { ...quiet, bounce: hits(['slurp', 'gulp']), tick: hits(['slurp', 'gulp'], { gain: 0.4, gap: 0.12 }), clank: { use: ['bite'], gain: 0.8, gap: 0.15 }, burst: { use: ['burp', 'burp2'], gain: 0.75, gap: 0.45 }, chime: null, riser: { use: ['bigburp'], gain: 1 }, bead: hits(['gulp', 'slurp'], { gain: 0.45, gap: 0.05, rate: 'follow' }) } },
  cats: { label: 'Cats', map: { ...quiet, bounce: hits(['mew', 'mew2'], { gap: 0.12 }), tick: hits(['mew', 'mew2'], { gain: 0.36, gap: 0.14 }), clank: { use: ['hiss'], gain: 0.35, gap: 0.6 }, burst: { use: ['meow', 'meow2'], gain: 0.7, gap: 0.4 }, chime: null, riser: { use: ['yowl'], gain: 1 }, bead: hits(['mew', 'mew2'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  goats: { label: 'Goats', map: { ...quiet, bounce: hits(['baa'], { gap: 0.16 }), tick: hits(['baa'], { gain: 0.36, gap: 0.17 }), burst: { use: ['goat', 'goat2'], gain: 0.75, gap: 0.45 }, chime: null, riser: { use: ['biggoat'], gain: 1 }, bead: hits(['baa'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  giggles: { label: 'Giggles', map: { ...quiet, bounce: hits(['ha', 'he']), tick: hits(['ha', 'he'], { gain: 0.38, gap: 0.1 }), burst: { use: ['giggle', 'giggle2'], gain: 0.7, gap: 0.45 }, chime: null, riser: { use: ['evil'], gain: 1 }, bead: hits(['ha', 'he'], { gain: 0.42, gap: 0.05, rate: 'follow' }) } },
  duck: { label: 'Rubber duck', map: { ...quiet, bounce: hits(['squeak', 'squeak2']), tick: hits(['squeak', 'squeak2'], { gain: 0.35, gap: 0.1 }), burst: { use: ['quack', 'quack2'], gain: 0.7, gap: 0.3 }, chime: null, riser: { use: ['bigduck'], gain: 0.9 }, bead: hits(['squeak', 'squeak2'], { gain: 0.4, gap: 0.05, rate: 'follow' }) } },
  pipe: { label: 'Metal pipe', map: { ...quiet, bounce: hits(['pipe', 'pipe2'], { gain: 0.5, gap: 0.12 }), tick: hits(['pipe2'], { gain: 0.3, gap: 0.16 }), burst: { use: ['pipes'], gain: 0.75, gap: 0.5 }, chime: null, bead: hits(['pipe2'], { gain: 0.36, gap: 0.05, rate: 'follow' }), boom: { use: ['boom', 'pipes'], all: true, gain: 1 } } },
  cartoon: { label: 'Cartoon', map: { ...quiet, bounce: hits(['boing', 'boing2']), tick: hits(['bonk', 'boing2'], { gain: 0.38, gap: 0.1 }), clank: { use: ['bonk'], gain: 0.7, gap: 0.15 }, burst: { use: ['splat', 'zip'], gain: 0.7, gap: 0.3 }, chime: null, riser: { use: ['slideup'], gain: 0.8 }, bead: hits(['boing2', 'bonk'], { gain: 0.45, gap: 0.05, rate: 'follow' }) } },
  arcade: { label: 'Arcade', map: { ...quiet, bounce: hits(['blip', 'jump']), tick: hits(['blip'], { gain: 0.3, gap: 0.08 }), clank: { use: ['zap'], gain: 0.4, gap: 0.2 }, crunch: null, burst: { use: ['coin', 'power'], gain: 0.5, gap: 0.25 }, chime: null, riser: { use: ['alarm'], gain: 0.7 }, boom: { use: ['boom', 'gameover'], all: true, gain: 0.9 }, bead: hits(['blip'], { gain: 0.36, gap: 0.04, rate: 'follow' }) } },
  song: { label: 'Guess the song', map: { ...quiet, bounce: { song: true, gain: 0.75, gap: 0.11 }, tick: { song: true, gain: 0.62, gap: 0.13 }, bead: { song: true, gain: 0.7, gap: 0.1 }, clank: { use: ['clank'], gain: 0.3, gap: 0.2 }, crunch: null, burst: { song: true, gain: 0.8, gap: 0.11 }, chime: null, pop: null } },
  water: { label: 'Underwater', map: { ...quiet, bounce: hits(['bloop', 'bloop2']), tick: hits(['bloop', 'bloop2'], { gain: 0.42, gap: 0.07 }), clank: { use: ['thud'], gain: 0.5, gap: 0.1 }, burst: { use: ['bubbles'], gain: 0.8, gap: 0.25 }, chime: null, riser: { use: ['drain'], gain: 1 }, bead: hits(['bloop', 'bloop2'], { gain: 0.5, gap: 0.04, rate: 'follow' }) } },
  aliens: { label: 'Aliens', map: { ...quiet, bounce: hits(['zorp', 'zorp2']), tick: hits(['zorp', 'zorp2'], { gain: 0.34, gap: 0.1 }), clank: { use: ['zap'], gain: 0.4, gap: 0.2 }, burst: { use: ['alien', 'alien2'], gain: 0.7, gap: 0.4 }, chime: null, riser: { use: ['ufo'], gain: 0.9 }, bead: hits(['zorp', 'zorp2'], { gain: 0.4, gap: 0.05, rate: 'follow' }) } },
};
export const PACK_IDS = Object.keys(PACKS);

// Old melodies that belong to everyone, as steps above middle C.
const SONGS = {
  'Für Elise': [16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 8, 11, 12, 4, 16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 12, 11, 9],
  'In the Hall of the Mountain King': [9, 11, 12, 14, 16, 12, 16, 15, 11, 15, 14, 10, 14, 9, 11, 12, 14, 16, 12, 16, 21, 19, 16, 12, 16, 19],
  'Ode to Joy': [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, 0, 0],
  'Twinkle Twinkle': [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0, 7, 7, 5, 5, 4, 4, 2, 7, 7, 5, 5, 4, 4, 2],
  'Jingle Bells': [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 4, 2, 2, 4, 2, 7],
};
export const songOf = (seed) => Object.keys(SONGS)[seed % 5];

// Your own sounds: when each one may play.
export const MOMENTS = { bounce: 'Every bounce', split: 'Every split', full: 'When it is full', boom: 'At the explosion' };

// Turns the events of one video into sounds, always the same way for the same
// video, so the saved file sounds exactly like the preview.
export class Director {
  constructor(recipe, clips = []) {
    this.recipe = recipe; this.clips = recipe.sound === 'mine' ? clips : []; this.map = (PACKS[recipe.sound] || PACKS.classic).map;
    this.rng = makeRng(recipe.seed ^ 0xb0b); this.last = {}; this.note = 0; this.song = SONGS[songOf(recipe.seed)];
  }
  // All sounds this video can need, besides the normal ones.
  static needs(recipe) { const out = new Set(); for (const r of Object.values((PACKS[recipe.sound] || PACKS.classic).map)) { for (const n of r?.use || []) out.add(n); if (r?.song) out.add('piano'); } return [...out]; }

  wait(key, t, gap) { if (t - (this.last[key] ?? -9) < gap) return true; this.last[key] = t; return false; }

  play(events, t) {
    const out = [];
    for (const e of events) {
      if (this.clips.length) { this.own(e, t, out); continue; }
      const r = this.map[e.name];
      if (r === undefined) { out.push(e); continue; }
      if (r === null || this.wait(e.name === 'tick' ? 'bounce' : e.name, t, r.gap || 0)) continue;
      const gain = r.gain * (0.7 + 0.5 * Math.min(1, e.gain));
      if (r.song) { out.push({ name: 'piano', gain, rate: 2 ** (this.song[this.note++ % this.song.length] / 12), pan: e.pan * 0.4 }); continue; }
      const rate = r.rate === 'follow' ? e.rate : e.name === 'riser' || e.name === 'boom' ? 1 : 0.86 + 0.28 * this.rng.f();
      for (const name of r.all ? r.use : [r.use[Math.floor(this.rng.f() * r.use.length)]]) out.push({ name, gain, rate, pan: e.pan });
    }
    return out;
  }

  // Own sounds replace the normal ones only at the moments they were chosen for.
  own(e, t, out) {
    const when = { bounce: 'bounce', tick: 'bounce', bead: 'bounce', burst: 'split', riser: 'full', boom: 'boom' }[e.name], fit = this.clips.filter((c) => c.when === when);
    if (!fit.length) { out.push(e); return; }
    const c = fit[Math.floor(this.rng.f() * fit.length)];
    // Long clips finish most of what they are saying before they start again.
    if (this.wait(when, t, Math.min(1.6, Math.max(0.14, c.seconds * 0.7)))) return;
    out.push({ name: c.name, gain: when === 'bounce' ? 0.65 : 0.95, rate: e.name === 'bead' ? e.rate : 1, pan: e.pan * 0.5 });
  }
}
