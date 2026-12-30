import { W, H, FPS } from './sim.js';
import { makeSim, makeScene } from './video.js';
import { Director, clipId, PART_IDS } from './packs.js';
import { loadClips } from './clips.js';
import { renderSoundtrack, RATE } from './sound.js';
import { writeMp4 } from './mp4.js';
import { makeCanvas } from './util.js';

const AUDIO = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 }, BITRATE = 14e6;
const PHONE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function pickVideoConfig() {
  for (const codec of ['avc1.64002a', 'avc1.4d402a', 'avc1.42002a', 'avc1.640033', 'avc1.42e02a']) {
    const cfg = { codec, width: W, height: H, bitrate: BITRATE, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* try the next one */ }
  }
  return null;
}

// Encoders in phones often spend far less than they are asked to, and then a crowd
// of balls turns to mush. So a phone first tries its own encoder on a few busy
// pictures, and takes the first setting that really delivers.
async function tuneForPhone(config) {
  const canvas = makeCanvas(W, H), c = canvas.getContext('2d'), n = 90, from = 54; // an encoder starts generous, so only the last pictures count
  const measure = async (cfg) => {
    let size = 0, failed = false; const enc = new VideoEncoder({ output(k) { if (k.timestamp >= (from * 1e6) / FPS - 1) size += k.byteLength; }, error() { failed = true; } });
    try {
      if (!(await VideoEncoder.isConfigSupported(cfg)).supported) return 0;
      enc.configure(cfg);
      for (let f = 0; f < n && !failed; f++) {
        c.fillStyle = '#05050a'; c.fillRect(0, 0, W, H);
        for (let i = 0; i < 900; i++) { const a = i * 2.39996 + f * 0.03 * (i % 5 - 2), d = 15.5 * Math.sqrt(i); c.fillStyle = `hsl(${(i * 47) % 360} 90% 58%)`; c.beginPath(); c.arc(W / 2 + Math.cos(a) * d, 930 + Math.sin(a) * d, 13, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(W / 2 + Math.cos(a) * d - 5, 925 + Math.sin(a) * d, 4, 4); }
        const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(frame, { keyFrame: f === 0 }); frame.close(); if (f % 2) await pause();
        while (enc.encodeQueueSize > 6 && !failed) await new Promise((r) => setTimeout(r, 4));
      }
      await enc.flush(); return failed ? 0 : (size * 8 * FPS) / (n - from);
    } catch { return 0; } finally { if (enc.state !== 'closed') enc.close(); }
  };
  let best = config, most = 0;
  for (const [bitrateMode, times] of [['constant', 1], ['variable', 1], ['constant', 2], ['variable', 2], ['variable', 3.5]]) {
    const cfg = { ...config, bitrateMode, bitrate: BITRATE * times }, real = await measure(cfg);
    if (real > most) { most = real; best = cfg; }
    if (real > BITRATE * 0.65) break;
  }
  return best;
}

// What a player needs to know about the sound: two bytes. Chrome gives exactly those,
// Safari on iPhones wraps them in a longer description, and with that inside the
// file the video plays without sound. This digs them out.
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
export function soundConfig(d) {
  const usual = { config: new Uint8Array([0x11, 0x90]), rate: RATE, channels: 2 }; // 48 kHz stereo AAC-LC
  if (!d) return usual;
  if (d[0] === 3) {
    let at = 0; const open = () => { const tag = d[at++]; let size = 0, b; do { b = d[at++]; size = size * 128 + (b & 127); } while (b & 128); return [tag, size]; };
    open(); at += 2; const flags = d[at++]; if (flags & 128) at += 2; if (flags & 64) at += 1 + d[at]; if (flags & 32) at += 2;
    if (open()[0] !== 4) return usual; at += 13;
    const [tag, size] = open(); if (tag !== 5 || at + size > d.length) return usual; d = d.slice(at, at + size);
  }
  const rate = RATES[((d[0] & 7) << 1) | (d[1] >> 7)], channels = (d[1] >> 3) & 15;
  return d.length >= 2 && d[0] >> 3 === 2 && rate && (channels === 1 || channels === 2) ? { config: d.slice(), rate, channels } : usual;
}
// Some encoders put a small header in front of every piece. It does not belong in this file.
const bare = (d) => (d.length > 7 && d[0] === 0xff && (d[1] & 0xf6) === 0xf0 && (((d[3] & 3) << 11) | (d[4] << 3) | (d[5] >> 5)) === d.length ? d.slice(d[1] & 1 ? 7 : 9) : d);
const loudest = (b) => { let m = 0; for (const v of b.getChannelData(0)) m = Math.max(m, Math.abs(v)); return m; };
// Opens a tiny file with the same sound track, the way a player would. False: it is silent.
async function canHear(all) {
  try { const small = writeMp4({ ...all, video: all.video.slice(0, 1) }); return loudest(await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await small.arrayBuffer())) > 0.003; } catch { return false; }
}

