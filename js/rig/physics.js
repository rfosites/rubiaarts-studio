// Física: cada grupo é uma corrente de pêndulos (cabelo, orelha, cauda, fita...).
// Entradas: parâmetros que empurram a raiz (movimento) ou giram a gravidade (ângulo).
// Saídas: o ângulo de um elo vira o valor de um parâmetro, que por sua vez deforma as malhas.
import { clamp, rid, newParam } from './engine.js';

export const PHYS_PRESETS = {
  cabeloFrente: { name: 'Cabelo da frente', out: 'ParamHairFront', chain: 2, len: 60, mobility: 0.95, delay: 0.9, accel: 1.5, gravity: 1 },
  cabeloLado: { name: 'Cabelo do lado', out: 'ParamHairSide', chain: 3, len: 70, mobility: 0.95, delay: 0.85, accel: 1.4, gravity: 1 },
  cabeloTras: { name: 'Cabelo de trás', out: 'ParamHairBack', chain: 3, len: 90, mobility: 0.96, delay: 0.75, accel: 1.2, gravity: 1 },
  orelhas: { name: 'Orelhas', out: 'ParamEarSway', chain: 1, len: 40, mobility: 0.9, delay: 0.95, accel: 1, gravity: 0.6 },
  cauda: { name: 'Cauda', out: 'ParamTailSway', chain: 4, len: 60, mobility: 0.97, delay: 0.7, accel: 1, gravity: 0.8 },
  fita: { name: 'Fita e laço', out: 'ParamRibbonSway', chain: 3, len: 40, mobility: 0.97, delay: 0.8, accel: 1.6, gravity: 1 },
  roupa: { name: 'Roupa e saia', out: 'ParamClothSway', chain: 2, len: 80, mobility: 0.9, delay: 0.7, accel: 1, gravity: 1 },
  acessorio: { name: 'Acessório solto', out: 'ParamAccSway', chain: 2, len: 50, mobility: 0.96, delay: 0.85, accel: 1.4, gravity: 1 },
};
export function newPhysics(preset = 'cabeloFrente', o = {}) {
  const p = PHYS_PRESETS[preset] || PHYS_PRESETS.cabeloFrente;
  return { id: 'ph-' + rid(), name: p.name, on: true, chain: p.chain, len: p.len, mobility: p.mobility, delay: p.delay, accel: p.accel, gravity: p.gravity, wind: 0,
    inputs: [{ param: 'ParamAngleX', w: 0.6, kind: 'x' }, { param: 'ParamAngleZ', w: 0.6, kind: 'angle' }, { param: 'ParamBodyAngleX', w: 0.4, kind: 'x' }, { param: 'ParamBodyAngleZ', w: 0.4, kind: 'angle' }],
    outputs: [{ param: p.out, w: 1, seg: p.chain, scale: 1 }], ...o };
}

// Cria o grupo e, se faltar, o parâmetro de saída (para a artista ligar às malhas depois).
export function addPhysics(model, preset) {
  const ph = newPhysics(preset), out = ph.outputs[0].param;
  if (!model.params.some((p) => p.id === out)) model.params.push(newParam(out, ph.name + ': balanço', -1, 1, 0, 'física'));
  model.physics.push(ph); return ph;
}

const norm = (p, v) => (v >= p.def ? (p.max > p.def ? (v - p.def) / (p.max - p.def) : 0) : p.min < p.def ? (v - p.def) / (p.def - p.min) : 0);
const denorm = (p, n) => (n >= 0 ? p.def + n * (p.max - p.def) : p.def + n * (p.def - p.min));

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Barreira redonda: se a ponta do elo cair dentro dela, vai para o ponto mais perto em que só encosta.
function wallAngle(an, ax, ay, len, wx, wy, r) {
  const x = ax + Math.sin(an) * len - wx, y = ay + Math.cos(an) * len - wy; if (x * x + y * y >= r * r) return an;
  const D = Math.hypot(wx - ax, wy - ay); if (D < 1e-6 || D + r <= len || D >= len + r || len + D <= r) return an; // sem lugar para encostar
  const to = Math.atan2(wx - ax, wy - ay), open = Math.acos(clamp((len * len + D * D - r * r) / (2 * len * D), -1, 1)), a = to + open, b = to - open; return Math.abs(wrap(a - an)) < Math.abs(wrap(b - an)) ? an + wrap(a - an) : an + wrap(b - an);
}
// Quem usa a saída de outro grupo como entrada é calculado depois dele, em qualquer ordem da lista.
export function ordered(list) {
  const out = [], seen = new Set(), go = (p, path) => { if (seen.has(p) || path.includes(p)) return; for (const q of list) if (q !== p && q.on !== false && q.outputs.some((o) => p.inputs.some((i) => i.param === o.param))) go(q, [...path, p]); if (!seen.has(p)) { seen.add(p); out.push(p); } };
  for (const p of list) go(p, []); return out;
}

