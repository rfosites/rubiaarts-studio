// Testes do motor de rigging (sem navegador): node tests/rig.test.mjs
// Cobrem: transformação por keyform (1D), grade 2D bilinear de parâmetros vinculados, isolamento entre keyforms,
// Copy/Paste Form com transformação, vinculação sem perda e ida e volta de salvar/carregar (JSON).
import * as E from '../js/rig/engine.js';
import * as A from '../js/rig/advanced.js';
import * as X from '../js/rig/expressions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const center = (pts) => { let x = 0, y = 0; for (let i = 0; i < pts.length; i += 2) { x += pts[i]; y += pts[i + 1]; } return [x / (pts.length / 2), y / (pts.length / 2)]; };
const angle = (pts) => Math.atan2(pts[3] - pts[1], pts[2] - pts[0]) * 180 / Math.PI; // aresta do vértice 0 ao 1
const width = (pts) => Math.hypot(pts[2] - pts[0], pts[3] - pts[1]);

function model() {
  const m = E.newModel('t', 400, 400);
  m.meshes.push(E.newMesh('quadrado', 'tx', [100, 100, 200, 100, 100, 200, 200, 200], [0, 1, 2, 1, 3, 2]));
  m.params.push(E.newParam('ParamX', 'X', -1, 1, 0), E.newParam('ParamY', 'Y', -1, 1, 0));
  return m;
}
const run = (m, v) => { const ev = new E.Evaluator(m); return ev.run({ ...ev.defaults(), ...v })[0].pts; };

