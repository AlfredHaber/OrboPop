import { hashSeed, makeRng } from './util.js';
import { PARTS, PART_IDS, SAMPLES, SONG_LIST, songOf, usesSong, usual, clipId } from './packs.js';

// A recipe is everything that makes one video different from another.

// Twelve strong colours in rainbow order. Each split jumps to a distant one.
const COLOR_SETS = [
  ['#ff2d46', '#ff7a1a', '#ffb60a', '#ffe92e', '#9be81e', '#27d13c', '#12d6a0', '#1fd2f5', '#2b8cff', '#4a45f5', '#a33bf2', '#ff3fae'],
  ['#ff4b5c', '#ff9240', '#ffc93f', '#fff06a', '#b9f04a', '#4fe06a', '#35e6bd', '#4fdcff', '#4fa3ff', '#7a78ff', '#c069ff', '#ff6cc4'],
  ['#e8112d', '#ff5a00', '#ff9d00', '#ffd900', '#7fdc00', '#00b83a', '#00c4a7', '#00b4ea', '#0a6cff', '#3a22e0', '#8a18e0', '#f0149a'],
];
// Strong candy colours, for balls that are mixed from the start.
const CANDY = ['#f23434', '#ff6a2b', '#ff8c1a', '#ffc21f', '#35c95a', '#0fb3a2', '#24b0f2', '#2f7df5', '#2a53ee', '#7a3af2', '#b04af0', '#f4509f'];
const BACKDROPS = [['#0b0a16', '#000000'], ['#0a0f1c', '#000001'], ['#150a16', '#010001'], ['#07130f', '#000000'], ['#140c07', '#000000']];
const STYLES = ['steel', 'forge', 'neon', 'gold', 'glass'];
const ENDINGS = ['blast', 'flood', 'blackhole', 'chain', 'smash']; // what Auto picks from; creatures are chosen by hand
const CREATURES = ['monster', 'octopus', 'snake'];

// walls: the arenas each machine works in. pace: how fast it moves by itself, 1 if not given.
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
  roller:   { label: 'Rolling gears', walls: ['circle'], giant: 32, fixed: ['shape', 'bounce', 'rim'], captions: ['The gears never stop rolling ⚙️', 'One tiny ball vs four gears'] },
  oval:     { label: 'Oval gear', walls: ['circle'], giant: 32, fixed: ['shape', 'bounce', 'rim'], captions: ['It rolls over every single ball ⚙️', 'One gear. Too many balls.'] },
  nails:    { label: 'Fingernails', walls: ['circle'], fixed: ['shape'], pace: 0.5, captions: ['These nails never let go 💅', 'They open. They close. It doubles.'] },
  spiral:   { label: 'Spiral', walls: ['circle', 'hex'], captions: ['It winds up and lets go 🌀', 'Watch the spiral swallow them all'] },
  zipper:   { label: 'Zipper', walls: ['circle', 'square'], captions: ['Every tooth fits perfectly 🤐', 'So satisfying when it closes'] },
  wreckers: { label: 'Wrecking balls', walls: ['circle'], fixed: ['shape'], captions: ['Two wrecking balls, one tiny ball 💥', 'Do not stand in the middle'] },
  piano:    { label: 'Piano press', walls: ['square'], fixed: ['shape'], captions: ['A piano that crushes every ball 🎹', 'Every key doubles the balls'] },
  triple:   { label: 'Triple press', walls: ['circle'], fixed: ['shape', 'rim'], giant: 100, captions: ['One big ball vs three presses 😳', 'It keeps dodging until it can not'] },
  beads:    { label: 'Bead dance', walls: ['circle'], fixed: ['shape', 'bounce', 'ending', 'speed'], captions: ['Every ring has its own rhythm ✨', 'Watch the shape fall apart and come back'] },
});
const FIGURES = ['star', 'flower', 'heart', 'ninja'];

const GIANT = [['giant', 'Big to small']]; // one big ball that breaks into smaller and smaller ones
const NO_DODGE = ['beads'];

