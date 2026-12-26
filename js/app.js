import { CONFIG } from '../config.js';
import { dailyRecipe, OPTIONS, fits, captionOf } from './recipe.js';
import { FPS } from './sim.js';
import { makeSim, makeScene } from './video.js';
import { makeMixer, RATE, LEVEL } from './sound.js';
import { Director, MOMENTS, WAYS } from './packs.js';
import { loadClips, openFile, openClip, saveClip, dropClip, MOST } from './clips.js';
import { openCutter, closeCutter, cutResult } from './cutter.js';
import { renderVideo, whyCannotSave } from './export.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---- what is remembered on this device ----------------------------------------

let day;
function loadDay() {
  const key = todayKey();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('day')); } catch { /* start fresh */ }
  day = saved?.key === key ? saved : { key, shuffle: [0, 0], saved: [false, false] };
}
// What was chosen by hand, for each of the two videos. Stays until it is reset.
let picks = [{}, {}], open = 'machine';
function loadPicks() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('picks')); } catch { /* start fresh */ }
  picks = [0, 1].map((i) => {
    const out = {};
    for (const o of OPTIONS) {
      const v = saved?.[i]?.[o.key];
      if (o.range ? v >= o.range[0] && v <= o.range[1] : o.choices.some(([id]) => id === v)) out[o.key] = v;
    }
    return out;
  });
}
function keepPicks() { try { localStorage.setItem('picks', JSON.stringify(picks)); } catch { /* private mode */ } }
const recipeOf = (i) => dailyRecipe(day.key, i, day.shuffle[i], picks[i]);

function keepDay() { try { localStorage.setItem('day', JSON.stringify(day)); } catch { /* private mode */ } }

// ---- preview --------------------------------------------------------------------

const canvas = $('view');
let slot = 0, recipe, sim, scene, playing = true, busy = false, last = 0, debt = 0;
let audioCtx = null, mixer = null, soundOn = false, director, clips = [];

function show() {
  recipe = recipeOf(slot);
  const width = canvas.clientWidth * Math.min(2, devicePixelRatio || 1);
  sim = makeSim(recipe); director = new Director(recipe, clips); prepare();
  scene = makeScene(recipe, canvas, Math.min(0.7, Math.max(0.36, width / 1080)));
  scene.draw(sim); debt = 0; hush();
  const root = document.documentElement.style;
  // White words on a dark button, dark words on a bright one.
  const main = recipe.colors[recipe.accent], [r, g, b] = [1, 3, 5].map((i) => parseInt(main.slice(i, i + 2), 16));
  root.setProperty('--on', 0.299 * r + 0.587 * g + 0.114 * b < 95 ? '#ffffff' : '#0d0716');
  root.setProperty('--accent', main); root.setProperty('--mid', recipe.backdrop[0]); root.setProperty('--bg', recipe.backdrop[1]);
  document.querySelector('meta[name=theme-color]').content = recipe.backdrop[1];
  for (const i of [0, 1]) {
    const tab = $('tab' + i), r = recipeOf(i);
    tab.setAttribute('aria-selected', String(i === slot));
    tab.querySelector('small').textContent = day.saved[i] ? 'Saved ✓' : r.label;
  }
  drawOptions(); drawPicked();
  setPlaying(true);
}
// The sounds this video needs, made the first time they are used.
const prepare = () => mixer?.load(Director.needs(recipe), clips);

// While paused nothing is calculated or drawn, so the phone can rest.
let loop = 0, rest = 0;
function setPlaying(on) {
  playing = on; $('paused').hidden = on;
  $('pause').classList.toggle('stopped', !on); $('pause').querySelector('span').textContent = on ? 'Pause' : 'Play';
  clearTimeout(rest);
  if (on) { if (soundOn) audioCtx?.resume(); hush(); wake(); }
  else { hush(); rest = setTimeout(() => audioCtx?.suspend(), 3500); }
}
function wake() { if (!loop && playing && !busy && !document.hidden) { last = performance.now(); loop = requestAnimationFrame(tick); } }

function tick(now) {
  loop = 0;
  if (!playing || busy || document.hidden) return;
  loop = requestAnimationFrame(tick);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  debt += dt * FPS;
  let steps = Math.min(3, Math.floor(debt)); debt = steps === 3 ? 0 : debt - steps;
  if (!steps) return;
  while (steps--) {
    sim.step();
    // Plays once, then waits instead of repeating all day.
    if (sim.done) { sim = makeSim(recipe); director = new Director(recipe, clips); scene.draw(sim); step(); setPlaying(false); return; }
    const heard = director.play(sim.events, sim.frame / FPS);
    if (soundOn && mixer) for (const e of heard) mixer.play(e, audioCtx.currentTime + 0.02);
  }
  scene.draw(sim); step();
}

