// 店舗名の表記ゆれ統合
import { dataState } from '../state.js';
import { dbGetAll, ensureDB } from '../core/receipts-db.js';
import { loadIncomeCategories } from '../income/income-categories.js';
import { _genStoreId, _saveStoreDefData, loadStoreDefFromStorage } from './store-def.js';
import { _normStoreText } from './store-picker.js';

// ===== 店舗名の表記ゆれ統合 =====
// 各店エントリは {id, name, aliases?:[別表記...]} 。
// 「Welcia / welcia / ウエルシア」のような別表記は aliases に持たせ、保存時に name へ揃える。
// 大小文字・全角半角・ひらがな/カタカナ・空白や記号の違いは _normStoreText で自動的に同一視する。
// 正規化結果はキャッシュして使い回す（重複チェックで大量に呼ばれるため）
const _storeKeyCache = new Map();
export function _storeKey(name) {
  const s = String(name || '');
  let k = _storeKeyCache.get(s);
  if (k === undefined) {
    k = _normStoreText(s);
    if (_storeKeyCache.size > 5000) _storeKeyCache.clear();
    _storeKeyCache.set(s, k);
  }
  return k;
}

// 英字/カタカナなど、正規化だけでは同一視できない代表的な別表記（先頭が正式名）
export const BUILTIN_STORE_GROUPS = [
  ['ローソン', 'LAWSON'],
  ['ファミリーマート', 'FamilyMart', 'Family Mart', 'ファミマ'],
  ['セブン-イレブン', '7-Eleven', 'SEVEN-ELEVEN', 'セブンイレブン'],
  ['ミニストップ', 'MINISTOP'],
  ['Daily YAMAZAKI', 'デイリーヤマザキ'],
  ['ウエルシア', 'Welcia', 'ウェルシア'],
  ['アピタ', 'APITA', 'APITA POWER', 'アピタパワー', 'アビタ', 'ピタパワー', 'アビタパワー'],
  ['ピアゴ', 'PIAGO'],
  ['イオン', 'AEON'],
  ['ダイソー', 'DAISO'],
  ['DAISO THREEPPY', 'THREEPPY', 'DAISO THREEEPPY', 'スリーピー'],
  ['セリア', 'Seria'],
  ['ハンズ', 'HANDS', '東急ハンズ'],
  ['ロフト', 'Loft'],
  ['無印良品', 'MUJI'],
  ['ユニクロ', 'UNIQLO'],
  ['GU', 'ジーユー'],
  ['グローバルワーク', 'GLOBAL WORK'],
  ['スガキヤ', 'Sugakiya', 'Sugakiya スガキヤ'],
  ['TOHOシネマズ', 'TOHO CINEMAS'],
  ['モスバーガー', 'MOS BURGER', 'MOS'],
  ['マクドナルド', "McDonald's", 'McDonalds', 'マック'],
  ['KFC', 'ケンタッキーフライドチキン', 'Kentucky Fried Chicken', 'ケンタッキー'],
  ['ミスタードーナツ', 'Mister Donut', 'ミスド'],
  ['スターバックス', 'STARBUCKS', 'スターバックスコーヒー', 'スタバ'],
  ['SUBWAY', 'サブウェイ'],
  ['ドン・キホーテ', 'DON QUIJOTE', 'ドンキ'],
  ['ベルマート', 'Bellmart'],
  ['プラスタギフト', 'PLUSTA Gift'],
  ['ジェイアール名古屋タカシマヤ', 'JR Takashimaya', 'JRタカシマヤ'],
  ['丸善', 'MARUZEN', 'MARUZEN-YUSHODO'],
  ['ビックカメラ', 'BIC CAMERA'],
  ['ABC-MART', 'ABCマート'],
  ['ワークマン', 'WORKMAN'],
  ['マックスバリュ', 'MaxValu', 'マックスバリュー'],
  ['ココカラファイン', 'cocokara fine'],
  ['DCM', 'dcm', 'ディーシーエム'],
  ['campfire', 'Campfire', 'CAMPFIRE', 'キャンプファイヤー'],
  ['メルカリ', 'mercari', 'Mercari', '売却・フリマ'],
];
// 名前が属する組み込みグループの index（なければ -1）
let _builtinKeyToGroup = null; // 正規化キー → グループ index
export function _builtinStoreGroupOf(name) {
  const k = _storeKey(name);
  if (!k) return -1;
  if (!_builtinKeyToGroup) {
    _builtinKeyToGroup = new Map();
    BUILTIN_STORE_GROUPS.forEach((g, i) => g.forEach(v => {
      const vk = _storeKey(v);
      if (vk && !_builtinKeyToGroup.has(vk)) _builtinKeyToGroup.set(vk, i);
    }));
  }
  const g = _builtinKeyToGroup.get(k);
  return g === undefined ? -1 : g;
}
// 「アピタ　大智リュック」のように「店名＋全角スペース/読点/連続空白＋メモ」になっている名前なら、
// 先頭の店名部分が base と一致するか（半角スペース1つの「ナフコ 不二屋」等は正式名なので対象外）
function _isMemoVariantOf(name, base) {
  const n = String(name || ''), b = String(base || '');
  if (b.length < 2 || n.length <= b.length || !n.startsWith(b)) return false;
  return /^(　|、|,|\s{2,})/.test(n.slice(b.length));
}
function _sameBuiltinGroup(a, b) {
  const head = t => String(t || '').split(/　|、|,|\s{2,}/)[0].trim();
  const ga = _builtinStoreGroupOf(a) >= 0 ? _builtinStoreGroupOf(a) : _builtinStoreGroupOf(head(a));
  const gb = _builtinStoreGroupOf(b) >= 0 ? _builtinStoreGroupOf(b) : _builtinStoreGroupOf(head(b));
  return ga >= 0 && ga === gb;
}

