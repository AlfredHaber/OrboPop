import { TAU, clamp, lerp, smooth, ramp, easeIn, easeOut, backOut, light, dark, fade, mix, makeRng } from './util.js';
import { Sim, segDist, W, H, CX, CY, R } from './sim.js';

// Endings with a creature. It takes every ball except one, fails to get the
// last one, and that ball lands exactly where the video starts: the loop.

const lin = (u) => u, quick = (u) => 1 - (1 - u) ** 2, fall = (u) => u * u;
// A value that moves through [time, value, ease] points.
const key = (t, ks) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], (ks[i][2] || smooth)((t - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0])));
  return ks[ks.length - 1][1];
};
const hexMix = (a, b, t) => { const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); };
const disc = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fillStyle = fill; c.fill(); };
const oval = (c, x, y, a, b, rot, fill) => { c.beginPath(); c.ellipse(x, y, Math.max(0, a), Math.max(0, b), rot, 0, TAU); c.fillStyle = fill; c.fill(); };

function eye(c, x, y, r, { lx = 0, ly = 0, lid = 0, low = 0, skin = '#333333', iris = '#ffc21a', dizzy = 0, t = 0, pupil = 1, slit = false }) {
  c.save(); c.translate(x, y);
  disc(c, 0, 0, r * 1.13, dark(skin, 0.6));
  const g = c.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#e9ecf7'); g.addColorStop(1, '#aab0cc');
  disc(c, 0, 0, r, g);
  c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
  if (dizzy) {
    c.rotate(t * 10 * dizzy); c.beginPath(); for (let a = 0; a < TAU * 2.6; a += 0.2) c.lineTo(Math.cos(a) * r * 0.86 * (a / (TAU * 2.6)), Math.sin(a) * r * 0.86 * (a / (TAU * 2.6)));
    c.lineWidth = r * 0.13; c.lineCap = 'round'; c.strokeStyle = '#15101f'; c.stroke(); c.rotate(-t * 10 * dizzy);
  } else {
    const m = Math.min(1, Math.hypot(lx, ly)) || 0, a = Math.atan2(ly, lx), px = Math.cos(a) * m * r * 0.42, py = Math.sin(a) * m * r * 0.42;
    const q = c.createRadialGradient(px, py, r * 0.1, px, py, r * 0.56); q.addColorStop(0, light(iris, 0.45)); q.addColorStop(0.7, iris); q.addColorStop(1, dark(iris, 0.55));
    disc(c, px, py, r * 0.56, q); oval(c, px, py, r * (slit ? 0.13 : 0.34) * pupil, r * (slit ? 0.44 : 0.34) * pupil, 0, '#08060d');
    disc(c, px - r * 0.17, py - r * 0.2, r * 0.13, '#fff'); disc(c, px + r * 0.16, py + r * 0.16, r * 0.06, 'rgba(255,255,255,.8)');
  }
  c.fillStyle = skin;
  if (lid > 0) { c.beginPath(); c.ellipse(0, -r * 1.55 + r * 1.75 * lid, r * 1.5, r * 0.75, 0, 0, TAU); c.fill(); c.fillRect(-r * 1.2, -r * 2.4, r * 2.4, r * 0.9 + r * 1.75 * lid); }
  if (low > 0) { c.beginPath(); c.ellipse(0, r * 1.75 - r * 0.75 * low, r * 1.5, r * 0.8, 0, 0, TAU); c.fill(); }
  c.restore(); c.restore();
}

const BALL = 24, NEAR = 26, DT = 1 / 60; // NEAR: how far the ball escapes, about 1 cm on a phone with the glow around it

class Creature {
  constructor(S) {
    this.S = S; this.rng = makeRng(S.recipe.seed ^ 4242); this.done = new Set(); this.t = 0; this.slows = []; this.grow = 1;
    // The next round, already moving: the last ball must arrive there with exactly this position and direction.
    this.next = new Sim(S.recipe, true); this.trace(); this.planner = this.plan();
  }
  // Works out the whole show. Made in small pieces while the arena shakes, so a phone never has to stop and think.
  think(ms) {
    const until = performance.now() + ms;
    while (this.planner) { const r = this.planner.next(); if (r.done) { Object.assign(this, r.value); this.planner = null; } else if (performance.now() > until) return; }
  }
  // The arena is full: here he comes.
  begin() {
    this.think(1e9); const S = this.S; this.alive = this.count = S.n - 1; S.batches = [];
    for (let i = 0; i < S.n; i++) { S.vx[i] = S.vy[i] = S.z[i] = 0; S.age[i] = 9; }
    this.pick(); this.ready();
    // The last ball does not start by itself: another ball knocks it away.
    const p = this.ball(0), bx = p.x - p.dx * 130, by = p.y - p.dy * 130; let m = 1e9; this.cue = -1;
    for (let i = 0; i < S.n; i++) { if (i === this.hero || !this.mayKnock(i)) continue; const d = Math.hypot(S.x[i] - bx, S.y[i] - by); if (d < m) { m = d; this.cue = i; } }
    const r = BALL + S.r * S.size[this.cue]; this.touch = [p.x - p.dx * r, p.y - p.dy * r];
  }
  mayKnock() { return true; }
  // The knock. Until then the creature leaves that ball alone.
  knock() {
    const S = this.S, i = this.cue, t = this.t; if (i < 0 || t < this.free - 0.24 || this.knocked) return;
    this.cueFrom ||= [S.x[i], S.y[i]]; const u = ramp(t, this.free - 0.24, this.free) ** 1.4; S.x[i] = lerp(this.cueFrom[0], this.touch[0], u); S.y[i] = lerp(this.cueFrom[1], this.touch[1], u);
    if (t >= this.free) { this.knocked = true; const x = (S.x[i] + this.hx) / 2, y = (S.y[i] + this.hy) / 2; S.sound('bounce', 0.6, 1.35, (x - CX) / 600); S.shock(x, y, { size: 90, width: 9, life: 0.26, color: -1 }); S.burst(x, y, 9, 420, { color: S.color[i], size: 5 }); }
  }
  waits(i) { return i === this.cue && !this.knocked; }
  // The last ball must not lie where a part of the machine is.
  blocked(p) { let m = 0; for (const c of this.poses ||= this.S.machine.colliders()) m = Math.max(m, c.r + this.S.recipe.ballSize + 5 - segDist(c, p.x, p.y)); return m / 12; }

  // The real path of the last ball, worked out backwards from the start of the
  // next round: straight lines, one speed, and it only ever turns on a wall.
  trace() {
    const N = this.next, sh = this.S.shape; let x = N.x[0] - CX, y = N.y[0] - CY, V = Math.hypot(N.vx[0], N.vy[0]), ux = -N.vx[0] / V, uy = -N.vy[0] / V, s = 0;
    this.V = V; this.legs = []; this.hits = [];
    while (s < 4600) {
      let L = 1e9, nx = 0, ny = 0;
      if (sh.walls) { for (const w of sh.walls) { const k = ux * w.nx + uy * w.ny; if (k < 1e-9) continue; const q = (w.d - BALL - x * w.nx - y * w.ny) / k; if (q < L) { L = q; nx = w.nx; ny = w.ny; } } }
      else { const q = R - BALL, b = x * ux + y * uy; L = -b + Math.sqrt(Math.max(0, b * b - x * x - y * y + q * q)); nx = (x + ux * L) / q; ny = (y + uy * L) / q; }
      L = Math.max(0, L); this.legs.push({ s, L, x, y, ux, uy }); s += L; x += ux * L; y += uy * L;
      this.hits.push({ s, x: CX + x + nx * BALL, y: CY + y + ny * BALL, nx }); const k = 2 * (ux * nx + uy * ny); ux -= k * nx; uy -= k * ny;
    }
  }
  // Distance still to fly at time t. It rests at first, then is off within a moment.
  left(t) { const { V, len, free } = this, q = 0.22; if (t >= free + q) return Math.max(0, V * (len - t)); const u = clamp((t - free) / q); return V * (len - free - q) + (V * q * (1 - u * u)) / 2; }
  // Position and direction of flight at time t.
  ball(t) { const d = this.left(t); let k = 0; while (k < this.legs.length - 1 && d > this.legs[k].s + this.legs[k].L) k++; const g = this.legs[k], e = d - g.s; return { x: CX + g.x + g.ux * e, y: CY + g.y + g.uy * e, dx: -g.ux, dy: -g.uy }; }
  hitNear(t, w) { const a = this.left(t + w), b = this.left(t - w); return this.hits.some((h) => h.s > a && h.s < b); }
  // The ball closest to a point, and how far it is.
  nearest(x, y) { const S = this.S; let best = 0, m = 1e9; for (let i = 0; i < S.n; i++) { const d = Math.hypot(S.x[i] - x, S.y[i] - y); if (d < m) { m = d; best = i; } } return [best, m]; }
  // The ball that is left over is the one lying where that path begins.
  pick() {
    const S = this.S, p = this.ball(0), [i] = this.nearest(p.x, p.y); this.hero = i; S.color[i] = S.recipe.firstColor; this.hx = this.ox = S.x[i]; this.hy = this.oy = S.y[i]; this.r0 = S.r * S.size[i];
    this.clearFor = this.clearance(); this.tIn = clamp(this.clearFor - 0.02, 0.12, 0.5);
  }
  // The machine may only come back when the ball is out of its way: how long before the end that is.
  clearance() { const cols = this.next.machine.colliders(); let d = 0; while (d < 380 && !cols.some((c) => { const g = this.spot(d); return segDist(c, g[0], g[1]) < c.r + BALL - 2; })) d += 4; return d / this.V; }
  spot(d) { let k = 0; while (k < this.legs.length - 1 && d > this.legs[k].s + this.legs[k].L) k++; const g = this.legs[k]; return [CX + g.x + g.ux * (d - g.s), CY + g.y + g.uy * (d - g.s)]; }

