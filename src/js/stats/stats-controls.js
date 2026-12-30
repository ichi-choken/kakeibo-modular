// 集計の支出／収入・分類・グラフ種類の切り替え
import { statsState } from '../state.js';
import { renderChart } from './chart-main.js';
import { loadStats } from './stats-view.js';
import { clearTrack } from '../track/track-chart.js';

export function setStatType(type) {
  statsState.statType = type;
  const isExpense = type === 'expense';
  const expBtn = document.getElementById('stat-type-expense');
  const incBtn = document.getElementById('stat-type-income');
  expBtn.className = 'stat-type-btn' + (isExpense ? ' active-expense' : '');
  incBtn.className = 'stat-type-btn' + (!isExpense ? ' active-income' : '');
  const lbl = document.getElementById('stats-total-label');
  if (lbl) lbl.textContent = isExpense ? '合計支出' : '合計収入';
  clearTrack(); // 支出と収入でカテゴリの種類が違うため
  if (document.getElementById('tab-stats').classList.contains('active')) loadStats();
}

export function setGroupMode(mode) {
  // カテゴリ別 ⇔ カテゴリ追跡 の切り替えでは、選んでいた大・中・小カテゴリを引き継ぐ
  // （店別との行き来はカテゴリの意味が変わるのでリセット）
  const carry = (statsState.groupMode !== 'store' && mode !== 'store' && mode !== statsState.groupMode)
    ? _captureStatDrill() : null;
  statsState.groupMode = mode;
  document.getElementById('group-mode-category').classList.toggle('active', mode === 'category');
  document.getElementById('group-mode-store').classList.toggle('active', mode === 'store');
  document.getElementById('group-mode-track').classList.toggle('active', mode === 'track');
  clearTrack();
  // 店別モードでは円グラフも使えるが、ドリルダウンは不要なのでリセット
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  statsState.smallSel = null;
  statsState.pendingDrill = carry; // loadStats() の描画後にこの位置まで掘り直す
  loadStats();
}

// 今の掘り下げ位置 {large, middle, small}（一番上なら null）
function _captureStatDrill() {
  if (!statsState.drillLarge && !statsState.drillMiddle) return null;
  const small = (statsState.smallSel && statsState.drillMiddle && statsState.smallSel.middle === statsState.drillMiddle) ? statsState.smallSel.small : null;
  return { large: statsState.drillLarge, middle: statsState.drillMiddle, small };
}

export function setChartType(type) {
  statsState.chartType = type;
  document.getElementById('chart-type-bar').classList.toggle('active', type === 'bar');
  document.getElementById('chart-type-pie').classList.toggle('active', type === 'pie');
  // 店別モード中は renderStoreChart 経由で再描画
  if (statsState.groupMode === 'store') {
    loadStats();
    return;
  }
  renderChart(statsState.chartMap, statsState.chartTitle, statsState.isDrill);
}