// name に該当する店エントリを返す（完全一致 → 別表記一致 → 正規化キー一致 → 組み込み別表記の順）
export function findStoreEntry(name, stores) {
  const n = String(name || '').trim();
  if (!n) return null;
  stores = stores || loadStoreDefFromStorage();
  let e = stores.find(s => s.name === n);
  if (e) return e;
  e = stores.find(s => (s.aliases || []).includes(n));
  if (e) return e;
  const k = _storeKey(n);
  if (!k) return null;
  e = stores.find(s => _storeKey(s.name) === k || (s.aliases || []).some(a => _storeKey(a) === k));
  if (e) return e;
  e = stores.find(s => _isMemoVariantOf(n, s.name) || (s.aliases || []).some(a => _isMemoVariantOf(n, a)));
  if (e) return e;
  const head = n.split(/　|、|,|\s{2,}/)[0].trim();
  const probe = (_builtinStoreGroupOf(n) >= 0) ? n : ((head && head !== n && _builtinStoreGroupOf(head) >= 0) ? head : null);
  if (!probe) return null;
  return stores.find(s => _sameBuiltinGroup(probe, s.name) || (s.aliases || []).some(a => _sameBuiltinGroup(probe, a))) || null;
}

// 一覧などに出す店名。店名が null の収入はカテゴリ名、それ以外は「不明」
export function storeDisplayName(r) {
  if (r && r.store) return r.store;
  if (r && r.entry_type === 'income') {
    const c = (r.items || [])[0]?.middle_category;
    if (c) return c;
  }
  return '不明';
}

// 店名として扱わない名前（商品・収入カテゴリ名や、店を特定できない一般語）
const _STORE_GENERIC_WORDS = ['不明', '手入力', '店舗', '店名', '収入', '支出', 'その他', 'レシート', '領収書', '領収証',
  'null', 'none', 'unknown', '定期', '定期券', '水道', 'お菓子', 'チャージ',
  'コンビニ', 'スーパー', 'ドラッグストア', '外食', '食費', '交通費', '駐車場', '家賃', '仕送り', 'サブスク'];
