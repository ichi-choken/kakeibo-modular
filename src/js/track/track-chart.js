// カテゴリ追跡の折れ線グラフ
import { dataState, statsState, trackState } from '../state.js';
import { resolveMiddleName } from '../categories/category-def.js';
import { dbGetAll } from '../core/receipts-db.js';
import { cssVar } from '../stats/chart-theme.js';
import { filterByPeriod } from '../stats/period.js';
import { filterByStatType } from '../stats/stats-view.js';
import {
  aggregateTrack, aggregateTrackUnitPrice, getTrackRange, trackCategoryOf,
} from './track-aggregate.js';

// 追跡エリアの表示状態をモードに合わせる
export function _syncTrackSection() {
  const sec = document.getElementById('stats-track-section');
  if (!sec) return;
  sec.style.display = statsState.groupMode === 'track' ? 'block' : 'none';
}
export let trackChart = null;
let trackShowUnitPrice = false; // 単価推移トグル（オン：単価／オフ：合計）
const TRACK_UNIT_LABEL = { day: '日別', month: '月別', year: '年別' };
const TRACK_PARENT_COLOR = '#57d4ff'; // 親カテゴリの線（選択中の線はテーマのアクセント色）
let trackShowParent = false; // 親カテゴリトグル（オン：1つ上のカテゴリも重ねる／オフ：選択中のみ・横軸を拡大）

export function _trackTop(name)    { return { kind: 'top', name, match: item => trackCategoryOf(item) === name }; }
function _trackMiddle(name) { return { kind: 'middle', name, match: item => resolveMiddleName(item) === name }; }
export function _trackSmall(middle, small) {
  return { kind: 'small', name: small, middle,
    match: item => resolveMiddleName(item) === middle && (item.small_category || 'その他') === small };
}

export function toggleTrackUnitPrice() {
  trackShowUnitPrice = !trackShowUnitPrice;
  const btn = document.getElementById('track-unit-toggle');
  btn.classList.toggle('active', trackShowUnitPrice);
  btn.setAttribute('aria-pressed', String(trackShowUnitPrice));
  refreshTrack();
}

export function toggleTrackParent() {
  trackShowParent = !trackShowParent;
  const btn = document.getElementById('track-parent-toggle');
  btn.classList.toggle('active', trackShowParent);
  btn.setAttribute('aria-pressed', String(trackShowParent));
  refreshTrack();
}

// match に当たる商品がある日付の最初〜最後（ローカル時刻の Date）。1件もなければ null
function _trackDataRange(records, match) {
  let min = null, max = null;
  (records || []).forEach(r => {
    if (!r.date || !(r.items || []).some(match)) return;
    const d = r.date.slice(0, 10);
    if (min === null || d < min) min = d;
    if (max === null || d > max) max = d;
  });
  if (min === null) return null;
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  return { from: toDate(min), to: toDate(max) };
}

export function clearTrack() {
  trackState.path = [];
  trackState.drillState = null;
  const pt = document.getElementById('track-parent-toggle');
  if (pt) pt.style.display = 'none';
  if (trackChart) { trackChart.destroy(); trackChart = null; }
  const c = document.getElementById('track-chart-container');
  if (c) c.style.display = 'none';
  document.getElementById('track-title').textContent = '📈 カテゴリ追跡';
  const hint = document.getElementById('track-hint');
  hint.textContent = '上のグラフからカテゴリを選ぶと、ここに期間内の推移を表示します';
  hint.style.display = 'block';
}

