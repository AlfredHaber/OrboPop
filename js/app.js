import { CONFIG } from '../config.js';
import { dailyRecipe, OPTIONS, fits, captionOf, soundName, isSound } from './recipe.js';
import { FPS } from './sim.js';
import { makeSim, makeScene } from './video.js';
import { makeMixer, RATE, LEVEL } from './sound.js';
import { Director, MOMENTS, WAYS, PARTS, PART_IDS, SAMPLES, SONG_LIST, clipId, once } from './packs.js';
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
    const was = saved?.[i] || {}; if (was.sound) moveSound(was);
    for (const o of OPTIONS) {
      if (o.part) { const m = was.mix?.[o.part]; if (m) { const q = {}; if (isSound(o.part, String(m.kind))) q.kind = m.kind; if (typeof m.on === 'boolean') q.on = m.on; if (m.vol >= 0 && m.vol <= 1.6) q.vol = m.vol; if (Object.keys(q).length) (out.mix ||= {})[o.part] = q; } continue; }
      const v = was[o.key];
      if (o.range ? v >= o.range[0] && v <= o.range[1] : o.choices.some(([id]) => id === v)) out[o.key] = v;
    }
    return out;
  });
}
// Before every part had its own sound there was one choice for everything.
function moveSound(was) { was.mix ||= {}; for (const p of ['pop', 'wall']) if (isSound(p, was.sound)) was.mix[p] ||= { kind: was.sound }; }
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
  sim = makeSim(recipe); director = new Director(recipe, clips);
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
// The sound that always repeats has to start again after every pause.
async function backdrop() { const r = recipe, d = director; await prepare(); if (r !== recipe || d !== director || !mixer || !soundOn || !playing || busy || $('sheet').open) return; hush(); for (const e of d.bed(sim.t)) mixer.play(e, audioCtx.currentTime + 0.05); }

