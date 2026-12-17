// Personagem rigada em movimento: junta rastreamento, voz, piscar, respiração, expressões e física
// e calcula a forma de cada malha a cada quadro. Usado no modo Testar do editor e no Estúdio VTuber.
import { Evaluator, clamp } from './engine.js';
import { ExpressionState } from './expressions.js';
import { PhysicsSim } from './physics.js';
import { RigRenderer } from './render.js';
import { loadTextures } from './store.js';
import { applyOver, activeLook, mixLists } from './override.js';

// De onde vem cada sinal do rastreamento. "L" no Live2D é o olho esquerdo DA PERSONAGEM,
// que fica do lado direito da tela; por isso eyeL lê o olho da direita da tela.
export const SOURCES = {
  yaw: ['Cabeça: virar', (p) => p.yaw], pitch: ['Cabeça: subir e descer', (p) => p.pitch], roll: ['Cabeça: inclinar', (p) => p.roll],
  x: ['Posição: lado', (p) => p.x], y: ['Posição: altura', (p) => -p.y],
  eyeL: ['Olho esquerdo', (p) => p.eyeR], eyeR: ['Olho direito', (p) => p.eyeL], gazeX: ['Olhar: lado', (p) => p.gazeX], gazeY: ['Olhar: cima e baixo', (p) => p.gazeY],
  mouth: ['Boca aberta', (p) => p.mouth], smile: ['Sorriso', (p) => p.smile], browL: ['Sobrancelha esquerda', (p) => p.browR], browR: ['Sobrancelha direita', (p) => p.browL],
  cheek: ['Bochechas', (p) => p.cheek || 0], tongue: ['Língua', (p) => p.tongue || 0],
};

// ---------- voz: volume e vogal aproximada ----------
// Lê um AnalyserNode (microfone ou arquivo). A vogal sai de onde está a energia nas faixas
// das formantes F1 e F2: é uma estimativa, boa para a boca, não um reconhecimento de fala.
export class VoiceReader {
  constructor(analyser) { this.an = analyser; analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.2; this.td = new Float32Array(analyser.fftSize); this.fd = new Float32Array(analyser.frequencyBinCount); this.level = 0; this.vowel = 'N'; this.f = [0, 0]; }
  read(gate = 0.02, gain = 1) {
    this.an.getFloatTimeDomainData(this.td); let s = 0; for (const v of this.td) s += v * v;
    const rms = Math.sqrt(s / this.td.length), target = clamp((rms - gate) * 9 * gain, 0, 1);
    this.level += (target - this.level) * (target > this.level ? 0.6 : 0.25);
    if (this.level < 0.08) { this.vowel = 'N'; return this; }
    this.an.getFloatFrequencyData(this.fd); const hz = this.an.context.sampleRate / this.an.fftSize;
    const cen = (a, b) => { let w = 0, x = 0; for (let i = Math.floor(a / hz); i <= b / hz; i++) { const e = 10 ** (this.fd[i] / 20); w += e; x += e * i * hz; } return w ? x / w : 0; };
    const f1 = cen(250, 1000), f2 = cen(900, 2800); this.f = [f1, f2];
    this.vowel = f1 > 640 ? 'A' : f2 > 1750 ? (f1 < 450 ? 'I' : 'E') : f1 < 450 ? 'U' : 'O';
    return this;
  }
}

