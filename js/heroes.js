import { TAU, clamp, lerp, smooth, easeOut, light, dark, fade, mix } from './util.js';
import { CX, CY, R } from './sim.js';

// Each character has:
//   update(S)     pose for this frame
//   colliders(S)  solid parts the balls bounce off (capsules)
//   target(S,b)   where the ball is when the action lands
//   hit(S,b)      the action itself
//   emit(S)       [x, y, vx, vy] of a newly made ball
//   body(c,S) and face(c,S)   drawing, in coordinates centred on the character

// ---- drawing helpers ---------------------------------------------------------

function gloss(c, x, y, rx, ry, col) {
  const g = c.createRadialGradient(x - rx * 0.35, y - ry * 0.5, 2, x, y, Math.max(rx, ry) * 1.25);
  g.addColorStop(0, light(col, 0.42)); g.addColorStop(0.45, col); g.addColorStop(1, dark(col, 0.5));
  return g;
}
function ellipse(c, x, y, rx, ry, fill, rot = 0) {
  c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  c.fillStyle = fill; c.fill();
}
function blob(c, x, y, rx, ry, col) {
  ellipse(c, x, y, rx, ry, gloss(c, x, y, rx, ry, col));
  ellipse(c, x - rx * 0.38, y - ry * 0.62, rx * 0.26, ry * 0.12, 'rgba(255,255,255,.4)', -0.45);
}
function line(c, pts, width, color) {
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = width; c.strokeStyle = color; c.stroke();
}
function rrect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

