// Rastreamento de rosto pela câmera frontal (MediaPipe Face Landmarker, roda no próprio tablet).
// Entrega uma "pose" simples e suavizada que tanto a personagem própria quanto o Live2D usam.

import { settings } from './settings.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Filtro "One Euro": suaviza tremidas sem deixar o movimento atrasado.
class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.02) { this.minCutoff = minCutoff; this.beta = beta; this.x = null; this.dx = 0; this.t = 0; }
  alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const dv = (v - this.x) / dt;
    this.dx += this.alpha(1, dt) * (dv - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += this.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
}

export const pose = {
  present: false,
  yaw: 0, pitch: 0, roll: 0,      // graus
  x: 0, y: 0,                     // posição da cabeça na câmera (-1..1)
  eyeL: 1, eyeR: 1,               // abertura dos olhos no lado ESQUERDO/DIREITO da tela (0..1)
  mouth: 0, smile: 0,             // 0..1
  browL: 0, browR: 0,             // -1 (franzida) .. 1 (levantada)
  gazeX: 0, gazeY: 0,             // -1..1
  cheek: 0, tongue: 0,
};

const filters = {};
function smooth(key, v, t) {
  const s = settings.smoothing; // 0 (rápido) .. 1 (bem suave)
  if (!filters[key]) filters[key] = new OneEuro();
  filters[key].minCutoff = 0.3 + (1 - s) * 3.5;
  filters[key].beta = 0.004 + (1 - s) * 0.05;
  return filters[key].filter(v, t);
}

let landmarker = null;
let video = null;
let stream = null;
let running = false;
let lastVideoTime = -1;
let nextDetect = 0;
let raw = null;          // última leitura crua (para calibrar)
let neutral = loadNeutral();
let seen = 0;            // leituras seguidas, para se ajustar sozinho na primeira vez
let status = 'off';      // off | loading | on | error | denied
let statusListeners = [];

function loadNeutral() {
  try { return JSON.parse(localStorage.getItem('vt-neutral')) || { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0 }; }
  catch { return { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0 }; }
}

function setStatus(s, msg) { status = s; statusListeners.forEach((f) => f(s, msg)); }
export const onStatus = (f) => { statusListeners.push(f); f(status); };
export const getStatus = () => status;
export const getVideo = () => video;

export function calibrate() {
  if (!raw) return false;
  neutral = { ...raw };
  localStorage.setItem('vt-neutral', JSON.stringify(neutral));
  return true;
}

async function createLandmarker() {
  const { FilesetResolver, FaceLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
  const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: new URL('../vendor/mediapipe/face_landmarker.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  try { return await FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch (e) { console.warn('GPU indisponível, usando CPU', e); return await FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
}

export async function startCamera() {
  if (running || status === 'loading') return;
  setStatus('loading');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false,
    });
  } catch (e) {
    console.warn(e);
    setStatus(e.name === 'NotAllowedError' ? 'denied' : 'error', e.message);
    return;
  }
  video = document.createElement('video');
  video.playsInline = true; video.muted = true; video.srcObject = stream;
  await video.play().catch(() => {});
  try { if (!landmarker) landmarker = await createLandmarker(); }
  catch (e) { console.error(e); stopCamera(); setStatus('error', 'Não consegui carregar o rastreador de rosto.'); return; }
  running = true;
  setStatus('on');
  loop();
}

export function stopCamera() {
  running = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) video.srcObject = null;
  pose.present = false;
  setStatus('off');
}

function loop() {
  if (!running) return;
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const t = performance.now();
    // Em tablet fraco, pula quadros para a detecção nunca ocupar mais que metade do tempo.
    if (t >= nextDetect) {
      try { handle(landmarker.detectForVideo(video, t), t); } catch (e) { console.warn(e); }
      const cost = performance.now() - t;
      nextDetect = t + (cost > 16 ? cost * 2 : 0);
    }
  }
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(loop);
  else requestAnimationFrame(loop);
}

const deg = (r) => (r * 180) / Math.PI;

