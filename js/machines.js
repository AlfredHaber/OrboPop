import { TAU, clamp, lerp, smooth, easeIn } from './util.js';
import { CX, CY, R, LAST_BITE } from './sim.js';

// Each machine catches the balls that are really inside it, crushes them, and
// lets twice as many out. Shared shape:
//   start         where the first ball waits
//   update(S,dt)  move, catch, crush, release
//   aimAt(S,i)    where a ball leaving the wall would like to go
//   want(S,x,y)   [vx, vy, strength] gentle current, only used for crowds
//   parts()       every arm, rod and plate; used for both drawing and collisions
//   gears         [x, y, radius, teeth, angle]
//   gravity       optional: how hard the balls fall during the round
//   teeth         optional: the wall is a big gear wheel with this many teeth
//   cog           optional: one oval gear, see Oval
//   rest          parked pose
//   strain(S,u)   trembling while it works against a full arena

const T = 27; // arm thickness
const arc = (x, y, r, a0, a1, n = 9) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
const turn = (pts, px, py, a) => { const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c]); };
const go = (x, y, tx, ty, speed, k) => { const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, v = speed * Math.min(1, d / 70); return [(dx / d) * v, (dy / d) * v, k]; };

// One catching chamber: open > closing > crushing > opening again.
// q is the pose: 0 open, 1 closed, 2 fully crushed. vents: the openings where the
// doubled balls come out, as [x, y, direction, speed].
// Two crossing crescents leave a lens between them.
const lens = (k) => (d) => [1 - k * d, Math.sqrt(1 - (k * d) ** 2)];

class Chamber {
  constructor(o) { Object.assign(this, { state: 'open', u: 0, q: 0, wait: 0, heat: 0, ghost: 0, closeTime: 0.27, crushTime: 0.3, openTime: 0.26 }, o); }
  close(S) { if (this.state !== 'open' || S.closing) return; this.state = 'close'; this.u = 0; this.final = S.bite(this.cx, this.cy); S.sound('m-up', 1, 0.95 + 0.2 * S.fill, (this.cx - CX) / 600, this.final ? 0.34 * LAST_BITE : this.closeTime / (S.rate || 1)); }
  update(S, dt) {
    // The last bite is slow and heavy: a third of it to close, the rest to crush.
    if (this.final) dt = (this.state === 'close' ? this.closeTime / 0.34 : this.crushTime / 0.66) / (60 * LAST_BITE);
    this.heat *= Math.exp(-5 * dt); this.ghost = Math.max(0, this.ghost - dt);
    if (this.state === 'open') { this.q = 0; this.wait += dt / S.slow; return; } // slow steel, but no longer breaks
    if (this.state === 'close') {
      this.u += dt / this.closeTime; this.q = smooth(this.u);
      if (this.u >= 1) {
        this.batch = S.capture(this.inside, this.cx, this.cy, this.room);
        this.u = 0; this.from = 1; this.state = this.batch ? 'crush' : 'reopen'; if (!this.batch && this.final) { this.final = false; S.last = null; }
        S.sound('m-hit', this.batch ? 1 : 0.5, 1.06 - 0.12 * S.fill, (this.cx - CX) / 600); S.shake += 4;
        if (this.batch) { this.batch.axis = this.axis || 0; const long = S.crush(this.batch, this.final); this.span = this.crushTime * (this.final ? 1 : long); }
        if (this.batch) S.sound('m-press', 0.6 + 0.4 * S.fill, 1.1 - 0.2 * S.fill, (this.cx - CX) / 600);
      }
      return;
    }
    if (this.state === 'crush') {
      this.u += (this.final ? dt : dt * S.calm) / this.span; const u = clamp(this.u), b = this.batch;
      this.q = 1 + S.given(b, u) + (this.final ? 0.03 * u * Math.sin(S.t * 90) : 0); this.heat = 0.35 + 0.65 * u;
      const [sx, sy] = this.press(Math.min(1, this.q - 1));
      Object.assign(b, { sx, sy, heat: u, cx: this.cx, cy: this.cy });
      S.feed(b, u, this.vents(S));
      if (this.u >= 1) { if (this.final) S.fuse = true; this.batch = null; this.state = 'reopen'; this.from = this.q; this.u = 0; this.ghost = 0.22; S.sound('m-down', 1, 1, (this.cx - CX) / 600); }
      return;
    }
    this.u += dt / this.openTime; this.q = this.from * (1 - smooth(this.u));
    if (this.u >= 1) { this.state = 'open'; this.wait = 0; this.q = 0; this.round = (this.round || 0) + 1; this.slip = S.rng.range(0.08, 0.6); }
  }
  // Snap when enough balls are about to be inside. The longer it waits, the
  // fewer it settles for, so every catch is a different size.
  ready(S, first = 0.55, patience = 0.9) {
    if (this.state !== 'open' || this.wait < 0.08) return false;
    if (S.phase === 'after') return this.wait > 0.12; // the arena is gone, it just goes on
    const lead = (this.closeTime * 0.85) / (S.rate || 1); let k = 0;
    for (let i = 0; i < S.n; i++) if (this.inside(S.x[i] + S.vx[i] * lead, S.y[i] + S.vy[i] * lead)) k++;
    if (S.teased) return this.wait > 2 || (this.wait > 0.3 && k === 0);
    return k >= Math.max(1, S.n * lerp(first * (1 - 0.6 * (this.slip || 0)), 0.03, clamp(this.wait / patience))) || this.wait > (S.n < 4 ? 1.7 : 1.3);
  }
  // The explosion took the balls away, the steel moves on.
  carryOn() { this.final = false; this.batch = null; if (this.state === 'crush') { this.state = 'reopen'; this.from = this.q; this.u = 0; } }
  share(S) { let n = 0; for (let i = 0; i < S.n; i++) if (this.inside(S.x[i], S.y[i])) n++; return n / Math.max(1, S.n); }
}

// Every round, some balls ignore the pull and stay outside.
const slips = (S, i, k, share) => S.n > 3 && (i * 0.618 + k * 0.37) % 1 < share;

// Two crescents hinged at one point: closed they form a ring, crushed they cross.
const pincer = (c, px, py, back, rho, wide = 0.95) => [-1, 1].map((s) => {
  const th = c.q <= 1 ? wide * (1 - c.q) : -0.62 * (c.q - 1);
  return { kind: 'arm', w: T, solid: c.ghost <= 0, pts: turn(arc(c.cx, c.cy, rho, back, back + s * Math.PI * 0.99), px, py, -s * th), hinge: [px, py] };
});

class Machine {
  // beyond: how far its rods go past the wall. A machine that stays has to hold on to something.
  constructor(recipe) { this.recipe = recipe; this.beyond = recipe.finish === 'works' ? 1500 : 6; this.gears = []; this.start = [CX, CY - 300]; this.chambers = []; this.shiver = 0; }
  get heat() { return Math.max(0, ...this.chambers.map((c) => c.heat)); }
  want() { return null; }
  aimAt() { return null; }
  rest() {}
  strain() {}
  // After the explosion, when the machine did not break. joints: everything that
  // moves, as [object, name, one full turn]. With them it glides back to where
  // the video began, so the end joins the beginning.
  carryOn() { this.shiver = 0; this.nip = []; for (const c of this.chambers) c.carryOn(); }
  get joints() { return this.chambers.map((c) => [c, 'q']); }
  goHome(to, u) {
    this.way0 ||= this.joints.map(([o, k, turn], i) => { let d = to[i] - o[k]; if (turn) d = ((d + turn / 2) % turn + turn) % turn - turn / 2; return [o[k], d]; });
    this.joints.forEach(([o, k], i) => { const [a, d] = this.way0[i]; o[k] = u >= 1 ? to[i] : a + d * smooth(u); });
    for (const c of this.chambers) c.heat *= 0.85; if ('hot' in this) this.hot *= 0.85; this.settle?.();
  }
  // Is this spot inside the part of the machine that holds these balls? (as it was when they were caught)
  holds(b, x, y) { return this.chambers.some((c) => c.batch === b && c.inside(x, y)); }
  colliders() {
    const out = [];
    for (const p of this.parts()) if (p.solid) for (let i = 1; i < p.pts.length; i++) out.push({ ax: p.pts[i - 1][0], ay: p.pts[i - 1][1], bx: p.pts[i][0], by: p.pts[i][1], r: p.w / 2 });
    return out;
  }
}

// ---- 1. Bloom: steel petals in the centre close like a flower, then burst open -----

class Bloom extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim;
    this.petals = 4 + (recipe.seed % 3); this.rho = 202; this.base = S.rng.range(0, TAU); this.start = [CX, CY - 330];
    const inside = (x, y) => Math.hypot(x - CX, y - CY) < this.rho - 4;
    this.chambers = [new Chamber({ cx: CX, cy: CY, room: 162, inside, press: (d) => [1 - 0.54 * d, 1 - 0.54 * d], vents: () => this.gaps() })];
  }
  // Between the petals.
  gaps() { const c = this.chambers[0], d = TAU / this.petals, r = this.rho * lerp(1, 0.46, clamp(c.q - 1)) + 26; return Array.from({ length: this.petals }, (_, i) => { const a = this.base + (i + 0.985) * d; return [CX + Math.cos(a) * r, CY + Math.sin(a) * r, a, 760]; }); }
  update(S, dt) {
    const c = this.chambers[0];
    this.base += dt * (c.state === 'open' ? 0.35 : 0.9);
    c.update(S, dt);
    if (c.ready(S, 0.55, 0.65)) c.close(S);
  }
  get joints() { return [...super.joints, [this, 'base', TAU / this.petals]]; }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) {
    const c = this.chambers[0];
    if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 200, 1);
    if (c.state === 'open') return go(x, y, CX, CY, 820, 3.4 * (1 - 0.6 * S.fill));
    return c.state === 'crush' && S.fill > 0.1 ? go(x, y, CX, CY, 260, 1) : null;
  }
  parts() {
    const c = this.chambers[0], N = this.petals, d = TAU / N, s = c.q > 1 ? lerp(1, 0.46, c.q - 1) : 1, rho = this.rho * s, open = 1 - Math.min(1, c.q), out = [];
    for (let i = 0; i < N; i++) {
      const a = this.base + i * d, px = CX + Math.cos(a) * rho, py = CY + Math.sin(a) * rho;
      const far = this.rim(a) + this.beyond; out.push({ kind: 'rod', w: 15, pts: [[CX + Math.cos(a) * far, CY + Math.sin(a) * far], [px, py]] });
      out.push({ kind: 'arm', w: T, solid: c.ghost <= 0, pts: turn(arc(CX, CY, rho, a, a + d * 0.97), px, py, -1.35 * open), hinge: [px, py] });
    }
    return out;
  }
}

