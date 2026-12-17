// Pacote para levar o modelo ao Cubism Editor / VTube Studio.
// O .moc3 é um formato binário fechado da Live2D: só o Cubism Editor gera. Por isso este pacote leva tudo
// que é aberto e documentado (.physics3.json, .cdi3.json, .exp3.json, .motion3.json, .model3.json),
// as imagens e um PSD com as camadas nomeadas, para montar o .moc3 no Cubism Editor sem refazer o resto.
import { db } from '../db.js';
import { texKey, exp3 } from './store.js';

const safe = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'item';
const r3 = (v) => Math.round(v * 1000) / 1000;

// Física: cada grupo vira um "PhysicsSetting" (pêndulo com N pontos), como no Cubism.
export function physics3(m) {
  const groups = (m.physics || []).filter((g) => g.on !== false && g.outputs?.length);
  const settings = groups.map((g, i) => {
    const n = Math.max(1, g.chain || 1), len = g.len || 10, id = 'PhysicsSetting' + (i + 1);
    return {
      Id: id,
      Input: (g.inputs || []).map((x) => ({ Source: { Target: 'Parameter', Id: x.param }, Weight: r3(Math.min(100, Math.abs(x.w ?? 1) * 100)), Type: x.kind === 'angle' ? 'Angle' : 'X', Reflect: (x.w ?? 1) < 0 })),
      Output: g.outputs.map((o) => ({ Destination: { Target: 'Parameter', Id: o.param }, VertexIndex: Math.min(n, Math.max(1, o.seg || n)), Scale: r3(o.scale ?? 1), Weight: r3(Math.min(100, (o.w ?? 1) * 100)), Type: 'Angle', Reflect: false })),
      Vertices: Array.from({ length: n + 1 }, (_, k) => ({ Position: { X: 0, Y: r3(k * len) }, Mobility: r3(k ? g.mobility ?? 0.95 : 1), Delay: r3(k ? g.delay ?? 0.9 : 1), Acceleration: r3(k ? g.accel ?? 1.5 : 1), Radius: k ? r3(len) : 0 })),
      Normalization: { Position: { Minimum: -10, Default: 0, Maximum: 10 }, Angle: { Minimum: -10, Default: 0, Maximum: 10 } },
      _name: g.name,
    };
  });
  return {
    Version: 3,
    Meta: {
      PhysicsSettingCount: settings.length, TotalInputCount: settings.reduce((t, s) => t + s.Input.length, 0), TotalOutputCount: settings.reduce((t, s) => t + s.Output.length, 0),
      VertexCount: settings.reduce((t, s) => t + s.Vertices.length, 0), EffectiveForces: { Gravity: { X: 0, Y: -1 }, Wind: { X: 0, Y: 0 } },
      PhysicsDictionary: settings.map((s) => ({ Id: s.Id, Name: s._name })),
    },
    PhysicsSettings: settings.map(({ _name, ...s }) => s),
  };
}

// Nomes de parâmetros, grupos e partes (o que o VTube Studio mostra nas listas).
export function cdi3(m) {
  const groups = [...new Set(m.params.map((p) => p.group || 'meus'))];
  const gid = (g) => 'ParamGroup' + safe(g);
  return {
    Version: 3,
    Parameters: m.params.map((p) => ({ Id: p.id, GroupId: gid(p.group || 'meus'), Name: p.name })),
    ParameterGroups: groups.map((g) => ({ Id: gid(g), GroupId: '', Name: g })),
    Parts: (m.parts || []).map((p) => ({ Id: 'Part' + safe(p.id), Name: p.name })),
  };
}

