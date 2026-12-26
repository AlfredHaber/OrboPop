import { RATE } from './sound.js';

// Your own sounds. They stay on this device: nothing is uploaded anywhere.
export const MOST = 8, LONGEST = 8; // clips, seconds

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

const decoded = new Map();
async function decode(data) {
  const full = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data.slice(0));
  // One channel, no silence in front, equally loud, never too long.
  const n = full.length, mono = new Float32Array(n); for (let ch = 0; ch < full.numberOfChannels; ch++) { const d = full.getChannelData(ch); for (let i = 0; i < n; i++) mono[i] += d[i] / full.numberOfChannels; }
  let peak = 0; for (const v of mono) peak = Math.max(peak, Math.abs(v)); if (peak < 0.001) throw new Error('silent');
  let from = 0; while (Math.abs(mono[from]) < peak * 0.03) from++;
  let to = n; while (to > from && Math.abs(mono[to - 1]) < peak * 0.01) to--;
  const len = Math.min(to - from, LONGEST * RATE), buffer = new AudioBuffer({ length: Math.max(1, len), numberOfChannels: 1, sampleRate: RATE }), out = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) out[i] = (mono[from + i] * 0.9 / peak) * Math.min(1, (len - i) / 960);
  return buffer;
}

export async function loadClips() {
  const out = [];
  for (const c of await ask((await store('readonly')).getAll())) {
    try { if (!decoded.has(c.id)) decoded.set(c.id, await decode(c.data)); const buffer = decoded.get(c.id); out.push({ id: c.id, title: c.title, when: c.when, name: `clip${c.id}`, buffer, seconds: buffer.duration }); } catch { /* cannot be played here */ }
  }
  return out;
}
export async function addClip(file, when = 'split') {
  const data = await file.arrayBuffer(), buffer = await decode(data);
  const id = await ask((await store('readwrite')).add({ title: file.name.replace(/\.\w+$/, '').slice(0, 60), when, data })); decoded.set(id, buffer); return id;
}
export async function moveClip(id, when) { const s = await store('readwrite'), c = await ask(s.get(id)); if (c) await ask(s.put({ ...c, when })); }
export async function dropClip(id) { decoded.delete(id); await ask((await store('readwrite')).delete(id)); }
