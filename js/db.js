// Tiny IndexedDB wrapper. Everything stays on this device.
const DB_NAME = 'tally';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tx')) {
        const s = db.createObjectStore('tx', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function wrap(req) {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}

export async function allTx() {
  const db = await open();
  return wrap(db.transaction('tx').objectStore('tx').getAll());
}
export async function putTx(tx) {
  const db = await open();
  return wrap(db.transaction('tx', 'readwrite').objectStore('tx').put(tx));
}
export async function putManyTx(list) {
  const db = await open();
  const t = db.transaction('tx', 'readwrite');
  const s = t.objectStore('tx');
  for (const x of list) s.put(x);
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); });
}
export async function delTx(id) {
  const db = await open();
  return wrap(db.transaction('tx', 'readwrite').objectStore('tx').delete(id));
}
export async function clearAll() {
  const db = await open();
  const t = db.transaction(['tx', 'kv'], 'readwrite');
  t.objectStore('tx').clear();
  t.objectStore('kv').clear();
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); });
}
export async function getKV(key, fallback) {
  const db = await open();
  const v = await wrap(db.transaction('kv').objectStore('kv').get(key));
  return v === undefined ? fallback : v;
}
export async function setKV(key, value) {
  const db = await open();
  return wrap(db.transaction('kv', 'readwrite').objectStore('kv').put(value, key));
}
