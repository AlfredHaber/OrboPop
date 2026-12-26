import { hashSeed, makeRng } from './util.js';
import { PACKS, PACK_IDS, SONG_LIST, songOf, usesSong } from './packs.js';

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
  { key: 'sound', label: 'Sound', choices: [['mine', 'My sounds'], ...PACK_IDS.map((id) => [id, PACKS[id].label])] },
  { key: 'song', label: 'Song', only: (r) => usesSong(r.sound), choices: SONG_LIST },
  { key: 'figure', label: 'Shape', only: (r) => r.machine === 'beads', choices: [['star', 'Star'], ['flower', 'Flower'], ['heart', 'Heart'], ['ninja', 'Ninja star']] },
  { key: 'shape', label: 'Walls', choices: [['square', 'Box'], ['hex', 'Hexagon'], ['circle', 'Circle']] },
  { key: 'bounce', label: 'Bounce', range: [50, 100, 5] },
  { key: 'balls', label: 'Balls', choices: [['small', 'Small'], ['medium', 'Medium'], ['big', 'Big']] },
  { key: 'style', label: 'Metal', choices: [['steel', 'Steel'], ['forge', 'Hot iron'], ['neon', 'Neon'], ['gold', 'Gold'], ['glass', 'Glass']] },
  { key: 'colors', label: 'Colors', choices: [['bright', 'Bright'], ['soft', 'Soft'], ['deep', 'Deep']] },
  { key: 'ending', label: 'Ending', choices: [['blast', 'Blast'], ['flood', 'Bubble pop'], ['blackhole', 'Black hole'], ['chain', 'Chain'], ['monster', 'Monster'], ['octopus', 'Octopus'], ['snake', 'Snake']] },
];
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
  recipe.figure = picks.figure || makeRng(seed ^ 0x57a5).pick(FIGURES); recipe.sound = picks.sound || 'classic'; recipe.song = picks.song || songOf(seed);
  return recipe;
}

// Two different machines a day, going through all of them before any repeat.
export function dailyRecipe(dateKey, slot, shuffle = 0, picks = {}) {
  const [y, m, d] = dateKey.split('-').map(Number), day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  // Shuffling moves by three, which visits all eight machines.
  const recipe = makeRecipe(`${dateKey}/${slot}/${shuffle}`, MACHINE_IDS[(day * 2 + slot + shuffle * 3) % MACHINE_IDS.length], picks);
  // Every shuffle also brings another sound.
  if (shuffle && !picks.sound) recipe.sound = PACK_IDS[(day + slot * 5 + shuffle * 7) % PACK_IDS.length];
  return recipe;
}

// The caption you can copy after saving.
export const captionOf = (r) => `${r.caption}${usesSong(r.sound) ? ' Can you guess the song? 🎵' : r.sound === 'classic' ? '' : ' Sound on 🔊'}`;
