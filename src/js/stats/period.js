// 集計期間の計算と切り替え
import { statsState } from '../state.js';
import { closeModal, openModal } from '../core/navigation.js';
import { splitReceiptsForStats } from '../income/mixed-receipt.js';
import { loadStats } from './stats-view.js';

// カスタム期間・年月の状態（デフォルト今月）
const _initNow = new Date();
let customPeriodFrom = new Date(_initNow.getFullYear(), _initNow.getMonth(), 1, 0, 0, 0);
let customPeriodTo   = new Date(_initNow.getFullYear(), _initNow.getMonth() + 1, 0, 23, 59, 59);
// 週の前後移動量（0=今週，-1=先週，+1=次週）
let weekOffset = 0;

export function getPeriodRange(period) {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  let from;
  if (period === 'week') {
    to.setDate(to.getDate() + weekOffset * 7);
    from = new Date(to);
    from.setDate(from.getDate() - 6);
    from.setHours(0,0,0,0);
  } else if (period === 'month') {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (period === 'custom' || period === 'yearmonth') {
    return { from: customPeriodFrom, to: customPeriodTo };
  } else if (period === 'yearly') {
    const y = statsState.yearlyYear || now.getFullYear();
    return { from: new Date(y, 0, 1, 0, 0, 0), to: new Date(y, 11, 31, 23, 59, 59) };
  } else {
    from = new Date(0);
  }
  return { from, to };
}

export function filterByPeriod(records, period) {
  const { from, to } = getPeriodRange(period);
  // 集計専用：支出と収入が混在するレシートは「支出分」「収入分」に分けて返す
  return splitReceiptsForStats(records.filter(r => {
    if (!r.date) return true;
    const d = new Date(r.date);
    return d >= from && d <= to;
  }));
}

export function setPeriod(period) {
  statsState.period = period;
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('period-' + period);
  if (btn) btn.classList.add('active');
  _updatePeriodNav();
  loadStats();
}

// ===== 期間の前後移動（‹ ›） =====
// 月・週・年間・カスタムのときだけ有効（全期間は基準が固定のため）
function _updatePeriodNav() {
  const enabled = (statsState.period === 'yearmonth' || statsState.period === 'week' || statsState.period === 'yearly' || statsState.period === 'custom');
  document.querySelectorAll('.period-nav-btn').forEach(b => { b.disabled = !enabled; });
}

export function shiftPeriod(delta) {
  if (statsState.period === 'yearmonth') {
    const d = new Date(customPeriodFrom.getFullYear(), customPeriodFrom.getMonth() + delta, 1);
    applyYearMonthValues(d.getFullYear(), d.getMonth() + 1);
  } else if (statsState.period === 'week') {
    applyWeekOffset(weekOffset + delta);
  } else if (statsState.period === 'yearly') {
    applyYearlyValue(statsState.yearlyYear + delta);
  } else if (statsState.period === 'custom') {
    // 選択中の期間の長さ分だけ前後にずらす
    const step = (customPeriodTo.getTime() - customPeriodFrom.getTime()) + 1000;
    customPeriodFrom = new Date(customPeriodFrom.getTime() + delta * step);
    customPeriodTo   = new Date(customPeriodTo.getTime()   + delta * step);
    loadStats();
  }
}

// 月ボタン：今月へジャンプ
export function jumpToCurrentMonth() {
  const now = new Date();
  applyYearMonthValues(now.getFullYear(), now.getMonth() + 1);
}

// 週ボタン：今週へジャンプ
export function jumpToCurrentWeek() {
  applyWeekOffset(0);
}

function weekBtnLabel(offset) {
  if (offset === 0)  return '今週';
  if (offset === -1) return '先週';
  if (offset === 1)  return '次週';
  return offset < 0 ? `${-offset}週前` : `${offset}週後`;
}

function applyWeekOffset(offset) {
  weekOffset = offset;
  document.getElementById('period-week').textContent = weekBtnLabel(weekOffset);
  setPeriod('week');
}

// 年間ボタン：今年へジャンプ
export function jumpToCurrentYear() {
  applyYearlyValue(new Date().getFullYear());
}

function applyYearMonthValues(y, m) {
  customPeriodFrom = new Date(y, m - 1, 1, 0, 0, 0);
  customPeriodTo   = new Date(y, m, 0, 23, 59, 59);
  document.getElementById('period-yearmonth').textContent = monthBtnLabel(y, m);
  statsState.period = 'yearmonth';
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-yearmonth').classList.add('active');
  _updatePeriodNav();
  loadStats();
}

function applyYearlyValue(year) {
  statsState.yearlyYear = year;
  document.getElementById('period-yearly').textContent = `${statsState.yearlyYear}年`;
  statsState.period = 'yearly';
  statsState.drillMiddle = null;
  statsState.drillLarge = null;
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-yearly').classList.add('active');
  _updatePeriodNav();
  loadStats();
}

// ===== 月ボタン初期化（今月をデフォルト適用） =====
export function monthBtnLabel(y, m) {
  const thisYear = new Date().getFullYear();
  return y === thisYear ? `${m}月` : `${y}年${m}月`;
}

export function initMonthPeriod() {
  if (statsState.period === 'yearmonth') return;
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  customPeriodFrom = new Date(y, m - 1, 1, 0, 0, 0);
  customPeriodTo   = new Date(y, m, 0, 23, 59, 59);
  document.getElementById('period-yearmonth').textContent = monthBtnLabel(y, m);
  statsState.period = 'yearmonth';
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-yearmonth').classList.add('active');
  _updatePeriodNav();
}

// ===== 年月選択 =====
export function openYearMonthModal() {
  // 年セレクトを動的生成（現在年から5年前まで）
  const now = new Date();
  const yearSel = document.getElementById('ym-year');
  yearSel.innerHTML = '';
  for (let y = now.getFullYear(); y >= now.getFullYear() - 5; y--) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = y + '年';
    yearSel.appendChild(opt);
  }
  // デフォルトを今月に
  yearSel.value = now.getFullYear();
  document.getElementById('ym-month').value = now.getMonth() + 1;
  openModal('yearmonth-modal');
}