// Returns null when saving works here, or a sentence saying why it does not.
export async function whyCannotSave() {
  if (!window.isSecureContext) return 'Saving needs a secure address. Open the app from its https:// link (GitHub Pages) or from localhost.';
  if (!('VideoEncoder' in window)) return 'This browser cannot make video files. Use an up-to-date Chrome (Android, laptop) or Safari (iPhone).';
  if (!(await pickVideoConfig())) return 'This device cannot make full-size videos in this browser. Try Chrome or Safari.';
  let audio = false;
  try { audio = 'AudioEncoder' in window && (await AudioEncoder.isConfigSupported(AUDIO)).supported; } catch { /* no AAC */ }
  if (!audio) return 'This browser cannot add sound to the video. Update it, or use Chrome on Android or a Windows/Mac laptop, or Safari on iOS 26 or newer.';
  return null;
}

const bytes = (chunk) => { const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); return d; };
const asBytes = (b) => (ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b)).slice();
const pause = () => new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = () => { m.port1.close(); r(); }; m.port2.postMessage(0); });

// Draws every frame at full 1080x1920 quality, one by one, so the file is
// perfectly smooth even if the phone is slow.
export async function renderVideo(recipe, { onProgress = () => {}, signal } = {}) {
  let config = await pickVideoConfig(); if (PHONE) config = await tuneForPhone(config);
  const sim = makeSim(recipe), canvas = makeCanvas(W, H), scene = makeScene(recipe, canvas, 1);
  const clips = PART_IDS.some((p) => recipe.mix[p].on && clipId(recipe.mix[p].kind)) ? await loadClips() : [], director = new Director(recipe, clips);
  const video = [], audio = [], events = director.bed().map((e) => ({ ...e, t: 0 }));
  let videoConfig, colorSpace, audioConfig, failure = null;

  const venc = new VideoEncoder({
    output(chunk, meta) {
      if (meta?.decoderConfig?.description) { videoConfig = asBytes(meta.decoderConfig.description); colorSpace = meta.decoderConfig.colorSpace; }
      video.push({ data: bytes(chunk), key: chunk.type === 'key', timestamp: chunk.timestamp });
    },
    error(e) { failure = e; },
  });
  let aenc;
  try {
    venc.configure(config);
    let frames = 0;
    for (let i = 0; ; i++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (failure) throw failure;
      if (i) { sim.step(); if (sim.done) break; for (const e of director.play(sim.events, i / FPS)) events.push({ ...e, t: i / FPS }); }
      frames++;
      scene.draw(sim);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      venc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      if (i % 2 === 0) await pause();
      while (venc.encodeQueueSize > 6 && !failure) await new Promise((r) => setTimeout(r, 4));
      if (i % 10 === 0) onProgress(sim.progress * 0.94);
    }
    await venc.flush();
    if (failure) throw failure;

    const sound = await renderSoundtrack(events, frames / FPS, Director.needs(recipe), clips);
    onProgress(0.97);
    aenc = new AudioEncoder({
      output(chunk, meta) {
        if (meta?.decoderConfig?.description) audioConfig = asBytes(meta.decoderConfig.description);
        audio.push({ data: bare(bytes(chunk)) });
      },
      error(e) { failure = e; },
    });
    aenc.configure(AUDIO);
    const L = sound.getChannelData(0), Rr = sound.getChannelData(1), size = 4800;
    for (let at = 0; at < L.length; at += size) {
      const n = Math.min(size, L.length - at), data = new Float32Array(n * 2);
      data.set(L.subarray(at, at + n), 0); data.set(Rr.subarray(at, at + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / RATE) * 1e6), data });
      aenc.encode(ad); ad.close();
    }
    await aenc.flush();
    if (failure) throw failure;
    const all = (d) => { const s = soundConfig(d); return { width: W, height: H, fps: FPS, video, videoConfig, colorSpace, audio, audioConfig: s.config, sampleRate: s.rate, channels: s.channels }; };
    let parts = all(audioConfig);
    // Never hand over a silent video without a word.
    if (loudest(sound) > 0.01 && !(await canHear(parts))) { parts = all(null); if (!(await canHear(parts))) throw new Error('this browser could not add the sound'); }
    onProgress(1);
    return writeMp4(parts);
  } finally {
    if (venc.state !== 'closed') venc.close();
    if (aenc && aenc.state !== 'closed') aenc.close();
  }
}