// While paused nothing is calculated or drawn, so the phone can rest.
let loop = 0, rest = 0;
function setPlaying(on) {
  playing = on; $('paused').hidden = on;
  $('pause').classList.toggle('stopped', !on); $('pause').querySelector('span').textContent = on ? 'Pause' : 'Play';
  clearTimeout(rest);
  if (on) { if (soundOn) audioCtx?.resume(); hush(); backdrop(); wake(); }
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

const nameOf = (o, r) => (o.part ? (r.mix[o.part].on ? soundName(o.part, r.mix[o.part].kind, clips) : 'Off') : o.range ? (r[o.key] === null ? 'Auto' : `${Math.round(r[o.key] * 100)}%`)
  : o.choices.find(([id]) => id === r[o.key === 'colors' ? 'colorName' : o.key])[1]);
const pressed = (b, on) => b.setAttribute('aria-pressed', String(on));

function choose(key, value) {
  if (value === undefined) delete picks[slot][key]; else picks[slot][key] = value;
  day.saved[slot] = false; keepPicks(); keepDay(); show();
}
for (const o of OPTIONS) {
  if (o.part) continue;
  const b = document.createElement('button'); b.dataset.key = o.key; b.append(document.createElement('small'), document.createElement('span'));
  b.firstChild.textContent = o.label; b.onclick = () => { open = o.key; drawOptions(true); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  $('groups').append(b);
  if (o.key === 'machine') $('groups').append($('openSounds')); // the sounds have their own screen
}

// ---- what this video is made of ------------------------------------------------------

let card = 'small'; // the list is open after a shuffle, otherwise only its button shows
function drawPicked(fresh) {
  const mine = picks[slot], list = $('pickedList');
  $('picked').hidden = card !== 'open'; $('pickedOpen').hidden = card === 'open';
  $('pickedTitle').textContent = day.shuffle[slot] ? 'This shuffle' : 'This video';
  list.classList.toggle('new', !!fresh); list.textContent = '';
  const kept = (o) => (o.part ? !!mine.mix?.[o.part] : o.key in mine);
  OPTIONS.filter((o) => fits(o, recipe) && (!o.range || o.key in mine) && (o.part !== 'boom' || kept(o))).forEach((o, i) => {
    const b = document.createElement('button'), small = document.createElement('small'); small.textContent = o.label; b.style.setProperty('--i', i);
    b.append(small, nameOf(o, recipe)); pressed(b, kept(o)); b.onclick = () => keep(o); list.append(b);
  });
}
// Keeps one thing for the next shuffles, without disturbing the video that is playing.
function keep(o) {
  const mine = picks[slot];
  if (o.part) {
    if (mine.mix?.[o.part]) unmix(o.part); else (mine.mix ||= {})[o.part] = { kind: recipe.mix[o.part].kind, on: recipe.mix[o.part].on };
    keepPicks(); show(); return;
  }
  const now = recipe[o.key === 'colors' ? 'colorName' : o.key];
  if (o.key in mine) delete mine[o.key]; else mine[o.key] = now;
  keepPicks(); if (o.range || recipeOf(slot)[o.key === 'colors' ? 'colorName' : o.key] !== now) { show(); return; }
  drawOptions(); drawPicked();
}
// The list steps aside for the explosion.
function step() { const away = playing && sim.t > 1 && sim.progress > (recipe.machine === 'beads' ? 0.94 : 0.7); $('picked').classList.toggle('away', away); $('pickedOpen').classList.toggle('away', away); }

let drawn = '';
function drawOptions() {
  if (!fits(OPTIONS.find((q) => q.key === open), recipe)) open = 'machine';
  const mine = picks[slot], o = OPTIONS.find((q) => q.key === open);
  $('soundsOn').textContent = `${PART_IDS.filter((p) => recipe.mix[p].on && fits({ part: p, only: OPTIONS.find((q) => q.part === p).only }, recipe)).length} on`; $('openSounds').classList.toggle('mine', !!mine.mix);
  for (const b of $('groups').children) {
    if (!b.dataset.key) continue;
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
      s.type = 'range'; [s.min, s.max, s.step] = o.range; s.setAttribute('aria-label', o.about);
      s.oninput = () => sayRange(o, +s.value); s.onchange = () => choose(o.key, +s.value);
      box.append(s, out);
    } else for (const [id, text] of o.choices) add(id, text);
  }
  for (const b of box.querySelectorAll('button')) { const on = b.dataset.value === String(mine[open] ?? ''); pressed(b, on); if (on && fresh) box.scrollLeft = b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; }
  if (o.range) { box.querySelector('input').value = mine[open] ?? 100; sayRange(o, mine[open]); }
}
function sayRange(o, v) {
  const out = $('choices').querySelector('output'), note = document.createElement('small');
  out.textContent = v ? `${v}%` : 'Auto'; pressed($('choices').querySelector('button'), !v);
  note.textContent = o.note(v); out.append(note);
}

// Cut off long sounds (like the boom) when the video changes.
function hush() {
  if (!mixer) return;
  mixer.stop(); const g = mixer.master.gain, t = audioCtx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setValueAtTime(soundOn && playing && !busy ? LEVEL : 0, t + 0.12);
}

async function toggleSound() {
  // Otherwise an iPhone with its silent switch on plays nothing.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iPhones */ }
  soundOn = !soundOn;
  $('sound').setAttribute('aria-pressed', String(soundOn));
  if (soundOn && !audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE });
    audioCtx.resume();
    mixer = await makeMixer(audioCtx, Director.needs(recipe), clips);
  }
  if (soundOn) audioCtx.resume();
  hush(); await backdrop();
}

// ---- saving -----------------------------------------------------------------------