function handle(res, t) {
  if (!res.faceBlendshapes?.length || !res.facialTransformationMatrixes?.length) {
    pose.present = false;
    return;
  }
  pose.present = true;
  const bs = {};
  for (const c of res.faceBlendshapes[0].categories) bs[c.categoryName] = c.score;
  const m = res.facialTransformationMatrixes[0].data; // coluna-maior 4x4
  const r02 = m[8], r22 = m[10], r12 = m[9], r10 = m[1], r11 = m[5];
  let yaw = deg(Math.atan2(r02, r22));
  let pitch = deg(Math.asin(clamp(-r12, -1, 1)));
  let roll = deg(Math.atan2(r10, r11));

  // posição do nariz na imagem
  const nose = res.faceLandmarks?.[0]?.[1];
  const px = nose ? (nose.x - 0.5) * 2 : 0;
  const py = nose ? (nose.y - 0.5) * 2 : 0;
  // Cada pessoa tem uma sobrancelha "parada" diferente; guardamos a dela.
  const brow = (up, down) => (bs.browInnerUp ?? 0) * 0.8 + up * 1.2 - down * 1.4;
  const browA = brow(bs.browOuterUpLeft ?? 0, bs.browDownLeft ?? 0), browB = brow(bs.browOuterUpRight ?? 0, bs.browDownRight ?? 0);
  raw = { yaw, pitch, roll, x: px, y: py, browA, browB };
  if (++seen === 12 && !localStorage.getItem('vt-neutral')) calibrate();

  const mirror = settings.mirror;
  const sx = (mirror ? -1 : 1) * (settings.invertX ? -1 : 1);
  const sy = settings.invertY ? 1 : -1; // no MediaPipe, positivo = olhar para baixo; aqui, positivo = para cima
  yaw = (yaw - neutral.yaw) * sx;
  pitch = (pitch - neutral.pitch) * sy;
  roll = (roll - neutral.roll) * (mirror ? 1 : -1) * (settings.invertX ? -1 : 1);

  const k = settings.headSens;
  pose.yaw = smooth('yaw', clamp(yaw * k, -45, 45), t);
  pose.pitch = smooth('pitch', clamp(pitch * k, -35, 35), t);
  pose.roll = smooth('roll', clamp(roll * k, -40, 40), t);
  pose.x = smooth('x', clamp((px - neutral.x) * (mirror ? -1 : 1), -1, 1), t);
  pose.y = smooth('y', clamp(py - neutral.y, -1, 1), t);

  // Olhos: "Left" do MediaPipe é o olho esquerdo da PESSOA.
  // Em modo espelho, o olho esquerdo da pessoa aparece no lado esquerdo da tela.
  const bk = 1 / settings.blinkSens; // mais sensível = fecha com menos esforço
  const openness = (v) => 1 - clamp((v - 0.12 * bk) / (0.42 * bk), 0, 1);
  let oL = openness(bs.eyeBlinkLeft ?? 0);
  let oR = openness(bs.eyeBlinkRight ?? 0);
  if (!mirror) [oL, oR] = [oR, oL];
  if (settings.linkEyes && Math.abs(oL - oR) < 0.35) oL = oR = (oL + oR) / 2;
  pose.eyeL = smooth('eyeL', oL, t);
  pose.eyeR = smooth('eyeR', oR, t);

  const ms = settings.mouthSens;
  const mouth = clamp(((bs.jawOpen ?? 0) * 1.7 + (bs.mouthFunnel ?? 0) * 0.4 - 0.04) * ms, 0, 1);
  pose.mouth = smooth('mouth', mouth, t);
  const smile = clamp((((bs.mouthSmileLeft ?? 0) + (bs.mouthSmileRight ?? 0)) / 2) * 1.6 - ((bs.mouthFrownLeft ?? 0) + (bs.mouthFrownRight ?? 0)) * 0.5, -1, 1);
  pose.smile = smooth('smile', smile, t);

  let bL = clamp(browA - (neutral.browA || 0), -1, 1);
  let bR = clamp(browB - (neutral.browB || 0), -1, 1);
  if (!mirror) [bL, bR] = [bR, bL];
  pose.browL = smooth('browL', bL, t);
  pose.browR = smooth('browR', bR, t);

  // Olhar: média dos dois olhos
  const gx = ((bs.eyeLookOutLeft ?? 0) - (bs.eyeLookInLeft ?? 0) + (bs.eyeLookInRight ?? 0) - (bs.eyeLookOutRight ?? 0)) / 2;
  const gy = ((bs.eyeLookUpLeft ?? 0) + (bs.eyeLookUpRight ?? 0) - (bs.eyeLookDownLeft ?? 0) - (bs.eyeLookDownRight ?? 0)) / 2;
  pose.gazeX = smooth('gazeX', clamp(gx * 1.8 * (mirror ? -1 : 1), -1, 1), t);
  pose.gazeY = smooth('gazeY', clamp(gy * 1.8, -1, 1), t);
  pose.cheek = smooth('cheek', bs.cheekPuff ?? 0, t);
  pose.tongue = bs.tongueOut ?? 0;
}
