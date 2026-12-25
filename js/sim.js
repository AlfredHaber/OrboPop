import { clamp, lerp, smooth, ramp, easeIn, easeOut, backOut, makeRng, TAU } from './util.js';
import { createHero } from './heroes.js';

export const W = 1080, H = 1920;
export const CX = 540, CY = 930, R = 448;
export const FPS = 60;
const DT = 1 / FPS;
const SUBSTEPS = 2;

export const TENSION = 2.7;    // seconds of shaking before the explosion
export const AFTERMATH = 4.05;  // seconds from the explosion back to the first frame
const REFORM = 2.75;           // seconds after the explosion when the scene rebuilds
const START = { x: CX, y: CY - R + 92 };

export class Sim {
  constructor(recipe) {
    this.recipe = recipe;
    this.rng = makeRng(recipe.seed ^ 0x9e3779b9);
    this.frame = 0;
    this.frames = recipe.duration * FPS;
    this.t = 0;

    const cap = recipe.max + 4;
    this.x = new Float32Array(cap); this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap); this.vy = new Float32Array(cap);
    this.size = new Float32Array(cap); this.age = new Float32Array(cap);
    this.ang = new Float32Array(cap); this.rad = new Float32Array(cap);
    this.color = new Uint8Array(cap); this.dead = new Uint8Array(cap);
    this.next = new Int32Array(cap);
    this.head = new Int32Array(0);
    this.n = 0;

    this.events = [];      // sounds that start on this frame
    this.parts = [];       // sparks, smoke, sprinkles
    this.shards = [];      // pieces of the broken ring
    this.shocks = [];      // expanding rings of light
    this.emits = [];
    this.shake = 0; this.flash = 0; this.pulse = 0; this.pop = 0;
    this.fill = 0; this.tension = 0; this.ring = 1; this.glass = 0; this.hole = 0;
    this.phase = 'play';
    this.lead = null;      // scripted path of the first ball
    this.leadShow = 1;
    this.face = { lx: 0, ly: -1, lid: 0, brow: 0, pupil: 1, dizzy: 0 };
    this.end = { x: 0, y: 0, s: 1, rot: 0, sx: 1, sy: 1, soot: 0, show: 1 };
    this.done = new Set();

