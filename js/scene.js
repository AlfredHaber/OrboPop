import { TAU, clamp, lerp, smooth, ramp, backOut, light, dark, fade, mix, makeCanvas, makeRng } from './util.js';
import { W, H, CX, CY, R, AFTERMATH } from './sim.js';
import { CONFIG } from '../config.js';

const FONT = '"SF Pro Rounded", ui-rounded, "Segoe UI Variable Display", Roboto, system-ui, sans-serif';
const TURNS = 16; // pre-drawn rotation steps per ball colour

export class Scene {
  constructor(recipe, canvas, scale) {
    this.recipe = recipe; this.canvas = canvas; this.scale = scale;
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    this.c = canvas.getContext('2d', { alpha: false });
    this.big = this.atlas(34 * scale); this.small = this.atlas(16 * scale);
    this.bg = this.background();
    this.layer = makeCanvas(760 * scale, 760 * scale);
    this.mips = [4, 8, 16].map((d) => makeCanvas(canvas.width / d, canvas.height / d));
    const rng = makeRng(recipe.seed ^ 77);
    this.dust = Array.from({ length: 46 }, () => ({ x: rng.f() * W, y: rng.f() * H, r: rng.range(1.2, 3.8), p: rng.f() * TAU, w: rng.int(1, 3), a: rng.range(0.12, 0.45) }));
    this.cracks = Array.from({ length: 13 }, (_, i) => {
      let a = (i / 13) * TAU + rng.range(-0.15, 0.15), d = R + 5; const pts = [];
      for (let k = 0; k < 6; k++) { pts.push([Math.cos(a) * d, Math.sin(a) * d]); d += rng.range(14, 38) * (i % 2 ? 1 : -1); a += rng.range(-0.07, 0.07); }
      return pts;
    });
    this.glassCracks = Array.from({ length: 17 }, (_, i) => {
      let a = (i / 17) * TAU + rng.range(-0.12, 0.12), d = 60; const pts = [];
      while (d < 950) { pts.push([Math.cos(a) * d, Math.sin(a) * d]); d += rng.range(60, 190); a += rng.range(-0.12, 0.12); }
      return pts;
    });
  }

  background() {
    const c = makeCanvas(this.canvas.width, this.canvas.height), x = c.getContext('2d');
    x.scale(this.scale, this.scale);
    const [a, b] = this.recipe.palette.bg;
    x.fillStyle = b; x.fillRect(0, 0, W, H);
    const g = x.createRadialGradient(CX, CY, 120, CX, CY, 1150);
    g.addColorStop(0, a); g.addColorStop(0.5, mix(a, b, 0.55)); g.addColorStop(1, b);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    return c;
  }

