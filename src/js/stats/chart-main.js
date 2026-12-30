// カテゴリ別グラフの描画
import { statsState } from '../state.js';
import { CHART_COLORS, cssVar } from './chart-theme.js';
import { drillDown } from './drill.js';
import { renderIncomeCatReceipts, renderStoreReceipts } from './drill-receipts.js';

export function renderBarChart(map, title, isDrill) {
  renderChart(map, title, isDrill);
}

export function renderChart(map, title, isDrill) {
  // 状態保存（切り替え用）
  statsState.chartMap = map;
  statsState.chartTitle = title;
  statsState.isDrill = isDrill;

  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);
  const labels = sorted.map(e => e[0]);
  const values = sorted.map(e => e[1]);
  const total = values.reduce((s, v) => s + v, 0);

  document.getElementById('chart-title').textContent = title;
  const backBtn = document.getElementById('chart-back-btn');
  const hint = document.getElementById('chart-hint');
  backBtn.classList.toggle('visible', isDrill);

  // 収入モードはドリル不可（大カテゴリのみ）。支出は小カテゴリ段階まで可
  const canDrillFurther = isDrill && statsState.drillLarge && !statsState.drillMiddle;
  // 店別モード：ドリルダウンではなく、タップでその店のレシート一覧を表示
  const storeTap = statsState.groupMode === 'store';
  const canDrill = statsState.statType !== 'income' && !storeTap && (!isDrill || canDrillFurther);
  // 収入モード：ドリルの代わりに、タップで該当レシート一覧を表示（支出の小カテゴリ段階と同じ挙動）
  const incomeTap = statsState.statType === 'income' && !storeTap && !isDrill;
  hint.style.display = (canDrill || incomeTap || storeTap) ? 'block' : 'none';
  hint.textContent = canDrill ? 'タップすると小カテゴリを表示'
    : (storeTap ? 'タップするとレシート一覧を表示' : 'タップすると該当レシートを表示');

  destroyChart();

  const canvas = document.getElementById('stats-chart');

  if (statsState.chartType === 'pie') {
    // 円グラフ（引き出し線ラベル付き）
    const itemCount = labels.length;
    const canvasH = Math.max(420, 320 + itemCount * 8);
    canvas.style.height = canvasH + 'px';
    const ctx = canvas.getContext('2d');

    // 引き出し線ラベルをafterDraw hookで描画（Excelスタイル）
    const outerLabelPlugin = {
      id: 'outerLabel',
      afterDraw(chart) {
        const { ctx: c, chartArea, data } = chart;
        const meta = chart.getDatasetMeta(0);
        const cx = (chartArea.left + chartArea.right) / 2;
        const cy = (chartArea.top + chartArea.bottom) / 2;
        const r = meta.data[0] ? meta.data[0].outerRadius : 80;
        const W = chart.width;
        const MARGIN = 4;
        const LINE_GAP = 14; // ラベル最小間隔
        const ELBOW = r + 20; // 折れ点の距離
        const HORIZ = 16;     // 水平線の長さ

        c.save();
        c.font = '11px sans-serif';
        c.textBaseline = 'middle';

        const outerItems = [];

        meta.data.forEach((arc, i) => {
          const val = data.datasets[0].data[i];
          const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
          const pctNum = parseFloat(pct);
          const midAngle = (arc.startAngle + arc.endAngle) / 2;
          const cos = Math.cos(midAngle);
          const sin = Math.sin(midAngle);
          const label = data.labels[i];
          const color = data.datasets[0].borderColor[i];

          if (pctNum >= 10) {
            // 内側ラベル
            const innerR = r * 0.65;
            const tx = cx + cos * innerR;
            const ty = cy + sin * innerR;
            const pctText = pct + '%';

            c.font = 'bold 11px sans-serif';
            const nameW = c.measureText(label).width;
            c.font = '10px sans-serif';
            const pctW = c.measureText(pctText).width;
            const boxW = Math.max(nameW, pctW) + 10;
            const boxH = 30;

            c.fillStyle = 'rgba(0,0,0,0.55)';
            c.beginPath();
            if (c.roundRect) c.roundRect(tx - boxW/2, ty - boxH/2, boxW, boxH, 3);
            else c.rect(tx - boxW/2, ty - boxH/2, boxW, boxH);
            c.fill();

            c.fillStyle = '#ffffff';
            c.textAlign = 'center';
            c.font = 'bold 11px sans-serif';
            c.fillText(label, tx, ty - 7);
            c.font = '10px sans-serif';
            c.fillStyle = '#dddddd';
            c.fillText(pctText, tx, ty + 7);
            c.font = '11px sans-serif';

          } else {
            const isRight = cos > 0 || (Math.abs(cos) < 0.08 && sin < 0);
            // 折れ点（elbow）
            const ex = cx + cos * ELBOW;
            const ey = cy + sin * ELBOW;
            outerItems.push({ i, midAngle, cos, sin, isRight, label, color, pct, pctNum, ex, ey });
          }
        });

        // 左右に分けて重なり回避
        ['right', 'left'].forEach(side => {
          const items = outerItems
            .filter(it => side === 'right' ? it.isRight : !it.isRight)
            .sort((a, b) => a.ey - b.ey); // Y座標で上から順

          if (items.length === 0) return;

          // 各ラベルの目標Y（折れ点のY）
          let ys = items.map(it => it.ey);

          // 重なり解消：上→下パス、下→上パスを繰り返す
          for (let pass = 0; pass < 20; pass++) {
            let changed = false;
            for (let k = 1; k < ys.length; k++) {
              if (ys[k] - ys[k-1] < LINE_GAP) {
                const mid = (ys[k] + ys[k-1]) / 2;
                ys[k-1] = mid - LINE_GAP / 2;
                ys[k]   = mid + LINE_GAP / 2;
                changed = true;
              }
            }
            for (let k = ys.length - 2; k >= 0; k--) {
              if (ys[k+1] - ys[k] < LINE_GAP) {
                const mid = (ys[k+1] + ys[k]) / 2;
                ys[k]   = mid - LINE_GAP / 2;
                ys[k+1] = mid + LINE_GAP / 2;
                changed = true;
              }
            }
            if (!changed) break;
          }

          // 描画
          items.forEach((it, idx) => {
            const labelY = ys[idx];
            const fullText = `${it.label} ${it.pct}%`;
            const textW = c.measureText(fullText).width;

            // 引き出し線：円外縁 → 折れ点(ex,ey) → 水平線終点
            const x1 = cx + it.cos * (r + 2);
            const y1 = cy + it.sin * (r + 2);
            const x2 = it.ex;
            const y2 = labelY; // ずれた後のY
            const x3 = x2 + (it.isRight ? HORIZ : -HORIZ);
            const y3 = y2;

            c.beginPath();
            c.moveTo(x1, y1);
            c.lineTo(x2, y2);
            c.lineTo(x3, y3);
            c.strokeStyle = it.color;
            c.lineWidth = 1.2;
            c.stroke();

            // テキスト（はみ出し防止）
            let tx = x3 + (it.isRight ? 3 : -3);
            if (it.isRight && tx + textW > W - MARGIN) tx = W - textW - MARGIN;
            if (!it.isRight && tx - textW < MARGIN) tx = textW + MARGIN;

            c.fillStyle = cssVar('--text');
            c.textAlign = it.isRight ? 'left' : 'right';
            c.fillText(fullText, tx, y3);
          });
        });

        c.restore();
      }
    };

    statsState.chart = new Chart(ctx, {
      type: 'pie',
      plugins: [outerLabelPlugin],
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length] + 'cc'),
          borderColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
          borderWidth: 1,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 40, bottom: 40, left: 60, right: 60 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => {
                const val = ctx.parsed;
                const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                return ` ¥${val.toLocaleString()} (${pct}%)`;
              }
            }
          }
        },
      onClick: (canDrill || incomeTap || storeTap) ? async (evt, elements) => {
        if (!elements.length) return;
        if (storeTap) await renderStoreReceipts(labels[elements[0].index], statsState.storeRecords);
        else if (incomeTap) await renderIncomeCatReceipts(labels[elements[0].index]);
        else await drillDown(labels[elements[0].index]);
      } : null
      }
    });
  } else {
    // 棒グラフ
    const BAR_HEIGHT = 36;
    const PADDING = 60;
    const canvasHeight = labels.length * BAR_HEIGHT + PADDING;
    canvas.style.height = canvasHeight + 'px';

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
        onClick: (canDrill || incomeTap || storeTap) ? async (evt, elements) => {
          if (!elements.length) return;
          if (storeTap) await renderStoreReceipts(labels[elements[0].index], statsState.storeRecords);
          else if (incomeTap) await renderIncomeCatReceipts(labels[elements[0].index]);
          else await drillDown(labels[elements[0].index]);
        } : null
      }
    });

    if (canDrill) {
      canvas.addEventListener('click', _makeMiddleBarHitHandler(labels));
      canvas.addEventListener('touchstart', _makeMiddleBarHitHandler(labels), { passive: true });
    } else if (incomeTap) {
      canvas.addEventListener('click', _makeIncomeBarHitHandler(labels));
      canvas.addEventListener('touchstart', _makeIncomeBarHitHandler(labels), { passive: true });
    }
  }
}

