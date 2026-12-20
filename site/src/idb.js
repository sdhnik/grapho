// Мінімальне сховище ключ-значення в IndexedDB: знімок даних для офлайну й черга надсилання з фото.
const DB = 'grapho';
let dbp = null;

function db() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('queue', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  return dbp;
}

function tx(store, mode, fn) {
  return db().then(
    (d) =>
      new Promise((res, rej) => {
        const t = d.transaction(store, mode);
        const out = fn(t.objectStore(store));
        t.oncomplete = () => res(out && 'result' in out ? out.result : out);
        t.onerror = () => rej(t.error);
      })
  );
}

export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const queueAll = () => tx('queue', 'readonly', (s) => s.getAll());
export const queuePut = (item) => tx('queue', 'readwrite', (s) => s.put(item));
export const queueDel = (id) => tx('queue', 'readwrite', (s) => s.delete(id));
