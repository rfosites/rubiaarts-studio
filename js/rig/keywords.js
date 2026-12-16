// Biblioteca central de palavras-chave: diz que tipo de objeto um nome descreve (laço, capa, cauda...)
// e qual física combina com ele. É a ÚNICA lista de palavras do app: o rig automático, a criação de
// parâmetros e a ajuda leem daqui. A artista pode acrescentar tipos e palavras (fica salvo no tablet)
// e importar ou exportar a biblioteca como .json.

// Física: chain = elos, len = comprimento, mobility = quanto continua balançando, delay = atraso,
// accel = força da reação, gravity = peso, swing = tamanho do balanço (escala da saída).
const P = (chain, len, mobility, delay, accel, gravity, swing = 1) => ({ chain, len, mobility, delay, accel, gravity, swing });
export const BASE = [
  { id: 'laco', name: 'Laço', group: 'Acessórios', words: ['laço', 'laco', 'bow', 'lacinho'], phys: P(2, 35, 0.97, 0.9, 1.8, 0.9, 0.8) },
  { id: 'fita', name: 'Fita', group: 'Acessórios', words: ['fita', 'ribbon'], phys: P(3, 40, 0.97, 0.8, 1.6, 1) },
  { id: 'gravata', name: 'Gravata', group: 'Roupas', words: ['gravata', 'tie', 'necktie'], phys: P(2, 50, 0.93, 0.8, 1.2, 1, 0.6) },
  { id: 'brinco', name: 'Brinco', group: 'Acessórios', words: ['brinco', 'earring'], phys: P(2, 20, 0.98, 0.95, 2.2, 1.2, 0.9) },
  { id: 'colar', name: 'Colar', group: 'Acessórios', words: ['colar', 'necklace', 'corrente', 'chain'], phys: P(3, 30, 0.9, 0.8, 1, 1.2, 0.5) },
  { id: 'pingente', name: 'Pingente', group: 'Acessórios', words: ['pingente', 'pendant', 'medalha', 'charm'], phys: P(2, 25, 0.97, 0.9, 1.8, 1.2, 0.8) },
  { id: 'pulseira', name: 'Pulseira', group: 'Acessórios', words: ['pulseira', 'bracelet'], phys: P(1, 15, 0.9, 0.9, 1, 1, 0.3) },
  { id: 'cabelo', name: 'Cabelo', group: 'Cabelo', words: ['cabelo', 'hair', 'fio', 'fios'], phys: P(3, 70, 0.95, 0.85, 1.4, 1) },
  { id: 'franja', name: 'Franja', group: 'Cabelo', words: ['franja', 'bangs', 'fringe'], phys: P(2, 60, 0.95, 0.9, 1.5, 1) },
  { id: 'mecha', name: 'Mecha', group: 'Cabelo', words: ['mecha', 'strand', 'lock'], phys: P(3, 60, 0.96, 0.85, 1.4, 1) },
  { id: 'rabo', name: 'Rabo de cavalo', group: 'Cabelo', words: ['rabo de cavalo', 'ponytail', 'rabo', 'chiquinha', 'twintail'], phys: P(4, 70, 0.97, 0.75, 1.2, 1) },
  { id: 'tranca', name: 'Trança', group: 'Cabelo', words: ['trança', 'tranca', 'braid'], phys: P(4, 60, 0.95, 0.75, 1.1, 1.1) },
  { id: 'roupa', name: 'Roupa', group: 'Roupas', words: ['roupa', 'clothing', 'clothes', 'blusa', 'camisa', 'shirt'], phys: P(2, 80, 0.88, 0.7, 0.8, 1, 0.5) },
  { id: 'capa', name: 'Capa', group: 'Roupas', words: ['capa', 'cape', 'manto', 'cloak'], phys: P(3, 120, 0.9, 0.6, 0.8, 1, 1) },
  { id: 'casaco', name: 'Casaco', group: 'Roupas', words: ['casaco', 'coat', 'jaqueta', 'jacket'], phys: P(2, 90, 0.88, 0.7, 0.8, 1, 0.5) },
  { id: 'vestido', name: 'Vestido', group: 'Roupas', words: ['vestido', 'dress'], phys: P(2, 100, 0.9, 0.65, 0.9, 1, 0.7) },
  { id: 'saia', name: 'Saia', group: 'Roupas', words: ['saia', 'skirt'], phys: P(2, 90, 0.9, 0.65, 1, 1, 0.8) },
  { id: 'manga', name: 'Manga', group: 'Roupas', words: ['manga', 'sleeve'], phys: P(2, 60, 0.9, 0.7, 1, 1, 0.6) },
  { id: 'cachecol', name: 'Cachecol', group: 'Roupas', words: ['cachecol', 'scarf', 'lenço', 'lenco'], phys: P(3, 70, 0.93, 0.75, 1.2, 1) },
  { id: 'olho', name: 'Olho', group: 'Rosto', words: ['olho', 'eye', 'cílio', 'cilio', 'lash', 'pálpebra', 'palpebra', 'eyelid', 'branco', 'sclera'] },
  { id: 'iris', name: 'Íris', group: 'Rosto', words: ['íris', 'iris', 'pupila', 'pupil', 'eyeball', 'brilho', 'highlight'] },
  { id: 'sobrancelha', name: 'Sobrancelha', group: 'Rosto', words: ['sobrancelha', 'eyebrow', 'brow'] },
  { id: 'boca', name: 'Boca', group: 'Rosto', words: ['boca', 'mouth', 'lábio', 'labio', 'lip', 'dente', 'teeth'] },
  { id: 'lingua', name: 'Língua', group: 'Rosto', words: ['língua', 'lingua', 'tongue'] },
  { id: 'bochecha', name: 'Bochecha', group: 'Rosto', words: ['bochecha', 'cheek', 'corado', 'blush', 'rubor'] },
  { id: 'nariz', name: 'Nariz', group: 'Rosto', words: ['nariz', 'nose'] },
  { id: 'rosto', name: 'Rosto', group: 'Rosto', words: ['rosto', 'face', 'cabeça', 'cabeca', 'head', 'pele', 'skin'] },
  { id: 'orelha', name: 'Orelha', group: 'Rosto', words: ['orelha', 'ear', 'ears', 'orelhinha'], phys: P(1, 40, 0.9, 0.95, 1, 0.6, 0.7) },
  { id: 'cauda', name: 'Cauda', group: 'Outros', words: ['cauda', 'tail', 'rabinho'], phys: P(4, 60, 0.97, 0.7, 1, 0.8) },
  { id: 'asa', name: 'Asa', group: 'Outros', words: ['asa', 'wing', 'asas', 'wings'], phys: P(2, 90, 0.92, 0.7, 0.9, 0.5, 0.6) },
  { id: 'chifre', name: 'Chifre', group: 'Outros', words: ['chifre', 'horn', 'chifres', 'horns'], phys: P(1, 30, 0.8, 0.95, 0.5, 0.3, 0.2) },
  { id: 'oculos', name: 'Óculos', group: 'Outros', words: ['óculos', 'oculos', 'glasses'] },
  { id: 'chapeu', name: 'Chapéu', group: 'Outros', words: ['chapéu', 'chapeu', 'hat', 'boné', 'bone', 'cap', 'tiara', 'coroa', 'crown'], phys: P(1, 40, 0.85, 0.9, 0.6, 0.5, 0.3) },
  { id: 'mascara', name: 'Máscara', group: 'Outros', words: ['máscara', 'mascara', 'mask'] },
  { id: 'corpo', name: 'Corpo', group: 'Corpo', words: ['corpo', 'body', 'torso', 'pescoço', 'pescoco', 'neck', 'braço', 'braco', 'arm', 'mão', 'mao', 'hand', 'perna', 'leg'] },
  { id: 'acessorio', name: 'Acessório', group: 'Outros', words: ['acessório', 'acessorio', 'accessory', 'objeto', 'object', 'enfeite'], phys: P(2, 40, 0.96, 0.85, 1.4, 1, 0.8) },
];
const KEY = 'ra-rig-keywords';
export const fold = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_\-.]+/g, ' ');

