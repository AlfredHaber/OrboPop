import { clamp, lerp, smooth, ramp, easeIn, easeOut, backOut, makeRng, TAU } from './util.js';
import { createMachine } from './machines.js';
import { makeShape } from './shape.js';
import { CREATURES, setLead } from './creatures.js';

export const W = 1080, H = 1920;
export const CX = 540, CY = 930, R = 472;
export const FPS = 60;
const DT = 1 / FPS, SUBSTEPS = 2;

const SPEED = 620;       // balls fly straight at this speed, like billiards
const SLOWEST = 200;     // with a chosen bounce below 100%, balls never get slower than this
const LAST_CATCH = 20.9; // seconds; past this the balls it has grow until it is full, so every video stays under 30
const LAST_CATCH_CREATURE = 19.6, LATEST = 20.4; // creatures need more time for their show; the second one is for slow fills
const SETTLE = 0.5;    // time for the last gaps to close, while the machine keeps working
export const LAST_BITE = 1.35; // the last crush, against a completely full arena. It ends in the explosion.
const BURST = 0.6;     // with a creature: the machine blows up, then he comes
const REBUILD = 1.15;  // time to redraw the empty scene, so the video loops
const LEAK = 2.45;      // red hot: the ring cracks open bit by bit before it goes
const CRACKS = [0, 0.5, 0.95, 1.34], OUT = 200; // when it cracks; the mark of a ball that got out
const SHY = [10, 12.5];  // seconds the first ball dodges
const ENDING_TIME = { redhot: 2.2, blast: 2.1, flood: 2.7, blackhole: 2.35, chain: 3.0, smash: 2.1 };

// The first seconds decide if people stay. This tries a few opening shots and
// keeps the first one that is caught early and multiplies well.
function bestKick(recipe) {
  let best = 0, score = -1e9;
  const rolls = ['roller', 'oval'].includes(recipe.machine), slow = recipe.speed ?? recipe.pace, wait = recipe.machine === 'triple' ? 1.9 : Math.min(2.2, 1 / slow), tries = rolls ? 18 : 8, long = (rolls ? 2.6 : 4.5) * wait;
  for (let kick = 0; kick < tries; kick++) {
    const S = new Sim({ ...recipe, kick }, true); let first = 0;
    while (S.t < long && (first || S.t < (rolls ? long : 1.7 * wait) || kick === 0)) { S.step(); if (!first && S.crushes) first = S.t; }
    const s = Math.min(16, S.total) - (first ? Math.max(0, first - 1.6 * wait) * 12 : 100);
    if (s > score) { score = s; best = kick; }
    if (first && first < (rolls ? 2 : 1.7) * wait && S.total >= (rolls ? 2 : 5)) break;
  }
  return best;
}

// The first ball gets away again and again. This looks for a way to bounce that the
// machine misses every time: when it is caught too soon, only the last bounces change.
function planDodge(recipe) {
  const rng = makeRng(recipe.seed ^ 0xd0d6e), roll = () => rng.range(-1, 1), tight = recipe.machine === 'triple', dodge = recipe.dodge === 'on', until = dodge ? rng.range(...SHY) : 0.6, late = dodge ? 2.8 : 2.2;
  let moves = Array.from({ length: 160 }, roll), best = null, score = -1e9, here = null, mark = -1e9, sized = null, last = 0, fails = 0; const began = performance.now();
  for (let k = 0; k < 200; k++) {
    const S = new Sim({ ...recipe, kick: 0, moves, until, sized }, true); sized ||= S.sized; let caught = 0, bad = 0;
    // Steel never cuts into the ball: it is either out of the way or right in the middle.
    while (S.t < until + late + 1 && !caught) { S.step(); if (tight && S.pinch > 20) { caught = S.t; bad = 1; } else if (S.batches.length || S.crushes || S.n !== 1) caught = S.t; }
    const end = caught || until + late + 1, good = caught && end >= until && !bad, v = good ? 20 - (end - until) : Math.min(end, until) - until - 1;
    if (v > score) { score = v; best = moves; }
    if (v > mark) { mark = v; here = moves; last = S.turns; fails = 0; } else fails++;
    if (good && end < until + Math.min(late, 1.8 + k / 60)) break; // the longer it looks, the less picky it gets
    const spent = performance.now() - began; if (spent > 4000 || (score > 0 && spent > 1200)) break; // a slow phone never waits long
    // Back to the last bounces before it went wrong, and further back if that does not help.
    let at = Math.max(0, last - 1 - Math.floor(fails / 3)); if (fails > 26) { at = Math.floor(rng.f() * last * 0.6); mark = -1e9; fails = 0; } // a dead end: try another way
    moves = here.slice(); for (let m = at; m < 120; m++) moves[m] = roll(); for (let m = 120 + Math.floor(at / 4); m < 160; m++) if (rng.f() < 0.3) moves[m] = roll();
  }
  recipe.moves = best; recipe.until = until; recipe.dodged = score;
}

export class Sim {
  // bare: only the round itself, without a creature at the end.
  constructor(recipe, bare = false) {
    if ((recipe.dodge === 'on' || recipe.machine === 'triple') && !recipe.moves) { recipe.kick = 0; planDodge(recipe); }
    recipe.kick ??= bestKick(recipe);
    this.recipe = recipe;
    this.rng = makeRng(recipe.seed ^ 0x9e3779b9);
    this.frame = 0; this.t = 0; this.done = false;
    this.phase = 'play';

    const cap = 4600, f = () => new Float32Array(cap);
    this.cap = cap;
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f();
    this.size = f(); this.age = f(); this.ang = f(); this.rad = f();
    this.z = f(); this.vz = f();
    this.color = new Uint8Array(cap); this.dead = new Uint8Array(cap); this.group = new Uint8Array(cap); this.late = 0;
    this.next = new Int32Array(cap); this.head = new Int32Array(1);
    this.n = 0;

    this.batches = [];   // balls being crushed right now
    this.events = [];    // sounds starting on this frame
    this.parts = []; this.shocks = []; this.shards = []; this.debris = []; this.chunks = []; this.pops = [];
    this.shake = 0; this.flash = 0; this.pulse = 0; this.tension = 0; this.fill = 0;
    this.jolt = 0; this.closing = false; this.works = recipe.finish === 'works' && !CREATURES[recipe.ending]; // the machine survives the explosion
    this.ring = 1; this.hole = 0; this.show = 1; this.ballShow = 1; this.swell = 1;
    this.tint = 0; this.crushes = 0; this.lastColor = -1; this.marks = new Set();

    this.first = recipe.giant || 0; this.holes = null; this.outs = 0;
    this.slow = recipe.speed ?? recipe.pace; // a slower machine needs more time, so the video gets longer
    this.shape = makeShape(recipe.shape, R); this.help = this.lag = 0;
    this.newMachine();
    this.measure();
    this.reset();
    this.lastCatch = LAST_CATCH; this.fillTime = recipe.fillTime; this.creature = this.guest = this.gate = null;
    if (CREATURES[recipe.ending]) {
      // These videos start with the ball already flying, exactly where the last one left it.
      this.invite = !bare; this.lastCatch = LAST_CATCH_CREATURE; this.fillTime -= 1.6; if (!recipe.lead) setLead(recipe);
      this.stretch(); for (let i = 0; i < recipe.lead; i++) this.step();
    } else this.stretch();
  }

  stretch() { const k = this.slow ** -0.8; this.fillTime *= k; this.lastCatch /= this.slow; this.latest = LATEST / this.slow; }

  // Same seed every time, so the scene at the end matches the first frame.
  newMachine() { this.rng = makeRng(this.recipe.seed ^ 0x9e3779b9); this.machine = createMachine(this.recipe, this); if (this.recipe.dodge === 'on') this.sneak(); }
  // A ball that dodges does not start between the teeth: it waits at the side.
  sneak() {
    const m = this.machine, [sx, sy] = m.start, r = this.first || 24; if (!m.chambers.some((c) => c.inside(sx, sy))) return;
    const cols = m.colliders(), turn = this.recipe.seed % 24; let best = -1e9;
    for (let k = 0; k < 24; k++) for (const back of [20, 60, 110]) {
      const a = -Math.PI / 2 + ((k + turn) / 24) * TAU, d = this.shape.rim(a) - r - back, x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d, free = Math.min(40, ...cols.map((c) => segDist(c, x, y) - c.r - r)) - (m.chambers.some((c) => c.inside(x, y)) ? 500 : 0) - back * 0.15;
      if (free > best) { best = free; m.start = [x, y]; }
    }
  }