// カテゴリ名でも店として残す名前（「立替」を含むもの）
function _isKeptPseudoStore(n) { return /立替/.test(String(n || '')); }
export function isNonStoreName(name) {
  const n = String(name || '').trim();
  if (!n) return true;
  if (_isKeptPseudoStore(n)) return false;
  // 「売却・フリマ」などメルカリに寄せる名前は店扱い（組み込み辞書で正式名に変換される）
  if (_builtinStoreGroupOf(n) >= 0) return false;
  const k = _storeKey(n);
  if (!k) return true;
  if (_STORE_GENERIC_WORDS.some(w => _storeKey(w) === k)) return true;
  const catNames = [];
  try { (dataState.categoryDef || []).forEach(m => catNames.push(m.middle)); } catch (_) {}
  try { (dataState.largeDef || []).forEach(l => catNames.push(l.large)); } catch (_) {}
  try { loadIncomeCategories().forEach(c => catNames.push(c)); } catch (_) {}
  return catNames.some(c => c && _storeKey(c) === k);
}

// 店名から日付・絵文字・余分な空白を取り除く（例：「東横イン🅿️　3/27~29」→「東横イン」）
export function sanitizeStoreName(name) {
  if (name === null || name === undefined) return name;
  return String(name)
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F170}-\u{1F251}]/gu, '')
    .replace(/\d{1,4}[\/\-.年]\d{1,2}(?:[\/\-.月]\d{1,2}日?)?(?:\s*[~〜～\-]\s*\d{1,2}(?:[\/\-.月]\d{1,2}日?)?)?/g, '')
    .replace(/[\s　]+$/g, '').replace(/^[\s　]+/g, '')
    .replace(/[ ]{2,}/g, ' ');
}

// Gemini などが返した店名を整える：店名でなければ null、表記ゆれは登録済みの表記へ
export function cleanStoreBrand(name) {
  if (name === null || name === undefined) return null;
  const n = sanitizeStoreName(String(name).trim());
  if (isNonStoreName(n)) return null;
  return resolveStoreBrandName(n);
}

// 表記ゆれを吸収した正式な店ブランド名を返す（未登録ならそのまま）
export function resolveStoreBrandName(name) {
  const n = String(name || '').trim();
  if (!n) return n;
  const e = findStoreEntry(n);
  if (e) return e.name;
  const g = _builtinStoreGroupOf(n);
  return g >= 0 ? BUILTIN_STORE_GROUPS[g][0] : n;
}

// 重複エントリ（別表記・正規化キーが同じもの）を1つにまとめる。変更があれば true
export function dedupeStoreDef(stores) {
  const out = [];
  let changed = false;
  // 別表記を持つエントリを先に処理して、そちらを正とする
  const ordered = stores.slice().sort((a, b) =>
    (((b.aliases || []).length > 0) - ((a.aliases || []).length > 0)) || (a.name.length - b.name.length));
  ordered.forEach(e => {
    const target = out.find(o =>
      o.name === e.name ||
      (o.aliases || []).includes(e.name) ||
      _storeKey(o.name) === _storeKey(e.name) ||
      (o.aliases || []).some(a => _storeKey(a) === _storeKey(e.name)) ||
      _sameBuiltinGroup(o.name, e.name) ||
      _isMemoVariantOf(e.name, o.name) ||
      (o.aliases || []).some(a => _isMemoVariantOf(e.name, a)));
    if (!target) { out.push({ ...e, aliases: (e.aliases || []).slice() }); return; }
    changed = true;
    // 組み込みの正式名を優先して名前に採用する（例：MOS BURGER と モスバーガー → モスバーガー）
    const g = _builtinStoreGroupOf(e.name);
    if (g >= 0 && BUILTIN_STORE_GROUPS[g][0] === e.name && target.name !== e.name) {
      target.aliases = [...(target.aliases || []), target.name];
      target.name = e.name;
    }
    const add = [e.name, ...(e.aliases || [])].filter(a => a && a !== target.name);
    target.aliases = [...new Set([...(target.aliases || []), ...add])].filter(a => a !== target.name);
  });
  // 組み込み辞書の別表記だけで登録されている店は正式名に改名（例：売却・フリマ → メルカリ）
  out.forEach(o => {
    const g = _builtinStoreGroupOf(o.name);
    if (g < 0) return;
    const canon = BUILTIN_STORE_GROUPS[g][0];
    if (o.name !== canon && !out.some(x => x !== o && x.name === canon)) {
      o.aliases = [...new Set([...(o.aliases || []), o.name])];
      o.name = canon;
      changed = true;
    }
  });
  out.forEach(o => { if (!o.aliases || o.aliases.length === 0) delete o.aliases; });
  out.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  stores.length = 0;
  out.forEach(o => stores.push(o));
  return changed;
}

