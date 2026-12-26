import { hashSeed, makeRng } from './util.js';
import { PARTS, PART_IDS, SAMPLES, SONG_LIST, songOf, usesSong, usual, clipId } from './packs.js';

// A recipe is everything that makes one video different from another.

// Twelve strong colours in rainbow order. Each split jumps to a distant one.
const COLOR_SETS = [
  ['#ff2d46', '#ff7a1a', '#ffb60a', '#ffe92e', '#9be81e', '#27d13c', '#12d6a0', '#1fd2f5', '#2b8cff', '#4a45f5', '#a33bf2', '#ff3fae'],
  ['#ff4b5c', '#ff9240', '#ffc93f', '#fff06a', '#b9f04a', '#4fe06a', '#35e6bd', '#4fdcff', '#4fa3ff', '#7a78ff', '#c069ff', '#ff6cc4'],
  ['#e8112d', '#ff5a00', '#ff9d00', '#ffd900', '#7fdc00', '#00b83a', '#00c4a7', '#00b4ea', '#0a6cff', '#3a22e0', '#8a18e0', '#f0149a'],
];
const BACKDROPS = [['#0b0a16', '#000000'], ['#0a0f1c', '#000001'], ['#150a16', '#010001'], ['#07130f', '#000000'], ['#140c07', '#000000']];
const STYLES = ['steel', 'forge', 'neon', 'gold', 'glass'];
const ENDINGS = ['blast', 'flood', 'blackhole', 'chain']; // what Auto picks from; creatures are chosen by hand
const CREATURES = ['monster', 'octopus', 'snake'];

// walls: the arenas each machine works in.
const MACHINES = {
  rams:     { label: 'Press', walls: ['square', 'square', 'circle'], captions: ['Hydraulic press vs bouncy balls', 'Crushed from every side'] },
  bloom:    { label: 'Bloom', walls: ['hex', 'circle'], captions: ['The steel flower eats every ball 🌸', 'It opens. It closes. It doubles.'] },
  jaws:     { label: 'Jaws', walls: ['square', 'hex', 'circle'], captions: ['These jaws never miss twice 🦈', 'It turns. It bites. It doubles.'] },
  mill:     { label: 'Gears', walls: ['circle', 'square'], captions: ['One ball in, two balls out ⚙️', 'The gears never stop doubling'] },
  relay:    { label: 'Claws', walls: ['square', 'square', 'circle'], captions: ['They keep passing the balls 😳', 'Every claw doubles what it catches'] },
  scissors: { label: 'Scissors', walls: ['circle', 'hex'], captions: ['Every slice doubles the balls ✂️', 'Two blades, way too many balls'] },
  crane:    { label: 'Crane', walls: ['square', 'square', 'hex'], captions: ['It hunts the balls one by one 🎯', 'This claw machine never loses'] },
  carousel: { label: 'Carousel', walls: ['hex', 'circle'], captions: ['Three claws. One snap. Every time 🎠', 'Watch all three claws at once'] },
};
export const MACHINE_IDS = Object.keys(MACHINES); // what Auto goes through; the ones below are chosen by hand
Object.assign(MACHINES, {
  star:     { label: 'Star press', walls: ['circle'], captions: ['Every wedge meets in the middle ⭐', 'How long can one ball dodge this?'] },
  roller:   { label: 'Rolling gears', walls: ['circle'], fixed: ['shape', 'bounce'], captions: ['The gears never stop rolling ⚙️', 'One tiny ball vs four gears'] },
  beads:    { label: 'Bead dance', walls: ['circle'], fixed: ['shape', 'bounce', 'ending'], captions: ['Every ring has its own rhythm ✨', 'Watch the shape fall apart and come back'] },
});
const FIGURES = ['star', 'flower', 'heart', 'ninja'];

// Everything that can be chosen by hand. Whatever is not chosen stays automatic.
export const OPTIONS = [
  { key: 'machine', label: 'Machine', choices: Object.keys(MACHINES).map((id) => [id, MACHINES[id].label]) },
  ...PART_IDS.map((part) => ({ key: part, part, label: PARTS[part].label, only: (r) => part !== 'pop' || r.machine !== 'beads' })),
  { key: 'song', label: 'Song', only: usesSong, choices: SONG_LIST },
  { key: 'figure', label: 'Shape', only: (r) => r.machine === 'beads', choices: [['star', 'Star'], ['flower', 'Flower'], ['heart', 'Heart'], ['ninja', 'Ninja star']] },
  { key: 'shape', label: 'Walls', choices: [['square', 'Box'], ['hex', 'Hexagon'], ['circle', 'Circle']] },
  { key: 'border', label: 'Border', only: () => true, choices: [['steady', 'Steady'], ['shaky', 'Shaky']] },
  { key: 'bounce', label: 'Bounce', range: [50, 100, 5] },
  { key: 'balls', label: 'Balls', choices: [['small', 'Small'], ['medium', 'Medium'], ['big', 'Big']] },
  { key: 'style', label: 'Metal', choices: [['steel', 'Steel'], ['forge', 'Hot iron'], ['neon', 'Neon'], ['gold', 'Gold'], ['glass', 'Glass']] },
  { key: 'colors', label: 'Colors', choices: [['bright', 'Bright'], ['soft', 'Soft'], ['deep', 'Deep']] },
  { key: 'ending', label: 'Ending', choices: [['blast', 'Blast'], ['flood', 'Bubble pop'], ['blackhole', 'Black hole'], ['chain', 'Chain'], ['monster', 'Monster'], ['octopus', 'Octopus'], ['snake', 'Snake']] },
  { key: 'finish', label: 'Machine at the end', only: (r) => r.machine !== 'beads' && !CREATURES.includes(r.ending), choices: [['breaks', 'Breaks'], ['works', 'Keeps working']] },
];
// Every machine also has its own background sound.
SAMPLES.bg.push(...Object.entries(MACHINES).map(([id, m]) => [id, `${m.label} machine`]));
export const soundName = (part, kind, clips = []) => (clipId(kind) ? clips.find((c) => c.id === clipId(kind))?.title || 'My sound' : SAMPLES[part].find(([id]) => id === kind)?.[1]);
export const isSound = (part, kind) => !!clipId(kind) || SAMPLES[part].some(([id]) => id === kind);
// Not every choice makes sense for every video.
export const fits = (o, r) => (o.only ? o.only(r) : !MACHINES[r.machine].fixed?.includes(o.key));
const BALLS = { small: 11.6, medium: 13.5, big: 17 };
const COLOR_NAMES = ['bright', 'soft', 'deep'];