function eye(c, x, y, r, S, lidColor, o = {}) {
  const f = S.face;
  c.save();
  ellipse(c, x, y + r * 0.08, r * 1.05, r * 1.05, 'rgba(0,0,0,.28)');
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  const g = c.createRadialGradient(x - r * 0.2, y - r * 0.3, r * 0.2, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#f4f3fb'); g.addColorStop(1, '#b9b6d2');
  c.fillStyle = g; c.fill(); c.clip();
  if (f.dizzy) {
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = i * 0.32 + S.t * 9, d = (i / 60) * r * 0.86;
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    c.lineWidth = r * 0.1; c.strokeStyle = '#2b2140'; c.stroke();
  } else {
    const px = x + f.lx * r * 0.4, py = y + f.ly * r * 0.4, pr = r * 0.5 * f.pupil;
    if (o.iris) {
      const ir = r * 0.62;
      const ig = c.createRadialGradient(px, py, ir * 0.2, px, py, ir);
      ig.addColorStop(0, light(o.iris, 0.35)); ig.addColorStop(0.8, o.iris); ig.addColorStop(1, dark(o.iris, 0.5));
      ellipse(c, px, py, ir, ir, ig);
    }
    ellipse(c, px, py, o.slit ? pr * 0.5 : pr, o.slit ? pr * 1.25 : pr, '#140c22');
    ellipse(c, px - r * 0.17, py - r * 0.2, r * 0.15, r * 0.15, '#fff');
    ellipse(c, px + r * 0.14, py + r * 0.15, r * 0.07, r * 0.07, 'rgba(255,255,255,.75)');
  }
  // Eyelids: tilt = mood. Angry tilts in, worried tilts out.
  const lid = clamp(Math.max(f.lid, f.blink || 0), 0, 1);
  if (lid > 0.02 && !f.dizzy) {
    const tilt = clamp(f.brow, -1, 1) * 0.3 * (o.side || 0) * (1 - lid);
    c.translate(x, y); c.rotate(tilt);
    c.fillStyle = lidColor; c.fillRect(-r * 1.6, -r * 2.4, r * 3.2, r * 1.4 + lid * r * 2);
    c.fillStyle = 'rgba(0,0,0,.25)'; if (lid < 0.85) c.fillRect(-r * 1.6, -r + lid * r * 2 - r * 0.08, r * 3.2, r * 0.09);
    if (lid > 0.85 && o.side) { c.beginPath(); c.arc(0, -r * 0.35, r * 0.75, 0.5, Math.PI - 0.5); c.lineWidth = r * 0.17; c.lineCap = 'round'; c.strokeStyle = 'rgba(20,8,24,.75)'; c.stroke(); }
  }
  c.restore();
}

function brow(c, x, y, w, S, side, color, thick = 14) {
  const b = clamp(S.face.brow, -1, 1), a = b * 0.38 * side;
  c.save(); c.translate(x, y - Math.max(0, b) * 16 + Math.max(0, -b) * 8); c.rotate(a);
  line(c, [-w / 2, 0, w / 2, 0], thick, color); c.restore();
}
function sweat(c, S, x, y) {
  if (S.tension < 0.05) return;
  for (let i = 0; i < 2; i++) {
    const u = (S.t * 1.7 + i * 0.5) % 1, sx = x * (i ? -1 : 1), sy = y + u * 90;
    c.globalAlpha = (1 - u) * 0.95;
    c.beginPath(); c.moveTo(sx, sy - 20); c.quadraticCurveTo(sx + 15, sy + 4, sx, sy + 11); c.quadraticCurveTo(sx - 15, sy + 4, sx, sy - 20);
    c.fillStyle = '#9be4ff'; c.fill(); c.globalAlpha = 1;
  }
}
// A mouth that opens and closes. open 0..1, mood -1 sad .. 1 happy.
function mouth(c, x, y, w, open, mood, o = {}) {
  c.beginPath();
  if (open < 0.06) {
    c.moveTo(x - w / 2, y - mood * w * 0.1); c.quadraticCurveTo(x, y + mood * w * 0.28, x + w / 2, y - mood * w * 0.1);
    c.lineWidth = o.line || 9; c.lineCap = 'round'; c.strokeStyle = '#2a1322'; c.stroke(); return;
  }
  const h = w * 0.85 * open;
  c.moveTo(x - w / 2, y); c.quadraticCurveTo(x, y - h * 0.5, x + w / 2, y);
  c.bezierCurveTo(x + w * 0.5, y + h, x - w * 0.5, y + h, x - w / 2, y); c.closePath();
  c.fillStyle = '#3a0c1c'; c.fill();
  c.save(); c.clip();
  ellipse(c, x, y + h * 0.75, w * 0.32, h * 0.36, '#ff6b86');
  if (o.teeth) { c.fillStyle = '#fff'; for (const s of [-1, 1]) { rrect(c, x + s * w * 0.17 - w * 0.08, y - h * 0.42, w * 0.16, h * 0.42 + 8, 5); c.fill(); } }
  c.restore();
}

const cap = (ax, ay, bx, by, r) => ({ ax, ay, bx, by, r });
const ball = (x, y, r) => cap(x, y, x, y, r);
const fan = (S, x, y, a, spread, lo, hi) => {
  const d = a + S.rng.range(-spread, spread), v = S.rng.range(lo, hi);
  return [x + S.rng.range(-14, 14), y + S.rng.range(-14, 14), Math.cos(d) * v, Math.sin(d) * v];
};
const UP = -Math.PI / 2;

class Hero {
  constructor(color) {
    this.color = color; this.x = CX; this.y = CY; this.delay = 0.02;
    this.pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  }
  squash(S, swell = 0) {
    const w = 1 + swell * S.fill + 0.05 * S.tension;
    this.pose.sx = w * (1 + S.sq * 0.8); this.pose.sy = w * (1 - S.sq);
  }
  body() {} face() {}
}

// ---- 1. Frog: grabs with the tongue, swallows, burps up a fountain -------------

class Frog extends Hero {
  constructor(c) {
    super(c); this.y = CY + 262; this.delay = 0.2; this.swallows = true; this.windSound = 'stretch';
    this.tx = 0; this.ty = -200; this.kick = [400, -60];
  }
  update(S) {
    this.squash(S, 0.1); this.pose.dy = Math.sin(S.idle * 2.4) * 3;
    const u = S.since, b = S.beat;
    // Tongue: out in a snap, sticks, then reels back in.
    if (S.toHit < 0.09 && b.aim) { this.aim(b.aim); this.tongue = 1 - S.toHit / 0.09; }
    else this.tongue = b?.aim && u < 0.16 ? 1 - smooth(u / 0.16) : 0;
    this.burp = u > 0.18 && u < 0.62 && !b.miss ? Math.sin(((u - 0.18) / 0.44) * Math.PI) : 0;
  }
  aim(a) { this.tx = a[0] - this.x; this.ty = a[1] - this.y - this.pose.dy; }
  target(S, b) {
    if (b.miss) return [S.x[0] > CX ? CX - 190 : CX + 190, CY - 60];
    if (b.k === 0) return [CX + S.rng.range(-90, 90), CY - 70];
    return S.ballNear(CX + S.rng.range(-180, 180), CY - 130 + S.fill * 120);
  }
  hit(S, b) {
    S.sound('tongue', 0.8); S.shock(b.aim[0], b.aim[1], { size: 90, life: 0.25, width: 8, color: '#ffffff' });
    if (!b.miss) S.burst(b.aim[0], b.aim[1], 8, 380, { size: 6 });
  }
  release(S) { S.sound('gulp', 0.9, 1 - 0.25 * S.fill); S.sqv = 5; S.kick(CX, this.y - 100, 520, 950); }
  mouth() { return [this.x + this.tx * this.tongue, this.y - 34 + (this.ty + 34) * this.tongue]; }
  emit(S) { return fan(S, this.x, this.y - 150, UP, 0.62, 700, 1500); }
  colliders() {
    const { x, y } = this, w = this.pose.sx, h = this.pose.sy;
    return [cap(x - 45 * w, y + 5, x + 45 * w, y + 5, 124 * h), ball(x - 80 * w, y - 108 * h, 54), ball(x + 80 * w, y - 108 * h, 54)];
  }
  body(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) { ellipse(c, s * 128, 100, 66, 38, gloss(c, s * 128, 100, 66, 38, dark(k, 0) && k), s * 0.35); ellipse(c, s * 118, 134, 58, 18, gloss(c, s * 118, 134, 58, 18, k)); }
    blob(c, 0, 5, 170, 132, k);
    ellipse(c, 0, 58, 112, 76, light(k, 0.62, 0.85));
    for (const [x, y, r] of [[-128, -22, 13], [-108, 12, 8], [130, -12, 11], [112, 20, 7]]) ellipse(c, x, y, r, r * 0.8, dark(k, 0.28, 0.5));
    for (const s of [-1, 1]) blob(c, s * 80, -108, 55, 52, k);
    const puff = S.wind;
    if (puff > 0.05) for (const s of [-1, 1]) blob(c, s * 132, -6, 44 * puff, 38 * puff, light(k, 0) && k);
  }
  face(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) eye(c, s * 80, -112, 40, S, k, { side: s });
    for (const s of [-1, 1]) ellipse(c, s * 116, -30, 22, 13, 'rgba(255,90,120,.4)');
    ellipse(c, -13, -50, 4, 5, dark(k, 0.6)); ellipse(c, 13, -50, 4, 5, dark(k, 0.6));
    const open = Math.max(this.tongue * 0.55, this.burp * 0.9);
    mouth(c, 0, -26, 150, open, S.phase === 'full' ? -0.7 : S.face.brow < -0.5 ? -0.3 : 0.8);
    if (this.tongue > 0.02) {
      const ex = this.tx * this.tongue, ey = -10 + (this.ty + 10) * this.tongue;
      c.beginPath(); c.moveTo(0, -10); c.quadraticCurveTo(ex * 0.2, ey * 0.7, ex, ey);
      c.lineCap = 'round'; c.lineWidth = 30; c.strokeStyle = '#c93a5e'; c.stroke();
      c.lineWidth = 19; c.strokeStyle = '#ff6f8f'; c.stroke();
      ellipse(c, ex, ey, 27, 25, '#ff6f8f'); ellipse(c, ex - 8, ey - 9, 8, 6, 'rgba(255,255,255,.6)');
    }
    sweat(c, S, 152, -110);
  }
}

