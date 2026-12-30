// 店別グラフの描画
import { statsState } from '../state.js';
import { _isGhostClick, destroyChart, renderChart } from './chart-main.js';
import { CHART_COLORS, cssVar } from './chart-theme.js';
import { renderStoreReceipts } from './drill-receipts.js';
import { _statTypeWord } from './stats-view.js';

// ===== 店別グラフ =====
export function renderStoreChart(storeMap, records) {
  statsState.storeRecords = records;
  statsState.chartMap = storeMap;
  statsState.chartTitle = `店別${_statTypeWord()}`;
  statsState.isDrill = false;

  document.getElementById('chart-title').textContent = statsState.chartTitle;
  document.getElementById('chart-back-btn').classList.remove('visible');
  document.getElementById('chart-hint').style.display = 'block';
  document.getElementById('chart-hint').textContent = 'タップするとレシート一覧を表示';
  document.getElementById('stats-receipt-list-section').style.display = 'none';
  document.getElementById('stats-receipt-list').innerHTML = '';

  destroyChart();

  const sorted = Object.entries(storeMap).sort((a, b) => b[1] - a[1]);
  const labels = sorted.map(e => e[0]);
  const values = sorted.map(e => e[1]);
  const total = values.reduce((s, v) => s + v, 0);

  const canvas = document.getElementById('stats-chart');

  if (statsState.chartType === 'pie') {
    // 円グラフは既存の renderChart に委譲
    renderChart(storeMap, statsState.chartTitle, false);
    return;
  }

  // 棒グラフ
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
        await renderStoreReceipts(labels[elements[0].index], records);
      }
    }
  });

  // Y軸ラベルタップ対応
  const handler = async (e) => {
    if (!statsState.chart) return;
    const yScale = statsState.chart.scales.y;
    if (!yScale) return;
    const rect = statsState.chart.canvas.getBoundingClientRect();
    if (_isGhostClick(e)) return; // タッチ直後の click は無視（二重ドリル防止）
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const offsetY = clientY - rect.top;
    const offsetX = clientX - rect.left;
    if (offsetX >= statsState.chart.chartArea.left) return;
    for (let i = 0; i < labels.length; i++) {
      const cy = yScale.getPixelForValue(i);
      if (offsetY >= cy - 18 && offsetY <= cy + 18) {
        await renderStoreReceipts(labels[i], records);
        return;
      }
    }
  };
  canvas.addEventListener('click', handler);
  canvas.addEventListener('touchstart', handler, { passive: true });
}
