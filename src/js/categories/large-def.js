// 大カテゴリ定義の読み書きと中カテゴリとの同期
import { dataState } from '../state.js';
import { DEFAULT_LARGE_DEF } from './default-categories.js';
import { renderLargeEditorList } from './large-editor.js';

// ===== 大中カテゴリ定義 =====
// largeDef: [{ large: "未分類", middles: ["野菜", "肉", ...] }, ...]
const LARGE_DEF_KEY = 'large_def';

export function loadLargeDefFromStorage() {
  try {
    const raw = localStorage.getItem(LARGE_DEF_KEY);
    if (raw) {
      dataState.largeDef = JSON.parse(raw);
      // categoryDef に存在するが largeDef に未登録の中カテゴリを「未分類」に追加
      _syncLargeDefFromCategoryDef();
    } else {
      // 初回：全中カテゴリを「未分類」にまとめて生成
      _initLargeDef();
    }
  } catch(e) {
    _initLargeDef();
  }
}

function _initLargeDef() {
  dataState.largeDef = JSON.parse(JSON.stringify(DEFAULT_LARGE_DEF));
  // 初回も名前→id変換を実行（categoryDefロード後に呼ばれることが前提）
  _syncLargeDefFromCategoryDef();
  saveLargeDef();
}

// categoryDef の中カテゴリが largeDef に存在しない場合「未分類」に追加
// largeDef.middles は id配列。旧形式（名前配列）を自動マイグレーション
export function _syncLargeDefFromCategoryDef() {
  // largeDef.middles の旧形式（名前文字列）をidに変換
  const validIds = new Set((dataState.categoryDef || []).map(m => m.id));
  let lmigrated = false;
  (dataState.largeDef || []).forEach(l => {
    l.middles = l.middles.map(entry => {
      if (typeof entry === 'string' && !validIds.has(entry)) {
        const found = (dataState.categoryDef || []).find(m => m.middle === entry);
        lmigrated = true;
        return found ? found.id : null;
      }
      return entry;
    }).filter(Boolean);
  });
  if (lmigrated) saveLargeDef();

  // ── 収入大カテゴリのマイグレーション ──
  // largeDef に「収入」がない、またはmiddlesが空の場合に正しく補完する。
  const INCOME_LARGE_NAME = '収入';
  const INCOME_MIDDLE_NAMES = ['給与・賞与','お小遣い','副業・フリーランス','投資・運用','売却・フリマ','補助・給付金','その他収入'];
  const incomeIds = INCOME_MIDDLE_NAMES
    .map(name => (dataState.categoryDef || []).find(m => m.middle === name))
    .filter(Boolean).map(m => m.id);

  if (incomeIds.length > 0) {
    let incomeEntry = dataState.largeDef.find(l => l.large === INCOME_LARGE_NAME);
    const needsFix = !incomeEntry || incomeEntry.middles.length === 0;
    if (needsFix) {
      // 他の大カテゴリ（未分類含む）から収入IDを除去
      (dataState.largeDef || []).forEach(l => {
        if (l.large !== INCOME_LARGE_NAME)
          l.middles = l.middles.filter(id => !incomeIds.includes(id));
      });
      if (!incomeEntry) {
        dataState.largeDef.push({ large: INCOME_LARGE_NAME, middles: incomeIds });
      } else {
        incomeEntry.middles = incomeIds;
      }
      saveLargeDef();
    }
  }

  // 未登録IDは「未分類」へ（収入カテゴリは除外済み）
  const allIds = (dataState.categoryDef || []).map(m => m.id);
  const registered = dataState.largeDef.flatMap(l => l.middles);
  const unregistered = allIds.filter(id => !registered.includes(id));
  if (unregistered.length > 0) {
    let unclassified = dataState.largeDef.find(l => l.large === '未分類');
    if (!unclassified) {
      unclassified = { large: '未分類', middles: [] };
      dataState.largeDef.push(unclassified);
    }
    unclassified.middles.push(...unregistered);
    saveLargeDef();
  }
}

export function saveLargeDef() {
  localStorage.setItem(LARGE_DEF_KEY, JSON.stringify(dataState.largeDef));
}

// 中カテゴリ削除時の largeDef 同期（idで削除）
export function syncLargeDefOnMiddleDelete(id) {
  if (!id) return;
  let changed = false;
  (dataState.largeDef || []).forEach(l => {
    const idx = l.middles.indexOf(id);
    if (idx !== -1) { l.middles.splice(idx, 1); changed = true; }
  });
  if (changed) saveLargeDef();
}

// 中カテゴリ追加時の largeDef 同期（「未分類」にidで追加）
export function syncLargeDefOnMiddleAdd(id) {
  if (!dataState.largeDef || !id) return;
  let unclassified = dataState.largeDef.find(l => l.large === '未分類');
  if (!unclassified) {
    unclassified = { large: '未分類', middles: [] };
    dataState.largeDef.push(unclassified);
  }
  if (!unclassified.middles.includes(id)) {
    unclassified.middles.push(id);
    saveLargeDef();
  }
}

export function validateLargeDef(data) {
  if (!Array.isArray(data)) return '配列形式ではありません';
  for (let i = 0; i < data.length; i++) {
    if (typeof data[i].large !== 'string') return `[${i}].large が文字列ではありません`;
    if (!Array.isArray(data[i].middles)) return `[${i}].middles が配列ではありません`;
  }
  return null;
}

// largeDef インポート時の名前→idマイグレーション（インポートJSON が旧名前形式の場合に対応）
export function migrateLargeDefMiddlesToIds(data) {
  data.forEach(l => {
    l.middles = l.middles.map(entry => {
      if (typeof entry !== 'string') return entry;
      // idとして存在するか確認
      if (dataState.categoryDef && dataState.categoryDef.find(m => m.id === entry)) return entry;
      // 名前として存在するなら変換
      const found = dataState.categoryDef && dataState.categoryDef.find(m => m.middle === entry);
      return found ? found.id : null;
    }).filter(Boolean);
  });
}

// 大中カテゴリをデフォルトに戻す
export function resetLargeDefToDefault() {
  if (!confirm('大中カテゴリをデフォルトに戻しますか？\n現在の変更はすべて失われます。')) return;
  dataState.largeDef = JSON.parse(JSON.stringify(DEFAULT_LARGE_DEF));
  // categoryDef に存在するが DEFAULT_LARGE_DEF にない中カテゴリを「未分類」に補完
  _syncLargeDefFromCategoryDef();
  saveLargeDef();
  renderLargeEditorList();
}