  once(name, at, fn) { if (this.t >= at && !this.done.has(name)) { this.done.add(name); fn(); } }
  heroMove(before) {
    const S = this.S, i = this.hero, p = this.ball(this.t), k = smooth(ramp(this.t, 0.1, this.free)); let x = lerp(this.ox, p.x, k), y = lerp(this.oy, p.y, k); const a = this.left(this.t), b = this.left(before);
    for (const h of this.hits) if (h.s >= a && h.s < b) { [x, y] = this.spot(h.s); S.shock(h.x, h.y, { size: 46, width: 8, life: clamp(this.len - this.t - DT, 0.02, 0.26), color: S.recipe.firstColor }); S.sound('bounce', 0.42, 0.9 + this.rng.f() * 0.3, h.nx * 0.7); }
    const v = this.t > this.free ? this.V * clamp((this.t - this.free) / 0.22) : 0; S.vx[i] = S.vy[i] = 0; this.tail = [p.dx * v * 0.045, p.dy * v * 0.045]; this.hx = x; this.hy = y; S.x[i] = x; S.y[i] = y;
    S.size[i] = lerp(this.r0, BALL, smooth(ramp(this.t, this.free - 0.4, this.free + 0.05))) / S.r;
  }
  eat(i, quiet) {
    const S = this.S; if (S.dead[i]) return; S.dead[i] = 1; this.alive--; if (quiet) return;
    if (this.rng.f() < 0.16) S.sound('pop', 0.42, 0.7 + this.rng.f() * 0.5 + 0.5 * (1 - this.alive / this.count), (S.x[i] - CX) / 700);
  }
  look(x, y) { const dx = this.hx - x, dy = this.hy - y, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 260); return { lx: (dx / d) * m, ly: (dy / d) * m }; }
  update() {
    // Time slows down for a blink at every near miss, for everybody.
    let f = 1; for (const [T, w, low] of this.slows) f = Math.min(f, lerp(1, low, smooth(1 - Math.abs(this.t - T) / w)));
    let dt = DT * f; const rest = this.len - this.t; if (rest < 0.45) dt = rest / Math.max(1, Math.round(rest / DT)); // lands on the exact frame
    const S = this.S, before = this.t; this.t += dt; this.dt = dt; if (this.len - this.t < 1e-6) this.t = this.len; S.tau = this.t; S.cols = [];
    S.tension = Math.max(0, S.tension - dt * 4); S.fill = this.alive / this.count;
    if (!this.swapped) {
      this.hide = Math.max(this.hide || 0, smooth(ramp(1 - S.fill, ...(this.hideAt || [0.15, 0.36])))); S.show = this.grow = 1 - this.hide; for (const c of S.machine.chambers) c.heat *= 0.85;
      if (this.hide >= 1) { this.swapped = true; S.machine = this.next.machine; S.batches = []; S.show = 0; }
    } else { const u = ramp(this.t, this.len - this.tIn, this.len - this.tIn + Math.min(0.32, this.tIn - 0.01)); S.show = smooth(u); this.grow = lerp(1.14, 1, easeOut(u)); }
    if (this.t > this.len - 1) S.tint = S.recipe.firstColor;
    this.act(dt); this.heroMove(before); this.knock();
    if (this.t > this.len - 0.3) S.shake *= 0.75;
    return this.t >= this.len;
  }
  // Once the machine is back the ball flies under it, just like in the first frame.
  get under() { return this.t > this.len - this.tIn; }
  drawHero(sc, before = false) {
    if (before !== this.under) return;
    const S = this.S, { c } = sc, r = S.r * S.size[this.hero], k = S.recipe.firstColor, a = ramp(this.t, this.free - 0.5, this.free); if (a <= 0) return;
    // A soft shadow: it flies in front of the creature.
    c.globalAlpha = a; const [tx, ty] = this.tail; oval(c, this.hx + 7, this.hy + 12, r * 1.22, r * 1.18, 0, 'rgba(6,0,16,.6)'); disc(c, this.hx, this.hy, r * 1.16, 'rgba(6,0,16,.75)');
    c.beginPath(); c.moveTo(this.hx, this.hy); c.lineTo(this.hx - tx, this.hy - ty); c.lineCap = 'round'; c.lineWidth = r * 1.5; c.strokeStyle = fade(S.recipe.colors[k], 0.32); c.stroke(); sc.ballGlow(this.hx, this.hy, r, k); c.globalAlpha = 1; sc.stamp(this.hx, this.hy, r, k);
  }
}

// ---- 1. Gulp: a jelly monster that inhales everything. You see the balls inside him. --------------------