// ---- 2. Relay: claws on the rim pass the balls from one to the next -------------------------

class Relay extends Machine {
  constructor(recipe, S) {
    super(recipe);
    this.count = { circle: 3 + (recipe.seed % 2), hex: 3, square: 4 }[S.shape.kind]; this.rim = S.shape.rim; this.start = [CX, CY]; this.active = 0; this.rho = S.shape.walls ? 172 : 138;
    const base = this.count === 4 ? Math.PI / 4 : -Math.PI / 2;
    for (let i = 0; i < this.count; i++) {
      const a = base + (i * TAU) / this.count, d = this.rim(a) - this.rho - 4, cx = CX + Math.cos(a) * d, cy = CY + Math.sin(a) * d;
      this.chambers.push(new Chamber({
        a, cx, cy, room: this.rho * 0.83, axis: a + Math.PI / 2, press: lens(0.56), inside: (x, y) => Math.hypot(x - cx, y - cy) < this.rho,
        vents: () => { const n = this.chambers[(i + this.hop) % this.count], x = cx - Math.cos(a) * (this.rho + 24), y = cy - Math.sin(a) * (this.rho + 24); return [[x, y, Math.atan2(n.cy - y, n.cx - x), 900]]; },
      }));
      this.gears.push([CX + Math.cos(a) * (this.rim(a) + 4), CY + Math.sin(a) * (this.rim(a) + 4), 33, 11, 0]);
    }
    this.hop = this.count === 4 ? S.rng.pick([1, 3]) : S.rng.pick([1, 2]);
  }
  update(S, dt) {
    const many = S.n > 28; if (many) dt *= 1.2;
    // Full: the claws finish what they hold, then all of them bite at once.
    if (S.ready && this.chambers.every((c) => c.state === 'open')) for (const c of this.chambers) c.close(S);
    this.chambers.forEach((c, i) => {
      const was = c.state; c.update(S, dt);
      if (was === 'crush' && c.state === 'reopen' && i === this.active) this.active = (i + this.hop) % this.count;
      if (c.state === 'open' && !S.brim && (many || i === this.active)) {
        if ((!many || c.wait > 0.16 + i * 0.07) && c.ready(S, many ? 0.16 : 0.55, many ? 0.5 : 0.8)) c.close(S);
      }
      this.gears[i][4] = c.q * 1.3 * (i % 2 ? 1 : -1);
    });
  }
  get joints() { return [...super.joints, ...this.gears.map((g) => [g, 4])]; }
  aimAt(S, i) { const c = this.chambers[S.n > 28 ? i % this.count : this.active]; return [c.cx, c.cy]; }
  want(S, x, y, i) {
    const many = S.n > 28, c = many ? this.chambers[i % this.count] : this.chambers[this.active];
    return c.state === 'open' ? go(x, y, c.cx, c.cy, 950, many ? 1.6 : 4.2) : null;
  }
  parts() {
    const far = this.beyond < 9 ? [] : this.chambers.map((c) => { const q = this.rim(c.a); return { kind: 'rod', w: 30, pts: [[CX + Math.cos(c.a) * (q + 8), CY + Math.sin(c.a) * (q + 8)], [CX + Math.cos(c.a) * (q + 1500), CY + Math.sin(c.a) * (q + 1500)]] }; });
    return far.concat(this.chambers.flatMap((c) => pincer(c, CX + Math.cos(c.a) * (this.rim(c.a) + 2), CY + Math.sin(c.a) * (this.rim(c.a) + 2), c.a, this.rho + 6)));
  }
}

// ---- 3. Scissors: two arms sweep round the circle and meet, pinching what is between them ------

