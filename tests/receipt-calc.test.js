import './setup.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { _statItemAmount, effectiveTotal, itemQty, receiptTaxInfo } from '../src/js/receipts/receipt-calc.js';

test('個数は1以上の整数にそろえる', () => {
  assert.equal(itemQty({ quantity: '3' }), 3);
  assert.equal(itemQty({ quantity: 0 }), 1);
  assert.equal(itemQty({}), 1);
});

test('割り勘は切り上げ', () => {
  const r = { items: [{ price: 1000 }], total: 1000, split_enabled: true, split_count: 3 };
  assert.equal(effectiveTotal(r), 334);
  assert.equal(effectiveTotal({ ...r, split_enabled: false }), 1000);
});

test('外税は合計との差額を税とみなし，商品へ金額比で配る', () => {
  const r = { items: [{ price: 300 }, { price: 700 }], total: 1080 };
  assert.equal(receiptTaxInfo(r).isTax, true);
  assert.equal(_statItemAmount(r, r.items[0]), 324);
  assert.equal(_statItemAmount(r, r.items[1]), 756);
});

test('差額が大きすぎるときは税とみなさない', () => {
  const r = { items: [{ price: 100 }], total: 1000 };
  assert.equal(receiptTaxInfo(r).isTax, false);
  assert.equal(_statItemAmount(r, r.items[0]), 100);
});
