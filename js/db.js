// Armazenamento local (IndexedDB): personagens, modelos Live2D e vídeos gravados.
const DB_NAME = 'vtuber-estudio';
const DB_VER = 3;
const STORES = ['avatars', 'videos', 'works', 'cells', 'projects', 'media', 'hist'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); dbPromise = null; }; resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  put: (store, value) => tx(store, 'readwrite', (s) => s.put(value)),
  putAll: async (map, dels = {}) => { // grava (e apaga) em várias gavetas numa transação só: ou vai tudo, ou nada
    const d = await open(), t = d.transaction([...new Set([...Object.keys(map), ...Object.keys(dels)])], 'readwrite');
    for (const [s, l] of Object.entries(dels)) for (const id of l) t.objectStore(s).delete(id);
    for (const [s, l] of Object.entries(map)) for (const v of l) t.objectStore(s).put(v);
    await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  },
  keys: (store) => tx(store, 'readonly', (s) => s.getAllKeys()),
  range: (store, prefix) => tx(store, 'readonly', (s) => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
  delRange: (store, prefix) => tx(store, 'readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
  batch: (store, puts, dels) => tx(store, 'readwrite', (s) => { for (const v of puts) s.put(v); for (const id of dels) s.delete(id); }),
  del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
};

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Pede ao navegador para não apagar os dados quando o tablet ficar sem espaço.
export async function persistStorage() {
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
}
