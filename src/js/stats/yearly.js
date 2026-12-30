// 年間の月別グラフ
import { dataState, statsState } from '../state.js';
import { resolveMidId, resolveMiddleName } from '../categories/category-def.js';
import { closeModal, openModal } from '../core/navigation.js';
import { dbGetAll } from '../core/receipts-db.js';
import { splitReceiptsForStats } from '../income/mixed-receipt.js';
import { _statItemAmount, effectiveTotal } from '../receipts/receipt-calc.js';
import { CHART_COLORS, cssVar } from './chart-theme.js';
import { _statTypeWord, loadStats, updateBalanceBar } from './stats-view.js';

let yearlyChartType = 'bar';
let yearlyChart = null;
let yearlyDetailChart = null;
let yearlyRecords = [];

export function openYearlyModal() {
  const now = new Date();
  const yearSel = document.getElementById('yearly-year');
  yearSel.innerHTML = '';
  for (let y = now.getFullYear(); y >= now.getFullYear() - 10; y--) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = y + '年';
    yearSel.appendChild(opt);
  }
  yearSel.value = statsState.yearlyYear || now.getFullYear();
  openModal('yearly-modal');
}

export function applyYearly() {
  statsState.yearlyYear = parseInt(document.getElementById('yearly-year').value);
  closeModal('yearly-modal');
  document.getElementById('period-yearly').textContent = `${statsState.yearlyYear}年`;
  statsState.period = 'yearly';
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-yearly').classList.add('active');
  loadStats();
}

export function setYearlyChartType(type) {
  yearlyChartType = type;
  document.getElementById('yearly-chart-type-bar').classList.toggle('active', type === 'bar');
  document.getElementById('yearly-chart-type-line').classList.toggle('active', type === 'line');
  renderYearlyChart(yearlyRecords, statsState.yearlyYear);
}

export function closeYearlyDetail() {
  document.getElementById('yearly-month-detail').style.display = 'none';
  if (yearlyDetailChart) { yearlyDetailChart.destroy(); yearlyDetailChart = null; }
}

export async function loadYearlyStats(year) {
  const all = await dbGetAll('receipts');
  // 支出と収入が混在するレシートは「支出分」「収入分」に分けて集計する
  let yearlyRecordsAll = splitReceiptsForStats(all.filter(r => {
    if (!r.date) return false;
    return new Date(r.date).getFullYear() === year;
  }));

  // 収支バー更新（年間全レコード対象）
  updateBalanceBar(yearlyRecordsAll);

  // 支出/収入フィルタ
  if (statsState.statType === 'income') {
    yearlyRecords = yearlyRecordsAll.filter(r => r.entry_type === 'income');
  } else {
    yearlyRecords = yearlyRecordsAll.filter(r => !r.entry_type || r.entry_type === 'expense');
  }

  // サマリー更新
  const allItems = yearlyRecords.flatMap(r => r.items || []);
  const total = yearlyRecords.reduce((s, r) => s + effectiveTotal(r), 0);
  document.getElementById('stats-total').textContent = '¥' + Math.abs(total).toLocaleString();
  document.getElementById('stats-count').textContent = yearlyRecords.length + '件';
  document.getElementById('stats-items').textContent = allItems.length + '点';

  // 通常グラフセクション非表示、年間グラフ表示
  document.getElementById('stats-chart-section').style.display = 'none';
  document.getElementById('stats-empty').style.display = 'none';
  document.getElementById('yearly-month-detail').style.display = 'none';

  if (yearlyRecords.length === 0) {
    document.getElementById('yearly-chart-section').style.display = 'none';
    document.getElementById('yearly-empty').style.display = 'block';
    return;
  }
  document.getElementById('yearly-empty').style.display = 'none';
  document.getElementById('yearly-chart-section').style.display = 'block';
  renderYearlyChart(yearlyRecords, year);
}

