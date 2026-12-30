// 集計の読み込みとサマリー
import { dataState, statsState, trackState } from '../state.js';
import { resolveMidId, resolveMiddleName } from '../categories/category-def.js';
import { dbGetAll } from '../core/receipts-db.js';
import { _statItemAmount, effectiveTotal } from '../receipts/receipt-calc.js';
import { destroyChart, renderBarChart } from './chart-main.js';
import { _statsListRerender } from './drill-receipts.js';
import { filterByPeriod } from './period.js';
import { renderStoreChart } from './store-stats.js';
import { loadYearlyStats } from './yearly.js';
import { loadStoreDefFromStorage } from '../stores/store-def.js';
import { _syncTrackSection, refreshTrack } from '../track/track-chart.js';
import { _restoreTrackDrill } from '../track/track-drill.js';

export async function loadStats() {
  // 追跡モードで掘り下げていた位置（期間変更などで最上位に戻っても、描画後にここまで掘り直す）
  // カテゴリ別⇔追跡の切り替え直後は、切り替え前に選んでいた位置を使う
  const keepDrill = statsState.pendingDrill || (statsState.groupMode === 'track' ? trackState.drillState : null);
  statsState.pendingDrill = null;
  statsState.smallSel = null;
  const loadSeq = ++statsState.loadSeq;
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  document.getElementById('stats-receipt-list-section').style.display = 'none';
  document.getElementById('stats-receipt-list').innerHTML = '';
  document.getElementById('stats-detail-view').style.display = 'none';
  document.getElementById('stats-summary').style.display = '';

  // 追跡エリアは追跡モードのときだけ表示
  _syncTrackSection();

  // 年間モード（追跡モードでは使わず、下の通常グラフで大カテゴリを出す）
  if (statsState.period === 'yearly' && statsState.groupMode !== 'track') {
    document.getElementById('yearly-chart-section').style.display = 'none';
    document.getElementById('yearly-empty').style.display = 'none';
    document.getElementById('stats-chart-section').style.display = 'none';
    try {
      await loadYearlyStats(statsState.yearlyYear || new Date().getFullYear());
    } catch(e) { console.error(e); }
    return;
  }

  // 通常モード
  document.getElementById('yearly-chart-section').style.display = 'none';
  document.getElementById('yearly-empty').style.display = 'none';
  document.getElementById('stats-chart-section').style.display = '';
  try {
    const all = await dbGetAll('receipts');
    const records = filterByPeriod(all, statsState.period);
    updateBalanceBar(records);
    renderStats(records);
    if (keepDrill) await _restoreTrackDrill(keepDrill, loadSeq);
    await refreshTrack();
  } catch(e) {
    console.error(e);
  }
}

export function updateBalanceBar(records) {
  const expenseRecords = records.filter(r => !r.entry_type || r.entry_type === 'expense');
  const incomeRecords  = records.filter(r => r.entry_type === 'income');
  const totalExpense = expenseRecords.reduce((s, r) => s + Math.abs(effectiveTotal(r)), 0);
  const totalIncome  = incomeRecords.reduce((s, r) => s + Math.abs(effectiveTotal(r)), 0);
  const net = totalIncome - totalExpense;

  const expEl = document.getElementById('balance-expense');
  const incEl = document.getElementById('balance-income');
  const netEl = document.getElementById('balance-net');
  if (!expEl) return;

  expEl.textContent = '¥' + totalExpense.toLocaleString();
  incEl.textContent = '¥' + totalIncome.toLocaleString();
  netEl.textContent = (net >= 0 ? '+' : '') + '¥' + net.toLocaleString();
  netEl.className = 'balance-value ' + (net >= 0 ? 'surplus' : 'deficit');
}

// 支出/収入の種別フィルタ（renderStats と編集後の再集計で共用）
export function filterByStatType(records) {
  return statsState.statType === 'income'
    ? records.filter(r => r.entry_type === 'income')
    : records.filter(r => !r.entry_type || r.entry_type === 'expense');
}

// サマリー（合計・件数・点数）を更新し、対象商品の配列を返す
function updateStatsSummary(records) {
  const allItems = records.flatMap(r => r.items || []);
  const total = records.reduce((s, r) => s + effectiveTotal(r), 0);
  document.getElementById('stats-total').textContent = '¥' + Math.abs(total).toLocaleString();
  document.getElementById('stats-count').textContent = records.length + '件';
  document.getElementById('stats-items').textContent = allItems.length + '点';
  return allItems;
}

