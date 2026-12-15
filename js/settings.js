// Ajustes salvos no tablet.
const DEFAULTS = {
  mirror: true,          // espelhar como um espelho
  invertX: false,
  invertY: false,
  smoothing: 0.5,        // 0 rápido .. 1 suave
  headSens: 1.2,         // força do movimento da cabeça
  blinkSens: 1,          // sensibilidade do piscar
  mouthSens: 1.2,        // sensibilidade da boca
  linkEyes: true,        // piscar os dois olhos juntos
  voiceMouth: true,      // boca mexe com a voz (microfone)
  voiceSens: 1,
  autoBlink: true,       // pisca sozinha quando a câmera está desligada
  followTouch: true,     // olha para o dedo quando a câmera está desligada
  showCamera: false,     // mostrar janelinha com a câmera
  format: '9:16',        // formato do vídeo
  background: { type: 'scene', value: 'sakura' },
  quality: 'normal',     // normal = 720p (leve) | alta = 1080p
  lastAvatar: null,
  countdown: true,       // contagem 3-2-1 antes de gravar
};

function load() {
  try { return { ...structuredClone(DEFAULTS), ...JSON.parse(localStorage.getItem('vt-settings') || '{}') }; }
  catch { return structuredClone(DEFAULTS); }
}

export const settings = load();

export function saveSettings() {
  localStorage.setItem('vt-settings', JSON.stringify(settings));
}

export function resetSettings() {
  const { lastAvatar } = settings;
  Object.assign(settings, structuredClone(DEFAULTS), { lastAvatar });
  saveSettings();
}