// ---------- Fase 1: transformação gravada no keyform ----------
{
  const m = model(), o = m.meshes[0], X = E.findParam(m, 'ParamX');
  E.addKey(o, X, -1).t = { ...E.T0(), x: -50 };                       // mínimo: para a esquerda
  E.addKey(o, X, 1).t = { ...E.T0(), x: 50, r: 90, sx: 2, sy: 0.5 };  // máximo: direita, gira, estica/achata
  const base = run(m, {}), mn = run(m, { ParamX: -1 }), mx = run(m, { ParamX: 1 }), mid = run(m, { ParamX: 0.5 });
  ok(near(center(base)[0], 150) && near(center(base)[1], 150), 'padrão = forma base (sem transformação)');
  ok(near(center(mn)[0], 100), 'keyform mínimo: deslocado para a esquerda');
  ok(near(center(mx)[0], 200) && near(angle(mx), 90, 1e-6) && near(width(mx), 200), 'keyform máximo: direita, girado 90°, escala X 2');
  ok(near(center(mid)[0], 175) && near(angle(mid), 45, 1e-6) && near(width(mid), 150), 'meio do caminho: interpolação suave (posição, rotação, escala)');
  ok(near(o.keys.ParamX.forms[0].t.x, -50) && !o.keys.ParamX.forms[1].t, 'editar um keyform não muda os outros (padrão continua sem transformação)');
  // parâmetros diferentes: posição/rotação somam, escala multiplica
  const Y = E.findParam(m, 'ParamY'); E.addKey(o, Y, 1).t = { ...E.T0(), r: 10, sx: 1.5 };
  const both = run(m, { ParamX: 1, ParamY: 1 }); ok(near(angle(both), 100, 1e-6) && near(width(both), 300), 'entre parâmetros: rotação soma (90+10), escala multiplica (2×1,5)');
  // inclinação
  E.addKey(o, Y, -1).t = { ...E.T0(), kx: 0.5 }; const sk = run(m, { ParamY: -1 }); ok(near(sk[0] - sk[4], -50), 'inclinação horizontal (skew) desloca o topo em relação à base');
  // repouso de volta
  ok(near(center(run(m, {}))[0], 150), 'voltar ao padrão: posição original');
}
// ---------- Fase 2: grade 2D bilinear ----------
{
  const m = model(), o = m.meshes[0], X = E.findParam(m, 'ParamX'), Y = E.findParam(m, 'ParamY');
  A.link(m, [X.id, Y.id]); const [ax, ay] = A.linked(m, X); ok(ax === X && ay === Y, 'vinculados: X = 1º, Y = 2º');
  E.addKey(o, X, -1).t = { ...E.T0(), x: -40 }; E.addKey(o, X, 1).t = { ...E.T0(), x: 40 };
  E.addKey(o, Y, 1).t = { ...E.T0(), y: -40 }; E.addKey(o, Y, -1).t = { ...E.T0(), y: 40 };
  const g = A.gridForm(m, o, X, Y, 1, 1); ok(!!g && g.combo.ax.length === 3 && g.combo.bx.length === 3, 'grade 3×3 nas posições dos keyforms');
  g.form.t = { ...E.T0(), r: 30, sx: 1.2 }; // canto superior direito: giro e escala próprios
  const c11 = run(m, { ParamX: 1, ParamY: 1 }); ok(near(center(c11)[0], 190) && near(center(c11)[1], 110) && near(angle(c11), 30, 1e-6), 'canto: soma das bordas + correção do canto');
  const half = run(m, { ParamX: 0.5, ParamY: 0.5 }); ok(near(angle(half), 7.5, 1e-6), 'diagonal no meio da célula: bilinear (30° × 0,25)');
  const edge = run(m, { ParamX: 1, ParamY: 0 }); ok(near(angle(edge), 0, 1e-6) && near(center(edge)[0], 190), 'borda (Y no padrão): só o keyform de X');
  ok(A.gridForm(m, o, X, Y, 0.3, 1) === null, 'valor entre keyforms: nenhuma forma (não grava por engano)');
  X.keysAt = [0.3]; ok(!!A.gridForm(m, o, X, Y, 0.3, 1) && A.pairCombo(o, X, Y).ax.length === 4, '"Criar keyform aqui" acrescenta uma linha na grade sem perder as outras');
  ok(near(angle(run(m, { ParamX: 1, ParamY: 1 })), 30, 1e-6), 'a correção do canto continuou após expandir a grade');
  A.unlink(m, X); ok(!X.link && !Y.link && near(angle(run(m, { ParamX: 1, ParamY: 1 })), 30, 1e-6), 'desvincular não perde dados');
  A.link(m, [Y.id, X.id]); Y.linkAxis = 0; X.linkAxis = 1; ok(A.linked(m, X)[0] === Y, 'trocar eixos (Y vira X) sem perder dados');
  const vv = {}; A.moveLinked(m, vv, X, 0.5); ok(vv.ParamX === 0.5 && vv.ParamY === undefined, 'dois vinculados: controles continuam individuais');
}
// ---------- Copy/Paste Form leva a transformação ----------
{
  const m = model(), o = m.meshes[0], X = E.findParam(m, 'ParamX'), Y = E.findParam(m, 'ParamY');
  E.addKey(o, X, 1).t = { ...E.T0(), x: 30, r: 20 }; const clip = A.copyForms([o], X, 1);
  A.pasteForm(o, Y, 1, A.clipFor(clip, o), { fx: true }); const f = o.keys.ParamY.forms[o.keys.ParamY.at.indexOf(1)];
  ok(near(f.t.x, -30) && near(f.t.r, -20), 'colar espelhado inverte posição X e rotação');
  A.pasteForm(o, Y, -1, A.clipFor(clip, o), { props: ['op'] }); ok(!o.keys.ParamY.forms[0].t, 'colar especial sem "Transformação" não copia a transformação');
}
// ---------- Salvar e carregar (o modelo é salvo como JSON) ----------
{
  const m = model(), o = m.meshes[0], X = E.findParam(m, 'ParamX'), Y = E.findParam(m, 'ParamY');
  E.addKey(o, X, 1).t = { ...E.T0(), x: 10, r: 15, sx: 1.3, ky: 0.2 }; A.link(m, [X.id, Y.id]); A.gridForm(m, o, X, Y, 1, 1).form.t = { ...E.T0(), y: 5 }; o.pivot = [120, 130];
  const back = JSON.parse(JSON.stringify(m)), v = { ParamX: 0.7, ParamY: 0.4 };
  ok(JSON.stringify(Array.from(run(m, v))) === JSON.stringify(Array.from(run(back, v))), 'salvar e recarregar: mesma forma em qualquer valor');
  ok(back.params.find((p) => p.id === 'ParamX').link && back.meshes[0].combo, 'vinculação e grade 2D salvas');
}

