// 履歴の検索と一致箇所のマーカー
import { resolveCatLabel, resolveMiddleName } from '../categories/category-def.js';
import { escHtml } from '../core/html.js';
import { effectiveTotal } from '../receipts/receipt-calc.js';
import { loadStoreDefFromStorage } from '../stores/store-def.js';
import {
  BUILTIN_STORE_GROUPS, _builtinStoreGroupOf, findStoreEntry, storeDisplayName,
} from '../stores/store-names.js';
import { _normStoreText } from '../stores/store-picker.js';

// ===== 履歴の検索：店名・日付・金額・商品名・カテゴリなどレシートの全情報が対象 =====
// 全角半角・ひらがなカタカナ・大文字小文字・空白や記号の違い、金額の「,」「¥」「円」は無視して比べる
function _histSearchNorm(t) {
  return _normStoreText(t).replace(/[,¥円\/]/g, '');
}
// query から「レシート r → 一致情報（{fields:[表示用ラベル], items:[一致した商品]}）または null」の関数を作る
export function buildReceiptSearcher(query) {
  const q = _histSearchNorm(query);
  if (!q) return null;
  const stores = loadStoreDefFromStorage();
  const byId = new Map(stores.map(s => [s.id, s]));
  const has = v => v != null && v !== '' && _histSearchNorm(String(v)).includes(q);
  return r => {
    const fields = [];
    // 店名：レシートの表記・ブランド名・登録済みの別表記・組み込みの別表記（DAISO ⇔ ダイソー など）
    const names = [r.store, r.store_brand];
    const entry = (r.store_brand_id && byId.get(r.store_brand_id)) ||
      ((r.store_brand || r.store) ? findStoreEntry(r.store_brand || r.store, stores) : null);
    if (entry) names.push(entry.name, ...(entry.aliases || []));
    names.slice().forEach(n => {
      const g = n ? _builtinStoreGroupOf(n) : -1;
      if (g >= 0) names.push(...BUILTIN_STORE_GROUPS[g]);
    });
    // 店名（収入はカテゴリ名）の一致は、一覧の太字の店名にマーカーを付けて示す（fields には入れない）
    const storeHit = names.some(has) || (!r.store && has(storeDisplayName(r)));
    // 日付・時刻（「2026-10-16」「2026/10/16」「10月16日」のどれでも）
    if (r.date) {
      const [y, m, d] = r.date.split('-').map(Number);
      if ([r.date, `${y}年${m}月${d}日`, `${m}月${d}日`, `${m}/${d}`, r.time].some(has)) {
        fields.push(`日付：${r.date}${r.time ? ' ' + r.time : ''}`);
      }
    }
    // 合計金額
    const tot = effectiveTotal(r);
    if (has(r.total) || has(tot)) fields.push(`合計：¥${Math.abs(tot).toLocaleString()}`);
    // 商品：商品名・中カテゴリ・小カテゴリ・金額
    const items = (r.items || []).filter(it =>
      has(it.name) || has(resolveMiddleName(it)) || has(it.middle_category) || has(it.small_category) || has(it.price));
    if (!storeHit && fields.length === 0 && items.length === 0) return null;
    return { storeHit, fields, items };
  };
}

// ===== 検索の一致箇所にマーカーを引く =====
// text のうち query に一致する範囲を [開始, 終了) の配列で返す（text の文字位置）
// 一致判定は検索（_histSearchNorm）と同じ正規化：かなカナ・全角半角・大小文字・空白や記号の違いを無視
export function _searchMarkRanges(text, query) {
  const q = _histSearchNorm(query);
  const s = String(text ?? '');
  if (!q || !s) return [];
  // 1文字ずつ正規化する（半角ｶﾞの「ﾞ」などの結合文字は前の文字とまとめて正規化）
  const units = [];
  let off = 0;
  for (const ch of s) {
    const isComb = /^\p{M}/u.test(ch.normalize('NFKC'));
    if (isComb && units.length) units[units.length - 1].end += ch.length;
    else units.push({ start: off, end: off + ch.length });
    off += ch.length;
  }
  // 正規化後の各文字が元のどの文字（unit）から来たかの対応表
  let norm = '';
  const map = [];
  units.forEach((u, i) => {
    const n = _histSearchNorm(s.slice(u.start, u.end));
    norm += n;
    for (let k = 0; k < n.length; k++) map.push(i);
  });
  const ranges = [];
  let from = 0, idx;
  while ((idx = norm.indexOf(q, from)) !== -1) {
    const a = units[map[idx]].start;
    const b = units[map[idx + q.length - 1]].end;
    const last = ranges[ranges.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else ranges.push([a, b]);
    from = idx + q.length;
  }
  return ranges;
}

// 一致箇所を <mark class="search-mark"> で囲んだHTML（text はエスケープ前の文字列）
// whole=true なら、文字列としては一致しない場合（別表記での一致など）に全体へマーカーを引く
export function _markSearchHtml(text, query, whole = false) {
  const s = String(text ?? '');
  const ranges = query ? _searchMarkRanges(s, query) : [];
  if (!ranges.length) {
    return whole && s ? `<mark class="search-mark">${escHtml(s)}</mark>` : escHtml(s);
  }
  let out = '', last = 0;
  ranges.forEach(([a, b]) => {
    out += escHtml(s.slice(last, a)) + `<mark class="search-mark">${escHtml(s.slice(a, b))}</mark>`;
    last = b;
  });
  return out + escHtml(s.slice(last));
}

// 店名の表示HTML（店名で一致していればマーカー。別表記での一致なら店名全体に）
export function _searchStoreHtml(r, query, storeHit) {
  const name = storeDisplayName(r);
  return storeHit ? _markSearchHtml(name, query, true) : escHtml(name);
}

// 一致した商品1件の表示HTML：商品名に一致箇所があれば商品名に、カテゴリや金額での一致ならその部分に添えてマーカー
function _searchItemLabelHtml(item, query) {
  const name = item.name || '—';
  if (_searchMarkRanges(name, query).length) return _markSearchHtml(name, query);
  const cat = resolveCatLabel(item) || '';
  if (_searchMarkRanges(cat, query).length) {
    return `${escHtml(name)} <span class="search-hit-sub">（${_markSearchHtml(cat, query)}）</span>`;
  }
  const priceStr = `¥${(item.price || 0).toLocaleString()}`;
  if (_searchMarkRanges(priceStr, query).length) {
    return `${escHtml(name)} <span class="search-hit-sub">（${_markSearchHtml(priceStr, query)}）</span>`;
  }
  return _markSearchHtml(name, query, true);
}

// 店名の下に出す「一致した日付・金額・商品」のHTML（m は buildReceiptSearcher の結果）
export function _searchMatchSummaryHtml(m, query, maxItems = 3) {
  if (!m) return '';
  const fields = m.fields || [];
  const items = m.items || [];
  if (!fields.length && !items.length) return '';
  const lines = [
    ...fields.map(f => `<span class="search-hit-line">• ${_markSearchHtml(f, query)}</span>`),
    ...items.slice(0, maxItems).map(it => `<span class="search-hit-line">• ${_searchItemLabelHtml(it, query)}</span>`),
  ];
  if (items.length > maxItems) lines.push(`<span class="search-hit-line search-hit-sub">…他${items.length - maxItems}件</span>`);
  return `<div class="search-hit-items">${lines.join('')}</div>`;
}
