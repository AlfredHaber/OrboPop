import { TAU, clamp, lerp, smooth, easeIn } from './util.js';
import { CX, CY, R } from './sim.js';

// Each machine catches the balls that are really inside it, crushes them, and
// lets twice as many out. Shared shape:
//   start         where the first ball waits
//   update(S,dt)  move, catch, crush, release
//   want(S,x,y)   [vx, vy, strength] the current that carries loose balls
//   parts()       every arm, rod and plate; used for both drawing and collisions
//   gears         [x, y, radius, teeth, angle]
//   rest / jam    parked pose, and struggling once the circle is full

const T = 27; // arm thickness
const arc = (x, y, r, a0, a1, n = 9) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
const turn = (pts, px, py, a) => { const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c]); };
const go = (x, y, tx, ty, speed, k) => { const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, v = speed * Math.min(1, d / 70); return [(dx / d) * v, (dy / d) * v, k]; };

// One catching chamber: open > closing > crushing > opening again.
// q is the pose: 0 open, 1 closed, 2 fully crushed.
// Two crossing crescents leave a lens between them.
const lens = (k) => (d) => [1 - k * d, Math.sqrt(1 - (k * d) ** 2)];

class Chamber {
  constructor(o) { Object.assign(this, { state: 'open', u: 0, q: 0, wait: 0, heat: 0, ghost: 0, closeTime: 0.27, crushTime: 0.3, openTime: 0.26 }, o); }
  close(S) { if (this.state !== 'open') return; this.state = 'close'; this.u = 0; S.sound('servo', 0.45, 0.9 + 0.3 * S.fill, (this.cx - CX) / 600); }
  update(S, dt) {
    this.heat *= Math.exp(-5 * dt); this.ghost = Math.max(0, this.ghost - dt);
    if (this.state === 'open') { this.q = 0; this.wait += dt; return; }
    if (this.state === 'close') {
      this.u += dt / this.closeTime; this.q = smooth(this.u);
      if (this.u >= 1) {
        this.batch = S.capture(this.inside, this.cx, this.cy, this.room);
        this.u = 0; this.from = 1; this.state = this.batch ? 'crush' : 'reopen';
        S.sound('clank', this.batch ? 0.75 : 0.35, 1.1 - 0.25 * S.fill, (this.cx - CX) / 600); S.shake += 4;
        if (this.batch) { this.depth = lerp(1, 0.42, clamp((this.batch.items.length * S.r * S.r) / (this.room * this.room))); this.batch.axis = this.axis || 0; }
        if (this.batch) S.sound('crunch', 0.6, 1.1 - 0.3 * S.fill, (this.cx - CX) / 600);
      }
      return;
    }
    if (this.state === 'crush') {
      this.u += dt / this.crushTime; const u = clamp(this.u);
      this.q = 1 + this.depth * (easeIn(u) * 0.35 + u * 0.65); this.heat = u;
      const [sx, sy] = this.press(this.q - 1);
      Object.assign(this.batch, { sx, sy, heat: u, cx: this.cx, cy: this.cy });
      if (this.u >= 1) { S.release(this.batch, this.aim?.(S) || {}); this.batch = null; this.state = 'reopen'; this.from = this.q; this.u = 0; this.ghost = 0.22; }
      return;
    }
    this.u += dt / this.openTime; this.q = this.from * (1 - smooth(this.u));
    if (this.u >= 1) { this.state = 'open'; this.wait = 0; this.q = 0; this.round = (this.round || 0) + 1; this.slip = S.rng.range(0.08, 0.6); }
  }
  share(S) { let n = 0; for (let i = 0; i < S.n; i++) if (this.inside(S.x[i], S.y[i])) n++; return n / Math.max(1, S.n); }
}

// Every round, some balls ignore the pull and stay outside.
const slips = (S, i, k, share) => S.n > 3 && (i * 0.618 + k * 0.37) % 1 < share;

class Machine {
  constructor(recipe) { this.recipe = recipe; this.gears = []; this.start = [CX, CY - 300]; this.chambers = []; this.shiver = 0; }
  get heat() { return Math.max(0, ...this.chambers.map((c) => c.heat)); }
  get parked() { return this.chambers.every((c) => c.state === 'open'); }
  want() { return null; }
  rest() {}
  jam(S, u) { this.shiver = (0.03 + 0.12 * u) * Math.abs(Math.sin(S.t * 41)); for (const c of this.chambers) { c.q = this.shiver; c.heat = u; } }
  colliders() {
    const out = [];
    for (const p of this.parts()) if (p.solid) for (let i = 1; i < p.pts.length; i++) out.push({ ax: p.pts[i - 1][0], ay: p.pts[i - 1][1], bx: p.pts[i][0], by: p.pts[i][1], r: p.w / 2 });
    return out;
  }
}