// ---- 2. Cat: slaps balls out of the air ------------------------------------------

class Cat extends Hero {
  constructor(c) { super(c); this.y = CY + 60; this.windSound = 'wind'; this.side = 1; this.kick = [-440, -40]; this.reach = [0, 0]; }
  update(S) {
    this.squash(S, 0.06); this.pose.rot = Math.sin(S.idle * 1.8) * 0.03;
    const a = S.beat?.aim; this.paws = [];
    if (a) this.side = a[0] < CX ? -1 : 1;
    for (const s of [-1, 1]) {
      const rest = [s * 128, 132 + Math.sin(S.idle * 2.6 + s) * 5];
      let p = rest;
      if (a && s === this.side) {
        const to = [a[0] - this.x, a[1] - this.y], back = [s * 215, 40];
        if (S.wind > 0 && S.since > 0.42) p = [lerp(rest[0], back[0], S.wind), lerp(rest[1], back[1], S.wind)];
        else if (S.since < 0.45) { const u = smooth((S.since - 0.05) / 0.4); p = [lerp(to[0], rest[0], u), lerp(to[1], rest[1], u)]; }
      }
      this.paws.push(p);
    }
  }
  target(S, b) {
    const s = b.miss ? (S.x[0] > CX ? -1 : 1) : S.rng.sign();
    if (b.k === 0 || b.miss) return [CX + s * 250, CY - 90];
    return S.ballNear(CX + s * S.rng.range(210, 300), CY + S.rng.range(-170, 60));
  }
  hit(S, b) {
    const [x, y] = b.aim; this.hitAt = b.aim;
    S.sound(b.miss ? 'whoosh' : 'slap', 0.9, 1, (x - CX) / 500);
    if (!b.miss) { S.kick(x, y, 420, 1300); S.shock(x, y, { size: 190, life: 0.35 }); S.burst(x, y, 16, 620); }
  }
  emit(S) { const [x, y] = this.hitAt || [CX, CY]; return fan(S, x, y, 0, Math.PI, 300, 1100); }
  colliders() {
    const { x, y } = this, w = this.pose.sx;
    return [ball(x, y, 138 * w), ball(x - 92, y - 118, 34), ball(x + 92, y - 118, 34),
      ...this.paws.map((p, i) => cap(x + (i ? 80 : -80), y + 78, x + p[0], y + p[1], 38))];
  }
  body(c, S) {
    const k = this.color, d = dark(k, 0.35);
    const tw = Math.sin(S.idle * 3) * 40;
    c.beginPath(); c.moveTo(60, 110); c.bezierCurveTo(120, 210, 210, 190, 200 + tw * 0.5, 110 + tw * 0.2);
    c.lineCap = 'round'; c.lineWidth = 32; c.strokeStyle = d; c.stroke();
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 38, -110); c.quadraticCurveTo(s * 100, -210, s * 122, -196); c.quadraticCurveTo(s * 146, -120, s * 128, -44); c.closePath();
      c.fillStyle = gloss(c, s * 95, -120, 60, 90, k); c.fill();
      c.beginPath(); c.moveTo(s * 66, -112); c.quadraticCurveTo(s * 100, -172, s * 113, -166); c.quadraticCurveTo(s * 126, -112, s * 114, -74); c.closePath();
      c.fillStyle = '#ff9fb0'; c.fill();
    }
    blob(c, 0, 0, 148, 134, k);
    for (const x of [-34, 0, 34]) line(c, [x, -126 + Math.abs(x) * 0.12, x * 0.8, -84], 13, fade(d, 0.8));
    for (const s of [-1, 1]) for (const y of [2, 32]) line(c, [s * 142, y, s * 108, y + 5], 11, fade(d, 0.7));
    ellipse(c, 0, 46, 66, 46, light(k, 0.7, 0.92));
    this.paws.forEach((p, i) => {
      const s = i ? 1 : -1;
      line(c, [s * 80, 78, p[0], p[1]], 54, d); line(c, [s * 80, 78, p[0], p[1]], 44, k);
      blob(c, p[0], p[1], 43, 39, k);
      for (const q of [-1, 0, 1]) ellipse(c, p[0] + q * 17, p[1] + 14, 7, 8, '#ff9fb0');
    });
  }
  face(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) { eye(c, s * 58, -26, 39, S, k, { side: s, slit: S.tension < 0.1, iris: '#ffd84a' }); brow(c, s * 58, -76, 62, S, s, dark(k, 0.6)); }
    c.beginPath(); c.moveTo(-14, 20); c.lineTo(14, 20); c.lineTo(0, 35); c.closePath(); c.fillStyle = '#ff6f8f'; c.fill();
    if (S.tension > 0 || S.strike > 0.3) mouth(c, 0, 48, 52, S.tension > 0 ? 0.8 : S.strike, 0, { teeth: true });
    else { mouth(c, -15, 40, 30, 0, 0.8, { line: 6 }); mouth(c, 15, 40, 30, 0, 0.8, { line: 6 }); }
    for (const s of [-1, 1]) for (const q of [-1, 1]) line(c, [s * 66, 42 + q * 9, s * 152, 38 + q * 22], 4, 'rgba(255,255,255,.65)');
    sweat(c, S, 128, -80);
  }
}

