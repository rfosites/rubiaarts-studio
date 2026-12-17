// Microfone: volume da voz (para mexer a boca) e trilha de áudio para gravar o vídeo.
import { VoiceReader } from './rig/voz.js';
let reader = null;
export const voiceReader = () => (analyser ? (ctx.state === 'suspended' && ctx.resume(), (reader ??= new VoiceReader(analyser))) : null);
let ctx = null, analyser = null, data = null, stream = null;
let level = 0;

export async function startMic() {
  if (stream) return stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    console.warn('Microfone indisponível', e);
    return null;
  }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.3;
  data = new Float32Array(analyser.fftSize);
  src.connect(analyser);
  return stream;
}

export function stopMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  ctx?.close();
  ctx = analyser = reader = null;
  level = 0;
}

export const micStream = () => stream;
export const micOn = () => !!stream;

// Volume da voz 0..1, já suavizado (abre rápido, fecha devagar).
export function voiceLevel(sens = 1) {
  if (!analyser) return 0;
  if (ctx.state === 'suspended') ctx.resume();
  analyser.getFloatTimeDomainData(data);
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  const rms = Math.sqrt(sum / data.length);
  const target = Math.max(0, Math.min(1, (rms - 0.01) * 9 * sens));
  level += (target - level) * (target > level ? 0.6 : 0.25);
  return level;
}