// Biblioteca atual = base + o que a artista mudou ou criou (salvo no tablet).
export function library() {
  let mine = []; try { mine = JSON.parse(localStorage.getItem(KEY)) || []; } catch { mine = []; }
  const out = BASE.map((b) => ({ ...b, words: [...b.words] }));
  for (const m of mine) { const i = out.findIndex((b) => b.id === m.id); if (m.deleted) { if (i >= 0) out.splice(i, 1); continue; } if (i >= 0) out[i] = { ...out[i], ...m, words: [...new Set([...(m.words || out[i].words)])] }; else out.push({ group: 'Meus', ...m }); }
  return out;
}
function saveMine(list) { localStorage.setItem(KEY, JSON.stringify(list)); }
function mine() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
// Cria ou altera um tipo. t: { id?, name, words: [], group?, phys? }
export function putType(t) { const l = mine().filter((x) => x.id !== t.id), id = t.id || 'meu-' + fold(t.name).replace(/\s+/g, '-') + '-' + Date.now().toString(36).slice(-4); l.push({ ...t, id, deleted: false }); saveMine(l); return id; }
export function deleteType(id) { const l = mine().filter((x) => x.id !== id); if (BASE.some((b) => b.id === id)) l.push({ id, deleted: true }); saveMine(l); }
export function resetLibrary() { localStorage.removeItem(KEY); }
export const exportLibrary = () => new Blob([JSON.stringify({ format: 'rubiaarts-palavras', types: library() }, null, 2)], { type: 'application/json' });
export function importLibrary(text) {
  const j = JSON.parse(text), types = j.types || j; if (!Array.isArray(types)) throw new Error('Arquivo de palavras-chave inválido.');
  const l = mine().filter((x) => !types.some((t) => t.id === x.id));
  for (const t of types) if (t.id && t.name && Array.isArray(t.words)) l.push({ id: t.id, name: t.name, group: t.group || 'Meus', words: t.words.map(String), phys: t.phys });
  saveMine(l); return types.length;
}

