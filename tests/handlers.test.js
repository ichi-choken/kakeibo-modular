// インラインのイベント属性（onclick など）で呼ぶ関数が bridge.js に登録されているかを確かめる
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { root } from '../scripts/build.mjs';
import { exposeHandlers } from '../src/js/bridge.js';

const BUILTIN = new Set(['if', 'getElementById', 'preventDefault', 'stopPropagation']);

async function findHandlers() {
  const src = path.join(root, 'src');
  const files = (await readdir(src, { recursive: true })).filter(f => /\.(html|js)$/.test(f));
  const found = new Map();
  for (const f of files) {
    const text = await readFile(path.join(src, f), 'utf8');
    for (const attr of text.matchAll(/\son[a-z]+=(\\?["'])([\s\S]*?)\1/g)) {
      for (const call of attr[2].matchAll(/([A-Za-z_]\w*)\s*\(/g)) {
        if (!BUILTIN.has(call[1])) found.set(call[1], f);
      }
    }
  }
  return found;
}

test('イベント属性で使う関数がすべて公開されている', async () => {
  globalThis.window = {};
  exposeHandlers();
  const handlers = await findHandlers();
  assert.ok(handlers.size > 100, `検出数が少なすぎます: ${handlers.size}`);
  const missing = [...handlers].filter(([name]) => typeof globalThis.window[name] !== 'function').map(([n, f]) => `${n}（${f}）`);
  assert.deepEqual(missing, []);
});