// ---- 3. Monster: gets poked in its one eye and sneezes ---------------------------------

class Monster extends Hero {
  constructor(c) { super(c); this.y = CY + 45; this.windSound = 'inhale'; this.kick = [380, -40]; this.delay = 0.05; }
  update(S) {
    this.squash(S, 0.06);
    const big = 1 + 0.2 * S.wind - 0.1 * S.strike; this.pose.sx *= big; this.pose.sy *= big;
    this.pose.dy = Math.sin(S.idle * 2.1) * 6; this.pose.rot = S.wind * Math.sin(S.t * 55) * 0.03;
    this.shut = Math.max(S.wind, S.strike > 0.12 ? 1 : 0);
  }
  target(S, b) { return b.miss ? [CX, CY - 200] : [this.x + S.rng.range(-30, 30), this.y - 155]; }
  hit(S, b) {
    S.sound(b.miss ? 'whoosh' : 'sneeze', b.miss ? 0.5 : 0.95, 1 - 0.2 * S.fill);
    if (b.miss) return;
    S.kick(this.x, this.y, 520, 1750); S.shock(this.x, this.y, { size: 420, life: 0.45, width: 20 });
    for (let i = 0; i < 26; i++) { const a = S.rng.range(0, TAU); S.spark(this.x + Math.cos(a) * 150, this.y + Math.sin(a) * 150, Math.cos(a) * 520, Math.sin(a) * 520, { color: this.color, size: 7 }); }
  }
  emit(S) { const a = S.rng.range(0, TAU), v = S.rng.range(500, 1250); return [this.x + Math.cos(a) * 178, this.y + Math.sin(a) * 178, Math.cos(a) * v, Math.sin(a) * v]; }
  colliders() { return [ball(this.x, this.y + this.pose.dy, 154 * this.pose.sx)]; }
  body(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 58, -118); c.quadraticCurveTo(s * 72, -205, s * 128, -200); c.quadraticCurveTo(s * 116, -140, s * 112, -94); c.closePath();
      const g = c.createLinearGradient(0, -200, 0, -100); g.addColorStop(0, '#fff4d6'); g.addColorStop(1, '#e0a85c'); c.fillStyle = g; c.fill();
      ellipse(c, s * 62, 146, 44, 24, gloss(c, s * 62, 146, 44, 24, k));
    }
    // Two layers of fur, moving slightly out of step.
    for (const [r, col, ph] of [[161, dark(k, 0.3), 0], [150, null, 1.4]]) {
      c.beginPath(); const N = 44;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU, w = Math.sin(S.idle * 5 + i * 1.7 + ph) * 3, tip = a + TAU / N / 2 + 0.05;
        const q = r - 13;
        if (!i) c.moveTo(Math.cos(a) * q, Math.sin(a) * q);
        else c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        if (i < N) c.lineTo(Math.cos(tip) * (r + 9 + w), Math.sin(tip) * (r + 9 + w));
      }
      c.closePath(); c.fillStyle = col || gloss(c, 0, 0, 160, 160, k); c.fill();
    }
  }
  face(c, S) {
    const f = S.face, save = f.lid;
    f.lid = Math.max(f.lid, this.shut * 0.97);
    eye(c, 0, -34, 80, S, this.color, { iris: '#ffb52e', side: 0 }); f.lid = save;
    if (this.shut > 0.5) { line(c, [-62, -48, -8, -30, -62, -12], 11, dark(this.color, 0.6)); line(c, [62, -48, 8, -30, 62, -12], 11, dark(this.color, 0.6)); }
    brow(c, 0, -128, 112, S, 0, dark(this.color, 0.55), 19);
    mouth(c, 0, 72, 104, S.strike > 0.1 ? 0.95 : S.wind * 0.5 + (S.tension ? 0.5 : 0), S.face.brow < -0.4 ? -0.7 : 0.7, { teeth: true });
    sweat(c, S, 112, -70);
  }
}

// ---- 4. Robot: two pneumatic fists --------------------------------------------------------