// Tipos que um texto descreve, do mais específico (palavra mais longa) ao mais geral.
export function typesOf(text, lib = library()) {
  const t = ' ' + fold(text).replace(/[^a-z0-9 ]+/g, ' ') + ' ', hits = [];
  for (const k of lib) { let best = 0; for (const w of k.words) { const f = fold(w); if (f && t.includes(' ' + f + ' ') && f.length > best) best = f.length; else if (f.length >= 4 && t.includes(' ' + f) && f.length > best) best = f.length - 0.5; } if (best) hits.push([best, k]); }
  return hits.sort((a, b) => b[0] - a[0]).map((h) => h[1]);
}
export const typeOf = (text, lib) => typesOf(text, lib)[0] || null;

// Peças do modelo que combinam com um nome e/ou palavras extras. Devolve [{ mesh, score, why }]:
// score 2 = o nome da peça contém o nome do parâmetro; 1 = mesmo tipo de objeto.
export function findObjects(model, name, extra = [], lib = library()) {
  const types = new Set([...typesOf(name, lib), ...extra.flatMap((w) => typesOf(w, lib))].map((k) => k.id)), nm = fold(name).trim(), words = extra.map(fold).filter(Boolean);
  const partName = (id) => { const out = []; let p = model.parts.find((q) => q.id === id), g = 0; while (p && g++ < 20) { out.push(p.name); p = model.parts.find((q) => q.id === p.parent); } return out.join(' '); };
  const out = [];
  for (const m of model.meshes) {
    const txt = fold(m.name + ' ' + partName(m.part)), mt = typesOf(m.name + ' ' + partName(m.part), lib).map((k) => k.id);
    if (nm && txt.includes(nm)) out.push({ mesh: m, score: 2, why: 'mesmo nome' });
    else if (words.some((w) => txt.includes(w))) out.push({ mesh: m, score: 2, why: 'palavra-chave' });
    else if (mt.some((id) => types.has(id))) out.push({ mesh: m, score: 1, why: 'mesmo tipo' });
  }
  return out.sort((a, b) => b.score - a.score);
}
// Lado de uma peça em relação ao centro do modelo (da tela: esquerda / direita).
export function sideOf(model, mesh) { let s = 0; for (let i = 0; i < mesh.verts.length; i += 2) s += mesh.verts[i]; const cx = s / (mesh.verts.length / 2 || 1); return Math.abs(cx - model.w / 2) < model.w * 0.04 ? 'centro' : cx < model.w / 2 ? 'esquerda da tela' : 'direita da tela'; }

// Perfis de física salvos pela artista (para usar em outras personagens).
const PKEY = 'ra-rig-physprofiles';
export function profiles() { let l = []; try { l = JSON.parse(localStorage.getItem(PKEY)) || []; } catch { l = []; } return [...library().filter((k) => k.phys).map((k) => ({ id: 'tipo:' + k.id, name: 'Física de ' + k.name.toLowerCase(), phys: k.phys, base: true })), ...l]; }
export function saveProfile(name, phys) { let l = []; try { l = JSON.parse(localStorage.getItem(PKEY)) || []; } catch { l = []; } const p = { id: 'perfil-' + Date.now().toString(36), name, phys: { ...phys } }; l.push(p); localStorage.setItem(PKEY, JSON.stringify(l)); return p; }
export function deleteProfile(id) { let l = []; try { l = JSON.parse(localStorage.getItem(PKEY)) || []; } catch { l = []; } localStorage.setItem(PKEY, JSON.stringify(l.filter((p) => p.id !== id))); }
