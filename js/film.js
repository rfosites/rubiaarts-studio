// Gera o filme quadro a quadro (WebCodecs): sem perder quadros e sem depender da velocidade do aparelho.
// draw(segundos, tique) pinta o quadro na tela (pode ser assíncrono). audio: AudioBuffer ou null. webm: gera .webm em vez de .mp4.
export const canFilm = () => 'VideoEncoder' in window && 'VideoFrame' in window;

// Primeiro formato que o aparelho sabe gerar (ou null).
export async function pickVideo(width, height, framerate, latencyMode = 'quality', { webm = false, quality = 1 } = {}) {
  const big = width * height > 2100000 || framerate > 30;
  for (const codec of webm ? ['vp09.00.10.08', 'vp09.00.40.08', 'vp09.00.51.08'] : [...(big ? ['avc1.640033', 'avc1.640034'] : []), 'avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'vp09.00.40.08']) for (const hardwareAcceleration of ['no-preference', 'prefer-software']) {
    const c = { codec, width, height, framerate, latencyMode, hardwareAcceleration, bitrate: Math.round(Math.min(12e6 * Math.max(1, width * height / 2073600), width * height * 6) * quality), ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : {}) };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) return c;
  }
  return null;
}
export async function pickAudio(sampleRate, numberOfChannels, webm = false) {
  if ('AudioEncoder' in window) for (const codec of webm ? ['opus'] : ['mp4a.40.2', 'opus']) { const c = { codec, sampleRate, numberOfChannels, bitrate: numberOfChannels > 1 ? 160000 : 96000 }; if ((await AudioEncoder.isConfigSupported(c).catch(() => null))?.supported) return c; }
  return null;
}

export async function makeFilm({ canvas, seconds, fps = 24, draw, audio = null, onProgress, webm = false, quality = 1 }) {
  const w = canvas.width, h = canvas.height;
  const cfg = await pickVideo(w, h, fps, 'quality', { webm, quality });
  if (!cfg) throw new Error('Este aparelho não gera vídeo nesse formato e tamanho. Tente um tamanho menor.');
  const acfg = audio ? await pickAudio(audio.sampleRate, 2, webm) : null;
  if (audio && !acfg) throw new Error('Este aparelho não gera o som neste formato. Tente o outro formato ou silencie as faixas.');
  const { Muxer, ArrayBufferTarget } = webm ? {} : await import('../vendor/mp4-muxer.mjs'), { WebM } = webm ? await import('./webm.js') : {};
  const target = webm ? null : new ArrayBufferTarget(), mux = webm ? new WebM({ width: w, height: h, audio: acfg && { sampleRate: audio.sampleRate, numberOfChannels: 2 } }) : new Muxer({ target, fastStart: 'in-memory', video: { codec: cfg.codec.startsWith('avc') ? 'avc' : 'vp9', width: w, height: h, frameRate: fps }, ...(acfg ? { audio: { codec: acfg.codec === 'opus' ? 'opus' : 'aac', sampleRate: audio.sampleRate, numberOfChannels: 2 } } : {}) });
  let fail = null; const error = (e) => { fail = e; };
  const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error }); enc.configure(cfg);
  const total = Math.max(1, Math.round(seconds * fps));
  for (let i = 0; i < total; i++) {
    if (fail) throw fail;
    await draw(i / fps, i); const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
    while (enc.encodeQueueSize > 4 && !fail) await new Promise((r) => setTimeout(r, 4));
    if (i % 6 === 0) { onProgress?.(i / total); await new Promise((r) => setTimeout(r)); }
  }
  await enc.flush(); enc.close();
  if (acfg) {
    const a = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error }); a.configure(acfg); const L = audio.getChannelData(0), R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L, n = 4800, end = Math.min(audio.length, Math.round(seconds * audio.sampleRate));
    for (let i = 0; i < end; i += n) { const k = Math.min(n, end - i), d = new Float32Array(k * 2); d.set(L.subarray(i, i + k)); d.set(R.subarray(i, i + k), k); const x = new AudioData({ format: 'f32-planar', sampleRate: audio.sampleRate, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / audio.sampleRate), data: d }); a.encode(x); x.close(); }
    await a.flush(); a.close();
  }
  if (fail) throw fail;
  if (webm) return mux.finalize();
  mux.finalize(); return new Blob([target.buffer], { type: 'video/mp4' });
}