// ---- 1. Bloom: steel petals in the centre close like a flower, then burst open -----

class Bloom extends Machine {
  constructor(recipe, S) {
    super(recipe);
    this.petals = 4 + (recipe.seed % 3); this.rho = 188; this.base = S.rng.range(0, TAU); this.start = [CX, CY - 330];
    const inside = (x, y) => Math.hypot(x - CX, y - CY) < this.rho - 4;
    this.chambers = [new Chamber({ cx: CX, cy: CY, room: 150, inside, press: (d) => [1 - 0.54 * d, 1 - 0.54 * d], aim: () => ({ dir: null, speed: 900 }) })];
  }
  update(S, dt) {
    const c = this.chambers[0];
    this.base += dt * (c.state === 'open' ? 0.35 : 0.9);
    c.update(S, dt);
    if (c.state === 'open' && !S.halt && c.wait > 0.12 && (c.share(S) > (S.n < 4 ? 0.45 : 0.85 * (1 - (c.slip || 0))) || c.wait > (S.n < 4 ? 1.3 : 0.55))) c.close(S);
  }
  want(S, x, y, i) {
    const c = this.chambers[0];
    if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 200, 1);
    if (c.state === 'open') return go(x, y, CX, CY, 820, 3.4 * (1 - 0.6 * S.fill));
    return c.state === 'crush' && S.fill > 0.1 ? go(x, y, CX, CY, 260, 1) : null;
  }
  jam(S, u) { super.jam(S, u); this.chambers[0].q = this.shiver * 0.3; }
  parts() {
    const c = this.chambers[0], N = this.petals, d = TAU / N, s = c.q > 1 ? lerp(1, 0.46, c.q - 1) : 1, rho = this.rho * s, open = 1 - Math.min(1, c.q), out = [];
    for (let i = 0; i < N; i++) {
      const a = this.base + i * d, px = CX + Math.cos(a) * rho, py = CY + Math.sin(a) * rho;
      out.push({ kind: 'rod', w: 15, pts: [[CX + Math.cos(a) * (R + 6), CY + Math.sin(a) * (R + 6)], [px, py]] });
      out.push({ kind: 'arm', w: T, solid: c.ghost <= 0, pts: turn(arc(CX, CY, rho, a, a + d * 0.97), px, py, -1.35 * open), hinge: [px, py] });
    }
    return out;
  }
}

// ---- 2. Relay: claws on the rim pass the balls from one to the next -------------------------

class Relay extends Machine {
  constructor(recipe, S) {
    super(recipe);
    this.count = 3 + (recipe.seed % 2); this.start = [CX, CY]; this.active = 0; this.rho = 138;
    const base = this.count === 4 ? Math.PI / 4 : -Math.PI / 2;
    for (let i = 0; i < this.count; i++) {
      const a = base + (i * TAU) / this.count, d = R - this.rho - 4, cx = CX + Math.cos(a) * d, cy = CY + Math.sin(a) * d;
      this.chambers.push(new Chamber({
        a, cx, cy, room: 114, axis: a + Math.PI / 2, press: lens(0.56), inside: (x, y) => Math.hypot(x - cx, y - cy) < this.rho,
        aim: () => { const n = this.chambers[(i + this.hop) % this.count]; return { dir: Math.atan2(n.cy - cy, n.cx - cx), speed: 900 }; },
      }));
      this.gears.push([CX + Math.cos(a) * (R + 4), CY + Math.sin(a) * (R + 4), 33, 11, 0]);
    }
    this.hop = this.count === 4 ? S.rng.pick([1, 3]) : S.rng.pick([1, 2]);
  }
  update(S, dt) {
    const many = S.fill > 0.12; if (many) dt *= 1.2;
    this.chambers.forEach((c, i) => {
      const was = c.state; c.update(S, dt);
      if (was === 'crush' && c.state === 'reopen' && i === this.active) this.active = (i + this.hop) % this.count;
      if (c.state === 'open' && !S.halt && (many || i === this.active)) {
        const enough = c.share(S) > (S.n < 4 ? 0.99 : many ? 0.12 : 0.6);
        if (c.wait > (many ? 0.16 + i * 0.09 : 0.05) && (enough || c.wait > (S.n < 4 ? 1.4 : 0.6))) c.close(S);
      }
      this.gears[i][4] = c.q * 1.3 * (i % 2 ? 1 : -1);
    });
  }
  want(S, x, y, i) {
    const many = S.fill > 0.12, c = many ? this.chambers[i % this.count] : this.chambers[this.active];
    return c.state === 'open' ? go(x, y, c.cx, c.cy, 950, many ? 1.6 : 4.2) : null;
  }
  parts() {
    const out = [];
    for (const c of this.chambers) {
      // Two crescents hinged at the rim: closed they form a ring, crushed they cross.
      const px = CX + Math.cos(c.a) * (R + 2), py = CY + Math.sin(c.a) * (R + 2), rho = this.rho + 6;
      const th = c.q <= 1 ? 0.95 * (1 - c.q) : -0.62 * (c.q - 1);
      for (const s of [-1, 1]) out.push({ kind: 'arm', w: T, solid: c.ghost <= 0, pts: turn(arc(c.cx, c.cy, rho, c.a, c.a + s * Math.PI * 0.99), px, py, -s * th), hinge: [px, py] });
    }
    return out;
  }
}