class Scissors extends Machine {
  constructor(recipe, S) {
    super(recipe);
    this.meet = S.rng.range(0, TAU); this.lean = 0.3; this.u = 1; this.state = 'sweep'; this.hot = 0; this.ghost = 0; this.L = R * 0.87;
    this.start = [CX + Math.cos(this.meet + 0.9) * 230, CY + Math.sin(this.meet + 0.9) * 230];
    this.gears = [[CX, CY, 40, 12, 0]];
  }
  get heat() { return this.hot; }
  get gaps() { return [(Math.PI + this.lean) * this.u, (Math.PI - this.lean) * this.u]; }
  between(x, y, slack = 0) {
    const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy); if (d > this.L + 8) return false;
    let a = Math.atan2(dy, dx) - this.meet; a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const [g1, g2] = this.gaps; return a > -g1 - slack && a < g2 + slack;
  }
  update(S, dt) {
    this.hot *= Math.exp(-5 * dt); this.ghost = Math.max(0, this.ghost - dt);
    if (this.state === 'sweep' && S.closing) this.u = Math.min(1, this.u + dt / 0.5);
    else if (this.state === 'sweep') {
      this.u -= dt / 0.66;
      let k = 0; for (let i = 0; i < S.n; i++) if (this.between(S.x[i], S.y[i])) k++;
      const wedge = (this.L * this.L * (this.gaps[0] + this.gaps[1])) / 2;
      const packed = (k * Math.PI * S.r * S.r) / Math.max(1, wedge) > 0.8;
      if ((this.u < (S.n > 8 && !S.brim ? 0.25 : 0.13) || (packed && this.u < 0.6))) {
        const a = this.meet;
        this.batch = S.capture((x, y) => this.between(x, y, 0.05), CX + Math.cos(a) * 200, CY + Math.sin(a) * 200, 200);
        this.state = 'crush'; this.from = this.u; this.v = 0; this.final = !!this.batch && S.bite(CX + Math.cos(a) * 200, CY + Math.sin(a) * 200); this.span = 0.3; if (this.batch) { this.span *= S.crush(this.batch, this.final); this.second = S.nextColor(this.batch.items); }
        S.sound('m-hit', this.batch ? 1 : 0.4, 1.05 - 0.12 * S.fill); if (this.batch) { S.sound('m-press', 0.6 + 0.4 * S.fill, 1.1 - 0.2 * S.fill); for (const it of this.batch.items) { it.d = Math.hypot(it.x - CX, it.y - CY); let q = Math.atan2(it.y - CY, it.x - CX) - a; it.q = ((q + Math.PI) % TAU + TAU) % TAU - Math.PI; } }
      }
      if (this.u < 0.02) this.flip(S);
    } else {
      this.v += this.final ? 1 / (60 * LAST_BITE) : (dt * S.calm) / this.span; const v = clamp(this.v), going = !!this.batch;
      this.u = lerp(this.from, 0.035, going ? S.given(this.batch, v) : smooth(v)); this.hot = v;
      if (this.batch) {
        this.batch.heat = v; const f = this.u / this.from;
        for (const it of this.batch.items) { const a = this.meet + it.q * f; it.x = CX + Math.cos(a) * it.d; it.y = CY + Math.sin(a) * it.d; }
        const { color } = this.batch; S.feed(this.batch, v, (group, extra) => this.split(S, group, extra, color));
      }
      if (this.v >= 1) { if (this.final) S.fuse = true; if (going) S.sound('m-down', 0.8, 1.1); this.batch = null; this.flip(S); }
    }
    this.gears[0][4] = this.u * 2.4;
  }
  flip(S) { this.meet = (this.meet + Math.PI) % TAU; this.lean = S.rng.range(-0.55, 0.55); this.u = 1; this.state = 'sweep'; this.ghost = 0.1; S.sound('m-up', 0.8, 0.8); }
  carryOn() { this.shiver = 0; this.batch = null; this.final = false; if (this.state === 'crush') { this.from = this.u; this.v = 1; } }
  get joints() { return [[this, 'meet', TAU], [this, 'lean'], [this, 'u'], [this.gears[0], 4, TAU / 12]]; }
  // Each ball splits to both sides of the blades, one new colour per side.
  split(S, group, extra, color) {
    const [g1, g2] = this.gaps;
    group.forEach((it, i) => { for (const s of i < extra ? [-1, 1] : [i % 2 ? 1 : -1]) {
      const v = S.rng.range(420, 950), d = Math.max(70, it.d), a = this.meet + (s < 0 ? -g1 : g2) + (s * (20 + S.r + S.rng.range(0, Math.min(80, group.length)))) / d, [x, y] = S.shape.clamp(Math.cos(a) * d, Math.sin(a) * d, S.r);
      S.add(CX + x, CY + y, -Math.sin(a) * v * s, Math.cos(a) * v * s, s > 0 ? color : this.second);
    } });
  }
  aimAt() { return [CX + Math.cos(this.meet) * 220, CY + Math.sin(this.meet) * 220]; }
  want(S, x, y) { const d = Math.hypot(x - CX, y - CY); return d > this.L * 0.78 ? go(x, y, CX, CY, 620, 4.2 * (1 - 0.7 * S.fill)) : null; }
  rest() { this.u = 0.6; }
  strain(S, u) { this.shiver = Math.sin(S.t * 43) * 0.012 * u; }
  holds(b, x, y) { return this.between(x, y); }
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
    this.tilt = S.rng.range(-0.35, 0.35); this.count = 0; this.dir = 1; this.luck = 1.6;
  }
  get heat() { return this.hot; }
  local(x, y) { const c = Math.cos(-this.tilt), s = Math.sin(-this.tilt), dx = x - CX, dy = y - CY; return [dx * c - dy * s, dx * s + dy * c]; }
  world(x, y) { const c = Math.cos(this.tilt), s = Math.sin(this.tilt); return [CX + x * c - y * s, CY + x * s + y * c]; }
  // It keeps turning, just so fast that it ends in the position of the first picture.
  roll(S) { const T = S.wholeEnd; if (this.v === undefined) { const step = TAU / 6, way = this.dir * 4.4 * T; this.v = (Math.round((this.spin + way) / step) * step - this.spin) / T; this.spin0 = this.spin; } this.spin = this.spin0 + this.v * S.tau; }
  get joints() { return [[this, 'tilt', TAU]]; }
  update(S, dt) {
    this.hot *= Math.exp(-4 * dt); this.speed = lerp(this.speed ?? 1, this.dir, 0.12); if (S.phase === 'after') this.roll(S); else this.spin += this.speed * dt * (2.2 + 2.4 * S.fill + 5 * S.strength); S.bite();
    // Full: they squeeze in one by one. In the last moment a whole handful goes through at once.
    const most = S.closing ? 0 : !S.brim || S.strength > 0.6 ? 5 : 1, hold = S.strength > 0.6 && S.strength < 1;
    let near = 1e9, face = null;
    for (let i = 0; i < S.n; i++) { if (S.age[i] < 0.35) continue; const x = S.x[i] + S.vx[i] * 0.2 - CX, y = S.y[i] + S.vy[i] * 0.2 - CY, d = Math.hypot(x, y); if (d > 90 && d < near) { near = d; face = Math.atan2(y, x); } }
    if (face !== null) { let d = face + Math.PI / 2 - this.tilt; d = ((d + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2; const top = lerp(2.6, 0.25, clamp(S.fill / 0.12)); this.turning = lerp(this.turning || 0, clamp(d * 5, -top, top), 0.15); }
    else this.turning = (this.turning || 0) * 0.85;
    this.tilt += this.turning * dt;
    const waiting = [0, 0]; for (let i = 0; i < S.n; i++) { const [lx, ly] = this.local(S.x[i], S.y[i]); if (Math.abs(lx) < 80 && Math.abs(ly) < 190 && S.age[i] > 0.4) waiting[ly < 0 ? 0 : 1]++; }
    if (!this.nip.length && waiting[this.dir > 0 ? 1 : 0] > 1.6 * waiting[this.dir > 0 ? 0 : 1]) this.dir = -this.dir;
    let took = 0;
    for (let i = S.n - 1; i >= 0 && took < most; i--) {
      if (S.dead[i] || S.z[i] > 0) continue;
      const [lx, ly] = this.local(S.x[i], S.y[i]);
      if (Math.abs(lx) < 74 && ly * this.dir > -138 && ly * this.dir < -10 && S.age[i] > 0.12) { this.nip.push({ x: S.x[i], y: S.y[i], lx, ly, c: S.color[i], s: S.size[i], a: 0, t: 0 }); S.remove(i); took++; }
    }
    if (took) { this.hot = Math.min(1, this.hot + 0.12 * took); S.sound('knock', 0.6, 1.1 + S.rng.f() * 0.5); }
    for (const b of this.nip) { b.t += dt / 0.2; if (hold) b.t = Math.min(b.t, 0.6); else if (S.strength >= 1) b.t = 1; const u = clamp(b.t); [b.x, b.y] = this.world(b.lx * (1 - u) ** 2, lerp(b.ly, 78 * this.dir, u)); }
    // The colour slides through the rainbow as the mill turns.
    const out = this.nip.filter((b) => b.t >= 1); this.nip = this.nip.filter((b) => b.t < 1);
    S.batches = this.nip.length ? [{ items: this.nip, cx: CX, cy: CY, sx: 1, sy: 1, axis: 0, heat: 0.75 }] : [];
    if (out.length) {
      const c = Math.floor(S.recipe.firstColor + 3 + S.t * 2.1) % S.recipe.colors.length;
      const extra = S.room(out.length) - out.length;
      out.forEach((b, i) => { for (const s of i < extra ? [-1, 1] : [1]) {
        const [x, y] = this.world(s * S.rng.range(6, 20), (100 + S.rng.range(0, 26)) * this.dir), a = this.tilt + (Math.PI / 2 - s * S.rng.range(0.05, 0.6)) * this.dir, v = S.rng.range(700, 1150);
        S.add(x, y, Math.cos(a) * v, Math.sin(a) * v, c);
      } });
      if (S.strength >= 1) { S.fuse = true; S.boost = this.world(0, 105 * this.dir); }
      this.count += out.length; const [x, y] = this.world(0, 105 * this.dir);
      S.burst(x, y, Math.min(6, out.length + 1), 520, { color: c });
      if (S.n < 60 || this.count > 22 + 60 * S.fill) { this.count = 0; S.tint = c; S.shock(x, y, { size: 150, color: c, width: 9 }); S.pulse = Math.max(S.pulse, 0.5); S.shake += 4; S.crushes++; S.sound('m-press', 0.5, 1.25 - 0.3 * S.fill); S.sound('burst', 0.5, 1.2 - 0.3 * S.fill, 0, out.length); }
      else S.sound('pop', 0.45, 0.8 + S.rng.f() * 0.6);
    }
  }
  aimAt(S, i) { return this.world(0, this.local(S.x[i], S.y[i])[1] < 0 ? -70 : 70); }
  want(S, x, y) {
    const [lx, ry] = this.local(x, y), ly = ry * this.dir, k = 4.2 * (1 - 0.55 * S.fill); let v;
    if (ly < -90 || (Math.abs(lx) < 120 && ly < -40)) v = go(lx, ly, 0, -70, 1250, k);
    else { const d = Math.hypot(lx, ly) || 1, s = lx >= 0 ? 1 : -1, out = d < R * 0.78 ? 260 : -40; v = [(ly * s * 1200 + lx * out) / d, (-lx * s * 1200 + ly * out) / d, k]; }
    v[1] *= this.dir;
    const c = Math.cos(this.tilt), q = Math.sin(this.tilt); return [v[0] * c - v[1] * q, v[0] * q + v[1] * c, v[2]];
  }
  strain(S, u) { this.shiver = Math.sin(S.t * 47) * 0.02 * u; this.hot = Math.max(this.hot, u); }
  get gears() { const a = this.spin + this.shiver, [x1, y1] = this.world(-this.gap, 0), [x2, y2] = this.world(this.gap, 0); return [[x1, y1, this.r, 18, a], [x2, y2, this.r, 18, -a + Math.PI / 18]]; }
  set gears(v) { /* the mill computes its own */ }
  colliders() { return this.gears.map(([x, y]) => ({ ax: x, ay: y, bx: x, by: y, r: this.r + 9 })); }
  parts() { return this.gears.map(([x, y]) => ({ kind: 'rod', w: 20, pts: [[x, y], [x + (x - CX) * (this.beyond > 9 ? 9 : 2.4), y + (y - CY) * (this.beyond > 9 ? 9 : 2.4)]] })); }
}

// ---- 5. Rams: hydraulic presses from four sides, two at a time ---------------------------------------------

class Rams extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim; this.tilt = S.shape.kind === 'circle' ? S.rng.pick([0, Math.PI / 4, 0.3]) : 0; this.h = 150; this.lip = 92; this.active = 0; this.gap = S.shape.walls ? 13 : 17; this.start = [CX, CY];
    for (let k = 0; k < 2; k++) {
      const a = this.tilt + (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
      this.chambers.push(new Chamber({
        a, cx: CX, cy: CY, room: 120, closeTime: 0.4, crushTime: 0.26, openTime: 0.34, axis: a, press: (d) => [1 - 0.74 * d, 1],
        inside: (x, y) => { const dx = x - CX, dy = y - CY; return Math.abs(dx * c + dy * s) < this.lip + 14 && Math.abs(-dx * s + dy * c) < this.h; },
        vents: () => [1, -1].map((v) => [CX - s * v * (this.h + 22), CY + c * v * (this.h + 22), a + (v * Math.PI) / 2, 720]),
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
    if (c.state === 'open' && (other.state === 'open' || (other.state === 'reopen' && other.u > 0.35)) && c.wait > 0.12 + 0.35 * (c.slip || 0)) c.close(S);
  }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) { const c = this.chambers[this.active]; if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 260, 1.2); return c.state === 'open' || c.state === 'close' ? go(x, y, CX, CY, 520, 2.4 * (1 - 0.6 * S.fill)) : null; }
  parts() {
    const out = [];
    for (const c of this.chambers) for (const s of [1, -1]) {
      const a = c.a + (s < 0 ? Math.PI : 0), X = c.q <= 1 ? lerp(this.rim(a) - this.gap, this.lip + 10, c.q) : lerp(this.lip + 10, 26, c.q - 1);
      const w = (x, y) => [CX + Math.cos(a) * x - Math.sin(a) * y, CY + Math.sin(a) * x + Math.cos(a) * y], lip = X > 300 ? 20 : lerp(this.lip, 20, clamp((X - 160) / 140));
      out.push({ kind: 'rod', w: 34, pts: [w(X, 0), w(R + Math.max(330, this.beyond), 0)] });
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
    this.chambers = [new Chamber({ cx: this.x, cy: this.y, room: 122, inside, press: lens(0.66), closeTime: 0.2, crushTime: 0.28, openTime: 0.18, vents: (sim) => [-1, 1].map((v) => [this.x, this.y + v * (this.rho + 26), (v * Math.PI) / 2, sim.fill > 0.3 ? 420 : 600]) })];
    this.gears = [];
  }
  // Where ball i will be, counting its next bounce off the walls.
  lead(S, i, sec) {
    let x = S.x[i] - CX, y = S.y[i] - CY, vx = S.vx[i], vy = S.vy[i];
    for (let k = 0; k < 8; k++) {
      x += (vx * sec) / 8; y += (vy * sec) / 8; const [u, v] = S.shape.clamp(x, y, S.r), ex = x - u, ey = y - v, e = Math.hypot(ex, ey);
      if (e > 0.01) { const nx = ex / e, ny = ey / e, vn = vx * nx + vy * ny; if (vn > 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; } x = u; y = v; }
    }
    return S.shape.clamp(x, y, this.rho + 14);
  }
  crowd(S) {
    let best = null, score = -1;
    for (let k = 0; k < 26; k++) {
      const i = Math.floor(S.rng.f() * S.n); const [x, y] = this.lead(S, i, 0.55);
      let n = 0; for (let j = 0; j < S.n; j++) if ((S.x[j] - CX - x) ** 2 + (S.y[j] - CY - y) ** 2 < 19000) n++;
      n -= Math.max(0, 200 - Math.hypot(CX + x - this.x, CY + y - this.y)) * S.n * 0.0012; // prefer to move
      if (n > score) { score = n; best = i; }
    }
    return best;
  }
  update(S, dt) {
    const c = this.chambers[0]; c.update(S, dt);
    if (c.state === 'open' && S.closing) return;
    if (c.state === 'open') {
      if (!this.to) {
        this.prey = this.crowd(S); this.fromPos = [this.x, this.y]; this.trip = 0; S.sound('m-turn', 1, 1.1);
      }
      this.trip += dt / 0.46; const u = smooth(this.trip), [px, py] = this.lead(S, Math.min(this.prey, S.n - 1), (Math.max(0, 1 - this.trip) * 0.46 + 0.17) / (S.rate || 1));
      this.to = [CX + px, CY + py];
      if (S.teased) { const a = S.recipe.moves[120 + (c.round || 0) % 40] * Math.PI, [u, v] = S.shape.clamp(px + Math.cos(a) * 215, py + Math.sin(a) * 215, this.rho + 14); this.to = [CX + u, CY + v]; } // just next to it
      this.x = lerp(this.fromPos[0], this.to[0], u); this.y = lerp(this.fromPos[1], this.to[1], u);
      this.lift = this.trip < 0.86 ? Math.min(1, this.lift + dt * 9) : 1 - smooth((this.trip - 0.86) / 0.14);
      if (this.trip >= 1) { this.lift = 0; this.to = null; c.cx = this.x; c.cy = this.y; S.sound('m-thud', 0.7, 1.3); c.close(S); }
    } else this.lift = 0;
  }
  get joints() { return [...super.joints, [this, 'x'], [this, 'y'], [this, 'lift']]; }
  want(S, x, y) {
    if (!this.to || S.fill > 0.45) return null;
    return go(x, y, this.to[0], this.to[1], 330, 1.5 * (1 - S.fill)); }
  rest() { this.lift = 0; }
  parts() {
    const c = this.chambers[0], { x, y } = this, up = 1 + 0.12 * this.lift, rho = (this.rho + 8) * up, d = c.q <= 1 ? 74 * (1 - c.q) : -0.66 * rho * (c.q - 1), solid = c.ghost <= 0 && this.lift < 0.25, out = [];
    out.push({ kind: 'rod', w: 17, under: true, pts: [[-40, y], [1120, y]] }, { kind: 'rod', w: 17, under: true, pts: [[x, CY - R - Math.max(330, this.beyond)], [x, CY + R + Math.max(330, this.beyond)]] });
    for (const s of [-1, 1]) out.push({ kind: 'arm', w: T * up, lift: this.lift, solid, pts: arc(x + s * d, y, rho, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : Math.PI * 1.5, 11) });
    return out;
  }
}

// ---- 7. Jaws: two giant curved plates turn round the arena and bite from both sides ----------------------------

class Jaws extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim; this.a = S.rng.range(0, Math.PI); this.start = [CX, CY]; this.rho = 420; this.half = 0.74; this.from = this.a; this.next = this.a; this.turn = 1; this.way = S.rng.sign();
    this.flat = this.rho * Math.cos(this.half); this.belly = this.rho - this.flat;
    const inside = (x, y) => { const [u, v] = this.local(x, y); return Math.abs(v) < this.rho * Math.sin(this.half) - 6 && Math.abs(u) < Math.sqrt(this.rho ** 2 - v * v) - this.flat + 4; };
    this.chambers = [new Chamber({ cx: CX, cy: CY, room: 165, inside, closeTime: 0.42, crushTime: 0.3, openTime: 0.34, press: (d) => [1 - 0.62 * d, 1 - 0.16 * d], vents: () => [-1, 1].map((v) => { const a = this.a + (v * Math.PI) / 2, r = this.rho * Math.sin(this.half) - 6; return [CX + Math.cos(a) * r, CY + Math.sin(a) * r, a, 760]; }) })];
  }
  local(x, y) { const c = Math.cos(this.a), s = Math.sin(this.a), dx = x - CX, dy = y - CY; return [dx * c + dy * s, -dx * s + dy * c]; }
  update(S, dt) {
    const c = this.chambers[0], was = c.state; c.update(S, dt);
    if (was === 'crush' && c.state === 'reopen') { this.from = this.a; this.next = this.a + this.way * S.rng.range(0.6, 1.5); this.turn = 0; S.sound('m-turn', 0.8, 0.8); }
    if (this.turn < 1) { this.turn = Math.min(1, this.turn + dt / 0.55); this.a = lerp(this.from, this.next, smooth(this.turn)); c.axis = this.a; }
    c.axis = this.a;
    if (c.state === 'open' && this.turn >= 1 && c.wait > 0.1 + 0.45 * (c.slip || 0)) c.close(S);
  }
  get joints() { return [...super.joints, [this, 'a', Math.PI]]; }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) { const c = this.chambers[0]; if (slips(S, i, c.round, c.slip)) return null; return c.state === 'open' || c.state === 'close' ? go(x, y, CX, CY, 420, 1.8 * (1 - 0.6 * S.fill)) : null; }
  parts() {
    const c = this.chambers[0], d = c.q <= 1 ? 285 * (1 - c.q) : -this.belly * 0.62 * (c.q - 1), out = [];
    for (const s of [0, Math.PI]) {
      const a = this.a + s, ox = CX + Math.cos(a) * (d - this.flat), oy = CY + Math.sin(a) * (d - this.flat), tip = d - this.flat + this.rho;
      out.push({ kind: 'rod', w: 30, pts: [[CX + Math.cos(a) * tip, CY + Math.sin(a) * tip], [CX + Math.cos(a) * (this.rim(a) + this.beyond), CY + Math.sin(a) * (this.rim(a) + this.beyond)]] });
      out.push({ kind: 'arm', w: T + 4, solid: c.ghost <= 0, pts: arc(ox, oy, this.rho, a - this.half, a + this.half, 12) });
    }
    return out;
  }
}