class Gulp extends Creature {
  *plan() {
    this.free = 2.3;
    // Two bites, each one timed so the ball leaves his mouth just before it shuts.
    let best = 1e9, plan;
    for (let L = 5.0; L < 6.2; L += DT) { yield; this.len = L; const rest = this.blocked(this.ball(0)) + (L - 5) * 0.6; if (rest > best) continue;
      for (let A = 3.0; A < 3.8; A += 0.03) { const a = this.aim(A); if (rest + a.cost < best) for (let B = A + 0.62; B < A + 1.25 && B < L - 1.32; B += 0.03) {
        const b = this.aim(B), c = rest + a.cost + b.cost + Math.max(0, 260 - Math.hypot(a.x - b.x, a.y - b.y)) / 120; if (c < best) { best = c; plan = { len: L, T1: A, T2: B, a, b }; }
      } } }
    return { ...plan, free: this.free, cost: best, slows: [[plan.T1, 0.13, 0.4], [plan.T2, 0.16, 0.26]] };
  }
  ready() {
    const S = this.S; this.col = '#7a3cff'; this.belly = []; this.floor = CY + S.shape.rim(Math.PI / 2); this.doorMax = S.shape.kind === 'square' ? 300 : 230;
    this.far = 0; this.wait = new Float32Array(S.n);
    for (let i = 0; i < S.n; i++) { const d = Math.hypot(S.x[i] - CX, S.y[i] - 1560); this.far = Math.max(this.far, d); this.wait[i] = d; }
    for (let i = 0; i < S.n; i++) this.wait[i] = 0.78 + 0.92 * (this.wait[i] / this.far) + this.rng.range(0, 0.1);
    this.pose();
    S.gate = { half: 0, y: this.floor };
  }
  // Where he must be, so that his mouth shuts right behind the ball.
  aim(T) {
    const p = this.ball(T), e = BALL + NEAR + Math.hypot(p.dx * 165, p.dy * 34), x = p.x - p.dx * e, y = p.y - p.dy * e - 40, out = (v, a, b) => Math.max(0, a - v, v - b);
    return { x, y, cost: out(x, 300, 780) / 60 + out(y, 700, 1230) / 60 + (this.hitNear(T, 0.16) ? 4 : 0) };
  }
  pose() {
    const t = this.t, { T1, T2, a, b } = this, full = 1 - this.alive / this.count; this.full = full;
    this.B = lerp(300, 385, smooth(full)) * (1 + 0.012 * Math.sin(t * 30) * (t > 0.8 && t < 2.5 ? 1 : 0));
    const side = b.x < CX ? -1 : 1;
    this.x = key(t, [[T1 - 0.34, CX], [T1 - 0.05, a.x], [T1 + 0.05, a.x], [T2 - 0.3, lerp(a.x, b.x, 0.45)], [T2 - 0.06, b.x], [T2 + 0.28, b.x], [T2 + 0.88, b.x + side * 80, lin]]);
    this.y = key(t, [[0.22, 2380], [0.72, 1690, backOut], [2.4, 1640], [T1 - 0.5, 1640], [T1 - 0.34, 1730], [T1 - 0.06, a.y, quick], [T1 + 0.05, a.y], [T1 + 0.26, 1690, fall], [T2 - 0.3, 1750], [T2 - 0.06, b.y, quick], [T2 + 0.27, b.y + 6], [T2 + 0.86, 2520, fall]]);
    this.rot = key(t, [[T2 + 0.1, 0], [T2 + 0.28, side * -0.06], [T2 + 0.86, side * -1.5, fall]]) + 0.02 * Math.sin(t * 5) * (t < T1 - 0.4 ? 1 : 0);
    const vy = (this.y - (this.py ?? this.y)) * 60; this.py = this.y; this.sq = lerp(this.sq ?? 1, clamp(1 + Math.abs(vy) / 9000, 0.8, 1.22) * key(t, [[T1 - 0.5, 1], [T1 - 0.34, 0.8], [T1 - 0.24, 1.1], [T1 - 0.05, 1], [T1 + 0.2, 1], [T2 - 0.3, 0.76], [T2 - 0.2, 1.12], [T2 - 0.05, 1]]), 0.35);
    this.mouth = key(t, [[0.5, 0.05], [0.75, 1, backOut], [2.44, 1], [2.56, 0, fall], [T1 - 0.34, 0], [T1 - 0.2, 1], [T1 - 0.1, 1], [T1, 0, fall], [T2 - 0.3, 0], [T2 - 0.2, 1], [T2 - 0.1, 1], [T2, 0, fall], [T2 + 0.1, 0], [T2 + 0.14, 0.12], [T2 + 0.3, 0.12], [T2 + 0.4, 0.55]]);
  }
  mouthAt() { return [this.x, this.y - this.B * 0.02]; }
  act(dt) {
    const S = this.S, t = this.t; this.pose();
    this.once('hush', 0.02, () => S.sound('thud', 0.9, 0.7)); this.once('growl', 0.25, () => { S.sound('growl', 0.65); S.shake = 26; }); this.once('suck', 0.7, () => S.sound('suck', 1, 0.95));
    const [mx, my] = this.mouthAt();
    for (let i = 0; i < S.n; i++) {
      if (S.dead[i] || i === this.hero || this.waits(i)) continue; if (i === this.cue && this.wait[i] < this.free) this.wait[i] = this.free - 0.4;
      const e = t - this.wait[i]; if (e < -0.25) continue;
      if (e < 0) { S.x[i] += this.rng.range(-2, 2); S.y[i] += this.rng.range(-2, 2); continue; } // trembling first
      // Out through the open door first, then into the mouth.
      const inside = S.y[i] < this.floor - 6, w = this.doorMax - 34, gx = inside ? CX + clamp((S.x[i] - CX) * 0.75, -w, w) : mx, gy = inside ? this.floor + 40 : my;
      const far = Math.hypot(mx - S.x[i], my - S.y[i]), dx = gx - S.x[i], dy = gy - S.y[i], d = Math.hypot(dx, dy) || 1, v = Math.min(2500, 160 + e * 4600), swirl = 0.35 * Math.sin(i * 1.7) * ramp(d, 120, 560);
      S.vx[i] = (dx / d - (dy / d) * swirl) * v; S.vy[i] = (dy / d + (dx / d) * swirl) * v; S.x[i] += S.vx[i] * dt; S.y[i] += S.vy[i] * dt;
      if (!inside && (far < 75 || far < v * dt * 1.2)) { if (this.belly.length < 230 && this.rng.f() < 0.35) this.belly.push(S.color[i]); this.eat(i); }
    }
    if (t > 0.75 && t < 2.42) { S.shake = Math.max(S.shake, 9); S.pulse = 0.3; for (let k = 0; k < 2; k++) { const a = this.rng.range(-2.7, -0.4), d = this.rng.range(300, 800); S.spark(mx + Math.cos(a) * d, my + Math.sin(a) * d, -Math.cos(a) * 1500, -Math.sin(a) * 1500, { color: -1, life: 0.35, size: 4, drag: 0 }); } }
    // The wall opens like a door for the balls, and shuts again after the last one.
    S.gate.half = this.doorMax * key(t, [[0.5, 0], [0.74, 1, backOut], [2.5, 1], [2.66, 0, fall]]); this.once('open', 0.52, () => S.sound('servo', 0.6)); this.once('shut', 2.66, () => { S.sound('clank', 0.55, 1.1); S.shake = Math.max(S.shake, 9); });
    const { T1, T2 } = this;
    this.once('gulp', 2.56, () => { S.sound('gulp', 0.8); S.shake = 14; });
    this.once('see', 2.72, () => S.sound('huh', 0.38));
    this.once('jump1', T1 - 0.32, () => S.sound('stretch', 0.6, 1.2)); this.once('bite1', T1, () => { S.sound('bite', 0.95); S.shake = 13; this.bite(); });
    this.once('land', T1 + 0.27, () => { S.sound('thud', 0.8, 0.9); S.shake = 20; });
    this.once('jump2', T2 - 0.29, () => S.sound('stretch', 0.7, 1.35)); this.once('bite2', T2, () => { S.sound('bite', 1, 0.9); S.shake = 15; this.bite(); });
    this.once('uhoh', T2 + 0.13, () => S.sound('huh', 0.38, 0.75)); this.once('whistle', T2 + 0.28, () => S.sound('whistle', 0.32)); this.once('crash', T2 + 0.86, () => { S.sound('boom', 0.5, 1.5); S.shake = 30; });
  }
  bite() { const [x, y] = this.mouthAt(); this.S.shock(x, y + 40, { size: 230, width: 10, life: 0.25, color: -1 }); }
  draw(sc) {
    const { c } = sc, t = this.t, B = this.B, col = this.col, { T1, T2 } = this, hang = ramp(t, T2 + 0.08, T2 + 0.15); if (t < 0.2 || this.y > H + B * 1.4) { this.drawHero(sc); return; }
    c.save(); c.translate(this.x, this.y); c.rotate(this.rot); c.scale((1 / this.sq) * 1.04, this.sq);
    const blob = (k = 1) => { c.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, w = B * k * (1 + 0.014 * Math.sin(a * 3 + t * 7) + 0.01 * Math.sin(a * 5 - t * 9)), y = Math.sin(a) * w; c.lineTo(Math.cos(a) * w * (1 + 0.1 * clamp(y / B, -0.4, 1)), y > 0 ? y * 0.92 : y); } c.closePath(); };
    // Horns, arms, then the see-through body with the balls inside.
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * B * 0.34, -B * 0.84); c.quadraticCurveTo(s * B * 0.42, -B * 1.25, s * B * 0.78, -B * 1.28); c.quadraticCurveTo(s * B * 0.62, -B * 1.08, s * B * 0.64, -B * 0.66); c.closePath();
      const g = c.createLinearGradient(0, -B * 1.28, 0, -B * 0.7); g.addColorStop(0, '#fff3cf'); g.addColorStop(0.6, '#ffb84a'); g.addColorStop(1, '#8a3d12'); c.fillStyle = g; c.fill(); c.lineWidth = 5; c.strokeStyle = '#1b0a33'; c.stroke();
      const up = key(t, [[T1 - 0.34, 0.2], [T1 - 0.15, 1], [T1 + 0.2, 0.2], [T2 - 0.25, 1], [T2 + 0.1, 1], [T2 + 0.3, 0.4]]), flap = hang * Math.sin(t * 60) * 0.35, a = lerp(0.5, -0.9, up) + flap;
      c.save(); c.translate(s * B * 0.93, B * 0.12); c.scale(s, 1); c.rotate(a); oval(c, B * 0.2, 0, B * 0.3, B * 0.13, 0, '#1b0a33'); oval(c, B * 0.2, 0, B * 0.28, B * 0.11, 0, mix(col, '#000000', 0.15)); for (const q of [-0.5, 0, 0.5]) disc(c, B * (0.46 - Math.abs(q) * 0.04), q * B * 0.15, B * 0.045, '#fff3cf'); c.restore();
    }
    blob(1.02); c.fillStyle = '#12061f'; c.fill();
    c.save(); blob(); c.clip();
    let g = c.createRadialGradient(0, -B * 0.1, B * 0.1, 0, 0, B * 1.05); g.addColorStop(0, dark(col, 0.45)); g.addColorStop(1, dark(col, 0.7)); c.fillStyle = g; c.fillRect(-B * 1.2, -B * 1.2, B * 2.4, B * 2.4);
    // The pile grows from the bottom and sloshes when he moves.
    const N = this.belly.length, rb = B * 0.078, slosh = Math.sin(t * 9) * 0.05 + this.rot * 0.4;
    for (let i = 0; i < N; i++) { const row = Math.floor(i / 11), k = i % 11, x = (k - 5 + (row % 2) * 0.5) * rb * 1.86, y = B * 0.86 - row * rb * 1.62 - Math.abs(x) ** 2 / (B * 2.6); sc.stamp(x + y * slosh * 0.4 + Math.sin(t * 13 + i) * 1.5, y + Math.sin(t * 11 + i * 2) * 2, rb, this.belly[i]); }
    g = c.createRadialGradient(-B * 0.25, -B * 0.35, B * 0.2, 0, 0, B * 1.08); g.addColorStop(0, fade(col, 0.42)); g.addColorStop(0.72, fade(col, 0.5)); g.addColorStop(1, dark(col, 0.35, 0.95)); c.fillStyle = g; c.fillRect(-B * 1.2, -B * 1.2, B * 2.4, B * 2.4);
    c.beginPath(); c.arc(0, 0, B * 0.93, 0.5, 2.5); c.lineWidth = B * 0.05; c.lineCap = 'round'; c.strokeStyle = light(col, 0.55, 0.4); c.stroke();
    oval(c, -B * 0.52, -B * 0.62, B * 0.2, B * 0.09, -0.75, 'rgba(255,255,255,.55)');
    for (const [x, y, r] of [[0.55, 0.1, 0.05], [0.68, -0.12, 0.035], [-0.7, 0.15, 0.045], [-0.6, 0.32, 0.03]]) oval(c, x * B, y * B, r * B, r * B * 0.8, 0, light(col, 0.5, 0.35));
    c.restore(); blob(); c.lineWidth = 6; c.strokeStyle = light(col, 0.4, 0.9); c.stroke();
    // Mouth.
    const m = this.mouth, mw = B * lerp(0.4, 0.62, m), mh = B * 0.52 * m, my = B * 0.1;
    if (m > 0.08) {
      c.beginPath(); c.ellipse(0, my, mw, mh, 0, 0, TAU); c.fillStyle = '#1a0420'; c.fill(); c.lineWidth = 9; c.strokeStyle = dark(col, 0.45); c.stroke(); c.save(); c.clip();
      const q = c.createRadialGradient(0, my, 0, 0, my, mw); q.addColorStop(0, '#000000'); q.addColorStop(1, '#4d0d3f'); c.fillStyle = q; c.fillRect(-mw, my - mh, mw * 2, mh * 2);
      oval(c, 0, my + mh * 0.95, mw * 0.66, mh * 0.5, 0, '#ff4f86'); oval(c, 0, my + mh * 0.86, mw * 0.5, mh * 0.28, 0, '#ff85ab');
      c.fillStyle = '#fffdf2'; for (let k = -3; k <= 3; k++) { const x = (k / 3.4) * mw, h = mh * (Math.abs(k) === 2 ? 0.52 : 0.3), top = my - mh * Math.sqrt(1 - (x / mw) ** 2); c.beginPath(); c.moveTo(x - mw * 0.14, top - 8); c.lineTo(x + mw * 0.14, top - 8); c.quadraticCurveTo(x + mw * 0.05, top + h * 0.8, x, top + h + 8); c.quadraticCurveTo(x - mw * 0.05, top + h * 0.8, x - mw * 0.14, top - 8); c.fill(); }
      for (const k of [-2, -1, 1, 2]) { const x = (k / 3) * mw, bot = my + mh * Math.sqrt(1 - (x / mw) ** 2); c.beginPath(); c.moveTo(x - mw * 0.1, bot + 8); c.lineTo(x + mw * 0.1, bot + 8); c.lineTo(x, bot - mh * 0.24); c.fill(); }
      c.restore();
    } else {
      const smile = hang > 0 ? -0.5 : t > T1 - 0.4 ? -0.25 : 1; c.beginPath(); c.moveTo(-mw, my - 10 * smile); c.quadraticCurveTo(0, my + B * 0.2 * smile, mw, my - 10 * smile); c.lineWidth = 11; c.lineCap = 'round'; c.strokeStyle = '#1b0a33'; c.stroke();
      c.fillStyle = '#fffdf2'; for (const s of [-1, 1]) { const x = s * mw * 0.55, y = my + B * 0.075 * smile; c.beginPath(); c.moveTo(x - 15, y); c.lineTo(x + 15, y); c.lineTo(x, y + 34); c.fill(); }
    }
    const L = hang > 0 && t < T2 + 0.28 ? { lx: 0, ly: t < T2 + 0.2 ? 0 : 1 } : this.look(this.x, this.y - B * 0.5), blink = Math.max(0, 1 - Math.abs(t - 2.62) / 0.06), angry = (t > 0.6 && t < 2.42) || (t > 2.65 && t < T2 + 0.06) ? 0.34 : 0;
    for (const s of [-1, 1]) {
      eye(c, s * B * 0.32, -B * 0.54, B * (0.2 + 0.05 * hang), { ...L, lid: Math.max(blink, hang ? 0 : 0.12 + angry * 0.5), skin: hexMix(col, '#000000', 0.1), iris: '#b6ff2e', dizzy: t > T2 + 0.32 ? s : 0, t, pupil: hang ? 0.5 : 1 });
      c.save(); c.translate(s * B * 0.32, -B * (0.8 + 0.07 * hang)); c.rotate(s * (hang ? 0.35 : -angry)); c.beginPath(); c.moveTo(-B * 0.16, 0); c.lineTo(B * 0.16, 0); c.lineWidth = B * 0.055; c.lineCap = 'round'; c.strokeStyle = '#1b0a33'; c.stroke(); c.restore();
    }
    c.restore(); this.drawHero(sc);
  }
}