// ---------- Copiar parâmetros entre camadas (olho -> olho) com espelho inteligente ----------
{
  const m = E.newModel('t', 400, 400);
  const L = E.newMesh('olho L', 'tx', [50, 100, 110, 100, 50, 140, 110, 140, 80, 120], [0, 1, 4, 1, 3, 4, 3, 2, 4, 2, 0, 4]);
  const Rr = E.newMesh('olho R', 'tx', [280, 100, 380, 100, 280, 160, 380, 160], [0, 1, 2, 1, 3, 2]); // maior e com outra malha
  m.meshes.push(L, Rr);
  m.params.push(E.newParam('ParamEyeLOpen', 'Olho E', 0, 1, 1), E.newParam('ParamEyeROpen', 'Olho D', 0, 1, 1), E.newParam('ParamAngleX', 'X', -30, 30, 0));
  const PL = E.findParam(m, 'ParamEyeLOpen'), PX = E.findParam(m, 'ParamAngleX');
  const f0 = E.addKey(L, PL, 0); for (let i = 0; i < 5; i++) f0.d[i * 2 + 1] = i < 2 ? 20 : 0; // fecha: topo desce 20
  E.addKey(L, PL, 1);
  const fx = E.addKey(L, PX, 30); for (let i = 0; i < 5; i++) fx.d[i * 2] = 10; fx.t = { ...E.T0(), r: 5 }; E.addKey(L, PX, 0);
  const before = JSON.stringify(L.keys);
  const n = A.transferKeys(m, L, Rr, { mirror: true });
  ok(n === 2 && Rr.keys.ParamEyeROpen && !Rr.keys.ParamEyeLOpen, 'espelho: parâmetro L vira R');
  const k = Rr.keys.ParamEyeROpen, top = k.forms[k.at.indexOf(0)];
  ok(near(top.d[1], 20 * 60 / 40, 1e-6) && near(top.d[5], 0, 1e-6), 'malha diferente: topo fecha proporcional ao tamanho (20 → 30)');
  const kx = Rr.keys.ParamAngleX; ok(kx.at.includes(-30) && near(kx.forms[kx.at.indexOf(-30)].d[0], -10 * 100 / 60, 1e-6) && near(kx.forms[kx.at.indexOf(-30)].t.r, -5), 'direção: chave de +30 vai para -30, movimento e giro invertidos');
  ok(JSON.stringify(L.keys) === before, 'origem não muda');
  const S = E.newMesh('cópia', 'tx', [50, 100, 110, 100, 50, 140, 110, 140, 80, 120], [0, 1, 4]); m.meshes.push(S);
  A.transferKeys(m, L, S, { params: ['ParamEyeLOpen'] });
  ok(S.keys.ParamEyeLOpen && !S.keys.ParamAngleX && near(S.keys.ParamEyeLOpen.forms[0].d[1], 20), 'só os parâmetros escolhidos, sem espelho: igual');
  let err = ''; try { const rot = E.newRot('r', 0, 0); A.transferKeys(m, L, rot); } catch (e) { err = e.message; } ok(!!err, 'tipos incompatíveis: avisa em vez de estragar');
}
// ---------- Expressões: partes que ficam com a câmera ----------
{
  const m = E.newModel('t', 100, 100); m.params.push(E.newParam('ParamMouthForm', 'B', -1, 1, 0), E.newParam('ParamBrowLY', 'S', -1, 1, 0));
  const e = X.addExpression(m, 'Feliz', '😊', [{ param: 'ParamMouthForm', v: 1, mode: 'set' }, { param: 'ParamBrowLY', v: 1, mode: 'set' }]); e.track = ['boca'];
  const st = new X.ExpressionState(), P = new Map(m.params.map((p) => [p.id, p])); st.on(e); st.w.get(e.id).w = 1;
  const a = { ParamMouthForm: -0.3, ParamBrowLY: 0 }; st.apply(m, P, a, { live: true }); ok(a.ParamMouthForm === -0.3 && a.ParamBrowLY === 1, 'câmera ligada: boca segue o rosto, sobrancelha segue a expressão');
  const b = { ParamMouthForm: -0.3, ParamBrowLY: 0 }; st.apply(m, P, b, { live: false }); ok(b.ParamMouthForm === 1, 'sem câmera: expressão inteira');
  const c = { ParamMouthForm: 0, ParamBrowLY: 0 }; st.apply(m, P, c, { k: 0.5 }); ok(near(c.ParamBrowLY, 0.5), 'força geral das expressões');
}
// ---------- pivô por peça, Bézier na timeline, malha com Skinning ----------
{
  const m = model(), o = m.meshes[0], X1 = E.findParam(m, 'ParamX'), Y1 = E.findParam(m, 'ParamY'); X1.weight = 0.8;
  E.addKey(o, X1, 1).t = { ...E.T0(), r: 40, sx: 1.3, x: 5 }; E.addKey(o, X1, -1).t = { ...E.T0(), r: -25, kx: 0.2 }; E.addKey(o, Y1, 1).t = { ...E.T0(), r: 15, sy: 0.7, y: -8 };
  A.gridForm(m, o, X1, Y1, 1, 1).t = { ...E.T0(), r: 10, x: 3, sx: 1.1 };
  const at = [{}, { ParamX: 1 }, { ParamX: -1 }, { ParamY: 1 }, { ParamX: 1, ParamY: 1 }], shot = () => at.map((v) => [...run(m, v)]), same = (a, b) => a.every((l, i) => l.every((x, j) => near(x, b[i][j], 1e-6)));
  const a = shot(); E.setPivot(m, o, [110, 190]); ok(same(a, shot()) && o.pivot[0] === 110, 'mudar o pivô não mexe o desenho nos keyforms nem na grade 2D');
  ok(JSON.parse(JSON.stringify(m)).meshes[0].pivot[1] === 190, 'pivô salvo com a peça'); E.setPivot(m, o, null); ok(same(a, shot()) && !o.pivot, 'pivô de volta ao centro: desenho igual');
  const m2 = model(), q = m2.meshes[0]; E.setPivot(m2, q, [100, 100]); E.addKey(q, E.findParam(m2, 'ParamX'), 1).t = { ...E.T0(), r: 90 };
  ok([0.25, 0.5, 1].every((v) => { const p = run(m2, { ParamX: v }); return near(p[0], 100) && near(p[1], 100); }), 'giro em torno do pivô salvo: a junta fica parada no caminho todo');
  const m3 = model(), s = m3.meshes[0], d = structuredClone(s); d.id = 'destino'; m3.meshes.push(d); E.setPivot(m3, s, [100, 100]); E.addKey(s, E.findParam(m3, 'ParamX'), 1).t = { ...E.T0(), r: 30 }; A.transferKeys(m3, s, d);
  const ev = new E.Evaluator(m3), l = ev.run({ ...ev.defaults(), ParamX: 1 }); ok(l[0].pts.every((x, i) => near(x, l[1].pts[i])), 'copiar parâmetros de peça com pivô próprio: mesmo resultado');
}
{
  const l = [[0, 0, 'b', [0.2, 0, 0.3, 1]], [2, 10]]; ok(A.sampleTrack(l, 0) === 0 && A.sampleTrack(l, 2) === 10 && near(A.sampleTrack(l, 1), 7.71, 0.05), 'timeline: curva Bézier própria');
  ok(JSON.stringify(A.motion3Segments(l)) === '[0,0,1,0.4,0,0.6,10,2,10]', 'timeline: alças vão para o motion3');
  const c = []; A.pasteKeys(c, A.copyKeys(l, 0, 2), 1, null, { min: 0, max: 10 }); ok(c[0][2] === 'b' && c[0][3][0] === 0.2 && c[0][3] !== l[0][3], 'copiar e colar keyframes mantém a curva');
  const k = [[0, 0], [2, 1]]; A.setInterp(k, 1, 1, 'b'); ok(k[0][2] === 'b' && k[1].length === 2, 'cursor entre dois keyframes: muda aquele intervalo'); A.setInterp(k, 1, 1, 'l'); ok(k[0].length === 2, 'voltar para linear limpa as alças');
}
{
  const m = model(), o = m.meshes[0]; o.skin = { bones: ['a', 'b'], w: [1, 0, 0.5, 0.5, 0, 1, 0.2, 0.8] }; E.remapMeshForms(o, [{ i: 0 }, { i: 2 }, { tri: [0, 1, 2], w: [0.5, 0.5, 0] }]);
  ok([1, 0, 0, 1, 0.75, 0.25].every((x, i) => near(o.skin.w[i], x)), 'mudar a malha reamostra os pesos do Skinning');
}
console.log(fails ? `\n${fails} falha(s)` : '\nTodos os testes passaram.'); process.exitCode = fails ? 1 : 0;