// ---- 8. Carousel: three claws swing round a hub and all snap at once, each with its own catch --------------------

class Carousel extends Machine {
  constructor(recipe, S) {
    super(recipe); this.base = S.rng.range(0, TAU); this.D = 256; this.rho = 126; this.from = this.base; this.start = [CX + Math.cos(this.base + 1.05) * 300, CY + Math.sin(this.base + 1.05) * 300];
    this.next = this.base; this.turn = 1; this.lift = 0; this.gears = [[CX, CY, 108, 16, 0]];
    for (let i = 0; i < 3; i++) { const c = new Chamber({ i, room: 104, closeTime: 0.22, press: lens(0.56), vents: () => [[CX + Math.cos(c.a) * (this.D + this.rho + 8), CY + Math.sin(c.a) * (this.D + this.rho + 8), c.a, 700]] }); c.inside = (x, y) => Math.hypot(x - c.cx, y - c.cy) < this.rho; this.chambers.push(c); }
    this.place();
  }
  place() { for (const c of this.chambers) { c.a = this.base + (c.i * TAU) / 3; c.cx = CX + Math.cos(c.a) * this.D; c.cy = CY + Math.sin(c.a) * this.D; c.axis = c.a + Math.PI / 2; } }
  update(S, dt) {
    for (const c of this.chambers) c.update(S, dt);
    this.gears[0][4] = -this.base * 2;
    if (S.closing || !this.chambers.every((c) => c.state === 'open')) { this.lift = 0; return; }
    if (this.turn >= 1) {
      this.from = this.base; this.next = this.hunt(S); this.turn = 0; S.sound('m-turn', 1, 1.05);
    }
    this.turn = Math.min(1, this.turn + dt / 0.5); this.base = lerp(this.from, this.next, smooth(this.turn)); this.place();
    this.lift = this.turn < 0.84 ? Math.min(1, this.lift + dt * 9) : 1 - smooth((this.turn - 0.84) / 0.16);
    if (this.turn >= 1) { this.lift = 0; S.sound('m-thud', 0.7, 1.1); S.shake += 3; for (const c of this.chambers) c.close(S); }
  }
  get joints() { return [...super.joints, [this, 'base', TAU / 3], [this, 'lift'], [this.gears[0], 4, TAU / 16]]; }
  settle() { this.place(); }
  // Tries a few angles and picks the one with the most balls under the claws.
  hunt(S) {
    const lead = 0.62 / (S.rate || 1), way = S.rng.sign(); let best = this.base + way, score = -1;
    const pts = []; for (let i = 0; i < S.n; i++) { const x = S.x[i] - CX + S.vx[i] * lead, y = S.y[i] - CY + S.vy[i] * lead; pts.push(S.n > 90 ? [S.x[i] - CX, S.y[i] - CY] : S.shape.clamp(x, y, 20)); }
    for (let k = 0; k < 9; k++) {
      const b = this.base + way * (0.35 + k * 0.17); let n = 0;
      for (let q = 0; q < 3; q++) { const a = b + (q * TAU) / 3, x = Math.cos(a) * this.D, y = Math.sin(a) * this.D; for (const p of pts) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < (this.rho * 0.9) ** 2) n++; }
      if (n > score) { score = n; best = b; }
    }
    return best;
  }
  aimAt(S, i) { let best = null, m = 1e9; for (const c of this.chambers) { const d = Math.abs(Math.hypot(c.cx - S.x[i], c.cy - S.y[i]) - 420); if (d < m) { m = d; best = c; } } return [best.cx, best.cy]; }
  want(S, x, y, i) { const c = this.chambers[i % 3]; return c.state === 'open' ? go(x, y, c.cx, c.cy, 620, 1.7) : null; }
  parts() {
    return this.chambers.flatMap((c) => {
      const h = this.D - this.rho - 6, px = CX + Math.cos(c.a) * h, py = CY + Math.sin(c.a) * h;
      const claws = pincer(c, px, py, c.a + Math.PI, this.rho + 6, 0.62).map((p) => ({ ...p, lift: this.lift, w: p.w * (1 + 0.12 * this.lift), solid: p.solid && this.lift < 0.25 }));
      return [{ kind: 'rod', w: 26, pts: [[CX, CY], [px, py]] }, ...claws];
    });
  }
  colliders() { return [{ ax: CX, ay: CY, bx: CX, by: CY, r: 116 }, ...super.colliders()]; }
}

// ---- 9. Star press: steel wedges shoot in from every side and close into one solid block -----------------------------

