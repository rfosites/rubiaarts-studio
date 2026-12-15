// Grava o palco ao vivo (imagem + voz) em MP4, codificando cada quadro direto do canvas.
// O MediaRecorder com captureStream às vezes não recebia quadro nenhum e o vídeo saía sem imagem.
import { canFilm, pickVideo, pickAudio } from './film.js';

const FPS = 30;
let rec = null, started = 0, ready = null;

export const canRecord = () => canFilm() && !!window.VideoEncoder;
export const recording = () => !!rec;
export const elapsed = () => (rec ? (performance.now() - started) / 1000 : 0);

// Escolhe os formatos durante a contagem, para a gravação começar na hora.
export async function prepareRecording(canvas, mic) {
  const track = mic?.getAudioTracks()[0], rate = track && window.MediaStreamTrackProcessor ? 48000 : 0;
  const [lib, video] = await Promise.all([import('../vendor/mp4-muxer.mjs'), pickVideo(canvas.width, canvas.height, FPS, 'realtime')]);
  if (!video) throw new Error('nenhum formato de vídeo funcionou');
  ready = { lib, video, rate };
}

export function startRecording(canvas, mic, { onDone, onError }) {
  const { lib, video, rate } = ready, target = new lib.ArrayBufferTarget(), chunks = { video: [], audio: [] };
  let frames = 0, last = -1, raf = 0, failed = null, audioEnc = null, audioCfg = null, reader = null, offset = null, closing = false;
  const error = (e) => { console.error(e); failed ??= e; stopRecording(); };
  const enc = new VideoEncoder({ output: (c, m) => chunks.video.push([c, m]), error }); enc.configure(video);
  const now = () => Math.round((performance.now() - started) * 1000); // microssegundos

  const tick = () => {
    raf = requestAnimationFrame(tick);
    const t = now(); if (t - last < 1e6 / FPS * 0.8 && last >= 0 || enc.encodeQueueSize > 3) return; // aparelho ocupado: pula o quadro, o tempo continua certo
    try { const f = new VideoFrame(canvas, { timestamp: t }); enc.encode(f, { keyFrame: frames % (FPS * 2) === 0 }); f.close(); frames++; last = t; } catch (e) { error(e); }
  };

  let track = null;
  const sound = async () => { // voz: lê o microfone em blocos e acerta o relógio dele com o do vídeo
    track = mic.getAudioTracks()[0].clone(); reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 100 }).readable.getReader();
    for (;;) {
      const { done, value } = await reader.read(); if (done || closing) { value?.close(); break; }
      if (!audioEnc) {
        offset = Math.max(0, now() - value.duration) - value.timestamp;
        audioCfg = await pickAudio(value.sampleRate, value.numberOfChannels); if (!audioCfg) { value.close(); break; }
        audioEnc = new AudioEncoder({ output: (c, m) => chunks.audio.push([c, m]), error: (e) => console.error(e) }); audioEnc.configure(audioCfg);
      }
      if (audioEnc.state === 'configured') audioEnc.encode(value); value.close();
    }
  };

  const finish = async () => {
    closing = true; cancelAnimationFrame(raf); const duration = (performance.now() - started) / 1000;
    track?.stop(); reader?.cancel().catch(() => {});
    try {
      if (enc.state === 'configured') await enc.flush();
      if (audioEnc?.state === 'configured') await audioEnc.flush().catch((e) => console.error(e));
      if (!chunks.video.length) throw failed || new Error('vídeo sem imagem');
      const hasAudio = chunks.audio.length > 0;
      const mux = new lib.Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'cross-track-offset', video: { codec: video.codec.startsWith('avc') ? 'avc' : 'vp9', width: canvas.width, height: canvas.height, frameRate: FPS }, ...(hasAudio ? { audio: { codec: audioCfg.codec === 'opus' ? 'opus' : 'aac', sampleRate: audioCfg.sampleRate, numberOfChannels: audioCfg.numberOfChannels } } : {}) });
      for (const [c, m] of chunks.video) mux.addVideoChunk(c, m);
      for (const [c, m] of chunks.audio) mux.addAudioChunk(c, m, Math.max(0, c.timestamp + offset));
      mux.finalize(); rec = null; onDone({ blob: new Blob([target.buffer], { type: 'video/mp4' }), mime: 'video/mp4', duration });
    } catch (e) { rec = null; onError?.(e); } finally { if (enc.state !== 'closed') enc.close(); if (audioEnc && audioEnc.state !== 'closed') audioEnc.close(); }
  };

  rec = { finish, stopping: false }; started = performance.now(); tick(); if (rate) sound().catch((e) => console.error(e));
}
export function stopRecording() { if (rec && !rec.stopping) { rec.stopping = true; rec.finish(); } }
