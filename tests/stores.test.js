import './setup.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { findStoreEntry, isNonStoreName } from '../src/js/stores/store-names.js';

test('店名の表記ゆれを同じ店として扱う', () => {
  const stores = [{ id: 's1', name: 'ファミリーマート' }, { id: 's2', name: 'アピタ', aliases: ['APITA'] }];
  assert.equal(findStoreEntry('FamilyMart', stores)?.id, 's1');
  assert.equal(findStoreEntry('apita', stores)?.id, 's2');
});

test('店名でない語は登録しない', () => {
  assert.equal(isNonStoreName('不明'), true);
  assert.equal(isNonStoreName('アピタ'), false);
});
