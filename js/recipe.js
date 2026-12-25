import { hashSeed, makeRng } from './util.js';

// A recipe is everything that makes one video different from another.

// Twelve strong colours in rainbow order. Each split jumps to a distant one.
const COLOR_SETS = [
  ['#ff2d46', '#ff7a1a', '#ffb60a', '#ffe92e', '#9be81e', '#27d13c', '#12d6a0', '#1fd2f5', '#2b8cff', '#4a45f5', '#a33bf2', '#ff3fae'],
  ['#ff4b5c', '#ff9240', '#ffc93f', '#fff06a', '#b9f04a', '#4fe06a', '#35e6bd', '#4fdcff', '#4fa3ff', '#7a78ff', '#c069ff', '#ff6cc4'],
  ['#e8112d', '#ff5a00', '#ff9d00', '#ffd900', '#7fdc00', '#00b83a', '#00c4a7', '#00b4ea', '#0a6cff', '#3a22e0', '#8a18e0', '#f0149a'],
];
const BACKDROPS = [['#0b0a16', '#000000'], ['#0a0f1c', '#000001'], ['#150a16', '#010001'], ['#07130f', '#000000'], ['#140c07', '#000000']];
const STYLES = ['steel', 'forge', 'neon', 'gold', 'glass'];
const ENDINGS = ['blast', 'flood', 'blackhole', 'chain'];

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
export const MACHINE_IDS = Object.keys(MACHINES);

export function makeRecipe(seedText, machineId) {
  const seed = hashSeed(seedText), rng = makeRng(seed);
  const machine = machineId || rng.pick(MACHINE_IDS), info = MACHINES[machine];
  const recipe = {
    seed, seedText, machine, label: info.label,
    colors: rng.pick(COLOR_SETS), backdrop: rng.pick(BACKDROPS), style: rng.pick(STYLES), ending: rng.pick(ENDINGS),
    shape: rng.pick(info.walls),
    ballSize: rng.range(12.6, 14.4), fillTime: rng.range(16, 18.5), firstColor: rng.int(0, 11), accent: rng.int(0, 11),
  };
  if (machine === 'relay') recipe.fillTime -= 2; // claws catch smaller handfuls
  recipe.caption = `${rng.pick(info.captions)} Wait until it's completely full 💥`;
  return recipe;
}

// Two different machines a day, going through all of them before any repeat.
export function dailyRecipe(dateKey, slot, shuffle = 0) {
  const [y, m, d] = dateKey.split('-').map(Number), day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  // Shuffling moves by three, which visits all eight machines.
  return makeRecipe(`${dateKey}/${slot}/${shuffle}`, MACHINE_IDS[(day * 2 + slot + shuffle * 3) % MACHINE_IDS.length]);
}
