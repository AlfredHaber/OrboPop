import { TAU, clamp, lerp, smooth, ramp, light, dark, fade, mix, makeCanvas, makeRng } from './util.js';
import { W, H, CX, CY, R } from './sim.js';
import { makeShape } from './shape.js';
import { CONFIG } from '../config.js';

const FONT = '"SF Pro Rounded", ui-rounded, "Segoe UI Variable Display", Roboto, system-ui, sans-serif';

// How each machine style is painted: outline, body, lit side, shine, bolts.
const STYLES = {
  steel: () => ({ edge: '#14161b', body: '#5d636e', lit: '#959ca8', shine: '#eef2f8', bolt: '#c3c9d3', grain: 0.5 }),
  forge: () => ({ edge: '#0d0806', body: '#2f2a2a', lit: '#57494a', shine: '#ffb27a', bolt: '#8a7468', grain: 0.6, glow: '#ff5a14', glowMin: 0.16 }),
  gold:  () => ({ edge: '#2b1703', body: '#8f5710', lit: '#d0922a', shine: '#fff0b8', bolt: '#ffe9a8', grain: 0.45 }),
  neon:  (a) => ({ edge: a, body: '#0b0c14', lit: '#171a28', shine: light(a, 0.55), bolt: a, grain: 0, glow: a, glowMin: 0.42 }),
  glass: () => ({ edge: '#dfeaff', body: '#33405c', lit: '#6f86b3', shine: '#ffffff', bolt: '#ffffff', grain: 0, alpha: 0.62 }),
};

const RIM = 66; // teeth of the gear border

export class Scene {
  constructor(recipe, canvas, scale) {
    this.recipe = recipe; this.canvas = canvas; this.scale = scale;
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    this.c = canvas.getContext('2d', { alpha: false });
    this.colors = recipe.colors;
    this.style = STYLES[recipe.style](this.colors[recipe.accent]);
    this.atlases = [15, 30, 130].map((r) => this.atlas(r * scale));
    this.bg = this.background();
    this.grain = this.makeGrain();
    this.mips = [4, 8, 16].map((d) => makeCanvas(canvas.width / d, canvas.height / d));
    this.gearCache = new Map();
    const rng = makeRng(recipe.seed ^ 77); this.shape = makeShape(recipe.shape, R);
    this.cracks = Array.from({ length: 15 }, (_, i) => {
      let a = (i / 15) * TAU + rng.range(-0.15, 0.15), d = this.shape.rim(a) + 2; const pts = [];
      for (let k = 0; k < 7; k++) { pts.push([Math.cos(a) * d, Math.sin(a) * d]); d += rng.range(12, 34) * (i % 3 ? 1 : -1); a += rng.range(-0.06, 0.06); }
      return pts;
    });
  }

  col(i) { return i < 0 ? '#ffffff' : this.colors[i]; }