export class PhysicsSim {
  static EXTRA = true; // rigidez, massa, limite, barreiras e encadeamento
  constructor() { this.st = new Map(); this.acc = 0; this.paused = false; }
  reset() { this.st.clear(); }
  // values é alterado no lugar. params: Map id -> parâmetro.
  step(model, params, values, dt) {
    this.acc = Math.min(this.acc + dt, 0.25); const h = 1 / 60;
    const steps = this.paused ? 0 : Math.floor(this.acc / h); this.acc -= this.paused ? this.acc : steps * h;
    for (const ph of ordered(model.physics)) {
      if (ph.on === false) continue;
      let s = this.st.get(ph.id); const n = Math.max(1, ph.chain | 0);
      if (!s || s.n !== n || s.len !== ph.len) { s = { n, len: ph.len, p: [], q: [] }; for (let i = 0; i <= n; i++) { s.p.push([0, i * ph.len]); s.q.push([0, i * ph.len]); } this.st.set(ph.id, s); }
      // entradas
      let tx = 0, ang = 0;
      for (const inp of ph.inputs) { const p = params.get(inp.param); if (!p) continue; const v = norm(p, values[inp.param] ?? p.def) * inp.w; if (inp.kind === 'angle') ang += v; else tx += v; }
      const rootX = tx * ph.len * 1.5, ga = (ang * 12 * Math.PI) / 180, gx = Math.sin(ga), gy = Math.cos(ga);
      for (let k = 0; k < steps; k++) {
        s.p[0] = [rootX, 0]; s.q[0] = [rootX, 0];
        const t = h * (0.4 + 1.2 * (1 - ph.delay)) * 1.8, mass = clamp(ph.mass ?? 1, 0.1, 10), keep = clamp(ph.mobility, 0, 0.999) ** (1 / mass), stiff = clamp(ph.stiff || 0, 0, 1), limit = ph.limit > 0 && ph.limit < 180 ? ph.limit * Math.PI / 180 : 0, W = ph.walls || [], G = 980 * ph.accel * (ph.gravity ?? 1);
        for (let i = 1; i <= n; i++) {
          const [x, y] = s.p[i], [px, py] = s.q[i];
          let nx = x + (x - px) * keep + (gx * G + (ph.wind || 0) * 300 / mass) * t * t, ny = y + (y - py) * keep + gy * G * t * t;
          const [ax, ay] = s.p[i - 1], dx = nx - ax, dy = ny - ay, d = Math.hypot(dx, dy) || 1;
          let an = Math.atan2(dx / d, dy / d); // 0 = para baixo
          if (stiff) an += wrap(ga - an) * stiff * 0.3; if (limit) an = clamp(an, -limit, limit);
          for (const w of W) an = wallAngle(an, ax, ay, ph.len, rootX + w.x, w.y, w.r);
          nx = ax + Math.sin(an) * ph.len; ny = ay + Math.cos(an) * ph.len;
          s.q[i] = [x, y]; s.p[i] = [nx, ny];
        }
      }
      // saídas: ângulo do elo em relação ao "para baixo"
      for (const o of ph.outputs) {
        const p = params.get(o.param); if (!p) continue;
        const i = clamp(o.seg | 0 || n, 1, n), [ax, ay] = s.p[i - 1], [bx, by] = s.p[i];
        const a = Math.atan2(bx - ax, by - ay) * 180 / Math.PI, out = denorm(p, clamp((-a / 30) * (o.scale ?? 1), -1, 1));
        values[o.param] = (values[o.param] ?? p.def) + (out - (values[o.param] ?? p.def)) * clamp(o.w ?? 1, 0, 1);
      }
      s.out = s.p.map((x) => [...x]);
    }
  }
}