// Everything that can be chosen by hand. Whatever is not chosen stays automatic.
export const OPTIONS = [
  { key: 'machine', label: 'Machine', choices: Object.keys(MACHINES).map((id) => [id, MACHINES[id].label]) },
  { key: 'speed', label: 'Machine speed', range: [20, 100, 5], about: 'How fast the machine moves', note: (v) => (!v ? 'Its own pace' : `Video about ${Math.round((18 * (v / 100) ** -0.85 + 7) / 5) * 5} s`) },
  { key: 'dodge', label: 'Dodge', only: (r) => !NO_DODGE.includes(r.machine), choices: [['on', 'First ball dodges 10 s'], ['off', 'Off']] },
  ...PART_IDS.map((part) => ({ key: part, part, label: PARTS[part].label, only: (r) => part !== 'pop' || r.machine !== 'beads' })),
  { key: 'song', label: 'Song', only: usesSong, choices: SONG_LIST },
  { key: 'figure', label: 'Shape', only: (r) => r.machine === 'beads', choices: [['star', 'Star'], ['flower', 'Flower'], ['heart', 'Heart'], ['ninja', 'Ninja star']] },
  { key: 'shape', label: 'Walls', choices: [['square', 'Box'], ['hex', 'Hexagon'], ['circle', 'Circle']] },
  { key: 'rim', label: 'Border look', only: (r) => r.machine !== 'beads' && !MACHINES[r.machine].fixed?.includes('rim') && (r.shape === 'circle' || (r.anyWall && MACHINES[r.machine].walls.includes('circle'))), choices: [['line', 'Line'], ['gear', 'Gear ring'], ['steel', 'Steel ring']] },
  { key: 'border', label: 'Border', only: () => true, choices: [['steady', 'Steady'], ['shaky', 'Shaky']] },
  { key: 'bounce', label: 'Bounce', range: [50, 100, 5], about: 'Speed the balls keep when they hit a wall', note: (v) => (!v ? 'Slows as it fills' : v === 100 ? 'Never slows' : `Loses ${100 - v}% a hit`) },
  { key: 'balls', label: 'Balls', choices: [['small', 'Small'], ['medium', 'Medium'], ['big', 'Big'], ...GIANT] },
  { key: 'style', label: 'Metal', choices: [['steel', 'Steel'], ['forge', 'Hot iron'], ['neon', 'Neon'], ['gold', 'Gold'], ['glass', 'Glass']] },
  { key: 'colors', label: 'Colors', choices: [['bright', 'Bright'], ['soft', 'Soft'], ['deep', 'Deep'], ['candy', 'Candy']] },
  { key: 'ending', label: 'Ending', choices: [['blast', 'Blast'], ['flood', 'Bubble pop'], ['blackhole', 'Black hole'], ['chain', 'Chain'], ['smash', 'Shatter'], ['redhot', 'Red hot'], ['monster', 'Monster'], ['octopus', 'Octopus'], ['snake', 'Snake']] },
  { key: 'finish', label: 'Machine at the end', only: (r) => r.machine !== 'beads' && !['smash', 'redhot'].includes(r.ending) && !CREATURES.includes(r.ending), choices: [['breaks', 'Breaks'], ['works', 'Keeps working']] },
];
export const soundName = (part, kind, clips = []) => (clipId(kind) ? clips.find((c) => c.id === clipId(kind))?.title || 'My sound' : SAMPLES[part].find(([id]) => id === kind)?.[1]);
export const isSound = (part, kind) => !!clipId(kind) || SAMPLES[part].some(([id]) => id === kind);
// Not every choice makes sense for every video.
export const fits = (o, r) => (o.only ? o.only(r) : !MACHINES[r.machine].fixed?.includes(o.key));
const BALLS = { small: 11.6, medium: 13.5, big: 17, giant: 12 };
const COLOR_NAMES = ['bright', 'soft', 'deep', 'candy'], PALETTES = [...COLOR_SETS, CANDY];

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
  if (picks.colors) { recipe.colorName = picks.colors; recipe.colors = PALETTES[COLOR_NAMES.indexOf(picks.colors)]; }
  const triple = machine === 'triple', balls = picks.balls || (triple ? 'giant' : null);
  if (balls) { recipe.balls = balls; recipe.ballSize = BALLS[balls]; }
  if (balls === 'giant' && machine !== 'beads') { recipe.giant = info.giant || 62; if (!picks.colors) { recipe.colorName = 'candy'; recipe.colors = CANDY; recipe.firstColor = [5, 5, 7, 11, 2][seed % 5]; } }
  if (triple) { recipe.backdrop = ['#0b2226', '#020a0b']; if (!picks.style) recipe.style = 'steel'; if (!picks.ending) recipe.ending = 'redhot'; }
  recipe.dodge = NO_DODGE.includes(machine) ? 'off' : picks.dodge || (triple ? 'on' : 'off');
  if (picks.bounce && !info.fixed?.includes('bounce')) recipe.bounce = picks.bounce / 100;
  recipe.speed = picks.speed && !info.fixed?.includes('speed') ? picks.speed / 100 : null; recipe.pace = info.pace || 1; // null = the machine's own pace
  if (machine === 'relay') recipe.fillTime -= 2; // claws catch smaller handfuls
  recipe.caption = `${rng.pick(info.captions)} ${machine === 'beads' ? 'Wait until they all land together 🤯' : "Wait until it's completely full 💥"}`;
  recipe.figure = picks.figure || makeRng(seed ^ 0x57a5).pick(FIGURES); recipe.song = picks.song || songOf(seed);
  const dice = makeRng(seed ^ 0xb02de2);
  recipe.border = picks.border || dice.pick(['steady', 'shaky']);
  // A creature needs the whole arena for himself, so there the machine always breaks.
  recipe.finish = dice.pick(['breaks', 'works']); if (picks.finish) recipe.finish = picks.finish; if (['smash', 'redhot'].includes(recipe.ending) || CREATURES.includes(recipe.ending)) recipe.finish = 'breaks';
  // The gear border is round, so choosing it brings the circle with it.
  recipe.anyWall = !picks.shape; if (['gear', 'steel'].includes(picks.rim) && recipe.anyWall && info.walls.includes('circle')) recipe.shape = 'circle';
  const rim = picks.rim || (dice.f() < 0.4 ? 'gear' : 'line'); recipe.rim = machine === 'oval' ? 'gear' : triple ? 'steel' : recipe.shape === 'circle' && machine !== 'roller' && machine !== 'beads' ? rim : 'line';
  recipe.mix = mixOf(recipe, picks.mix);
  return recipe;
}

