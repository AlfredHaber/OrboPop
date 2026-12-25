import { CONFIG } from '../config.js';
import { dailyRecipe } from './recipe.js';
import { Sim, FPS } from './sim.js';
import { Scene } from './scene.js';
import { makeMixer, RATE, LEVEL } from './sound.js';
import { renderVideo, whyCannotSave } from './export.js';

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
function keepDay() { try { localStorage.setItem('day', JSON.stringify(day)); } catch { /* private mode */ } }

// ---- preview --------------------------------------------------------------------

const canvas = $('view');
let slot = 0, recipe, sim, scene, playing = true, busy = false, last = 0, debt = 0;
let audioCtx = null, mixer = null, soundOn = false;

function show() {
  recipe = dailyRecipe(day.key, slot, day.shuffle[slot]);
  const width = canvas.clientWidth * Math.min(2, devicePixelRatio || 1);
  sim = new Sim(recipe);
  scene = new Scene(recipe, canvas, Math.min(0.7, Math.max(0.36, width / 1080)));
  scene.draw(sim); debt = 0; hush();
  const root = document.documentElement.style;
  root.setProperty('--accent', recipe.colors[recipe.accent]); root.setProperty('--mid', recipe.backdrop[0]); root.setProperty('--bg', recipe.backdrop[1]);
  document.querySelector('meta[name=theme-color]').content = recipe.backdrop[1];
  for (const i of [0, 1]) {
    const tab = $('tab' + i), r = dailyRecipe(day.key, i, day.shuffle[i]);
    tab.setAttribute('aria-selected', String(i === slot));
    tab.querySelector('small').textContent = day.saved[i] ? 'Saved ✓' : r.label;
  }
  setPlaying(true);
}

function setPlaying(on) { playing = on; $('paused').hidden = on; if (!on) hush(); }

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!playing || busy || !sim) return;
  debt += dt * FPS;
  let steps = Math.min(3, Math.floor(debt)); debt = steps === 3 ? 0 : debt - steps;
  if (!steps) return;
  while (steps--) {
    sim.step();
    if (sim.done) sim = new Sim(recipe);
    if (soundOn && mixer) for (const e of sim.events) mixer.play(e, audioCtx.currentTime + 0.02);
  }
  scene.draw(sim);
}

// Cut off long sounds (like the boom) when the video changes.
function hush() {
  if (!mixer) return;
  const g = mixer.master.gain, t = audioCtx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setValueAtTime(soundOn && playing && !busy ? LEVEL : 0, t + 0.12);
}

async function toggleSound() {
  soundOn = !soundOn;
  $('sound').setAttribute('aria-pressed', String(soundOn));
  if (soundOn && !audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE });
    audioCtx.resume();
    mixer = await makeMixer(audioCtx);
  }
  if (soundOn) audioCtx.resume();
  hush();
}

// ---- saving -----------------------------------------------------------------------

let file = null, stop = null, url = null;
function panel(name) {
  for (const id of ['making', 'ready', 'problem']) $(id).hidden = id !== name;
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

// ---- buttons ------------------------------------------------------------------------

$('save').onclick = save;
$('sound').onclick = toggleSound;
$('play').onclick = () => setPlaying(!playing);
$('shuffle').onclick = () => {
  const machine = (i) => dailyRecipe(day.key, i, day.shuffle[i]).machine;
  do day.shuffle[slot]++; while (machine(slot) === machine(1 - slot)); // two different videos
  day.saved[slot] = false; keepDay(); show();
};
for (const i of [0, 1]) $('tab' + i).onclick = () => { slot = i; show(); };
$('cancel').onclick = () => stop?.abort();
$('again').onclick = download;
$('close').onclick = $('ok').onclick = () => $('sheet').close();
$('share').onclick = async () => {
  try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(); }
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(`${recipe.caption} ${CONFIG.hashtags}`); $('copy').textContent = 'Caption copied'; } catch { $('copy').textContent = 'Could not copy'; }
};
$('sheet').addEventListener('cancel', (e) => { if (busy) { e.preventDefault(); stop?.abort(); } });

// A new day brings two new videos, even if the app was left open overnight.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hush(); audioCtx?.suspend(); return; }
  last = performance.now(); if (soundOn) audioCtx?.resume();
  if (!busy && day.key !== todayKey()) start();
});

function start() {
  loadDay();
  $('date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  show();
}
document.title = $('brand').textContent = CONFIG.watermark || 'Ball videos';
start();
requestAnimationFrame((t) => { last = t; tick(t); });
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