// レシート保存時に store_brand を自動登録し、idを返す（表記ゆれは既存エントリに寄せる）
export function autoRegisterStoreBrand(brand) {
  if (!brand || !brand.trim()) return null;
  const name = brand.trim();
  // カテゴリ名などは店として登録しない
  if (isNonStoreName(name)) return null;
  const stores = loadStoreDefFromStorage();
  const existing = findStoreEntry(name, stores);
  if (existing) {
    // 初めて見た別表記は aliases に覚えておく（次回から完全一致で引ける）
    if (existing.name !== name && !(existing.aliases || []).includes(name)) {
      existing.aliases = [...(existing.aliases || []), name];
      _saveStoreDefData(stores);
    }
    return existing.id;
  }
  const newEntry = { id: _genStoreId(), name };
  stores.push(newEntry);
  stores.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  _saveStoreDefData(stores);
  return newEntry.id;
}

// レシートの store_brand を正式名に揃える（表記ゆれ・別表記を統合）。書き換えた件数を返す
export async function migrateStoreBrandsInRecords(records) {
  let stores = loadStoreDefFromStorage();
  // カテゴリ名などの「店ではない名前」は店カテゴリから外す
  const before = stores.length;
  stores = stores.filter(s => !isNonStoreName(s.name));
  const deduped = dedupeStoreDef(stores);
  if (deduped || stores.length !== before) _saveStoreDefData(stores);
  records = records || await dbGetAll('receipts');
  const changedRecs = [];
  for (const r of records) {
    const b = (r.store_brand || '').trim();
    if (!b) continue;
    // カテゴリ名などが店ブランドに入っている古いデータは null に戻す
    if (isNonStoreName(b)) {
      r.store_brand = null;
      r.store_brand_id = null;
      changedRecs.push(r);
      continue;
    }
    let e = findStoreEntry(b, stores);
    if (!e) {
      // 未登録でも組み込み辞書で正式名が分かるもの（例：売却・フリマ → メルカリ）は正式名で登録して寄せる
      const canon = resolveStoreBrandName(b);
      if (canon && canon !== b) {
        e = findStoreEntry(canon, stores);
        if (!e) { e = { id: _genStoreId(), name: canon, aliases: [b] }; stores.push(e); _saveStoreDefData(stores); }
      }
    }
    if (e && (e.name !== r.store_brand || e.id !== r.store_brand_id)) {
      r.store_brand = e.name;
      r.store_brand_id = e.id;
      changedRecs.push(r);
    }
  }
  // 1件ずつ書くと件数が多いとき遅いので、1つのトランザクションでまとめて保存する
  if (changedRecs.length > 0) {
    const d = await ensureDB();
    dataState.receiptsDirty = true;
    await new Promise((resolve, reject) => {
      const tx = d.transaction('receipts', 'readwrite');
      const os = tx.objectStore('receipts');
      changedRecs.forEach(r => os.put(r));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  const n = changedRecs.length;
  return n;
}

// Gemini に渡す登録済みブランド一覧（この表記に揃えさせる）
export function knownStoreBrandsPromptText() {
  const names = loadStoreDefFromStorage().map(s => s.name);
  if (names.length === 0) return '';
  return `- 次の登録済みブランドに該当する場合は、英字/カタカナ・大小文字などの表記に関わらず、必ずこの一覧の表記をそのまま使うこと：
  ${names.map(n => `「${n}」`).join('、')}`;
}