  // Every ball colour is drawn once, in 16 rotations, then stamped many times.
  atlas(r) {
    const { balls } = this.recipe.palette, style = this.recipe.ballStyle;
    const s = Math.ceil(r * 2 + 4), c = makeCanvas(s * TURNS, s * balls.length), x = c.getContext('2d');
    balls.forEach((col, row) => {
      const other = balls[(row + 2) % balls.length];
      for (let t = 0; t < TURNS; t++) {
        x.save(); x.translate(t * s + s / 2, row * s + s / 2); x.scale(r, r);
        x.beginPath(); x.arc(0, 0, 1, 0, TAU); x.clip();
        x.fillStyle = col; x.fillRect(-1, -1, 2, 2);
        x.save(); x.rotate((t / TURNS) * TAU);
        if (style === 'marble') {
          x.lineWidth = 0.34; x.strokeStyle = light(col, 0.72);
          x.beginPath(); x.moveTo(-1, -0.25); x.bezierCurveTo(-0.3, -0.9, 0.3, 0.9, 1, 0.25); x.stroke();
          x.lineWidth = 0.16; x.strokeStyle = dark(col, 0.35);
          x.beginPath(); x.moveTo(-1, 0.25); x.bezierCurveTo(-0.3, -0.35, 0.3, 1.3, 1, 0.75); x.stroke();
        } else if (style === 'beach') {
          for (let i = 0; i < 6; i += 2) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 1.1, (i / 6) * TAU, ((i + 1) / 6) * TAU); x.fillStyle = i ? '#ffffff' : light(col, 0.85); x.fill(); }
          x.beginPath(); x.arc(0, 0, 0.2, 0, TAU); x.fillStyle = '#fff'; x.fill();
        } else if (style === 'planet') {
          for (const [y, h, k] of [[-0.75, 0.22, 0.4], [-0.3, 0.16, 0.65], [0.12, 0.3, 0.3], [0.62, 0.14, 0.6]]) { x.fillStyle = light(col, k); x.fillRect(-1, y, 2, h); }
          x.beginPath(); x.ellipse(0.32, 0.26, 0.24, 0.15, 0, 0, TAU); x.fillStyle = dark(col, 0.35); x.fill();
        } else if (style === 'neon') {
          x.fillStyle = dark(col, 0.58); x.fillRect(-1, -1, 2, 2);
          x.lineWidth = 0.34; x.strokeStyle = col; x.beginPath(); x.arc(0, 0, 0.78, 0, TAU); x.stroke();
          x.beginPath(); x.arc(0.24, 0, 0.26, 0, TAU); x.fillStyle = light(col, 0.5); x.fill();
        } else {
          const g = x.createLinearGradient(-1, -1, 1, 1); g.addColorStop(0, light(col, 0.75)); g.addColorStop(0.5, col); g.addColorStop(1, other); x.fillStyle = g; x.fillRect(-1, -1, 2, 2);
        }
        x.restore();
        // Light stays still while the pattern rolls.
        const sh = x.createRadialGradient(-0.35, -0.42, 0.1, 0, 0, 1.02);
        sh.addColorStop(0, 'rgba(255,255,255,.28)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(0.8, 'rgba(8,3,16,.16)'); sh.addColorStop(1, 'rgba(8,3,16,.62)');
        if (style !== 'neon') { x.fillStyle = sh; x.fillRect(-1, -1, 2, 2); }
        x.beginPath(); x.ellipse(-0.36, -0.46, 0.27, 0.17, -0.7, 0, TAU); x.fillStyle = `rgba(255,255,255,${style === 'neon' ? 0.35 : 0.85})`; x.fill();
        x.restore();
      }
    });
    return { c, s, r };
  }

  draw(S) {
    const { c, scale } = this, pal = this.recipe.palette, D = this.recipe.duration;
    const loop = (S.t / D) * TAU; // slow background motion that also loops
    const hot = S.tension;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.drawImage(this.bg, 0, 0);

    // Camera: shake, a slow push-in while it fills, a gasp just before the boom.
    const tau = S.t - S.tBoom, sh = S.shake;
    const gasp = tau < 0 && tau > -0.22 ? smooth(1 + tau / 0.22) * 0.05 : 0;
    const zoom = 1 + 0.045 * hot + 0.012 * S.pulse - gasp + (tau >= 0 && tau < 0.4 ? 0.09 * (1 - tau / 0.4) : 0);
    const ox = Math.sin(S.t * 91) * sh * 0.6 + Math.sin(S.t * 57) * sh * 0.4, oy = Math.cos(S.t * 83) * sh * 0.6 + Math.sin(S.t * 67) * sh * 0.4;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    this.lightWash(S, loop);
    c.translate(CX + ox, CY + oy); c.scale(zoom, zoom); c.rotate(Math.sin(S.t * 71) * sh * 0.0005); c.translate(-CX, -CY);
    this.cam = c.getTransform();

    if (S.ring > 0) this.disc(S);
    if (S.hole > 0) this.blackHole(S);
    this.balls(S);
    const front = S.end.s > 1.3 || S.end.y < -60;
    if (!front) this.hero(S);
    if (S.ring > 0) this.ring(S);
    this.shards(S); this.shocks(S); this.particles(S);
    if (front) this.hero(S);

    c.setTransform(scale, 0, 0, scale, 0, 0);
    if (S.glass > 0) this.glass(S);
    this.counter(S, tau);
    this.bloom();
    if (S.flash > 0.01) { c.globalAlpha = Math.min(1, S.flash * 0.95); c.fillStyle = '#fff6e8'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    this.watermark(S);
    this.hook(S, D);
  }

  lightWash(S, loop) {
    const { c } = this, pal = this.recipe.palette;
    const col = S.tension > 0 ? mix(pal.glow, '#ff3a1c', S.tension) : pal.glow;
    const a = (0.16 + 0.2 * S.pulse + 0.32 * S.tension) * (0.45 + 0.55 * S.ring);
    const g = c.createRadialGradient(CX, CY, R * 0.7, CX, CY, R * 2);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(0.75, a);
    g.addColorStop(0, col); g.addColorStop(0.35, fade(pal.glow, 0.28)); g.addColorStop(1, fade(pal.glow, 0));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const d of this.dust) {
      c.globalAlpha = d.a * (0.6 + 0.4 * Math.sin(loop * d.w * 4 + d.p));
      c.beginPath(); c.arc(d.x + Math.sin(loop * d.w + d.p) * 40, d.y + Math.cos(loop * d.w + d.p) * 60, d.r, 0, TAU);
      c.fillStyle = light(pal.glow, 0.5); c.fill();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  disc(S) {
    const { c } = this, [a, b] = this.recipe.palette.bg;
    c.globalAlpha = S.ring;
    const g = c.createRadialGradient(CX, CY - 120, 60, CX, CY, R);
    g.addColorStop(0, mix(a, '#ffffff', 0.07)); g.addColorStop(0.75, mix(a, b, 0.45)); g.addColorStop(1, mix(b, '#000000', 0.2));
    c.beginPath(); c.arc(CX, CY, R, 0, TAU); c.fillStyle = g; c.fill();
    c.globalAlpha = 1;
  }

  blackHole(S) {
    const { c } = this, k = S.hole, pal = this.recipe.palette;
    c.save(); c.translate(CX, CY); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      c.save(); c.rotate(S.t * (3 + i) + i); c.scale(1, 0.5 + i * 0.1);
      c.beginPath(); c.arc(0, 0, (70 + i * 34) * k, 0, 4.2); c.lineWidth = 15 - i * 2; c.lineCap = 'round'; c.strokeStyle = fade(pal.balls[i], 0.75 - i * 0.11); c.stroke(); c.restore();
    }
    c.globalCompositeOperation = 'source-over';
    c.beginPath(); c.arc(0, 0, 62 * k, 0, TAU); c.fillStyle = '#000'; c.fill();
    c.lineWidth = 7; c.strokeStyle = '#fff'; c.stroke(); c.restore();
  }

  balls(S) {
    const { c } = this, A = S.r > 17 ? this.big : this.small, pad = A.s / (A.r * 2);
    const { x, y, vx, vy, color, ang, dead, size, age, n } = S;
    const loose = S.phase === 'after';
    // Fast balls become streaks of light: far cheaper, and it looks like speed.
    if (loose) {
      const pal = this.recipe.palette.balls;
      c.lineCap = 'round';
      for (let k = 0; k < pal.length; k++) {
        c.beginPath();
        for (let i = 0; i < n; i++) {
          if (dead[i] || color[i] !== k || vx[i] * vx[i] + vy[i] * vy[i] < 810000) continue;
          c.moveTo(x[i], y[i]); c.lineTo(x[i] - vx[i] * 0.03, y[i] - vy[i] * 0.03);
        }
        c.lineWidth = S.r * 1.8; c.strokeStyle = fade(pal[k], 0.42); c.stroke();
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      if (dead[i]) continue;
      let r = S.r * size[i] * Math.min(1, 0.35 + age[i] / 0.2);
      if (i === 0) { r *= S.leadShow; if (r <= 0.5) continue; if (n < 30) this.leadGlow(S, r); }
      const f = (((ang[i] / TAU) * TURNS) % TURNS + TURNS) % TURNS | 0, d = r * 2 * pad;
      c.drawImage(A.c, f * A.s, color[i] * A.s, A.s, A.s, x[i] - d / 2, y[i] - d / 2, d, d);
      if (age[i] < 0.12 && !loose && i) { c.globalAlpha = (1 - age[i] / 0.12) * 0.7; c.beginPath(); c.arc(x[i], y[i], r, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.globalAlpha = 1; }
    }
  }

  leadGlow(S, r) {
    const { c } = this, x = S.x[0], y = S.y[0], k = clamp(1 - (S.n - 1) / 30);
    const col = this.recipe.palette.balls[0], g = c.createRadialGradient(x, y, r * 0.5, x, y, r * 4);
    g.addColorStop(0, fade(light(col, 0) && col, 0.6 * k)); g.addColorStop(1, fade(col, 0));
    c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    c.lineCap = 'round'; c.lineWidth = r * 1.3; c.strokeStyle = fade(col, 0.25 * k);
    const s = S.lead ? 0.02 : 0.05;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - S.vx[0] * s, y - S.vy[0] * s); c.stroke();
    c.globalCompositeOperation = 'source-over';
  }

  hero(S) {
    const { c } = this, h = S.hero, p = h.pose, e = S.end;
    if (!e.show || e.sx <= 0) return;
    const place = (x) => {
      x.translate(h.x + p.dx + e.x, h.y + p.dy + e.y); x.rotate(p.rot + e.rot);
      x.scale(p.sx * e.s * e.sx, p.sy * e.s * e.sy);
    };
    if (e.soot) {
      // Paint the body on its own layer so it can be blackened, then add clean eyes.
      const L = this.layer, x = L.getContext('2d'), k = this.scale;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, L.width, L.height);
      x.setTransform(k * p.sx, 0, 0, k * p.sy, L.width / 2, L.height / 2);
      h.body(x, S);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(17,12,20,.93)'; x.fillRect(-500, -500, 1000, 1000);
      x.globalCompositeOperation = 'source-over';
      const col = h.color; h.color = '#1b1520'; h.face(x, S); h.color = col;
      c.save(); c.translate(h.x + p.dx, h.y + p.dy); c.rotate(p.rot + e.rot);
      c.drawImage(L, -380, -380, 760, 760); c.restore();
      return;
    }
    c.save(); place(c);
    if (S.tension > 0) c.translate(Math.sin(S.t * 97) * 6 * S.tension, Math.cos(S.t * 113) * 6 * S.tension);
    h.body(c, S); h.face(c, S); c.restore();
  }

  ring(S) {
    const { c } = this, pal = this.recipe.palette, t = S.tension;
    const sweep = Math.PI * S.ring, top = -Math.PI / 2;
    const base = t > 0 ? mix('#ffffff', '#ff3b1f', Math.min(1, t * 1.4)) : light(pal.glow, 0.55);
    c.lineCap = S.ring < 1 ? 'round' : 'butt';
    const arc = (w, style, r = R + 7) => { c.beginPath(); c.arc(CX, CY, r, top - sweep, top + sweep); c.lineWidth = w; c.strokeStyle = style; c.stroke(); };
    c.globalCompositeOperation = 'lighter';
    arc(44, fade(t > 0 ? '#ff4a22' : pal.glow, 0.13 + 0.22 * S.pulse + 0.3 * t));
    c.globalCompositeOperation = 'source-over';
    arc(17, dark(pal.glow, 0.72));
    // The ring is also the progress bar: it fills from the bottom up both sides.
    if (S.ring >= 1 && S.fill > 0.001) {
      const u = Math.PI * Math.min(1, S.n / this.recipe.max), g = c.createLinearGradient(CX - R, CY + R, CX + R, CY - R);
      if (t > 0) { g.addColorStop(0, base); g.addColorStop(1, base); }
      else pal.balls.slice(0, 5).forEach((col, i) => g.addColorStop(i / 4, col));
      c.beginPath(); c.arc(CX, CY, R + 7, Math.PI / 2 - u, Math.PI / 2 + u); c.lineWidth = 15; c.lineCap = u < Math.PI ? 'round' : 'butt'; c.strokeStyle = g; c.stroke();
    }
    arc(3, fade('#ffffff', 0.85), R + 1); arc(2, fade('#ffffff', 0.35), R + 14);
    if (t > 0.3) {
      const k = ramp(t, 0.3, 1);
      c.save(); c.translate(CX, CY); c.lineJoin = 'round'; c.lineCap = 'round';
      this.cracks.forEach((pts, i) => {
        const u = clamp(k * 1.7 - (i % 5) * 0.16); if (u <= 0) return;
        const m = Math.max(2, Math.ceil(u * pts.length));
        for (const [w, col] of [[13, 'rgba(255,70,20,.45)'], [4.5, '#fff3d6']]) { c.beginPath(); pts.slice(0, m).forEach((p) => c.lineTo(p[0], p[1])); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
      });
      c.restore();
    }
  }

  shards(S) {
    const { c } = this;
    for (const s of S.shards) {
      c.save(); c.globalAlpha = 1 - ramp(s.age, 0.8, 1.8); c.translate(s.x, s.y); c.rotate(s.rot);
      c.beginPath(); c.arc(-Math.cos(s.a) * R, -Math.sin(s.a) * R, R, s.a - s.len / 2, s.a + s.len / 2);
      c.lineWidth = 17; c.lineCap = 'round'; c.strokeStyle = mix('#ff5a2a', this.recipe.palette.glow, ramp(s.age, 0, 0.6)); c.stroke();
      c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.restore();
    }
    c.globalAlpha = 1;
  }

  shocks(S) {
    const { c } = this; c.globalCompositeOperation = 'lighter';
    for (const s of S.shocks) {
      const u = s.age / s.life, k = 1 - (1 - u) ** 3;
      c.globalAlpha = (1 - u) * 0.8; c.beginPath(); c.arc(s.x, s.y, s.size * k + 4, 0, TAU);
      c.lineWidth = s.width * (1 - u) + 1; c.strokeStyle = s.color; c.stroke();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  particles(S) {
    const { c } = this;
    for (const p of S.parts) {
      const u = p.age / p.life;
      if (p.type === 'smoke') {
        c.globalAlpha = (1 - u) * 0.5; c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + u), 0, TAU); c.fillStyle = p.color; c.fill();
      } else if (p.type === 'sprinkle') {
        c.globalAlpha = 1 - u * u; const dx = Math.cos(p.rot) * p.size, dy = Math.sin(p.rot) * p.size;
        c.beginPath(); c.moveTo(p.x - dx, p.y - dy); c.lineTo(p.x + dx, p.y + dy); c.lineWidth = 9; c.lineCap = 'round'; c.strokeStyle = p.color; c.stroke();
      } else {
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - u;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03 + 0.1); c.lineWidth = p.size * (1 - u * 0.7); c.lineCap = 'round'; c.strokeStyle = p.color; c.stroke();
        c.globalCompositeOperation = 'source-over';
      }
    }
    c.globalAlpha = 1;
  }

  // Cracks on "your screen" when a character is thrown at it.
  glass(S) {
    const { c } = this;
    c.save(); c.translate(CX, 820); c.globalAlpha = S.glass; c.lineJoin = 'round';
    for (const [w, col, o] of [[7, 'rgba(0,0,0,.3)', 4], [3.5, 'rgba(255,255,255,.85)', 0]]) {
      c.lineWidth = w; c.strokeStyle = col;
      for (const pts of this.glassCracks) { c.beginPath(); for (const p of pts) c.lineTo(p[0] + o, p[1] + o); c.stroke(); }
      for (const k of [1, 2, 4]) { c.beginPath(); this.glassCracks.forEach((pts, i) => { const p = pts[Math.min(pts.length - 1, k)]; if (i % 4 === 3) c.moveTo(p[0] + o, p[1] + o); else c.lineTo(p[0] + o, p[1] + o); }); c.stroke(); }
    }
    c.restore();
  }

  text(str, x, y, px, weight, fill, o = {}) {
    const { c } = this;
    c.font = `${weight} ${px}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    if ('letterSpacing' in c) c.letterSpacing = `${o.space || 0}px`;
    if (o.outline) { c.lineJoin = 'round'; c.lineWidth = o.outline; c.strokeStyle = 'rgba(0,0,0,.45)'; c.strokeText(str, x, y); }
    c.fillStyle = fill; c.fillText(str, x, y);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
  }

  counter(S, tau) {
    const { c } = this, max = this.recipe.max, y = 290;
    const fmt = (n) => n.toLocaleString('en-US');
    if (tau >= 0 && !S.done.has('ball')) {
      if (tau < 1.5) for (const d of S.digits || []) {
        c.save(); c.globalAlpha = 1 - ramp(tau, 0.9, 1.5);
        c.translate(CX + d.ox * 78 + d.vx * tau, y + d.vy * tau + 1000 * tau * tau); c.rotate(d.vr * tau);
        this.text(d.ch, 0, 0, 150, 800, '#ff6a3c', { outline: 10 }); c.restore();
      }
      return;
    }
    const inA = tau >= 0 ? smooth(ramp(tau, AFTERMATH - 0.75, AFTERMATH - 0.45)) : 1;
    const t = S.tension, k = 1 + 0.2 * S.pop + 0.1 * t + (t ? Math.sin(S.t * 40) * 0.02 * t : 0);
    c.save(); c.globalAlpha = inA; c.translate(CX + (t ? Math.sin(S.t * 77) * 7 * t : 0), y); c.scale(k, k);
    this.text(fmt(tau >= 0 ? 1 : S.n), 0, 0, 150, 800, t > 0 ? mix('#ffffff', '#ff4a26', Math.min(1, t * 2.2)) : '#ffffff', { outline: 10 });
    c.restore();
    c.globalAlpha = inA * 0.9;
    if (t > 0) { if (Math.sin(S.t * 18) > -0.35) this.text('FULL!', CX, y + 108, 46, 800, '#ff6a3c', { space: 8, outline: 6 }); }
    else this.text(`/ ${fmt(max)}`, CX, y + 108, 44, 700, light(this.recipe.palette.glow, 0.6), { space: 2 });
    c.globalAlpha = 1;
  }

  hook(S, D) {
    const a = Math.max(1 - ramp(S.t, 2.6, 3.1), ramp(S.t, D - 0.45, D - 0.05));
    if (a <= 0) return;
    this.c.globalAlpha = a; this.text(this.recipe.hook, CX, 158, 52, 750, '#ffffff', { outline: 9 }); this.c.globalAlpha = 1;
  }

  // Small, soft, and curved against the ring: cropping it off would cut the
  // circle. A second, almost invisible copy sits over the balls.
  watermark() {
    const { c } = this, name = CONFIG.watermark.trim();
    if (!name) return;
    const arc = (r, px, alpha, bottom, space) => {
      c.save(); c.translate(CX, CY); c.font = `700 ${px}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.globalAlpha = alpha; c.fillStyle = '#fff';
      const chars = [...name], w = chars.map((ch) => c.measureText(ch).width + space), total = w.reduce((a, b) => a + b, 0);
      let at = -total / 2;
      chars.forEach((ch, i) => {
        const a = (at + w[i] / 2) / r; at += w[i];
        c.save(); c.rotate(bottom ? -a : a); c.translate(0, bottom ? r : -r); c.fillText(ch, 0, 0); c.restore();
      });
      c.restore();
    };
    arc(R + 48, 37, CONFIG.watermarkOpacity, true, 4);
    arc(R * 0.66, 60, CONFIG.watermarkOpacity * 0.17, false, 14);
  }

  // Soft glow: shrink the picture, keep only its bright parts, add it back blurred.
  bloom() {
    const { c, canvas, mips } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    let src = canvas;
    mips.forEach((m, i) => {
      const x = m.getContext('2d'); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.imageSmoothingEnabled = true;
      x.drawImage(src, 0, 0, m.width, m.height);
      if (!i) { x.globalCompositeOperation = 'multiply'; x.drawImage(m, 0, 0); }
      src = m;
    });
    for (let i = mips.length - 1; i > 0; i--) {
      const x = mips[i - 1].getContext('2d'); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.7; x.drawImage(mips[i], 0, 0, mips[i - 1].width, mips[i - 1].height);
    }
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.24; c.imageSmoothingEnabled = true;
    c.drawImage(mips[0], 0, 0, canvas.width, canvas.height);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  }
}
