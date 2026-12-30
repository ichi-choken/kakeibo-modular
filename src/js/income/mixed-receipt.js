// 支出と収入が混在するレシートの判定と分割
import { dataState } from '../state.js';
import { resolveMiddleName } from '../categories/category-def.js';
import { loadIncomeCategories } from './income-categories.js';

// 収入カテゴリ名の集合（収入カテゴリ設定 ＋ カテゴリ定義で大カテゴリ「収入」に属する中カテゴリ）
export function incomeCategoryNames() {
  const set = new Set(loadIncomeCategories());
  try {
    const ld = (dataState.largeDef || []).find(l => l.large === '収入');
    if (ld && dataState.categoryDef) {
      (ld.middles || []).forEach(id => {
        const m = dataState.categoryDef.find(c => c.id === id);
        if (m) set.add(m.middle);
      });
    }
  } catch (e) {}
  return set;
}

// 商品が収入か（names は incomeCategoryNames() の結果。繰り返し呼ぶときは渡すと速い）
export function itemIsIncome(r, item, names) {
  if (!item) return false;
  if (item.entry_type === 'income') return true;
  names = names || incomeCategoryNames();
  const mid = resolveMiddleName(item) || item.middle_category;
  if (mid && names.has(mid)) return true;
  if (item.entry_type === 'expense') return false;
  return !!(r && r.entry_type === 'income');
}

// 商品を支出／収入に合わせて整える（収入：entry_type=income・金額マイナス・小カテゴリなし）
export function normalizeItemEntryType(item, isIncome) {
  if (isIncome) {
    item.entry_type = 'income';
    item.price = -Math.abs(item.price || 0);
    item.small_category = '';
  } else if (item.entry_type === 'income') {
    item.entry_type = 'expense';
    item.price = Math.abs(item.price || 0);
  }
  return item;
}

// 集計用：レシートを支出分・収入分に分ける（同じ id を持つ、集計・一覧表示専用のコピー）
// 片方しかなければそのまま（中身が全部収入の支出レシートは entry_type を収入にしたコピー）
export function splitReceiptForStats(r, names) {
  const items = r.items || [];
  if (items.length === 0) return [r];
  const inc = [], exp = [];
  items.forEach(it => (itemIsIncome(r, it, names) ? inc : exp).push(it));
  const type = r.entry_type === 'income' ? 'income' : 'expense';
  if (inc.length === 0) return [type === 'expense' ? r : { ...r, entry_type: 'expense' }];
  if (exp.length === 0) return [type === 'income' ? r : { ...r, entry_type: 'income', total: null }];
  const incAbs = inc.reduce((s, i) => s + Math.abs(i.price || 0), 0);
  return [
    // 支出分の合計は「払った金額＋収入（ポイント利用など）」（税抜表示レシートの補正も保つ）
    { ...r, entry_type: 'expense', items: exp, total: r.total ? r.total + incAbs : null, _part: 'expense' },
    { ...r, entry_type: 'income',  items: inc, total: null, _part: 'income' },
  ];
}
// 一覧のカード色分け用：収入だけ→entry-income、支出（＋収入の混在）→entry-expense（混在は entry-mixed も）
export function receiptTypeClass(r) {
  const names = incomeCategoryNames();
  const items = (r && r.items) || [];
  const incCount = items.filter(it => itemIsIncome(r, it, names)).length;
  if (r && r.entry_type === 'income') return 'entry-income';
  if (items.length > 0 && incCount === items.length) return 'entry-income';
  return incCount > 0 ? 'entry-expense entry-mixed' : 'entry-expense';
}

export function splitReceiptsForStats(records) {
  const names = incomeCategoryNames();
  return records.flatMap(r => splitReceiptForStats(r, names));
}
