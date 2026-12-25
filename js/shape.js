import { TAU } from './util.js';

// The walls the balls bounce off: a circle, a box or a hexagon.
// All positions are measured from the centre of the arena.
const POLY = { square: { sides: 4, d: 446 }, hex: { sides: 6, d: 462 } };

export function makeShape(kind, R) {
  const p = POLY[kind];
  const walls = p ? Array.from({ length: p.sides }, (_, i) => { const a = (i / p.sides) * TAU; return { nx: Math.cos(a), ny: Math.sin(a), d: p.d }; }) : null;
  // Distance from the centre to the wall in one direction.
  const rim = (a) => {
    if (!walls) return R;
    const c = Math.cos(a), s = Math.sin(a); let best = 1e9;
    for (const w of walls) { const k = c * w.nx + s * w.ny; if (k > 1e-6) best = Math.min(best, w.d / k); }
    return best;
  };
  return {
    kind, walls, rim,
    inside(x, y, margin = 0) { return walls ? walls.every((w) => x * w.nx + y * w.ny <= w.d - margin) : x * x + y * y <= (R - margin) ** 2; },
    // Height of the bottom wall at this x.
    floor(x) { return walls ? Math.min(...walls.filter((w) => w.ny > 0.01).map((w) => (w.d - x * w.nx) / w.ny)) : Math.sqrt(Math.max(0, R * R - x * x)); },
    // Nearest point that keeps this distance from every wall.
    clamp(x, y, margin) {
      if (!walls) { const d = Math.hypot(x, y), m = R - margin; return d > m ? [(x * m) / d, (y * m) / d] : [x, y]; }
      for (let k = 0; k < 2; k++) for (const w of walls) { const o = x * w.nx + y * w.ny - (w.d - margin); if (o > 0) { x -= o * w.nx; y -= o * w.ny; } }
      return [x, y];
    },
    // The corners, or null for a circle.
    corners(grow = 0) {
      if (!p) return null;
      const h = Math.PI / p.sides, r = (p.d + grow) / Math.cos(h);
      return walls.map((_, i) => { const a = (2 * i + 1) * h; return [Math.cos(a) * r, Math.sin(a) * r]; });
    },
    // Part of the outline, from the top going down both sides.
    outline(part = 1, grow = 0) {
      const n = Math.max(1, Math.round(120 * part)), out = [];
      for (let i = -n; i <= n; i++) { const a = -Math.PI / 2 + (i / 120) * Math.PI, r = rim(a) + grow; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
      return out;
    },
  };
}