// .model3.json pronto para quando o .moc3 existir (mesmo nome de arquivo). Liga física, expressões, movimentos,
// piscar e boca. As texturas finais são as que o Cubism Editor gerar junto com o .moc3.
export function model3(m, base, exps, mots, hasPhys) {
  const has = (id) => m.params.some((p) => p.id === id);
  return {
    Version: 3,
    FileReferences: {
      Moc: base + '.moc3', Textures: [base + '.2048/texture_00.png'], DisplayInfo: base + '.cdi3.json', ...(hasPhys ? { Physics: base + '.physics3.json' } : {}),
      Expressions: exps.map(([name, file]) => ({ Name: name, File: file })),
      Motions: mots.length ? { Idle: mots.map((file) => ({ File: file })) } : {},
    },
    Groups: [
      { Target: 'Parameter', Name: 'EyeBlink', Ids: ['ParamEyeLOpen', 'ParamEyeROpen'].filter(has) },
      { Target: 'Parameter', Name: 'LipSync', Ids: ['ParamMouthOpenY'].filter(has) },
    ],
    HitAreas: m.meshes.filter((x) => x.hit?.name).map((x) => ({ Id: 'HitArea' + safe(x.hit.name), Name: x.hit.name })),
  };
}

// PSD com uma camada por peça (nome da peça, na posição de repouso), de trás para frente.
async function psd(m) {
  if (!window.agPsd) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/ag-psd.js'; s.onload = ok; s.onerror = () => no(new Error('Não consegui carregar o leitor de PSD.')); document.head.append(s); });
  const children = [], used = new Map();
  for (const x of [...m.meshes].sort((a, b) => a.z - b.z)) {
    const t = m.textures.find((q) => q.id === x.tex), r = t && (await db.get('media', texKey(m.id, t.id))); if (!r) continue;
    const bmp = await createImageBitmap(r.blob), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(t.w)); c.height = Math.max(1, Math.round(t.h)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    let name = x.name, k = 2; while (used.has(name)) name = x.name + ' ' + k++; used.set(name, 1);
    children.push({ name, left: Math.round(t.x), top: Math.round(t.y), canvas: c, hidden: x.visible === false, opacity: x.opacity ?? 1 });
  }
  return new Uint8Array(window.agPsd.writePsd({ width: Math.round(m.w), height: Math.round(m.h), children }, { generateThumbnail: false }));
}

const README = (m, base, info) => `Kemono Studio -> Cubism Editor / VTube Studio
Modelo: ${m.name}

O QUE ESTE PACOTE TEM (formatos abertos, gerados de verdade):
- ${base}.physics3.json  física (${info.phys} grupo(s)): pêndulos com entradas e saídas nos mesmos IDs de parâmetro
- ${base}.cdi3.json      nomes de ${m.params.length} parâmetro(s), grupos e partes
- expressions/*.exp3.json  ${info.exps} expressão(ões) (Overwrite/Add/Multiply como no Live2D)
- motions/*.motion3.json   ${info.mots} movimento(s) gravado(s)
- ${base}.model3.json    liga tudo isso a "${base}.moc3"
- ${base}.psd            uma camada por peça, nome da peça, na posição de repouso
- textures/*.png         as imagens originais de cada peça
- icon.png               ícone para o VTube Studio

O QUE NÃO DÁ PARA CONVERTER (limitação real, não erro):
- Na física: rigidez, massa, ângulo máximo e barreiras só existem no Kemono Studio; o .physics3.json leva o resto.
- O arquivo .moc3 (malhas, deformadores e keyforms) é um formato binário fechado da Live2D Inc.
  Só o Cubism Editor gera .moc3. Renomear outro arquivo para .moc3 NÃO funciona e o VTube Studio recusa.
- Malhas, grades de curva, rotações e chaves de forma do Kemono Studio não entram no .moc3:
  precisam ser refeitas no Cubism Editor (use o PSD e os mesmos IDs de parâmetro).
${[...m.expressions, ...(m.looks || [])].some((x) => x.over) ? `- Mudanças de camada, ordem, opacidade ou imagem dentro de: ${[...m.expressions, ...(m.looks || [])].filter((x) => x.over).map((x) => x.name).join(', ')}.
  O .exp3.json só muda parâmetros; no projeto do Kemono Studio elas continuam inteiras.
