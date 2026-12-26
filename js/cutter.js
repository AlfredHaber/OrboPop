import { RATE } from './sound.js';
import { LONGEST, SHORTEST } from './clips.js';
import { MOMENTS, WAYS, once } from './packs.js';
import { clamp } from './util.js';

// The screen where you choose which part of a sound is used.

const $ = (id) => document.getElementById(id);
const clock = (s) => { const d = Math.round(s * 10); return `${Math.floor(d / 600)}:${String(Math.floor(d / 10) % 60).padStart(2, '0')}.${d % 10}`; };
let c = null, view = 0, span = 1, bars = [], held = null, touched = false, source = null, began = 0, offset = 0, frame = 0, getAudio = null, ctx = null;

// audio: gives the running audio context, started by the tap itself.
export function openCutter(clip, audio) {
  c = clip; getAudio = audio; touched = !!clip.id; span = c.seconds < LONGEST * 1.5 ? c.seconds : LONGEST; view = clamp(c.start - 1, 0, c.seconds - span);
  $('cutTitle').textContent = c.title; $('cutFar').hidden = span === c.seconds; $('cutAt').max = c.seconds - span; $('cutAt').value = view;
  const when = Object.entries(MOMENTS[c.part]); if (!(c.when in MOMENTS[c.part])) c.when = when[0][0];
  $('cutWhen').replaceChildren(...when.map(([id, text]) => new Option(text, id))); $('cutWhen').parentElement.hidden = when.length < 2; $('cutWhen').value = c.when; measure(); draw(); way();
}
export function closeCutter() { silence(); c = null; }
export const cutResult = () => ({ ...c });

function measure() {
  const n = 150, w = (span * RATE) / n; bars = [];
  for (let i = 0; i < n; i++) { let p = 0; const a = Math.floor(view * RATE + i * w), b = Math.min(c.mono.length, a + w), hop = Math.max(1, Math.floor(w / 400)); for (let k = a; k < b; k += hop) p = Math.max(p, Math.abs(c.mono[k])); bars.push(p); }
  const top = Math.max(0.01, ...bars); bars = bars.map((v) => v / top);
}
function draw() {
  if (!c || $('cut').hidden) return;
  const cv = $('wave'), dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight, x = cv.getContext('2d');
  cv.width = W * dpr; cv.height = H * dpr; x.scale(dpr, dpr);
  const at = (s) => ((s - view) / span) * W, a = at(c.start), b = at(c.stop), color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(a, 0, b - a, H);
  bars.forEach((v, i) => { const px = ((i + 0.5) / bars.length) * W, h = Math.max(2, v * (H - 24)); x.fillStyle = px >= a && px <= b ? '#fff' : 'rgba(255,255,255,.28)'; x.fillRect(px - 0.8, (H - h) / 2, 1.6, h); });
  for (const [px, left] of [[a, true], [b, false]]) {
    x.fillStyle = color; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1.5; x.fillRect(px - 1.5, 0, 3, H);
    x.beginPath(); x.roundRect(clamp(left ? px - 17 : px - 1, 1, W - 19), H / 2 - 19, 18, 38, 7); x.fill(); x.stroke();
  }
  if (source) { const s = offset + ctx.currentTime - began; if (s >= offset) { x.fillStyle = '#fff'; x.fillRect(at(Math.min(c.stop, s)) - 1, 0, 2, H); } }
  $('cutStart').textContent = clock(c.start); $('cutStop').textContent = clock(c.stop); $('cutLong').textContent = `${(c.stop - c.start).toFixed(1)} seconds`;
}
function way() {
  $('cutWays').textContent = '';
  for (const [id, [label]] of Object.entries(WAYS)) {
    const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', String(c.how === id));
    // A song that keeps going needs more than the few seconds a clip starts with.
    b.onclick = () => { silence(); c.how = id; if (id === 'flow' && !touched) { c.stop = Math.min(c.to, c.start + LONGEST); fit(); } draw(); way(); $('cutWays').children[Object.keys(WAYS).indexOf(id)].focus(); };
    $('cutWays').append(b);
  }
  const single = once(c.when); $('cutWays').hidden = single; $('cutWay').textContent = c.when === 'loop' ? 'It starts again and again, until the video ends.' : c.when === 'work' ? 'Every time, it starts again.' : single ? 'It plays once.' : WAYS[c.how][1];
}
// Keeps both ends of the choice on screen.
function fit() { const v = clamp(view, Math.max(0, c.stop - span), Math.min(c.start, c.seconds - span)); if (v !== view) { view = v; $('cutAt').value = v; measure(); } }
function move(end, s) {
  touched = true;
  if (end === 'start') c.start = clamp(s, Math.max(0, c.stop - LONGEST), c.stop - SHORTEST); else c.stop = clamp(s, c.start + SHORTEST, Math.min(c.seconds, c.start + LONGEST));
  fit(); draw();
}

function silence() { const s = source; source = null; try { s?.stop(); } catch { /* already over */ } cancelAnimationFrame(frame); $('cutPlay').textContent = 'Play this part'; }
async function hear(from = c.start) {
  silence(); ctx = await getAudio(); if (!c) return; silence();
  const a = Math.floor(from * RATE), n = Math.max(1, Math.floor((c.stop - from) * RATE)), b = ctx.createBuffer(1, n, RATE), d = b.getChannelData(0); let peak = 0.01;
  for (let i = 0; i < n; i++) { d[i] = c.mono[a + i] || 0; peak = Math.max(peak, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] *= (0.8 / peak) * Math.min(1, (n - i) / 1400);
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); began = ctx.currentTime + 0.03; offset = from; s.start(began); source = s;
  s.onended = () => { if (source === s) { silence(); draw(); } }; $('cutPlay').textContent = 'Stop';
  const run = () => { if (source === s) { draw(); frame = requestAnimationFrame(run); } }; run();
}
const taste = (end) => hear(end === 'start' ? c.start : Math.max(c.start, c.stop - 1.2));

const wave = $('wave'), where = (e) => { const r = wave.getBoundingClientRect(); return view + clamp((e.clientX - r.left) / r.width, 0, 1) * span; };
wave.onpointerdown = (e) => { silence(); const s = where(e); held = s < c.start || (s <= c.stop && s - c.start <= c.stop - s) ? 'start' : 'stop'; wave.setPointerCapture(e.pointerId); move(held, s); };
wave.onpointermove = (e) => { if (held) move(held, where(e)); };
// Letting go plays what you just changed: the beginning, or the last second.
wave.onpointerup = () => { const h = held; held = null; if (h) taste(h); };
wave.onpointercancel = () => { held = null; };
for (const b of document.querySelectorAll('[data-nudge]')) b.onclick = () => { const [end, by] = b.dataset.nudge.split(' '); move(end, c[end] + +by); taste(end); };
$('cutAt').oninput = () => { silence(); const d = +$('cutAt').value - view, long = c.stop - c.start; view += d; c.start = clamp(c.start + d, view, view + span - long); c.stop = c.start + long; measure(); draw(); };
$('cutAt').onchange = () => taste('start');
$('cutPlay').onclick = () => { if (source) { silence(); draw(); } else hear(); };
$('cutWhen').onchange = () => { c.when = $('cutWhen').value; way(); };
addEventListener('resize', draw);
