// Histórico de Desfazer/Refazer que continua depois de fechar o app (gaveta 'hist' do IndexedDB).
// Cada etapa é uma lista de pedaços (uma peça, um parâmetro...). Pedaço igual é guardado uma vez só, então uma
// etapa nova ocupa apenas o que mudou, e cada etapa pode ser refeita sozinha: uma gravação perdida não estraga as outras.
import { db } from './db.js';

const SKIP = new Set(['thumb', 'updated']);
export class History {
  constructor(id, { limit = 300, maxChars = 4e7, store = db } = {}) {
    this.id = id; this.limit = limit; this.maxChars = maxChars; this.db = store; this.undo = []; this.redo = []; this.cur = null;
    this.chunks = new Map(); this.sess = Math.random().toString(36).slice(2, 9); this.n = 0; this.saved = new Set(); this.t = 0; this.writing = Promise.resolve();
  }
  chunk(s) { let c = this.chunks.get(s); if (!c) { c = { id: `${this.id}/c/${this.sess}${++this.n}`, s }; this.chunks.set(s, c); } return c; }
  capture(doc, tag = null) {
    const man = {};
    for (const k of Object.keys(doc)) {
      const v = doc[k]; if (SKIP.has(k) || v === undefined) continue;
      man[k] = Array.isArray(v) && v.length && typeof v[0] === 'object' ? v.map((x) => this.chunk(JSON.stringify(x))) : this.chunk(JSON.stringify(v));
    }
    return { id: `${this.id}/e/${this.sess}${++this.n}`, tag, man };
  }
  build(e) { const d = {}; for (const k in e.man) d[k] = Array.isArray(e.man[k]) ? e.man[k].map((c) => JSON.parse(c.s)) : JSON.parse(e.man[k].s); return d; }
  same(a, b) {
    if (!a || !b) return false; const A = Object.keys(a.man), B = Object.keys(b.man); if (A.length !== B.length) return false;
    return A.every((k) => { const x = a.man[k], y = b.man[k]; return Array.isArray(x) ? Array.isArray(y) && x.length === y.length && x.every((c, i) => c === y[i] || c.s === y[i].s) : !Array.isArray(y) && (x === y || x.s === y.s); });
  }
  each(e, fn) { for (const k in e.man) Array.isArray(e.man[k]) ? e.man[k].forEach((c) => fn(c, k)) : fn(e.man[k], k); }
  push(e) { this.undo.push(e); this.redo.length = 0; this.trim(); this.later(); }
  trim() {
    while (this.undo.length > this.limit) this.undo.shift();
    const seen = new Map(); let total = 0, first = 0; // do mais novo para o mais antigo: os antigos saem quando passa do limite de espaço
    for (let i = this.undo.length - 1; i >= 0; i--) { this.each(this.undo[i], (c) => { if (!seen.has(c)) { seen.set(c, 1); total += c.s.length; } }); if (total > this.maxChars && i < this.undo.length - 1) { first = i + 1; break; } }
    if (first) this.undo.splice(0, first);
  }
  later(ms = 500) { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), ms); }
  flush() { clearTimeout(this.t); this.t = 0; return (this.writing = this.writing.then(() => this.write()).catch((e) => console.warn('Histórico não gravado:', e))); }
  async write() {
    if (this.dead) return; const all = [...this.undo, ...this.redo, ...(this.cur ? [this.cur] : [])], live = new Set(), puts = [], now = new Set();
    const pack = (e) => { const man = {}; for (const k in e.man) man[k] = Array.isArray(e.man[k]) ? e.man[k].map((c) => c.id) : e.man[k].id; return { id: e.id, tag: e.tag, man }; };
    for (const e of all) { now.add(e.id); if (!this.saved.has(e.id)) puts.push(pack(e)); this.each(e, (c) => live.add(c)); }
    for (const c of live) { now.add(c.id); if (!this.saved.has(c.id)) puts.push({ id: c.id, s: c.s }); }
    const dels = [...this.saved].filter((id) => !now.has(id));
    puts.push({ id: this.id + '/head', undo: this.undo.map((e) => e.id), redo: this.redo.map((e) => e.id), cur: this.cur?.id || null, t: Date.now() });
    await this.db.batch('hist', puts, dels); this.saved = now; // uma transação só: ou grava a etapa inteira ou nada
    const keep = new Set(); for (const e of [...this.undo, ...this.redo, ...(this.cur ? [this.cur] : [])]) this.each(e, (c) => keep.add(c)); // de novo: podem ter entrado etapas durante a gravação
    for (const [s, c] of this.chunks) if (!keep.has(c)) this.chunks.delete(s);
  }
  async load() {
    let rows; try { rows = await this.db.range('hist', this.id + '/'); } catch (e) { console.warn(e); return this; }
    const by = new Map(rows.map((r) => [r.id, r])), head = by.get(this.id + '/head'); this.saved = new Set(rows.map((r) => r.id)); this.saved.delete(this.id + '/head'); if (!head) return this;
    const open = (id) => {
      const r = by.get(id); if (!r?.man) return null; const man = {};
      const get = (cid) => { const c = by.get(cid); if (!c || typeof c.s !== 'string') throw 0; let k = this.chunks.get(c.s); if (!k) { k = { id: cid, s: c.s }; this.chunks.set(c.s, k); } return k; };
      try { for (const k in r.man) man[k] = Array.isArray(r.man[k]) ? r.man[k].map(get) : get(r.man[k]); } catch { return null; } return { id, tag: r.tag, man };
    };
    // etapa estragada: guarda só as que continuam ligadas ao estado atual
    const near = (ids) => { const out = []; for (let i = ids.length - 1; i >= 0; i--) { const e = open(ids[i]); if (!e) break; out.unshift(e); } return out; };
    this.undo = near(head.undo || []); this.redo = near(head.redo || []); this.savedCur = head.cur && open(head.cur); this.savedAt = head.t || 0; return this;
  }
  static drop(id, store = db) { return store.delRange('hist', id + '/'); }
}