class Star extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim; this.round = S.shape.kind === 'circle';
    this.count = { circle: 5, hex: 6, square: 4 }[S.shape.kind]; this.D = { circle: 172, hex: 176, square: 158 }[S.shape.kind];
    this.half = this.D * Math.tan(Math.PI / this.count) - 3;
    this.base = this.round ? -Math.PI / 2 + S.rng.pick([0, Math.PI / 5]) : 0;
    // Parked, the backs of the wedges almost touch the wall.
    this.out = (this.round ? Math.sqrt(464 ** 2 - this.half ** 2) : this.rim(0) - 9) - this.D; this.near = 104;
    this.from = this.next = this.base; this.turn = 1; this.way = S.rng.sign(); this.start = [CX, CY];
    this.chambers = [new Chamber({ cx: CX, cy: CY, room: 150, closeTime: 0.36, crushTime: 0.24, openTime: 0.36, inside: (x, y) => Math.hypot(x - CX, y - CY) < this.D + (S.shape.kind === 'square' ? 150 : 92),
      press: (d) => [1 - 0.72 * d, 1 - 0.72 * d], vents: () => this.gaps() })];
  }
  // Behind the edges where two wedges meet.
  gaps() { const d = TAU / this.count; return this.wedges().map(({ a, s }) => { const q = a + d / 2, r = (s + this.D * 0.9) / Math.cos(d / 2); return [CX + Math.cos(q) * r, CY + Math.sin(q) * r, q, 620]; }); }
  update(S, dt) {
    const c = this.chambers[0], was = c.state; c.update(S, dt);
    if (was === 'crush' && c.state === 'reopen') { S.shake += 5; S.sound('m-thud', 0.8, 0.9); }
    // On a round wall the whole press turns while it opens.
    if (this.round && was === 'crush' && c.state === 'reopen') { this.from = this.base; this.next = this.base + this.way * S.rng.range(0.35, 0.9); this.turn = 0; S.sound('m-turn', 0.7, 0.8); }
    if (this.turn < 1) { this.turn = Math.min(1, this.turn + dt / 0.42); this.base = lerp(this.from, this.next, smooth(this.turn)); }
    if (this.turn >= 1 && c.ready(S, 0.5, 0.6)) c.close(S);
  }
  get joints() { return [...super.joints, [this, 'base', TAU / this.count]]; }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) {
    const c = this.chambers[0]; if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 220, 1);
    return c.state === 'open' || c.state === 'close' ? go(x, y, CX, CY, this.count === 4 ? 860 : 560, (this.count === 4 ? 4 : 2.6) * (1 - 0.6 * S.fill)) : null;
  }
  wedges() {
    const c = this.chambers[0], s = c.q <= 1 ? lerp(this.out, this.near, c.q) : lerp(this.near, 3, Math.min(1, (c.q - 1) / 0.62));
    return Array.from({ length: this.count }, (_, i) => {
      const a = this.base + (i * TAU) / this.count, ca = Math.cos(a), sa = Math.sin(a), at = (x, y) => [CX + ca * x - sa * y, CY + sa * x + ca * y];
      return { a, at, s, solid: c.ghost <= 0 };
    });
  }
  parts() {
    const { D, half } = this, out = [];
    for (const { a, at, s, solid } of this.wedges()) {
      const rim = this.rim(a);
      out.push({ kind: 'rod', w: 30, pts: [at(s + D - 6, 0), at(rim + 60, 0)] }, { kind: 'rod', w: 74, pts: [at(rim + 30, 0), at(rim + 760, 0)] }, { kind: 'rod', w: 92, pts: [at(rim + 30, 0), at(rim + 66, 0)] });
      out.push({ kind: 'plate', w: T, solid, pts: [at(s, 0), at(s + D, -half), at(s + D, half)], bolts: [at(s + D * 0.82, -half * 0.62), at(s + D * 0.82, half * 0.62), at(s + D * 0.42, 0)] });
    }
    return out;
  }
  // Each wedge as a rounded triangle with a filled middle.
  colliders() {
    const { D, half } = this, side = Math.hypot(D, half), ri = (D * half) / (half + side), mid = D - ri, r = 13, k = (ri - r) / ri, out = [];
    for (const { at, s, solid } of this.wedges()) {
      if (!solid) continue;
      const [p, q, w] = [[0, 0], [D, -half], [D, half]].map(([x, y]) => at(s + mid + (x - mid) * k, y * k)), m = at(s + mid, 0);
      for (const [u, v, g] of [[p, q, r], [q, w, r], [w, p, r], [m, m, ri - 6]]) out.push({ ax: u[0], ay: u[1], bx: v[0], by: v[1], r: g });
    }
    return out;
  }
}

// ---- 10. Rolling gears: a train of gears rolls round inside one giant gear. The balls fall and pile up -----------------

const RING_TEETH = 80;

class Roller extends Machine {
  constructor(recipe, S) {
    super(recipe); this.gravity = 1150; this.teeth = RING_TEETH; this.pace = 1.7; this.handful = 6; this.dir = S.rng.sign(); this.th = Math.PI / 2 - this.dir * S.rng.range(2.3, 2.7); this.hot = 0; this.nip = []; this.count = 0; this.start = [CX, CY - 60]; this.home = this.th;
    const pitch = R + 10, unit = pitch / RING_TEETH; let off = 0, last = null;
    this.train = [22, 17, 13, 10].map((z) => {
      const r = z * unit, d = pitch - r;
      if (last) off += Math.acos(clamp((d * d + last.d * last.d - (r + last.r + 30) ** 2) / (2 * d * last.d), -1, 1));
      last = { z, r, d, off }; return last;
    });
  }
  get heat() { return this.hot; }
  get joints() { return []; }
  // After the explosion it rolls on, just so fast that it ends where the video began.
  roll(S) { const T = S.wholeEnd; if (this.v === undefined) { let d = ((this.dir * (this.home - this.th)) % TAU + TAU) % TAU; if (d < 1.7 * T - Math.PI) d += TAU; this.v = d / T; this.th0 = this.th; } this.th = this.th0 + this.dir * this.v * S.tau; }
  // Rolling without slipping: the teeth always fit into the teeth of the wall.
  place(g) { const a = this.th - this.dir * g.off; return [CX + Math.cos(a) * g.d, CY + Math.sin(a) * g.d, (-a * (RING_TEETH - g.z)) / g.z + Math.PI / g.z, a]; }
  update(S, dt) {
    this.hot *= Math.exp(-4 * dt); this.speed = lerp(this.speed ?? this.pace, this.pace - 0.25 + 1.1 * S.strength, 0.05); if (S.phase === 'after') this.roll(S); else this.th += this.dir * this.speed * dt;
    const b = S.r, out = [], most = S.closing ? 0 : !S.brim || S.strength > 0.6 ? this.handful : 1; if (S.brim && S.t - S.brim > 0.95) S.bite(); // the pile needs a moment to rise to the top
    this.train.forEach((g, k) => {
      const [x] = this.place(g); let took = 0;
      // Pinched: touching the gear and the wall at the same time.
      for (let i = S.n - 1; i >= 0 && took < most; i--) {
        if (S.age[i] < 0.3 || S.dead[i] || S.z[i] > 0) continue;
        const q = S.first ? S.rad[i] : b; if (this.gapTo(g, S.x[i], S.y[i]) > q + 5) continue;
        const px = S.x[i] - CX, py = S.y[i] - CY, d = Math.hypot(px, py); if (d < R - q * 2.3) continue;
        this.nip.push({ x: S.x[i], y: S.y[i], ux: px / d, uy: py / d, d, k, c: S.color[i], s: S.size[i], a: 0, t: 0 }); S.remove(i); took++;
      }
      if (took) { this.hot = Math.min(1, this.hot + 0.1 * took); S.sound('m-grind', 0.45 + 0.06 * took, 1.5 - 0.4 * S.fill + S.rng.f() * 0.3, (x - CX) / 600); S.shake += 1.5; }
    });
    // A ball that sinks into the notch between two gears is thrown out by their teeth.
    if (this.train.length > 1 && S.fill < 0.3) for (let i = 0; i < S.n; i++) {
      let touch = 0; for (const g of this.train) { const [x, y] = this.place(g); if (Math.hypot(S.x[i] - x, S.y[i] - y) < g.r + 34 + b) touch++; }
      const px = CX - S.x[i], py = CY - S.y[i], d = Math.hypot(px, py); if (touch < 2 || d > R - b * 2.3 || d < 1) continue;
      const q = S.rng.range(-0.5, 0.5), v = S.rng.range(520, 760), ux = px / d, uy = py / d;
      // On top of the speed at which the gears themselves travel, or they would catch it again.
      const w = this.dir * this.speed * (S.rate || 1) * d; S.vx[i] = (ux * Math.cos(q) - uy * Math.sin(q)) * v + uy * w; S.vy[i] = (uy * Math.cos(q) + ux * Math.sin(q)) * v - ux * w; if (S.n < 30) { S.sound('knock', 0.6, 0.8); S.burst(S.x[i], S.y[i], 4, 380, { color: -1, size: 4 }); }
    }
    // The gear rolls over them; when it has passed there are two of each.
    for (const it of this.nip) {
      const g = this.train[it.k], [, , , a] = this.place(g); it.t += dt; it.d += (R - 7 - it.d) * 0.3; it.x = CX + it.ux * it.d; it.y = CY + it.uy * it.d;
      const px = CX + it.ux * (R - 1.4 * b), py = CY + it.uy * (R - 1.4 * b), past = (Math.cos(a) * it.uy - Math.sin(a) * it.ux) * this.dir < 0;
      it.out = past && it.t > 0.08 && this.gapTo(g, px, py) > b + 2;
      if (S.strength > 0.7) it.out = S.strength >= 1; // held in the teeth, then all at once
      if (it.out) out.push(it);
    }
    this.nip = this.nip.filter((it) => !it.out);
    S.batches = this.nip.length ? [{ items: this.nip, cx: CX, cy: CY, sx: 1, sy: 1, axis: 0, heat: 0.7 }] : [];
    if (out.length) {
      const len = S.recipe.colors.length, c = Math.floor(S.recipe.firstColor + 3 + S.t * 1.7 + out[0].k * 3) % len, extra = S.room(out.length) - out.length;
      out.forEach((it, i) => { for (const s of i < extra ? [-1, 1] : [1]) {
        const v = S.rng.range(420, 900), q = s * S.rng.range(0.15, 0.75), nx = -it.ux * Math.cos(q) + it.uy * Math.sin(q), ny = -it.uy * Math.cos(q) - it.ux * Math.sin(q);
        S.add(CX + it.ux * (R - 1.4 * b) - it.uy * s * b * 0.9, CY + it.uy * (R - 1.4 * b) + it.ux * s * b * 0.9, nx * v, ny * v, c);
      } });
      if (this.rings) for (const q of out) S.pop(CX + q.ux * (R - b), CY + q.uy * (R - b), 1.7 * b, q.c);
      const it = out[0], x = CX + it.ux * R, y = CY + it.uy * R; this.count += out.length; if (S.strength >= 1) { S.fuse = true; S.boost = [x, y]; }
      S.burst(x, y, Math.min(8, out.length + 2), 620, { color: c });
      if (S.n < 60 || this.count > 20 + 70 * S.fill) { this.count = 0; S.tint = c; S.shock(x, y, { size: 150, color: c, width: 9 }); S.pulse = Math.max(S.pulse, 0.5); S.shake += 4; S.crushes++; S.sound('m-press', 0.5, 1.2 - 0.3 * S.fill, it.ux * 0.7); S.sound('burst', 0.5, 1.25 - 0.35 * S.fill, it.ux * 0.7, out.length); }
      else S.sound('pop', 0.35, 0.8 + S.rng.f() * 0.6, it.ux * 0.7);
    }
  }
  // How far a spot is from the tips of the teeth.
  gapTo(g, X, Y) { const [x, y] = this.place(g); return Math.hypot(X - x, Y - y) - g.r - 10; }
  strain(S, u) { this.shiver = Math.sin(S.t * 47) * 0.004 * u; this.hot = Math.max(this.hot, u); }
  get gears() { this.th += this.shiver; const out = this.train.map((g) => { const [x, y, a] = this.place(g); return [x, y, g.r, g.z, a, 10]; }); this.th -= this.shiver; return out; }
  set gears(v) { /* the train computes its own */ }
  colliders() { return this.train.map((g) => { const [x, y] = this.place(g); return { ax: x, ay: y, bx: x, by: y, r: g.r + 9 }; }); }
  parts() { const p = this.train.map((g) => this.place(g)); return [{ kind: 'rod', w: 20, pts: p.map(([x, y]) => [x, y]) }]; }
}

