// 解析結果の補正（収入商品・合計行・外税）
import { INCOME_POINT_CAT } from '../income/income-categories.js';
import { incomeCategoryNames, normalizeItemEntryType } from '../income/mixed-receipt.js';

// スキャン結果の収入の商品（ポイント利用など）を整える：
// entry_type=income と言われたのに収入カテゴリでなければ「ポイント」か「その他収入」にし、金額はマイナスにそろえる
export function _normalizeScannedIncomeItems(data) {
  if (!data || !Array.isArray(data.items)) return;
  const names = incomeCategoryNames();
  data.items.forEach(it => {
    if (it.entry_type === 'income' && !names.has(it.middle_category)) {
      it.middle_category = /ポイント|ﾎﾟｲﾝﾄ|point/i.test(it.name || '') && names.has(INCOME_POINT_CAT)
        ? INCOME_POINT_CAT : 'その他収入';
    }
    if (it.entry_type !== 'income' && !names.has(it.middle_category)) delete it.entry_type;
    const inc = names.has(it.middle_category);
    if (inc) it.middle_category_id = null;
    normalizeItemEntryType(it, inc);
  });
}

// Geminiが「合計」行を商品として items に混入させてしまうケースへの対処。
// 該当行を items から除外し、その金額を正式な合計として採用する（items の二重計上を防ぐ）。
export function stripTotalRowFromItems(data) {
  if (!data || !Array.isArray(data.items) || data.items.length === 0) return;
  const totalNamePattern = /^(合計|合計金額|お会計|お買上金額|お買い上げ金額|お支払い?金額|税込合計|total)$/i;
  const kept = [];
  let matchedPrice = null;
  data.items.forEach(item => {
    const name = (item && item.name || '').trim();
    if (totalNamePattern.test(name) && typeof item.price === 'number') {
      // 複数マッチした場合は金額が大きい方（税込合計である可能性が高い）を採用
      if (matchedPrice === null || item.price > matchedPrice) matchedPrice = item.price;
    } else {
      kept.push(item);
    }
  });
  if (matchedPrice !== null) {
    data.items = kept;
    data.total = matchedPrice;
  }
}

// ===== 外税（税抜表示）レシートの補正 =====
// Gemini には印字どおりの（税抜の）金額と税率別の税額だけを読ませ、計算はアプリ側で行う。
// 1. 単価×個数 が price と食い違っていて、直すと合計と整合するなら price を直す（例：2コX単198 → 398 と誤読）
// 2. total − items合計 の差（＝外税額）を external_tax として記録する（商品の金額は税抜のまま）
// 戻り値：補正内容の説明（補正なしは null）
export function reconcileReceiptTax(data) {
  if (!data || !Array.isArray(data.items) || data.items.length === 0) return null;
  const num = v => {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string') {
      const t = v.replace(/[,，¥￥円\s]/g, '');
      return (t !== '' && isFinite(+t)) ? +t : null;
    }
    return null;
  };
  const names = incomeCategoryNames();
  const isInc = it => it.entry_type === 'income' || names.has(it.middle_category);
  const items = data.items;
  items.forEach(it => { const p = num(it.price); it.price = p === null ? 0 : Math.round(p); });
  const sumPrices = () => items.reduce((s, i) => s + (i.price || 0), 0);

  const total = num(data.total);
  const taxLines = (Array.isArray(data.tax_lines) ? data.tax_lines : [])
    .map(t => ({ rate: num(t && t.rate), tax: num(t && t.tax) }))
    .filter(t => t.tax !== null && t.tax > 0);
  const taxSum = taxLines.reduce((s, t) => s + t.tax, 0);
  const external = data.tax_type === '外税' && taxSum > 0;
  const notes = [];

  // 1. 単価×個数の検算（合計と整合する直し方が1つだけ見つかったときに限り適用）
  if (total !== null) {
    const diff = sumPrices() - (total - (external ? taxSum : 0));
    if (diff !== 0) {
      const cands = items.filter(it => {
        const u = num(it.unit_price), q = parseInt(it.quantity, 10) || 1;
        return !isInc(it) && u !== null && u > 0 && it.price - u * q === diff;
      });
      if (cands.length === 1) {
        const it = cands[0];
        const fixed = num(it.unit_price) * (parseInt(it.quantity, 10) || 1);
        notes.push(`「${it.name}」を¥${it.price.toLocaleString()}→¥${fixed.toLocaleString()}に修正`);
        it.price = fixed;
      }
    }
  }

  // 2. 外税：商品は印字どおりの税抜金額のまま保存し、合計（税込）との差を外税として記録する
  //    （画面では「税」の行として見せ、集計では receiptTaxShares で商品へ按分する）
  const delta = total !== null ? total - sumPrices() : 0;
  const targets = items.filter(it => !isInc(it) && it.price > 0);
  const base = targets.reduce((s, it) => s + it.price, 0);
  // 外税と明示されている、または差額が読み取った税額と一致するときだけ。差額が税率の範囲を超えるなら読み漏れとみなす
  const looksTax = external || (taxSum > 0 && Math.abs(delta - taxSum) <= 1);
  if (delta > 0 && base > 0 && looksTax && delta <= Math.ceil(base * 0.1) + targets.length + 1) {
    data.external_tax = delta;
    notes.push(`外税¥${delta.toLocaleString()}を「税」として計上しました`);
  }

  // 解析用の一時項目は保存しない
  delete data.tax_type;
  delete data.tax_lines;
  items.forEach(it => { delete it.unit_price; delete it.tax_rate; });
  return notes.length ? notes.join('、') : null;
}
