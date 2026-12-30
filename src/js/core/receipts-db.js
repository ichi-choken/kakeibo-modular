// レシート明細の IndexedDB（ユーザーごとに1つ）
import { dataState } from '../state.js';
import { dbNameForUser, getCurrentUser } from '../users/users.js';

// ===== IndexedDB セットアップ =====
const DB_VERSION = 1;

export function openDB() {
  const currentUser = getCurrentUser();
  const dbName = currentUser ? dbNameForUser(currentUser) : 'receipt_db_default';
  return new Promise((resolve, reject) => {
    let done = false;
    const req = indexedDB.open(dbName, DB_VERSION);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('receipts')) {
        const store = d.createObjectStore('receipts', { keyPath: 'id', autoIncrement: true });
        store.createIndex('date', 'date');
      }
    };
    req.onsuccess = e => { if (!done) { done = true; resolve(e.target.result); } };
    req.onerror   = e => { if (!done) { done = true; reject(e.target.error); } };
    // 削除処理などでブロックされたまま永久に待たないようにする
    req.onblocked = () => { if (!done) { done = true; reject(new Error('DBがブロックされています（他のタブで開いている可能性）')); } };
    // 端末が遅いと5秒では足りず誤ってタイムアウトすることがあったため余裕を持たせる
    setTimeout(() => { if (!done) { done = true; reject(new Error('DBのオープンがタイムアウトしました')); } }, 20000);
  });
}

// 同時に何度も openDB が走らないよう、進行中の接続処理を共有する
let _openDBInFlight = null;
export function openDBOnce() {
  if (!_openDBInFlight) {
    _openDBInFlight = openDB().finally(() => { _openDBInFlight = null; });
  }
  return _openDBInFlight;
}

// DB接続が失われていたら開き直す。
// 起動直後のタイミングやバックグラウンド復帰で db が null になることがあり、
// そのまま db.transaction を呼ぶと「Cannot read properties of undefined」になるため、
// すべてのDB操作の入口で接続を保証する。
export async function ensureDB() {
  if (dataState.db) return dataState.db;
  dataState.db = await openDBOnce();
  return dataState.db;
}

export async function dbAdd(storeName, data) {
  const d = await ensureDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).add(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function dbPut(storeName, data) {
  const d = await ensureDB();
  if (storeName === 'receipts') dataState.receiptsDirty = true;
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function dbDelete(storeName, id) {
  const d = await ensureDB();
  if (storeName === 'receipts') dataState.receiptsDirty = true;
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function dbGetAll(storeName) {
  const d = await ensureDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
