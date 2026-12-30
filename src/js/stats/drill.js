// カテゴリの掘り下げ（大→中→小）と戻る操作
import { dataState, statsState } from '../state.js';
import { resolveMidId, resolveMiddleName } from '../categories/category-def.js';
import { _handlingPopstate, _pushNavState } from '../core/navigation.js';
import { dbGetAll } from '../core/receipts-db.js';
import { _statItemAmount } from '../receipts/receipt-calc.js';
import { _isGhostClick, destroyChart, renderChart } from './chart-main.js';
import { CHART_COLORS, cssVar } from './chart-theme.js';
import {
  renderLargeDrillReceipts, renderMiddleDrillReceipts, renderSmallDrillReceipts,
} from './drill-receipts.js';
import { _keepStatsScroll } from './keep-scroll.js';
import { filterByPeriod } from './period.js';
import { renderStats } from './stats-view.js';
import { _trackAfterDrillDown, _trackAfterDrillUp, _trackRestoring } from '../track/track-drill.js';

async function _drillDownBase(label) {
  // 収入モードは大カテゴリのみ（中小カテゴリなし）→ドリル不可
  if (statsState.statType === 'income') return;

  const all = await dbGetAll('receipts');
  let records = filterByPeriod(all, statsState.period);
  // 支出/収入フィルタ（renderStatsと同じ）
  if (statsState.statType === 'income') {
    records = records.filter(r => r.entry_type === 'income');
  } else {
    records = records.filter(r => !r.entry_type || r.entry_type === 'expense');
  }

  // 大カテゴリ → 中カテゴリのドリル
  if (!statsState.drillLarge && dataState.largeDef && dataState.largeDef.length > 0) {
    statsState.drillLarge = label;
    // 集計側と同じロジック：中カテゴリid→大カテゴリ名マップを構築
    const midIdToLarge = {};
    for (const ld of dataState.largeDef) {
      for (const midId of (ld.middles || [])) {
        midIdToLarge[midId] = ld.large;
      }
    }
    const isUnclassified = label === '未分類';
    // 集計側と完全に同じロジックで largeMap と midMap を同時に構築
    const _largeCheck = {};
    const midMap = {};
    records.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const isIncomeItem = r.entry_type === 'income';
        const midId = isIncomeItem ? null : resolveMidId(item);
        const itemLarge = isIncomeItem ? '収入' : ((midId && midIdToLarge[midId]) || '未分類');
        if (statsState.statType !== 'income' && isIncomeItem) return;
        _largeCheck[itemLarge] = (_largeCheck[itemLarge] || 0) + _statItemAmount(r, item) * ratio;
        if (itemLarge !== label) return;
        // 収入アイテムは middle_category を直接中カテゴリ名として使う
        const midName = isIncomeItem
          ? (item.middle_category || 'その他収入')
          : (resolveMiddleName(item) || 'その他');
        midMap[midName] = (midMap[midName] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
    console.log('[DEBUG] 集計再計算 largeMap:', JSON.stringify(Object.fromEntries(Object.entries(_largeCheck).map(([k,v])=>[k,Math.ceil(v)]))));
    console.log('[DEBUG] midMap合計:', Math.ceil(Object.values(midMap).reduce((s,v)=>s+v,0)), '各:', JSON.stringify(Object.fromEntries(Object.entries(midMap).map(([k,v])=>[k,Math.ceil(v)]))));
    Object.keys(midMap).forEach(k => { midMap[k] = Math.max(0, Math.ceil(midMap[k])); });
    statsState.chartMap = midMap;
    statsState.chartTitle = `${label} › 中カテゴリ別`;
    statsState.isDrill = true;
    renderChart(midMap, statsState.chartTitle, true);
    await renderLargeDrillReceipts(label, midIdToLarge, records);
    return;
  }

  // 中カテゴリ → 小カテゴリのドリル
  const middle = label;
  statsState.drillMiddle = middle;
  const smallMap = {};
  records.forEach(r => {
    const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
    (r.items || [])
      .filter(item => resolveMiddleName(item) === middle)
      .forEach(item => {
        const key = item.small_category || 'その他';
        smallMap[key] = (smallMap[key] || 0) + _statItemAmount(r, item) * ratio;
      });
  });
  Object.keys(smallMap).forEach(k => { smallMap[k] = Math.max(0, Math.ceil(smallMap[k])); });

  // レシートリストをリセット
  document.getElementById('stats-receipt-list-section').style.display = 'none';
  document.getElementById('stats-receipt-list').innerHTML = '';

  // 小カテゴリ棒グラフを描画（クリックでレシートリスト表示）
  statsState.chartMap = smallMap;
  statsState.chartTitle = statsState.drillLarge ? `${statsState.drillLarge} › ${middle} › 小カテゴリ別` : `${middle} › 小カテゴリ別`;
  statsState.isDrill = true;

  const sorted = Object.entries(smallMap).sort((a, b) => b[1] - a[1]);
  const labels = sorted.map(e => e[0]);
  const values = sorted.map(e => e[1]);
  const total = values.reduce((s, v) => s + v, 0);

  document.getElementById('chart-title').textContent = statsState.chartTitle;
  document.getElementById('chart-back-btn').classList.add('visible');
  document.getElementById('chart-hint').style.display = 'block';
  document.getElementById('chart-hint').textContent = 'タップすると該当レシートを表示';

  destroyChart();

  const canvas = document.getElementById('stats-chart');
  const BAR_HEIGHT = 36;
  const PADDING = 60;
  canvas.style.height = (labels.length * BAR_HEIGHT + PADDING) + 'px';
  const ctx = canvas.getContext('2d');

  statsState.chart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length] + 'cc'),
        borderColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
        borderWidth: 1,
        borderRadius: 4,
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => {
              const val = ctx.parsed.x;
              const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
              return ` ¥${val.toLocaleString()} (${pct}%)`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: cssVar('--text-dim'), callback: v => '¥' + v.toLocaleString() },
          grid: { color: cssVar('--border') }
        },
        y: {
          ticks: { color: cssVar('--text'), font: { size: 12 } },
          grid: { color: cssVar('--border') }
        }
      },
      onClick: async (evt, elements) => {
        if (!elements.length) return;
        await renderSmallDrillReceipts(middle, labels[elements[0].index]);
      }
    }
  });

  // Y軸ラベル（カテゴリ名）タップ対応：Chart.jsのonClickが拾わない領域をcanvasで直接検知
  canvas.addEventListener('click', _makeSmallBarHitHandler(middle, labels));
  canvas.addEventListener('touchstart', _makeSmallBarHitHandler(middle, labels), { passive: true });

  // 中カテゴリに該当するレシート一覧を表示
  await renderMiddleDrillReceipts(middle, records);
}