// ---- 3. Scissors: two arms sweep round the circle and meet, pinching what is between them ------

class Scissors extends Machine {
  constructor(recipe, S) {
    super(recipe);
    this.meet = S.rng.range(0, TAU); this.lean = 0.3; this.u = 1; this.state = 'sweep'; this.hot = 0; this.ghost = 0; this.L = R * 0.8;
    this.start = [CX + Math.cos(this.meet + 0.9) * 230, CY + Math.sin(this.meet + 0.9) * 230];
    this.gears = [[CX, CY, 40, 12, 0]];
  }
  get heat() { return this.hot; }
  get parked() { return this.state === 'sweep' && this.u < 0.72 && this.u > 0.45; }
  get gaps() { return [(Math.PI + this.lean) * this.u, (Math.PI - this.lean) * this.u]; }
  between(x, y, slack = 0) {
    const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy); if (d > this.L + 8) return false;
    let a = Math.atan2(dy, dx) - this.meet; a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const [g1, g2] = this.gaps; return a > -g1 - slack && a < g2 + slack;
  }
  update(S, dt) {
    this.hot *= Math.exp(-5 * dt); this.ghost = Math.max(0, this.ghost - dt);
    if (this.state === 'sweep') {
      if (S.halt && this.parked) return;
      this.u -= dt / 0.72;
      let k = 0; for (let i = 0; i < S.n; i++) if (this.between(S.x[i], S.y[i])) k++;
      const wedge = (this.L * this.L * (this.gaps[0] + this.gaps[1])) / 2;
      const packed = (k * Math.PI * S.r * S.r) / Math.max(1, wedge) > 0.8;
      if ((this.u < 0.13 || (packed && this.u < 0.5)) && !S.halt) {
        const a = this.meet;
        this.batch = S.capture((x, y) => this.between(x, y, 0.05), CX + Math.cos(a) * 200, CY + Math.sin(a) * 200, 200);
        this.state = 'crush'; this.from = this.u; this.v = 0;
        S.sound('clank', this.batch ? 0.7 : 0.3, 1.05 - 0.2 * S.fill); if (this.batch) { S.sound('crunch', 0.6); for (const it of this.batch.items) { it.d = Math.hypot(it.x - CX, it.y - CY); let q = Math.atan2(it.y - CY, it.x - CX) - a; it.q = ((q + Math.PI) % TAU + TAU) % TAU - Math.PI; } }
      }
      if (this.u < 0.02) this.flip(S);
    } else {
      this.v += dt / 0.3; const v = clamp(this.v);
      this.u = lerp(this.from, 0.035, smooth(v)); this.hot = v;
      if (this.batch) {
        this.batch.heat = v; const f = this.u / this.from;
        for (const it of this.batch.items) { const a = this.meet + it.q * f; it.x = CX + Math.cos(a) * it.d; it.y = CY + Math.sin(a) * it.d; }
      }
      if (this.v >= 1) { if (this.batch) this.split(S); this.batch = null; this.flip(S); }
    }
    this.gears[0][4] = this.u * 2.4;
  }
  flip(S) { this.meet = (this.meet + Math.PI) % TAU; this.lean = S.rng.range(-0.55, 0.55); this.u = 1; this.state = 'sweep'; this.ghost = 0.1; }
  // Each ball splits to both sides of the blades, one new colour per side.
  split(S) {
    const { items } = this.batch, k = items.length, extra = S.room(k) - k, A = S.nextColor(items), B = S.nextColor(items), a = this.meet;
    S.batches.splice(S.batches.indexOf(this.batch), 1);
    items.forEach((it, i) => { for (const s of i < extra ? [-1, 1] : [i % 2 ? 1 : -1]) {
      const v = S.rng.range(420, 1050), off = s * S.rng.range(22, 34 + Math.min(90, k * 0.5));
      S.add(CX + Math.cos(a) * it.d - Math.sin(a) * off, CY + Math.sin(a) * it.d + Math.cos(a) * off, -Math.sin(a) * v * s, Math.cos(a) * v * s, s > 0 ? A : B);
    } });
    const m = items.reduce((n, it) => n + it.d, 0) / k; S.celebrate(CX + Math.cos(a) * m, CY + Math.sin(a) * m, k, A);
  }
  want(S, x, y) { const d = Math.hypot(x - CX, y - CY); return d > this.L * 0.86 ? go(x, y, CX, CY, 420, 2.2 * (1 - 0.7 * S.fill)) : null; }
  rest() { this.u = 0.6; }
  jam(S, u) { this.shiver = Math.sin(S.t * 43) * (0.006 + 0.02 * u); this.hot = u; }
  parts() {
    const [g1, g2] = this.gaps, out = [];
    for (const a of [this.meet - g1 + this.shiver, this.meet + g2 - this.shiver]) out.push({ kind: 'arm', w: T + 3, solid: this.ghost <= 0, pts: [[CX, CY], [CX + Math.cos(a) * this.L, CY + Math.sin(a) * this.L]], tip: true });
    return out;
  }
}

