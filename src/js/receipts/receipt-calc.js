// レシートの金額計算（個数・外税・割り勘）。DOM に触れない純粋な計算
import { incomeCategoryNames, itemIsIncome } from '../income/mixed-receipt.js';

// ===== 詳細表示・編集 =====

// 個数（未設定・不正値は1）
export function itemQty(item) {
  const q = parseInt(item && item.quantity, 10);
  return q >= 1 ? q : 1;
}
// 商品の quantity を「1以上の整数」にそろえる（個数のない旧データ・文字列・不正値の補正）
export function withQuantity(item) {
  return { ...item, quantity: itemQty(item) };
}
export function recordWithQuantity(r) {
  return Array.isArray(r.items) ? { ...r, items: r.items.map(withQuantity) } : r;
}

// 個数2以上なら「(¥単価×個数)」のHTMLを返す（金額の左に置く）
export function unitPriceHtml(item) {
  const q = itemQty(item);
  if (q < 2) return '';
  const unit = Math.round((item.price || 0) / q);
  return `<span class="item-unit-price">(¥${unit.toLocaleString()}×${q})</span>`;
}

// 集計用の商品金額。収入（マイナスで保存）は正の値に直し、
// 支出は割引・ポイント利用などのマイナス商品を符号のまま差し引く
export function _statItemAmount(r, item) {
  const p = (item && item.price) || 0;
  if (r && r.entry_type === 'income') return Math.abs(p);
  return p + (receiptTaxShares(r).get(item) || 0);
}

// ===== 外税（税抜表示レシート）の「税」 =====
// 商品は税抜で保存し、合計（税込）− 商品合計 の差を「税」とみなす。
// isTax：差額が税として妥当な範囲（商品合計の約10%以内）か。範囲外は商品の登録漏れなどの「差額」として扱う
export function receiptTaxInfo(r) {
  const items = (r && r.items) || [];
  const sum = items.reduce((s, i) => s + (i.price || 0), 0);
  const diff = (r && r.entry_type !== 'income' && r.total && r.total > sum) ? r.total - sum : 0;
  if (!diff) return { diff: 0, isTax: false, targets: [], base: 0 };
  const names = incomeCategoryNames();
  const targets = items.filter(it => !itemIsIncome(r, it, names) && (it.price || 0) > 0);
  const base = targets.reduce((s, it) => s + it.price, 0);
  const isTax = base > 0 && diff <= Math.ceil(base * 0.1) + targets.length + 1;
  return { diff, isTax, targets, base };
}

// 集計用：「税」を支出の商品へ金額比で按分した Map(item → 税額)。税として妥当でない差額は配らない
const _taxShareCache = new WeakMap();
function receiptTaxShares(r) {
  if (!r || !r.items) return new Map();
  const sum = r.items.reduce((s, i) => s + (i.price || 0), 0);
  const key = `${r.total}|${sum}|${r.items.length}|${r.entry_type}`;
  const cached = _taxShareCache.get(r);
  if (cached && cached.key === key) return cached.map;
  const map = new Map();
  const { diff, isTax, targets, base } = receiptTaxInfo(r);
  if (isTax) targets.forEach(it => map.set(it, diff * it.price / base));
  _taxShareCache.set(r, { key, map });
  return map;
}

// 商品の編集・削除で合計を計算し直すとき、元の「税」（合計 − 商品合計）を保つ
export function receiptExtraOf(r) {
  const sum = ((r && r.items) || []).reduce((s, i) => s + (i.price || 0), 0);
  return (r && r.total && r.total > sum) ? r.total - sum : 0;
}

// 詳細・解析結果に出す表示専用の「税」行
export function taxRowHtml(r, splitOn, splitCount) {
  const { diff, isTax } = receiptTaxInfo(r);
  if (!diff) return '';
  const label = isTax ? '税' : '差額';
  const sub = isTax ? '外税（商品の金額は税抜）' : '合計と商品の合計の差（商品の登録漏れなど）';
  const splitHtml = splitOn
    ? `<div class="detail-item-split">÷${splitCount} = ¥${Math.ceil(diff / splitCount).toLocaleString()}</div>` : '';
  return `<div class="detail-item-row tax-row">
      <div class="detail-item-left">
        <div class="detail-item-name">${label}</div>
        <span class="detail-item-cat">${sub}</span>
      </div>
      <div class="detail-item-price-block">
        <div class="detail-item-price">¥${diff.toLocaleString()}</div>
        ${splitHtml}
      </div>
      <span class="item-edit-btn tax-row-spacer"></span>
    </div>`;
}

// 割り勘考慮の実質負担合計を返す
export function effectiveTotal(r) {
  const itemsSum = (r.items || []).reduce((s, i) => s + (i.price || 0), 0);
  // r.total（Geminiが返した税込合計）が items 合計より大きい場合（税抜price問題）は r.total を優先
  const raw = (r.total && r.total > itemsSum) ? r.total : (itemsSum || r.total || 0);
  if (!r.split_enabled) return raw;
  return Math.ceil(raw / (r.split_count || 2));
}
