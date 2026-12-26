import { TAU, clamp, lerp, smooth, light, dark, fade, mix, makeRng } from './util.js';
import { W, H, CX, CY, FPS } from './sim.js';
import { Scene } from './scene.js';

// Bead dance: rings of beads bounce on a steel plate. Every ring has its own
// rhythm, so the shape breaks into waves, and at the end they all land together.
// Every bounce is a true falling curve, and rings that fly higher take longer.

const LOOP = 24;        // seconds
const TAIL = 1.0;       // the big landing comes this long before the end of the video
const FIRST = 15;       // the slowest ring bounces this many times, the next one once more, and so on
const HIGH = 700;       // how high the slowest ring flies
const PLATE = 1205, REACH = 408, TILT = 0.4;
const RINGS = { small: 24, medium: 21, big: 17 };
const SIZE = { small: 8.2, medium: 9.6, big: 12 };

// Outlines around the centre, one full turn, largest distance 1.
const FIGURES = {
  star: () => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.5 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; }),
  heart: () => Array.from({ length: 90 }, (_, i) => { const a = (i / 90) * TAU; return [(16 * Math.sin(a) ** 3) / 17, (-(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) - 2) / 17]; }),
  flower: () => Array.from({ length: 120 }, (_, i) => { const a = (i / 120) * TAU, r = 0.7 + 0.3 * Math.cos(6 * a); return [Math.cos(a) * r, Math.sin(a) * r]; }),
  ninja: () => Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4 + (i % 2 ? 0.3 : 0), r = i % 2 ? 0.4 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; }),
};

// Points spread evenly along the outline.
function along(pts, count) {
  const at = [0]; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const out = []; let k = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * at[pts.length]; while (at[k + 1] < s) k++;
    const a = pts[k], b = pts[(k + 1) % pts.length], u = (s - at[k]) / (at[k + 1] - at[k]); out.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
  }
  return out;
}

export class BeadSim {
  constructor(recipe) {
    this.recipe = recipe; this.frame = 0; this.t = 0; this.done = false; this.events = []; this.phase = 'play';
    this.shake = 0; this.flash = 0; this.pulse = 0; this.parts = []; this.shocks = [];
    const rng = this.rng = makeRng(recipe.seed ^ 0x51f15e), K = this.K = RINGS[recipe.balls], pts = FIGURES[recipe.figure]();
    this.up = rng.f() < 0.7; // the outside flies highest, like a bowl, or the middle, like a mountain
    this.turnWay = rng.sign(); this.face = recipe.figure === 'heart' ? 0 : rng.range(0, TAU);
    this.rings = []; const per = { small: 5.2, medium: 5, big: 4.6 }[recipe.balls];
    for (let k = 0; k < K; k++) {
      const n = k ? Math.round(k * per) : 1, u = k / (K - 1), order = this.up ? K - 1 - k : k, hits = FIRST + order, P = LOOP / hits;
      this.rings.push({ k, hits, top: HIGH * (FIRST / hits) ** 1.1, P, u, pts: along(pts, n).map(([x, z]) => [x * u * REACH, z * u * REACH]), lit: 0, y: 0, count: 0, color: (recipe.firstColor + Math.round(k * 0.42)) % 12 });
    }
    this.count = this.rings.reduce((n, r) => n + r.pts.length, 0);
    this.place();
  }
  get progress() { return Math.min(1, this.t / LOOP); }
  get spin() { return this.face + this.turnWay * (this.t / LOOP) * TAU; }
  sound(name, gain = 1, rate = 1, pan = 0) { if (this.events.length < 14) this.events.push({ name, gain, rate, pan }); }

  place() {
    const now = this.t + TAIL; let landed = 0;
    for (const r of this.rings) {
      const b = (now / r.P) % 1, n = Math.floor(now / r.P + 1e-7); r.y = r.top * 4 * b * (1 - b);
      if (this.frame && n > r.count) { landed++; r.lit = 1; r.hit = true; } else r.hit = false;
      r.count = n;
    }
    return landed;
  }

  step() {
    const dt = 1 / FPS; this.events.length = 0; this.frame++; this.t = this.frame * dt;
    if (this.frame >= LOOP * FPS) { this.done = true; return; }
    this.shake *= Math.exp(-7 * dt); this.flash *= Math.exp(-6 * dt); this.pulse *= Math.exp(-4 * dt);
    for (const r of this.rings) r.lit *= Math.exp(-5.5 * dt);
    const landed = this.place(), K = this.K;
    if (landed === K) this.finale();
    else for (const r of this.rings) if (r.hit) {
      // Each ring has its own note, so the waves you see are the melody you hear.
      const note = Math.round((this.up ? 1 - r.u : r.u) * 17), scale = [0, 2, 4, 7, 9];
      this.sound('bead', 0.34 + (landed > 4 ? 0.1 : 0), 2 ** ((scale[note % 5] + 12 * Math.floor(note / 5) - 12) / 12), Math.sin(r.k * 2.4) * 0.5);
    }
    // Moments when a big part of the shape lands as one.
    if (landed > 4 && landed < K) { this.sound('m-press', 0.6 + 0.6 * (landed / K), 1.2); this.shake = 5 + 12 * (landed / K); this.pulse = Math.max(this.pulse, 0.3 + landed / K / 2); this.wave(0.7, -1); }
    const move = (p) => { p.age += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; };
    this.parts.forEach(move); this.parts = this.parts.filter((p) => p.age < p.life); for (const s of this.shocks) s.age += dt; this.shocks = this.shocks.filter((s) => s.age < s.life);
  }
  wave(size, color) { this.shocks.push({ age: 0, life: 0.6, size, color }); }
  finale() {
    this.sound('boom', 0.85, 1.15); this.sound('sparkle', 0.7); this.sound('chime', 0.6); this.shake = 34; this.flash = 0.28; this.pulse = 1; this.wave(1.25, -1); this.wave(0.95, this.recipe.firstColor);
    const { rng } = this;
    for (let i = 0; i < 150; i++) { const a = rng.range(0, TAU), v = rng.range(250, 1000), d = rng.range(80, REACH); this.parts.push({ x: CX + Math.cos(a) * d, y: PLATE + Math.sin(a) * d * TILT, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.4 - rng.range(200, 1000), g: 1700, age: 0, life: rng.range(0.35, 0.9), size: 9, color: i % 12, drag: 0 }); }
  }
}