export class RigRuntime {
  constructor(model) {
    this.model = model; this.rebuild(); this.phys = new PhysicsSim(); this.expr = new ExpressionState();
    this.t = 0; this.blink = 3; this.smoothed = {}; this.voiceQ = []; this.mouth = { open: 0, form: 0, v: {} }; this.values = this.ev.defaults();
  }
  // A aparência escolhida (roupa, penteado...) troca a personagem inteira; cada expressão ligada entra por cima.
  rebuild() { this.look = activeLook(this.model); this.base = applyOver(this.model, this.look?.over); this.ev = new Evaluator(this.base); this.evs = new Map(); }
  evaluate(v) {
    const B = this.ev.run(v); let L = B;
    for (const e of [...this.model.expressions].sort((a, b) => (a.priority || 0) - (b.priority || 0))) {
      const w = e.over ? v[e.param] || 0 : 0; if (w <= 0.001) continue; let x = this.evs.get(e.id);
      if (!x || x.over !== e.over) { x = { over: e.over, ev: new Evaluator(applyOver(this.base, e.over)) }; this.evs.set(e.id, x); }
      const V = { ...v }; for (const p of x.ev.model.params) V[p.id] ??= p.def; L = mixLists(L, B, x.ev.run(V), w);
    }
    return L;
  }
  // inp: { pose, voice: VoiceReader, base: valores de partida, look: [x, y] -1..1, physics, auto }
  frame(dt, inp = {}) {
    if (activeLook(this.model) !== this.look) this.rebuild();
    const m = this.base, params = this.ev.paramById, v = { ...this.ev.defaults(), ...(inp.base || {}) }; this.t += dt;
    const auto = inp.auto ?? true, pose = inp.pose?.present ? inp.pose : null;
    if (auto && m.auto?.breath !== false && params.has('ParamBreath')) v.ParamBreath = Math.sin(this.t * 1.9) * 0.5 + 0.5;
    // olhar para a caneta, quando não há câmera
    if (!pose && inp.look) { const [x, y] = inp.look; this.ease(v, 'ParamAngleX', x * 26, dt, 6); this.ease(v, 'ParamAngleY', -y * 20, dt, 6); this.ease(v, 'ParamBodyAngleX', x * 6, dt, 4); this.ease(v, 'ParamEyeBallX', x, dt, 10); this.ease(v, 'ParamEyeBallY', -y, dt, 10); }
    // piscar sozinha
    if (!pose && auto && m.auto?.blink !== false) {
      this.blink -= dt; if (this.blink < -0.16) this.blink = (m.auto?.blinkEvery || 4) * (0.6 + Math.random() * 0.8);
      const o = this.blink < 0 ? Math.abs(this.blink + 0.08) / 0.08 : 1; for (const id of ['ParamEyeLOpen', 'ParamEyeROpen']) if (params.has(id)) v[id] = Math.min(v[id], o);
    }
    // rastreamento
    if (pose) {
      const k = 1 - Math.exp(-dt * (4 + (1 - (m.tracking.smooth ?? 0.5)) * 40));
      for (const t of m.tracking.map) {
        if (t.on === false) continue; const p = params.get(t.param), src = SOURCES[t.src]; if (!p || !src || p.prio === 'manual') continue;
        const r = (src[1](pose) - t.in[0]) / (t.in[1] - t.in[0] || 1), x = clamp(t.out[0] + (t.out[1] - t.out[0]) * clamp(r, 0, 1), p.min, p.max);
        const key = t.src + '>' + t.param, s = this.smoothed[key] ?? x; this.smoothed[key] = s + (x - s) * k;
        v[t.param] = this.smoothed[key];
      }
    }
    // voz
    if (inp.voice) this.lipsync(v, inp.voice, dt);
    // expressões e física
    const keep = {}; for (const p of m.params) if (p.prio === 'tracking' && pose) keep[p.id] = v[p.id]; else if (p.prio === 'manual' && inp.base && p.id in inp.base) keep[p.id] = inp.base[p.id];
    this.expr.update(m, dt); this.expr.apply(m, params, v, { live: inp.live ?? !!pose, k: m.present?.exprK ?? 1 }); Object.assign(v, keep); // prioridades por parâmetro
    if (inp.physics !== false) this.phys.step(m, params, v, dt);
    this.values = v; return this.evaluate(v);
  }
  ease(v, id, to, dt, sp) { const s = this.smoothed['~' + id] ?? to; this.smoothed['~' + id] = s + (to - s) * (1 - Math.exp(-dt * sp)); if (this.ev.paramById.has(id)) v[id] = this.smoothed['~' + id]; }
  lipsync(v, voice, dt) {
    const L = this.model.lipsync, r = voice.read(L.gate ?? 0.02, L.gain ?? 1), now = performance.now();
    this.voiceQ.push([now, r.level, r.vowel]); while (this.voiceQ.length > 1 && this.voiceQ[1][0] <= now - (L.delay || 0)) this.voiceQ.shift();
    const [, level, vowel] = this.voiceQ[0], vis = L.vis || {}, k = 1 - Math.exp(-dt * (6 + (1 - (L.smooth ?? 0.5)) * 40));
    let open = level, form = null; if (L.mode === 'vowel' && vis[vowel]) { open = level * vis[vowel].open; form = vis[vowel].form; }
    this.mouth.open += (open - this.mouth.open) * k;
    if (form !== null) this.mouth.form += (form - this.mouth.form) * k * level;
    for (const s of 'AIUEO') { const t = L.mode === 'vowel' && s === vowel ? level : 0; this.mouth.v[s] = (this.mouth.v[s] || 0) + (t - (this.mouth.v[s] || 0)) * k; }
    const P = this.ev.paramById;
    if (P.has('ParamMouthOpenY')) v.ParamMouthOpenY = Math.max(v.ParamMouthOpenY, this.mouth.open);
    if (P.has('ParamJawOpen')) v.ParamJawOpen = Math.max(v.ParamJawOpen, this.mouth.open * 0.8);
    if (L.mode === 'vowel') { if (P.has('ParamMouthForm')) v.ParamMouthForm = clamp(v.ParamMouthForm + this.mouth.form * this.mouth.open, -1, 1); for (const s of 'AIUEO') if (P.has('Param' + s)) v['Param' + s] = Math.max(v['Param' + s], this.mouth.v[s]); }
  }
}

