// Base locale (IndexedDB), partagée par l'arrière-plan, le popup et le tableau de bord.
(() => {
  const V = (globalThis.Vigie ??= {});
  let opening;
  const open = () => (opening ??= new Promise((ok, ko) => {
    const r = indexedDB.open('vigie', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('listings', { keyPath: 'key' }).createIndex('zip', 'zip');
      r.result.createObjectStore('sales', { keyPath: 'insee' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opening = null; ko(r.error); };
  }));
  const p = (req) => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
  const on = async (store, mode, fn) => p(fn((await open()).transaction(store, mode).objectStore(store)));

  V.store = {
    get: (key) => on('listings', 'readonly', (s) => s.get(key)),
    all: () => on('listings', 'readonly', (s) => s.getAll()),
    byZip: (zip) => on('listings', 'readonly', (s) => s.index('zip').getAll(zip)),
    put: (l) => on('listings', 'readwrite', (s) => s.put(l)),
    del: (key) => on('listings', 'readwrite', (s) => s.delete(key)),
    sales: (insee) => on('sales', 'readonly', (s) => s.get(insee)),
    putSales: (r) => on('sales', 'readwrite', (s) => s.put(r)),
    meta: (k) => on('meta', 'readonly', (s) => s.get(k)),
    setMeta: (k, v) => on('meta', 'readwrite', (s) => s.put(v, k)),
  };
})();