  // Free room around the parked machine decides how many balls "full" means.
  measure() {
    if (this.recipe.sized) { [this.free, this.area, this.max] = this.recipe.sized; return; }
    this.machine.rest(this);
    const cols = this.machine.colliders();
    let free = 0;
    for (let gy = -560; gy <= 560; gy += 10) for (let gx = -560; gx <= 560; gx += 10) {
      if (this.shape.inside(gx, gy) && !cols.some((c) => segDist(c, CX + gx, CY + gy) < c.r)) free++;
    }
    this.free = free * 100; let all = 0; for (let gy = -560; gy <= 560; gy += 10) for (let gx = -560; gx <= 560; gx += 10) if (this.shape.inside(gx, gy)) all++; this.area = all * 100;
    this.max = Math.round((this.free * 0.98) / (Math.PI * this.recipe.ballSize ** 2 * 0.97)); this.sized = [this.free, this.area, this.max];
  }

  reset() {
    this.newMachine();
    this.batches = []; this.cols = [];
    this.n = 1; this.fill = 0; this.crushes = 0; this.brim = 0; this.last = null; this.fuse = false; this.boost = [CX, CY]; this.turns = 0; this.pinch = 0; this.caught = 0; this.holes = null; this.outs = 0; this.spin = 0; this.fresh = [0.5, 0.16];
    [this.x[0], this.y[0]] = this.machine.start;
    this.vx[0] = this.vy[0] = 0; this.z[0] = 0; this.vz[0] = 0;
    this.age[0] = 9; this.ang[0] = 0; this.dead[0] = 0; this.group[0] = 0;
    this.color[0] = this.recipe.firstColor; this.tint = this.recipe.firstColor;
    this.r = this.radiusFor(1); this.size[0] = this.first ? this.first / this.r : 1; this.mass = this.size[0] ** 2;
  }
  // While the first ball dodges, the clock of the video has not started yet.
  get shy() { return !!this.recipe.moves && this.n === 1 && !this.crushes; }
  // The machine snaps at it and misses.
  get teased() { return this.recipe.dodge === 'on' && this.shy && this.t < this.recipe.until; }
  get clock() { return this.recipe.dodge === 'on' ? (this.caught ? this.t - this.caught + 1 : 0) : this.t; }
  // Balls of different sizes: what counts is how much room they take.
  weigh() { let q = 0; this.outs = 0; for (let i = 0; i < this.n; i++) { if (this.dead[i]) continue; if (this.group[i] === OUT) { this.outs++; continue; } q += this.first ? this.size[i] ** 2 : 1; } for (const b of this.batches) for (const it of b.items) q += this.first ? it.s ** 2 : 1; this.mass = q; }
  // New balls grow for a moment.
  young(i) { return Math.min(1, this.fresh[0] + this.age[i] / this.fresh[1]); }
  get kidSize() { return this.first ? Math.max(this.r, this.first * 0.5 * (this.before || 1) ** -0.33) : this.r; }

  get total() { let n = this.n; for (const b of this.batches) n += b.items.length; return n; }
  radiusFor(n) {
    // Full to the brim: they swell into every gap that is left. Once the machine is gone, into its place too.
    if (this.phase === 'burst') return Math.sqrt(this.area / (n * Math.PI * 0.97));
    if (this.brim) return Math.min(this.most, Math.sqrt((this.space * (1.0 + 0.05 * this.tension)) / (Math.max(1, this.first || this.holes ? this.mass : this.n) * Math.PI * 0.97)));
    if (this.first) return this.recipe.ballSize;
    return Math.min(this.recipe.ballSize + (24 - this.recipe.ballSize) * Math.pow(n, -0.42), Math.sqrt((this.free * 0.97) / (n * Math.PI * 0.97)));
  }
  // Rough 0..1 position in the video, for the progress bar.
  get progress() {
    if (this.phase === 'play') return this.brim ? 0.7 + 0.1 * Math.min(1, (this.t - this.brim) / 2.4) : 0.7 * Math.min(1, Math.log(this.total) / Math.log(this.max));
    if (this.phase === 'burst' || this.phase === 'leak') return 0.81;
    return Math.min(1, 0.82 + (0.18 * this.tau) / (this.tEnd + (this.creature ? 0 : REBUILD)));
  }

  // ---- effects used by the machines ------------------------------------------

