// Účty a projekty uložené jen v tomto zařízení (IndexedDB). Žádný server.
let db;
const open = () => db ??= new Promise((ok, fail) => {
  const r = indexedDB.open('strihac', 1);
  r.onupgradeneeded = () => ['users', 'projects', 'files'].forEach(n => r.result.createObjectStore(n));
  r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
});
async function run(store, mode, fn) {
  const d = await open();
  return new Promise((ok, fail) => {
    const tx = d.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req.result); tx.onabort = tx.onerror = () => fail(tx.error);
  });
}
export const get = (s, k) => run(s, 'readonly', o => o.get(k));
export const put = (s, k, v) => run(s, 'readwrite', o => o.put(v, k));
export const del = (s, k) => run(s, 'readwrite', o => o.delete(k));
export const keys = s => run(s, 'readonly', o => o.getAllKeys());

async function hash(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, key, 256);
  return [...new Uint8Array(bits)].join(',');
}
export async function register(name, password) {
  const id = name.trim().toLowerCase();
  if (!id || password.length < 4) throw new Error('Zadej jméno a heslo aspoň 4 znaky.');
  if (await get('users', id)) throw new Error('Tohle jméno už tady existuje.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await put('users', id, { salt, hash: await hash(password, salt) });
  return id;
}
export async function login(name, password) {
  const id = name.trim().toLowerCase(), u = await get('users', id);
  if (!u || u.hash !== await hash(password, u.salt)) throw new Error('Špatné jméno nebo heslo.');
  return id;
}