class Robot extends Hero {
  constructor(c) { super(c); this.y = CY + 30; this.windSound = 'servo'; this.kick = [430, -80]; }
  update(S) {
    this.squash(S, 0); this.pose.sx = 1 + S.sq * 0.25; this.pose.sy = 1 - S.sq * 0.25;
    this.ext = 62 - 42 * S.wind + (S.since < 0.6 ? 158 * (1 - smooth((S.since - 0.04) / 0.45)) : 0) + Math.sin(S.idle * 3) * 5;
  }
  target(S, b) { return b.miss ? [CX, CY - 260] : [CX + (b.k % 2 ? -1 : 1) * 376, this.y + 10]; }
  hit(S, b) {
    S.sound('clank', b.miss ? 0.5 : 0.95, 1 - 0.2 * S.fill);
    for (const s of [-1, 1]) {
      const x = this.x + s * 372;
      if (!b.miss) { S.kick(x, this.y, 400, 1250); S.shock(x, this.y, { size: 170, life: 0.35 }); }
      S.burst(x, this.y, b.miss ? 4 : 12, 640, { color: '#fff3b0', size: 5 });
    }
  }
  emit(S) { const s = S.rng.sign(); return fan(S, this.x + s * 352, this.y + S.rng.range(-70, 70), UP, 1.3, 400, 1200); }
  colliders() {
    const { x, y } = this, fx = 118 + this.ext + 28;
    return [cap(x - 42, y - 12, x + 42, y - 12, 102), cap(x - 60, y + 62, x + 60, y + 62, 58), cap(x - fx, y - 34, x - fx, y + 34, 42), cap(x + fx, y - 34, x + fx, y + 34, 42), cap(x - fx, y, x + fx, y, 20), ball(x, y - 148, 20)];
  }
  body(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) {
      const fx = s * (118 + this.ext);
      for (let i = 0, w = 34; i < 3; i++, w -= 7) line(c, [s * 100, 0, lerp(s * 100, fx, 1 - i * 0.28), 0], w, i === 1 ? '#8b95a7' : '#c3cbd8');
      rrect(c, fx + (s > 0 ? -8 : -62), -72, 70, 144, 20);
      const g = c.createLinearGradient(fx - 40, -70, fx + 40, 70); g.addColorStop(0, light(k, 0.35)); g.addColorStop(0.5, k); g.addColorStop(1, dark(k, 0.5));
      c.fillStyle = g; c.fill();
      for (const y of [-36, 0, 36]) line(c, [fx + s * 34, y, fx + s * 52, y], 9, 'rgba(0,0,0,.35)');
    }
    line(c, [0, -110, Math.sin(S.idle * 4) * 6, -146], 9, '#8b95a7');
    const on = S.tension > 0 ? (Math.sin(S.t * 40) > 0) : (S.t % 1.2 < 0.6);
    ellipse(c, Math.sin(S.idle * 4) * 6, -150, 18, 18, on ? '#ff4b4b' : '#8c2a33');
    rrect(c, -140, -112, 280, 232, 54);
    const g = c.createLinearGradient(-100, -110, 90, 130); g.addColorStop(0, light(k, 0.45)); g.addColorStop(0.45, k); g.addColorStop(1, dark(k, 0.45));
    c.fillStyle = g; c.fill();
    rrect(c, -112, -84, 224, 148, 34); c.fillStyle = '#0d1424'; c.fill();
    c.lineWidth = 6; c.strokeStyle = 'rgba(0,0,0,.3)'; c.stroke();
    for (const x of [-118, 118]) ellipse(c, x, 98, 7, 7, 'rgba(0,0,0,.35)');
    for (let i = 0; i < 5; i++) { rrect(c, -52 + i * 22, 82, 14, 20, 4); c.fillStyle = i / 5 < S.fill + 0.02 ? (S.tension ? '#ff4b4b' : '#6dff9c') : 'rgba(0,0,0,.35)'; c.fill(); }
  }
  face(c, S) {
    const f = S.face, col = S.tension > 0 ? '#ff5252' : f.brow < -0.5 ? '#ffb03a' : '#59f3ff';
    c.shadowColor = col; c.shadowBlur = 20; c.fillStyle = col;
    const lx = f.lx * 20, ly = f.ly * 14 - 14;
    for (const s of [-1, 1]) {
      const x = s * 50 + lx;
      if (f.dizzy) { line(c, [x - 20, ly - 20, x + 20, ly + 20], 11, col); line(c, [x + 20, ly - 20, x - 20, ly + 20], 11, col); continue; }
      const h = 62 * (1 - clamp(Math.max(f.lid, f.blink || 0), 0, 0.88));
      c.save(); c.translate(x, ly); c.rotate(clamp(f.brow, -1, 1) * 0.25 * s);
      rrect(c, -19, -h / 2, 38, h, 13); c.fill(); c.restore();
    }
    const y = 40 + f.ly * 5;
    if (S.tension > 0) { c.beginPath(); for (let i = 0; i <= 8; i++) c.lineTo(-44 + i * 11 + lx, y + (i % 2 ? -8 : 8)); c.lineWidth = 7; c.strokeStyle = col; c.stroke(); }
    else line(c, S.strike > 0.2 ? [lx - 16, y, lx + 16, y] : [lx - 26, y - 4, lx - 14, y + 5, lx + 14, y + 5, lx + 26, y - 4], 7, col);
    c.shadowBlur = 0;
    c.beginPath(); c.moveTo(-92, -70); c.lineTo(-30, -70); c.lineTo(-84, 34); c.lineTo(-104, 34); c.closePath(); c.fillStyle = 'rgba(255,255,255,.07)'; c.fill();
  }
}

// ---- 5. Toaster: DING ------------------------------------------------------------------------

