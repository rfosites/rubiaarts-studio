// Vogais sintetizadas (pulso da garganta + ressonâncias) com vozes de 110 a 300 Hz: mede o acerto do leitor.
import { VoiceReader } from '../js/rig/voz.js';
import { PhysicsSim, newPhysics } from '../js/rig/physics.js';
let bad = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FALHA ') + n); if (!c) bad++; };
const SR = 48000, N = 2048, V = { A: [780, 1300, 2600], E: [490, 2000, 2750], I: [300, 2300, 3000], O: [480, 880, 2600], U: [320, 760, 2500] }; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function synth(F, f0, k) { // pulsos de f0 filtrados pelas ressonâncias
  const n = 12000, y = new Float64Array(n); let ph = 0; for (let i = 0; i < n; i++) { ph += f0 / SR; if (ph >= 1) { ph -= 1; y[i] = 1; } }
  let g = 0, m = 0; for (let i = 0; i < n; i++) { g = y[i] + 0.97 * g; y[i] = g; }
  for (let j = 0; j < 3; j++) { const r = Math.exp(-Math.PI * [70, 100, 140][j] / SR), a = 2 * r * Math.cos(2 * Math.PI * F[j] * k / SR), b = -r * r; let p = 0, q = 0; for (let i = 0; i < n; i++) { const v = (1 - a - b) * y[i] + a * p + b * q; q = p; p = v; y[i] = v; } }
  for (const v of y) m = Math.max(m, Math.abs(v)); return y.map((v) => v / m * 0.5 + (rnd() - 0.5) * 0.004);
}
const reader = (y) => { let t = 0; return new VoiceReader({ context: { sampleRate: SR }, getFloatTimeDomainData(o) { const s = 3000 + (t++ % 8) * 800; for (let i = 0; i < N; i++) o[i] = y[s + i]; } }); };
let hit = 0, all = 0; const seen = {}; for (const v in V) for (const [f0, k] of [[110, 0.95], [130, 1], [160, 1], [200, 1.1], [230, 1.15], [260, 1.18], [300, 1.2]]) { const r = reader(synth(V[v], f0, k)); for (let i = 0; i < 8; i++) r.read(); all++; if (r.vowel === v) hit++; (seen[v] ??= []).push(r.vowel); }
console.log(Object.entries(seen).map(([k, l]) => k + ': ' + l.join(' ')).join(' | ')); ok(`vogais certas: ${hit} de ${all} (mínimo 85%)`, hit / all >= 0.85);
const quiet = reader(new Float64Array(12000)); for (let i = 0; i < 4; i++) quiet.read(); ok('silêncio fecha a boca', quiet.vowel === 'N' && quiet.level === 0);
// calibração: uma voz com ressonâncias fora do comum passa a ser reconhecida
const odd = { A: [640, 1150, 2600], E: [420, 1600, 2750], I: [270, 1850, 3000], O: [400, 800, 2600], U: [250, 650, 2500] }, cal = {}; for (const v in odd) { const r = reader(synth(odd[v], 120, 1)); for (let i = 0; i < 6; i++) r.read(); cal[v] = r.f; }
ok('com a calibração acerta as cinco de uma voz diferente', Object.keys(odd).every((v) => { const r = reader(synth(odd[v], 135, 1)); for (let i = 0; i < 8; i++) r.read(0.02, 1, cal); return r.vowel === v; }));

if (PhysicsSim.EXTRA) {
  const P = (id) => ({ id, min: -1, max: 1, def: 0 }), run = (list, drive, secs = 3) => { const params = new Map(['X', 'O', 'O2'].map((i) => [i, P(i)])), sim = new PhysicsSim(), out = []; for (let t = 0; t < secs * 60; t++) { const v = { X: drive(t / 60), O: 0, O2: 0 }; sim.step({ physics: list }, params, v, 1 / 60); out.push({ ...v, p: list.map((l) => sim.st.get(l.id).p.map((q) => [...q])) }); } return out; };
  const base = (o) => newPhysics('cabeloFrente', { inputs: [{ param: 'X', w: 1, kind: 'x' }], outputs: [{ param: 'O', w: 1, seg: 2, scale: 1 }], ...o }), kick = (t) => (t < 0.2 ? 0 : 1), peak = (r, k = 'O') => Math.max(...r.map((q) => Math.abs(q[k])));
  const free = run([base()], kick); ok('empurrão balança e depois para', peak(free) > 0.1 && Math.abs(free.at(-1).O) < 0.08);
  const soft = (t) => kick(t) * 0.1, tiny = run([base()], soft), stiff = run([base({ stiff: 0.9 })], soft), sway = (r) => r.slice(12).reduce((a, q) => a + Math.abs(q.O), 0); ok('rigidez diminui o balanço', sway(stiff) > 0 && sway(stiff) < sway(tiny) * 0.5);
  const rest = (r) => r.slice(-60).reduce((a, q) => a + Math.abs(q.O), 0), heavy = run([base({ mass: 4 })], soft); ok('peça pesada balança por mais tempo', rest(heavy) > rest(tiny) * 1.5);
  const lim = run([base({ limit: 5 })], kick); ok('limite de ângulo é respeitado', peak(lim) <= 5 / 30 + 1e-6 && peak(free) > 5 / 30);
  const wall = { x: 25, y: 70, r: 22 }, hit2 = run([base({ walls: [wall], wind: 1 })], () => 0), dist = (r) => Math.min(...r.slice(5).flatMap((q) => q.p[0].slice(1).map(([x, y]) => Math.hypot(x - wall.x, y - wall.y)))); ok('barreira não deixa atravessar', dist(hit2) >= wall.r - 0.5 && dist(run([base({ wind: 1 })], () => 0)) < wall.r);
  const second = base({ inputs: [{ param: 'O', w: 1, kind: 'x' }], outputs: [{ param: 'O2', w: 1, seg: 2, scale: 1 }] }); second.id = 'b'; ok('física encadeada funciona em qualquer ordem da lista', peak(run([base(), second], kick), 'O2') > 0.01 && Math.abs(peak(run([second, base()], kick), 'O2') - peak(run([base(), second], kick), 'O2')) < 1e-9);
  const a = run([base()], kick), b = (() => { const params = new Map(['X', 'O'].map((i) => [i, P(i)])), sim = new PhysicsSim(); let o = 0; for (let t = 0; t < 90; t++) { const v = { X: kick(t / 30), O: 0 }; sim.step({ physics: [base({ id: 'z' })] }, params, v, 1 / 30); o = Math.max(o, Math.abs(v.O)); } return o; })(); ok('mesmo resultado a 60 e a 30 quadros por segundo', Math.abs(peak(a) - b) < 0.12);
  const inf = run([base({ chain: 6, len: 10, accel: 3, mobility: 0.995, wind: 1, mass: 0.2 })], (t) => Math.sin(t * 40)); ok('configuração extrema não estoura', inf.every((q) => Number.isFinite(q.O) && Math.abs(q.O) <= 1));
}
console.log(bad ? `\n${bad} FALHAS` : '\nTodos os testes passaram.'); process.exit(bad ? 1 : 0);