  background() {
    const c = makeCanvas(this.canvas.width, this.canvas.height), x = c.getContext('2d');
    x.scale(this.scale, this.scale);
    const [a, b] = this.recipe.backdrop, g = x.createRadialGradient(CX, CY, 100, CX, CY, 1100);
    g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, W, H);
    return c;
  }

  makeGrain() {
    const c = makeCanvas(160, 160), x = c.getContext('2d'), rng = makeRng(9);
    for (let i = 0; i < 900; i++) { x.fillStyle = rng.f() < 0.5 ? `rgba(255,255,255,${rng.range(0.05, 0.28)})` : `rgba(0,0,0,${rng.range(0.08, 0.4)})`; x.fillRect(rng.f() * 160, rng.f() * 160, rng.range(1, 6), 1); }
    return this.c.createPattern(c, 'repeat');
  }

  // One glossy ball per colour, plus a white-hot one and dark ones for depth.
  atlas(r) {
    const candy = !!this.recipe.giant, rows = [...this.colors, '#ffffff'], s = Math.ceil(r * 2 + 4), c = makeCanvas(s * 2, s * rows.length), x = c.getContext('2d');
    rows.forEach((col, row) => {
      x.save(); x.translate(s / 2, row * s + s / 2); x.scale(r, r);
      const g = x.createRadialGradient(-0.3, -0.36, 0.08, 0, 0, 1.02);
      g.addColorStop(0, light(col, 0.42)); g.addColorStop(0.38, col); g.addColorStop(0.78, dark(col, 0.2)); g.addColorStop(1, dark(col, 0.52));
      x.beginPath(); x.arc(0, 0, 1, 0, TAU); x.fillStyle = row === rows.length - 1 ? '#fff' : g; x.fill();
      if (candy && row < rows.length - 1) {
        // Smooth and glossy: a soft lamp at the top left, shade at the bottom right.
        const q = x.createRadialGradient(-0.32, -0.38, 0.02, -0.12, -0.14, 1.16); q.addColorStop(0, light(col, 0.4)); q.addColorStop(0.26, col); q.addColorStop(0.55, dark(col, 0.07)); q.addColorStop(0.85, dark(col, 0.34)); q.addColorStop(1, dark(col, 0.52)); x.fillStyle = q; x.fill();
        const w = x.createRadialGradient(-0.35, -0.42, 0, -0.35, -0.42, 0.34); w.addColorStop(0, 'rgba(255,255,255,1)'); w.addColorStop(0.35, 'rgba(255,255,255,.82)'); w.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = w; x.fill();
      } else if (row < rows.length - 1) {
        // Light bouncing back from below, then the window-shaped shine on top.
        x.save(); x.clip(); x.beginPath(); x.arc(0, 0, 0.86, 0.5, 2.1); x.lineWidth = 0.16; x.lineCap = 'round'; x.strokeStyle = light(col, 0.5, 0.42); x.stroke(); x.restore();
        x.beginPath(); x.ellipse(-0.34, -0.44, 0.3, 0.19, -0.7, 0, TAU); x.fillStyle = 'rgba(255,255,255,.92)'; x.fill();
        x.beginPath(); x.arc(0.02, -0.68, 0.065, 0, TAU); x.fillStyle = 'rgba(255,255,255,.7)'; x.fill();
      }
      x.restore();
      x.beginPath(); x.arc(s * 1.5, row * s + s / 2, r, 0, TAU); x.fillStyle = dark(col, 0.42); x.fill();
    });
    return { c, s, r };
  }
  stamp(x, y, r, row, deep = 0) {
    const A = this.atlases[r < 19 ? 0 : r < 42 ? 1 : 2], d = (r * A.s) / A.r;
    this.c.drawImage(A.c, deep * A.s, row * A.s, A.s, A.s, x - d / 2, y - d / 2, d, d);
  }

  draw(S) {
    // A steady border does not move at all until the explosion. A shaky one trembles with every hit.
    const { c, scale } = this, hot = S.tension, steady = this.recipe.border !== 'shaky' && (S.phase === 'play' || !!S.creature), sh = steady ? 0 : S.shake; this.still = steady;
    this.wave = this.recipe.border === 'shaky' && S.phase === 'play' ? Math.min(11, 0.32 * S.shake + 4 * S.jolt + 3 * S.pulse + 6 * hot) : 0; this.beat = S.t;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.drawImage(this.bg, 0, 0);

    // Camera: shake, a small punch on every split, a slow push-in before the boom.
    const zoom = 1 + 0.05 * hot + (steady ? 0 : 0.014 * S.pulse);
    const ox = Math.sin(S.t * 91) * sh * 0.6 + Math.sin(S.t * 57) * sh * 0.4, oy = Math.cos(S.t * 83) * sh * 0.6 + Math.sin(S.t * 67) * sh * 0.4;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    this.halo(S);
    c.translate(CX + ox, CY + oy); c.scale(zoom, zoom); c.rotate(Math.sin(S.t * 71) * sh * 0.0005); c.translate(-CX, -CY);

    if (S.hole > 0) this.blackHole(S);
    this.balls(S);
    for (const b of S.batches) this.batch(S, b);
    if (S.creature) S.creature.drawHero(this, true);
    if (S.show > 0) this.machine(S);
    if (S.ring > 0) this.ring(S);
    if (S.show > 0) this.clamps(S);
    this.debris(S); this.shards(S); this.pops(S); this.shocks(S); this.particles(S);
    this.closeBalls(S);
    if (S.creature) S.creature.draw(this);

    this.bloom();
    if (S.flash > 0.01) { c.globalAlpha = Math.min(1, S.flash * 0.95); c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    this.watermark();
  }

  // Coloured light behind the circle: takes the colour of the newest split.
  halo(S) {
    const { c } = this, tint = S.calmer ? '#0f8f86' : this.col(S.tint), col = S.tension > 0 ? mix(tint, '#ff2a10', Math.min(1, S.tension * 1.5)) : tint;
    const a = (0.1 + 0.16 * S.fill * (S.calmer ? 0.3 : 1) + (S.calmer ? 0.06 : 0.3) * S.pulse + 0.4 * S.tension) * S.ring; if (a <= 0) return;
    const g = c.createRadialGradient(CX, CY, R * 0.9, CX, CY, R * 1.75);
    g.addColorStop(0, col); g.addColorStop(0.3, fadeAny(col, 0.25)); g.addColorStop(1, fadeAny(col, 0));
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(0.7, a); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // The inside of the circle stays dark, so the balls stand out.
    c.globalAlpha = 0.9 * S.ring; this.trace(1, 0); c.fillStyle = '#030306'; c.fill(); c.globalAlpha = 1;
  }

  // The outline of the arena, or part of it while it is being drawn.
  // The whole outline uses the real shape: clipping balls to many points is slow.
  trace(part, grow, wavy = 0) {
    const { c, shape } = this;
    if (wavy > 0.3 && part >= 1) {
      const n = 240, t = this.beat; c.beginPath();
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r = shape.rim(a) + grow + wavy * (0.55 * Math.sin(3 * a + t * 37) + 0.45 * Math.sin(5 * a - t * 53)); c.lineTo(CX + Math.cos(a) * r, CY + Math.sin(a) * r); }
      c.closePath(); return;
    }
    const whole = part >= 1, corners = whole && shape.corners(grow);
    c.beginPath();
    if (whole && !corners) { c.arc(CX, CY, R + grow, 0, TAU); return; }
    if (shape.kind === 'square' && whole) { const [x, y] = corners[0]; c.rect(CX - x, CY - y, 2 * x, 2 * y); return; }
    for (const [x, y] of corners || shape.outline(part, grow)) c.lineTo(CX + x, CY + y);
    if (whole) c.closePath();
  }

  balls(S) {
    const soft = !!S.recipe.giant, streaks = S.recipe.bounce === null || S.phase !== 'play' || S.fill < 0.12; // a fast crowd would only smear
    const { c } = this, { x, y, vx, vy, color, dead, size, age, z, n } = S, loose = S.phase === 'after' && S.tau < S.tEnd;
    c.save();
    if (!loose && S.phase !== 'leak') { this.trace(1, 1); c.clip(); }
    // Fast balls leave streaks of their own colour.
    c.lineCap = 'round';
    for (let k = 0; streaks && k < this.colors.length; k++) {
      let any = false; c.beginPath();
      for (let i = 0; i < n; i++) {
        if (dead[i] || color[i] !== k || z[i] > 0 || vx[i] * vx[i] + vy[i] * vy[i] < 250000) continue;
        c.moveTo(x[i], y[i]); c.lineTo(x[i] - vx[i] * 0.045, y[i] - vy[i] * 0.045); any = true;
      }
      if (any) { c.lineWidth = S.r * 1.5; c.strokeStyle = fade(this.colors[k], 0.32); if (!soft) c.stroke(); }
    }
    const show = S.ballShow, born = (i) => S.young(i);
    // A darker ball behind each one closes the slits, so a full circle has no holes.
    const deep = S.creature ? ramp(S.fill, 0.01, 0.08) : !loose ? ramp(S.fill, 0.2, 0.55) : this.recipe.ending === 'flood' ? ramp(S.tau, 0.25, 0.7) : 0;
    if (deep > 0) for (let i = 0; i < n; i++) if (!dead[i]) this.stamp(x[i], y[i], S.r * size[i] * born(i) * (1 + 0.24 * deep), color[i], 1);
    for (let i = 0; i < n; i++) {
      if (dead[i] || z[i] > 0) continue;
      const r = S.r * size[i] * born(i) * show; if (r < 0.5) continue;
      if (n <= 14 && !soft) this.ballGlow(x[i], y[i], r, color[i]);
      this.stamp(x[i], y[i], r, color[i]);
      if (age[i] < 0.24 && !soft) { c.globalAlpha = (1 - age[i] / 0.24) ** 1.5; this.stamp(x[i], y[i], r, this.colors.length); c.globalAlpha = 1; }
    }
    c.restore();
  }
  ballGlow(x, y, r, k) {
    const { c } = this, g = c.createRadialGradient(x, y, r * 0.6, x, y, r * 3.6);
    g.addColorStop(0, fade(this.colors[k], 0.5)); g.addColorStop(1, fade(this.colors[k], 0));
    c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8); c.globalCompositeOperation = 'source-over';
  }

  // Balls thrown at the viewer grow as they come closer.
  closeBalls(S) {
    const list = []; for (let i = 0; i < S.n; i++) if (!S.dead[i] && S.z[i] > 0) list.push(i);
    list.sort((a, b) => S.z[a] - S.z[b]);
    for (const i of list) {
      const p = 1 / (1 - S.z[i]), out = 1 + (p - 1) * 0.3;
      this.c.globalAlpha = 1 - ramp(S.z[i], 0.8, 0.93);
      this.stamp(CX + (S.x[i] - CX) * out, CY + (S.y[i] - CY) * out, S.r * S.size[i] * p, S.color[i]);
    }
    this.c.globalAlpha = 1;
  }

  // Caught balls get squeezed together and heat up until they are white.
  batch(S, b) {
    const { c } = this, h = S.recipe.giant ? 0 : b.heat, k = S.r * (1 - 0.18 * h) * Math.sqrt(Math.max(0.5, Math.min(b.sx, b.sy))), ca = Math.cos(b.axis), sa = Math.sin(b.axis);
    for (const it of b.items) {
      const dx = it.x - b.cx, dy = it.y - b.cy, p = (dx * ca + dy * sa) * b.sx, q = (dy * ca - dx * sa) * b.sy, x = b.cx + p * ca - q * sa, y = b.cy + p * sa + q * ca;
      this.stamp(x, y, k * it.s, it.c);
      if (h > 0) { c.globalAlpha = h * h * 0.92; this.stamp(x, y, k * it.s, this.colors.length); c.globalAlpha = 1; }
    }
    if (h > 0 && b.sx < 1) {
      const r = Math.min(230, 60 + S.r * 1.6 * Math.sqrt(b.items.length)) * (0.7 + 0.5 * h), g = c.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, r), col = this.colors[b.items[0].c];
      g.addColorStop(0, `rgba(255,255,255,${0.85 * h})`); g.addColorStop(0.35, light(col, 0.4, 0.5 * h)); g.addColorStop(1, fade(col, 0));
      c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(b.cx - r, b.cy - r, r * 2, r * 2); c.globalCompositeOperation = 'source-over';
    }
  }

  // ---- machines --------------------------------------------------------------------

  machine(S) {
    const { c } = this, m = S.machine, parts = m.parts(), heat = Math.min(1, m.heat);
    c.save(); c.globalAlpha = Math.min(1, S.show);
    const grow = S.creature ? S.creature.grow : S.show; if (grow !== 1) { c.translate(CX, CY); c.scale(grow, grow); c.translate(-CX, -CY); }
    if (S.tension) c.translate(Math.sin(S.t * 97) * 4 * S.tension, Math.cos(S.t * 113) * 4 * S.tension);
    for (const p of parts) if (p.kind === 'rod') this.bar(p, 0);
    for (const p of parts) if (p.kind === 'press') this.press(p);
    const arms = parts.filter((p) => p.kind === 'arm');
    for (const p of arms) this.shadow(p);
    for (const p of arms) this.bar(p, heat);
    for (const p of arms) { const at = p.hinge || p.pts[0]; this.bolt(at[0], at[1], p.w * (p.hinge ? 0.72 : 0.5)); if (p.tip) this.bolt(...p.pts[1], p.w * 0.45); }
    const plates = parts.filter((p) => p.kind === 'plate');
    for (const p of plates) this.plate(p, heat, true);
    const blades = parts.filter((p) => p.kind === 'blade'); for (const p of blades) this.blade(p, heat, true); for (const p of blades) if (p.hinge && p.hinge[0] !== this.lastHub) { this.lastHub = p.hinge[0]; this.bolt(...p.hinge, p.hub); } this.lastHub = null;
    for (const p of parts) if (p.kind === 'weight') this.weight(p, heat, true);
    if (m.cog) this.cog(m.cog, heat);
    for (const [x, y, r, teeth, a, tall] of m.gears || []) this.gear(x, y, r, teeth, a, heat, tall);
    c.restore();
  }

  path(pts, dx = 0, dy = 0, sharp = false) {
    const { c } = this, last = pts.length - 1; c.beginPath(); c.moveTo(pts[0][0] + dx, pts[0][1] + dy);
    // Curved arms are drawn as true curves, straight ones keep their corners.
    if (last > 6 && !sharp) for (let i = 1; i < last; i++) { const [x, y] = pts[i], [u, v] = pts[i + 1], end = i === last - 1; c.quadraticCurveTo(x + dx, y + dy, (end ? u : (x + u) / 2) + dx, (end ? v : (y + v) / 2) + dy); }
    else for (let i = 1; i <= last; i++) c.lineTo(pts[i][0] + dx, pts[i][1] + dy);
  }

  shadow(p) {
    const { c } = this, l = p.lift || 0; c.lineCap = c.lineJoin = 'round';
    this.path(p.pts, 5 + 22 * l, 8 + 34 * l, p.sharp); c.lineWidth = p.w + 5; c.strokeStyle = `rgba(0,0,0,${0.42 - 0.16 * l})`; c.stroke();
  }

  bar(p, heat) {
    const { c, style: s } = this, w = p.w, rod = p.kind === 'rod';
    c.save(); if (s.alpha) c.globalAlpha *= s.alpha; c.lineCap = rod ? 'butt' : 'round'; c.lineJoin = 'round';
    const line = (width, col, dx = 0, dy = 0) => { this.path(p.pts, dx, dy, p.sharp); c.lineWidth = width; c.strokeStyle = col; c.stroke(); };
    if (s.glow && !rod) { c.globalCompositeOperation = 'lighter'; line(w + 20, fade(s.glow, 0.2 + 0.25 * heat)); c.globalCompositeOperation = 'source-over'; }
    line(w + 4, s.edge); line(w - 1, rod ? mix(s.body, '#000000', 0.3) : s.body);
    line(w * 0.56, rod ? s.body : s.lit, -w * 0.08, -w * 0.12);
    if (s.grain && !rod) { c.globalAlpha *= s.grain; line(w - 3, this.grain); c.globalAlpha /= s.grain; }
    c.globalAlpha *= rod ? 0.45 : 0.85; line(Math.max(1.5, w * 0.1), s.shine, -w * 0.17, -w * 0.24); c.globalAlpha /= rod ? 0.45 : 0.85;
    // Metal glows as it crushes.
    const hot = Math.max(heat, rod ? 0 : s.glowMin ? s.glowMin * 0.5 : 0);
    if (hot > 0.03) { c.globalCompositeOperation = 'lighter'; line(w * 0.8, fade(s.glow || '#ff6a1c', 0.6 * hot)); line(w * 0.3, `rgba(255,236,190,${0.55 * heat})`); c.globalCompositeOperation = 'source-over'; }
    if (!rod) this.rivets(p);
    c.restore();
  }

  rivets(p) {
    const { c, style: s } = this, gap = 46, r = p.w * 0.13; let need = 24;
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, ay] = p.pts[i - 1], [bx, by] = p.pts[i], L = Math.hypot(bx - ax, by - ay); let at = need;
      while (at < L) {
        const x = lerp(ax, bx, at / L), y = lerp(ay, by, at / L);
        c.beginPath(); c.arc(x + 0.8, y + 1.2, r * 1.25, 0, TAU); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill();
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = s.bolt; c.fill();
        at += gap;
      }
      need = at - L;
    }
  }

  bolt(x, y, r) {
    const { c, style: s } = this;
    c.beginPath(); c.arc(x, y, r + 2.5, 0, TAU); c.fillStyle = s.edge; c.fill();
    const g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, s.shine); g.addColorStop(0.4, s.lit); g.addColorStop(1, s.body);
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = g; c.fill();
    c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + Math.cos((i / 6) * TAU) * r * 0.52, y + Math.sin((i / 6) * TAU) * r * 0.52); c.closePath(); c.fillStyle = s.edge; c.globalAlpha *= 0.65; c.fill(); c.globalAlpha /= 0.65;
  }

  // A solid steel wedge.
  plate(p, heat, cast) {
    const { c, style: s } = this, [a, b, d] = p.pts, mid = [(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3];
    const tri = (k, dx = 0, dy = 0) => { c.beginPath(); for (const [x, y] of p.pts) c.lineTo(mid[0] + (x - mid[0]) * k + dx, mid[1] + (y - mid[1]) * k + dy); c.closePath(); };
    c.save(); c.lineJoin = 'round';
    if (cast) { tri(1, 6, 10); c.fillStyle = c.strokeStyle = 'rgba(0,0,0,.42)'; c.lineWidth = 6; c.fill(); c.stroke(); }
    if (s.alpha) c.globalAlpha *= s.alpha + 0.2;
    if (s.glow) { c.globalCompositeOperation = 'lighter'; tri(1); c.lineWidth = 22; c.strokeStyle = fade(s.glow, 0.2 + 0.25 * heat); c.stroke(); c.globalCompositeOperation = 'source-over'; }
    const g = c.createLinearGradient(mid[0] - 90, mid[1] - 110, mid[0] + 90, mid[1] + 110); g.addColorStop(0, s.lit); g.addColorStop(0.5, s.body); g.addColorStop(1, mix(s.body, '#000000', 0.4));
    tri(0.97); c.fillStyle = g; c.fill(); c.lineWidth = 7; c.strokeStyle = s.edge; c.stroke();
    tri(0.72); c.fillStyle = mix(s.body, '#000000', 0.22); c.fill(); c.lineWidth = 3; c.strokeStyle = s.edge; c.stroke();
    tri(0.72, 1.5, 2); c.lineWidth = 2; c.strokeStyle = s.shine; c.globalAlpha *= 0.35; c.stroke(); c.globalAlpha /= 0.35;
    if (s.grain) { c.globalAlpha *= s.grain; tri(0.97); c.fillStyle = this.grain; c.fill(); c.globalAlpha /= s.grain; }
    tri(0.93, -1, -1.5); c.lineWidth = 2.5; c.strokeStyle = s.shine; c.globalAlpha *= 0.6; c.stroke(); c.globalAlpha /= 0.6;
    if (heat > 0.03) {
      const h = c.createRadialGradient(a[0], a[1], 0, a[0], a[1], 170); h.addColorStop(0, `rgba(255,240,205,${0.9 * heat})`); h.addColorStop(0.3, fade(s.glow || '#ff6a1c', 0.7 * heat)); h.addColorStop(1, fade(s.glow || '#ff6a1c', 0));
      c.globalCompositeOperation = 'lighter'; tri(0.97); c.fillStyle = h; c.fill(); c.globalCompositeOperation = 'source-over';
    }
    for (const [x, y] of p.bolts || []) this.bolt(x, y, 9);
    c.restore();
  }

  // A hydraulic press: a shiny rod, folded rubber behind it, and a steel plate with warning stripes.
  press(p, cast = true) {
    const { c, style: s } = this, [x, y] = p.pts[1], { h, tall, long } = p, t = p.w / 2, deep = mix(s.body, '#000000', 0.62), ink = '#15161a';
    c.save(); c.translate(x, y); c.rotate(p.a); c.lineJoin = 'round';
    const fold = (d = 0) => { c.beginPath(); c.moveTo(t - 4 + d, -h + 6); c.lineTo(t + tall + d, -60); c.lineTo(t + tall + d, 60); c.lineTo(t - 4 + d, h - 6); c.closePath(); };
    if (cast) { c.save(); c.rotate(-p.a); c.translate(7, 12); c.rotate(p.a); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(-t, -h, 2 * t, 2 * h); c.restore(); }
    // The folds open like an accordion.
    fold(); const g = c.createLinearGradient(0, -h, 0, h); g.addColorStop(0, '#22242b'); g.addColorStop(0.5, '#33363f'); g.addColorStop(1, '#1b1c22'); c.fillStyle = g; c.fill();
    c.save(); fold(); c.clip(); const folds = 15, step = (tall + 4) / folds;
    for (let i = 0; i < folds; i++) { c.fillStyle = 'rgba(0,0,0,.42)'; c.fillRect(t - 4 + i * step, -h, step * 0.45, 2 * h); c.fillStyle = 'rgba(190,200,220,.1)'; c.fillRect(t - 4 + (i + 0.62) * step, -h, Math.max(1, step * 0.16), 2 * h); }
    c.restore(); fold(); c.lineWidth = 2; c.strokeStyle = '#0c0d10'; c.stroke();
    // Polished rod.
    const rod = c.createLinearGradient(0, -38, 0, 38), steel = [[0, mix(s.body, '#000000', 0.35)], [0.16, s.lit], [0.36, mix(s.shine, s.lit, 0.3)], [0.5, light(s.lit, 0.12)], [0.78, s.body], [1, deep]]; for (const [at, col] of steel) rod.addColorStop(at, col);
    c.fillStyle = rod; c.fillRect(t - 2, -38, long - t + 2, 76); c.lineWidth = 2; c.strokeStyle = ink; c.beginPath(); c.moveTo(t, -38); c.lineTo(long, -38); c.moveTo(t, 38); c.lineTo(long, 38); c.stroke();
    // The plate: steel at the back, yellow and black at the front.
    const body = c.createLinearGradient(-t, 0, t, 0); body.addColorStop(0, mix(s.lit, s.body, 0.3)); body.addColorStop(0.5, s.lit); body.addColorStop(1, mix(s.lit, '#000000', 0.25));
    c.beginPath(); c.roundRect(-t, -h, 2 * t, 2 * h, 6); c.fillStyle = body; c.fill();
    c.save(); c.beginPath(); c.roundRect(-t, -h, 24, 2 * h, [6, 0, 0, 6]); c.clip(); c.fillStyle = s.glow && this.recipe.style === 'neon' ? s.glow : '#f5b21e'; c.fillRect(-t, -h, 24, 2 * h); c.fillStyle = ink;
    for (let v = -h - 30; v < h + 30; v += 31) { c.beginPath(); c.moveTo(-t, v); c.lineTo(-t, v + 16); c.lineTo(-t + 24, v + 34); c.lineTo(-t + 24, v + 18); c.closePath(); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(-t, -h, 4, 2 * h); c.restore();
    if (s.grain) { c.globalAlpha *= s.grain * 0.5; c.fillStyle = this.grain; c.fillRect(-t + 24, -h, 2 * t - 24, 2 * h); c.globalAlpha /= s.grain * 0.5; }
    c.beginPath(); c.moveTo(-t + 24, -h); c.lineTo(-t + 24, h); c.lineWidth = 2; c.strokeStyle = ink; c.stroke(); c.beginPath(); c.roundRect(-t, -h, 2 * t, 2 * h, 6); c.lineWidth = 2.5; c.stroke();
    for (let i = 0; i < 6; i++) this.bolt(-t + 42, -h + 21 + (i * (2 * h - 42)) / 5, 6.5);
    if (!cast) this.clamp(p.hold); c.restore();
  }
  // What holds a rod to the ring.
  clamp(at) {
    const { c, style: s } = this, box = (x, y, w, q, r, a, b) => { c.beginPath(); c.roundRect(x, y, w, q, r); const g = c.createLinearGradient(0, y, 0, y + q); g.addColorStop(0, a); g.addColorStop(0.45, b); g.addColorStop(1, a); c.fillStyle = g; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#101115'; c.stroke(); }, dim = mix(s.body, '#000000', 0.5);
    box(at - 1, -43, 62, 86, 5, '#2c2f37', '#5a5f6b'); c.fillStyle = 'rgba(0,0,0,.4)'; for (let i = 0; i < 6; i++) c.fillRect(at + 20 + i * 6.5, -41, 2.6, 82);
    c.fillStyle = s.shine; c.globalAlpha *= 0.75; c.fillRect(at + 14, -19, 42, 4); c.globalAlpha /= 0.75;
    box(at - 16, -62, 27, 124, 5, dim, s.body); for (const v of [-50, 50]) this.bolt(at - 2.5, v, 6);
  }
  clamps(S) {
    const { c } = this, grow = S.creature ? S.creature.grow : S.show;
    for (const p of S.machine.parts()) if (p.kind === 'press') { c.save(); c.globalAlpha = Math.min(1, S.show); if (grow !== 1) { c.translate(CX, CY); c.scale(grow, grow); c.translate(-CX, -CY); } c.translate(...p.pts[1]); c.rotate(p.a); this.clamp(p.hold); c.restore(); }
  }

  // A curved blade: thick at the hinge, sharp at the tip, with a ridge along the middle.
  blade(p, heat, cast) {
    const { c, style: s } = this, n = p.pts.length, side = p.pts.map(([x, y], i) => { const [ax, ay] = p.pts[Math.max(0, i - 1)], [bx, by] = p.pts[Math.min(n - 1, i + 1)], l = Math.hypot(bx - ax, by - ay) || 1; return [-(by - ay) / l, (bx - ax) / l]; });
    const row = (k, dx = 0, dy = 0) => p.pts.map(([x, y], i) => [x + side[i][0] * p.ws[i] * k + dx, y + side[i][1] * p.ws[i] * k + dy]), shape = (a, b) => { c.beginPath(); for (const [x, y] of a) c.lineTo(x, y); for (const [x, y] of b.reverse()) c.lineTo(x, y); c.closePath(); };
    c.save(); c.lineJoin = c.lineCap = 'round'; if (cast) { shape(row(0.5, 7, 11), row(-0.5, 7, 11)); c.fillStyle = 'rgba(0,0,0,.42)'; c.fill(); }
    if (s.alpha) c.globalAlpha *= s.alpha + 0.15; const all = () => shape(row(0.5), row(-0.5));
    if (s.glow) { c.globalCompositeOperation = 'lighter'; all(); c.lineWidth = 15; c.strokeStyle = fade(s.glow, 0.2 + 0.25 * heat); c.stroke(); c.globalCompositeOperation = 'source-over'; }
    all(); c.lineWidth = 4.5; c.strokeStyle = s.edge; c.stroke(); c.fillStyle = s.body; c.fill();
    // The half that faces the lamp is bright, the other half is in the shade.
    const [nx, ny] = side[n >> 1], up = nx * -0.5 + ny * -0.85 > 0 ? 1 : -1; shape(row(0.47 * up), row(0)); c.fillStyle = light(s.lit, s.glow ? 0.1 : 0.3); c.fill();
    if (s.grain) { c.globalAlpha *= s.grain * 0.7; all(); c.fillStyle = this.grain; c.fill(); c.globalAlpha /= s.grain * 0.7; }
    c.globalAlpha *= 0.75; c.beginPath(); for (const [x, y] of row(0.02 * up)) c.lineTo(x, y); c.lineWidth = 1.8; c.strokeStyle = s.shine; c.stroke(); c.globalAlpha /= 0.75;
    if (heat > 0.03) { c.globalCompositeOperation = 'lighter'; all(); c.fillStyle = fade(s.glow || '#ff6a1c', 0.42 * heat); c.fill(); c.globalCompositeOperation = 'source-over'; }
    c.restore();
  }
  // A heavy round weight of solid steel.
  weight(p, heat, cast) {
    const { c, style: s } = this, [x, y] = p.pts[0], r = p.w / 2, disc = (q, dx = 0, dy = 0) => { c.beginPath(); c.arc(x + dx, y + dy, q, 0, TAU); };
    c.save(); if (cast) { disc(r, 8, 13); c.fillStyle = 'rgba(0,0,0,.45)'; c.fill(); } if (s.alpha) c.globalAlpha *= s.alpha + 0.2;
    if (s.glow) { c.globalCompositeOperation = 'lighter'; disc(r); c.lineWidth = 18; c.strokeStyle = fade(s.glow, 0.2 + 0.25 * heat); c.stroke(); c.globalCompositeOperation = 'source-over'; }
    const tone = (q, a, b) => { const g = c.createLinearGradient(x - q * 0.7, y - q * 0.75, x + q * 0.7, y + q * 0.75); g.addColorStop(0, a); g.addColorStop(0.5, s.body); g.addColorStop(1, b); return g; }, deep = mix(s.body, '#000000', 0.5), lit = light(s.lit, s.glow ? 0.1 : 0.3);
    disc(r - 2); c.fillStyle = tone(r, lit, deep); c.fill(); c.lineWidth = 5; c.strokeStyle = s.edge; c.stroke(); disc(r * 0.8); c.fillStyle = tone(r, deep, lit); c.fill(); disc(r * 0.76); c.fillStyle = tone(r, s.lit, mix(s.body, '#000000', 0.3)); c.fill();
    if (s.grain) { c.globalAlpha *= s.grain; disc(r - 3); c.fillStyle = this.grain; c.fill(); c.globalAlpha /= s.grain; }
    disc(r - 6); c.lineWidth = 2; c.strokeStyle = s.shine; c.globalAlpha *= 0.45; c.stroke(); c.globalAlpha /= 0.45;
    if (heat > 0.03) { c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(x, y, r * 0.6, x, y, r); g.addColorStop(0, 'rgba(255,90,20,0)'); g.addColorStop(1, fade(s.glow || '#ff6a1c', 0.6 * heat)); disc(r); c.fillStyle = g; c.fill(); c.globalCompositeOperation = 'source-over'; }
    for (let i = 0; i < 8; i++) this.bolt(x + Math.cos((i / 8) * TAU + 0.2) * r * 0.88, y + Math.sin((i / 8) * TAU + 0.2) * r * 0.88, 5.5); this.bolt(x, y, r * 0.2); c.restore();
  }

  gearPath(r, teeth, tall) {
    const key = `${r}/${teeth}`; if (this.gearCache.has(key)) return this.gearCache.get(key);
    const p = new Path2D(), d = TAU / teeth, out = tall ? r + tall : r * 1.09, root = tall ? r - tall : r * 0.93;
    for (let i = 0; i < teeth; i++) for (const [f, q] of [[-0.3, root], [-0.19, out], [0.19, out], [0.3, root]]) p.lineTo(Math.cos((i + f) * d) * q, Math.sin((i + f) * d) * q);
    p.closePath();
    // Round windows between the hub and the teeth.
    const holes = r > 80 ? 6 : 0;
    for (let i = 0; i < holes; i++) { const a = (i / holes) * TAU, x = Math.cos(a) * r * 0.56, y = Math.sin(a) * r * 0.56; p.moveTo(x + r * 0.16, y); p.arc(x, y, r * 0.16, 0, TAU); }
    this.gearCache.set(key, p); return p;
  }
  gear(x, y, r, teeth, a, heat, tall) {
    const { c, style: s } = this, path = this.gearPath(r, teeth, tall);
    c.save(); if (s.alpha) c.globalAlpha *= 0.85; c.translate(x, y);
    c.save(); c.translate(6, 9); c.rotate(a); c.fillStyle = 'rgba(0,0,0,.45)'; c.fill(path, 'evenodd'); c.restore();
    c.rotate(a);
    if (s.glow) { c.globalCompositeOperation = 'lighter'; c.lineWidth = 16; c.strokeStyle = fade(s.glow, 0.22 + 0.2 * heat); c.stroke(path); c.globalCompositeOperation = 'source-over'; }
    const k = r * 0.8, ca = Math.cos(-a - 2.3), sa = Math.sin(-a - 2.3), g = c.createLinearGradient(ca * k, sa * k, -ca * k, -sa * k);
    g.addColorStop(0, s.lit); g.addColorStop(0.5, s.body); g.addColorStop(1, mix(s.body, '#000000', 0.35));
    c.fillStyle = g; c.fill(path, 'evenodd');
    if (s.grain) { c.globalAlpha *= s.grain; c.fillStyle = this.grain; c.fill(path, 'evenodd'); c.globalAlpha /= s.grain; }
    if (heat > 0.03) { c.globalCompositeOperation = 'lighter'; const h = c.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.1); h.addColorStop(0, 'rgba(255,90,20,0)'); h.addColorStop(1, fade(s.glow || '#ff6a1c', 0.65 * heat)); c.fillStyle = h; c.fill(path, 'evenodd'); c.globalCompositeOperation = 'source-over'; }
    c.lineWidth = r > 80 ? 4 : 2.5; c.strokeStyle = s.edge; c.stroke(path);
    c.beginPath(); c.arc(0, 0, r * 0.82, 0, TAU); c.lineWidth = 2; c.strokeStyle = s.shine; c.globalAlpha *= 0.3; c.stroke(); c.globalAlpha /= 0.3;
    if (r > 80) for (let i = 0; i < 6; i++) { const q = ((i + 0.5) / 6) * TAU; this.bolt(Math.cos(q) * r * 0.62, Math.sin(q) * r * 0.62, r * 0.045); }
    this.bolt(0, 0, r * 0.3); c.restore();
  }

  // The oval gear: one solid plate with teeth, an engraved line and a big hub.
  cog({ x, y, a, A, B, outline }, heat, cast = true) {
    const { c, style: s } = this, path = this.gearCache.get('cog') || new Path2D(); if (!this.gearCache.has('cog')) { for (const [u, v] of outline) path.lineTo(u, v); path.closePath(); this.gearCache.set('cog', path); }
    c.save(); if (s.alpha) c.globalAlpha *= 0.85; c.translate(x, y); c.lineJoin = 'round';
    if (cast) { c.save(); c.translate(7, 11); c.rotate(a); c.fillStyle = 'rgba(0,0,0,.45)'; c.fill(path); c.restore(); }
    c.rotate(a);
    if (s.glow) { c.globalCompositeOperation = 'lighter'; c.lineWidth = 16; c.strokeStyle = fade(s.glow, 0.22 + 0.2 * heat); c.stroke(path); c.globalCompositeOperation = 'source-over'; }
    const ca = Math.cos(-a - 2.3) * A, sa = Math.sin(-a - 2.3) * A, g = c.createLinearGradient(ca, sa, -ca, -sa); g.addColorStop(0, light(s.lit, s.glow ? 0.1 : 0.42)); g.addColorStop(0.5, s.lit); g.addColorStop(1, s.body);
    c.fillStyle = g; c.fill(path); if (s.grain) { c.globalAlpha *= s.grain * 0.6; c.fillStyle = this.grain; c.fill(path); c.globalAlpha /= s.grain * 0.6; }
    if (heat > 0.03) { c.globalCompositeOperation = 'lighter'; c.lineWidth = 26; c.strokeStyle = fade(s.glow || '#ff6a1c', 0.3 * heat); c.stroke(path); c.globalCompositeOperation = 'source-over'; }
    c.lineWidth = 7; c.strokeStyle = s.edge; c.stroke(path); c.lineWidth = 1.6; c.strokeStyle = s.shine; c.globalAlpha *= 0.55; c.stroke(path); c.globalAlpha /= 0.55;
    for (const [d, w, col, o] of [[0, 4, s.edge, 0.9], [1.8, 1.6, s.shine, 0.5]]) { c.beginPath(); c.ellipse(d, d, A * 0.62, B * 0.6, 0, 0, TAU); c.lineWidth = w; c.strokeStyle = col; c.globalAlpha *= o; c.stroke(); c.globalAlpha /= o; }
    for (const d of [-1, 1]) { this.bolt(d * A * 0.42, 0, 7); this.bolt(d * A * 0.76, 0, 5); }
    for (let i = 0; i < 6; i++) this.bolt(Math.cos((i / 6) * TAU) * 36, Math.sin((i / 6) * TAU) * 36, 4.5);
    this.bolt(0, 0, 22); this.bolt(0, 0, 11); c.restore();
  }

  // Broken steel. Every piece is the real thing, cut out along its ragged edges.
  chunks(S) {
    const { c } = this;
    for (const p of S.chunks) {
      const w = p.what, far = w ? w.size * 2.2 : R + 90, mid = w ? w.size * 0.6 : R + 28, at = (a, r) => c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      c.save(); c.globalAlpha = 1 - ramp(p.age, 1.2, 1.9); c.translate(p.x, p.y); c.rotate(p.rot); c.translate(-p.mx, -p.my);
      const wide = w ? 2.2 : 0.32; c.beginPath(); c.moveTo(0, 0); at(p.from + p.bends[0] * wide, mid); at(p.from, far); at((p.from + p.to) / 2, far * 1.25); at(p.to, far); at(p.to + p.bends[1] * wide, mid); c.closePath(); c.clip();
      if (!w) { if (this.rack) c.drawImage(this.rack, -this.reach, -this.reach, 2 * this.reach, 2 * this.reach); } else if (w.cog) this.cog({ ...w.cog, x: 0, y: 0 }, 0, false); else { const [, , r, teeth, a, tall] = w.gear; this.gear(0, 0, r, teeth, a, 0, tall); }
      c.restore();
    }
  }

  debris(S) {
    const { c } = this; if (S.chunks) this.chunks(S);
    for (const d of S.debris) { c.save(); c.globalAlpha = 1 - ramp(d.age, 1.3, 2.2); c.translate(d.x, d.y); c.rotate(d.rot); if (d.part.kind === 'press') this.press(d.part, false); else if (this[{ plate: 'plate', blade: 'blade', weight: 'weight' }[d.part.kind]]) this[d.part.kind](d.part, Math.max(0, 1 - d.age * 1.1)); else this.bar(d.part, Math.max(0, 1 - d.age * 1.1)); c.restore(); }
  }

  // ---- ring, light and explosions ------------------------------------------------------

  ring(S) {
    if (S.holes?.length) {
      // Cracked open: the ends of the steel are white hot.
      const { c } = this, q = (a, d) => c.lineTo(CX + Math.cos(a) * d, CY + Math.sin(a) * d); c.save(); c.beginPath(); c.rect(-200, -200, W + 400, H + 400);
      for (const h of S.holes) { const far = this.shape.rim(h.a), b = 0.02, [near, mid, top] = this.recipe.rim === 'line' ? [far - 30, far, far + 30] : [far - 8, far + 16, far + (this.recipe.rim === 'gear' ? 66 : 42)]; c.moveTo(CX + Math.cos(h.a - h.half) * near, CY + Math.sin(h.a - h.half) * near); q(h.a - h.half - b, mid); q(h.a - h.half + b, top); q(h.a + h.half - b, top); q(h.a + h.half + b, mid); q(h.a + h.half, near); c.closePath(); }
      c.clip('evenodd'); this.wall(S); c.restore(); return;
    }
    const g = S.gate; if (!g || g.half < 1) { this.wall(S); return; }
    // An open door in the bottom wall, with a bright post on each side.
    const { c } = this; c.save(); c.beginPath(); c.rect(-200, -200, W + 400, H + 400); c.rect(CX - g.half, g.y - 160, 2 * g.half, 320); c.clip('evenodd'); this.wall(S); c.restore();
    for (const s of [-1, 1]) { const x = s * g.half, y = CY + this.shape.floor(x); c.lineCap = 'round'; c.beginPath(); c.moveTo(CX + x, y - 13); c.lineTo(CX + x, y + 19); c.lineWidth = 15; c.strokeStyle = '#fff'; c.stroke(); }
  }
  // A wall with teeth on the inside, like one giant gear. Drawn once and then
  // reused: only the coloured light on its teeth changes.
  toothed(S, teeth) {
    // deep: the new look, with long teeth, bright steel and small screws.
    const { c, style: s } = this, deep = teeth === RIM, root = R + (deep ? 32 : 21), far = R + (deep ? 57 : 50), half = this.reach = far + 14;
    const layer = (draw) => { const cv = makeCanvas(2 * half * this.scale, 2 * half * this.scale), x = cv.getContext('2d'); x.scale(this.scale, this.scale); x.translate(half, half); draw(x); return cv; };
    if (!this.rack) {
      const d = TAU / teeth, inner = this.teeth = new Path2D();
      for (let i = 0; i < teeth; i++) for (const [f, q] of [[-0.3, root], [-0.17, R], [0.17, R], [0.3, root]]) inner.lineTo(Math.cos((i + f) * d) * q, Math.sin((i + f) * d) * q);
      inner.closePath(); const band = new Path2D(inner); band.moveTo(far, 0); band.arc(0, 0, far, 0, TAU); this.lit = new Map();
      this.rack = layer((x) => {
        if (s.alpha) x.globalAlpha = 0.85;
        if (s.glow) { x.lineWidth = 16; x.strokeStyle = fade(s.glow, 0.25); x.stroke(inner); }
        if (deep) { x.beginPath(); x.arc(0, 0, root + 4, 0, TAU); x.arc(0, 0, R, 0, TAU, true); x.fillStyle = '#030306'; x.fill(); }
        const g = x.createLinearGradient(-far * 0.7, -far * 0.7, far * 0.7, far * 0.7); g.addColorStop(0, deep ? light(s.lit, s.glow ? 0.1 : 0.55) : s.lit); g.addColorStop(0.45, deep ? s.lit : s.body); g.addColorStop(1, mix(s.body, '#000000', 0.35));
        x.fillStyle = g; x.fill(band, 'evenodd'); if (s.grain) { x.globalAlpha *= s.grain; x.fillStyle = this.grain; x.fill(band, 'evenodd'); x.globalAlpha /= s.grain; }
        if (deep) {
          x.lineJoin = 'round'; x.lineWidth = 8; x.strokeStyle = s.edge; x.stroke(inner); x.lineWidth = 1.6; x.strokeStyle = s.shine; x.globalAlpha *= 0.6; x.stroke(inner); x.globalAlpha /= 0.6;
          for (let i = 0; i < 22; i++) { const a = ((i + 0.5) / 22) * TAU, u = Math.cos(a) * (R + 45), v = Math.sin(a) * (R + 45); x.beginPath(); x.arc(u, v, 4.6, 0, TAU); x.fillStyle = s.edge; x.fill(); x.beginPath(); x.arc(u - 1.2, v - 1.4, 1.7, 0, TAU); x.fillStyle = s.shine; x.fill(); }
          x.beginPath(); x.arc(0, 0, far - 1, 0, TAU); x.lineWidth = 2; x.strokeStyle = s.edge; x.stroke(); return;
        }
        x.lineWidth = 3; x.strokeStyle = s.edge; x.stroke(band);
        x.beginPath(); x.arc(0, 0, R + 36, 0, TAU); x.lineWidth = 2.5; x.strokeStyle = s.shine; x.globalAlpha *= 0.35; x.stroke();
      });
    }
    const glow = (col) => { if (!this.lit.has(col)) { if (this.lit.size > 2) this.lit.delete(this.lit.keys().next().value); this.lit.set(col, layer((x) => { x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = col; x.stroke(this.teeth); })); } return this.lit.get(col); };
    c.save(); c.translate(CX + this.wave * 0.7 * Math.sin(S.t * 61), CY + this.wave * 0.7 * Math.cos(S.t * 47));
    if (S.ring < 1) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R + 90, -Math.PI / 2 - Math.PI * S.ring, -Math.PI / 2 + Math.PI * S.ring); c.closePath(); c.clip(); }
    const put = (cv, a) => { c.globalAlpha = a; c.drawImage(cv, -half, -half, 2 * half, 2 * half); };
    put(this.rack, 1); c.globalCompositeOperation = 'lighter';
    const hot = Math.min(1, S.tension * 1.5); if (hot > 0) put(glow('#ff3216'), hot); if (hot < 1) put(glow(this.col(S.tint)), (deep ? 0.05 + 0.4 * S.pulse : 0.25 + 0.6 * S.pulse) * (1 - hot));
    c.restore();
  }
  // A thick steel ring. It can glow until it is red hot.
  pipe(S) {
    const { c, style: s } = this, half = this.reach = R + 90;
    const layer = (draw) => { const cv = makeCanvas(2 * half * this.scale, 2 * half * this.scale), x = cv.getContext('2d'); x.scale(this.scale, this.scale); x.translate(half, half); draw(x); return cv; };
    const hoop = (x, r, w, col) => { x.beginPath(); x.arc(0, 0, r, 0, TAU); x.lineWidth = w; x.strokeStyle = col; x.stroke(); };
    if (!this.rack) {
      this.rack = layer((x) => {
        if (s.glow) hoop(x, R + 17, 52, fade(s.glow, 0.22));
        hoop(x, R + 21, 42, 'rgba(0,0,0,.4)'); hoop(x, R + 17, 35, s.edge); hoop(x, R + 17, 30, mix(s.lit, '#000000', 0.08)); hoop(x, R + 9, 10, mix(s.lit, '#000000', 0.26)); hoop(x, R + 19, 11, light(s.lit, 0.3)); hoop(x, R + 29, 6, mix(s.lit, '#000000', 0.28));
        if (s.grain) { x.globalAlpha = s.grain * 0.35; hoop(x, R + 17, 30, this.grain); }
      });
      this.hot = layer((x) => { for (const [w, a] of [[96, 0.06], [74, 0.1], [56, 0.18]]) hoop(x, R + 17, w, `rgba(255,70,20,${a})`); hoop(x, R + 17, 33, '#ff5a26'); hoop(x, R + 18, 15, '#ff9a5c'); hoop(x, R + 18, 6, '#ffd9b0'); });
    }
    c.save(); c.translate(CX + this.wave * 0.7 * Math.sin(S.t * 61), CY + this.wave * 0.7 * Math.cos(S.t * 47));
    if (S.ring < 1) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R + 90, -Math.PI / 2 - Math.PI * S.ring, -Math.PI / 2 + Math.PI * S.ring); c.closePath(); c.clip(); }
    c.drawImage(this.rack, -half, -half, 2 * half, 2 * half); const t = clamp(S.tension * 1.15 - 0.08); if (t > 0) { c.globalAlpha = t * (0.93 + 0.07 * Math.sin(S.t * 31)); c.drawImage(this.hot, -half, -half, 2 * half, 2 * half); }
    c.restore();
  }
  wall(S) {
    if (this.recipe.rim === 'steel' && !S.machine.teeth) { this.pipe(S); return; }
    const { c } = this, t = S.tension, tint = this.col(S.tint), teeth = S.machine.teeth || (this.recipe.rim === 'gear' ? RIM : 0), smash = this.recipe.ending === 'smash'; if (teeth) this.toothed(S, teeth);
    const col = t > 0 ? mix('#ffffff', '#ff3216', Math.min(1, t * 1.5)) : mix('#ffffff', tint, Math.min(0.85, S.pulse));
    const beat = this.still ? 0 : S.pulse, arc = (w, style) => { this.trace(S.ring, 3, this.wave); c.lineWidth = w; c.strokeStyle = style; c.stroke(); };
    c.lineCap = 'butt'; c.lineJoin = 'miter'; c.globalCompositeOperation = 'lighter';
    if (teeth !== RIM) arc(30, fade(t > 0 ? '#ff3a18' : tint, 0.08 + 0.3 * S.pulse + 0.34 * t));
    c.globalCompositeOperation = 'source-over'; if (!teeth) arc(6 + 3 * beat + (this.still ? 0 : 3 * t), col);
    if (t > 0.15) {
      const k = ramp(t, 0.15, 1); c.save(); c.translate(CX, CY); c.lineJoin = c.lineCap = 'round';
      this.cracks.forEach((pts, i) => {
        const u = clamp(k * 1.7 - (i % 5) * 0.16); if (u <= 0) return;
        const m = Math.max(2, Math.ceil(u * pts.length));
        for (const [w, q] of smash ? [[13, 'rgba(255,30,15,.4)'], [5, '#ff4632']] : [[14, 'rgba(255,60,15,.45)'], [4.5, '#fff3d6']]) { c.beginPath(); pts.slice(0, m).forEach((p) => c.lineTo(p[0], p[1])); c.lineWidth = w; c.strokeStyle = q; c.stroke(); }
      });
      c.restore();
    }
  }

  shards(S) {
    const { c } = this;
    for (const s of S.shards) {
      c.save(); c.globalAlpha = 1 - ramp(s.age, 0.9, 1.9); c.translate(s.x, s.y); c.rotate(s.rot);
      c.beginPath(); for (const p of s.pts) c.lineTo(p[0], p[1]); c.lineJoin = 'round';
      if (s.red) { c.lineCap = 'round'; c.lineWidth = 11; c.strokeStyle = 'rgba(255,40,20,.35)'; c.stroke(); c.lineWidth = 4.5; c.strokeStyle = '#ff5240'; c.stroke(); c.restore(); continue; }
      c.lineWidth = 15; c.lineCap = 'round'; c.strokeStyle = fade('#ff4a1e', 0.6); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); c.restore();
    }
  }

  pops(S) {
    const { c } = this;
    for (const p of S.pops) {
      const u = p.age / 0.26, r = p.r * (1 + 0.75 * u);
      if (u < 0.3) { c.globalAlpha = 1 - u * 3; this.stamp(p.x, p.y, r, this.colors.length); }
      c.globalAlpha = (1 - u) * 0.95; c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.lineWidth = p.r * 0.5 * (1 - u) + 1; c.strokeStyle = this.colors[p.color]; c.stroke();
    }
    c.globalAlpha = 1;
  }

  shocks(S) {
    const { c } = this; c.globalCompositeOperation = 'lighter';
    for (const s of S.shocks) {
      const u = s.age / s.life, k = 1 - (1 - u) ** 3;
      c.globalAlpha = (1 - u) * 0.85; c.beginPath(); c.arc(s.x, s.y, s.size * k + 4, 0, TAU); c.lineWidth = s.width * (1 - u) + 1; c.strokeStyle = this.col(s.color); c.stroke();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  particles(S) {
    const { c } = this; c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (const p of S.parts) {
      const u = p.age / p.life; c.globalAlpha = 1 - u;
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03 + 0.1); c.lineWidth = p.size * (1 - u * 0.7); c.strokeStyle = p.color < 0 ? '#ffe2b0' : light(this.colors[p.color], 0.3); c.stroke();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  blackHole(S) {
    const { c } = this, k = S.hole; c.save(); c.translate(CX, CY); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      c.save(); c.rotate(S.t * (3 + i) + i); c.scale(1, 0.5 + i * 0.09); c.beginPath(); c.arc(0, 0, (76 + i * 36) * k, 0, 4.2);
      c.lineWidth = 16 - i * 2; c.lineCap = 'round'; c.strokeStyle = fade(this.colors[(i * 2 + this.recipe.firstColor) % 12], 0.75 - i * 0.1); c.stroke(); c.restore();
    }
    c.globalCompositeOperation = 'source-over'; c.beginPath(); c.arc(0, 0, 66 * k, 0, TAU); c.fillStyle = '#000'; c.fill(); c.lineWidth = 7; c.strokeStyle = '#fff'; c.stroke(); c.restore();
  }

  // Soft, curved, at the top inside the arena and over the balls: it cannot be
  // cropped off without cutting the video, and it does not get in the way.
  watermark() {
    const { c } = this, name = CONFIG.watermark.trim(), px = 58, r = R * 0.72; if (!name) return;
    c.save(); c.translate(CX, CY); c.font = `700 ${px}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = CONFIG.watermarkOpacity; c.fillStyle = '#fff';
    const chars = [...name], w = chars.map((ch) => c.measureText(ch).width + 14); let at = -w.reduce((a, b) => a + b, 0) / 2;
    chars.forEach((ch, i) => { const a = (at + w[i] / 2) / r; at += w[i]; c.save(); c.rotate(a); c.translate(0, -r); c.fillText(ch, 0, 0); c.restore(); });
    c.restore();
  }

  // Soft glow: shrink the picture, keep only its bright parts, add it back blurred.
  bloom() {
    const { c, canvas, mips } = this; c.setTransform(1, 0, 0, 1, 0, 0); let src = canvas;
    mips.forEach((m, i) => {
      const x = m.getContext('2d'); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.drawImage(src, 0, 0, m.width, m.height);
      if (!i) { x.globalCompositeOperation = 'multiply'; x.drawImage(m, 0, 0); } src = m;
    });
    for (let i = mips.length - 1; i > 0; i--) { const x = mips[i - 1].getContext('2d'); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.7; x.drawImage(mips[i], 0, 0, mips[i - 1].width, mips[i - 1].height); }
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.24; c.drawImage(mips[0], 0, 0, canvas.width, canvas.height);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  }
}

// Works on both #hex and rgba() colours.
function fadeAny(col, a) { return col[0] === '#' ? fade(col, a) : col.replace(/[\d.]+\)$/, `${a})`); }
