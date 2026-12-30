// 設定用 IndexedDB（localStorage が永続しない環境向けの控え）

// ===== 設定用IndexedDB（content://スキームでlocalStorageが永続しない対策） =====
const SETTINGS_DB_NAME = 'receipt_settings_db';
const SETTINGS_DB_VERSION = 1;

function _openSettingsDB() {
  return new Promise((resolve, reject) => {
    let done = false;
    const settle = (fn, v) => { if (!done) { done = true; fn(v); } };
    const req = indexedDB.open(SETTINGS_DB_NAME, SETTINGS_DB_VERSION);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('settings')) {
        d.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = e => settle(resolve, e.target.result);
    req.onerror   = e => settle(reject, e.target.error);
    // 他のタブが同じDBを掴んでいるとブロックされ、ハンドラが無いと永久に待つ。
    // 初期化処理の先頭で呼ばれるため、ここで固まるとアプリ全体が起動しなくなる。
    req.onblocked = () => settle(reject, new Error('設定DBがブロックされています'));
    setTimeout(() => settle(reject, new Error('設定DBのオープンがタイムアウトしました')), 4000);
  });
}

export async function _saveSettingIDB(key, value) {
  try {
    const sdb = await _openSettingsDB();
    await new Promise((resolve, reject) => {
      const tx = sdb.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({ key, value });
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
    sdb.close();
  } catch(e) {}
}

export async function _loadSettingIDB(key) {
  try {
    const sdb = await _openSettingsDB();
    const result = await new Promise((resolve, reject) => {
      const tx = sdb.transaction('settings', 'readonly');
      const req = tx.objectStore('settings').get(key);
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = reject;
    });
    sdb.close();
    return result;
  } catch(e) { return null; }
}
