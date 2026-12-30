// カテゴリ追跡の集計。DOM に触れない計算
import { dataState, statsState } from '../state.js';
import { resolveMidId, resolveMiddleName } from '../categories/category-def.js';
import { dbGetAll } from '../core/receipts-db.js';
import { _statItemAmount, itemQty } from '../receipts/receipt-calc.js';
import { filterByPeriod, getPeriodRange } from '../stats/period.js';
import { filterByStatType } from '../stats/stats-view.js';

// ===== カテゴリ追跡：集計ロジック（描画は track-chart.js） =====
// 日付は r.date（'YYYY-MM-DD'）の文字列で扱う（new Date('YYYY-MM-DD') はUTC解釈で日付がずれうるため）
function _trackPad(n) { return String(n).padStart(2, '0'); }
function _trackDateStr(d) { return `${d.getFullYear()}-${_trackPad(d.getMonth() + 1)}-${_trackPad(d.getDate())}`; }

// 追跡の対象期間 {from, to}（ローカル時刻の Date）。全期間はデータ上の最古日〜今日
export function getTrackRange(period, records) {
  if (period === 'all') {
    const dates = (records || []).map(r => r.date).filter(Boolean).sort();
    const now = new Date();
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!dates.length) return { from: to, to };
    const [y, m, d] = dates[0].split('-').map(Number);
    const last = dates[dates.length - 1].split('-').map(Number);
    const lastDate = new Date(last[0], last[1] - 1, last[2]);
    return { from: new Date(y, m - 1, d), to: lastDate > to ? lastDate : to };
  }
  const { from, to } = getPeriodRange(period);
  return {
    from: new Date(from.getFullYear(), from.getMonth(), from.getDate()),
    to:   new Date(to.getFullYear(),   to.getMonth(),   to.getDate())
  };
}

// 1つ下の単位：'day' | 'month' | 'year'
function decideTrackUnit(period, from, to) {
  if (period === 'yearly') return 'month';
  if (period === 'yearmonth' || period === 'week') return 'day';
  // カスタム・全期間は長さで決める
  const days = Math.round((to - from) / 86400000) + 1;
  if (days <= 62) return 'day';
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;
  if (months <= 24) return 'month';
  return 'year';
}

// 日付文字列 → 単位のキー
function trackKeyOf(dateStr, unit) {
  if (!dateStr) return null;
  if (unit === 'year')  return dateStr.slice(0, 4);
  if (unit === 'month') return dateStr.slice(0, 7);
  return dateStr.slice(0, 10);
}

// from〜to を単位ごとの枠に分ける（購入のない枠も含める）
function buildTrackBuckets(from, to, unit) {
  const buckets = [];
  const sameYear = from.getFullYear() === to.getFullYear();
  if (unit === 'day') {
    const d = new Date(from);
    while (d <= to) {
      buckets.push({ key: _trackDateStr(d), label: `${d.getMonth() + 1}/${d.getDate()}`, value: 0 });
      d.setDate(d.getDate() + 1);
    }
  } else if (unit === 'month') {
    const d = new Date(from.getFullYear(), from.getMonth(), 1);
    const end = new Date(to.getFullYear(), to.getMonth(), 1);
    while (d <= end) {
      const key = `${d.getFullYear()}-${_trackPad(d.getMonth() + 1)}`;
      const label = sameYear ? `${d.getMonth() + 1}月` : `${String(d.getFullYear()).slice(2)}/${d.getMonth() + 1}`;
      buckets.push({ key, label, value: 0 });
      d.setMonth(d.getMonth() + 1);
    }
  } else {
    for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
      buckets.push({ key: String(y), label: `${y}年`, value: 0 });
    }
  }
  return buckets;
}