// ---- choosing ---------------------------------------------------------------------

const nameOf = (o, r) => (o.range ? (r[o.key] === null ? 'Auto' : `${Math.round(r[o.key] * 100)}%`)
  : o.choices.find(([id]) => id === r[o.key === 'colors' ? 'colorName' : o.key])[1]);
const pressed = (b, on) => b.setAttribute('aria-pressed', String(on));

function choose(key, value) {
  if (value === undefined) delete picks[slot][key]; else picks[slot][key] = value;
  day.saved[slot] = false; keepPicks(); keepDay(); show();
  if (key === 'sound') { if (value === 'mine') openMine(); else hear(); }
}
// Choosing a sound lets you hear it at once.
async function hear() {
  const r = recipe; if (!soundOn) await toggleSound(); await prepare(); if (r !== recipe || !soundOn || r.sound === 'mine' || r.sound === 'storm') return;
  const d = new Director(r, clips), at = audioCtx.currentTime + 0.2;
  for (const [name, t] of [['bounce', 0], ['bounce', 0.14], ['burst', 0.32]]) for (const e of d.play([{ name, gain: 0.8, rate: 1, pan: 0 }], t)) mixer.play(e, at + t);
}

for (const o of OPTIONS) {
  const b = document.createElement('button'); b.dataset.key = o.key; b.append(document.createElement('small'), document.createElement('span'));
  b.firstChild.textContent = o.label; b.onclick = () => { open = o.key; drawOptions(true); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  $('groups').append(b);
}

// ---- what this video is made of ------------------------------------------------------

let card = 'small'; // the list is open after a shuffle, otherwise only its button shows
function drawPicked(fresh) {
  const mine = picks[slot], list = $('pickedList');
  $('picked').hidden = card !== 'open'; $('pickedOpen').hidden = card === 'open';
  $('pickedTitle').textContent = day.shuffle[slot] ? 'This shuffle' : 'This video';
  list.classList.toggle('new', !!fresh); list.textContent = '';
  OPTIONS.filter((o) => fits(o, recipe) && (!o.range || o.key in mine)).forEach((o, i) => {
    const b = document.createElement('button'), small = document.createElement('small'); small.textContent = o.label; b.style.setProperty('--i', i);
    b.append(small, nameOf(o, recipe)); pressed(b, o.key in mine); b.onclick = () => keep(o); list.append(b);
  });
}
// Keeps one thing for the next shuffles, without disturbing the video that is playing.
function keep(o) {
  const mine = picks[slot], now = recipe[o.key === 'colors' ? 'colorName' : o.key];
  if (o.key in mine) delete mine[o.key]; else mine[o.key] = now;
  keepPicks(); if (o.range || recipeOf(slot)[o.key === 'colors' ? 'colorName' : o.key] !== now) { show(); return; }
  drawOptions(); drawPicked();
}
// The list steps aside for the explosion.
function step() { const away = playing && sim.t > 1 && sim.progress > (recipe.machine === 'beads' ? 0.94 : 0.7); $('picked').classList.toggle('away', away); $('pickedOpen').classList.toggle('away', away); }

let drawn = '';
function drawOptions() {
  if (!fits(OPTIONS.find((q) => q.key === open), recipe)) open = open === 'song' ? 'sound' : 'machine';
  const mine = picks[slot], o = OPTIONS.find((q) => q.key === open);
  for (const b of $('groups').children) {
    b.hidden = !fits(OPTIONS.find((q) => q.key === b.dataset.key), recipe); pressed(b, b.dataset.key === open); b.classList.toggle('mine', b.dataset.key in mine);
    b.lastChild.textContent = nameOf(OPTIONS.find((q) => q.key === b.dataset.key), recipe);
  }
  $('reset').hidden = !Object.keys(mine).length;
  const box = $('choices'), fresh = drawn !== open;
  if (fresh) {
    drawn = open; box.textContent = ''; box.scrollLeft = 0;
    const add = (value, text) => { const b = document.createElement('button'); b.textContent = text; b.dataset.value = value ?? ''; b.onclick = () => choose(o.key, value); box.append(b); };
    add(undefined, 'Auto');
    if (o.range) {
      const s = document.createElement('input'), out = document.createElement('output');
      s.type = 'range'; [s.min, s.max, s.step] = o.range; s.setAttribute('aria-label', 'Speed the balls keep when they hit a wall');
      s.oninput = () => sayBounce(+s.value); s.onchange = () => choose(o.key, +s.value);
      box.append(s, out);
    } else for (const [id, text] of o.choices) add(id, text);
  }
  for (const b of box.querySelectorAll('button')) { const on = b.dataset.value === String(mine[open] ?? ''); pressed(b, on); if (on && fresh) box.scrollLeft = b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; }
  if (o.range) { box.querySelector('input').value = mine[open] ?? 100; sayBounce(mine[open]); }
}
function sayBounce(v) {
  const out = $('choices').querySelector('output'), note = document.createElement('small');
  out.textContent = v ? `${v}%` : 'Auto'; pressed($('choices').querySelector('button'), !v);
  note.textContent = !v ? 'Slows as it fills' : v === 100 ? 'Never slows' : `Loses ${100 - v}% a hit`; out.append(note);
}

// Cut off long sounds (like the boom) when the video changes.
function hush() {
  if (!mixer) return;
  mixer.stop(); const g = mixer.master.gain, t = audioCtx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setValueAtTime(soundOn && playing && !busy ? LEVEL : 0, t + 0.12);
}

async function toggleSound() {
  soundOn = !soundOn;
  $('sound').setAttribute('aria-pressed', String(soundOn));
  if (soundOn && !audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE });
    audioCtx.resume();
    mixer = await makeMixer(audioCtx, Director.needs(recipe), clips); prepare();
  }
  if (soundOn) audioCtx.resume();
  hush();
}