// ---- 4. Mill: two gears pull balls through the middle; every ball comes out as two ------------------

class Mill extends Machine {
  constructor(recipe, S) {
    super(recipe); this.r = 142; this.gap = 171; this.spin = 0; this.nip = []; this.hot = 0; this.start = [CX, CY - 330];
    this.tilt = S.rng.range(-0.35, 0.35); this.count = 0;
  }
  get heat() { return this.hot; }
  get parked() { return !this.nip.length; }
  local(x, y) { const c = Math.cos(-this.tilt), s = Math.sin(-this.tilt), dx = x - CX, dy = y - CY; return [dx * c - dy * s, dx * s + dy * c]; }
  world(x, y) { const c = Math.cos(this.tilt), s = Math.sin(this.tilt); return [CX + x * c - y * s, CY + x * s + y * c]; }
  update(S, dt) {
    this.hot *= Math.exp(-4 * dt); this.spin += dt * (2.2 + 2.4 * S.fill);
    if (!S.halt) {
      let took = 0;
      for (let i = S.n - 1; i >= 0 && took < 14; i--) {
        const [lx, ly] = this.local(S.x[i], S.y[i]);
        if (Math.abs(lx) < 62 && ly > -128 && ly < -10 && S.age[i] > 0.12) { this.nip.push({ x: S.x[i], y: S.y[i], lx, ly, c: S.color[i], s: S.size[i], a: 0, t: 0 }); S.remove(i); took++; }
      }
      if (took) { this.hot = Math.min(1, this.hot + 0.12 * took); S.sound('tick', 0.4, 0.7 + S.rng.f() * 0.4); }
    }
    for (const b of this.nip) { b.t += dt / 0.2; const u = clamp(b.t); [b.x, b.y] = this.world(b.lx * (1 - u) ** 2, lerp(b.ly, 78, u)); }
    // The colour slides through the rainbow as the mill turns.
    const out = this.nip.filter((b) => b.t >= 1); this.nip = this.nip.filter((b) => b.t < 1);
    S.batches = this.nip.length ? [{ items: this.nip, cx: CX, cy: CY, sx: 1, sy: 1, axis: 0, heat: 0.75 }] : [];
    if (out.length) {
      const c = Math.floor(S.recipe.firstColor + 3 + S.t * 2.1) % S.recipe.colors.length;
      const extra = S.room(out.length) - out.length;
      out.forEach((b, i) => { for (const s of i < extra ? [-1, 1] : [1]) {
        const [x, y] = this.world(s * S.rng.range(6, 20), 100 + S.rng.range(0, 26)), a = this.tilt + Math.PI / 2 - s * S.rng.range(0.05, 0.6), v = S.rng.range(700, 1150);
        S.add(x, y, Math.cos(a) * v, Math.sin(a) * v, c);
      } });
      this.count += out.length; const [x, y] = this.world(0, 105);
      S.burst(x, y, Math.min(6, out.length + 1), 520, { color: c });
      if (S.n < 60 || this.count > 22 + 60 * S.fill) { this.count = 0; S.tint = c; S.shock(x, y, { size: 150, color: c, width: 9 }); S.pulse = Math.max(S.pulse, 0.5); S.shake += 4; S.crushes++; S.sound('burst', 0.5, 1.2 - 0.3 * S.fill); S.sound('chime', 0.25, 2 ** ([0, 2, 4, 7, 9][S.crushes % 5] / 12)); }
      S.sound('pop', 0.35, 0.8 + S.rng.f() * 0.6);
    }
  }
  want(S, x, y) {
    const [lx, ly] = this.local(x, y), k = 4.2 * (1 - 0.55 * S.fill); let v;
    if (ly < -90 || (Math.abs(lx) < 120 && ly < -40)) v = go(lx, ly, 0, -70, 980, k);
    else { const d = Math.hypot(lx, ly) || 1, s = lx >= 0 ? 1 : -1, out = d < R * 0.78 ? 260 : -40; v = [(ly * s * 980 + lx * out) / d, (-lx * s * 980 + ly * out) / d, k]; }
    const c = Math.cos(this.tilt), q = Math.sin(this.tilt); return [v[0] * c - v[1] * q, v[0] * q + v[1] * c, v[2]];
  }
  jam(S, u) { this.shiver = Math.sin(S.t * 47) * (0.012 + 0.03 * u); this.hot = u; }
  get gears() { const a = this.spin + this.shiver, [x1, y1] = this.world(-this.gap, 0), [x2, y2] = this.world(this.gap, 0); return [[x1, y1, this.r, 18, a], [x2, y2, this.r, 18, -a + Math.PI / 18]]; }
  set gears(v) { /* the mill computes its own */ }
  colliders() { return this.gears.map(([x, y]) => ({ ax: x, ay: y, bx: x, by: y, r: this.r + 9 })); }
  parts() { return this.gears.map(([x, y]) => ({ kind: 'rod', w: 20, pts: [[x, y], [x + (x - CX) * 2.4, y + (y - CY) * 2.4]] })); }
}