export function applyYearMonth() {
  const y = parseInt(document.getElementById('ym-year').value);
  const m = parseInt(document.getElementById('ym-month').value);
  customPeriodFrom = new Date(y, m - 1, 1, 0, 0, 0);
  customPeriodTo   = new Date(y, m, 0, 23, 59, 59); // 月末
  closeModal('yearmonth-modal');
  // ボタンラベルを更新
  document.getElementById('period-yearmonth').textContent = monthBtnLabel(y, m);
  statsState.period = 'yearmonth';
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-yearmonth').classList.add('active');
  loadStats();
}

// ===== カスタム期間 =====
export function openCustomPeriodModal() {
  const now = new Date();
  const pad = n => String(n).padStart(2,'0');
  const toStr = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  // デフォルト：今月1日〜今日
  document.getElementById('custom-from').value = toStr(new Date(now.getFullYear(), now.getMonth(), 1));
  document.getElementById('custom-to').value   = toStr(now);
  openModal('custom-period-modal');
}

export function applyCustomPeriod() {
  const fromStr = document.getElementById('custom-from').value;
  const toStr   = document.getElementById('custom-to').value;
  if (!fromStr || !toStr) { alert('開始日と終了日を入力してください'); return; }
  const from = new Date(fromStr + 'T00:00:00');
  const to   = new Date(toStr   + 'T23:59:59');
  if (from > to) { alert('終了日は開始日以降にしてください'); return; }
  customPeriodFrom = from;
  customPeriodTo   = to;
  closeModal('custom-period-modal');
  // ボタンラベルを更新
  const label = `🗓 ${fromStr.slice(5)}〜${toStr.slice(5)}`;
  document.getElementById('period-custom').textContent = label;
  statsState.period = 'custom';
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('period-custom').classList.add('active');
  loadStats();
}