// ---- 11. Oval gear: one oval gear rolls round inside a ring of teeth and squashes whatever lies in its way ------------

// The ring has three times the teeth of the gear, so after one lap everything is
// back where it was and the video can loop.
const OVAL = { ring: 66, teeth: 22, tall: 14, out: 16, points: 1440 };
// The oval, measured along its edge: that is what makes it roll without slipping.
let oval;
const makeOval = () => {
  const { points: n, ring, teeth } = OVAL, pitch = R + OVAL.out, len = [0]; let A = 1.5, B = 1;
  for (let i = 1; i <= n; i++) { const p = (k) => [A * Math.cos((k / n) * TAU), B * Math.sin((k / n) * TAU)], [a, b] = p(i - 1), [c, d] = p(i); len.push(len[i - 1] + Math.hypot(c - a, d - b)); }
  const whole = (TAU * pitch * teeth) / ring, k = whole / len[n]; A *= k; B *= k;
  // The spot at distance s along the edge, and the direction it faces.
  const at = (s) => {
    const want = (((s % whole) + whole) % whole) / k; let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= want) lo = m; else hi = m; }
    const u = ((lo + (want - len[lo]) / (len[hi] - len[lo])) / n) * TAU; return [A * Math.cos(u), B * Math.sin(u), Math.atan2(Math.sin(u) / B, Math.cos(u) / A)];
  };
  const step = whole / teeth, outline = [];
  for (let i = 0; i < teeth; i++) for (const [f, h] of [[-0.3, -1], [-0.17, 1], [0.17, 1], [0.3, -1]]) { const [x, y, q] = at((i + 0.5 + f) * step); outline.push([x + Math.cos(q) * h * OVAL.tall, y + Math.sin(q) * h * OVAL.tall]); }
  return { A, B, at, outline, pitch };
};

class Oval extends Roller {
  constructor(recipe, S) {
    super(recipe, S); oval ||= makeOval(); this.teeth = OVAL.ring; this.pace = 2.05; this.handful = 16; this.rings = true; this.train = [{ z: OVAL.teeth, r: oval.B, off: 0 }]; this.th = this.home = Math.PI / 2 - this.dir * S.rng.range(2.9, 3.3);
  }
  // th: where the gear touches the ring.
  place() {
    if (this.seen === this.th) return this.now;
    const [x, y, q] = oval.at(oval.pitch * this.th), a = this.th - q, c = Math.cos(a), s = Math.sin(a); this.seen = this.th;
    return (this.now = [CX + Math.cos(this.th) * oval.pitch - x * c + y * s, CY + Math.sin(this.th) * oval.pitch - x * s - y * c, a, this.th]);
  }
  gapTo(g, X, Y) {
    const [x, y, a] = this.place(), c = Math.cos(a), s = Math.sin(a), p = (X - x) * c + (Y - y) * s, q = (Y - y) * c - (X - x) * s, f = Math.hypot(p / oval.A, q / oval.B) || 0.001;
    return ((f - 1) * f) / Math.hypot(p / oval.A ** 2, q / oval.B ** 2) - OVAL.tall;
  }
  update(S, dt) {
    super.update(S, dt);
    // It comes down on its flat side twice in every turn.
    const beat = Math.floor((this.th * 6) / TAU); if (beat !== this.beat) { if (this.beat !== undefined) S.sound('m-thud', 0.6, 0.8, (this.place()[0] - CX) / 600); this.beat = beat; }
  }
  get gears() { return []; }
  set gears(v) { /* it has its own */ }
  get cog() { const [x, y, a] = this.place(), w = 3 * this.shiver; return { x: x + 400 * w, y: y - 400 * w, a: a + w, A: oval.A, B: oval.B, outline: oval.outline }; }
  // A row of discs along the long side fills the oval exactly.
  colliders() {
    const [x, y, a] = this.place(), { A, B } = oval, far = A - (B * B) / A, out = [];
    for (let i = -4; i <= 4; i++) { const d = (far * i) / 4, X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d; out.push({ ax: X, ay: Y, bx: X, by: Y, r: B * Math.sqrt(1 - (d * d) / (A * A - B * B)) + 9 }); }
    return out;
  }
  parts() { return []; }
}

// ---- 12. Fingernails: two fans of curved blades fold flat into the wall, then close towards each other ------------------------------------------------

// Balls held between moving steel are carried along by it: place(q, item) says where one is when the machine is at q.
const carry = (c, place) => { if (!c.batch) return; for (const it of c.batch.items) { it.at ||= place(1, null, it.x, it.y); [it.x, it.y] = place(Math.max(1, c.q), it.at); } };
// With a crowd to handle, these machines work faster.
const hurry = (S, k) => (S.closing || S.last ? 1 : 1 + k * clamp((S.n - 14) / 60));
// A blade is widest a third of the way, and gets thinner towards its sharp tip.
const blade = (pts, w0, w1, o) => ({ kind: 'blade', pts, ws: pts.map((_, i) => { const t = i / (pts.length - 1); return w1 + (w0 - w1) * (t < 0.34 ? 0.55 + 0.45 * Math.sin((t / 0.34) * Math.PI / 2) : Math.cos(((t - 0.34) / 0.66) * Math.PI / 2) ** 0.8); }), w: w0, ...o });
const edges = (parts) => parts.filter((p) => p.kind === 'blade' && p.solid).flatMap((p) => p.pts.slice(1).map(([x, y], i) => ({ ax: p.pts[i][0], ay: p.pts[i][1], bx: x, by: y, r: (p.ws[i] + p.ws[i + 1]) / 4 })));

class Nails extends Machine {
  constructor(recipe, S) {
    super(recipe); this.L = 470; this.count = 7; this.edge = R - 21; this.a = S.rng.pick([-0.95, -2.19]); this.start = [CX, CY];
    for (const s of [0, Math.PI]) {
      const a = this.a + s, px = CX + Math.cos(a) * this.edge, py = CY + Math.sin(a) * this.edge, dir = a + Math.PI, at = (r, q) => [px + Math.cos(dir + q) * r, py + Math.sin(dir + q) * r];
      const c = new Chamber({ a, px, py, dir, at, cx: at(255, 0)[0], cy: at(255, 0)[1], axis: dir, firm: 1, room: 150, closeTime: 0.46, crushTime: 0.32, openTime: 0.5, press: () => [1, 1], vents: () => [[...at(this.L + 24, 0), dir, 520], [...at(300, 0.85), dir + 1.5, 640], [...at(300, -0.85), dir - 1.5, 640]] });
      c.inside = (x, y) => this.within(c, x, y, 1); this.chambers.push(c);
    }
  }
  // The angle of the outer blade at distance r from its hinge. Open, it follows the wall exactly.
  // Closed, the blades stand apart like a peacock's tail, then every gap between two of them gets narrow.
  spread(r, q) { const wall = Math.asin(r / (2 * this.edge)); return q <= 1 ? lerp(Math.PI / 2, 1.365, q) - wall : lerp(1.365 - wall, 0.42 - 0.07 * (r / this.L), q - 1); }
  // Only the middle blade reaches the other hand, the next ones are shorter and shorter.
  reach(i) { return this.L * (1 - 0.05 * i); }
  within(c, x, y, q) { const dx = x - c.px, dy = y - c.py, r = Math.hypot(dx, dy); let f = Math.atan2(dy, dx) - c.dir; f = ((f + Math.PI) % TAU + TAU) % TAU - Math.PI; return r > 30 && r < this.reach(1) && Math.abs(f) < this.spread(r, q); }
  update(S, dt) {
    dt *= hurry(S, 0.3); const [a, b] = this.chambers, open = a.state === 'open' && b.state === 'open';
    // Always both at once, like two hands. One ball about to be in reach is enough to start.
    if (open && (S.ready || (!S.brim && a.wait > 0.16 && [a, b].some((c) => c.ready(S, 0.3, 0.75))))) for (const c of this.chambers) c.close(S);
    for (const c of this.chambers) {
      c.update(S, dt);
      // The hand that is done first, or is empty, waits for the other one.
      const other = c === a ? b : a; if (c.state === 'reopen' && other.state === 'crush') { c.q = c.from = Math.max(c.from, other.q); c.u = 0; }
      carry(c, (q, it, x, y) => { if (!it) { const dx = x - c.px, dy = y - c.py; let f = Math.atan2(dy, dx) - c.dir; f = ((f + Math.PI) % TAU + TAU) % TAU - Math.PI; const r = Math.hypot(dx, dy); return [r, f / this.spread(r, 1)]; } return c.at(it[0], it[1] * this.spread(it[0], q)); });
      // Folding back they pass over the balls, then they lie on the wall as a part of it.
      c.firm = c.state === 'reopen' ? 0 : Math.min(1, c.firm + dt / 0.18);
    }
  }
  holds(b, x, y) { return this.chambers.some((c) => c.batch === b && this.within(c, x, y, Math.max(1, c.q))); }
  aimAt(S, i) { const [p, q] = this.chambers, c = S.n > 1 && i % 2 ? q : p; return [c.cx, c.cy]; }
  want(S, x, y, i) { const c = this.chambers[i % 2]; if (slips(S, i, c.round, c.slip)) return null; return c.state === 'open' ? go(x, y, c.cx, c.cy, 760, 3.4 * (1 - 0.5 * S.fill)) : null; }
  strain(S, u) { this.shiver = Math.sin(S.t * 47) * 0.012 * u; }
  parts() {
    return this.chambers.flatMap((c) => {
      const open = clamp(1 - c.q), flat = open ** 2, out = this.beyond > 9 ? [{ kind: 'rod', w: 34, pts: [[c.px, c.py], [c.px - Math.cos(c.dir) * this.beyond, c.py - Math.sin(c.dir) * this.beyond]] }] : [];
      // The inner blades first, so the outer ones close over them.
      const half = (this.count - 1) / 2;
      for (let i = 0; i <= half; i++) for (const s of i ? [-1, 1] : [1]) {
        const k = s * lerp(i / half, 1 - 0.006 * (half - i), smooth(open)), shake = this.shiver * (i % 2 ? 1 : -1) * (1 - open), long = this.reach(i);
        // The middle one has a gentle bow and passes its twin from the other side tip by tip.
        const bow = (r) => (i ? 0 : (1 - smooth(open)) * (0.1 * Math.sin((Math.PI * r) / long) * (1 - 0.6 * clamp(c.q - 1)) - 0.012 * (r / long)));
        const b = blade(Array.from({ length: 15 }, (_, j) => { const r = (long * j) / 14; return c.at(r, k * this.spread(r, c.q) + bow(r) + shake); }), 42, 3, { solid: c.firm > 0, firm: c.firm, hinge: [c.px, c.py], hub: 17, side: s });
        // Lying down, the outside edge touches the wall over its whole length.
        b.pts = b.pts.map(([x, y], j) => { const d = Math.hypot(x - CX, y - CY) || 1, m = lerp(1, (R - 1 - b.ws[j] / 2) / d, flat); return [CX + (x - CX) * m, CY + (y - CY) * m]; });
        out.push(b);
      }
      return out;
    });
  }
  colliders() { const parts = this.parts(), out = edges(parts); let i = 0; for (const p of parts) if (p.solid && p.kind === 'blade') for (let j = 1; j < p.pts.length; j++) out[i++].r *= p.firm; return out; }
}