// ---- 5. Rams: hydraulic presses from four sides, two at a time ---------------------------------------------

class Rams extends Machine {
  constructor(recipe, S) {
    super(recipe); this.tilt = S.rng.pick([0, Math.PI / 4, 0.3]); this.h = 150; this.lip = 92; this.active = 0; this.start = [CX, CY];
    for (let k = 0; k < 2; k++) {
      const a = this.tilt + (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
      this.chambers.push(new Chamber({
        a, cx: CX, cy: CY, room: 120, closeTime: 0.4, crushTime: 0.26, openTime: 0.34, axis: a, press: (d) => [1 - 0.74 * d, 1],
        inside: (x, y) => { const dx = x - CX, dy = y - CY; return Math.abs(dx * c + dy * s) < this.lip + 14 && Math.abs(-dx * s + dy * c) < this.h; },
        aim: () => ({ dir: null, speed: 850 }),
      }));
    }
  }
  update(S, dt) {
    this.chambers.forEach((c, i) => {
      const was = c.state; c.update(S, dt);
      if (was === 'crush' && c.state === 'reopen') this.active = 1 - i;
      if (was === 'reopen' && c.state === 'open') this.active = 1 - i;
    });
    const c = this.chambers[this.active], other = this.chambers[1 - this.active];
    if (c.state === 'open' && !S.halt && (other.state === 'open' || (other.state === 'reopen' && other.u > 0.35)) && c.wait > 0.12 + 0.35 * (c.slip || 0)) c.close(S);
  }
  want(S, x, y, i) { const c = this.chambers[this.active]; if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 260, 1.2); return c.state === 'open' || c.state === 'close' ? go(x, y, CX, CY, 520, 2.4 * (1 - 0.6 * S.fill)) : null; }
  jam(S, u) { super.jam(S, u); for (const c of this.chambers) c.q = this.shiver * 0.18; }
  parts() {
    const out = [];
    for (const c of this.chambers) for (const s of [1, -1]) {
      const X = c.q <= 1 ? lerp(R - 34, this.lip + 10, c.q) : lerp(this.lip + 10, 26, c.q - 1), a = c.a + (s < 0 ? Math.PI : 0);
      const w = (x, y) => [CX + Math.cos(a) * x - Math.sin(a) * y, CY + Math.sin(a) * x + Math.cos(a) * y], lip = X > 300 ? 20 : lerp(this.lip, 20, clamp((X - 160) / 140));
      out.push({ kind: 'rod', w: 34, pts: [w(X, 0), w(R + 330, 0)] });
      out.push({ kind: 'arm', w: T, solid: c.ghost <= 0, pts: [w(X - lip, -this.h), w(X, -this.h * 0.96), w(X, 0), w(X, this.h * 0.96), w(X - lip, this.h)] });
    }
    return out;
  }
}