export function renderStats(records) {
  records = filterByStatType(records);
  const allItems = updateStatsSummary(records);

  const empty = document.getElementById('stats-empty');
  const section = document.getElementById('stats-chart-section');

  if (allItems.length === 0) {
    empty.style.display = 'block';
    section.style.display = 'none';
    destroyChart();
    return;
  }
  empty.style.display = 'none';
  section.style.display = 'block';

  if (statsState.groupMode === 'store') {
    // 店別集計：store_defに登録済みの店のみ対象
    const storeDef = loadStoreDefFromStorage(); // [{id, name}, ...]
    const storeIdToName = Object.fromEntries(storeDef.map(s => [s.id, s.name]));
    const storeNameSet = new Set(storeDef.map(s => s.name));
    const storeMap = {};
    records.forEach(r => {
      // id優先でマッチ、なければ名前でフォールバック
      let key = null;
      if (r.store_brand_id && storeIdToName[r.store_brand_id]) {
        key = storeIdToName[r.store_brand_id];
      } else {
        const brand = (r.store_brand && r.store_brand !== r.store ? r.store_brand : null) || r.store || '不明';
        if (storeNameSet.has(brand)) key = brand;
      }
      if (key) {
        storeMap[key] = (storeMap[key] || 0) + Math.abs(effectiveTotal(r));
      }
    });
    // 店別モードではドリルダウンなし・タップでその店のレシート一覧を表示
    renderStoreChart(storeMap, records);
    return;
  }

  // 大カテゴリが設定されている場合は大カテゴリ別集計、なければ中カテゴリ別
  const isIncomeStat = statsState.statType === 'income';

  // 収入モード：item.middle_category（「給与・賞与」等）を直接集計
  if (isIncomeStat) {
    const incomeMap = {};
    records.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const key = item.middle_category || 'その他収入';
        incomeMap[key] = (incomeMap[key] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
    Object.keys(incomeMap).forEach(k => { incomeMap[k] = Math.ceil(incomeMap[k]); });
    renderBarChart(incomeMap, '収入カテゴリ別', false);
    return;
  }

  if (dataState.largeDef && dataState.largeDef.length > 0) {
    const idToMid = new Map(dataState.categoryDef.map(m => [m.id, m]));
    // 中カテゴリid → 大カテゴリ名のマップを構築
    const midIdToLarge = {};
    for (const ld of dataState.largeDef) {
      for (const midId of (ld.middles || [])) {
        midIdToLarge[midId] = ld.large;
      }
    }
    const largeMap = {};
    records.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const midId = resolveMidId(item);
        const largeName = (midId && midIdToLarge[midId]) || '未分類';
        largeMap[largeName] = (largeMap[largeName] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
    Object.keys(largeMap).forEach(k => { largeMap[k] = Math.max(0, Math.ceil(largeMap[k])); });
    renderBarChart(largeMap, `大カテゴリ別${_statTypeWord()}`, false);
  } else {
    // largeDef未設定時は従来の中カテゴリ別
    const midMap = {};
    records.forEach(r => {
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      (r.items || []).forEach(item => {
        const key = resolveMiddleName(item);
        midMap[key] = (midMap[key] || 0) + _statItemAmount(r, item) * ratio;
      });
    });
    Object.keys(midMap).forEach(k => { midMap[k] = Math.max(0, Math.ceil(midMap[k])); });
    renderBarChart(midMap, isIncomeStat ? '中カテゴリ別収入' : '中カテゴリ別支出', false);
  }
}

// 集計中の種別の言葉（グラフの見出し用）
export function _statTypeWord() { return statsState.statType === 'income' ? '収入' : '支出'; }

// 詳細ビューで編集・削除した内容を集計タブに反映する
export async function _refreshStatsAfterEdit() {
  try {
    const listOpen = document.getElementById('stats-receipt-list-section').style.display !== 'none';
    const drilled  = !!(statsState.drillLarge || statsState.drillMiddle || statsState.isDrill);
    if (!listOpen && !drilled) {
      // 最上位表示ならグラフごと描き直す
      await loadStats();
      return;
    }
    // ドリル中・一覧表示中は位置を保つため、サマリーと開いている一覧だけを更新する
    const all = await dbGetAll('receipts');
    const records = filterByPeriod(all, statsState.period);
    updateBalanceBar(records);
    updateStatsSummary(filterByStatType(records));
    if (_statsListRerender) await _statsListRerender();
    await refreshTrack();
  } catch (e) {
    console.warn('集計の再描画に失敗', e);
  }
}
