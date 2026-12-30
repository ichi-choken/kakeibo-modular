// 下部タブ（追加・履歴・集計）の切り替え
import { _historyView, loadCalendar } from '../history/calendar.js';
import { loadHistory } from '../history/history-list.js';
import { refreshManualCategoryUI } from '../manual/manual-category.js';
import { recatShownDoneIds } from '../recat/recategorize.js';
import { initMonthPeriod } from '../stats/period.js';
import { loadStats } from '../stats/stats-view.js';
import { rebuildStoreDropdown } from '../stores/store-picker.js';

// ===== タブ切り替え =====
export function switchTab(name) {
  // タブを切り替えたら再カテゴライズの✅表示はリセットし、丸い再カテゴライズアイコンに戻す
  recatShownDoneIds.clear();
  document.querySelectorAll('.tab').forEach((t, i) => {
    t.classList.toggle('active', ['upload','history','stats'][i] === name);
  });
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  if (name === 'history') {
    if (_historyView === 'cal') loadCalendar();
    else loadHistory();
  }
  if (name === 'stats') { initMonthPeriod(); loadStats(); }
  if (name === 'upload') { refreshManualCategoryUI(); rebuildStoreDropdown(); }
}