// ---- 6. Crane: a claw on rails hunts for the biggest crowd, drops and snaps shut -------------------------------

class Crane extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rho = 150; this.start = [CX + 150, CY - 190]; this.x = CX - 160; this.y = CY + 170; this.lift = 1; this.trip = 0; this.fromPos = [this.x, this.y]; this.to = null;
    const inside = (x, y) => Math.hypot(x - this.x, y - this.y) < this.rho - 2;
    this.chambers = [new Chamber({ cx: this.x, cy: this.y, room: 122, inside, press: lens(0.66), closeTime: 0.2, crushTime: 0.28, openTime: 0.18, aim: (sim) => ({ dir: S.rng.range(0, TAU), speed: sim.fill > 0.3 ? 300 : 560 }) })];
    this.gears = [];
  }
  get parked() { return this.chambers[0].state === 'open' && this.lift < 0.02; }
  crowd(S) {
    const far = R - this.rho - 14; let best = null, score = -1;
    for (let k = 0; k < 26; k++) {
      const i = Math.floor(S.rng.f() * S.n); let x = S.x[i] + S.vx[i] * 0.25 - CX, y = S.y[i] + S.vy[i] * 0.25 - CY; const d = Math.hypot(x, y); if (d > far) { x *= far / d; y *= far / d; }
      let n = 0; for (let j = 0; j < S.n; j++) if ((S.x[j] - CX - x) ** 2 + (S.y[j] - CY - y) ** 2 < 19000) n++;
      n -= Math.max(0, 200 - Math.hypot(CX + x - this.x, CY + y - this.y)) * S.n * 0.0012; // prefer to move
      if (n > score) { score = n; best = [CX + x, CY + y]; }
    }
    return best;
  }
  update(S, dt) {
    const c = this.chambers[0]; c.update(S, dt);
    if (c.state === 'open') {
      if (!this.to) {
        if (S.halt && this.lift < 0.02) return;
        this.to = this.crowd(S); this.fromPos = [this.x, this.y]; this.trip = 0; S.sound('servo', 0.4, 1.3);
      }
      this.trip += dt / 0.46; const u = smooth(this.trip);
      this.x = lerp(this.fromPos[0], this.to[0], u); this.y = lerp(this.fromPos[1], this.to[1], u);
      this.lift = this.trip < 0.86 ? Math.min(1, this.lift + dt * 9) : 1 - smooth((this.trip - 0.86) / 0.14);
      if (this.trip >= 1) { this.lift = 0; this.to = null; c.cx = this.x; c.cy = this.y; if (!S.halt) { S.sound('thud', 0.4, 1.3); c.close(S); } }
    } else this.lift = 0;
  }
  want(S, x, y) {
    if (!this.to || S.fill > 0.45) return null;
    return go(x, y, this.to[0], this.to[1], 330, 1.5 * (1 - S.fill)); }
  rest() { this.lift = 0; }
  parts() {
    const c = this.chambers[0], { x, y } = this, up = 1 + 0.12 * this.lift, rho = (this.rho + 8) * up, d = c.q <= 1 ? 74 * (1 - c.q) : -0.66 * rho * (c.q - 1), solid = c.ghost <= 0 && this.lift < 0.25, out = [];
    out.push({ kind: 'rod', w: 17, under: true, pts: [[-40, y], [1120, y]] }, { kind: 'rod', w: 17, under: true, pts: [[x, CY - R - 330], [x, CY + R + 330]] });
    for (const s of [-1, 1]) out.push({ kind: 'arm', w: T * up, lift: this.lift, solid, pts: arc(x + s * d, y, rho, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : Math.PI * 1.5, 11) });
    return out;
  }
}

const KINDS = { bloom: Bloom, relay: Relay, scissors: Scissors, mill: Mill, rams: Rams, crane: Crane };
export const createMachine = (recipe, S) => new KINDS[recipe.machine](recipe, S);