function renderYearlyChart(records, year) {
  // 月ごとの合計を集計
  const monthTotals = Array(12).fill(0);
  records.forEach(r => {
    const m = new Date(r.date).getMonth(); // 0-11
    monthTotals[m] += Math.abs(effectiveTotal(r));
  });
  const labels = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

  document.getElementById('yearly-chart-title').textContent = `${year}年 月別${statsState.statType === 'income' ? '収入' : '支出'}`;
  document.getElementById('yearly-month-detail').style.display = 'none';
  if (yearlyDetailChart) { yearlyDetailChart.destroy(); yearlyDetailChart = null; }

  if (yearlyChart) { yearlyChart.destroy(); yearlyChart = null; }
  const canvas = document.getElementById('yearly-chart');
  canvas.style.height = '240px';
  const ctx = canvas.getContext('2d');

  const isLine = yearlyChartType === 'line';
  yearlyChart = new Chart(ctx, {
    type: isLine ? 'line' : 'bar',
    data: {
      labels,
      datasets: [{
        data: monthTotals,
        backgroundColor: isLine ? 'rgba(200,255,87,0.15)' : labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length] + 'cc'),
        borderColor: isLine ? '#c8ff57' : labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
        borderWidth: isLine ? 2 : 1,
        borderRadius: isLine ? 0 : 4,
        fill: isLine,
        tension: 0.3,
        pointBackgroundColor: '#c8ff57',
        pointRadius: isLine ? 4 : 0,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ' ¥' + ctx.parsed.y.toLocaleString()
          }
        }
      },
      scales: {
        x: { ticks: { color: cssVar('--text'), font: { size: 11 } }, grid: { color: cssVar('--border') } },
        y: { ticks: { color: cssVar('--text-dim'), callback: v => '¥' + v.toLocaleString() }, grid: { color: cssVar('--border') } }
      },
      onClick: (evt, elements) => {
        if (!elements.length) return;
        const monthIdx = elements[0].index;
        showYearlyMonthDetail(records, year, monthIdx);
      }
    }
  });
}

function showYearlyMonthDetail(records, year, monthIdx) {
  // その月のレコードだけ絞り込み
  const monthRecords = records.filter(r => new Date(r.date).getMonth() === monthIdx);
  if (monthRecords.length === 0) return;

  const monthLabel = (monthIdx + 1) + '月';
  document.getElementById('yearly-detail-title').textContent = `${year}年${monthLabel} カテゴリ別${_statTypeWord()}`;
  document.getElementById('yearly-month-detail').style.display = 'block';

  // カテゴリ別集計（renderStats と同じロジック）
  const _isIncomeStat = statsState.statType === 'income';
  const map = {};
  if (dataState.largeDef && dataState.largeDef.length > 0) {
    const midIdToLarge = {};
    for (const ld of dataState.largeDef) {
      for (const midId of (ld.middles || [])) midIdToLarge[midId] = ld.large;
    }
    monthRecords.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const isIncomeItem = r.entry_type === 'income';
        const midId = isIncomeItem ? null : resolveMidId(item);
        const key = isIncomeItem ? '収入' : ((midId && midIdToLarge[midId]) || '未分類');
        if (_isIncomeStat && key !== '収入') return;
        if (!_isIncomeStat && key === '収入') return;
        map[key] = (map[key] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
  } else {
    monthRecords.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const key = resolveMiddleName(item);
        map[key] = (map[key] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
  }
  Object.keys(map).forEach(k => { map[k] = Math.max(0, Math.ceil(map[k])); });

  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);
  const labels = sorted.map(e => e[0]);
  const values = sorted.map(e => e[1]);
  const total = values.reduce((s, v) => s + v, 0);

  if (yearlyDetailChart) { yearlyDetailChart.destroy(); yearlyDetailChart = null; }
  const canvas = document.getElementById('yearly-detail-chart');
  const BAR_HEIGHT = 36;
  canvas.style.height = (labels.length * BAR_HEIGHT + 60) + 'px';
  const ctx = canvas.getContext('2d');
  yearlyDetailChart = new Chart(ctx, {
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
        x: { ticks: { color: cssVar('--text-dim'), callback: v => '¥' + v.toLocaleString() }, grid: { color: cssVar('--border') } },
        y: { ticks: { color: cssVar('--text'), font: { size: 12 } }, grid: { color: cssVar('--border') } }
      }
    }
  });

  // スクロールして見えるように
  document.getElementById('yearly-month-detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
