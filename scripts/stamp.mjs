// src/js/version.js の APP_BUILD を現在の日本時間に書き換える。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './build.mjs';

const file = path.join(root, 'src/js/version.js');
const now = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
const before = await readFile(file, 'utf8');
const after = before.replace(/(const APP_BUILD = ')[^']*(')/, `$1${now}$2`);
if (!after.includes(`'${now}'`)) throw new Error('APP_BUILD が見つかりません');
await writeFile(file, after);
console.log(`APP_BUILD = ${now}`);