// ---- 2. Kraken: tentacles from every side carry the balls away, then tie themselves in a knot. ----------------

class Kraken extends Creature {
  *plan() {
    this.free = 2.5;
    // Eight strikes, each one lands where the ball was a moment ago.
    let best = 1e9, plan;
    for (let L = 5.3; L < 6.2; L += DT) { yield; this.len = L; const rest = this.blocked(this.ball(0)) + (L - 5.3) * 0.6; if (rest > best) continue;
      for (let A = 2.86; A < 3.3 && A < L - 2.44; A += 0.04) {
        const times = Array.from({ length: 8 }, (_, k) => A + k * 0.115), end = times[7]; let bad = 0, middle = 1e9; for (const T of times) { if (this.hitNear(T, 0.05)) bad += 0.6; }
        // The knot is tied in the middle, so the ball should be somewhere else by then.
        for (let u = end + 0.2; u < end + 0.75; u += 0.04) { const p = this.ball(u); middle = Math.min(middle, Math.hypot(p.x - CX, p.y - CY)); }
        const c = rest + bad + Math.max(0, 230 - middle) / 30; if (c < best) { best = c; plan = { L, times }; }
      } }
    const Z = plan.times[7]; return { free: this.free, len: plan.L, strikes: plan.times, cost: best, Z, slows: [[plan.times[2], 0.09, 0.42], [Z, 0.15, 0.28]] };
  }
  ready() {
    const S = this.S; this.col = '#d4246c'; this.late = new Set();
    this.roots = [[-140, 1500], [W + 140, 1500], [-160, 860], [W + 160, 860], [90, -140], [W - 90, -140], [CX - 260, H + 160], [CX + 260, H + 160]];
    // Every tentacle takes two handfuls: first what is near, then what is left.
    const jobs = []; this.arms = this.roots.map((root, k) => ({ root, k, tip: [...root], jobs: [], sway: this.rng.range(0, TAU), side: k % 2 ? 1 : -1 }));
    const own = new Map(); for (let i = 0; i < S.n; i++) { if (i === this.hero) continue; let b = 0, m = 1e9; this.roots.forEach((r, k) => { const a = Math.atan2(r[1] - CY, r[0] - CX), dot = (S.x[i] - CX) * Math.cos(a) + (S.y[i] - CY) * Math.sin(a), d = -dot; if (d < m) { m = d; b = k; } }); if (!own.has(b)) own.set(b, []); own.get(b).push(i); }
    own.forEach((ids, k) => { const r = this.roots[k]; ids.sort((a, b) => Math.hypot(S.x[a] - r[0], S.y[a] - r[1]) - Math.hypot(S.x[b] - r[0], S.y[b] - r[1])); const cut = Math.floor(ids.length * 0.5); jobs.push({ k, ids: ids.slice(0, cut), lap: 0 }, { k, ids: ids.slice(cut), lap: 1 }); });
    jobs.sort((a, b) => a.lap - b.lap); let n = [0, 0];
    for (const j of jobs) { j.at = 0.5 + j.lap * 0.95 + n[j.lap]++ * 0.085; j.cx = j.ids.reduce((s, i) => s + S.x[i], 0) / Math.max(1, j.ids.length); j.cy = j.ids.reduce((s, i) => s + S.y[i], 0) / Math.max(1, j.ids.length); j.off = j.ids.map((i) => [S.x[i] - j.cx, S.y[i] - j.cy]); this.arms[j.k].jobs.push(j); if (j.at > 1.72 && j.at < 2.1) for (const i of j.ids) this.late.add(i); }
    // Each strike is done by the tentacle that comes from behind the ball.
    const spare = [...this.arms]; this.strikes.forEach((T, k) => {
      const p = this.ball(T); let pick = null, m = -1e9; for (const a of spare) { const dx = p.x - a.root[0], dy = p.y - a.root[1], L = Math.hypot(dx, dy), v = (dx * p.dx + dy * p.dy) / L; if (v > m) { m = v; pick = a; } }
      spare.splice(spare.indexOf(pick), 1); pick.T = T; pick.order = k;
      const dx = p.x - pick.root[0], dy = p.y - pick.root[1], L = Math.hypot(dx, dy); let ux = p.dx * 0.8 + dx / L, uy = p.dy * 0.8 + dy / L; const q = Math.hypot(ux, uy) || 1; ux /= q; uy /= q;
      // Move it back until even the curled tip is a hair away from the ball.
      const keep = [pick.tip, pick.curl, this.t]; this.t = T; pick.curl = 0.72; let g = 20; for (; g < 420; g += 4) { pick.tip = [p.x - ux * g, p.y - uy * g]; if (this.gap(pick, p) >= NEAR) break; } pick.goal = pick.tip; [pick.tip, pick.curl, this.t] = keep;
    });
  }
  mayKnock(i) { return this.late.has(i); }
  gap(a, p) { let m = 1e9; for (const q of this.spine(a)) m = Math.min(m, Math.hypot(q[0] - p.x, q[1] - p.y) - q[2] - BALL); return m; }
  act(dt) {
    const S = this.S, t = this.t;
    this.once('hush', 0.02, () => S.sound('thud', 0.9, 0.7)); this.once('growl', 0.25, () => { S.sound('growl', 0.65, 0.7); S.shake = 24; });
    const Z = this.Z, fallAt = Z + 0.62; this.drop = t > fallAt ? 3900 * (t - fallAt) ** 2 : 0;
    for (const a of this.arms) {
      let goal = null, w = 0.2; const home = [lerp(a.root[0], CX, 0.16), lerp(a.root[1], CY, 0.16)];
      a.curl = lerp(a.curl ?? 0.2, 0.25, 0.1);
      for (const j of a.jobs) {
        const e = t - j.at; if (e < 0 || e > 0.86) continue;
        const reach = smooth(e / 0.26), back = easeIn(ramp(e, 0.34, 0.8)), from = j.from ||= [...a.tip];
        a.tip = [lerp(lerp(from[0], j.cx, reach), a.root[0], back), lerp(lerp(from[1], j.cy, reach), a.root[1], back)]; goal = a.tip; a.curl = lerp(0.2, 1, ramp(e, 0.2, 0.36));
        if (e > 0.27) { this.once('grab' + j.at, 0, () => { S.sound('gulp', 0.36, 1.5 + this.rng.f() * 0.5, (j.cx - CX) / 600); S.shake += 5; S.shock(j.cx, j.cy, { size: 220, width: 12, color: j.ids.length ? S.color[j.ids[0]] : -1, life: 0.3 }); }); }
        const pinch = lerp(1, 0.62, smooth(ramp(e, 0.22, 0.4)));
        if (e > 0.22) j.ids.forEach((i, q) => { if (S.dead[i] || this.waits(i)) return; let nx = a.tip[0] + j.off[q][0] * pinch, ny = a.tip[1] + j.off[q][1] * pinch; S.z[i] = 0.001 + 0.05 * smooth(ramp(e, 0.22, 0.5)); // lifted over the wall
          if (i === this.cue) { const k = smooth(ramp(t, this.free, this.free + 0.2)); nx = lerp(this.touch[0], nx, k); ny = lerp(this.touch[1], ny, k); } S.vx[i] = (nx - S.x[i]) / dt * 0.22; S.vy[i] = (ny - S.y[i]) / dt * 0.22; S.x[i] = nx; S.y[i] = ny; if (nx < -60 || nx > W + 60 || ny < -60 || ny > H + 60 || e > 0.8) this.eat(i); });
      }
      if (t > a.T - 0.42) {
        // Aim, strike, and grab nothing. Then every tentacle ends up in the middle: a knot.
        const T = a.T; if (t < T - 0.13) { const q = [lerp(a.root[0], a.goal[0], 0.42), lerp(a.root[1], a.goal[1], 0.42)]; a.tip[0] += (q[0] - a.tip[0]) * 0.2; a.tip[1] += (q[1] - a.tip[1]) * 0.2; a.from = null; }
        else { if (!a.from) { a.from = [...a.tip]; S.sound('lick', 0.28, 0.8 + a.order * 0.06, (a.root[0] - CX) / 700); }
          const u = quick(ramp(t, T - 0.13, T)), k = smooth(ramp(t, Math.max(T + 0.1, Z - 0.1), Z + 0.26)), an = (a.k / 8) * TAU + t * 0.6, rr = lerp(120, 60, smooth(ramp(t, Z + 0.24, Z + 0.4)));
          a.tip = [lerp(lerp(a.from[0], a.goal[0], u), CX + Math.cos(an) * rr, k), lerp(lerp(a.from[1], a.goal[1], u), CY + Math.sin(an) * rr, k)]; a.curl = lerp(lerp(0.3, 0.72, ramp(t, T - 0.05, T)), 1.15, ramp(t, T, T + 0.12));
          this.once('snap' + a.order, T, () => { S.sound('tick', 0.5, 0.8 + a.order * 0.05); S.shock(a.tip[0], a.tip[1], { size: 110, width: 8, life: 0.22, color: -1 }); S.shake += 4; }); }
      } else if (!goal) { a.tip[0] += (home[0] + Math.sin(t * 5 + a.sway) * 50 - a.tip[0]) * w * (t > 0.3 ? 1 : 0); a.tip[1] += (home[1] + Math.cos(t * 4 + a.sway) * 50 - a.tip[1]) * w * (t > 0.3 ? 1 : 0); }
    }
    this.once('tight', Z + 0.3, () => { S.sound('stretch', 0.9, 0.8); S.shake = 24; S.shock(CX, CY, { size: 260, width: 14, color: -1 }); });
    this.once('uhoh', Z + 0.42, () => S.sound('huh', 0.44, 0.6)); this.once('whistle', fallAt, () => S.sound('whistle', 0.34, 0.85)); this.once('crash', fallAt + 0.6, () => { S.sound('boom', 0.5, 1.4); S.shake = 30; });
  }
  // The middle line of a tentacle: [x, y, half width].
  spine(a) {
    const n = 30, pts = [], [x0, y0] = a.root, [x1, y1] = a.tip, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1; if (L < 60) return pts;
    const bend = a.side * Math.min(210, L * 0.3), mx = (x0 + x1) / 2 - (dy / L) * bend, my = (y0 + y1) / 2 + (dx / L) * bend, wide = 64;
    for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u, wob = Math.sin(this.t * 7 + a.sway + u * 7) * 16 * u * v * 4; pts.push([v * v * x0 + 2 * u * v * mx + u * u * x1 - (dy / L) * wob, v * v * y0 + 2 * u * v * my + u * u * y1 + (dx / L) * wob, lerp(wide, 25, u) * (this.drop ? Math.sqrt(Math.min(1, u * 4 + 0.004)) : 1)]); }
    // The tip rolls up like a spiral.
    let [ex, ey] = pts[n], h = Math.atan2(ey - pts[n - 1][1], ex - pts[n - 1][0]); const m = 20; for (let i = 1; i <= m; i++) { h -= a.side * a.curl * 0.36; const st = lerp(17, 7, i / m); ex += Math.cos(h) * st; ey += Math.sin(h) * st; pts.push([ex, ey, lerp(25, 6, i / m)]); }
    return pts;
  }
  arm(c, a) {
    const n = 30, pts = this.spine(a); if (!pts.length) return;
    const nor = pts.map((p, i) => { const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], d = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1; return [-(q[1] - o[1]) / d, (q[0] - o[0]) / d]; });
    const skin = (k, off, fill) => { c.beginPath(); pts.forEach((p, i) => c.lineTo(p[0] + nor[i][0] * p[2] * (off + k), p[1] + nor[i][1] * p[2] * (off + k))); for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0] + nor[i][0] * pts[i][2] * (off - k), pts[i][1] + nor[i][1] * pts[i][2] * (off - k)); c.closePath(); c.fillStyle = fill; c.fill(); };
    c.save(); c.translate(8, 14); skin(1.05, 0, 'rgba(0,0,0,.4)'); c.restore();
    skin(1.12, 0, '#21030f'); skin(1, 0, dark(this.col, 0.35)); skin(0.72, -a.side * 0.2, this.col); skin(0.3, -a.side * 0.52, light(this.col, 0.35, 0.75)); skin(0.07, -a.side * 0.66, 'rgba(255,255,255,.65)');
    for (let i = 2; i < pts.length - 1; i += i > n ? 3 : 2) { const p = pts[i], o = a.side * 0.58, x = p[0] + nor[i][0] * p[2] * o, y = p[1] + nor[i][1] * p[2] * o, r = p[2] * 0.25; disc(c, x, y, r * 1.25, dark(this.col, 0.6)); disc(c, x, y, r, '#ffd3dd'); disc(c, x, y, r * 0.45, '#c2506f'); }
  }
  draw(sc) {
    const { c } = sc, t = this.t, Z = this.Z; if (t < 0.2) { this.drawHero(sc); return; }
    c.save(); c.translate(0, this.drop); if (this.drop) { c.translate(CX, CY); c.rotate(0.35 * ramp(t, this.Z + 0.62, this.Z + 1.22)); c.translate(-CX, -CY); }
    if (this.drop < 1500) {
      for (const a of this.arms) if (a.k < 6) this.arm(c, a);
      // The head watches from below.
      const y = key(t, [[0.22, 2300], [0.7, 1740, backOut], [2.5, 1760], [2.7, 1700], [Z + 0.2, 1690], [Z + 0.34, 1590], [Z + 0.6, 1600]]), B = 270, x = CX + Math.sin(t * 2.2) * 12;
      c.save(); c.translate(x, y); c.beginPath(); c.moveTo(-B, 420); c.bezierCurveTo(-B * 1.25, B * 0.4, -B * 1.12, -B * 1.02, 0, -B * 1.06); c.bezierCurveTo(B * 1.12, -B * 1.02, B * 1.25, B * 0.4, B, 420); c.closePath();
      const g = c.createRadialGradient(-80, -150, 30, 0, 0, B * 1.5); g.addColorStop(0, light(this.col, 0.3)); g.addColorStop(0.45, this.col); g.addColorStop(1, dark(this.col, 0.6)); c.fillStyle = g; c.fill(); c.lineWidth = 9; c.strokeStyle = '#21030f'; c.stroke();
      oval(c, -B * 0.45, -B * 0.72, B * 0.2, B * 0.08, -0.6, 'rgba(255,255,255,.5)'); for (const [a, b, r] of [[0.1, -0.82, 0.07], [0.32, -0.72, 0.05], [-0.08, -0.62, 0.045], [0.62, -0.38, 0.06], [-0.78, -0.2, 0.05]]) oval(c, a * B, b * B, r * B, r * B * 0.8, 0, dark(this.col, 0.35, 0.8));
      const shock = ramp(t, Z + 0.33, Z + 0.41), L = shock && t < Z + 0.62 ? { lx: 0, ly: -0.9 } : this.look(x, y), blink = Math.max(0, 1 - Math.abs(t - 2.42) / 0.07);
      for (const s of [-1, 1]) { eye(c, s * B * 0.42, -B * 0.22, B * (0.25 + 0.05 * shock), { ...L, lid: Math.max(blink, shock ? 0 : 0.42), low: shock ? 0 : 0.2, skin: hexMix(this.col, '#000000', 0.12), iris: '#ffd21a', slit: !shock, pupil: shock ? 0.4 : 1, dizzy: t > Z + 0.64 ? s : 0, t }); c.save(); c.translate(s * B * 0.42, -B * (0.53 + 0.08 * shock)); c.rotate(s * (shock ? 0.35 : -0.24)); c.beginPath(); c.moveTo(-B * 0.24, 0); c.quadraticCurveTo(0, -B * 0.05, B * 0.24, 0); c.lineWidth = 17; c.lineCap = 'round'; c.strokeStyle = '#21030f'; c.stroke(); c.restore(); }
      c.beginPath(); if (shock) c.ellipse(0, B * 0.26, B * 0.11, B * 0.15, 0, 0, TAU); else { c.moveTo(-B * 0.2, B * 0.2); c.quadraticCurveTo(0, B * 0.32, B * 0.24, B * 0.13); } c.lineWidth = 12; c.strokeStyle = '#21030f'; c.fillStyle = '#21030f'; if (shock) c.fill(); else c.stroke();
      c.restore();
      for (const a of this.arms) if (a.k >= 6) this.arm(c, a);
      // The knot.
      const k = smooth(ramp(t, Z + 0.06, Z + 0.34)); if (k > 0) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.4, r = 92 * k; c.beginPath(); c.arc(CX + Math.cos(a) * 46, CY + Math.sin(a) * 46, r * 0.72, a + 0.4, a + 3.6); c.lineCap = 'round'; for (const [w, q] of [[58, '#21030f'], [48, dark(this.col, 0.3)], [32, this.col], [10, light(this.col, 0.4, 0.8)]]) { c.lineWidth = w * k; c.strokeStyle = q; c.stroke(); } }
    }
    c.restore(); this.drawHero(sc);
  }
}

