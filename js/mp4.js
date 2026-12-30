// A small MP4 writer: one H.264 video track and one AAC audio track, with the
// index at the front so apps can open the file straight away.

const text = (s) => [...s].map((c) => c.charCodeAt(0));
const u16 = (v) => [(v >>> 8) & 255, v & 255];
const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const zeros = (n) => new Array(n).fill(0);

function concat(parts) {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0; for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}
const box = (type, ...parts) => { const body = concat(parts); return concat([u32(body.length + 8), text(type), body]); };
const full = (type, version, flags, ...parts) => box(type, [version, 0, 0, flags], ...parts);
const table = (rows) => { const flat = new Uint8Array(4 + rows.length * (rows[0]?.length || 0) * 4), dv = new DataView(flat.buffer); dv.setUint32(0, rows.length); let at = 4; for (const r of rows) for (const v of r) { dv.setInt32(at, v | 0); at += 4; } return flat; };
const MATRIX = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];

// Run-length pairs, as MP4 stores timing.
function runs(values) {
  const out = [];
  for (const v of values) { const last = out[out.length - 1]; if (last && last[1] === v) last[0]++; else out.push([1, v]); }
  return out;
}

function descriptor(tag, ...parts) { const body = concat(parts); return concat([[tag, 0x80, 0x80, 0x80, body.length], body]); }

export function writeMp4({ width, height, fps, video, videoConfig, colorSpace, audio, audioConfig, sampleRate, channels = 2 }) {
  const MOVIE = 1000;
  const tracks = [];

  // Video: one tick per frame ×1000 keeps every frame exactly on time.
  const vScale = fps * 1000, vDur = video.length * 1000;
  const cts = video.map((s, i) => Math.round((s.timestamp * vScale) / 1e6) - i * 1000);
  const nclx = colorSpace && box('colr', text('nclx'), u16({ bt709: 1, smpte170m: 6, bt470bg: 5 }[colorSpace.primaries] || 1), u16({ bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }[colorSpace.transfer] || 1), u16({ bt709: 1, smpte170m: 6, bt470bg: 5, rgb: 0 }[colorSpace.matrix] ?? 1), [colorSpace.fullRange ? 0x80 : 0]);
  const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), [0xff, 0xff], box('avcC', videoConfig), ...(nclx ? [nclx] : []));
  tracks.push({
    id: 1, samples: video, scale: vScale, dur: vDur, handler: 'vide', name: 'Video', width, height,
    head: full('vmhd', 0, 1, zeros(8)), entry: avc1, stts: runs(video.map(() => 1000)),
    extra: [
      full('stss', 0, 0, table(video.flatMap((s, i) => (s.key ? [[i + 1]] : [])))),
      ...(cts.some((v) => v !== 0) ? [full('ctts', 1, 0, table(runs(cts)))] : []),
    ],
  });

  if (audio?.length) {
    const bitrate = 192000;
    const esds = full('esds', 0, 0, descriptor(3, u16(2), [0], descriptor(4, [0x40, 0x15, 0, 0, 0], u32(bitrate), u32(bitrate), descriptor(5, audioConfig)), descriptor(6, [2])));
    const mp4a = box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(sampleRate * 65536), esds);
    tracks.push({
      id: 2, samples: audio, scale: sampleRate, dur: audio.length * 1024, handler: 'soun', name: 'Sound', width: 0, height: 0,
      head: full('smhd', 0, 0, zeros(4)), entry: mp4a, stts: [[audio.length, 1024]], extra: [],
    });
  }

  // Interleave roughly half a second of each track at a time.
  const chunks = [], next = tracks.map(() => 0), time = tracks.map(() => 0);
  tracks.forEach((t) => { t.chunks = []; });
  while (tracks.some((t, i) => next[i] < t.samples.length)) {
    let k = -1; tracks.forEach((t, i) => { if (next[i] < t.samples.length && (k < 0 || time[i] < time[k])) k = i; });
    const t = tracks[k], n = Math.min(t.samples.length - next[k], Math.ceil((t.scale / 2) / (k ? 1024 : 1000)));
    const list = t.samples.slice(next[k], next[k] + n);
    const c = { size: list.reduce((a, s) => a + s.data.length, 0), n, list };
    chunks.push(c); t.chunks.push(c);
    next[k] += n; time[k] += (n * (k ? 1024 : 1000)) / t.scale;
  }

  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  const trak = (t) => {
    const movieDur = Math.round((t.dur / t.scale) * MOVIE);
    const stsc = []; t.chunks.forEach((c, i) => { if (!i || stsc[stsc.length - 1][1] !== c.n) stsc.push([i + 1, c.n, 1]); });
    const sizes = new Uint8Array(8 + t.samples.length * 4), dv = new DataView(sizes.buffer);
    dv.setUint32(4, t.samples.length); t.samples.forEach((s, i) => dv.setUint32(8 + i * 4, s.data.length));
    return box('trak',
      full('tkhd', 0, 3, zeros(8), u32(t.id), zeros(4), u32(movieDur), zeros(8), u16(0), u16(0), u16(t.id === 2 ? 0x100 : 0), zeros(2), MATRIX, u32(t.width * 65536), u32(t.height * 65536)),
      box('mdia',
        full('mdhd', 0, 0, zeros(8), u32(t.scale), u32(t.dur), u16(0x55c4), zeros(2)),
        full('hdlr', 0, 0, zeros(4), text(t.handler), zeros(12), text(t.name), [0]),
        box('minf', t.head, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), t.entry), full('stts', 0, 0, table(t.stts)), ...t.extra,
            full('stsc', 0, 0, table(stsc)), full('stsz', 0, 0, sizes), full('stco', 0, 0, table(t.chunks.map((c) => [c.offset || 0])))))));
  };
  const moov = () => {
    const dur = Math.round(Math.max(...tracks.map((t) => t.dur / t.scale)) * MOVIE);
    return box('moov', full('mvhd', 0, 0, zeros(8), u32(MOVIE), u32(dur), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)), ...tracks.map(trak));
  };
  // Offsets depend on the index size, which does not depend on the offsets.
  let at = ftyp.length + moov().length + 8;
  for (const c of chunks) { c.offset = at; at += c.size; }
  const index = moov(), dataSize = chunks.reduce((a, c) => a + c.size, 0);
  return new Blob([ftyp, index, Uint8Array.from([...u32(dataSize + 8), ...text('mdat')]), ...chunks.flatMap((c) => c.list.map((s) => s.data))], { type: 'video/mp4' });
}
