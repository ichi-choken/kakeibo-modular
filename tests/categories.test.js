import './setup.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { dataState } from '../src/js/state.js';
import { loadCategoryDefFromStorage, midNameToId, resolveMiddleName } from '../src/js/categories/category-def.js';
import { loadLargeDefFromStorage } from '../src/js/categories/large-def.js';
import { DEFAULT_CATEGORY_DEF, DEFAULT_LARGE_DEF } from '../src/js/categories/default-categories.js';
import { splitReceiptForStats } from '../src/js/income/mixed-receipt.js';

test('既定カテゴリ：大カテゴリが指す中カテゴリはすべて定義されている', () => {
  const mids = new Set(DEFAULT_CATEGORY_DEF.map(m => m.middle));
  assert.deepEqual(DEFAULT_LARGE_DEF.flatMap(l => l.middles).filter(m => !mids.has(m)), []);
});

test('保存がなければ既定カテゴリを読み込み，大カテゴリは id で中カテゴリを参照する', () => {
  localStorage.clear();
  loadCategoryDefFromStorage();
  loadLargeDefFromStorage();
  const id = midNameToId('卵');
  assert.equal(resolveMiddleName({ middle_category_id: id }), '卵');
  assert.ok(dataState.largeDef.find(l => l.large === '食費').middles.includes(id));
});

test('支出と収入が混在するレシートは2つに分けて集計する', () => {
  const parts = splitReceiptForStats({
    entry_type: 'expense',
    total: 900,
    items: [
      { name: '卵', price: 1000, middle_category: '卵' },
      { name: 'ポイント利用', price: -100, entry_type: 'income', middle_category: 'ポイント' },
    ],
  });
  assert.deepEqual(parts.map(p => p.entry_type).sort(), ['expense', 'income']);
});