// 商品のカテゴリ名（renderStats の最上位グラフと同じ判定）
export function trackCategoryOf(item) {
  if (statsState.statType === 'income') return item.middle_category || 'その他収入';
  if (dataState.largeDef && dataState.largeDef.length > 0) {
    const midId = resolveMidId(item);
    for (const ld of dataState.largeDef) {
      if ((ld.middles || []).includes(midId)) return ld.large;
    }
    return '未分類';
  }
  return resolveMiddleName(item);
}

// records（期間・支出/収入で絞り込み済み）から、category の単位ごとの合計を出す
// 戻り値：{ unit, buckets:[{key,label,value}], total, undated }
//   value は表示用に切り上げ済み。total は既存グラフと同じく「未丸めの合計を最後に切り上げ」た値
//   undated は日付なしでどの枠にも入れられなかった金額（既存グラフには含まれる）
//   range を渡すと {from, to} をその範囲に置き換える（親カテゴリ非表示時の拡大用）
export function aggregateTrack(records, category, period, categoryOf = trackCategoryOf, range = null) {
  const { from, to } = range || getTrackRange(period, records);
  const unit = decideTrackUnit(period, from, to);
  const buckets = buildTrackBuckets(from, to, unit);
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  const raw = new Array(buckets.length).fill(0);
  let rawTotal = 0, undated = 0;
  (records || []).forEach(r => {
    const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
    const key = trackKeyOf(r.date, unit);
    (r.items || []).forEach(item => {
      if (categoryOf(item) !== category) return;
      const v = _statItemAmount(r, item) * ratio;
      rawTotal += v;
      const i = key != null ? index.get(key) : undefined;
      if (i === undefined) undated += v;
      else raw[i] += v;
    });
  });
  buckets.forEach((b, i) => { b.value = Math.ceil(raw[i]); });
  return { unit, buckets, total: Math.ceil(rawTotal), undated: Math.ceil(undated) };
}

// 単価の集計：枠ごとに「金額合計 ÷ 個数合計」（個数で重み付けした平均単価）
//   購入のない枠は null（点なし）。単価は店頭価格を見るため割り勘を反映しない
// 戻り値：{ unit, buckets:[{key,label,value,qty}], avg, qty, undatedQty }
export function aggregateTrackUnitPrice(records, match, period, range = null) {
  const { from, to } = range || getTrackRange(period, records);
  const unit = decideTrackUnit(period, from, to);
  const buckets = buildTrackBuckets(from, to, unit);
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  const sum = new Array(buckets.length).fill(0);
  const qty = new Array(buckets.length).fill(0);
  let allSum = 0, allQty = 0, undatedQty = 0;
  (records || []).forEach(r => {
    const key = trackKeyOf(r.date, unit);
    (r.items || []).forEach(item => {
      if (!match(item)) return;
      const q = itemQty(item);
      const v = _statItemAmount(r, item);
      allSum += v; allQty += q;
      const i = key != null ? index.get(key) : undefined;
      if (i === undefined) { undatedQty += q; return; }
      sum[i] += v; qty[i] += q;
    });
  });
  buckets.forEach((b, i) => {
    b.qty = qty[i];
    b.value = qty[i] > 0 ? Math.round(sum[i] / qty[i]) : null;
  });
  return { unit, buckets, avg: allQty > 0 ? Math.round(allSum / allQty) : null, qty: allQty, undatedQty };
}

// 確認用：コンソールで debugTrack('食費') と打つと、単位ごとの合計と既存グラフの値を突き合わせる
export async function debugTrack(category) {
  const all = await dbGetAll('receipts');
  const records = filterByStatType(filterByPeriod(all, statsState.period));
  const res = aggregateTrack(records, category, statsState.period);
  console.table(res.buckets.filter(b => b.value > 0));
  const bucketSum = res.buckets.reduce((s, b) => s + b.value, 0);
  const chartVal = statsState.chartMap ? statsState.chartMap[category] : undefined;
  console.log(`単位=${res.unit} 枠数=${res.buckets.length} 枠の合計=${bucketSum} 日付なし=${res.undated} 合計=${res.total} 既存グラフ=${chartVal}`);
  return res;
}