class Toaster extends Hero {
  constructor(c) { super(c); this.y = CY + 215; this.windSound = 'lever'; this.kick = [-400, -60]; this.swallows = true; this.delay = 0.09; }
  update(S) {
    this.squash(S, 0.04);
    const u = S.since; this.toast = u < 0.75 ? Math.sin(clamp(u / 0.75) * Math.PI) : 0;
    this.pose.dy = u < 0.3 ? -46 * Math.sin((u / 0.3) * Math.PI) : 0;
    this.pose.rot = S.wind * Math.sin(S.t * 48) * 0.025;
    this.heat = Math.max(S.wind, S.tension);
  }
  target(S, b) { return b.miss ? [CX + (S.x[0] > CX ? -220 : 220), CY - 120] : [this.x + S.rng.sign() * 45, this.y - 125]; }
  hit(S, b) {
    S.sound('ding', b.miss ? 0.5 : 0.9, 1 + 0.03 * (b.k || 0));
    if (b.miss) return;
    S.kick(CX, this.y - 60, 560, 1500); S.shock(this.x, this.y - 130, { size: 230, life: 0.35, color: '#ffb35c' });
    S.burst(this.x, this.y - 140, 14, 700, { color: '#ffb35c' });
  }
  release(S) { S.sound('whoosh', 0.5, 1.3); }
  mouth() { return [this.x, this.y - 60]; }
  emit(S) { return fan(S, this.x + S.rng.sign() * 45, this.y - 150, UP, 0.42, 800, 1700); }
  colliders() { const y = this.y + this.pose.dy; return [cap(this.x - 84, y - 12, this.x + 84, y - 12, 92), cap(this.x - 98, y + 62, this.x + 98, y + 62, 64)]; }
  body(c, S) {
    const k = this.color;
    // Toast slices pop up behind the front panel.
    for (const s of [-1, 1]) {
      const y = -84 - this.toast * 118 + (s > 0 ? 8 : 0);
      c.save(); c.translate(s * 58, y); c.rotate(s * this.toast * 0.14);
      rrect(c, -48, -40, 96, 120, 26); c.fillStyle = '#a8622a'; c.fill();
      rrect(c, -39, -31, 78, 110, 20); c.fillStyle = '#f4c987'; c.fill();
      ellipse(c, -13, -4, 5, 7, '#5a2f12'); ellipse(c, 13, -4, 5, 7, '#5a2f12'); mouth(c, 0, 13, 24, this.toast * 0.9, 0.5, { line: 5 });
      c.restore();
    }
    const lev = -10 + S.wind * 66; rrect(c, 160, lev - 14, 44, 28, 10); c.fillStyle = '#2b2838'; c.fill();
    for (const s of [-1, 1]) { rrect(c, s * 112 - 24, 112, 48, 26, 8); c.fillStyle = '#2b2838'; c.fill(); }
    rrect(c, -172, -100, 344, 224, 62);
    const g = c.createLinearGradient(-100, -110, 80, 140); g.addColorStop(0, light(k, 0.5)); g.addColorStop(0.4, k); g.addColorStop(1, dark(k, 0.5));
    c.fillStyle = g; c.fill();
    rrect(c, -150, -88, 300, 20, 10); c.fillStyle = mix('#3a2430', '#ff7a1f', this.heat); c.fill();
    ellipse(c, -108, -44, 30, 11, 'rgba(255,255,255,.5)', -0.5);
    rrect(c, -150, 92, 300, 9, 4); c.fillStyle = 'rgba(255,255,255,.28)'; c.fill();
  }
  face(c, S) {
    for (const s of [-1, 1]) { eye(c, s * 58, -8, 38, S, this.color, { side: s }); brow(c, s * 58, -56, 54, S, s, dark(this.color, 0.65), 11); ellipse(c, s * 112, 36, 21, 12, 'rgba(255,110,120,.5)'); }
    mouth(c, 0, 40, 78, S.tension ? 0.7 : S.strike * 0.9, S.face.brow < -0.5 ? -0.6 : 0.8);
    sweat(c, S, 148, -70);
  }
}

// ---- 6. Donut: eats through the hole, spins, flings sprinkles ------------------------------------