// ---- saving -----------------------------------------------------------------------

let file = null, stop = null, url = null;
function panel(name) {
  for (const id of ['making', 'ready', 'problem', 'mine', 'cut']) $(id).hidden = id !== name;
  if (!$('sheet').open) $('sheet').showModal();
}
function progress(p) { $('bar').style.transform = `scaleX(${p})`; $('percent').textContent = `${Math.round(p * 100)}%`; }

function download() {
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
}

async function save() {
  if (busy) return;
  busy = true; hush(); $('save').disabled = true;
  const mine = slot, r = recipe;
  let lock = null;
  try {
    const why = await whyCannotSave();
    if (why) { $('problemText').textContent = why; panel('problem'); return; }
    progress(0); panel('making');
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    stop = new AbortController();
    const blob = await renderVideo(r, { onProgress: progress, signal: stop.signal });
    const brand = CONFIG.watermark.replace(/[^\w-]+/g, '') || 'video';
    file = new File([blob], `${brand}_${day.key}_${mine + 1}_${r.machine}.mp4`, { type: 'video/mp4' });
    day.saved[mine] = true; keepDay();
    const canShare = !!navigator.canShare?.({ files: [file] });
    $('share').hidden = !canShare;
    $('share').textContent = isApple ? 'Save or share' : 'Share to TikTok';
    // iPhones save to Photos from the share menu; everywhere else it just downloads.
    if (isApple && canShare) $('readyText').textContent = 'Tap “Save or share”, then choose Save Video or TikTok.';
    else { download(); $('readyText').textContent = 'It is in your downloads.'; }
    $('readyTitle').textContent = isApple && canShare ? 'Your video is ready' : 'Video saved';
    $('again').textContent = isApple && canShare ? 'Download as a file' : 'Download again';
    $('copy').textContent = 'Copy caption';
    panel('ready');
  } catch (e) {
    if (e.name === 'AbortError') $('sheet').close();
    else { console.error(e); $('problemText').textContent = `Something went wrong while making it (${e.message || e.name}). Close other apps and try again.`; panel('problem'); }
  } finally {
    lock?.release?.().catch(() => {});
    busy = false; stop = null; $('save').disabled = false; show();
  }
}

// ---- your own sounds ------------------------------------------------------------------

