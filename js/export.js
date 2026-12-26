import { W, H, FPS } from './sim.js';
import { makeSim, makeScene } from './video.js';
import { Director, clipId, PART_IDS } from './packs.js';
import { loadClips } from './clips.js';
import { renderSoundtrack, RATE } from './sound.js';
import { writeMp4 } from './mp4.js';
import { makeCanvas } from './util.js';

const AUDIO = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 };

async function pickVideoConfig() {
  for (const codec of ['avc1.64002a', 'avc1.4d402a', 'avc1.42002a', 'avc1.640033', 'avc1.42e02a']) {
    const cfg = { codec, width: W, height: H, bitrate: 14e6, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* try the next one */ }
  }
  return null;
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
  const config = await pickVideoConfig();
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
        audio.push({ data: bytes(chunk) });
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
    // 48 kHz stereo AAC-LC, for browsers that leave the description out.
    audioConfig ||= new Uint8Array([0x11, 0x90]);
    onProgress(1);
    return writeMp4({ width: W, height: H, fps: FPS, video, videoConfig, colorSpace, audio, audioConfig, sampleRate: RATE });
  } finally {
    if (venc.state !== 'closed') venc.close();
    if (aenc && aenc.state !== 'closed') aenc.close();
  }
}