    this.tBoom = recipe.duration - AFTERMATH;
    this.tFull = this.tBoom - TENSION;
    this.makeBeats();
    this.resetHero();
    this.measure();
    this.placeFirstBall();
    this.r = this.radiusFor(1);
  }

  // ---- script -------------------------------------------------------------

  makeBeats() {
    const { max } = this.recipe, rng = this.rng, K = 9;
    const first = rng.range(2.7, 3.2), last = this.tFull - 0.75;
    this.beats = [{ t: rng.range(1.2, 1.4), miss: true, to: 1 }];
    for (let k = 0; k < K; k++) {
      const t = lerp(first, last, Math.pow(k / (K - 1), 0.85));
      const to = k === K - 1 ? max : Math.round(Math.pow(max, Math.pow((k + 1) / K, 0.66)));
      this.beats.push({ t, to, k, from: 0 });
    }
  }

  resetHero() {
    this.hero = createHero(this.recipe.hero, this.recipe.heroColor);
    this.sq = 0; this.sqv = 0; this.wind = 0; this.strike = 0; this.since = 9; this.toHit = 9;
    this.beat = this.beats[0];
    this.cols = []; this.prevCols = null;
  }

  // Room left around the character decides how big the balls are, so that the
  // circle is truly packed when the counter reaches the maximum.
  measure() {
    this.idle = 0; this.fill = 1;
    this.hero.update(this);
    const cols = this.hero.colliders(this);
    let inside = 0, free = 0;
    for (let gy = -R; gy <= R; gy += 14) for (let gx = -R; gx <= R; gx += 14) {
      if (gx * gx + gy * gy > R * R) continue;
      inside++;
      const px = CX + gx, py = CY + gy;
      if (!cols.some((c) => segDist(c, px, py) < c.r)) free++;
    }
    this.fill = 0; this.hero.update(this);
    const area = Math.PI * R * R * (free / inside);
    this.rFull = Math.sqrt((area * 0.86) / (this.recipe.max * Math.PI));
  }

  radiusFor(n) { return this.rFull + Math.max(0, 33 - this.rFull) * Math.pow(n, -0.45); }

  placeFirstBall() {
    this.n = 1;
    this.x[0] = START.x; this.y[0] = START.y;
    this.vx[0] = 0; this.vy[0] = 0;
    this.size[0] = 1; this.age[0] = 9; this.ang[0] = 0; this.color[0] = 0; this.dead[0] = 0;
    this.leadShow = 1; this.lead = null;
    this.kickoff = this.hero.kick || [this.rng.sign() * 430, -60];
  }

  // ---- helpers the characters use ------------------------------------------

  sound(name, gain = 1, rate = 1, pan = 0) { this.events.push({ name, gain, rate, pan }); }

  spark(x, y, vx, vy, o = {}) {
    if (this.parts.length > 420) return;
    this.parts.push({
      x, y, vx, vy, age: 0, life: 0.6, size: 6, color: '#ffffff', type: 'spark', g: 500, drag: 1.5,
      rot: this.rng.range(0, TAU), vr: this.rng.range(-8, 8), ...o,
    });
  }

  burst(x, y, n, speed, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, TAU), v = speed * this.rng.range(0.25, 1);
      this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, {
        color: this.rng.pick(this.recipe.palette.balls), life: this.rng.range(0.35, 0.8), ...o,
      });
    }
  }

  shock(x, y, o = {}) { this.shocks.push({ x, y, age: 0, life: 0.5, size: 260, width: 14, color: this.recipe.palette.glow, ...o }); }

  kick(x, y, radius, power) {
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - x, dy = this.y[i] - y, d = Math.hypot(dx, dy) || 1;
      if (d < radius) {
        const p = (power * (1 - d / radius)) / d;
        this.vx[i] += dx * p; this.vy[i] += dy * p;
      }
    }
  }

  // Pick a real ball near a point so a character can grab or slap it.
  ballNear(x, y) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < this.n; i++) {
      const d = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return [this.x[best], this.y[best]];
  }

  add(x, y, vx, vy) {
    if (this.n >= this.recipe.max) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.size[i] = this.rng.range(0.88, 1.09);
    this.age[i] = 0; this.ang[i] = this.rng.range(0, TAU);
    this.color[i] = Math.floor(this.rng.f() * this.recipe.palette.balls.length);
    this.dead[i] = 0;
  }

  // ---- one frame ------------------------------------------------------------

  step() {
    this.events.length = 0;
    this.frame++;
    this.t = this.frame * DT;
    const t = this.t, tau = t - this.tBoom;

    this.phase = tau >= REFORM ? 'reform' : tau >= 0 ? 'after' : t >= this.tFull ? 'full' : 'play';
    // Idle motion runs backwards into zero at the end, so the loop has no jump.
    this.idle = this.phase === 'reform' ? t - this.recipe.duration : t;

    this.shake *= Math.exp(-5.5 * DT);
    this.flash *= Math.exp(-7 * DT);
    this.pulse *= Math.exp(-4 * DT);
    this.pop *= Math.exp(-7 * DT);

    if (this.phase === 'play' || this.phase === 'full') this.playFrame(t);
    else this.afterFrame(tau);

    this.updateFace(t, tau);
    this.updateEffects();
    for (let i = 0; i < this.n; i++) {
      this.age[i] += DT;
      this.ang[i] += (this.vx[i] * DT) / Math.max(8, this.r);
    }
  }

  playFrame(t) {
    if (this.frame === 1) { this.vx[0] = this.kickoff[0]; this.vy[0] = this.kickoff[1]; this.sound('drop', 0.5); }

    // Where are we between two actions?
    let next = null, last = null;
    for (const b of this.beats) { if (b.t > t) { next = b; break; } last = b; }
    this.toHit = next ? next.t - t : 9;
    this.since = last ? t - last.t : 9;
    this.beat = this.since < 0.42 || !next ? last || next : next;
    this.wind = next ? smooth(ramp(this.toHit, 0.42, 0.06)) : 0;
    this.strike = last ? Math.exp(-this.since * 7) : 0;
    this.fill = clamp((this.n - 1) / this.recipe.max);

    if (next && !next.aim && this.toHit < 0.5) {
      next.aim = this.hero.target(this, next);
      if (next.k === 0) this.lead = { t0: t, t1: next.t, x: this.x[0], y: this.y[0], vx: this.vx[0], vy: this.vy[0] };
      this.sound(this.hero.windSound || 'wind', next.miss ? 0.35 : 0.5, 1 + 0.05 * (next.k || 0));
    }
    if (last && !last.fired) { last.fired = true; this.fire(last); }

    // Tension: everything trembles while the ring heats up.
    if (this.phase === 'full') {
      const u = ramp(t, this.tFull, this.tBoom);
      if (!this.done.has('full')) {
        this.done.add('full'); this.sound('riser', 0.9); this.sound('alarm', 0.5); this.pop = 1;
      }
      this.tension = u;
      this.shake = Math.max(this.shake, 3 + 25 * u * u);
      const beatNo = Math.floor(Math.pow(u, 1.7) * 11);
      if (!this.done.has('hb' + beatNo)) { this.done.add('hb' + beatNo); this.sound('heart', 0.55 + 0.45 * u, 1 + 0.25 * u); this.pulse = 0.7; this.sqv += 1.6; }
      for (const c of [0.35, 0.6, 0.8, 0.92]) if (u > c && !this.done.has('c' + c)) {
        this.done.add('c' + c); this.sound('crack', 0.6 + 0.4 * u, 1.2 - 0.3 * u, this.rng.range(-0.5, 0.5)); this.shake += 9;
      }
      const j = 40 + 210 * u;
      for (let i = 0; i < this.n; i++) {
        this.vx[i] += (this.rng.f() - 0.5) * j; this.vy[i] += (this.rng.f() - 0.5) * j;
      }
    }

    // Body springiness shared by every character.
    const target = this.wind * 0.13 + this.tension * 0.05 * Math.sin(t * 60);
    this.sqv += ((target - this.sq) * 620 - this.sqv * 20) * DT;
    this.sq = clamp(this.sq + this.sqv * DT, -0.3, 0.35);

    this.hero.update(this);
    this.moveColliders();
    this.runEmits();

    this.r += (this.radiusFor(this.n) - this.r) * 0.16;
    for (let s = 0; s < SUBSTEPS; s++) this.physics(DT / SUBSTEPS);
    this.steerLead(t);
  }

  fire(b) {
    this.sqv = -5.2;
    this.shake += b.miss ? 4 : 9 + 5 * this.fill;
    if (!b.miss) { this.pulse = 1; this.pop = 1; }
    this.hero.hit(this, b);
    if (b.miss) return;
    const delay = this.hero.delay;
    this.emits.push({ wait: delay, frames: 15, to: b.to, hero: true });
    if (b.k === 0 && this.hero.swallows) { this.leadShow = 0; this.hidden = delay; }
  }

  runEmits() {
    if (this.hidden > 0) {
      this.hidden -= DT;
      const [hx, hy] = this.hero.mouth(this);
      this.x[0] = hx; this.y[0] = hy; this.vx[0] = 0; this.vy[0] = 0;
      if (this.hidden <= 0) { this.leadShow = 1; this.age[0] = 0; const e = this.hero.emit(this); this.vx[0] = e[2]; this.vy[0] = e[3]; }
    }
    for (const e of this.emits) {
      if (e.wait > 0) { e.wait -= DT; if (e.wait <= 0) this.hero.release?.(this); continue; }
      if (e.frames <= 0) continue;
      const amount = Math.ceil((e.to - this.n) / e.frames);
      e.frames--;
      // The fuller it gets, the more balls simply split in two where they are.
      const split = clamp(this.fill * 1.5, 0, 0.8);
      const before = this.n;
      for (let i = 0; i < amount; i++) {
        if (this.rng.f() < split) {
          const p = Math.floor(this.rng.f() * before), a = this.rng.range(0, TAU), d = this.r * 0.9;
          this.add(this.x[p] + Math.cos(a) * d, this.y[p] + Math.sin(a) * d, this.vx[p] + Math.cos(a) * 130, this.vy[p] + Math.sin(a) * 130);
        } else this.add(...this.hero.emit(this));
      }
      if (amount > 0) this.sound('pop', 0.3 + 0.25 * this.rng.f(), 0.8 + (15 - e.frames) * 0.05 + this.rng.f() * 0.15, this.rng.range(-0.5, 0.5));
    }
    if (this.emits.length && this.emits[0].frames <= 0) this.emits.shift();
  }

  // The first ball is gently guided so the first catch always lands.
  steerLead(t) {
    const L = this.lead;
    if (!L) return;
    if (t >= L.t1) { this.lead = null; return; }
    const T = L.t1 - L.t0, u = (t - L.t0) / T, u2 = u * u, u3 = u2 * u;
    const [ax, ay] = this.beats[1].aim;
    const h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 1 - h1;
    const nx = h1 * L.x + h2 * T * L.vx + h3 * ax, ny = h1 * L.y + h2 * T * L.vy + h3 * ay;
    const dx = nx - CX, dy = ny - CY, d = Math.hypot(dx, dy), lim = R - this.r - 4;
    const k = d > lim ? lim / d : 1;
    this.x[0] = CX + dx * k; this.y[0] = CY + dy * k;
    this.vx[0] = (ax - L.x) / T; this.vy[0] = (ay - L.y) / T;
  }

  moveColliders() {
    const cols = this.hero.colliders(this), prev = this.cols;
    cols.forEach((c, i) => {
      const p = prev[i];
      const lim = (v) => clamp(v * FPS, -1500, 1500);
      c.vax = p ? lim(c.ax - p.ax) : 0; c.vay = p ? lim(c.ay - p.ay) : 0;
      c.vbx = p ? lim(c.bx - p.bx) : 0; c.vby = p ? lim(c.by - p.by) : 0;
    });
    this.cols = cols;
  }

  physics(dt) {
    const { n, x, y, vx, vy, rad, size, age, next, rng } = this;
    // Weightless once full, so the balls spread out and pack every gap.
    const g = (this.phase === 'full' ? 0.04 : this.hero.gravity ?? 1) * (n === 1 ? 1050 : 1050 / (1 + n / 260));
    const drag = Math.exp(-(n === 1 ? 0.02 : 0.25 + 1.3 * this.fill) * dt);
    let rmax = 1;
    for (let i = 0; i < n; i++) {
      vy[i] += g * dt;
      vx[i] *= drag; vy[i] *= drag;
      const sp = vx[i] * vx[i] + vy[i] * vy[i];
      if (sp > 4.8e6) { const k = 2190 / Math.sqrt(sp); vx[i] *= k; vy[i] *= k; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt;
      rad[i] = this.r * size[i] * Math.min(1, 0.35 + age[i] / 0.2);
      if (rad[i] > rmax) rmax = rad[i];
    }

    const cell = rmax * 2.02, x0 = CX - R - 40, y0 = CY - R - 40;
    const gw = Math.ceil((2 * R + 80) / cell) + 1;
    if (this.head.length < gw * gw) this.head = new Int32Array(gw * gw);
    const head = this.head;
    const at = (v, o) => { const c = ((v - o) / cell) | 0; return c < 0 ? 0 : c >= gw ? gw - 1 : c; };

    for (let it = 0; it < 2; it++) {
      if (n > 1) {
        head.fill(-1, 0, gw * gw);
        for (let i = 0; i < n; i++) { const c = at(x[i], x0) + at(y[i], y0) * gw; next[i] = head[c]; head[c] = i; }
        for (let cy = 0; cy < gw; cy++) for (let cx = 0; cx < gw; cx++) {
          const c = cx + cy * gw;
          for (let i = head[c]; i >= 0; i = next[i]) {
            for (let j = next[i]; j >= 0; j = next[j]) this.pair(i, j);
            if (cx + 1 < gw) for (let j = head[c + 1]; j >= 0; j = next[j]) this.pair(i, j);
            if (cy + 1 < gw) {
              for (let j = head[c + gw]; j >= 0; j = next[j]) this.pair(i, j);
              if (cx > 0) for (let j = head[c + gw - 1]; j >= 0; j = next[j]) this.pair(i, j);
              if (cx + 1 < gw) for (let j = head[c + gw + 1]; j >= 0; j = next[j]) this.pair(i, j);
            }
          }
        }
      }
      for (const c of this.cols) this.collide(c);
      const e = n === 1 ? 0.93 : 0.62;
      for (let i = 0; i < n; i++) {
        const dx = x[i] - CX, dy = y[i] - CY, lim = R - rad[i], d2 = dx * dx + dy * dy;
        if (d2 > lim * lim) {
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          x[i] = CX + nx * lim; y[i] = CY + ny * lim;
          const vn = vx[i] * nx + vy[i] * ny;
          if (vn > 0) {
            vx[i] -= (1 + e) * vn * nx; vy[i] -= (1 + e) * vn * ny;
            if (vn > 170) this.tick(vn, dx / R);
            if (n < 40 && vn > 260) this.spark(x[i] + nx * rad[i], y[i] + ny * rad[i], -nx * 160 + rng.range(-90, 90), -ny * 160 + rng.range(-90, 90), { size: 4, life: 0.3 });
          }
        }
      }
    }
  }

  tick(v, pan) {
    if (this.events.length > 5 || (this.n > 12 && this.rng.f() > 16 / this.n)) return;
    this.sound(this.n < 12 ? 'bounce' : 'tick', clamp(v / 1300, 0.12, 0.6), this.n < 12 ? 1 + this.rng.f() * 0.12 : 0.85 + this.rng.f() * 0.6, pan * 0.7);
  }

  pair(i, j) {
    const { x, y, vx, vy, rad } = this;
    const dx = x[j] - x[i], dy = y[j] - y[i], m = rad[i] + rad[j], d2 = dx * dx + dy * dy;
    if (d2 >= m * m || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    const push = Math.min((m - d) * 0.42, this.r * 0.45);
    x[i] -= nx * push; y[i] -= ny * push; x[j] += nx * push; y[j] += ny * push;
    const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
    if (vn < 0) {
      const k = -vn * 0.72;
      vx[i] -= nx * k; vy[i] -= ny * k; vx[j] += nx * k; vy[j] += ny * k;
      if (vn < -240) this.tick(-vn * 0.7, (x[i] - CX) / R);
    }
  }

  collide(c) {
    const { n, x, y, vx, vy, rad } = this;
    const ex = c.bx - c.ax, ey = c.by - c.ay, L2 = ex * ex + ey * ey;
    const e = n === 1 ? 0.85 : 0.5;
    for (let i = 0; i < n; i++) {
      if (i === 0 && (this.lead || this.hidden > 0)) continue;
      const px = x[i] - c.ax, py = y[i] - c.ay;
      const u = L2 > 0 ? clamp((px * ex + py * ey) / L2) : 0;
      const dx = px - ex * u, dy = py - ey * u, m = c.r + rad[i], d2 = dx * dx + dy * dy;
      if (d2 >= m * m || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      x[i] = c.ax + ex * u + nx * m; y[i] = c.ay + ey * u + ny * m;
      const cvx = lerp(c.vax, c.vbx, u), cvy = lerp(c.vay, c.vby, u);
      const vn = (vx[i] - cvx) * nx + (vy[i] - cvy) * ny;
      if (vn < 0) {
        vx[i] -= (1 + e) * vn * nx; vy[i] -= (1 + e) * vn * ny;
        // A ball balanced dead-centre on a round head should roll off.
        if (Math.abs(nx) < 0.08) vx[i] += (this.rng.f() - 0.5) * 60;
        if (vn < -200) this.tick(-vn, (x[i] - CX) / R);
      }
    }
  }

  // ---- explosion and rebuild -------------------------------------------------

  once(name, tau, at, fn) { if (tau >= at && !this.done.has(name)) { this.done.add(name); fn(); } }

  boom() {
    const { rng, recipe } = this, pal = recipe.palette;
    this.sound('boom', 1);
    this.flash = 1; this.shake = 62; this.ring = 0; this.glass = 0;
    this.shock(CX, CY, { size: 1300, life: 0.75, width: 46, color: '#ffffff' });
    this.shock(CX, CY, { size: 900, life: 1.0, width: 26 });
    const swirl = recipe.ending === 'blackhole';
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - CX, dy = this.y[i] - CY, a = Math.atan2(dy, dx) + rng.range(-0.25, 0.25);
      const v = swirl ? rng.range(500, 2100) : rng.range(700, 2700);
      this.vx[i] = Math.cos(a) * v; this.vy[i] = Math.sin(a) * v - (swirl ? 0 : 250);
    }
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * TAU, v = rng.range(500, 1500);
      this.shards.push({ x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R, a, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, rot: 0, vr: rng.range(-9, 9), age: 0, len: TAU / 30 * rng.range(0.6, 0.95) });
    }
    this.burst(CX, CY, 150, 1900, { size: 11, life: 1.1, g: 300, drag: 1.8 });
    this.burst(CX, CY, 40, 1300, { size: 20, life: 0.8, color: '#ffffff', g: 0 });
    // The counter's digits get thrown around too.
    this.digits = String(recipe.max.toLocaleString('en-US')).split('').map((ch, i, all) => ({
      ch, ox: (i - (all.length - 1) / 2), vx: (i - (all.length - 1) / 2) * 190 + rng.range(-80, 80), vy: rng.range(-900, -450), vr: rng.range(-7, 7),
    }));
    this.glow = pal.glow;
  }

  afterFrame(tau) {
    const { rng, recipe, end } = this, ending = recipe.ending;
    this.tension = 0; this.wind = 0; this.strike = 0; this.since = 9; this.toHit = 9;
    if (!this.done.has('boom')) { this.done.add('boom'); this.boom(); }
    this.tau = tau;

    this.once('reset', tau, ending === 'burnt' ? 2.45 : REFORM, () => {
      this.resetHero(); this.fill = 0;
      Object.assign(end, { x: 0, y: 0, s: 1, rot: 0, sx: 1, sy: 1, soot: 0, show: 1 });
    });
    if (this.phase === 'reform' || this.done.has('reset')) this.idle = this.t - recipe.duration;

    this.moveLoose(tau, ending);
    this[ending](tau, end);

    this.once('ringback', tau, REFORM - 0.1, () => this.sound('draw', 0.5));
    this.ring = smooth(ramp(tau, REFORM - 0.1, REFORM + 0.65));
    this.once('ball', tau, REFORM + 0.55, () => {
      this.placeFirstBall(); this.r = this.radiusFor(1); this.sound('drop', 0.6, 1.25); this.pop = 0.8;
      this.burst(START.x, START.y, 10, 260, { size: 5, life: 0.4, g: 0 });
    });
    if (this.done.has('ball')) this.leadShow = clamp(backOut(ramp(tau, REFORM + 0.55, REFORM + 0.95)), 0, 1.3);

    this.sqv += (-this.sq * 620 - this.sqv * 20) * DT;
    this.sq = clamp(this.sq + this.sqv * DT, -0.3, 0.35);
    this.hero.update(this);
  }

  moveLoose(tau, ending) {
    if (this.done.has('ball')) return;
    const { x, y, vx, vy } = this;
    const hole = ending === 'blackhole';
    const drag = Math.exp(-(hole ? 2.6 : 0.7) * DT);
    for (let i = 0; i < this.n; i++) {
      if (this.dead[i]) continue;
      if (hole && tau > 0.55) {
        const u = clamp((tau - 0.55) / 1.45);
        const dx = CX - x[i], dy = CY - y[i], d = Math.hypot(dx, dy) || 1;
        const pull = 250 + 3300 * u * u, turn = 950 * (1 - u * 0.5), k = 0.1;
        vx[i] += ((dx / d) * pull - (dy / d) * turn - vx[i]) * k;
        vy[i] += ((dy / d) * pull + (dx / d) * turn - vy[i]) * k;
        if (d < 26 + pull * DT) { this.dead[i] = 1; continue; }
      } else {
        vx[i] *= drag; vy[i] = vy[i] * drag + (hole ? 0 : 1250 * DT);
      }
      x[i] += vx[i] * DT; y[i] += vy[i] * DT;
      if (y[i] > H + 60 || (!hole && (x[i] < -300 || x[i] > W + 300))) this.dead[i] = 1;
    }
    if (hole && tau > 2.1) this.dead.fill(1);
  }

  heroReturns(tau, end) {
    end.show = tau > REFORM ? 1 : 0;
    if (tau <= REFORM) return;
    this.once('return', tau, REFORM, () => this.sound('popin', 0.7));
    const s = backOut(ramp(tau, REFORM, REFORM + 0.45));
    Object.assign(end, { x: 0, y: 0, rot: 0, s: 1, sx: s, sy: s });
  }

  // Ending 1: the character smacks into your screen and slides down it.
  splat(tau, end) {
    if (tau > 2.6) { this.heroReturns(tau, end); this.glass = 0; return; }
    const fly = easeIn(ramp(tau, 0.12, 0.6));
    end.s = lerp(1, 3.1, fly);
    end.rot = fly * TAU;
    const slide = easeIn(ramp(tau, 0.95, 2.4));
    end.x = (CX - this.hero.x) * fly;
    end.y = (820 - this.hero.y) * fly + slide * 1900;
    this.face.dizzy = tau > 0.6 ? 1 : 0;
    this.once('splat', tau, 0.6, () => { this.sound('splat', 1); this.shake = 48; this.glass = 1; this.sqv = 7; this.sq = 0.3; });
    this.once('slide', tau, 1.0, () => this.sound('squeak', 0.6));
    if (tau > 0.6) { end.sx = 1.1; end.sy = 0.92 + 0.12 * slide; end.rot = Math.sin(tau * 3) * 0.05; }
    if (tau > 2.1) this.glass = 1 - ramp(tau, 2.1, 2.6);
  }

  // Ending 2: everything is sucked into a black hole that becomes the first ball.
  blackhole(tau, end) {
    this.once('suck', tau, 0.5, () => this.sound('suck', 0.9));
    this.hole = tau > 0.4 && tau < 2.35 ? smooth(ramp(tau, 0.4, 1.0)) * (1 - smooth(ramp(tau, 2.1, 2.35))) : 0;
    if (tau > 0.55 && tau < 2.0 && this.frame % 2 === 0) {
      const a = rngAngle(this), d = this.rng.range(300, 620);
      this.spark(CX + Math.cos(a) * d, CY + Math.sin(a) * d, -Math.cos(a) * d * 2, -Math.sin(a) * d * 2, { life: 0.42, g: 0, drag: 0, size: 6 });
    }
    this.once('blip', tau, 2.15, () => {
      this.sound('sparkle', 0.8); this.flash = 0.35; this.shock(CX, CY, { size: 620, life: 0.7, width: 18 });
      this.burst(CX, CY, 46, 900, { size: 7, life: 0.7, g: 0 });
    });
    if (tau > 2.3) { this.heroReturns(tau, end); return; }
    const out = easeOut(ramp(tau, 0, 0.6)), u = ramp(tau, 0.6, 2.05), pull = easeIn(u);
    const ang = -1.2 + u * u * 11, rad = 250 * out * (1 - pull);
    end.x = Math.cos(ang) * rad + (CX - this.hero.x) * pull;
    end.y = Math.sin(ang) * rad + (CY - this.hero.y) * pull;
    end.rot = out * 1.5 + u * u * 14;
    end.s = Math.max(0.001, 1 - pull);
    end.show = tau < 2.05 ? 1 : 0;
    this.face.dizzy = tau > 0.8 ? 1 : 0;
  }

  // Ending 3: smoke clears, the character is burnt black and just blinks.
  burnt(tau, end) {
    const hx = this.hero.x, hy = this.hero.y;
    if (tau < 1.5 && this.frame % 3 === 0) this.spark(hx + this.rng.range(-130, 130), hy + this.rng.range(-120, 60), this.rng.range(-30, 30), this.rng.range(-190, -80), { type: 'smoke', size: 46, life: 1.2, g: -60, color: '#8a8190' });
    this.once('cough', tau, 1.25, () => {
      this.sound('cough', 0.9); this.sqv = -5;
      for (let i = 0; i < 9; i++) this.spark(hx, hy - 10, this.rng.range(-170, 170), this.rng.range(-240, -60), { type: 'smoke', size: 36, life: 0.9, g: -80, color: '#a79eae' });
    });
    if (tau < 2.45) {
      end.soot = 1;
      end.rot = Math.sin(tau * 46) * 0.13 * ramp(tau, 2.0, 2.4);
    }
    this.once('rattle', tau, 2.0, () => this.sound('rattle', 0.7));
    this.once('clean', tau, 2.45, () => {
      this.sound('popin', 0.8); this.sqv = -5;
      for (let i = 0; i < 26; i++) { const a = rngAngle(this), v = this.rng.range(120, 460); this.spark(hx, hy, Math.cos(a) * v, Math.sin(a) * v, { type: 'smoke', size: 50, life: 0.75, g: 0, drag: 3, color: '#3b3440' }); }
    });
  }

  // Ending 4: launched like a rocket, fireworks, then falls back into place.
  rocket(tau, end) {
    const lift = easeIn(ramp(tau, 0.15, 0.95));
    this.once('launch', tau, 0.1, () => this.sound('launch', 0.8));
    if (tau < 0.95) {
      end.y = -1500 * lift; end.sy = 1 + 0.35 * lift; end.sx = 1 - 0.18 * lift; end.rot = Math.sin(tau * 40) * 0.05;
      for (let i = 0; i < 4; i++) this.spark(this.hero.x + this.rng.range(-50, 50), this.hero.y + end.y + 130, this.rng.range(-120, 120), this.rng.range(300, 900), { size: 13, life: 0.5, g: 0, color: this.rng.pick(['#ffd166', '#ff8c42', '#ffffff']) });
    } else end.show = tau > 2.55 ? 1 : 0;
    [[1.05, 330, 560], [1.35, 770, 480], [1.65, 520, 820], [1.95, 800, 1010], [2.05, 280, 1040]].forEach(([at, x, y], i) => this.once('fw' + i, tau, at, () => {
      const color = recipeColor(this, i);
      this.sound('firework', 0.8, 0.9 + 0.12 * i, (x - CX) / 700); this.shake += 7; this.pulse = 1;
      this.shock(x, y, { size: 300, life: 0.5, width: 8, color });
      this.burst(x, y, 44, 780, { size: 10, life: 0.95, g: 330, drag: 2.4, color });
      this.burst(x, y, 16, 420, { size: 7, life: 0.7, g: 330, drag: 2.4, color: '#ffffff' });
    }));
    if (tau > 2.55) {
      const u = ramp(tau, 2.55, 3.1);
      end.y = -1600 * (1 - u * u); end.sx = 1 - 0.12 * (1 - u); end.sy = 1 + 0.2 * (1 - u); end.rot = 0;
      this.once('land', tau, 3.1, () => { this.sound('thud', 0.9); this.shake += 16; this.sqv = 7; this.burst(this.hero.x, this.hero.y + 120, 16, 420, { size: 6, life: 0.4 }); });
    }
  }

  // ---- expression and effects --------------------------------------------------

  updateFace(t, tau) {
    const f = this.face, h = this.hero;
    let tx = 0, ty = 0, lid = 0, brow = 0, pupil = 1;
    const after = tau >= 0;
    if (!after || tau > REFORM + 0.6) {
      const i = this.n > 40 ? (Math.floor(t * 1.4) * 37) % this.n : 0;
      const dx = this.x[i] - h.x, dy = this.y[i] - (h.y - 60), d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 160);
      tx = (dx / d) * reach; ty = (dy / d) * reach;
    }
    if (tau > REFORM) { tx *= smooth(ramp(tau, REFORM + 0.6, REFORM + 1)); ty = lerp(0, ty, smooth(ramp(tau, REFORM + 0.6, REFORM + 1))); }
    if (!after) {
      const missed = t > this.beats[0].t && t < this.beats[1].t - 0.5;
      if (missed) { lid = 0.42; brow = -0.9; }
      else if (this.wind > 0.1) { brow = -1; lid = 0.18; pupil = 1.15; }
      else if (this.since < 0.6 && this.n > 1) { lid = 0.3; brow = 0.3; }
      if (this.fill > 0.55) { brow = Math.max(brow, 0.5); }
      if (this.phase === 'full') { lid = -0.15; brow = 1; pupil = lerp(0.75, 0.35, this.tension); tx = Math.sin(t * 9) * 0.7 * (1 - this.tension); ty = Math.sin(t * 6.3) * 0.3; }
    } else if (this.recipe.ending === 'burnt' && tau < 2.45) { pupil = 0.55; lid = -0.1; }
    // Natural blinking, plus the comic slow blink after the explosion.
    const b = t % 2.9;
    let blink = b < 0.13 && this.phase !== 'full' && t > 0.5 && !(tau > REFORM) ? Math.sin((b / 0.13) * Math.PI) : 0;
    if (this.recipe.ending === 'burnt') for (const at of [0.75, 1.0, 1.75]) if (tau > at && tau < at + 0.16) blink = 1;
    const k = 0.22;
    f.lx += (tx - f.lx) * k; f.ly += (ty - f.ly) * k;
    f.lid += (lid - f.lid) * k; f.brow += (brow - f.brow) * k; f.pupil += (pupil - f.pupil) * k;
    f.blink = blink;
    if (this.done.has('reset') || !after) f.dizzy = 0;
  }

  updateEffects() {
    const step = (p) => {
      p.age += DT;
      p.vy += (p.g || 0) * DT;
      if (p.drag) { const d = Math.exp(-p.drag * DT); p.vx *= d; p.vy *= d; }
      p.x += (p.vx || 0) * DT; p.y += (p.vy || 0) * DT; p.rot += (p.vr || 0) * DT;
    };
    for (const p of this.parts) step(p);
    for (const p of this.shards) { p.g = 900; step(p); }
    for (const s of this.shocks) s.age += DT;
    this.parts = this.parts.filter((p) => p.age < p.life);
    this.shocks = this.shocks.filter((s) => s.age < s.life);
    this.shards = this.shards.filter((s) => s.age < 2.2);
  }
}

const rngAngle = (S) => S.rng.range(0, TAU);
const recipeColor = (S, i) => S.recipe.palette.balls[i % S.recipe.palette.balls.length];

function segDist(c, px, py) {
  const ex = c.bx - c.ax, ey = c.by - c.ay, L2 = ex * ex + ey * ey;
  const u = L2 > 0 ? clamp(((px - c.ax) * ex + (py - c.ay) * ey) / L2) : 0;
  return Math.hypot(px - c.ax - ex * u, py - c.ay - ey * u);
}