` : ''}- Transformação por keyform, "colar"/glue, skinning, cores Multiply/Screen e grades 2D:
  o Cubism Editor tem recursos parecidos, mas a montagem é manual.

COMO USAR NO VTUBE STUDIO:
1. Abra ${base}.psd no Cubism Editor (Arquivo > Abrir). As camadas viram ArtMeshes com o mesmo nome.
2. Crie os parâmetros com os IDs do ${base}.cdi3.json (os IDs padrão como ParamAngleX já existem).
3. Faça as malhas e chaves, exporte "${base}.moc3" e a textura (Exportar para moc3).
4. Coloque o .moc3 e a pasta de textura ao lado deste ${base}.model3.json (substitua os nomes, se precisar).
5. Copie a pasta inteira para VTube Studio/Live2DModels. Física, expressões e movimentos já vêm ligados.
`;

// Monta o .zip. motion3: função do editor que converte um movimento gravado em .motion3.json.
export async function exportCubism(m, motion3) {
  const { zipSync, strToU8 } = await import('../../vendor/fflate.js'), base = safe(m.name), files = {}, J = (o) => strToU8(JSON.stringify(o, null, 2));
  const exps = [], mots = [], names = new Set();
  const uniq = (n) => { let s = n, k = 2; while (names.has(s)) s = n + '_' + k++; names.add(s); return s; };
  for (const e of m.expressions) { const f = `expressions/${uniq(safe(e.name))}.exp3.json`; files[f] = J(exp3(m, e)); exps.push([e.name, f]); }
  for (const x of m.motions || []) { if (!x.tracks || !Object.keys(x.tracks).length) continue; const f = `motions/${uniq(safe(x.name || 'movimento'))}.motion3.json`; files[f] = J(motion3(x)); mots.push(f); }
  const ph = physics3(m); if (ph.PhysicsSettings.length) files[base + '.physics3.json'] = J(ph);
  files[base + '.cdi3.json'] = J(cdi3(m));
  files[base + '.model3.json'] = J(model3(m, base, exps, mots, !!ph.PhysicsSettings.length));
  for (const t of m.textures) { const r = await db.get('media', texKey(m.id, t.id)); if (r) files[`textures/${safe(t.name || t.id)}_${t.id}.png`] = new Uint8Array(await r.blob.arrayBuffer()); }
  if (m.thumb?.startsWith('data:image/png')) files['icon.png'] = Uint8Array.from(atob(m.thumb.split(',')[1]), (c) => c.charCodeAt(0));
  try { files[base + '.psd'] = await psd(m); } catch (e) { console.warn(e); files['PSD-FALHOU.txt'] = strToU8('Não consegui gerar o PSD: ' + e.message); }
  files['LEIA-ME.txt'] = strToU8(README(m, base, { phys: ph.PhysicsSettings.length, exps: exps.length, mots: mots.length }));
  return { blob: new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), files: Object.keys(files) };
}
// Checagem dos JSON gerados (usada nos testes): campos obrigatórios e contagens batendo.
export function validateCubism(m) {
  const ph = physics3(m), c = cdi3(m), out = [];
  if (ph.Meta.PhysicsSettingCount !== ph.PhysicsSettings.length) out.push('contagem de física');
  if (ph.Meta.TotalInputCount !== ph.PhysicsSettings.reduce((t, s) => t + s.Input.length, 0)) out.push('entradas');
  for (const s of ph.PhysicsSettings) { if (s.Vertices.length < 2) out.push(s.Id + ': poucos pontos'); for (const o of s.Output) if (o.VertexIndex >= s.Vertices.length) out.push(s.Id + ': ponto de saída'); }
  for (const p of c.Parameters) if (!c.ParameterGroups.some((g) => g.Id === p.GroupId)) out.push('grupo de ' + p.Id);
  return out;
}