// カテゴリをタップして1段掘り下げる
export function drillDown(label) {
  return _keepStatsScroll(async () => {
    await _drillDownBase(label);
    // 追跡のドリル位置復元中は積まない（最初に掘ったときの履歴が残っているため）
    if (!_trackRestoring) _pushNavState('stats-drill');
    await _trackAfterDrillDown();
  });
}

function _makeSmallBarHitHandler(middle, labels) {
  return async function(e) {
    if (!statsState.chart) return;
    const yScale = statsState.chart.scales.y;
    if (!yScale) return;

    const rect = statsState.chart.canvas.getBoundingClientRect();
    if (_isGhostClick(e)) return; // タッチ直後の click は無視（二重ドリル防止）
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const offsetY = clientY - rect.top;
    const offsetX = clientX - rect.left;

    // Y軸ラベル領域（バーより左側）のみ対象
    const chartAreaLeft = statsState.chart.chartArea.left;
    if (offsetX >= chartAreaLeft) return; // バー側はChart.jsのonClickに任せる

    for (let i = 0; i < labels.length; i++) {
      const cy = yScale.getPixelForValue(i);
      if (offsetY >= cy - 18 && offsetY <= cy + 18) {
        await renderSmallDrillReceipts(middle, labels[i]);
        return;
      }
    }
  };
}
async function _drillUpBase() {
  document.getElementById('stats-receipt-list-section').style.display = 'none';
  document.getElementById('stats-receipt-list').innerHTML = '';
  const all = await dbGetAll('receipts');
  const records = filterByPeriod(all, statsState.period);

  // 小カテゴリ表示中 → 中カテゴリ表示に戻る
  if (statsState.drillMiddle && statsState.drillLarge) {
    statsState.drillMiddle = null;
    // drillLargeの大カテゴリに属する中カテゴリ集計を再表示
    const ldEntry = dataState.largeDef.find(ld => ld.large === statsState.drillLarge);
    const midIds = new Set(ldEntry ? ldEntry.middles : []);
    const midMap = {};
    records.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const midName = resolveMiddleName(item);
        const midEntry = dataState.categoryDef.find(m => m.middle === midName);
        if (!midEntry || !midIds.has(midEntry.id)) return;
        midMap[midName] = (midMap[midName] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
    Object.keys(midMap).forEach(k => { midMap[k] = Math.max(0, Math.ceil(midMap[k])); });
    statsState.chartTitle = `${statsState.drillLarge} › 中カテゴリ別`;
    statsState.isDrill = true;
    renderChart(midMap, statsState.chartTitle, true);
    return;
  }

  // 中カテゴリ表示中（largeDef使用時）→ 大カテゴリ表示に戻る
  if (statsState.drillLarge) {
    statsState.drillLarge = null;
    statsState.drillMiddle = null;
    statsState.isDrill = false;
    renderStats(records);
    return;
  }

  // largeDef未使用時の従来動作（中→トップ）
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  statsState.isDrill = false;
  renderStats(records);
}

export function _drillUpInner() {
  return _keepStatsScroll(async () => {
    await _drillUpBase();
    await _trackAfterDrillUp();
  });
}

export async function drillUp() {
  if (_handlingPopstate) { await _drillUpInner(); return; }
  history.back(); // popstate 経由で _drillUpInner が呼ばれる
}
