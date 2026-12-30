// 店カテゴリ定義の読み書き
import { rebuildStoreDropdown } from './store-picker.js';

// ===== 店カテゴリ定義 =====
// store_def: [{id, name}, ...] のオブジェクト配列をlocalStorageに保存
// 旧形式 ["アピタ", ...] は自動マイグレーション
export const STORE_DEF_KEY = 'store_def';

export function loadStoreDefFromStorage() {
  try {
    const raw = localStorage.getItem(STORE_DEF_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    // 旧形式（文字列配列）を自動マイグレーション
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'string') {
      const migrated = parsed.map(name => ({ id: _genStoreId(), name }));
      localStorage.setItem(STORE_DEF_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return parsed;
  } catch(e) {
    return [];
  }
}

export function _genStoreId() {
  return 'store_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function _saveStoreDefData(stores) {
  localStorage.setItem(STORE_DEF_KEY, JSON.stringify(stores));
  updateStoreDefStatus();
}

export function updateStoreDefStatus() {
  // 店リストが変わったら手入力画面の「一覧から選択」も即座に作り直す
  if (typeof rebuildStoreDropdown === 'function') rebuildStoreDropdown();
  const el = document.getElementById('store-def-status');
  if (!el) return;
  const stores = loadStoreDefFromStorage();
  el.textContent = stores.length > 0 ? `${stores.length}店舗登録済み` : '未登録';
  el.style.color = stores.length > 0 ? 'var(--accent)' : 'var(--text-dim)';
}
