// src/ を1つの HTML（dist/index.html）にまとめる。
//
// src/html/index.html の中で使える書き方（パスはそのファイルからの相対）
//   <!-- @include ./header.html -->        … HTML の部品を差し込む（部品の中でも使える）
//   <!-- @style ../css/main.css -->        … CSS を @import ごとまとめて <style> にする
//   <!-- @script ../js/main.js -->         … JS を import ごとまとめて <script> にする
//   <!-- @json ../data/dummy-seed.json --> … JSON を空白なしで差し込む
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRECTIVE = /<!-- @(include|style|script|json) (\S+) -->/g;

async function bundle(entry, sourcemap) {
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    charset: 'utf8',
    target: 'esnext',
    sourcemap: sourcemap ? 'inline' : false,
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

const handlers = {
  include: (file, opts) => render(file, opts),
  style: async (file) => `<style>\n${await bundle(file, false)}</style>`,
  script: async (file, opts) => `<script>\n${await bundle(file, opts.sourcemap)}</script>`,
  json: async (file) => JSON.stringify(JSON.parse(await readFile(file, 'utf8'))).replaceAll('</', '<\\/'),
};

async function render(file, opts) {
  const text = (await readFile(file, 'utf8')).trimEnd();
  let out = '';
  let last = 0;
  for (const m of text.matchAll(DIRECTIVE)) {
    const target = path.resolve(path.dirname(file), m[2]);
    out += text.slice(last, m.index) + await handlers[m[1]](target, opts);
    last = m.index + m[0].length;
  }
  return out + text.slice(last);
}

export async function buildHtml(opts = {}) {
  return await render(path.join(root, 'src/html/index.html'), opts) + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await buildHtml();
  const out = path.join(root, 'dist/index.html');
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, html);
  console.log(`dist/index.html を作成しました（${Math.round(Buffer.byteLength(html) / 1024)} KB）`);
}