let file = null, stop = null, url = null;
function panel(name) {
  for (const id of ['making', 'ready', 'problem', 'sounds', 'cut']) $(id).hidden = id !== name;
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
    $('readyText').textContent += ` ${Math.round(file.size / 1e6)} MB${PART_IDS.some((p) => r.mix[p].on) ? ', with sound' : ', all its sounds are off'}.`;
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

// ---- the sounds screen ------------------------------------------------------------------

const ICONS = { cut: 'M8.500 8.200 19 17M8.500 15.800 19 7M8.700 6.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M8.700 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0', bin: 'M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7', plus: 'M12 5v14M5 12h14' };
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const picture = (name) => { const s = make('span', { className: 'pic', innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>` }); return s; };
function icon(name, label, act) { const b = make('button', { onclick: act }, picture(name)); b.setAttribute('aria-label', label); return b; }
// While choosing sounds the video rests, but the speaker has to stay awake.
async function speaker() { if (!soundOn) await toggleSound(); clearTimeout(rest); await audioCtx.resume(); return audioCtx; }
const mixPick = (part) => ((picks[slot].mix ||= {})[part] ||= {});
function unmix(part) { const { mix } = picks[slot]; if (!mix) return; delete mix[part]; if (!Object.keys(mix).length) delete picks[slot].mix; }
function remix() { day.saved[slot] = false; keepPicks(); keepDay(); recipe = recipeOf(slot); director = new Director(recipe, clips); }

// Plays one part alone, the way it will sound in the video.
let turn = 0;
async function hearPart(part) {
  const mine = ++turn, ctx = await speaker(), r = { ...recipe, mix: Object.fromEntries(PART_IDS.map((p) => [p, { ...recipe.mix[p], on: p === part && recipe.mix[p].on }])) };
  await mixer.load(Director.needs(r), clips); if (mine !== turn || !$('sheet').open) return;
  quiet(); if (!r.mix[part].on) return; const g = mixer.master.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(LEVEL, ctx.currentTime);
  const d = new Director(r, clips), at = ctx.currentTime + 0.05, w = r.machine === 'beads' ? 'bead' : 'bounce';
  for (const e of d.bed()) mixer.play({ ...e, stop: 4.5 }, at);
  const show = {
    bg: [0.1, 2.2].flatMap((t) => [[t, 'm-up'], [t + 0.35, 'm-hit'], [t + 0.36, 'm-press'], [t + 0.55, 'm-step'], [t + 0.72, 'm-step'], [t + 0.86, 'm-step'], [t + 1.05, 'm-down']]),
    pop: [[0, 'burst', 1], [0.55, 'burst', 4], [1.15, 'burst', 20], [1.9, 'burst', 120]],
    wall: ['glass', 'clicks'].includes(r.mix.wall.kind) && w === 'bounce' ? [0, 0.3, 0.5, 0.58, 0.8, 0.86, 0.93, ...Array.from({ length: 50 }, (_, i) => 1.1 + i / 40)].map((t) => [t, 'touch']) : [[0, w], [0.24, w], [0.42, w], [0.72, w], [0.9, w], [1.04, w]], boom: [[0, 'brim'], [0.2, 'riser', 2], ...(r.mix.boom.kind === 'heat' ? [[0.2, 'crack'], [0.7, 'crack']] : []), [1.2, 'boom'], [1.2, 'firework']],
  }[part];
  for (const [t, name, k = 1] of show) for (const e of d.play([{ name, gain: name[0] === 'm' ? 1 : name === 'riser' ? 0.95 : 0.8, rate: name === 'riser' ? 2 : 1 + (name === w ? 0.12 * Math.sin(t * 9) : 0), pan: 0, k }], t)) mixer.play(e, at + t);
}
function quiet() { mixer?.stop(); }

function drawSounds(note) {
  $('soundsNote').textContent = note || ''; $('soundsNote').hidden = !note; $('parts').textContent = '';
  for (const part of PART_IDS) {
    if (!fits(OPTIONS.find((o) => o.part === part), recipe)) continue;
    const now = recipe.mix[part], picked = picks[slot].mix?.[part], mine = clips.filter((c) => c.part === part), clip = mine.find((c) => c.id === clipId(now.kind)), box = make('section', { className: 'part' });
    const set = (change, hear = true) => { Object.assign(mixPick(part), change); remix(); drawSounds(); if (hear) hearPart(part); };
    const flip = make('button', { className: 'switch', onclick: () => { set({ on: !now.on }, !now.on); if (now.on) quiet(); $('parts').querySelector(`[data-part=${part}] .switch`).focus(); } }, make('span', { textContent: now.on ? 'On' : 'Off' }));
    flip.setAttribute('role', 'switch'); flip.setAttribute('aria-checked', String(now.on)); flip.setAttribute('aria-label', PARTS[part].label); box.dataset.part = part;
    box.append(make('header', {}, make('div', {}, make('h3', { textContent: PARTS[part].label }), make('small', { textContent: PARTS[part].hint })), flip));
    if (now.on) {
      const row = make('div', { className: 'choices' }), add = (label, on, act) => { const b = make('button', { textContent: label, onclick: act }); pressed(b, on); row.append(b); };
      if (clips.length < MOST) {
        const file = make('input', { type: 'file', accept: 'audio/*,video/*,.mp3,.wav,.m4a,.ogg,.mp4', onchange: (e) => { const f = e.target.files[0]; if (f) cutting(() => openFile(f, part), f.name); } });
        file.setAttribute('aria-label', `Add your own ${PARTS[part].label.toLowerCase()}`); row.append(make('label', { className: 'addSound' }, picture('plus'), 'Add sound', file));
      }
      for (const c of mine) add(c.title, c === clip, () => set({ kind: `clip:${c.id}` }));
      const auto = !picked?.kind; add('Auto', auto, () => { delete mixPick(part).kind; set({}); });
      for (const [id, label] of SAMPLES[part]) if (part !== 'wall' || recipe.machine !== 'beads' || id !== 'storm') add(label, !auto && now.kind === id, () => set({ kind: id }));
      box.append(row);
      if (auto) row.after(make('small', { className: 'now', textContent: `Auto plays: ${soundName(part, now.kind, clips)}` }));
      if (clip) box.append(make('div', { className: 'clip' }, make('span', { textContent: clip.title }, make('small', { textContent: `${MOMENTS[part][clip.when]}${once(clip.when) ? '' : `, ${WAYS[clip.how][0].toLowerCase()}`}, ${clip.seconds.toFixed(1)} s` })),
        icon('cut', `Cut ${clip.title}`, () => cutting(() => openClip(clip.id), clip.title)), icon('bin', `Remove ${clip.title}`, async () => { quiet(); await dropClip(clip.id); await freshClips(); drawSounds(); })));
      if (['song', 'storm'].includes(now.kind)) {
        const list = make('select', { onchange: () => { if (list.value) picks[slot].song = list.value; else delete picks[slot].song; remix(); drawSounds(); hearPart(part); } }, new Option('Auto', ''), ...SONG_LIST.map(([id, label]) => new Option(label, id))); list.value = picks[slot].song || '';
        box.append(make('label', { className: 'when' }, 'Song', list));
      }
      const vol = make('input', { type: 'range', min: 0.2, max: 1.6, step: 0.1, value: now.vol, onchange: () => { mixPick(part).vol = +vol.value; remix(); hearPart(part); } }); box.append(make('label', { className: 'volume' }, 'Volume', vol));
      queueMicrotask(() => { const b = row.querySelector('[aria-pressed=true]'); if (b) row.scrollLeft = Math.max(0, b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2); if (auto || b === row.querySelector('button')) row.scrollLeft = 0; });
    }
    $('parts').append(box);
  }
}
async function freshClips() {
  try { clips = await loadClips(); } catch { clips = []; }
  // A sound that was removed cannot be played any more.
  for (const p of picks) for (const part of PART_IDS) { const id = clipId(p.mix?.[part]?.kind); if (id && !clips.some((c) => c.id === id)) delete p.mix[part].kind; }
  keepPicks(); if (busy) return; recipe = recipeOf(slot); for (const k of ['kick', 'moves', 'until']) recipe[k] = sim.recipe[k]; director = new Director(recipe, clips); drawOptions(); drawPicked(); if (playing) backdrop();
}
async function openSounds() { panel('sounds'); setPlaying(false); drawSounds(); await freshClips(); drawSounds(); }
// Opens the screen where the start and the stop are chosen.
async function cutting(open, name) {
  quiet(); drawSounds('Opening it…');
  try { const clip = await open(); panel('cut'); openCutter(clip, speaker); } catch (e) { drawSounds(`${name} ${e.message}.`); }
}
$('cutSave').onclick = async () => {
  const clip = cutResult(); closeCutter();
  try { const id = await saveClip(clip); Object.assign(mixPick(clip.part), { kind: `clip:${id}`, on: true }); keepPicks(); await freshClips(); drawSounds(); } catch { drawSounds('There is no room left on this device for it.'); }
  panel('sounds'); $('parts').querySelector(`[data-part=${clip.part}]`)?.scrollIntoView({ block: 'nearest' }); hearPart(clip.part);
};
$('cutCancel').onclick = () => { closeCutter(); drawSounds(); panel('sounds'); };
$('openSounds').onclick = openSounds;
$('soundsDone').onclick = () => { $('sheet').close(); };
// Closing it in any way starts the video again, now with the new sounds.
$('sheet').addEventListener('close', () => { if ($('sounds').hidden && $('cut').hidden) return; closeCutter(); turn++; quiet(); $('sounds').hidden = $('cut').hidden = true; show(); });

// ---- buttons ------------------------------------------------------------------------

$('save').onclick = save;
$('sound').onclick = toggleSound;
$('play').onclick = $('pause').onclick = () => setPlaying(!playing);
$('reset').onclick = () => { picks[slot] = {}; day.saved[slot] = false; keepPicks(); keepDay(); show(); };
$('shuffle').onclick = () => {
  // What is on and off is part of the surprise. Only a sound that was chosen by hand stays.
  for (const p of PART_IDS) { const m = picks[slot].mix?.[p]; if (m && !m.kind) { delete m.on; if (!Object.keys(m).length) unmix(p); } } keepPicks();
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
  show(); freshClips();
}
document.title = $('brand').textContent = CONFIG.watermark || 'Ball videos';
start();
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