const ICONS = { play: 'M8 5.500v13l10.500-6.500z', cut: 'M8.500 8.200 19 17M8.500 15.800 19 7M8.700 6.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M8.700 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0', bin: 'M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7' };
function icon(name, label, act) { const b = document.createElement('button'); b.setAttribute('aria-label', label); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`; b.onclick = act; return b; }
// While choosing sounds the video rests, but the speaker has to stay awake.
async function speaker() { if (!soundOn) await toggleSound(); clearTimeout(rest); await audioCtx.resume(); return audioCtx; }
let tasting = null;
function quiet() { try { tasting?.stop(); } catch { /* already over */ } tasting = null; }
async function taste(clip) { const ctx = await speaker(); quiet(); tasting = ctx.createBufferSource(); tasting.buffer = clip.buffer; tasting.connect(ctx.destination); tasting.start(); }
function drawMine(note) {
  $('mineText').textContent = note || (clips.length ? 'They play when the balls pop.' : 'Add a sound or a song from this device. A saved video works too: only its sound is used.');
  $('addFile').hidden = clips.length >= MOST; $('clips').textContent = '';
  for (const c of clips) {
    const row = document.createElement('div'), title = document.createElement('span'), how = document.createElement('small'); row.className = 'clip'; title.textContent = c.title;
    how.textContent = `${MOMENTS[c.when]}${c.when === 'full' || c.when === 'boom' ? '' : `, ${WAYS[c.how][0].toLowerCase()}`}, ${c.seconds.toFixed(1)} s`; title.append(how);
    row.append(icon('play', `Hear ${c.title}`, () => taste(c)), title, icon('cut', `Cut ${c.title}`, () => cutting(() => openClip(c.id), c.title)), icon('bin', `Remove ${c.title}`, async () => { quiet(); await dropClip(c.id); await freshClips(); drawMine(); }));
    $('clips').append(row);
  }
}
async function freshClips() { try { clips = await loadClips(); } catch { clips = []; } director = new Director(recipe, clips); prepare(); }
async function openMine() { setPlaying(false); await freshClips(); drawMine(); panel('mine'); }
// Opens the screen where the start and the stop are chosen.
async function cutting(open, name) {
  quiet(); $('mineText').textContent = 'Opening it…';
  try { const clip = await open(); panel('cut'); openCutter(clip, speaker); } catch (e) { drawMine(`${name} ${e.message}.`); }
}
$('addClip').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) cutting(() => openFile(f), f.name); };
$('cutSave').onclick = async () => {
  const clip = cutResult(); closeCutter();
  try { await saveClip(clip); await freshClips(); drawMine(); } catch { drawMine('There is no room left on this device for it.'); }
  panel('mine');
};
$('cutCancel').onclick = () => { closeCutter(); drawMine(); panel('mine'); };
$('mineDone').onclick = () => { $('sheet').close(); };
// Closing it in any way starts the video again, now with your sounds.
$('sheet').addEventListener('close', () => { if ($('mine').hidden && $('cut').hidden) return; closeCutter(); quiet(); $('mine').hidden = $('cut').hidden = true; show(); hear(); });

// ---- buttons ------------------------------------------------------------------------

$('save').onclick = save;
$('sound').onclick = toggleSound;
$('play').onclick = $('pause').onclick = () => setPlaying(!playing);
$('reset').onclick = () => { picks[slot] = {}; day.saved[slot] = false; keepPicks(); keepDay(); show(); };
$('shuffle').onclick = () => {
  // Two different videos, unless this machine was chosen by hand.
  do day.shuffle[slot]++; while (!picks[slot].machine && recipeOf(slot).machine === recipeOf(1 - slot).machine);
  day.saved[slot] = false; keepDay(); card = 'open'; show(); drawPicked(true);
};
$('pickedClose').onclick = () => { card = 'small'; drawPicked(); };
$('pickedOpen').onclick = () => { card = 'open'; drawPicked(true); };
for (const i of [0, 1]) $('tab' + i).onclick = () => { slot = i; show(); };
$('cancel').onclick = () => stop?.abort();
$('again').onclick = download;
$('close').onclick = $('ok').onclick = () => $('sheet').close();
$('share').onclick = async () => {
  try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(); }
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(`${captionOf(recipe)} ${CONFIG.hashtags}`); $('copy').textContent = 'Caption copied'; } catch { $('copy').textContent = 'Could not copy'; }
};
$('sheet').addEventListener('cancel', (e) => { if (busy) { e.preventDefault(); stop?.abort(); } });

// A new day brings two new videos, even if the app was left open overnight.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hush(); audioCtx?.suspend(); return; }
  if (soundOn && playing) audioCtx?.resume();
  if (!busy && day.key !== todayKey()) start(); else wake();
});

function start() {
  loadDay(); loadPicks();
  $('date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  show(); if (recipe.sound === 'mine') freshClips();
}
document.title = $('brand').textContent = CONFIG.watermark || 'Ball videos';
start();
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