export function makeRecipe(seedText, machineId, picks = {}) {
  const seed = hashSeed(seedText), rng = makeRng(seed);
  const machine = picks.machine || machineId || rng.pick(MACHINE_IDS), info = MACHINES[machine];
  const recipe = {
    seed, seedText, machine, label: info.label,
    colors: rng.pick(COLOR_SETS), backdrop: rng.pick(BACKDROPS), style: rng.pick(STYLES), ending: rng.pick(ENDINGS),
    shape: rng.pick(info.walls),
    ballSize: rng.range(12.6, 14.4), fillTime: rng.range(16, 18.5), firstColor: rng.int(0, 11), accent: rng.int(0, 11),
  };
  recipe.colorName = COLOR_NAMES[COLOR_SETS.indexOf(recipe.colors)];
  recipe.balls = recipe.ballSize < 13.2 ? 'small' : 'medium';
  recipe.bounce = null; // null = automatic, 1 = never loses speed, 0.8 = loses 20% at every wall
  if (picks.shape && !info.fixed?.includes('shape')) recipe.shape = picks.shape;
  if (picks.style) recipe.style = picks.style;
  if (picks.ending) recipe.ending = picks.ending;
  if (picks.colors) { recipe.colorName = picks.colors; recipe.colors = COLOR_SETS[COLOR_NAMES.indexOf(picks.colors)]; }
  if (picks.balls) { recipe.balls = picks.balls; recipe.ballSize = BALLS[picks.balls]; }
  if (picks.bounce && !info.fixed?.includes('bounce')) recipe.bounce = picks.bounce / 100;
  if (machine === 'relay') recipe.fillTime -= 2; // claws catch smaller handfuls
  recipe.caption = `${rng.pick(info.captions)} ${machine === 'beads' ? 'Wait until they all land together 🤯' : "Wait until it's completely full 💥"}`;
  recipe.figure = picks.figure || makeRng(seed ^ 0x57a5).pick(FIGURES); recipe.song = picks.song || songOf(seed);
  const dice = makeRng(seed ^ 0xb02de2);
  recipe.border = picks.border || dice.pick(['steady', 'shaky']);
  // A creature needs the whole arena for himself, so there the machine always breaks.
  recipe.finish = dice.pick(['breaks', 'works']); if (picks.finish) recipe.finish = picks.finish; if (CREATURES.includes(recipe.ending)) recipe.finish = 'breaks';
  recipe.mix = mixOf(recipe, picks.mix);
  return recipe;
}

// The four sounds of a video: which one, on or off, and how loud.
function mixOf(recipe, picks = {}, auto = {}) {
  const mix = {}; for (const p of PART_IDS) { const a = { kind: usual(p, recipe.machine), on: true, vol: 1, ...auto[p] }; mix[p] = { ...a, ...picks[p] }; } return mix;
}
// Sounds that go well together, for a shuffle.
function surprise(recipe) {
  const dice = makeRng(recipe.seed ^ 0x50d2), beads = recipe.machine === 'beads', of = (p, no = []) => dice.pick(SAMPLES[p].filter(([id]) => !no.includes(id)))[0], tunes = SAMPLES.wall.slice(-8).map(([id]) => id);
  const pop = of('pop'), same = tunes.includes(pop);
  return {
    bg: { kind: dice.f() < 0.75 ? recipe.machine : dice.pick(['rain', 'ocean', 'chords', 'beat', 'clock', 'train']) }, pop: { kind: pop },
    wall: { kind: beads ? dice.pick(['tap', ...tunes]) : same ? dice.pick([pop, 'tap']) : pop === 'storm' ? 'tap' : of('wall', tunes), on: beads || dice.f() < 0.65 }, boom: { kind: of('boom') },
  };
}

// Two different machines a day, going through all of them before any repeat.
export function dailyRecipe(dateKey, slot, shuffle = 0, picks = {}) {
  const [y, m, d] = dateKey.split('-').map(Number), day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  // Shuffling moves by three, which visits all eight machines.
  const recipe = makeRecipe(`${dateKey}/${slot}/${shuffle}`, MACHINE_IDS[(day * 2 + slot + shuffle * 3) % MACHINE_IDS.length], picks);
  // Every shuffle also brings other sounds.
  if (shuffle) recipe.mix = mixOf(recipe, picks.mix, surprise(recipe));
  return recipe;
}

// The caption you can copy after saving.
export const captionOf = (r) => `${r.caption}${usesSong(r) ? ' Can you guess the song? 🎵' : ' Sound on 🔊'}`;