// ---- 13. Spiral: curved blades wind up round a hub like a spring, then snap open -------------------------------------

class Spiral extends Machine {
  constructor(recipe, S) {
    super(recipe); this.count = 4; this.hub = 44; this.base = S.rng.range(0, TAU); this.way = S.rng.sign(); this.start = [CX, CY - 350];
    const c = new Chamber({ cx: CX, cy: CY, room: 170, closeTime: 0.32, crushTime: 0.28, openTime: 0.24, press: () => [1, 1], inside: (x, y) => { const d = Math.hypot(x - CX, y - CY); return d < 284 && d > this.hub; }, vents: () => this.gaps() }); this.chambers = [c];
  }
  reach(q) { return q <= 1 ? lerp(362, 292, q) : lerp(292, 132, q - 1); }
  wind(q) { return q <= 1 ? lerp(0.55, 1.75, q) : lerp(1.75, 2.9, q - 1); }
  gaps() { const c = this.chambers[0], r = this.reach(c.q) + 30; return Array.from({ length: this.count }, (_, i) => { const a = this.base + this.way * this.wind(c.q) + ((i + 0.5) * TAU) / this.count; return [CX + Math.cos(a) * r, CY + Math.sin(a) * r, a + 0.5 * this.way, 760]; }); }
  update(S, dt) {
    dt *= hurry(S, 0.75); const c = this.chambers[0]; this.base += this.way * dt * (c.state === 'open' ? 0.4 : 0.8); c.update(S, dt);
    carry(c, (q, it, x, y) => { const f = (d) => (d - this.hub) / (this.reach(1) - this.hub); if (!it) { const d = Math.hypot(x - CX, y - CY); return [f(d), Math.atan2(y - CY, x - CX) - this.base - this.way * this.wind(1) * f(d)]; } const d = this.hub + 8 + it[0] * (this.reach(q) - this.hub - 14), a = this.base + it[1] + this.way * this.wind(q) * it[0]; return [CX + Math.cos(a) * d, CY + Math.sin(a) * d]; });
    if (c.ready(S, 0.42, 0.42)) c.close(S);
  }
  holds(b, x, y) { return Math.hypot(x - CX, y - CY) < this.reach(Math.max(1, this.chambers[0].q)); }
  get joints() { return [...super.joints, [this, 'base', TAU / this.count]]; }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) { const c = this.chambers[0]; if (slips(S, i, c.round, c.slip)) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 200, 1); return c.state === 'open' ? go(x, y, CX, CY, 900, 4.6 * (1 - 0.6 * S.fill)) : null; }
  strain(S, u) { this.shiver = Math.sin(S.t * 47) * 0.02 * u; }
  parts() {
    const c = this.chambers[0], far = this.reach(c.q), wind = this.wind(c.q) * this.way, n = 18;
    return Array.from({ length: this.count }, (_, i) => blade(Array.from({ length: n + 1 }, (_, k) => { const t = k / n, d = lerp(this.hub * 0.6, far, t), a = this.base + this.shiver + (i * TAU) / this.count + wind * t; return [CX + Math.cos(a) * d, CY + Math.sin(a) * d]; }), 42, 5, { solid: c.ghost <= 0, hinge: [CX, CY], hub: this.hub, side: this.way }));
  }
  colliders() { return [{ ax: CX, ay: CY, bx: CX, by: CY, r: this.hub }, ...edges(this.parts())]; }
}

// ---- 14. Zipper: two rows of steel teeth that fit into each other exactly --------------------------------------------

class Zipper extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim; this.free = S.shape.kind === 'circle'; this.H = 300; this.tall = 66; this.a = this.free ? S.rng.range(0, Math.PI) : S.rng.pick([0, Math.PI / 2]); this.from = this.next = this.a; this.turn = 1; this.way = S.rng.sign(); this.start = [CX, CY];
    // Odd round the middle, so half a turn gives the same shape again.
    this.pts = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => [[0, 1, -1, 1, 0, -1, 1, -1, 0][k + 4] * this.tall, (k * this.H) / 4]);
    const c = new Chamber({ cx: CX, cy: CY, room: 160, closeTime: 0.32, crushTime: 0.28, openTime: 0.28, press: () => [1, 1], inside: (x, y) => this.within(x, y, 1), vents: () => [-1, 1].map((s) => [...this.world(0, s * (this.H + 26)), this.a + (s * Math.PI) / 2, 740]) }); this.chambers = [c];
  }
  local(x, y) { const c = Math.cos(this.a), s = Math.sin(this.a), dx = x - CX, dy = y - CY; return [dx * c + dy * s, dy * c - dx * s]; }
  world(u, v) { const c = Math.cos(this.a), s = Math.sin(this.a); return [CX + u * c - v * s, CY + u * s + v * c]; }
  gap(q) { return q <= 1 ? lerp(272, 118, q) : lerp(118, 20, q - 1); }
  // The line of the teeth at height v.
  line(v) { const f = clamp((v + this.H) / (this.H / 4), 0, 7.999), i = Math.floor(f); return lerp(this.pts[i][0], this.pts[i + 1][0], f - i); }
  within(x, y, q) { const [u, v] = this.local(x, y); return Math.abs(v) < this.H - 4 && Math.abs(u - this.line(v)) < this.gap(q); }
  update(S, dt) {
    const c = this.chambers[0], was = c.state; c.update(S, dt); carry(c, (q, it, x, y) => { if (!it) { const [u, v] = this.local(x, y); return [(u - this.line(v)) / this.gap(1), v]; } return this.world(this.line(it[1]) + it[0] * Math.max(4, this.gap(q) - 14), it[1]); });
    if (was === 'crush' && c.state === 'reopen') { this.from = this.a; this.next = this.a + (this.free ? this.way * S.rng.range(0.45, 1.3) : 0); this.turn = 0; if (this.free) S.sound('m-turn', 0.8, 0.8); }
    if (this.turn < 1) { this.turn = Math.min(1, this.turn + dt / 0.42); this.a = lerp(this.from, this.next, smooth(this.turn)); }
    if (this.turn >= 1 && c.state === 'open' && c.wait > 0.06 + 0.25 * (c.slip || 0)) c.close(S);
  }
  holds(b, x, y) { return this.within(x, y, Math.max(1, this.chambers[0].q)); }
  get joints() { return [...super.joints, [this, 'a', Math.PI]]; }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) { const c = this.chambers[0]; if (slips(S, i, c.round, c.slip)) return null; return c.state === 'open' || c.state === 'close' ? go(x, y, CX, CY, 420, 1.8 * (1 - 0.6 * S.fill)) : null; }
  parts() {
    const c = this.chambers[0], d = this.gap(c.q), out = [];
    for (const s of [-1, 1]) {
      const far = s * (R + Math.max(330, this.beyond));
      for (const v of [-this.H / 2, this.H / 2]) out.push({ kind: 'rod', w: 26, pts: [this.world(s * d + this.line(v), v), this.world(far, v)] });
      out.push({ kind: 'arm', w: T + 1, sharp: true, solid: c.ghost <= 0, pts: this.pts.map(([u, v]) => this.world(s * d + u, v)), hinge: this.world(s * d, 0) });
    }
    return out;
  }
}

// ---- 15. Wrecking balls: two heavy steel weights swing down and smash into each other --------------------------------

