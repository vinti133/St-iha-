import * as MB from './mediabunny.min.mjs';
import { render, layout, duration, len } from './render.js';

export async function exportVideo(S, W, H, onProgress, signal) {
  if (!('VideoEncoder' in window)) throw new Error('Tenhle prohlížeč neumí export. Aktualizuj Chrome nebo Safari.');
  const total = duration(S.clips);
  const items = [
    ...layout(S.clips).map(l => ({ item: l.c, start: l.start, end: l.end })),
    ...S.overlays.map(o => ({ item: o, start: o.start, end: Math.min(o.end, total) })),
  ];
  const inputs = new Map();
  const open = item => {
    if (!inputs.has(item.file)) inputs.set(item.file, new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BlobSource(item.file) }));
    return inputs.get(item.file);
  };
  // snímková frekvence podle zdroje (max 60)
  let fps = 30;
  for (const { item } of items) if (item.type === 'video') {
    const tr = await open(item).getPrimaryVideoTrack();
    if (!tr || !(await tr.canDecode())) throw new Error(`Video „${item.file.name}“ tenhle telefon neumí dekódovat.`);
    fps = Math.max(fps, Math.min(60, Math.round((await tr.computePacketStats(60)).averagePacketRate)));
  }
  const bitrate = Math.round(W * H * fps * 0.15);
  const vcodec = await MB.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate });
  if (!vcodec) throw new Error(`Telefon neumí uložit video ${W}×${H}. Vyber nahoře 1080p.`);
  const acodec = await MB.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 });

  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() });
  const video = new MB.CanvasSource(canvas, { codec: vcodec, bitrate });
  output.addVideoTrack(video, { frameRate: fps });

  // zvuk: všechny stopy smícháme dohromady
  let audio = null, mixed = null;
  if (acodec) {
    const oac = new OfflineAudioContext(2, Math.ceil(total * 48000), 48000);
    let any = false;
    for (const { item, start, end } of items) {
      if (item.type !== 'video' || item.muted) continue;
      const tr = await open(item).getPrimaryAudioTrack();
      if (!tr || !(await tr.canDecode())) continue;
      const stop = item.in + Math.min(end - start, len(item));
      for await (const { buffer, timestamp } of new MB.AudioBufferSink(tr).buffers(item.in, stop)) {
        signal.throwIfAborted();
        const src = oac.createBufferSource(); src.buffer = buffer; src.connect(oac.destination);
        const skip = Math.max(0, item.in - timestamp);
        const when = start + timestamp + skip - item.in;
        const dur = Math.min(buffer.duration - skip, stop - timestamp - skip);
        if (dur > 0) { src.start(when, skip, dur); any = true; }
      }
    }
    if (any) { mixed = await oac.startRendering(); audio = new MB.AudioBufferSource({ codec: acodec, bitrate: 192000 }); output.addAudioTrack(audio); }
  }

  const frames = Math.max(1, Math.round(total * fps));
  const readers = new Map(), stills = new Map(), current = new Map();
  for (const { item, start, end } of items) {
    if (item.type !== 'video') { stills.set(item, item.el); continue; }
    const times = [];
    for (let n = 0; n < frames; n++) { const t = n / fps; if (t >= start && t < end) times.push(Math.min(item.in + t - start, item.dur - 0.001)); }
    const tr = await open(item).getPrimaryVideoTrack();
    const first = await tr.getFirstTimestamp();
    readers.set(item, { it: new MB.VideoSampleSink(tr).samplesAtTimestamps(times.map(x => x + first)), start, end });
  }
  try {
    await output.start();
    if (audio) { await audio.add(mixed); audio.close(); }
    for (let n = 0; n < frames; n++) {
      signal.throwIfAborted();
      const t = n / fps;
      for (const [item, r] of readers) if (t >= r.start && t < r.end) {
        const { value } = await r.it.next();
        if (value) { current.get(item)?.close(); current.set(item, value); }
      }
      render(ctx, W, H, t, S, (item, _, c, x, y, w, h) => {
        if (item.type === 'video') current.get(item)?.draw(c, x, y, w, h);
        else c.drawImage(stills.get(item), x, y, w, h);
      });
      await video.add(t, 1 / fps);
      if (n % 5 === 0) onProgress(n / frames);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    for (const s of current.values()) s.close();
    for (const r of readers.values()) await r.it.return();
  }
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
