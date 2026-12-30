// カテゴリ定義のエクスポート
import { dataState } from '../state.js';
import { loadStoreDefFromStorage } from '../stores/store-def.js';

// 大中カテゴリ + 中小カテゴリをまとめてJSONエクスポート
export function exportAllCategoryDef() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${now.getHours()}:${pad(now.getMinutes())}`;
  const payload = { largeDef: dataState.largeDef, categoryDef: dataState.categoryDef };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `商品カテゴリ_${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportStoreDef() {
  const stores = loadStoreDefFromStorage();
  const json = JSON.stringify(stores, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${now.getHours()}:${pad(now.getMinutes())}`;
  a.href = url;
  a.download = `店カテゴリ_${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
