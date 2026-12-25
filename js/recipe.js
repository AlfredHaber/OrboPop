import { hashSeed, makeRng } from './util.js';

// A recipe is everything that makes one video different from another.

const PALETTES = [
  { name: 'arcade',  bg: ['#2a1457', '#090314'], glow: '#9d6bff', balls: ['#ff4d8d', '#ffc93c', '#3ddcff', '#7cf29a', '#b18cff', '#ff8552'] },
  { name: 'lagoon',  bg: ['#063f4d', '#02090f'], glow: '#35e0d0', balls: ['#22d3c5', '#ffe066', '#ff7a59', '#4aa8ff', '#e8fff8', '#0fa3b1'] },
  { name: 'cherry',  bg: ['#4d0f27', '#0d0207'], glow: '#ff5c7f', balls: ['#ff3355', '#ffd1dc', '#ff8fa3', '#ffb347', '#c9184a', '#fff0f3'] },
  { name: 'citrus',  bg: ['#4a2a05', '#0c0501'], glow: '#ffb02e', balls: ['#ffb703', '#fb5607', '#ffee70', '#8ac926', '#ff006e', '#fff3b0'] },
  { name: 'midnight', bg: ['#10245c', '#02040f'], glow: '#5b8cff', balls: ['#5b8cff', '#a0c4ff', '#f72585', '#ffd60a', '#4cc9f0', '#e0e7ff'] },
  { name: 'jungle',  bg: ['#0d4023', '#020a05'], glow: '#5cf07f', balls: ['#38d66b', '#d9ed92', '#ff9f1c', '#2ec4b6', '#f15bb5', '#fee440'] },
  { name: 'bubblegum', bg: ['#51174f', '#0c020d'], glow: '#ff7be5', balls: ['#ff7be5', '#7bdff2', '#f7d6e0', '#b388eb', '#fff07c', '#80ffdb'] },
  { name: 'ember',   bg: ['#431407', '#0a0201'], glow: '#ff7033', balls: ['#ff7033', '#ffd166', '#ef476f', '#fff1d6', '#c1440e', '#ffa94d'] },
];

const HEROES = {
  frog:    { hooks: ["Don't feed the frog", 'He said he was hungry', 'One more bite?'], colors: ['#54d15a', '#ff8a3d', '#36b8e0', '#c86bff'], label: 'Frog' },
  cat:     { hooks: ['Do NOT annoy the cat', 'He hates bouncy balls', 'One slap = more balls'], colors: ['#f29b45', '#8d93a8', '#5d4a6e', '#f0d9b8'], label: 'Cat' },
  monster: { hooks: ['He is allergic to balls', "Don't poke the eye", 'Wait for the sneeze'], colors: ['#8d5cff', '#25c4a0', '#ff5c9a', '#3f8cff'], label: 'Monster' },
  robot:   { hooks: ['The robot has one job', 'Error: too many balls', 'Unit 7 will not stop'], colors: ['#dfe6ee', '#ffcf3f', '#ff6d5a', '#59d0c8'], label: 'Robot' },
  toaster: { hooks: ["Don't put balls in a toaster", 'Breakfast went wrong', 'Wait for the DING'], colors: ['#ef5350', '#63c7c0', '#f5c451', '#cfd6e0'], label: 'Toaster' },
  donut:   { hooks: ['This donut spins faster', 'Too many sprinkles', 'Watch the sprinkles'], colors: ['#ff7ab8', '#7a4a32', '#6fd6e8', '#b98cff'], label: 'Donut' },
  spinner: { hooks: ['Every spin adds more', "You can't look away", 'It never slows down'], colors: ['#ff3d81', '#39e6ff', '#ffe14d', '#8dff6a'], label: 'Spinner' },
  pig:     { hooks: ['The piggy bank is full', 'He keeps saving more', 'One jump = more balls'], colors: ['#ff9db5', '#ffc85a', '#9ad0ff', '#c9a2ff'], label: 'Piggy' },
};
export const HERO_IDS = Object.keys(HEROES);

const BALL_STYLES = ['marble', 'beach', 'pearl', 'neon', 'planet'];
const ENDINGS = ['splat', 'blackhole', 'burnt', 'rocket'];

const fmt = (n) => n.toLocaleString('en-US');

export function makeRecipe(seedText, heroId) {
  const seed = hashSeed(seedText);
  const rng = makeRng(seed);
  const hero = heroId || rng.pick(HERO_IDS);
  const info = HEROES[hero];
  const palette = rng.pick(PALETTES);
  const max = rng.pick([700, 800, 1000, 1000, 1200, 1500]);
  // "Burnt" is a joke about a face, so the faceless spinner skips it.
  const ending = rng.pick(hero === 'spinner' ? ENDINGS.filter((e) => e !== 'burnt') : ENDINGS);
  const recipe = {
    seed, seedText, hero, palette, max, ending,
    heroLabel: info.label,
    heroColor: rng.pick(info.colors),
    ballStyle: rng.pick(BALL_STYLES),
    duration: rng.int(22, 28),
    hook: rng.pick(info.hooks),
  };
  recipe.caption = `${recipe.hook} 👀 Can it hold ${fmt(max)} balls?`;
  return recipe;
}

// Two different characters a day, cycling through all of them before any repeat.
export function dailyRecipe(dateKey, slot, shuffle = 0) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  const count = HERO_IDS.length;
  // Shuffling moves by an even step, so videos 1 and 2 never share a character.
  const index = (day * 2 + slot + shuffle * 2) % count;
  return makeRecipe(`${dateKey}/${slot}/${shuffle}`, HERO_IDS[index]);
}