// Emoções do Estúdio VTuber -> expressões com estes nomes, se a personagem tiver.
const EMO = { feliz: ['Feliz', 'Muito feliz'], amor: ['Apaixonado'], surpresa: ['Surpreso'], piscadinha: ['Piscando'], vergonha: ['Envergonhado'], triste: ['Triste'], brava: ['Irritado', 'Furioso'] };

// Mesma "cara" do Live2DAvatar, para o Estúdio VTuber usar sem saber a diferença.
export class RigAvatar {
  constructor(rec) { this.rec = rec; this.motions = []; }
  async load() {
    this.canvas = document.createElement('canvas'); this.gl = new RigRenderer(this.canvas); this.rt = new RigRuntime(this.rec);
    const tex = await loadTextures(this.rec); if (!tex.size) throw new Error('As imagens deste modelo não estão no tablet.');
    for (const [id, b] of tex) { this.gl.setTexture(id, b); b.close(); }
    this.expressions = this.rec.expressions.map((e) => e.name); return this;
  }
  expression(name) { const e = this.rec.expressions.find((x) => x.name === name); if (e) this.rt.expr.toggle(e); }
  clearExpression() { this.rt.expr.clear(); }
  // Lista da apresentação: as MESMAS expressões do rig (sem cópia), na ordem e visibilidade salvas em rec.present.
  list_(all) {
    const P = this.rec.present || {}, order = P.order || [], pos = (e) => { const i = order.indexOf(e.id); return i < 0 ? 1e6 + this.rec.expressions.indexOf(e) : i; };
    return [...this.rec.expressions].sort((a, b) => pos(a) - pos(b)).filter((e) => all || !(P.hidden || []).includes(e.id));
  }
  toggleExpr(e) {
    if (this.rt.expr.active(e)) return this.rt.expr.off(e);
    if (this.rec.present?.single) for (const x of this.rec.expressions) if (x !== e) this.rt.expr.off(x);
    this.rt.expr.on(e);
  }
  looks() { return this.rec.looks || []; }
  wear(id) { (this.rec.present ||= {}).look = id || null; this.rt.rebuild(); }
  isOn(e) { return this.rt.expr.active(e); }
  // O modelo mudou no editor: troca os dados mantendo as expressões ligadas. Imagens novas pedem recarga completa.
  sameArt(rec) { return JSON.stringify(rec.textures.map((t) => [t.id, t.w, t.h])) === JSON.stringify(this.rec.textures.map((t) => [t.id, t.w, t.h])) && (rec.texRev || 0) === (this.rec.texRev || 0); }
  swap(rec) { const ex = this.rt.expr; this.rec = rec; this.rt = new RigRuntime(rec); this.rt.expr = ex; this.expressions = rec.expressions.map((e) => e.name); }
  motion() {}
  update(dt, pose) {
    if (pose.emotion !== this.emo) {
      this.emo = pose.emotion; const e = this.emo && EMO[this.emo]?.map((n) => this.rec.expressions.find((x) => x.name === n)).find(Boolean);
      if (e) this.rt.expr.on(e, { hold: 1.6 });
    }
    this.list = this.rt.frame(dt, { pose: { ...pose, present: true }, live: !!pose.cam });
  }
  draw(ctx, w, h, t) {
    this.gl.resize(w, h); const m = this.rec, k = Math.min(h / m.h, w / m.w) * 0.95 * t.scale;
    this.gl.draw(this.list || [], [k, 0, 0, k, w / 2 - (m.w * k) / 2 + t.x * w, h * 0.03 + t.y * h]); ctx.drawImage(this.canvas, 0, 0, w, h);
  }
  destroy() { this.gl?.destroy(); }
}
