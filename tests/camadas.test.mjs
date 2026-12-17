// Isolamento de expressões, aparências, opacidade por parâmetro e histórico gravado.
import { newModel, newMesh, newWarp, addKey, Evaluator, setOpacityKey, dropParam, findParam } from '../js/rig/engine.js';
import { applyOver, commit, diffModel, mixLists, texturesOf } from '../js/rig/override.js';
import { addExpression, duplicateExpression } from '../js/rig/expressions.js';
import { History } from '../js/history.js';
let bad = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FALHA ') + n); if (!c) bad++; }, js = JSON.stringify, near = (a, b) => Math.abs(a - b) < 1e-6;
const quad = (x) => [x, 0, x + 10, 0, x + 10, 10, x, 10], T = [0, 1, 2, 0, 2, 3], uv = [0, 0, 1, 0, 1, 1, 0, 1];
const make = () => { const m = newModel('t', 100, 100); m.looks = []; m.meshes = ['a', 'b', 'c'].map((n, i) => ({ ...newMesh(n, 't' + n, quad(i * 20), T, { uv }), id: n, z: i * 10 })); return m; };

{ // expressão: tudo o que muda fica só nela
  const m = make(), e = addExpression(m, 'Surpresa'), f = addExpression(m, 'Outra'), before = js(m.meshes), w = structuredClone(m);
  const [a, b] = w.meshes; a.opacity = 0.3; a.z = 99; b.visible = false; addKey(a, findParam(w, e.param), 1).d[0] = 7; addKey(a, findParam(w, 'ParamAngleX'), 30).d[1] = 4;
  w.meshes = w.meshes.filter((x) => x.id !== 'c'); w.meshes.push({ ...structuredClone(a), id: 'd', tex: 'novo' });
  const d = commit(m, w, 'exp', e.id), ed = d.expressions[0], strip = (l) => js(l.map((x) => ({ ...x, keys: Object.fromEntries(Object.entries(x.keys).filter(([k]) => k !== e.param)) })));
  ok('personagem original intacta', js(m.meshes) === before && strip(d.meshes) === before);
  ok('outra expressão intacta', js(d.expressions[1]) === js(f));
  ok('reabrir a expressão devolve a edição inteira', js(applyOver(d, ed.over).meshes.map((x) => [x.id, x.opacity, x.z, x.visible, x.keys])) === js(w.meshes.map((x) => [x.id, x.opacity, x.z, x.visible, x.keys])));
  ok('fechar sem mudar não altera nada', js(commit(d, structuredClone(applyOver(d, ed.over)), 'exp', e.id)) === js(d));
  ok('imagem usada só na expressão é mantida', texturesOf(d).has('novo'));
  const c = duplicateExpression(d, ed); ok('duplicar leva as mudanças', js(c.over.meshes.del) === '["c"]' && !js(c.over).includes('"' + e.param + '"'));
  // mistura suave
  const B = new Evaluator(d), E = new Evaluator(applyOver(d, ed.over)), v = B.defaults(), run = (k) => { const x = { ...v, [e.param]: k }, l = B.run(x); return mixLists(l, l, E.run(x), k); }, op = (l, id) => l.find((x) => x.mesh.id === id)?.op ?? 0;
  ok('mistura 0 = original', js(run(0).map((x) => x.mesh.id)) === '["a","b","c"]' && op(run(0), 'a') === 1);
  ok('mistura 50%', near(op(run(0.5), 'a'), 0.65) && near(op(run(0.5), 'c'), 0.5) && near(op(run(0.5), 'd'), 0.15));
  ok('mistura 100% = expressão', near(op(run(1), 'a'), 0.3) && op(run(1), 'b') === 0 && op(run(1), 'c') === 0 && near(run(1).find((x) => x.mesh.id === 'a').pts[0], 7));
}
{ // malha trocada dentro da expressão e, depois, a personagem mudou
  const m = make(), e = addExpression(m, 'X'), w = structuredClone(m); w.meshes[0].verts.push(5, 5); w.meshes[0].uv = [...uv, 0.5, 0.5]; addKey(w.meshes[1], findParam(w, 'ParamAngleX'), 30).d[0] = 3;
  const d = commit(m, w, 'exp', e.id), o = d.expressions[0].over; ok('malha nova só na expressão', d.meshes[0].verts.length === 8 && applyOver(d, o).meshes[0].verts.length === 10);
  d.meshes[1].verts.push(1, 1); ok('forma incompatível é ignorada, sem quebrar', !applyOver(d, o).meshes[1].keys.ParamAngleX);
  ok('sem mudança não há registro', diffModel(m, structuredClone(m)) === null);
}
{ // aparência
  const m = make(); m.looks.push({ id: 'l', name: 'Sem chifres' }); const w = structuredClone(m); w.meshes[2].visible = false; const d = commit(m, w, 'look', 'l');
  ok('aparência guarda só a diferença', js(d.looks[0].over) === '{"meshes":{"set":{"c":{"set":{"visible":false}}}}}' && d.meshes[2].visible);
}
{ // opacidade
  const m = make(), a = m.meshes[0], at = (x) => { const ev = new Evaluator(m); return ev.run({ ...ev.defaults(), ParamAngleX: x }).find((q) => q.mesh.id === 'a').op; };
  setOpacityKey(a, 'ParamAngleX', 30, 1); setOpacityKey(a, 'ParamAngleX', 0, 0); setOpacityKey(a, 'ParamAngleX', 15, 0.5);
  ok('opacidade por parâmetro 0/50/100', near(at(0), 0) && near(at(15), 0.5) && near(at(30), 1) && at(7) > 0 && at(7) < 0.5 && near(at(-30), 0));
  a.opacity = 0.5; ok('global multiplica', near(at(30), 0.5) && near(at(15), 0.25));
  const d = { ...newWarp('w', { x: 0, y: 0, w: 10, h: 10 }), opacity: 0.5 }; m.deformers.push(d); a.parent = d.id; ok('opacidade do deformador vale para as peças dele', near(at(30), 0.25));
  dropParam(m, 'ParamAngleX'); ok('apagar o parâmetro solta a opacidade', !a.opk.ParamAngleX);
}
{ // histórico gravado
  const M = new Map(), st = { batch: async (_, p, d) => { for (const x of p) M.set(x.id, structuredClone(x)); for (const i of d) M.delete(i); }, range: async (_, p) => [...M.values()].filter((x) => x.id.startsWith(p)) };
  let doc = make(); doc.id = 'A'; const H = new History('A', { store: st }); H.cur = H.capture(doc); const states = [];
  for (let i = 0; i < 20; i++) { states.push(js(H.build(H.cur))); H.push({ ...H.cur, id: H.cur.id + 's' }); doc = structuredClone(doc); doc.meshes[0].opacity = i / 20; H.cur = H.capture(doc, { kind: 'exp', id: 'e' }); }
  await H.flush(); const bytes = [...M.values()].reduce((t, x) => t + js(x).length, 0);
  const G = await new History('A', { store: st }).load(); ok('reabrir traz as 20 etapas', G.undo.length === 20 && G.undo.every((e, i) => js(G.build(e)) === states[i]));
  ok('guarda só o que muda', bytes < js(doc).length * 20 * 0.5); G.redo.push(G.undo.pop()); await G.flush();
  const K = await new History('A', { store: st }).load(); ok('refazer também é gravado', K.undo.length === 19 && K.redo.length === 1);
  ok('personagens não se misturam', (await new History('B', { store: st }).load()).undo.length === 0);
  K.push(K.capture(doc)); ok('mudança nova descarta só o refazer', K.undo.length === 20 && K.redo.length === 0);
  M.delete(G.undo[5].id); const Z = await new History('A', { store: st }).load(); ok('etapa estragada não derruba as mais novas', Z.undo.length === 13);
  for (let i = 0; i < 400; i++) K.push(K.capture(doc)); ok('limite de etapas', K.undo.length === 300);
}
console.log(bad ? `\n${bad} FALHAS` : '\nTodos os testes passaram.'); process.exit(bad ? 1 : 0);