export async function renderTrack() {
  if (statsState.groupMode !== 'track' || trackState.path.length === 0) return;
  _syncTrackSection();
  const all = await dbGetAll('receipts');
  const records = filterByStatType(filterByPeriod(all, statsState.period));
  const HIT = '\u0000hit';
  const unitMode = trackShowUnitPrice;
  // 表示するのは「選択中＋1つ親」まで（大›中›小 なら 中 と 小）
  const shown = trackState.path.slice(-2);
  const hasParent = shown.length > 1;
  document.getElementById('track-parent-toggle').style.display = hasParent ? '' : 'none';
  const lines = hasParent && !trackShowParent ? shown.slice(-1) : shown;
  // 親を消したときは選択中カテゴリの最初の購入日から横軸を始める（刻みもその範囲で決め直す）
  //   終点は期間の終わりのまま。最後の購入以降も「0円（単価モードは点なし）」として表示するため
  let range = null;
  if (hasParent && !trackShowParent) {
    const dr = _trackDataRange(records, lines[0].match);
    if (dr) range = { from: dr.from, to: getTrackRange(statsState.period, records).to };
  }
  const results = lines.map(p => unitMode
    ? aggregateTrackUnitPrice(records, p.match, statsState.period, range)
    : aggregateTrack(records, HIT, statsState.period, item => p.match(item) ? HIT : null, range));
  const unit = results[0].unit;
  const labels = results[0].buckets.map(b => b.label);
  const multi = lines.length > 1;
  const yen = v => v == null ? '—' : `¥${v.toLocaleString()}`;

  document.getElementById('track-title').textContent =
    `📈 ${trackState.path.map(p => p.name).join(' › ')}の${unitMode ? '単価推移' : '推移'}（${TRACK_UNIT_LABEL[unit]}）`;
  const hint = document.getElementById('track-hint');
  if (unitMode) {
    const avgs = lines.map((p, i) => (multi ? `${p.name} ` : '') + yen(results[i].avg) + `（${results[i].qty}個）`);
    const undatedQty = results[0].undatedQty;
    hint.textContent = `期間平均単価 ${avgs.join(' / ')}` +
      (undatedQty > 0 ? `（日付なし ${undatedQty}個は線に含まれません）` : '');
  } else {
    const totals = lines.map((p, i) => (multi ? `${p.name} ` : '') + yen(results[i].total));
    const undated = results[0].undated;
    hint.textContent = `期間合計 ${totals.join(' / ')}` +
      (undated > 0 ? `（日付なし ¥${undated.toLocaleString()} は線に含まれません）` : '');
  }
  hint.style.display = 'block';

  const container = document.getElementById('track-chart-container');
  container.style.display = 'block';
  container.style.height = multi ? '270px' : '240px'; // 凡例のぶん少し高く
  if (trackChart) { trackChart.destroy(); trackChart = null; }
  const accent = cssVar('--accent') || '#c8ff57';
  const many = labels.length > 31;
  const datasets = lines.map((p, i) => {
    const isCurrent = i === lines.length - 1; // 最後が選択中のカテゴリ
    const color = isCurrent ? accent : TRACK_PARENT_COLOR;
    return {
      label: p.name,
      data: results[i].buckets.map(b => b.value),
      borderColor: color,
      backgroundColor: color,
      borderWidth: isCurrent ? 2.5 : 2,
      order: isCurrent ? 0 : 1, // 選択中の線を手前に描く
      pointRadius: many ? 2 : 3,
      pointHoverRadius: 5,
      tension: 0,
      fill: false,
      spanGaps: true, // 単価モードの「購入なし」(null) は飛ばして前後をつなぐ
      _qty: results[i].buckets.map(b => b.qty)
    };
  });
  trackChart = new Chart(document.getElementById('track-chart').getContext('2d'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: multi,
          position: 'top',
          labels: { color: cssVar('--text'), boxWidth: 12, font: { size: 11 } }
        },
        tooltip: {
          filter: ctx => ctx.parsed.y != null,
          callbacks: {
            label: ctx => {
              const base = ` ${ctx.dataset.label} ¥${(ctx.parsed.y || 0).toLocaleString()}`;
              const q = ctx.dataset._qty && ctx.dataset._qty[ctx.dataIndex];
              return unitMode && q ? `${base}（${q}個）` : base;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: cssVar('--text-dim'), font: { size: 10 }, autoSkip: true, maxTicksLimit: 8, maxRotation: 0 },
          grid: { display: false }
        },
        y: {
          beginAtZero: !unitMode, // 単価は変化を見たいので0始まりにしない
          grace: unitMode ? '10%' : 0,
          ticks: { color: cssVar('--text-dim'), font: { size: 10 }, callback: v => '¥' + Number(v).toLocaleString() },
          grid: { color: cssVar('--border') }
        }
      }
    }
  });
}

// 追跡中なら今の期間で描き直す（期間変更・編集後の再描画用）
export async function refreshTrack() {
  if (statsState.groupMode === 'track' && trackState.path.length > 0) await renderTrack();
}

// ドリル状態（drillLarge / drillMiddle）から追跡の線を組み立て直す
// タップの順番やタイミング（touchstart と click の二重発火など）に左右されないよう、操作後の状態だけで決める
//   top    : 大カテゴリ（大カテゴリ未設定なら中カテゴリ）。一番上まで戻っても直前の top は残す
//   middle : 大カテゴリ設定時、中カテゴリの小カテゴリ表示中だけ
//   small  : 同じ中カテゴリの小カテゴリを選んでいる間だけ残す
export function _syncTrackPathFromDrill() {
  const useLarge = dataState.largeDef && dataState.largeDef.length > 0;
  const topName = useLarge ? statsState.drillLarge : statsState.drillMiddle;
  const prevTop = trackState.path.find(p => p.kind === 'top');
  const prevSmall = trackState.path.find(p => p.kind === 'small');
  const next = [];
  if (topName) next.push(prevTop && prevTop.name === topName ? prevTop : _trackTop(topName));
  else if (prevTop) next.push(prevTop);                 // 一番上に戻っても選んだカテゴリは残す
  if (useLarge && statsState.drillLarge && statsState.drillMiddle) next.push(_trackMiddle(statsState.drillMiddle));
  if (prevSmall && statsState.drillMiddle && prevSmall.middle === statsState.drillMiddle) next.push(prevSmall);
  trackState.path = next;
}
