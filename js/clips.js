import { RATE } from './sound.js';
import { MOMENTS, partOf } from './packs.js';

// Your own sounds. They stay on this device: nothing is uploaded anywhere.
export const MOST = 16, LONGEST = 30, SHORTEST = 0.15; // clips, seconds, seconds
const BIGGEST = 120e6, WHOLE = 600; // bytes and seconds of the file it is cut from

let opened = null;
function store(mode) {
  opened ||= new Promise((ok, no) => {
    const q = indexedDB.open('orbopop', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('clips', { keyPath: 'id', autoIncrement: true });
    q.onsuccess = () => ok(q.result); q.onerror = () => { opened = null; no(q.error); };
  });
  return opened.then((db) => db.transaction('clips', mode).objectStore('clips'));
}
const ask = (q) => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });

// The whole file as one channel, and where its sound begins and ends.
async function decode(data) {
  let full; try { full = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data.slice(0)); } catch { throw new Error('could not be opened. Try an MP3, WAV or MP4 file'); }
  if (full.duration > WHOLE) throw new Error('is longer than 10 minutes');
  const n = full.length, mono = new Float32Array(n), many = full.numberOfChannels;
  for (let ch = 0; ch < many; ch++) { const d = full.getChannelData(ch); for (let i = 0; i < n; i++) mono[i] += d[i] / many; }
  let peak = 0; for (const v of mono) peak = Math.max(peak, Math.abs(v)); if (peak < 0.001) throw new Error('has no sound in it');
  let from = 0; while (Math.abs(mono[from]) < peak * 0.03) from++;
  let to = n; while (to > from && Math.abs(mono[to - 1]) < peak * 0.01) to--;
  return { mono, from: from / RATE, to: to / RATE, seconds: n / RATE };
}
// The chosen part, equally loud for every clip, with soft edges so it never clicks.
function cut(mono, start, stop) {
  const a = Math.max(0, Math.round(start * RATE)), n = Math.max(1, Math.min(mono.length, Math.round(stop * RATE)) - a), out = new Int16Array(n);
  let peak = 1e-4, e = 0; for (let i = 0; i < n; i++) { const v = mono[a + i]; peak = Math.max(peak, Math.abs(v)); e += v * v; }
  const k = Math.min(0.9 / peak, 0.24 / Math.sqrt(e / n + 1e-9)) * 32767;
  for (let i = 0; i < n; i++) out[i] = mono[a + i] * k * Math.min(1, i / 140, (n - i) / 1400);
  return out;
}
function bufferOf(pcm) { const b = new AudioBuffer({ length: pcm.length, numberOfChannels: 1, sampleRate: RATE }), d = b.getChannelData(0); for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768; return b; }

const ready = new Map();
export async function loadClips() {
  const out = [];
  for (const c of await ask((await store('readonly')).getAll())) {
    try {
      if (!ready.has(c.id)) { let pcm = c.pcm; if (!pcm) { const f = await decode(c.data); pcm = cut(f.mono, f.from, Math.min(f.to, f.from + 8)); } ready.set(c.id, bufferOf(pcm)); }
      const buffer = ready.get(c.id), part = c.part || partOf(c.when); out.push({ id: c.id, title: c.title, part, when: c.when in MOMENTS[part] ? c.when : Object.keys(MOMENTS[part])[0], how: c.how || 'stack', name: `clip${c.id}-${c.version || 0}`, buffer, seconds: buffer.duration });
    } catch { /* cannot be played here */ }
  }
  return out;
}

// Something to cut: a new file, or a sound that was added before.
export async function openFile(file, part) {
  if (file.size > BIGGEST) throw new Error('is too big');
  const data = await file.arrayBuffer(), f = await decode(data);
  // Short clips are used whole. From a long one it takes the first few seconds.
  // A background sound may be as long as it wants.
  const most = part === 'bg' ? LONGEST : 8, few = part === 'bg' ? LONGEST : 3;
  return { title: file.name.replace(/\.\w+$/, '').slice(0, 60), data, ...f, start: f.from, stop: f.to - f.from <= most ? f.to : f.from + few, part, when: Object.keys(MOMENTS[part])[0], how: 'stack' };
}
export async function openClip(id) {
  const c = await ask((await store('readonly')).get(id)), f = await decode(c.data);
  return { id, version: c.version, title: c.title, data: c.data, ...f, start: c.start ?? f.from, stop: c.stop ?? Math.min(f.to, f.from + 8), part: c.part || partOf(c.when), when: c.when, how: c.how || 'stack' };
}
export async function saveClip({ id, version = 0, title, data, mono, start, stop, part, when, how }) {
  const row = { title, data, start, stop, part, when, how, version: version + 1, pcm: cut(mono, start, stop) }; if (id) row.id = id;
  const key = await ask((await store('readwrite')).put(row)); ready.delete(key); return key;
}
export async function dropClip(id) { ready.delete(id); await ask((await store('readwrite')).delete(id)); }