class Wreckers extends Machine {
  constructor(recipe, S) {
    super(recipe); this.D = 470; this.B = 146; this.a = -Math.PI / 2; this.px = CX + Math.cos(this.a) * 458; this.py = CY + Math.sin(this.a) * 458; this.start = [CX, CY];
    const [cx, cy] = this.world(this.D * 0.95, 0), c = new Chamber({ cx, cy, room: 130, closeTime: 0.2, crushTime: 0.28, openTime: 0.3, press: () => [1, 1], inside: (x, y) => this.within(x, y, 1), vents: () => [[...this.world(this.D - this.B - 40, 0), this.a, 760], [...this.world(this.D + this.B + 6, 0), this.a + Math.PI, 420]] }); this.chambers = [c];
  }
  // Along the way down from the hinge, and across it.
  world(v, u) { const c = Math.cos(this.a + Math.PI), s = Math.sin(this.a + Math.PI); return [this.px + v * c - u * s, this.py + v * s + u * c]; }
  local(x, y) { const c = Math.cos(this.a + Math.PI), s = Math.sin(this.a + Math.PI), dx = x - this.px, dy = y - this.py; return [dx * c + dy * s, dy * c - dx * s]; }
  swing(q) { return q <= 1 ? lerp(0.69, 0.64, q ** 2) : lerp(0.64, 0.325, q - 1); }
  // Half the room between the weights at height v.
  room(v, q) { const t = this.swing(q), y = v - this.D * Math.cos(t); return this.D * Math.sin(t) - Math.sqrt(Math.max(0, this.B ** 2 - y * y)); }
  within(x, y, q) { const [v, u] = this.local(x, y), m = this.D * Math.cos(this.swing(q)); return Math.abs(v - m) < this.B - 4 && Math.abs(u) < this.room(v, q); }
  update(S, dt) {
    dt *= hurry(S, 1.1); const c = this.chambers[0]; c.update(S, dt);
    carry(c, (q, it, x, y) => { const m = this.D * Math.cos(this.swing(q)); if (!it) { const [v, u] = this.local(x, y); return [v - m, u / Math.max(1, this.room(v, 1))]; } return this.world(m + it[0], it[1] * Math.max(2, this.room(m + it[0], q) - 6)); });
    if (c.ready(S, 0.3, 0.3)) c.close(S);
  }
  holds(b, x, y) { return this.within(x, y, Math.max(1, this.chambers[0].q)); }
  aimAt() { const c = this.chambers[0]; return [c.cx, c.cy]; }
  want(S, x, y, i) { const c = this.chambers[0]; if (slips(S, i, c.round, c.slip)) return null; return c.state === 'open' || c.state === 'close' ? go(x, y, c.cx, c.cy, 950, 5 * (1 - 0.5 * S.fill)) : null; }
  strain(S, u) { this.shiver = Math.sin(S.t * 47) * 0.006 * u; }
  parts() {
    const c = this.chambers[0], t = this.swing(c.q), out = [{ kind: 'rod', w: 40, pts: [[this.px, this.py], this.world(-20 - this.beyond, 0)] }];
    // The arms hang in front, the balls pass behind them.
    for (const s of [-1, 1]) { const at = (r) => this.world(r * Math.cos(t + this.shiver), s * r * Math.sin(t + this.shiver)); out.push({ kind: 'arm', w: 20, pts: [at(0), at(this.D - this.B * 0.6)], hinge: at(0) }, { kind: 'weight', w: 2 * this.B, solid: c.ghost <= 0, pts: [at(this.D)] }); }
    return out;
  }
  colliders() { const out = super.colliders(); for (const p of this.parts()) if (p.kind === 'weight' && p.solid) out.push({ ax: p.pts[0][0], ay: p.pts[0][1], bx: p.pts[0][0], by: p.pts[0][1], r: this.B }); return out; }
}

// ---- 16. Piano press: a row of presses from above and below, played like keys ----------------------------------------

const TUNE = [0, 2, 4, 1, 3, 0, 4, 2, 1, 3, 4, 2, 0, 3, 1];
class Piano extends Machine {
  constructor(recipe, S) {
    super(recipe); this.rim = S.shape.rim; this.half = S.shape.rim(0); this.count = 5; this.w = (2 * this.half - 8) / this.count; this.lip = 104; this.note = S.rng.int(0, 14); this.next = 0; this.start = [CX, CY];
    for (let i = 0; i < this.count; i++) {
      const x = CX - this.half + 4 + (i + 0.5) * this.w;
      this.chambers.push(new Chamber({ i, cx: x, cy: CY, room: 90, closeTime: 0.27, crushTime: 0.24, openTime: 0.27, axis: 0, press: (d) => [1, 1 - 0.76 * d], inside: (X, Y) => Math.abs(X - x) < this.w / 2 && Math.abs(Y - CY) < this.lip, vents: () => [-1, 1].filter((s) => Math.abs(x + s * this.w - CX) < this.half).map((s) => [x + s * (this.w / 2 + 16), CY, s > 0 ? 0 : Math.PI, 620]) }));
    }
  }
  update(S, dt) {
    if (S.ready && this.chambers.every((c) => c.state === 'open')) for (const c of this.chambers) c.close(S);
    for (const c of this.chambers) c.update(S, dt);
    if (S.brim || S.closing) return; this.next -= dt; if (this.next > 0) return;
    // The next key. With only a few balls it waits for one that has a ball under it.
    const has = (c) => { let k = 0; for (let i = 0; i < S.n; i++) if (c.inside(S.x[i] + S.vx[i] * 0.2, S.y[i] + S.vy[i] * 0.2)) k++; return k; };
    for (let k = 0; k < TUNE.length; k++) { const c = this.chambers[TUNE[(this.note + k) % TUNE.length]]; if (c.state !== 'open' || c.wait < 0.1) continue; if (S.phase === 'play' && S.n < 60 && !has(c)) continue; c.close(S); this.note = (this.note + k + 1) % TUNE.length; this.next = 0.24; return; }
  }
  aimAt(S, i) { return [S.x[i] + S.vx[i] * 0.2, CY]; }
  want(S, x, y, i) { const c = this.chambers[clamp(Math.floor((x - CX + this.half) / this.w), 0, 4)]; return c.state === 'open' ? go(x, y, x + ((i % 7) - 3) * 30, CY, 480, 2 * (1 - 0.5 * S.fill)) : null; }
  parts() {
    const out = []; for (const c of this.chambers) for (const s of [-1, 1]) {
      const y = CY + s * (c.q <= 1 ? lerp(this.half - 17, this.lip + 12, c.q) : lerp(this.lip + 12, 25, c.q - 1)), h = this.w / 2 - T / 2 - 4;
      out.push({ kind: 'rod', w: 30, pts: [[c.cx, y], [c.cx, CY + s * (R + Math.max(330, this.beyond))]] }, { kind: 'arm', w: T, solid: c.ghost <= 0, pts: [[c.cx - h, y], [c.cx + h, y]], hinge: [c.cx, y] });
    }
    return out;
  }
}

// ---- Triple press: three hydraulic presses slide in from three sides and close into a triangle ------

class Triple extends Machine {
  constructor(recipe, S) {
    super(recipe); this.start = [CX - 150, CY - 165]; this.h = 194; this.half = 29.5; this.out = 356; this.in = 111; this.tall = 185;
    this.arms = [0, 1, 2].map((k) => { const a = -Math.PI / 2 + (k * TAU) / 3; return [a, Math.cos(a), Math.sin(a)]; });
    const inside = (x, y) => this.arms.every(([, c, s]) => (x - CX) * c + (y - CY) * s < this.in + 6);
    this.chambers = [new Chamber({ cx: CX, cy: CY, room: 100, inside, closeTime: 1.1, crushTime: 0.17, openTime: 0.85, press: () => [1, 1], vents: (sim) => (group, extra) => this.hatch(sim, group, extra) })];
  }
  // Where the striped faces are, measured from the middle.
  get face() { return lerp(this.out, this.in, Math.min(1, this.chambers[0].q)); }
  // How many come out of one: the first balls break into more pieces than the later ones.
  litter(total) { return total < 2 ? 4 : total < 420 ? 3 : 2; }
  // The pieces appear right where the ball was, inside the closed triangle.
  hatch(S, group, extra) {
    const count = group.length + extra, r = S.kidSize, lim = this.in - Math.min(r, 60);
    for (let i = 0; i < count; i++) {
      const it = group[i % group.length], ring = Math.floor(i / group.length), a = ring * (TAU / Math.ceil(count / group.length)) + S.spin + (i % group.length), d = S.r * it.s * 0.52;
      let x = it.px + Math.cos(a) * d - CX, y = it.py + Math.sin(a) * d - CY;
      for (let k = 0; k < 2; k++) for (const [, c, s] of this.arms) { const over = x * c + y * s - lim; if (over > 0) { x -= over * c; y -= over * s; } }
      const v = S.rng.range(160, 420); S.add(CX + x, CY + y, Math.cos(a) * v, Math.sin(a) * v, 0);
    }
  }
  update(S, dt) {
    const c = this.chambers[0], was = c.state; c.update(S, dt);
    if (was === 'close' && c.state === 'reopen') c.from = 1.5; // it missed: a short rest, then back
    if (c.state === 'reopen' && c.q < 1 && !this.back) { this.back = true; S.sound('m-down', 1, 1, 0, 0.5); } else if (c.state !== 'reopen') this.back = false;
    const lone = S.n + S.batches.length < 2, eager = lone && !S.teased && S.t > 3; // enough teasing: now it waits for its chance
    if (lone ? c.wait > 0.75 + 0.3 * (S.recipe.moves?.[120 + (c.round || 0) % 40] || 0) && (!eager || c.wait > 1.5 || Math.hypot(S.x[0] + 0.35 * S.vx[0] - CX, S.y[0] + 0.35 * S.vy[0] - CY) < 150) : c.wait > 0.3 && c.ready(S, 0.62, 1)) c.close(S);
    this.brush(S);
  }
  // Nothing gets caught behind a plate: the folds and the rod push the balls aside.
  brush(S) {
    const back = this.face + 2 * this.half, far = Math.min(back + this.tall, R + 4), { x, y, vx, vy, rad } = S;
    for (let i = 0; i < S.n; i++) for (const [, c, s] of this.arms) {
      const dx = x[i] - CX, dy = y[i] - CY, u = dx * c + dy * s; if (u < back || S.dead[i]) continue;
      const v = dy * c - dx * s, wide = (u < far ? lerp(this.h - 8, 62, (u - back) / (far - back)) : 42) + rad[i], over = wide - Math.abs(v); if (over <= 0) continue;
      const side = v < 0 ? -1 : 1, k = Math.min(over, 9) * side, w = (vy[i] * c - vx[i] * s) * side; x[i] -= s * k; y[i] += c * k;
      if (w < 0) { const e = side * (-w * 1.7); vx[i] -= s * e; vy[i] += c * e; }
    }
  }
  aimAt() { return [CX, CY]; }
  want(S, x, y, i) {
    const c = this.chambers[0];
    if (slips(S, i, c.round, 0.5 * (c.slip || 0))) return go(x, y, CX + (x - CX) * 2, CY + (y - CY) * 2, 260, 1.2);
    return c.state === 'open' || (c.state === 'close' && c.u < 0.8) ? go(x, y, CX, CY, 640, 3.6 * (1 - 0.5 * S.fill)) : null;
  }
  parts() {
    const X = this.face + this.half, far = R + (this.beyond > 9 ? this.beyond : 78);
    return this.arms.map(([a, c, s]) => ({ kind: 'press', a, w: 2 * this.half, solid: true, h: this.h, long: far - X, hold: R + 18 - X, tall: Math.min(this.tall, R + 2 - X - this.half), pts: [-1, 0, 1].map((v) => { const d = v * (this.h - this.half); return [CX + c * X - s * d, CY + s * X + c * d]; }) }));
  }
}

const KINDS = { triple: Triple, nails: Nails, spiral: Spiral, zipper: Zipper, wreckers: Wreckers, piano: Piano, star: Star, roller: Roller, oval: Oval, bloom: Bloom, relay: Relay, scissors: Scissors, mill: Mill, rams: Rams, crane: Crane, jaws: Jaws, carousel: Carousel };
export const createMachine = (recipe, S) => new KINDS[recipe.machine](recipe, S);
