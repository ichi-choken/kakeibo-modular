// 中・小カテゴリ定義の読み書きと名前・idの変換
import { dataState } from '../state.js';
import { DEFAULT_CATEGORY_DEF } from './default-categories.js';

export function _genMiddleId() {
  return 'mid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

// id→名前解決ヘルパー（表示・集計で使用）
export function midIdToName(id) {
  if (!id || !dataState.categoryDef) return null;
  const entry = dataState.categoryDef.find(m => m.id === id);
  return entry ? entry.middle : null;
}

// 名前→id解決ヘルパー（マイグレーション・後方互換で使用）

// itemのmiddle_category名を解決（id優先→名前フォールバック→その他）
export function resolveMiddleName(item) {
  if (item.middle_category_id) {
    const name = midIdToName(item.middle_category_id);
    if (name) return name;
  }
  return item.middle_category || item.large_category || 'その他';
}

// itemが属する大カテゴリ名を解決（largeDef未設定時はnull）
function resolveLargeName(item) {
  if (!dataState.largeDef || dataState.largeDef.length === 0) return null;
  // middle_category_id → largeDef で逆引き
  let midId = item.middle_category_id;
  if (!midId) {
    // idなし → 名前からidを引く
    const midName = resolveMiddleName(item);
    const entry = dataState.categoryDef && dataState.categoryDef.find(m => m.middle === midName);
    midId = entry ? entry.id : null;
  }
  if (!midId) return '未分類';
  const ld = dataState.largeDef.find(l => l.middles.includes(midId));
  return ld ? ld.large : '未分類';
}

// カテゴリバッジ用テキストを生成（大›中›小 or 中›小）
export function resolveCatLabel(item) {
  const mid   = resolveMiddleName(item);
  const small = item.small_category || '';
  const large = resolveLargeName(item);

  if (large && large !== '未分類') {
    return small ? `${large} › ${mid} › ${small}` : `${large} › ${mid}`;
  }
  return small ? `${mid} › ${small}` : mid;
}
export function midNameToId(name) {
  if (!name || !dataState.categoryDef) return null;
  const entry = dataState.categoryDef.find(m => m.middle === name);
  return entry ? entry.id : null;
}

// IDが現在のcategoryDefに存在しない場合は名前で再解決するヘルパー
// インポート後にIDが食い違う問題を集計・ドリルダウン全箇所で吸収する
export function resolveMidId(item) {
  let midId = item.middle_category_id;
  if (midId && dataState.categoryDef && !dataState.categoryDef.some(m => m.id === midId)) {
    // IDが現在のcategoryDefに存在しない → 名前で再解決
    midId = midNameToId(resolveMiddleName(item));
  }
  if (!midId) midId = midNameToId(resolveMiddleName(item));
  return midId;
}

export function loadCategoryDefFromStorage() {
  try {
    const raw = localStorage.getItem('category_def');
    if (raw) {
      dataState.categoryDef = JSON.parse(raw);
      // 旧形式（idなし）を自動マイグレーション
      let migrated = false;
      dataState.categoryDef.forEach(m => {
        if (!m.id) { m.id = _genMiddleId(); migrated = true; }
      });
      if (migrated) localStorage.setItem('category_def', JSON.stringify(dataState.categoryDef));
    } else {
      // 初回：デフォルトをlocalStorageに保存して使用
      dataState.categoryDef = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_DEF)).map(m => ({ id: _genMiddleId(), ...m }));
      localStorage.setItem('category_def', JSON.stringify(dataState.categoryDef));
    }
  } catch(e) {
    dataState.categoryDef = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_DEF)).map(m => ({ id: _genMiddleId(), ...m }));
  }
}

export function updateCategoryStatus() {
  const el = document.getElementById('category-status');
  if (!el) return;
  if (dataState.categoryDef && dataState.categoryDef.length > 0) {
    const midCount = dataState.categoryDef.length;
    const smallCount = dataState.categoryDef.reduce((s, m) => s + (m.small?.length || 0), 0);
    el.textContent = `中カテゴリ ${midCount}件 / 小カテゴリ合計 ${smallCount}件`;
    el.style.color = 'var(--accent)';
  } else {
    el.textContent = 'カテゴリ未設定';
    el.style.color = 'var(--text-dim)';
  }
}

// カテゴリJSONのバリデーション
export function validateCategoryDef(data) {
  if (!Array.isArray(data)) return '配列形式ではありません';
  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    if (typeof item.middle !== 'string') return `[${i}].middle が文字列ではありません`;
    if (!Array.isArray(item.small)) return `[${i}].small が配列ではありません`;
  }
  return null; // OK
}

export function saveCategoryDef() {
  localStorage.setItem('category_def', JSON.stringify(dataState.categoryDef));
  updateCategoryStatus();
}