class Donut extends Hero {
  constructor(c) {
    super(c); this.windSound = 'spinup'; this.swallows = true; this.delay = 0.1; this.angle = 0; this.kick = [410, -60];
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.sprinkles = Array.from({ length: 46 }, () => ({ a: rnd() * TAU, d: 92 + rnd() * 62, r: rnd() * TAU, k: Math.floor(rnd() * 6) }));
  }
  update(S) {
    this.squash(S, 0.05); this.pose.dy = Math.sin(S.idle * 2) * 7;
    const v = S.phase === 'reform' || S.t < 1 ? 0 : 0.7 + 7 * S.wind + 17 * S.strike + 12 * S.tension;
    this.spin = v; this.angle += v / 60;
  }
  target(S, b) { return b.miss ? [CX + 150, CY - 250] : [this.x, this.y + 24]; }
  hit(S, b) {
    S.sound(b.miss ? 'whoosh' : 'fling', 0.85, 1 + 0.03 * (b.k || 0));
    if (b.miss) return;
    S.kick(this.x, this.y, 500, 1200); S.shock(this.x, this.y, { size: 390, life: 0.45 });
    for (let i = 0; i < 22; i++) { const a = S.rng.range(0, TAU); S.spark(this.x + Math.cos(a) * 170, this.y + Math.sin(a) * 170, Math.cos(a + 1.1) * 700, Math.sin(a + 1.1) * 700, { type: 'sprinkle', size: 9, color: S.rng.pick(S.recipe.palette.balls) }); }
  }
  release(S) { S.sound('gulp', 0.5, 1.3); }
  mouth() { return [this.x, this.y + 24]; }
  // Balls leave at an angle, following the spin.
  emit(S) { const a = S.rng.range(0, TAU), v = S.rng.range(600, 1350), b = a + 0.95; return [this.x + Math.cos(a) * 196, this.y + Math.sin(a) * 196, Math.cos(b) * v, Math.sin(b) * v]; }
  colliders() { return [ball(this.x, this.y + this.pose.dy, 178 * this.pose.sx)]; }
  body(c, S) {
    const k = this.color;
    blob(c, 0, 4, 180, 178, '#d9964f');
    c.save(); c.rotate(this.angle);
    c.beginPath();
    for (let i = 0; i <= 72; i++) { const a = (i / 72) * TAU, r = 159 + Math.sin(a * 7) * 9 + Math.sin(a * 4 + 1) * 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath(); c.restore();
    c.fillStyle = gloss(c, 0, -10, 165, 165, k); c.fill();
    c.save(); c.rotate(this.angle);
    for (const p of this.sprinkles) {
      const x = Math.cos(p.a) * p.d, y = Math.sin(p.a) * p.d, b = 10;
      line(c, [x - Math.cos(p.r) * b, y - Math.sin(p.r) * b, x + Math.cos(p.r) * b, y + Math.sin(p.r) * b], 9, S.recipe.palette.balls[p.k]);
    }
    c.restore();
    ellipse(c, -70, -112, 52, 15, 'rgba(255,255,255,.45)', -0.6);
    // The hole is the mouth.
    const open = 50 + 16 * S.wind + 12 * S.strike + 12 * S.tension;
    ellipse(c, 0, 28, open + 13, open + 11, '#b87434'); ellipse(c, 0, 30, open, open - 2, '#2a0b1a');
    c.save(); c.beginPath(); c.ellipse(0, 30, open, open - 2, 0, 0, TAU); c.clip(); ellipse(c, 0, 30 + open * 0.75, open * 0.7, open * 0.45, '#ff6b86'); c.restore();
  }
  face(c, S) {
    for (const s of [-1, 1]) { eye(c, s * 62, -66, 41, S, this.color, { side: s }); brow(c, s * 62, -118, 60, S, s, '#6b3a1c'); }
    sweat(c, S, 150, -90);
  }
}

// ---- 7. Spinner: neon blades, no face ----------------------------------------------------------------

class Spinner extends Hero {
  constructor(c) { super(c); this.windSound = 'spinup'; this.angle = 0; this.dir = 1; this.kick = [330, -50]; this.gravity = 0.55; }
  update(S) {
    this.arms ||= 3 + (S.recipe.seed % 3);
    this.len = 205 + 45 * S.strike - 40 * S.wind;
    // When the circle is full the blades jam and just judder.
    const v = S.phase === 'reform' ? 1.3 : S.phase === 'full' ? Math.sin(S.t * 45) * (1 + 3 * S.tension) : this.dir * (1.3 + 2.2 * S.wind + 10 * S.strike);
    if (S.phase === 'reform') this.angle = 1.3 * S.idle; else if (S.frame) this.angle += v / 60;
    this.squash(S, 0);
  }
  target(S) { const a = this.angle + TAU / this.arms; return [this.x + Math.cos(a) * 250, this.y + Math.sin(a) * 250 - (Math.sin(a) > 0.5 ? 80 : 0)]; }
  hit(S, b) {
    S.sound(b.miss ? 'whoosh' : 'zap', 0.8, 1 + 0.04 * (b.k || 0));
    if (b.miss) return;
    this.dir *= -1;
    for (let i = 0; i < this.arms; i++) { const [x, y] = this.tip(i); S.shock(x, y, { size: 120, life: 0.35, color: S.recipe.palette.balls[i] }); S.burst(x, y, 6, 520); }
    S.kick(this.x, this.y, 480, 1000);
  }
  tip(i) { const a = this.angle + (i / this.arms) * TAU; return [this.x + Math.cos(a) * this.len, this.y + Math.sin(a) * this.len]; }
  emit(S) {
    const i = Math.floor(S.rng.f() * this.arms), a = this.angle + (i / this.arms) * TAU, b = a + this.dir * 1.1, v = S.rng.range(400, 1100);
    return [this.x + Math.cos(a) * (this.len + 40), this.y + Math.sin(a) * (this.len + 40), Math.cos(b) * v, Math.sin(b) * v];
  }
  colliders() { return [ball(this.x, this.y, 76), ...Array.from({ length: this.arms }, (_, i) => { const [x, y] = this.tip(i); return cap(this.x, this.y, x, y, 25); })]; }
  body(c, S) {
    const hot = S.tension > 0 ? mix(this.color, '#ff2a1a', S.tension) : this.color;
    const pal = S.recipe.palette.balls, w = 46;
    for (let i = 0; i < this.arms; i++) {
      const a = this.angle + (i / this.arms) * TAU, x = Math.cos(a) * this.len, y = Math.sin(a) * this.len;
      const col = S.tension > 0 ? hot : pal[i];
      c.shadowColor = col; c.shadowBlur = 26; line(c, [0, 0, x, y], w, col);
      c.shadowBlur = 0; line(c, [0, 0, x, y], w - 13, '#0c0716');
      line(c, [x * 0.35, y * 0.35, x * 0.93, y * 0.93], 7 + 9 * S.strike, S.tension > 0 ? hot : light(pal[i], 0.55));
      ellipse(c, x, y, 13, 13, '#fff');
    }
    c.shadowColor = hot; c.shadowBlur = 34;
    c.beginPath(); c.arc(0, 0, 74, 0, TAU); c.fillStyle = '#0c0716'; c.fill(); c.lineWidth = 10; c.strokeStyle = hot; c.stroke();
    c.shadowBlur = 0;
    for (let i = 0; i < 3; i++) {
      const p = -this.angle * (1 + i * 0.6); c.beginPath(); c.arc(0, 0, 56 - i * 15, p, p + 3.4); c.lineWidth = 7; c.lineCap = 'round'; c.strokeStyle = S.tension > 0 ? hot : pal[(i + 2) % 6]; c.stroke();
    }
    const q = 10 + 9 * S.strike + 7 * S.wind + 6 * S.tension; ellipse(c, 0, 0, q, q, '#fff');
  }
}

// ---- 8. Piggy bank: jumps, lands, spills ------------------------------------------------------------------

class Pig extends Hero {
  constructor(c) { super(c); this.y = CY + 225; this.windSound = 'boing'; this.swallows = true; this.delay = 0.04; this.kick = [-420, -60]; }
  update(S) {
    this.squash(S, 0.1);
    const t = S.toHit, air = t < 0.44 ? Math.sin(clamp(1 - t / 0.44) * Math.PI) : 0;
    this.pose.dy = -120 * (1 - 0.65 * S.fill) * Math.pow(air, 0.8);
    this.pose.rot = Math.sin(S.idle * 2.3) * 0.03 + air * 0.08;
  }
  target(S, b) { return b.miss ? [CX + (S.x[0] > CX ? -230 : 230), CY - 60] : [this.x, this.y - 145]; }
  hit(S, b) {
    S.sound('stomp', b.miss ? 0.6 : 1, 1 - 0.15 * S.fill);
    S.shake += 7;
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) S.spark(this.x + s * 90, this.y + 140, s * S.rng.range(80, 300), S.rng.range(-130, -30), { type: 'smoke', size: 24, life: 0.45, g: 0, color: '#cfc3d6' });
    if (b.miss) return;
    S.sound('coins', 0.6); S.kick(this.x, this.y + 60, 620, 1500); S.shock(this.x, this.y + 130, { size: 380, life: 0.4, width: 16 });
    S.burst(this.x, this.y - 150, 14, 560, { color: '#ffd84a' });
  }
  mouth() { return [this.x, this.y - 110]; }
  emit(S) { return fan(S, this.x, this.y - 172, UP, 0.6, 750, 1600); }
  colliders() { const y = this.y + this.pose.dy, w = this.pose.sx; return [cap(this.x - 34, y, this.x + 34, y, 140 * w), ball(this.x - 96, y - 116, 28), ball(this.x + 96, y - 116, 28)]; }
  body(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) {
      rrect(c, s * 86 - 30, 92, 60, 62, 20); c.fillStyle = gloss(c, s * 86, 110, 40, 50, k); c.fill();
      rrect(c, s * 86 - 30, 136, 60, 18, 8); c.fillStyle = dark(k, 0.55); c.fill();
      const w = Math.sin(S.idle * 5 + s) * 5;
      c.beginPath(); c.moveTo(s * 48, -112); c.quadraticCurveTo(s * 92, -186, s * 138, -158 + w); c.quadraticCurveTo(s * 148, -96, s * 116, -70); c.closePath();
      c.fillStyle = gloss(c, s * 95, -125, 60, 60, k); c.fill();
      c.beginPath(); c.moveTo(s * 72, -108); c.quadraticCurveTo(s * 98, -156, s * 124, -142 + w); c.quadraticCurveTo(s * 128, -104, s * 108, -84); c.closePath(); c.fillStyle = dark(k, 0.2); c.fill();
    }
    blob(c, 0, 0, 176, 142, k);
    rrect(c, -46, -136, 92, 17, 8); c.fillStyle = '#3a1426'; c.fill();
    if (S.fill > 0.02) { rrect(c, -42, -133, 84, 10, 5); c.fillStyle = `rgba(255,216,74,${0.25 + 0.7 * S.strike})`; c.fill(); }
  }
  face(c, S) {
    const k = this.color;
    for (const s of [-1, 1]) { eye(c, s * 72, -36, 37, S, k, { side: s }); brow(c, s * 72, -82, 52, S, s, dark(k, 0.55), 11); ellipse(c, s * 128, 22, 23, 14, 'rgba(255,70,110,.35)'); }
    blob(c, 0, 20, 56, 41, light(k, 0) && k); ellipse(c, 0, 18, 49, 34, mix(k, '#ff5c86', 0.3));
    for (const s of [-1, 1]) ellipse(c, s * 18, 19, 8, 13, dark(k, 0.65));
    mouth(c, 0, 76, 66, S.tension ? 0.7 : S.strike * 0.7, S.face.brow < -0.5 ? -0.6 : 0.8);
    sweat(c, S, 150, -80);
  }
}

const KINDS = { frog: Frog, cat: Cat, monster: Monster, robot: Robot, toaster: Toaster, donut: Donut, spinner: Spinner, pig: Pig };
export const createHero = (id, color) => new KINDS[id](color);
