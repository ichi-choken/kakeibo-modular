import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHtml } from '../scripts/build.mjs';
import { APP_BUILD } from '../src/js/version.js';

test('単一HTMLに組み立てられる', async () => {
  const html = await buildHtml();
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.doesNotMatch(html, /<!-- @(include|style|script|json) /, '未展開の指定が残っている');
  assert.equal(html.match(/<script>/g).length, 1);

  // 版の比較（settings/version-info.js）は，公開中のHTMLからこの形で APP_BUILD を読み取る
  assert.equal(html.match(/APP_BUILD\s*=\s*['"]([^'"]+)['"]/)?.[1], APP_BUILD);

  const seed = html.match(/id="dummy-seed-data">([\s\S]*?)<\/script>/)[1];
  assert.ok(JSON.parse(seed).records.length > 0);
});

test('id が重複していない', async () => {
  const html = (await buildHtml()).replace(/<script[\s\S]*?<\/script>/g, '');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