// タッチ端末では touchstart の後に同じ位置の click も届くため、直後の click を捨てる
let _lastHitTouchAt = 0;
export function _isGhostClick(e) {
  if (e.type === 'touchstart') { _lastHitTouchAt = Date.now(); return false; }
  return e.type === 'click' && Date.now() - _lastHitTouchAt < 800;
}

function _makeMiddleBarHitHandler(labels) {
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

    if (offsetX >= statsState.chart.chartArea.left) return;

    for (let i = 0; i < labels.length; i++) {
      const cy = yScale.getPixelForValue(i);
      if (offsetY >= cy - 18 && offsetY <= cy + 18) {
        await drillDown(labels[i]);
        return;
      }
    }
  };
}

// 収入グラフ：Y軸ラベル（カテゴリ名）タップ対応
function _makeIncomeBarHitHandler(labels) {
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

    if (offsetX >= statsState.chart.chartArea.left) return; // バー側はChart.jsのonClickに任せる

    for (let i = 0; i < labels.length; i++) {
      const cy = yScale.getPixelForValue(i);
      if (offsetY >= cy - 18 && offsetY <= cy + 18) {
        await renderIncomeCatReceipts(labels[i]);
        return;
      }
    }
  };
}

export function destroyChart() {
  if (statsState.chart) {
    statsState.chart.destroy();
    statsState.chart = null;
  }
  // canvasを新要素に置き換えてリスナーを完全リセット
  const old = document.getElementById('stats-chart');
  if (old) {
    const fresh = document.createElement('canvas');
    fresh.id = 'stats-chart';
    old.parentNode.replaceChild(fresh, old);
  }
}