  // k: how many balls it is about.
  sound(name, gain = 1, rate = 1, pan = 0, k = 1, more = false) { if (this.events.length < 18) this.events.push({ name, gain, rate, pan, k, more }); }
  spark(x, y, vx, vy, o = {}) {
    if (this.parts.length > 460) return;
    this.parts.push({ x, y, vx, vy, age: 0, life: 0.5, size: 5, color: 0, drag: 2.5, g: 0, ...o });
  }
  burst(x, y, n, speed, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, TAU), v = speed * this.rng.range(0.25, 1);
      this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, { life: this.rng.range(0.25, 0.6), ...o });
    }
  }
  shock(x, y, o = {}) { this.shocks.push({ x, y, age: 0, life: 0.45, size: 200, width: 12, color: -1, ...o }); }
  pop(x, y, r, color) { if (this.pops.length < 900) this.pops.push({ x, y, r, color, age: 0 }); }

  // ---- catching and splitting ----------------------------------------------------

  // Takes every ball that is really inside the machine at this moment.
  capture(inside, cx, cy, room) {
    const items = []; if (this.phase === 'after' && !this.hungry) return null;
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.dead[i] || this.z[i] > 0 || !inside(this.x[i], this.y[i])) continue;
      items.push({ x: this.x[i], y: this.y[i], c: this.color[i], s: this.size[i], a: this.ang[i] });
      this.remove(i);
    }
    if (!items.length) return null;
    const b = { items, cx, cy, room, sx: 1, sy: 1, axis: 0, heat: 0 };
    this.batches.push(b);
    return b;
  }
  remove(i) {
    const j = --this.n;
    if (i === j) return;
    for (const a of [this.x, this.y, this.vx, this.vy, this.size, this.age, this.ang, this.color, this.z, this.vz, this.dead, this.group]) a[i] = a[j];
  }

  // A colour far from both the crushed balls and the previous split.
  nextColor(items) {
    const len = this.recipe.colors.length, count = new Array(len).fill(0);
    for (const it of items) count[it.c]++;
    const main = count.indexOf(Math.max(...count)), far = (a, b) => { const d = Math.abs(a - b) % len; return Math.min(d, len - d); };
    const good = [...Array(len).keys()].filter((c) => far(c, main) >= 3 && (this.lastColor < 0 || far(c, this.lastColor) >= 2));
    this.lastColor = this.rng.pick(good.length ? good : [(main + 5) % len]);
    return this.lastColor;
  }

  // Every caught ball becomes two, always. If the last split goes past the
  // target, the balls shrink a little so they still fit exactly.
  room(k) { return Math.min(k * ((this.first && this.machine.litter?.(this.before)) || 2), this.cap - 8 - this.total + k); }

  add(x, y, vx, vy, color) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.size[i] = this.rng.range(0.93, 1.04) * (this.first ? this.kidSize / this.r : 1); this.age[i] = 0; this.ang[i] = this.rng.range(0, TAU);
    // Mixed colours: the first split brings two, then it is all of them.
    if (this.first) color = this.before < 2 ? [2, 3][i % 2] : this.rng.int(0, this.recipe.colors.length - 1);
    this.color[i] = color; this.dead[i] = 0; this.z[i] = 0; this.vz[i] = 0; this.group[i] = this.late;
  }

  // A handful is never crushed all at once. A few balls give way, the steel moves
  // on, then a few more, and the doubled ones pour out while it is still closing.
  // last: the bite that ends in the explosion keeps more than half for the end.
  crush(b, last) {
    this.before = this.total; this.spin = this.rng.range(0, TAU); if (!this.caught) this.caught = this.t; if (this.machine.litter) this.fresh = this.before < 40 ? [0.5, 0.2] : [0.4, 0.55];
    const k = b.items.length, m = k < 4 ? k : Math.min(9, Math.round(2 + 0.75 * Math.log2(k))), size = Array.from({ length: m }, () => this.rng.range(0.5, 1.5));
    if (last && m > 1) size[m - 1] = 1.25 * size.slice(0, -1).reduce((s, v) => s + v, 0);
    const all = size.reduce((s, v) => s + v, 0); let left = k;
    b.steps = size.map((v, j) => { const n = j === m - 1 ? left : clamp(Math.round((k * v) / all), 1, left - (m - 1 - j)); left -= n; return { n, at: j === m - 1 ? 1 : (j + 1 - this.rng.range(0, 0.3)) / m }; });
    if (this.calmer) b.steps.forEach((q, j) => { q.at = (j + 0.05) / m; }); // the first one goes at the very moment the steel meets
    b.k = k; b.step = 0; b.color = this.nextColor(b.items); return 1 + 0.3 * (m - 1);
  }
  // However fast the machine runs, a crush never rushes: you have to see it happen.
  get calm() { return Math.min(1, 1.6 / (this.rate || 1)); }
  // How far the steel got, 0 to 1: it jumps forward when balls give way, then has to push again.
  given(b, u) {
    const j = Math.min(b.step, b.steps.length - 1), a = j ? b.steps[j - 1].at : 0, f = clamp((u - a) / Math.max(0.01, b.steps[j].at - a));
    return (j + 0.62 * easeOut(clamp(f / 0.32)) + 0.38 * f) / b.steps.length;
  }
  // Splits every group whose moment has come. out: the openings, as [x, y, direction,
  // speed], or a function that places the balls itself.
  feed(b, u, out) {
    while (b.step < b.steps.length && u >= b.steps[b.step].at) {
      const { n } = b.steps[b.step], ca = Math.cos(b.axis), sa = Math.sin(b.axis), more = b.step++ > 0;
      for (const it of b.items) { const dx = it.x - b.cx, dy = it.y - b.cy, p = (dx * ca + dy * sa) * b.sx, q = (-dx * sa + dy * ca) * b.sy; it.px = b.cx + p * ca - q * sa; it.py = b.cy + p * sa + q * ca; }
      // Neighbours go together.
      const c = this.rng.pick(b.items); for (const it of b.items) it.far = (it.px - c.px) ** 2 + (it.py - c.py) ** 2; b.items.sort((p, q) => p.far - q.far);
      const count = this.room(n), group = b.items.splice(0, n); let mx = 0, my = 0;
      for (const it of group) { mx += it.px / n; my += it.py / n; if (this.calmer) continue; this.pop(it.px, it.py, this.first ? this.r * it.s : this.r, it.c); if (this.rng.f() < 14 / n) this.burst(it.px, it.py, 2, 420, { color: it.c, size: 5 }); }
      if (typeof out === 'function') out(group, count - n); else this.pour(count, out, b.color);
      if (!b.items.length) this.batches.splice(this.batches.indexOf(b), 1);
      this.celebrate(mx, my, n, b.color, more);
    }
  }
  pour(count, out, color) {
    const { rng } = this, step = this.kidSize * 1.03, spread = (v) => step * Math.sqrt(count / v.length), fits = out.filter(([x, y, a]) => { const d = Math.min(60, spread(out)); return this.shape.inside(x + Math.cos(a) * d - CX, y + Math.sin(a) * d - CY); }), list = fits.length ? fits : out, wide = spread(list);
    const first = rng.int(0, list.length - 1), spin = rng.range(0, TAU);
    for (let i = 0; i < count; i++) {
      const [x, y, dir, speed = 640] = list[(first + i) % list.length], a = spin + i * 2.39996, d = step * Math.sqrt(Math.floor(i / list.length) + 0.3), go = dir + rng.range(-0.5, 0.5), v = speed * rng.range(0.7, 1.15);
      const [px, py] = this.shape.clamp(x + Math.cos(dir) * wide + Math.cos(a) * d - CX, y + Math.sin(dir) * wide + Math.sin(a) * d - CY, this.r);
      this.add(CX + px, CY + py, Math.cos(go) * v, Math.sin(go) * v, color);
    }
  }

  // The triple press keeps it clean: one thin ring where they break, nothing else.
  get calmer() { return !!this.machine.litter; }
  // more: the same handful goes on, so it is not a new one.
  celebrate(x, y, k, color, more = false) {
    const big = clamp(Math.log2(k + 1) / 8); if (!more) this.crushes++;
    this.tint = color; this.pulse = Math.max(this.pulse, 0.4 + 0.55 * big);
    this.shake += 3 + 13 * big;
    if (this.calmer) { if (!more) this.shock(x, y, { size: 95 + 60 * big, width: 5, color: -1, life: 0.32 }); }
    else {
      this.shock(x, y, { size: 110 + 230 * big, width: 8 + 11 * big, color, life: 0.36 + 0.15 * big });
      if (!more) this.shock(x, y, { size: 70 + 130 * big, width: 7, color: -1, life: 0.3 });
      this.burst(x, y, 6 + Math.round(20 * big), 500 + 700 * big, { color });
    }
    const pan = (x - CX) / 600; if (more) this.sound('m-step', 0.5 + 0.5 * big, 1.1 - 0.2 * big, pan, k);
    this.sound('burst', 0.55 + 0.4 * big, 1.35 - 0.5 * big, pan, k, more);
  }

  // ---- one frame -----------------------------------------------------------------------

  step() {
    this.events.length = 0;
    this.frame++; this.t = this.frame * DT;
    this.shake *= Math.exp(-7 * DT); this.flash *= Math.exp(-7 * DT); this.pulse *= Math.exp(-4.5 * DT); this.jolt *= Math.exp(-7 * DT); this.touched = this.hits = this.side = this.clacks = 0;
    let dt = DT;
    if (this.phase === 'play') this.playFrame();
    else if (this.phase === 'burst') this.burstFrame();
    else if (this.phase === 'leak') this.leakFrame();
    else dt = this.afterFrame();
    if (this.hits) this.events.push({ name: 'touch', gain: 1, rate: 1, pan: (0.6 * this.side) / this.hits, k: this.hits }); // how many balls hit the border
    if (this.clacks) this.events.push({ name: 'clack', gain: 1, rate: 1, pan: 0, k: this.clacks }); // and how many balls hit each other or the machine
    this.updateEffects(dt);
    for (let i = 0; i < this.n; i++) { this.age[i] += dt; this.ang[i] += (this.vx[i] * dt) / Math.max(8, this.r); }
  }

  playFrame() {
    const total = this.total, { clock } = this; if (this.first) this.weigh();
    if (!this.caught && (this.n !== 1 || this.batches.length || this.crushes)) this.caught = this.t;
    if (!this.batches.some((b) => b.steps)) this.before = total;
    const full = this.first ? this.mass : total; this.fill = clamp(full / this.max);
    // The machine speeds up as it fills, and catches up if it falls behind.
    const target = Math.pow(this.max, Math.pow(Math.min(1.1, clock / this.fillTime), 0.8));
    this.rate = clamp(1.1 + Math.log(target / total), 0.7, clock > this.fillTime - 2 ? 3 : 2.7) * (1 + 0.25 * this.fill) * this.slow;
    // Never longer than 30 seconds: past this point the balls it has grow to fit.
    if (!this.brim && (full >= this.max || clock > (this.invite !== undefined && this.fill < 0.7 ? this.latest : this.lastCatch))) { this.brim = this.t; this.space = this.free; this.most = Math.max(this.recipe.ballSize * 1.7, 1.25 * Math.sqrt(this.free / (full * Math.PI * 0.97))); this.sound('brim'); }
    if (this.brim) this.strain();
    // With few balls there is no pull at all, only bounces. A crowd gets a gentle
    // current, so the machine keeps finding balls and the video stays short.
    this.lag = clamp(1.4 * Math.log(target / total) - 0.2, 0, this.invite === undefined ? 1.4 : 2.4);
    this.help = Math.max(this.lag * ramp(total, 6, 26), 1.3 * ramp(this.fill, 0.08, 0.35));
    if (this.frame === 8) this.kickOff();
    this.machine.update(this, DT * this.rate);
    // The last ones are out, twice as many as went in: that is one push too much.
    if (this.fuse || (this.brim && this.t - this.brim > Math.min(10, 4 / this.slow))) { this.boom(); return; }
    this.moveColliders();
    if (this.brim) this.squeeze(); else this.steer();
    this.r += (this.radiusFor(total) - this.r) * (this.brim ? 0.22 : 0.15);
    for (let s = 0; s < SUBSTEPS; s++) this.physics(DT / SUBSTEPS, 'ring');
    // The creature works out his show long before he is needed, a little on every frame.
    if (this.invite) { if (!this.guest && (this.fill > 0.4 || this.brim)) this.guest = new CREATURES[this.recipe.ending](this); this.guest?.think(3); }
  }

  // The first ball rests for a moment, then shoots off.
  kickOff() {
    const p = this.machine.aimAt(this, 0) || [CX, CY], dx = p[0] - this.x[0], dy = p[1] - this.y[0];
    const rng = makeRng(this.recipe.seed + 7919 * this.recipe.kick);
    if (this.recipe.moves) { const a = this.recipe.moves[this.turns++] * Math.PI; this.vx[0] = Math.cos(a) * SPEED; this.vy[0] = Math.sin(a) * SPEED; this.sound('knock', 0.4, 0.8); return; }
    const a = (Math.hypot(dx, dy) < 60 ? rng.range(0, TAU) : Math.atan2(dy, dx)) + rng.sign() * rng.range(0.1, 0.6);
    this.vx[0] = Math.cos(a) * SPEED; this.vy[0] = Math.sin(a) * SPEED; this.sound('knock', 0.4, 0.8);
  }

  steer() {
    const { bounce } = this.recipe;
    if (this.machine.gravity) return; // falling balls need no help
    if (bounce !== null && bounce >= 1) return; // never loses speed, so nothing pulls the balls either
    const { n, x, y, vx, vy } = this, cruise = this.first ? lerp(n < 2 ? 520 : 600, 230, Math.sqrt(this.fill)) : lerp(SPEED, 230, Math.sqrt(this.fill)), moving = this.frame >= 8 && bounce === null;
    for (let i = 0; i < n && moving; i++) {
      // Speed never fades: slow balls pick up again, fast ones settle.
      const sp = Math.hypot(vx[i], vy[i]);
      if (sp < 30) { const a = this.rng.range(0, TAU); vx[i] = Math.cos(a) * 60; vy[i] = Math.sin(a) * 60; }
      else { const k = 1 + (cruise / sp - 1) * (sp < cruise ? 0.12 : 0.035); vx[i] *= k; vy[i] *= k; }
    }
    if (this.help <= 0) return;
    for (let i = 0; i < n; i++) {
      const w = this.machine.want(this, x[i], y[i], i);
      if (!w) continue;
      const k = Math.min(1, w[2] * DT * this.help);
      vx[i] += (w[0] - vx[i]) * k; vy[i] += (w[1] - vy[i]) * k;
    }
  }

  // Completely full, and the machine does not stop. It takes one more bite, the
  // hardest one, and the moment those balls double everything blows up.
  get ready() { return this.brim && this.t - this.brim > SETTLE && !this.last; }
  // Called by the machine when it starts that bite. True if this one is it.
  bite(x = CX, y = CY) {
    const { last } = this;
    if (last?.t === this.t) { last.at.push([x, y]); this.boost = [0, 1].map((k) => last.at.reduce((s, p) => s + p[k], 0) / last.at.length); return true; } // several claws at once
    if (!this.ready) return false;
    this.last = { t: this.t, at: [[x, y]] }; this.boost = [x, y]; if (this.recipe.ending !== 'redhot') this.sound('riser', 0.95, 2 / LAST_BITE); this.sound('jam', 0.7); return true;
  }
  get strength() { return this.last ? clamp((this.t - this.last.t) / LAST_BITE) : 0; }
  strain() {
    const e = this.t - this.brim, u = this.strength;
    this.fill = Math.max(this.fill, ramp(e, 0, SETTLE)); this.tension = this.last ? 0.3 + 0.7 * u : 0.3 * ramp(e, 0, 1); if (this.recipe.ending === 'redhot') this.tension *= 0.4; this.machine.strain(this, this.tension);
    this.once('heart' + Math.floor(e / 0.3), 0, () => { this.sound('heart', 0.5 + 0.4 * u, 1 + 0.4 * u); this.pulse = Math.max(this.pulse, 0.7); });
    if (!this.last || this.recipe.ending === 'redhot') return;
    this.shake = Math.max(this.shake, 2 + 8 * u * u);
    for (const c of [0.3, 0.55, 0.75, 0.9]) if (u > c) this.once('crack' + c, 0, () => {
      this.sound('crack', 0.5 + 0.4 * u, 1.25 - 0.3 * u, this.rng.range(-0.5, 0.5));
      const a = this.rng.range(0, TAU), q = this.shape.rim(a); this.burst(CX + Math.cos(a) * q, CY + Math.sin(a) * q, 14, 520, { color: -1 });
    });
  }

  // Before a creature comes: the machine is blown to pieces, the balls slam
  // against the wall and rush into the place where it was.
  burstFrame() {
    this.tau += DT; this.tension *= 0.86; this.fill = 1;
    if (this.tau > 0.14) this.squeeze(); // and the hole closes again
    this.r += (this.radiusFor(this.n) - this.r) * 0.14;
    for (let s = 0; s < SUBSTEPS; s++) this.physics(DT / SUBSTEPS, 'ring');
    this.guest.think(6);
    if (this.tau >= BURST) { this.phase = 'after'; this.tau = 0; this.tension = 0; this.marks.clear(); this.creature = this.guest; this.tEnd = this.creature.len; this.creature.begin(); }
  }

  // Red hot. The last ones came out and there is no room left: the ring glows, cracks
  // open in four places, balls squirt out, and then all of it goes.
  leakStart() {
    this.phase = 'leak'; this.tau = 0; this.marks.clear(); this.holes = []; this.fuse = false; this.closing = true; this.machine.carryOn(); this.sound('riser', 0.95, 2 / LEAK);
  }
  leakFrame() {
    this.tau += DT; const u = this.tau / LEAK; this.fill = 1; this.tension = 0.4 + 0.6 * u; this.shake = Math.max(this.shake, 1.5 + 6 * u * u); this.weigh();
    this.machine.update(this, DT * 1.3 * Math.max(0.7, this.slow)); this.moveColliders();
    CRACKS.forEach((at, k) => this.once('hole' + k, at, () => {
      const base = this.holes.length ? this.holes[0].a : this.rng.range(-1.1, -0.5), a = base + [0, 2.5, 4.35, 1.3][k] + this.rng.range(-0.15, 0.15), q = this.shape.rim(a), x = CX + Math.cos(a) * q, y = CY + Math.sin(a) * q;
      this.holes.push({ a, half: 0.03, x, y }); this.shake = Math.max(this.shake, 15); this.flash = Math.max(this.flash, 0.1); this.sound('crack', 0.9, 1.1 - 0.06 * k, Math.cos(a) * 0.5); this.pulse = 1;
      this.shock(x, y, { size: 190, width: 12, color: -1, life: 0.35 });
      for (let i = 0; i < 34; i++) { const w = a + this.rng.range(-0.7, 0.7), v = this.rng.range(250, 1300); this.spark(x, y, Math.cos(w) * v, Math.sin(w) * v, { color: -1, size: 8, life: this.rng.range(0.25, 0.7), g: 500 }); }
    }));
    for (const h of this.holes) h.half = Math.min(0.105, h.half + DT * 0.22);
    this.squeeze(); this.r += (this.radiusFor(this.n) - this.r) * 0.16;
    for (let s = 0; s < SUBSTEPS; s++) this.physics(DT / SUBSTEPS, 'ring');
    if (this.tau >= LEAK) this.boom();
  }
  // Is this ball at a crack, or already outside? Then the border does not hold it.
  escapes(i, dt) {
    const { x, y, vx, vy, rad } = this, dx = x[i] - CX, dy = y[i] - CY, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), nx = dx / d, ny = dy / d;
    if (this.group[i] === OUT) {
      vy[i] += 1500 * dt; if (y[i] > H + 60 || x[i] < -60 || x[i] > W + 60) { this.dead[i] = 1; return true; }
      // Outside it rolls down over the ring.
      const over = this.shape.rim(a) + 30 + rad[i] - d; if (over > 0 && this.age[i] > 0) { const k = Math.min(over, 5), vn = vx[i] * nx + vy[i] * ny; x[i] += nx * k; y[i] += ny * k; if (vn < 0) { vx[i] -= 1.35 * vn * nx; vy[i] -= 1.35 * vn * ny; } }
      return true;
    }
    for (const h of this.holes) {
      let q = a - h.a; q = ((q + Math.PI) % TAU + TAU) % TAU - Math.PI; if (Math.abs(q) > h.half * 0.8) continue;
      if (d > this.shape.rim(a) + rad[i] * 0.6) { this.group[i] = OUT; const v = this.rng.range(420, 980), w = h.a + this.rng.range(-0.55, 0.55); vx[i] = Math.cos(w) * v; vy[i] = Math.sin(w) * v; }
      else { vx[i] += nx * 5200 * dt; vy[i] += ny * 5200 * dt; }
      return true;
    }
    return false;
  }

  // A full arena is under pressure: every gap the machine leaves behind is
  // filled at once, because the balls are pushed to where there is room.
  squeeze() {
    const g = 28, w = 40, o = -g * w / 2, { n, x, y, vx, vy, rng, cols } = this, room = this.roomy ||= new Float32Array(w * w), load = this.load ||= new Float32Array(w * w), soft = this.soft ||= new Float32Array(w * w);
    const held = (px, py) => this.batches.some((b) => {
      const c = Math.cos(b.axis), s = Math.sin(b.axis), dx = px - b.cx, dy = py - b.cy, u = (dx * c + dy * s) / b.sx, v = (-dx * s + dy * c) / b.sy; return this.machine.holds(b, b.cx + u * c - v * s, b.cy + u * s + v * c);
    });
    let space = 0;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const px = o + (i + 0.5) * g, py = o + (j + 0.5) * g, X = CX + px, Y = CY + py;
      const open = this.shape.inside(px, py) && !cols.some((c) => X > c.x0 && X < c.x1 && Y > c.y0 && Y < c.y1 && segDist(c, X, Y) < c.r) && !held(X, Y);
      room[j * w + i] = open ? 1 : 0; load[j * w + i] = 0; if (open) space += g * g;
    }
    this.space = Math.max(space, this.area * 0.12);
    const cell = (v, c) => clamp(Math.floor((v - c - o) / g), 1, w - 2), one = (this.r * this.r * Math.PI) / (g * g);
    for (let i = 0; i < n; i++) if (!this.holes || this.group[i] !== OUT) load[cell(y[i], CY) * w + cell(x[i], CX)] += this.first ? one * this.size[i] ** 2 : one;
    // Walls and closed machines count as full, so nothing is pushed against them.
    for (let k = 0; k < w * w; k++) if (!room[k]) load[k] = Math.max(1, load[k]);
    for (let j = 1; j < w - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; soft[k] = (4 * load[k] + 2 * (load[k - 1] + load[k + 1] + load[k - w] + load[k + w]) + load[k - w - 1] + load[k - w + 1] + load[k + w - 1] + load[k + w + 1]) / 16; }
    const shiver = 40 + 110 * this.strength;
    for (let i = 0; i < n; i++) {
      if (this.holes && this.group[i] === OUT) continue;
      const k = cell(y[i], CY) * w + cell(x[i], CX), at = (q) => (room[q] ? soft[q] : Math.max(1, soft[k])), gx = at(k - 1) - at(k + 1), gy = at(k - w) - at(k + w);
      vx[i] += (clamp(gx * 1500, -1300, 1300) - vx[i]) * 0.3 + (rng.f() - 0.5) * shiver; vy[i] += (clamp(gy * 1500, -1300, 1300) - vy[i]) * 0.3 + (rng.f() - 0.5) * shiver;
    }
  }

  moveColliders() {
    const cols = this.machine.colliders(), prev = this.cols, same = prev.length === cols.length;
    const v = (a, b) => (same ? clamp(((a - b) * FPS) / (this.speed || 1), -1700, 1700) : 0);
    cols.forEach((c, i) => {
      const p = prev[i];
      c.vax = v(c.ax, p?.ax); c.vay = v(c.ay, p?.ay); c.vbx = v(c.bx, p?.bx); c.vby = v(c.by, p?.by);
      const m = c.r + Math.max(26, this.biggest || this.first);
      c.x0 = Math.min(c.ax, c.bx) - m; c.x1 = Math.max(c.ax, c.bx) + m; c.y0 = Math.min(c.ay, c.by) - m; c.y1 = Math.max(c.ay, c.by) + m;
    });
    this.cols = cols;
  }

  // ---- physics ----------------------------------------------------------------------------

  physics(dt, bounds) {
    const { n, x, y, vx, vy, rad, size, age, next, dead } = this;
    const chosen = bounds === 'ring' && this.phase === 'play' && !this.brim && this.recipe.bounce !== null;
    this.lucky = chosen && this.help > 0;
    const drag = chosen ? 1 : Math.exp(-(bounds === 'screen' ? 1.4 : 2.5 * ramp(this.fill, 0.15, 0.9)) * dt);
    this.spring = chosen ? 1 : lerp(1, 0.4, ramp(this.fill, 0.08, 0.5)); // 1 = perfect bounce
    const fall = bounds === 'ring' && this.phase === 'play' ? (this.machine.gravity || 0) * dt * (this.brim ? lerp(1, 0.1, ramp(this.t - this.brim, 0, SETTLE)) : 1) : 0;
    if (fall) this.spring = n < 4 ? 0.6 : lerp(0.84, 0.3, ramp(this.fill, 0.02, 0.3)); // the first ball settles, so the gears reach it soon
    let rmax = 1;
    for (let i = 0; i < n; i++) {
      vx[i] *= drag; vy[i] *= drag; if (fall) vy[i] += fall;
      const sp = vx[i] * vx[i] + vy[i] * vy[i];
      if (sp > 4.4e6) { const k = 2100 / Math.sqrt(sp); vx[i] *= k; vy[i] *= k; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt;
      rad[i] = dead[i] ? 0 : this.r * size[i] * this.young(i);
      if (rad[i] > rmax) rmax = rad[i];
    }
    // A few big balls among many small ones are compared with everyone, so the grid can stay fine.
    this.biggest = this.first ? rmax : 0; const huge = this.huge = []; if (this.first && n > 60) { const lim = this.r * 1.9; rmax = 1; for (let i = 0; i < n; i++) if (rad[i] > lim) huge.push(i); else if (rad[i] > rmax) rmax = rad[i]; if (huge.length > 90) { huge.length = 0; for (let i = 0; i < n; i++) if (rad[i] > rmax) rmax = rad[i]; } }
    const lone = huge.length ? rmax : 1e9;
    const cell = rmax * 2.02, gw = Math.ceil(1240 / cell) + 1, gh = Math.ceil(2080 / cell) + 1;
    if (this.head.length < gw * gh) this.head = new Int32Array(gw * gh);
    const head = this.head;
    const cx = (v) => { const c = ((v + 80) / cell) | 0; return c < 0 ? 0 : c >= gw ? gw - 1 : c; };
    const cy = (v) => { const c = ((v + 80) / cell) | 0; return c < 0 ? 0 : c >= gh ? gh - 1 : c; };
    for (let it = 0; it < 2; it++) {
      if (n > 1) head.fill(-1, 0, gw * gh);
      if (n > 1) for (let i = 0; i < n; i++) { if (dead[i] || rad[i] > lone) continue; const c = cx(x[i]) + cy(y[i]) * gw; next[i] = head[c]; head[c] = i; }
      if (n > 1) for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const c = gx + gy * gw;
        for (let i = head[c]; i >= 0; i = next[i]) {
          for (let j = next[i]; j >= 0; j = next[j]) this.pair(i, j);
          if (gx + 1 < gw) for (let j = head[c + 1]; j >= 0; j = next[j]) this.pair(i, j);
          if (gy + 1 < gh) {
            for (let j = head[c + gw]; j >= 0; j = next[j]) this.pair(i, j);
            if (gx > 0) for (let j = head[c + gw - 1]; j >= 0; j = next[j]) this.pair(i, j);
            if (gx + 1 < gw) for (let j = head[c + gw + 1]; j >= 0; j = next[j]) this.pair(i, j);
          }
        }
      }
      for (let k = 0; k < huge.length; k++) { const i = huge[k]; for (let j = 0; j < n; j++) if (!dead[j] && j !== i && (rad[j] <= lone || j > i)) this.pair(i, j); }
      if (bounds === 'ring') {
        for (const c of this.cols) this.collide(c);
        const e = this.spring, { walls } = this.shape;
        if (walls) for (const w of walls) for (let i = 0; i < n; i++) {
          const over = (x[i] - CX) * w.nx + (y[i] - CY) * w.ny - w.d + rad[i]; if (over <= 0 || (this.holes && this.escapes(i, dt / 2))) continue;
          x[i] -= over * w.nx; y[i] -= over * w.ny;
          const vn = vx[i] * w.nx + vy[i] * w.ny;
          if (vn > 0) { vx[i] -= (1 + e) * vn * w.nx; vy[i] -= (1 + e) * vn * w.ny; this.wallHit(i, w.nx, w.ny, vn); }
        }
        else for (let i = 0; i < n; i++) {
          const dx = x[i] - CX, dy = y[i] - CY, lim = R - rad[i], d2 = dx * dx + dy * dy;
          if (d2 <= lim * lim || (this.holes && this.escapes(i, dt / 2))) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, vn = vx[i] * nx + vy[i] * ny;
          x[i] = CX + nx * lim; y[i] = CY + ny * lim;
          if (vn > 0) { vx[i] -= (1 + e) * vn * nx; vy[i] -= (1 + e) * vn * ny; this.wallHit(i, nx, ny, vn); }
        }
      } else {
        if (this.works) for (const c of this.cols) this.collide(c);
        for (let i = 0; i < n; i++) {
          if (x[i] < 0) { x[i] = 0; vx[i] *= -0.3; } else if (x[i] > W) { x[i] = W; vx[i] *= -0.3; }
          if (y[i] < 0) { y[i] = 0; vy[i] *= -0.3; } else if (y[i] > H) { y[i] = H; vy[i] *= -0.3; }
        }
      }
    }
    if (chosen && this.frame >= 8) this.keepSpeed();
  }

  // With a chosen bounce only the walls take speed away. At 100% every ball
  // always moves at exactly the same speed.
  keepSpeed() {
    const { n, vx, vy } = this;
    // Almost full, the squeezing itself moves the balls. Less push then keeps
    // the movement you see just as fast as before.
    const most = SPEED * lerp(1, 0.4, ramp(this.fill, 0.6, 0.95)), least = this.recipe.bounce >= 1 ? most : Math.min(most, SLOWEST);
    for (let i = 0; i < n; i++) {
      const sp = Math.hypot(vx[i], vy[i]);
      if (sp < 1) { const a = this.rng.range(0, TAU); vx[i] = Math.cos(a) * least; vy[i] = Math.sin(a) * least; continue; }
      const k = clamp(sp, least, most) / sp; vx[i] *= k; vy[i] *= k;
    }
  }

  // In a crowd each hit turns a ball a little towards the machine, so the arena
  // still fills in time without anything pulling on balls in flight.
  luck(i) {
    const { x, y, vx, vy } = this, w = this.machine.want(this, x[i], y[i], i); if (!w || (!w[0] && !w[1])) return;
    const now = Math.atan2(vy[i], vx[i]), lim = (this.machine.luck || 0.3) * this.help; let d = Math.atan2(w[1], w[0]) - now; d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const a = now + clamp(d, -lim, lim), sp = Math.hypot(vx[i], vy[i]); vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp;
  }

  // Off the wall: a small flash where it hit, and an angle that is only a touch
  // luckier than real life, so balls find the machine without ever curving.
  wallHit(i, nx, ny, vn) {
    if (this.phase !== 'play') return;
    const { x, y, vx, vy, n } = this, { bounce } = this.recipe;
    if (bounce !== null) { vx[i] *= bounce; vy[i] *= bounce; }
    if (vn > lerp(60, 8, this.fill)) { this.hits++; this.side += nx; }
    if (vn > 140) {
      this.touch(vn, nx); this.jolt = Math.min(1, this.jolt + 1 / Math.sqrt(n));
      if (this.total < 30 && !this.first) this.shock(x[i] + nx * this.rad[i], y[i] + ny * this.rad[i], { size: 40, width: 7, life: 0.24, color: this.color[i] });
    }
    if (this.shy) {
      // It gets away: the next bounce goes where the machine is not.
      if (vn < 40) return; const a = Math.atan2(vy[i], vx[i]) + 0.75 * (this.recipe.moves[this.turns++ % 120] || 0), sp = Math.hypot(vx[i], vy[i]);
      if (Math.cos(a) * nx + Math.sin(a) * ny < -0.12) { vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp; } return;
    }
    if (this.lucky) this.luck(i);
    if (this.fill > 0.3 || (n > 3 && this.rng.f() < 0.35 - 0.3 * this.lag)) return;
    const p = this.machine.aimAt(this, i); if (!p) return;
    const now = Math.atan2(vy[i], vx[i]); let d = Math.atan2(p[1] - y[i], p[0] - x[i]) - now; d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const lim = (n < 2 ? 0.9 : n < 4 ? 0.5 : 0.3) + 0.35 * this.lag, a = now + clamp(d, -lim, lim), sp = Math.hypot(vx[i], vy[i]);
    if (Math.cos(a) * nx + Math.sin(a) * ny < -0.12) { vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp; }
  }

  // A ball touches the border.
  touch(v, pan) {
    if (this.touched > 1 || (this.n > 10 && this.rng.f() > 10 / this.n)) return; this.touched++;
    this.sound(this.n < 10 ? 'bounce' : 'tick', clamp(v / 1500, 0.1, 0.45), 0.9 + this.rng.f() * 0.5, pan * 0.7);
  }
  // A ball knocks against the machine, or against another ball.
  tick(v, pan) {
    if (this.events.length > 5 || (this.n > 10 && this.rng.f() > 10 / this.n)) return;
    this.sound('knock', clamp(v / 1500, 0.1, 0.45), 1.4 + this.rng.f() * 0.7, pan * 0.7);
  }

  pair(i, j) {
    const { x, y, vx, vy, rad } = this;
    const dx = x[j] - x[i], dy = y[j] - y[i], m = rad[i] + rad[j], d2 = dx * dx + dy * dy;
    if (d2 >= m * m || d2 === 0) return;
    if (this.first) { this.bump(i, j, Math.sqrt(d2), dx, dy, m); return; }
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = Math.min((m - d) * 0.42, this.r * 0.45);
    x[i] -= nx * push; y[i] -= ny * push; x[j] += nx * push; y[j] += ny * push;
    const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
    if (vn < 0) {
      if (vn < -70) this.clacks++;
      const k = -vn * (0.5 + 0.5 * this.spring);
      vx[i] -= nx * k; vy[i] -= ny * k; vx[j] += nx * k; vy[j] += ny * k;
      if (vn < -260) this.tick(-vn * 0.7, (x[i] - CX) / R);
      if (this.lucky) { this.luck(i); this.luck(j); }
    }
  }

  // Two balls of different sizes: the big one hardly notices the small one.
  bump(i, j, d, dx, dy, m) {
    const { x, y, vx, vy, rad } = this, nx = dx / d, ny = dy / d, a = rad[i] * rad[i], b = rad[j] * rad[j], q = b / (a + b), push = Math.min((m - d) * 0.84, Math.min(rad[i], rad[j]) * 0.9);
    x[i] -= nx * push * q; y[i] -= ny * push * q; x[j] += nx * push * (1 - q); y[j] += ny * push * (1 - q);
    const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny; if (vn >= 0) return; if (vn < -70) this.clacks++;
    const k = -vn * (1 + this.spring); vx[i] -= nx * k * q; vy[i] -= ny * k * q; vx[j] += nx * k * (1 - q); vy[j] += ny * k * (1 - q);
    if (vn < -260) this.tick(-vn * 0.7, (x[i] - CX) / R); if (this.lucky) { this.luck(i); this.luck(j); }
  }

  collide(c) {
    const { n, x, y, vx, vy, rad } = this;
    const ex = c.bx - c.ax, ey = c.by - c.ay, L2 = ex * ex + ey * ey;
    for (let i = 0; i < n; i++) {
      const X = x[i], Y = y[i];
      if (X < c.x0 || X > c.x1 || Y < c.y0 || Y > c.y1 || this.z[i] > 0 || this.dead[i]) continue;
      const px = X - c.ax, py = Y - c.ay, u = L2 > 0 ? clamp((px * ex + py * ey) / L2) : 0;
      const dx = px - ex * u, dy = py - ey * u, m = c.r + rad[i], d2 = dx * dx + dy * dy;
      if (d2 >= m * m || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = Math.min(m - d, 14); if (n === 1 && m - d > this.pinch) this.pinch = m - d;
      x[i] += nx * push; y[i] += ny * push;
      const vn = (vx[i] - lerp(c.vax, c.vbx, u)) * nx + (vy[i] - lerp(c.vay, c.vby, u)) * ny;
      if (vn < 0) { if (vn < -70) this.clacks++; vx[i] -= (1 + this.spring) * vn * nx; vy[i] -= (1 + this.spring) * vn * ny; if (vn < -240) this.tick(-vn, (x[i] - CX) / R); }
    }
  }

  // ---- the payoff ------------------------------------------------------------------------------

  boom() {
    // Whatever is still inside the machine comes out as well, doubled like all the others.
    for (const b of this.batches) for (const it of b.items) for (const s of [-1, 1]) this.add(it.x + s * this.r * 0.5, it.y, 0, 0, it.c);
    if (this.recipe.ending === 'redhot' && this.phase === 'play') { this.batches = []; this.leakStart(); return; }
    this.holes = null; this.closing = false;
    this.batches = []; this.cols = []; this.speed = 1; this.tau = 0; this.marks.clear();
    this.events = this.events.filter((e) => e.name !== 'pop' && e.name !== 'knock'); // room for the big one
    if (this.guest) {
      this.phase = 'burst'; this.shatter(); this.sound('boom', 1.15); this.sound('firework', 0.8, 0.7); this.flash = 0.42; this.shake = 60; const [bx, by] = this.boost;
      this.shock(bx, by, { size: 900, life: 0.6, width: 44, color: -1 }); this.shock(bx, by, { size: 620, life: 0.8, width: 26, color: this.tint }); this.burst(bx, by, 120, 1700, { size: 11, life: 0.8, color: -1, drag: 1.8 });
      for (let i = 0; i < this.n; i++) { const dx = this.x[i] - bx, dy = this.y[i] - by, d = Math.hypot(dx, dy) || 1, v = this.rng.range(500, 1500) * (1 - 0.5 * clamp(d / 700)); this.vx[i] = (dx / d) * v; this.vy[i] = (dy / d) * v; }
      return;
    }
    this.phase = 'after'; this.tEnd = ENDING_TIME[this.recipe.ending]; this.tension = 0;
    if (this.works) { this.last = null; this.brim = 0; this.fuse = false; this.machine.carryOn(); }
    if (this.recipe.ending !== 'chain') this.breakRing(1);
    this[this.recipe.ending + 'Start'](this.rng);
  }

  once(name, at, fn) { if ((this.tau || 0) >= at && !this.marks.has(name)) { this.marks.add(name); fn(); } }

  breakRing(power) {
    const { rng } = this, [bx, by] = this.recipe.ending === 'chain' ? [CX, CY] : this.boost;
    if (this.show > 0 && !this.works) this.shatter();
    this.ring = 0; this.flash = 0.5 * power; this.shake = 70 * power; this.sound('boom', 1); const thin = this.recipe.ending === 'smash' ? 0.3 : 1, hot = this.recipe.ending === 'redhot';
    if (!hot) {
      this.shock(bx, by, { size: 1500, life: 0.9, width: 60 * thin, color: -1 });
      this.shock(bx, by, { size: 1000, life: 1.1, width: 34 * thin, color: this.tint });
    }
    const smash = this.recipe.ending === 'smash'; if (this.recipe.rim === 'steel') this.breakSteel(null, 8); else if (this.recipe.rim === 'gear' || (smash && this.machine.teeth)) this.breakSteel(null, 13);
    else for (let k = 0; k < 34; k++) {
      const a = (k / 34) * TAU, v = rng.range(500, 1700), half = (TAU / 34) * rng.range(0.3, 0.47), at = (q) => [Math.cos(q) * this.shape.rim(q), Math.sin(q) * this.shape.rim(q)], [mx, my] = at(a);
      this.shards.push({ x: CX + mx, y: CY + my, pts: [at(a - half), [mx, my], at(a + half)].map(([px, py]) => [px - mx, py - my]), vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: 0, vr: rng.range(-9, 9), age: 0, g: 700 });
    }
    if (!hot) this.burst(bx, by, 170, 2100, { size: 12, life: 1.0, color: -1, drag: 1.6 });
  }
  // Solid steel breaks into pieces with ragged edges. what: a gear, or nothing for the ring.
  breakSteel(what, count) {
    const { rng } = this, cuts = Array.from({ length: count }, (_, i) => ({ a: ((i + rng.range(-0.28, 0.28)) / count) * TAU, bend: rng.range(-0.09, 0.09) })), [ox, oy] = what ? [what.x, what.y] : [CX, CY], mid = what ? what.size * 0.55 : R + 28;
    cuts.forEach((p, i) => {
      const q = cuts[(i + 1) % count], a1 = q.a + (i === count - 1 ? TAU : 0), a = (p.a + a1) / 2, mx = Math.cos(a) * mid, my = Math.sin(a) * mid, v = rng.range(480, 1150), away = what ? a + rng.range(-0.4, 0.4) : a;
      this.chunks.push({ what, from: p.a, to: a1, bends: [p.bend, q.bend], mx, my, x: ox + mx, y: oy + my, vx: Math.cos(away) * v, vy: Math.sin(away) * v - 180, rot: 0, vr: rng.range(-5, 5), age: 0, g: 900 });
    });
  }
  // The machine itself comes apart.
  shatter() {
    const { rng } = this; this.show = 0; this.sound('broke'); const { cog } = this.machine;
    if (cog) this.breakSteel({ cog, x: cog.x, y: cog.y, size: cog.B }, 6);
    else if (this.recipe.ending === 'smash') for (const g of this.machine.gears || []) this.breakSteel({ gear: g.slice(), x: g[0], y: g[1], size: g[2] }, g[2] > 80 ? 5 : 3);
    for (const p of this.machine.parts()) {
      const m = p.pts[Math.floor(p.pts.length / 2)], a = Math.atan2(m[1] - CY, m[0] - CX) + rng.range(-0.6, 0.6), v = rng.range(500, 1300);
      this.debris.push({ part: { ...p, pts: p.pts.map(([x, y]) => [x - m[0], y - m[1]]) }, x: m[0], y: m[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, rot: 0, vr: rng.range(-7, 7) * (p.kind === 'press' ? 0.16 : 1), age: 0, g: 900 });
    }
  }

  afterFrame() {
    if (this.creature) { if (this.creature.update()) this.done = true; return this.creature.dt; }
    // Slow motion right after the bang lets you see every ball fly.
    const slowEnd = { blast: 0.62, redhot: 0, smash: 0.5, flood: 0.25, blackhole: 0.45, chain: this.tEnd - 1.15 }[this.recipe.ending];
    const from = this.recipe.ending === 'chain' ? this.tEnd - 1.57 : 0.05, slow = this.tau < from || this.tau > slowEnd ? 1 : 0.24;
    this.speed = lerp(this.speed ?? 1, slow, 0.16);
    const dt = DT * this.speed;
    this.tau += dt;
    if (this.works && this.tau < this.tEnd) this.workOn(dt);
    if (this.tau < this.tEnd) this[this.recipe.ending](dt, this.tau);
    else this.rebuild(this.tau - this.tEnd);
    return dt;
  }

  // The arena is gone and the balls fly, but nobody stopped the machine. It
  // catches what is still around and doubles it, until just before the end.
  get wholeEnd() { return this.tEnd + REBUILD - DT; }
  workOn(dt) {
    const { ending } = this.recipe;
    this.closing = this.tau > this.tEnd - 0.62; this.hungry = this.tau < (ending === 'flood' || ending === 'blackhole' ? 1.05 : this.tEnd - 1.1);
    this.machine.update(this, dt * 1.25 * Math.max(0.5, this.slow)); this.moveColliders();
  }
  // Balls bump into the machine while they fly past.
  dodge() { if (!this.works) return; for (let i = 0; i < this.n; i++) this.rad[i] = this.r * this.size[i]; for (const c of this.cols) this.collide(c); }

  rebuild(e) {
    if (!this.marks.has('reset')) {
      const stays = this.works && this.machine;
      this.marks.add('reset'); this.reset(); this.sound('draw', 0.5); this.hole = 0; this.swell = 1; this.ballShow = 0; this.show = 0; this.closing = false; this.late = 0; this.dead.fill(0);
      if (stays) { this.home = this.machine.joints.map(([o, k]) => o[k]); this.machine = stays; }
      this.debris = []; this.shards = []; this.chunks = [];
    }
    this.ring = smooth(ramp(e, 0, 0.6));
    if (this.works) { this.show = 1; this.machine.roll?.(this); this.machine.goHome(this.home, e / 0.95); }
    else { this.show = clamp(backOut(ramp(e, 0.2, 0.7)), 0, 1.2); if (e > 0.2 && !this.marks.has('back')) { this.marks.add('back'); this.sound('back'); } }
    this.ballShow = clamp(backOut(ramp(e, 0.6, 0.95)), 0, 1.3);
    if (e > 0.6 && !this.marks.has('drop')) { this.marks.add('drop'); this.sound('drop', 0.6, 1.2); }
    if (e >= REBUILD - DT) { this.ring = this.show = this.ballShow = 1; this.done = true; }
  }

  // 1. Everything blasts out, a third of it straight at the viewer.
  blastStart(rng) { for (let i = 0; i < this.n; i++) this.launch(i, rng, this.works ? 0.24 : 0.36); }
  launch(i, rng, near) {
    // The balls that just doubled are the ones that blow it up: they shoot out of the machine.
    const fresh = this.age[i] === 0, [ox, oy] = fresh ? this.boost : [CX, CY], dx = this.x[i] - ox, dy = this.y[i] - oy, a = Math.atan2(dy, dx) + rng.range(-0.18, 0.18);
    const v = fresh ? rng.range(900, 2600) : 500 + 5.2 * Math.hypot(dx, dy) * rng.range(0.6, 1.2);
    // Some stay behind when the machine is still there: it is not done with them.
    const lazy = this.works && rng.f() < 0.3 ? 0.16 : 1;
    this.vx[i] = Math.cos(a) * v * lazy; this.vy[i] = Math.sin(a) * v * lazy - (lazy < 1 ? 120 : 0);
    this.vz[i] = lazy === 1 && rng.f() < near ? rng.range(0.5, 1.9) : 0;
  }
  blast(dt) {
    // What the machine did not send away pops in one last wave.
    const e = this.tau - (this.tEnd - 0.42); let popped = 0;
    if (this.works && e > 0) {
      for (let i = 0; i < this.n; i++) if (!this.dead[i] && Math.hypot(this.x[i] - CX, this.y[i] - CY) < e * 3400) { this.dead[i] = 1; popped++; if (this.z[i] <= 0) this.pop(this.x[i], this.y[i], this.r, this.color[i]); }
      for (let k = 0; k < Math.min(3, popped); k++) this.sound('pop', 0.55, 0.8 + e * 1.2 + this.rng.f() * 0.3, this.rng.range(-0.6, 0.6));
    }
    const d = Math.exp(-0.35 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.dead[i]) continue;
      if (this.vz[i]) { this.z[i] += this.vz[i] * dt; if (this.z[i] > 0.93) { this.dead[i] = 1; continue; } }
      this.vx[i] *= d; this.vy[i] = this.vy[i] * d + 750 * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
      if (this.y[i] > H + 80 || this.x[i] < -200 || this.x[i] > W + 200) this.dead[i] = 1;
    }
    this.dodge();
  }

  // 5. Everything is steel, and all of it breaks: a white flash, then ring and
  //    machine fly apart in pieces. Red splinters of the cracks are the last to fade.
  smashStart(rng) {
    this.flash = 0.86; this.sound('clank', 0.8, 0.7); this.sound('crack', 0.9, 0.8);
    for (let i = 0; i < this.n; i++) this.launch(i, rng, 0.2);
    for (let k = 0; k < 40; k++) {
      const a = rng.range(0, TAU), q = this.shape.rim(a), v = rng.range(120, 900), l = rng.range(10, 24), b = rng.range(0, TAU), at = (d) => [Math.cos(d) * l, Math.sin(d) * l];
      this.shards.push({ red: true, x: CX + Math.cos(a) * q, y: CY + Math.sin(a) * q, pts: [at(b), [0, 0], at(b + rng.range(1.6, 2.6))], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 150, rot: 0, vr: rng.range(-4, 4), age: 0, g: 260, drag: 1.1 });
    }
  }
  smash(dt) { this.blast(dt); }

  // 6. The ring was red hot and leaking. Now it gives way all at once.
  redhotStart(rng) { for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - CX, dy = this.y[i] - CY, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx) + rng.range(-0.3, 0.3), v = (170 + 2.5 * d) * rng.range(0.65, 1.3); if (this.group[i] === OUT) continue;
      this.vx[i] = Math.cos(a) * v; this.vy[i] = Math.sin(a) * v - 120; this.vz[i] = rng.f() < 0.05 ? rng.range(0.5, 1.3) : 0;
    }
  }
  redhot(dt, tau) { this.blast(dt); if (this.rng.f() < 1 - tau / 1.5) this.clacks = 3; }

  // 2. The ring snaps, the balls swell until they cover the whole screen,
  //    then they pop in a wave from the middle, like bubble wrap.
  floodStart(rng) {
    for (let i = 0; i < this.n; i++) {
      const a = Math.atan2(this.y[i] - CY, this.x[i] - CX), v = 3.1 * Math.hypot(this.x[i] - CX, this.y[i] - CY) * rng.range(0.8, 1.2);
      this.vx[i] = Math.cos(a) * v; this.vy[i] = Math.sin(a) * v * 1.5;
    }
    this.rFlood = Math.sqrt((W * H * 1.24) / (this.n * Math.PI * 0.97));
  }
  flood(dt, tau) {
    if (tau < 1.5) this.r = lerp(this.r, this.rFlood, 1 - Math.exp(-3.6 * dt));
    if (tau < 1.35) {
      const pull = 700 * (1 - tau / 1.35);
      for (let i = 0; i < this.n; i++) { this.vx[i] += Math.sign(this.x[i] - CX) * pull * 0.4 * dt; this.vy[i] += Math.sign(this.y[i] - CY) * pull * dt; }
    }
    if (tau < 1.55) for (let s = 0; s < 3; s++) this.physics(dt / 3, 'screen');
    this.once('grow', 0.3, () => this.sound('stretch', 0.7, 0.8));
    if (tau > 1.6) {
      const reach = (tau - 1.6) * 1250; let popped = 0;
      for (let i = 0; i < this.n; i++) {
        if (this.dead[i] || Math.hypot(this.x[i] - CX, this.y[i] - CY) > reach) continue;
        this.dead[i] = 1; popped++; this.pop(this.x[i], this.y[i], this.r, this.color[i]);
        if (this.rng.f() < 0.35) this.burst(this.x[i], this.y[i], 2, 420, { color: this.color[i], size: 6 });
      }
      for (let k = 0; k < Math.min(3, popped); k++) this.sound('pop', 0.6, 0.7 + (tau - 1.6) * 0.8 + this.rng.f() * 0.3, this.rng.range(-0.6, 0.6));
      if (popped) this.shake = Math.max(this.shake, 7);
    }
  }

  // 3. It bursts, freezes, and is dragged back into a black hole.
  blackholeStart(rng) {
    for (let i = 0; i < this.n; i++) {
      const a = Math.atan2(this.y[i] - CY, this.x[i] - CX) + rng.range(-0.25, 0.25), v = rng.range(500, 2300);
      this.vx[i] = Math.cos(a) * v; this.vy[i] = Math.sin(a) * v;
    }
  }
  blackhole(dt, tau) {
    this.once('suck', 0.45, () => this.sound('suck', 0.95));
    this.hole = smooth(ramp(tau, 0.35, 0.9)) * (1 - smooth(ramp(tau, 1.98, 2.15)));
    const drag = Math.exp(-2.6 * dt), u = clamp((tau - 0.5) / 1.4), k = 1 - Math.exp(-6.5 * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.dead[i]) continue;
      if (tau > 0.5) {
        const dx = CX - this.x[i], dy = CY - this.y[i], d = Math.hypot(dx, dy) || 1, pull = 250 + 3400 * u * u, turn = 1000 * (1 - u * 0.5);
        this.vx[i] += ((dx / d) * pull - (dy / d) * turn - this.vx[i]) * k;
        this.vy[i] += ((dy / d) * pull + (dx / d) * turn - this.vy[i]) * k;
        if (d < 30 + pull * dt) { this.dead[i] = 1; continue; }
      } else { this.vx[i] *= drag; this.vy[i] *= drag; }
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
    }
    this.once('nova', 1.98, () => {
      this.dead.fill(1); this.flash = 0.75; this.shake = 40; this.sound('boom', 0.75, 1.25); this.sound('sparkle', 0.7);
      this.shock(CX, CY, { size: 1300, life: 0.7, width: 34, color: -1 });
      for (let i = 0; i < 200; i++) { const a = this.rng.range(0, TAU), v = this.rng.range(300, 2300); this.spark(CX, CY, Math.cos(a) * v, Math.sin(a) * v, { color: i % this.recipe.colors.length, life: this.rng.range(0.3, 0.8), size: 11, drag: 2 }); }
    });
  }

  // 4. Colour by colour, each group detonates, faster and faster, then the ring goes.
  chainStart() {
    // It starts with the machine, and with the balls that just came out of it.
    const groups = new Map(), fresh = []; if (!this.works) this.shatter(); this.sound('boom', 0.85, 1.2); this.flash = 0.45; this.shake = 34; this.shock(...this.boost, { size: 620, life: 0.5, width: 30, color: -1 });
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] === 0 && fresh.length < this.n * 0.3) { fresh.push(i); continue; }
      const wedge = Math.floor((Math.atan2(this.y[i] - CY, this.x[i] - CX) / TAU + 0.5) * 3) % 3;
      const key = this.color[i] * 4 + wedge;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    }
    let list = [...groups.values()].sort((a, b) => a.length - b.length);
    // The biggest groups wait: together they are the final explosion.
    let final = []; while (final.length < this.n * 0.5 && list.length) final = final.concat(list.pop());
    while (list.length > 10) { const a = list.shift(); list[0] = a.concat(list[0]); list.sort((p, q) => p.length - q.length); }
    list.push(final); if (fresh.length) list.unshift(fresh);
    let t = 0;
    // The numbers of the balls change when the machine catches some, so each one remembers its group.
    this.chainList = list.map((ids, k) => { const at = t; t += lerp(0.21, 0.075, k / list.length); for (const i of ids) this.group[i] = k; return { at }; }); this.late = list.length - 1;
    this.tEnd = t + 1.55;
  }
  chain(dt, tau) {
    this.chainList.forEach((g, k) => this.once('g' + k, g.at, () => {
      const ids = []; for (let i = 0; i < this.n; i++) if (this.group[i] === k && !this.dead[i]) ids.push(i); if (!ids.length) ids.push(0);
      let mx = 0, my = 0; for (const i of ids) { mx += this.x[i]; my += this.y[i]; }
      mx /= ids.length; my /= ids.length;
      const c = this.color[ids[0]], last = k === this.chainList.length - 1;
      if (last) { for (const i of ids) this.launch(i, this.rng, 0.4); this.breakRing(1); return; }
      for (const i of ids) { this.dead[i] = 1; this.pop(this.x[i], this.y[i], this.r, this.color[i]); if (this.rng.f() < 0.5) { const a = this.rng.range(0, TAU), v = this.rng.range(200, 1100); this.spark(this.x[i], this.y[i], Math.cos(a) * v, Math.sin(a) * v, { color: this.color[i], size: 9, life: this.rng.range(0.3, 0.8) }); } }
      this.tint = c; this.pulse = 1; this.shake = 22 + 3 * k; this.flash = Math.max(this.flash, 0.12);
      this.shock(mx, my, { size: 420, width: 20, color: c });
      this.sound('firework', 0.75, 0.75 + 0.075 * k, (mx - CX) / 600);
    }));
    if (this.marks.has('g' + (this.chainList.length - 1))) this.blast(dt);
    else if (this.works) for (let s = 0; s < SUBSTEPS; s++) this.physics(dt / SUBSTEPS, 'ring');
  }

  // ---- particles -----------------------------------------------------------------------------------

  updateEffects(dt) {
    const step = (p) => {
      p.age += dt; p.vy += (p.g || 0) * dt;
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; }
      p.x += p.vx * dt; p.y += p.vy * dt; if (p.vr) p.rot += p.vr * dt;
    };
    this.parts.forEach(step); this.shards.forEach(step); this.debris.forEach(step); this.chunks.forEach(step);
    for (const s of this.shocks) s.age += dt;
    for (const p of this.pops) p.age += dt;
    this.parts = this.parts.filter((p) => p.age < p.life);
    this.shocks = this.shocks.filter((s) => s.age < s.life);
    this.pops = this.pops.filter((p) => p.age < 0.26);
    this.shards = this.shards.filter((s) => s.age < 2);
    this.chunks = this.chunks.filter((s) => s.age < 2 && s.y < H + 400);
    this.debris = this.debris.filter((s) => s.y < H + 500 && s.age < 3);
  }
}

export function segDist(c, px, py) {
  const ex = c.bx - c.ax, ey = c.by - c.ay, L2 = ex * ex + ey * ey;
  const u = L2 > 0 ? clamp(((px - c.ax) * ex + (py - c.ay) * ey) / L2) : 0;
  return Math.hypot(px - c.ax - ex * u, py - c.ay - ey * u);
}