// The four sounds of a video: which one, on or off, and how loud.
function mixOf(recipe, picks = {}, auto = {}) {
  const mix = {}; for (const p of PART_IDS) { const a = { kind: usual(p, recipe.machine), on: true, vol: 1, ...auto[p] }; if (picks[p]?.kind) a.on = true; mix[p] = { ...a, ...picks[p] }; } return mix;
}
// Sounds that go well together, for a shuffle. It also decides which ones are on:
// a good video is one clear idea, not everything at once.
function surprise(recipe, picks = {}) {
  const dice = makeRng(recipe.seed ^ 0x50d2), beads = recipe.machine === 'beads', all = SAMPLES.pop.map(([id]) => id), at = all.indexOf('classic'), real = all.slice(0, at + 1), tunes = all.slice(at + 1, -2);
  // The oval gear mostly keeps the melody that was made for it.
  const chosen = picks.pop?.kind || (recipe.machine === 'oval' && dice.f() < 0.65 ? 'popsong' : recipe.machine === 'triple' && dice.f() < 0.7 ? 'rise' : null), pop = chosen || dice.pick(dice.f() < 0.18 ? ['ting'] : dice.f() < 0.55 ? real : dice.f() < 0.6 ? tunes : ['song', 'storm']), boom = { kind: dice.pick(SAMPLES.boom)[0] };
  // Your own sound, or a song: that is the star, so nothing gets in its way.
  if (clipId(pop) || pop === 'storm') return { bg: { on: dice.f() < 0.35, vol: 0.6 }, pop: { kind: pop }, wall: { on: false }, boom };
  if (pop === 'song') return { bg: { on: dice.f() < 0.5, vol: 0.7 }, pop: { kind: pop }, wall: { kind: 'song', on: beads || dice.f() < 0.5 }, boom };
  // An instrument: the border plays along, the machine stays soft.
  if (tunes.includes(pop)) return { bg: { on: dice.f() < 0.6, vol: 0.7 }, pop: { kind: pop }, wall: { kind: pop, on: beads || dice.f() < 0.7 }, boom };
  // Glass: every touch is a small tick, every crush a ting. The machine is only far behind it.
  if (pop === 'ting') return { bg: { on: dice.f() < 0.5, vol: 0.5 }, pop: { kind: pop }, wall: { kind: beads ? 'crystal' : 'glass', on: true }, boom };
  if (pop === 'rise') return { bg: { on: true }, pop: { kind: pop }, wall: { kind: beads ? 'crystal' : 'clicks', on: true }, boom };
  // The real thing: the machine and the balls. Only sometimes you hear the border too.
  return { bg: { on: true }, pop: { kind: pop }, wall: { kind: beads ? dice.pick(tunes) : dice.pick(['tap', 'glass', pop === 'classic' ? 'tap' : pop]), on: beads || dice.f() < 0.35 }, boom };
}

// Two different machines a day, going through all of them before any repeat.
export function dailyRecipe(dateKey, slot, shuffle = 0, picks = {}) {
  const [y, m, d] = dateKey.split('-').map(Number), day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  // Shuffling moves by three, which visits all eight machines.
  const recipe = makeRecipe(`${dateKey}/${slot}/${shuffle}`, MACHINE_IDS[(day * 2 + slot + shuffle * 3) % MACHINE_IDS.length], picks);
  // Every shuffle also brings other sounds.
  if (shuffle) recipe.mix = mixOf(recipe, picks.mix, surprise(recipe, picks.mix));
  return recipe;
}

// The caption you can copy after saving.
export const captionOf = (r) => `${r.caption}${usesSong(r) ? ' Can you guess the song? 🎵' : ' Sound on 🔊'}`;