// ---- 3. Snake: the old phone game. It grows with every ball and in the end bites its own tail. --------------------

class Snake extends Creature {
  *plan() {
    this.gap = 47; this.free = 2.45;
    // The last ball lies at the end of his last row. The rows can start in any corner,
    // so there is always a way of eating that ends right in front of it.
    let best = 1e9, plan; const kind = this.S.shape.kind, turns = { square: 4, hex: 6, circle: 8 }[kind], flips = [], list = [];
    for (let k = 0; k < turns; k++) { const a = (k / turns) * TAU, c = Math.cos(a), s = Math.sin(a); for (const m of [-1, 1]) flips.push((u, v) => [CX + c * u - s * v * m, CY + s * u + c * v * m]); }
    for (let L = 4.95; L < 6.3; L += DT * 3) { this.len = L; const p0 = this.ball(0), near = this.blocked(p0) + (L - 4.9) * 0.9;
      for (const f of flips) for (const count of [6, 5]) { yield; const rows = this.rows(f, p0, count); for (const most of [28, 24]) list.push({ L, rows, most, base: near + rows.cost + (28 - most) * 0.12 }); } }
    // The most promising rows first, until nothing left can be much better.
    list.sort((a, b) => a.base - b.base);
    for (const { L, rows, most, base } of list) { if (base >= best - 0.3) break; this.len = L;
      for (let M = 3.1; M < 4.4 && M + 1.9 <= L; M += 0.05) { yield; const q = this.chase(rows, M, best - base, most); if (q && base + q.cost < best) { best = base + q.cost; plan = { L, rows, M, q, most }; } } }
    const { q, M, L, rows, most } = plan; return { gap: this.gap, free: this.free, most, len: L, cost: best, info: { miss: Math.round(q.miss), head: Math.round(q.min), body: Math.round(q.body0), rows: +rows.cost.toFixed(2) }, Tm: M, Tb: q.Tb, track: q.track, total: q.track.length - 1, when: q.when, mark: rows.end, slows: [[M, 0.15, 0.28]] };
  }
  ready() { this.beads = []; this.colors = []; this.fallen = null; this.hideAt = [0.72, 0.92]; this.tag = new Float32Array(this.S.n); }
  // Five or six rows over the whole arena, the last one stops just before the ball.
  rows(f, p0, count) {
    const S = this.S, kind = S.shape.kind, half = kind === 'square' ? 446 : 462, w = (y) => (kind === 'circle' ? Math.sqrt(Math.max(0, R * R - y * y)) : kind === 'hex' ? Math.min(half, (533 - Math.abs(y)) * 1.732) : half) - 74;
    const o = f(0, 0), U = f(1, 0), V = f(0, 1), pu = (p0.x - o[0]) * (U[0] - o[0]) + (p0.y - o[1]) * (U[1] - o[1]), pv = (p0.x - o[0]) * (V[0] - o[0]) + (p0.y - o[1]) * (V[1] - o[1]);
    // The row with the ball in it is always the last one; the others go before it from both sides.
    const vs = Array.from({ length: count }, (_, k) => lerp(-372, 372, k / (count - 1))); let own = 0; vs.forEach((v, k) => { if (Math.abs(v - pv) < Math.abs(vs[own] - pv)) own = k; }); vs[own] = clamp(pv, -385, 385);
    const order = []; for (let k = 0; k < own; k++) order.push(k); for (let k = count - 1; k > own; k--) order.push(k); order.push(own);
    const way = (k) => ((count - k) % 2 ? -1 : 1), from = -way(0), top = order[0] ? 1 : -1; let far = 1; for (; far < 2.2; far += 0.05) { const q = f(from * 600 * far, top * 540 * far); if (q[0] < -150 || q[0] > W + 150 || q[1] < -150 || q[1] > H + 150) break; } // he comes from outside the picture
    const pts = [f(from * 600 * far, top * 540 * far), f(from * 520, top * 460)]; let cost = Math.abs(pv - vs[own]) / 14 + Math.max(0, pu + 40) / 25; // the last row runs towards -u
    order.forEach((row, k) => { const v = vs[row], sgn = way(k), e = Math.max(70, w(v)); if (k < count - 1) pts.push(f(-sgn * e, v), f(0, v), f(sgn * e, v)); else { const stop = pu + 182; pts.push(f(e, v), f(lerp(e, stop, 0.5), v), f(stop, v)); if (stop > e - 90) cost += 8; } });
    const line = this.smoothPath(pts), h = line[line.length - 1], g = line[line.length - 4], q = Math.hypot(h[0] - g[0], h[1] - g[1]) || 1, d0 = this.ball(0), gone = Math.hypot(h[0] - p0.x, h[1] - p0.y);
    cost += Math.max(0, 165 - gone) / 12 + Math.max(0, gone - 230) / 30 + Math.max(0, -((h[0] - g[0]) * d0.dx + (h[1] - g[1]) * d0.dy) / q + 0.1) * 5;
    // He must not run over it on the way.
    let over = 1e9; for (let k = 0; k < line.length - 14; k += 5) over = Math.min(over, Math.hypot(line[k][0] - p0.x, line[k][1] - p0.y)); cost += Math.max(0, 112 - over) / 14;
    return { line, end: line.length - 1, cost, dir: Math.atan2(h[1] - g[1], h[0] - g[0]) };
  }
  // He hunts the ball, his jaws shut right behind it at Tm. Then he sees "another ball": the tip of his own tail.
  chase(rows, Tm, limit, most) {
    if (this.hitNear(Tm, 0.1) && limit < 2.5) return null;
    const line = rows.line.slice(), when = [], NOSE = 124, dir0 = rows.dir; let [x, y] = line[line.length - 1], a = dir0, v = 900, cost = 0, min = 1e9; let left = 6;
    const push = (nx, ny) => { let [X, Y] = line[line.length - 1]; let L = Math.hypot(nx - X, ny - Y); while (L >= 6) { X += ((nx - X) * 6) / L; Y += ((ny - Y) * 6) / L; line.push([X, Y]); L -= 6; } };
    for (let t = this.free; t < Tm - 1e-6; t += DT) {
      // Always nose to the ball, always closing in, and never faster than it takes.
      const p = this.ball(t + DT), u = ramp(t, this.free, Tm), want = NOSE + BALL + lerp(95, NEAR - 2, smooth(ramp(u, 0.25, 0.97))), far = Math.hypot(p.x - x, p.y - y);
      let turn = Math.atan2(p.y - y, p.x - x) - a; turn = ((turn + Math.PI) % TAU + TAU) % TAU - Math.PI;
      const lim = 11 * DT; a += clamp(turn * 0.35, -lim, lim); v = lerp(v, clamp((far - want) * 13 + 560 * (Math.cos(a) * p.dx + Math.sin(a) * p.dy), 70, 1500), 0.32); x += Math.cos(a) * v * DT; y += Math.sin(a) * v * DT;
      const c = this.S.shape.clamp(x - CX, y - CY, 58); x = CX + c[0]; y = CY + c[1]; push(x, y); when.push([t + DT, line.length - 1]);
      const near = Math.hypot(p.x - x - Math.cos(a) * 40, p.y - y - Math.sin(a) * 40) - 84 - BALL; min = Math.min(min, near); if (near < 6) cost += (6 - near) / 25; if (cost > limit) return null;
    }
    const p = this.ball(Tm), nx = x + Math.cos(a) * NOSE, ny = y + Math.sin(a) * NOSE, miss = Math.hypot(p.x - nx, p.y - ny) - BALL; cost += Math.abs(miss - NEAR) / 7; if (this.hitNear(Tm, 0.1)) cost += 2.5; if (cost > limit) return null;
    // The curl to his own tail: a smooth curve that ends with his nose on the last bead.
    const at0 = line.length - 1, body = (most + 0.25) * this.gap, from = [x, y], D = [Math.cos(a), Math.sin(a)]; let len = 700, pts = [];
    for (let k = 0; k < 14; k++) {
      const s = at0 * 6 + len - body, i = clamp(Math.round(s / 6), 1, at0 - 6), T = line[i], N = line[Math.min(at0, i + 4)], q = Math.hypot(N[0] - T[0], N[1] - T[1]) || 1, e = [(N[0] - T[0]) / q, (N[1] - T[1]) / q];
      const to = [T[0] - e[0] * (NOSE - 6), T[1] - e[1] * (NOSE - 6)], g = Math.min(760, Math.max(420, Math.hypot(to[0] - x, to[1] - y) * 1.1)); pts = [];
      for (let n = 1; n <= 40; n++) { const u = n / 40, u2 = u * u, u3 = u2 * u; pts.push([0, 1].map((z) => (2 * u3 - 3 * u2 + 1) * from[z] + (u3 - 2 * u2 + u) * D[z] * g + (3 * u2 - 2 * u3) * to[z] + (u3 - u2) * e[z] * g)); }
      let L = 0, o = from; for (const c of pts) { L += Math.hypot(c[0] - o[0], c[1] - o[1]); o = c; } len = lerp(len, L, 0.6);
    }
    for (const c of pts) { push(c[0], c[1]); const m = this.S.shape.inside(c[0] - CX, c[1] - CY, 40) ? 0 : 0.12; cost += m; } cost += Math.max(0, len - 1150) / 90;
    const Tb = Tm + clamp(0.2 + len / 1900, 0.5, 0.85), end = line.length - 1; for (let t = Tm + DT; t < Tb + DT; t += DT) when.push([t, lerp(at0, end, smooth(ramp(t, Tm + 0.06, Tb)) ** 1.15)]); if (Tb + 1.42 > this.len) cost += (Tb + 1.42 - this.len) * 40; if (cost > limit) return null;
    // The ball must never have to fly through his body.
    let body0 = 1e9; for (let n = 0, t = this.free + 0.1; t < Tb + 0.2; t += DT * 2, n += 2) {
      const b = this.ball(t), k = clamp(Math.round((t - this.free) / DT) - 1, 0, when.length - 1), s0 = when[k][1];
      for (let q = 0; q < most; q++) { const g = line[clamp(Math.round(s0 - ((q + 1.25) * this.gap) / 6), 0, end)], m = Math.hypot(g[0] - b.x, g[1] - b.y) - lerp(50, 24, (q / most) ** 2) * 1.09 - BALL; if (m < body0) body0 = m; if (m < 5) cost += (5 - m) / 45; }
      if (cost > limit) return null;
    }
    return { track: line, when, Tb, cost, miss, min, at0, body0 };
  }
  // How far along the track his head is.
  headAt(t) { if (t <= this.free) return key(t, [[0.2, 0], [this.free, this.mark, (u) => u * (0.72 + 0.28 * u)]]); const w = this.when; if (t >= w[w.length - 1][0]) return this.total; let a = [this.free, this.mark]; for (const b of w) { if (t < b[0]) return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0])); a = b; } return this.total; }
  smoothPath(p) { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < 24; k++) { const u = k / 24, u2 = u * u, u3 = u2 * u, f = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u3); out.push([f(0), f(1), i]); } }
    // Even steps of 6 px along the curve.
    const even = [out[0]]; let left = 6; for (let i = 1; i < out.length; i++) { let [x, y] = out[i - 1]; const [X, Y, q] = out[i]; let L = Math.hypot(X - x, Y - y); while (L >= left) { x += ((X - x) * left) / L; y += ((Y - y) * left) / L; L -= left; left = 6; even.push([x, y, q]); } left -= L; } return even; }
  at(s) { return this.track[clamp(Math.round(s), 0, this.total)]; }
  act(dt) {
    const S = this.S, t = this.t, bite = this.Tb;
    this.once('hush', 0.02, () => S.sound('thud', 0.9, 0.7)); this.once('hiss', 0.2, () => S.sound('hiss', 0.9));
    this.s = this.headAt(t);
    const [x, y] = this.at(this.s); this.x = x; this.y = y;
    if (!this.fallen) {
      for (let i = 0; i < S.n; i++) {
        if (S.dead[i] || i === this.hero || this.waits(i)) continue; const dx = x - S.x[i], dy = y - S.y[i], d = Math.hypot(dx, dy);
        if (!this.tag[i] && d > 122 && t < this.free - 0.08) { S.vx[i] = S.vy[i] = 0; continue; }
        this.tag[i] += dt; const k = Math.min(1, dt * (9 + this.tag[i] * 190)); S.vx[i] = dx * k * 14; S.vy[i] = dy * k * 14; S.x[i] += dx * k; S.y[i] += dy * k;
        if (d < 44 || this.tag[i] > 0.22) { this.colors.push(S.color[i]); this.eat(i); }
      }
      const want = Math.min(this.most, 6 + Math.floor((1 - this.alive / this.count) * (this.most - 5))); while (this.beads.length < want) this.beads.push({ c: this.colors.length ? this.colors[Math.floor(this.rng.f() * this.colors.length)] : (S.recipe.firstColor + this.beads.length * 5) % 12, age: 0 });
      this.beads.forEach((b, i) => { b.age += dt; const p = this.at(this.s - ((i + 1.25) * this.gap) / 6); b.x = p[0]; b.y = p[1]; b.r = lerp(50, 24, (i / this.beads.length) ** 2) * backOut(Math.min(1, b.age / 0.25)); });
      // The tip of his tail looks exactly like the last ball. That is his mistake.
      if (this.beads.length === this.most) this.beads[this.most - 1].c = S.recipe.firstColor;
      if (t > 0.4 && t < this.free) { S.shake = Math.max(S.shake, 5); S.pulse = Math.max(S.pulse, 0.22); }
    }
    this.once('see', this.free + 0.12, () => S.sound('huh', 0.38, 1.2)); this.once('snap', this.Tm, () => { S.sound('bite', 0.9, 1.25); S.shake = 12; const a = this.angle(); S.shock(x + Math.cos(a) * 124, y + Math.sin(a) * 124, { size: 120, width: 9, life: 0.24, color: -1 }); });
    this.once('other', this.Tm + 0.16, () => S.sound('huh', 0.34, 1.5));
    this.once('bite', bite, () => { S.sound('bite', 1); S.sound('clank', 0.5, 1.3); S.shake = 44; S.flash = 0.12; S.shock(x, y, { size: 330, width: 26, color: -1 }); S.burst(x, y, 40, 1100, { color: -1, size: 8 }); this.hurt = true; });
    this.once('drop', bite + 0.26, () => { this.fallen = true; S.sound('whistle', 0.27); this.beads.forEach((b, i) => { b.vx = this.rng.range(-260, 260); b.vy = this.rng.range(-900, -250); b.wait = i * 0.004; }); this.vx = -120; this.vy = -950; this.spin = 0; });
    if (this.fallen) { this.beads.forEach((b, i) => { b.wait -= dt; if (b.wait > 0) return; b.vy += 4600 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y > H + 60 && !b.gone) { b.gone = 1; if (i % 4 === 0) S.sound('pop', 0.5, 0.6 + this.rng.f() * 0.8, (b.x - CX) / 600); } }); this.vy += 4200 * dt; this.fx = (this.fx ?? this.x) + this.vx * dt; this.fy = (this.fy ?? this.y) + this.vy * dt; this.spin += dt * 7; this.once('crash', bite + 0.98, () => { S.sound('thud', 1, 0.7); S.shake = 26; }); }
  }
  angle() { const q = this.at(this.s + 5), o = this.at(this.s - 5); return Math.atan2(q[1] - o[1], q[0] - o[0]); }
  draw(sc) {
    const { c } = sc, t = this.t, S = this.S; if (t < 0.2) { this.drawHero(sc); return; }
    const shake = this.hurt && !this.fallen ? Math.sin(t * 130) * 7 : 0, B = this.beads;
    for (let i = B.length - 1; i >= 0; i--) { const b = B[i]; if (b.y > H + 80) continue; disc(c, b.x + 7 + shake, b.y + 12, b.r * 1.02, 'rgba(0,0,0,.35)'); disc(c, b.x + shake, b.y, b.r * 1.09, '#07050c'); const jolt = this.hurt && !this.fallen && Math.floor((t - this.Tb) * 60 + i) % 6 < 2; sc.stamp(b.x + shake, b.y, b.r, jolt ? 12 : b.c); }
    const x = (this.fallen ? this.fx : this.x) + shake, y = this.fallen ? this.fy : this.y; if (y > H + 200) { this.drawHero(sc); return; }
    let a = this.angle(); if (this.fallen) a += this.spin;
    const col = '#36e05a', chomp = this.hurt ? 0.12 : t < this.free ? 0.5 + 0.5 * Math.sin(t * 34) : key(t, [[this.free, 0.6], [this.free + 0.2, 0.25], [this.Tm - 0.28, 0.35], [this.Tm - 0.16, 1], [this.Tm - 0.07, 1], [this.Tm, 0, fall], [this.Tb - 0.2, 0.1], [this.Tb - 0.08, 1], [this.Tb, 0.1, fall]]), k = 1.5;
    c.save(); c.translate(x, y); c.rotate(a); c.scale(k, k);
    // Forked tongue, then two halves of the head opening sideways.
    if (Math.sin(t * 15) > 0.1 && !this.hurt && Math.abs(t - this.Tm) > 0.3 && t < this.Tb - 0.25) { c.beginPath(); c.moveTo(50, 0); c.lineTo(100, Math.sin(t * 40) * 7); c.lineTo(122, -13); c.moveTo(100, Math.sin(t * 40) * 7); c.lineTo(122, 13); c.lineWidth = 7; c.lineCap = 'round'; c.strokeStyle = '#ff3a5e'; c.stroke(); }
    oval(c, 6, 10, 72, 62, 0, 'rgba(0,0,0,.35)'); if (chomp > 0.1) { oval(c, 26, 0, 46, 40 * chomp + 8, 0, '#4a0818'); }
    for (const s of [-1, 1]) {
      c.save(); c.translate(-34, 0); c.rotate(s * chomp * 0.36); c.beginPath(); c.moveTo(-26, 0); c.bezierCurveTo(-30, s * 52, 30, s * 74, 84, s * 40); c.bezierCurveTo(112, s * 22, 114, s * 6, 108, 0); c.closePath();
      const g = c.createLinearGradient(0, -60, 0, 60); g.addColorStop(0, light(col, 0.35)); g.addColorStop(0.5, col); g.addColorStop(1, dark(col, 0.4)); c.fillStyle = g; c.lineWidth = 6; c.strokeStyle = '#06210d'; c.lineJoin = 'round'; c.stroke(); c.fill();
      oval(c, 92, s * 13, 4, 3, 0, '#06210d'); if (chomp > 0.25) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(86, s * 4); c.lineTo(98, s * 4); c.lineTo(90, -s * 14); c.fill(); } c.restore();
    }
    oval(c, -8, -26, 30, 8, -0.1, 'rgba(255,255,255,.45)');
    const tip = B[B.length - 1], own = t > this.Tm + 0.14 && tip, dx = (own ? tip.x : this.hx) - x, dy = (own ? tip.y : this.hy) - y, d = Math.hypot(dx, dy) || 1, lx = (dx * Math.cos(-a) - dy * Math.sin(-a)) / d, ly = (dx * Math.sin(-a) + dy * Math.cos(-a)) / d;
    for (const s of [-1, 1]) eye(c, 14, s * 35, 23, { lx: t < this.free - 0.1 ? 0.8 : lx, ly: t < this.free - 0.1 ? 0 : ly, skin: col, iris: '#ffb300', slit: true, dizzy: this.hurt ? s : 0, t });
    c.restore(); this.drawHero(sc);
  }
}

// How many frames into the round these videos start: the ball has to be flying,
// fast, with nothing of the machine right behind it.
export function setLead(recipe) {
  const S = new Sim({ ...recipe, lead: 8 }, true); let best = 8, most = -1;
  for (let k = 8; k <= 44 && S.n === 1 && !S.batches.length && Math.hypot(S.vx[0], S.vy[0]) > 560; k++) {
    const g = Object.create(Creature.prototype); g.S = g.next = S; g.trace(); const free = g.clearance();
    if (free > most + 0.004) { most = free; best = k; } if (free >= 0.36) break; S.step();
  }
  recipe.lead = best;
}

export const CREATURES = { monster: Gulp, octopus: Kraken, snake: Snake };