export class BeadScene extends Scene {
  // A round plate of the chosen metal, seen from the front and a little above.
  plateArt() {
    const { c, style: s } = this, rx = 470, ry = rx * TILT;
    c.save(); c.translate(CX, PLATE);
    c.beginPath(); c.ellipse(0, 22, rx, ry, 0, 0, TAU); c.fillStyle = mix(s.body, '#000000', 0.55); c.fill();
    const g = c.createLinearGradient(-rx, -ry, rx, ry); g.addColorStop(0, mix(s.body, '#04040a', 0.55)); g.addColorStop(0.5, mix(s.body, '#04040a', 0.82)); g.addColorStop(1, mix(s.body, '#04040a', 0.66));
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fillStyle = g; c.fill();
    // Brushed metal: light fans out from the middle.
    c.save(); c.clip(); c.scale(1, TILT); c.globalCompositeOperation = 'lighter';
    for (const [a, w, q] of [[-0.5, 0.3, 0.1], [0.55, 0.16, 0.07], [Math.PI - 0.4, 0.34, 0.08], [Math.PI + 0.75, 0.2, 0.06]]) for (const [m, o] of [[1, 0.5], [0.55, 0.5]]) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, rx, a - w * m, a + w * m); c.closePath(); c.fillStyle = fade(s.shine, q * o); c.fill(); }
    c.restore();
    c.beginPath(); c.ellipse(0, 0, rx - 1, ry - 1, 0, 0, TAU); c.lineWidth = 4; c.strokeStyle = s.glow || fade(s.shine, 0.75); c.stroke();
    c.beginPath(); c.ellipse(0, 0, rx - 14, ry - 7, 0, 0, TAU); c.lineWidth = 1.5; c.strokeStyle = fade(s.shine, 0.3); c.stroke();
    c.restore();
  }

  draw(S) {
    const { c, scale } = this, sh = S.recipe.border === 'shaky' || S.flash > 0.02 ? S.shake : 0, ca = Math.cos(S.spin), sa = Math.sin(S.spin), size = SIZE[S.recipe.balls], up = Math.sqrt(1 - TILT * TILT);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.drawImage(this.bg, 0, 0);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    const tint = this.colors[S.recipe.firstColor], g = c.createRadialGradient(CX, CY, 60, CX, CY, 820); g.addColorStop(0, fade(tint, 0.13 + 0.25 * S.pulse)); g.addColorStop(1, fade(tint, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.translate(Math.sin(S.t * 91) * sh * 0.6, Math.cos(S.t * 83) * sh * 0.6);
    this.plateArt();

    // Rings that just landed light up the plate.
    c.save(); c.beginPath(); c.ellipse(CX, PLATE, 470, 470 * TILT, 0, 0, TAU); c.clip(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
    for (const r of S.rings) {
      if (r.lit < 0.04 || r.pts.length < 3) continue;
      c.beginPath(); for (const [x, z] of r.pts) { const X = x * ca - z * sa, Z = x * sa + z * ca, p = this.near(Z, 0); c.lineTo(CX + X * p, PLATE + Z * TILT * p); } c.closePath();
      c.lineWidth = 16; c.strokeStyle = fade(this.colors[r.color], 0.3 * r.lit); c.stroke(); c.lineWidth = 4; c.strokeStyle = light(this.colors[r.color], 0.4, 0.55 * r.lit); c.stroke();
    }
    for (const s of S.shocks) { const u = s.age / s.life, q = 470 * s.size * (1 - (1 - u) ** 3); c.beginPath(); c.ellipse(CX, PLATE, q, q * TILT, 0, 0, TAU); c.lineWidth = 34 * (1 - u) + 1; c.strokeStyle = fade(s.color < 0 ? '#ffffff' : this.colors[s.color], 0.6 * (1 - u)); c.stroke(); }
    c.globalCompositeOperation = 'source-over';

    const list = [];
    for (const r of S.rings) for (const [x, z] of r.pts) { const X = x * ca - z * sa, Z = x * sa + z * ca, p = this.near(Z, r.y); list.push([Z * up + r.y * TILT, CX + X * p, PLATE + Z * TILT * p, r.y * up * p, size * p, r]); }
    list.sort((a, b) => a[0] - b[0]);
    // Their mirror image in the plate.
    for (const [, x, y, h, r, ring] of list) { const a = 0.34 * (1 - h / 420); if (a <= 0.02) continue; c.globalAlpha = a; this.stamp(x, y + h + r, r, ring.color); }
    c.globalAlpha = 1; c.restore();
    for (const [, x, y, h, r, ring] of list) { this.stamp(x, y - h - r, r, ring.color); if (ring.lit > 0.25) { c.globalAlpha = (ring.lit - 0.25) * 0.55; this.stamp(x, y - h - r, r, this.colors.length); c.globalAlpha = 1; } }
    this.particles(S);
    this.bloom();
    if (S.flash > 0.01) { c.globalAlpha = S.flash; c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    this.watermark();
  }
  // Closer beads are a little bigger.
  near(z, y) { return 1500 / (1500 - z * 0.9 - y * 0.12); }
}
