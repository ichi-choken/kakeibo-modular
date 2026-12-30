// 履歴のカレンダー表示
import { historyState } from '../state.js';
import { escHtml } from '../core/html.js';
import { dbGetAll } from '../core/receipts-db.js';
import { currentHistorySearch, loadHistory } from './history-list.js';
import { _searchMatchSummaryHtml, _searchStoreHtml, buildReceiptSearcher } from './history-search.js';
import { receiptTypeClass } from '../income/mixed-receipt.js';
import { openManualEntryForDate } from '../manual/manual-entry.js';
import { calDayBulkRecat } from '../recat/bulk-recategorize.js';
import { recatIconHtml, recatShownDoneIds, recategorizeReceipt } from '../recat/recategorize.js';
import { effectiveTotal } from '../receipts/receipt-calc.js';
import { showDetail } from '../receipts/receipt-detail.js';
import { getPref } from '../settings/prefs.js';
import { migrateStoreBrandsInRecords, storeDisplayName } from '../stores/store-names.js';

// ===== カレンダービュー =====
let _calYear = 0;
let _calMonth = 0; // 0-indexed
let _calSelectedDate = null; // カレンダーで選択中の日付（YYYY-MM-DD）
export let _historyView = 'cal'; // 'list' | 'cal'（起動時に設定で上書き）

export function switchHistoryView(mode) {
  _historyView = mode;
  document.getElementById('view-btn-list').classList.toggle('active', mode === 'list');
  document.getElementById('view-btn-cal').classList.toggle('active', mode === 'cal');
  document.getElementById('history-list-body').style.display = mode === 'list' ? 'block' : 'none';
  document.getElementById('history-cal-body').style.display = mode === 'cal' ? 'block' : 'none';
  // 切り替えた側の中身をここで描画する
  // （以前は list 側を呼んでいなかったため、タブを往復するまで空のままだった）
  if (mode === 'cal') loadCalendar();
  else loadHistory();
}

export async function loadCalendar() {
  try {
    historyState.calRecords = await dbGetAll('receipts');
  } catch(e) { historyState.calRecords = []; }
  // 店名の表記ゆれ統合（リスト表示の loadHistory と同じ処理をカレンダー表示でも行う）
  try { await migrateStoreBrandsInRecords(historyState.calRecords); } catch (e) { console.warn('店名統合に失敗', e); }

  // 履歴（カレンダー）を開いたときは常に今日の月を表示する
  // ※ 月の前後移動（calChangeMonth）は renderCalendar だけを呼ぶのでここを通らず、閲覧中の月は保たれる
  const now = new Date();
  _calYear = now.getFullYear();
  _calMonth = now.getMonth();

  renderCalendar();

  // 今日のレシートがあれば日別パネルも開いておく
  const pad2 = n => String(n).padStart(2, '0');
  const todayStr = `${_calYear}-${pad2(_calMonth + 1)}-${pad2(now.getDate())}`;
  const todayRecords = historyState.calRecords.filter(r => r.date === todayStr);
  // レシートが0件でも開いておき、そこから「＋ 追加」できるようにする
  showCalDayPanel(todayStr, todayRecords, { noScroll: true });
}

export function calChangeMonth(delta) {
  _calMonth += delta;
  if (_calMonth > 11) { _calMonth = 0; _calYear++; }
  if (_calMonth < 0)  { _calMonth = 11; _calYear--; }
  document.getElementById('cal-day-panel').style.display = 'none';
  _calSelectedDate = null;
  renderCalendar();
}

// ===== カレンダー：左右スワイプで前後の月へ =====
// 月見出しと日付グリッドのどこでも、左スワイプ＝翌月・右スワイプ＝前月（下の日別パネルは対象外）
const CAL_SWIPE_MIN_X  = 50;  // これ以上横に動いたらスワイプとみなす（px）
const CAL_SWIPE_RATIO  = 1.5; // 横の移動量が縦の何倍以上なら横スワイプとみなすか（縦スクロールと区別）
const CAL_SWIPE_MAX_MS = 800; // これより長くかかった操作はスワイプとみなさない

function calSwipeMonth(delta) {
  calChangeMonth(delta);
  const grid = document.getElementById('cal-grid');
  if (!grid) return;
  grid.classList.remove('cal-anim-next', 'cal-anim-prev');
  void grid.offsetWidth; // アニメーションを毎回やり直させる
  grid.classList.add(delta > 0 ? 'cal-anim-next' : 'cal-anim-prev');
}

export function setupCalendarSwipe() {
  const area = document.getElementById('history-cal-body');
  if (!area || area._swipeReady) return;
  area._swipeReady = true;
  let sx = 0, sy = 0, st = 0, tracking = false, suppressClickUntil = 0;
  const inDayPanel = t => !!(t && t.closest && t.closest('#cal-day-panel'));
  const start = (x, y, target) => {
    tracking = !inDayPanel(target);
    sx = x; sy = y; st = Date.now();
  };
  const end = (x, y) => {
    if (!tracking) return;
    tracking = false;
    const dx = x - sx, dy = y - sy;
    if (Date.now() - st > CAL_SWIPE_MAX_MS) return;
    if (Math.abs(dx) < CAL_SWIPE_MIN_X || Math.abs(dx) < Math.abs(dy) * CAL_SWIPE_RATIO) return;
    suppressClickUntil = Date.now() + 400;
    calSwipeMonth(dx < 0 ? +1 : -1);
  };
  // スマホ（指1本のときだけ。2本指のピンチなどは無視）
  area.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { tracking = false; return; }
    start(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, { passive: true });
  area.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    if (t) end(t.clientX, t.clientY);
  }, { passive: true });
  area.addEventListener('touchcancel', () => { tracking = false; }, { passive: true });
  // PC：マウスのドラッグでも同じ操作
  area.addEventListener('mousedown', e => { if (e.button === 0) start(e.clientX, e.clientY, e.target); });
  window.addEventListener('mouseup', e => end(e.clientX, e.clientY));
  // スワイプ直後に来る click（日付を開く・‹ › ボタン）は無視する
  area.addEventListener('click', e => {
    if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

export function renderCalendar() {
  const y = _calYear, m = _calMonth;
  const pad2 = n => String(n).padStart(2, '0');
  const monthStr = `${y}-${pad2(m + 1)}`;

  document.getElementById('cal-month-label').textContent = `${y} / ${pad2(m + 1)}`;

  // この月のレシートを日付→配列 にまとめる
  const byDate = {};
  historyState.calRecords.forEach(r => {
    if (!r.date || !r.date.startsWith(monthStr)) return;
    if (!byDate[r.date]) byDate[r.date] = [];
    byDate[r.date].push(r);
  });

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${pad2(today.getMonth()+1)}-${pad2(today.getDate())}`;

  // 検索：一致するレシートの日付を集める（リスト表示と同じ一致条件）
  const searchQuery = (currentHistorySearch || '').trim();
  const searcher = searchQuery ? buildReceiptSearcher(searchQuery) : null;
  const sq = !!searcher;
  const hitDates = new Set();
  const matchEl = document.getElementById('history-search-match');
  if (searcher) {
    let hitReceipts = 0;
    historyState.calRecords.forEach(r => {
      if (!searcher(r)) return;
      hitReceipts++;
      if (r.date) hitDates.add(r.date);
    });
    const monthDays = [...hitDates].filter(d => d.startsWith(monthStr)).length;
    if (matchEl) {
      matchEl.textContent = `「${searchQuery}」に一致：${hitReceipts}レシート（この月：${monthDays}日）`;
      matchEl.style.display = 'block';
    }
  } else if (matchEl) {
    matchEl.style.display = 'none';
  }

  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  // 曜日ヘッダー
  const dows = ['日','月','火','水','木','金','土'];
  const dowClasses = ['sun','','','','','','sat'];
  dows.forEach((d, i) => {
    const cell = document.createElement('div');
    cell.className = 'cal-dow' + (dowClasses[i] ? ' ' + dowClasses[i] : '');
    cell.textContent = d;
    grid.appendChild(cell);
  });

  // 1日の曜日（0=日）
  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  // 空白セル
  for (let i = 0; i < firstDow; i++) {
    const cell = document.createElement('div');
    cell.className = 'cal-cell empty';
    grid.appendChild(cell);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${y}-${pad2(m+1)}-${pad2(d)}`;
    const dow = (firstDow + d - 1) % 7;
    const records = byDate[dateStr] || [];
    const total = records.reduce((s, r) => s + (effectiveTotal(r) || 0), 0);

    const cell = document.createElement('div');
    cell.className = 'cal-cell' +
      (records.length > 0 ? ' has-data' : '') +
      (dateStr === todayStr ? ' today' : '') +
      (dateStr === _calSelectedDate ? ' selected' : '') +
      (sq && records.length > 0 ? (hitDates.has(dateStr) ? ' search-hit' : ' search-miss') : '');
    cell.dataset.date = dateStr;

    const numClass = dow === 0 ? ' sun' : dow === 6 ? ' sat' : '';
    cell.innerHTML = `<span class="cal-day-num${numClass}">${d}</span>`;

    if (records.length > 0) {
      // ドット（最大3個）
      const dotRow = document.createElement('div');
      dotRow.className = 'cal-dot-row';
      const dotCount = Math.min(records.length, 3);
      for (let i = 0; i < dotCount; i++) {
        const dot = document.createElement('div');
        dot.className = 'cal-dot';
        dotRow.appendChild(dot);
      }
      cell.appendChild(dotRow);
      // 合計金額
      const amt = document.createElement('div');
      amt.className = 'cal-amount';
      amt.textContent = total >= 10000
        ? `¥${(total/1000).toFixed(0)}k`
        : `¥${total.toLocaleString()}`;
      cell.appendChild(amt);

    }
    // データのない日もタップでパネルを開き、そこから手動追加できるようにする
    cell.style.cursor = 'pointer';
    cell.addEventListener('click', () => showCalDayPanel(dateStr, records));

    grid.appendChild(cell);
  }
}

function _updateCalSelection() {
  document.querySelectorAll('.cal-cell[data-date]').forEach(c => {
    c.classList.toggle('selected', c.dataset.date === _calSelectedDate);
  });
}

export function showCalDayPanel(dateStr, records, opts = {}) {
  const panel = document.getElementById('cal-day-panel');
  _calSelectedDate = dateStr;
  _updateCalSelection();
  panel.dataset.date = dateStr; // 削除・編集後の描き直しで同じ日を開き直すため
  const [y, m, d] = dateStr.split('-').map(Number);
  const label = `${y}年${m}月${d}日`;

  panel.innerHTML = '';

  // ヘッダー
  const header = document.createElement('div');
  header.className = 'cal-day-panel-header';

  // 検索中なら各レシートの一致情報を求める（一致したレシートは強調、しないものは暗く）
  const searchQuery = (currentHistorySearch || '').trim();
  const searcher = searchQuery ? buildReceiptSearcher(searchQuery) : null;
  const matches = new Map();
  if (searcher) records.forEach(r => { const m = searcher(r); if (m) matches.set(r, m); });

  const titleSpan = document.createElement('span');
  titleSpan.textContent = searcher && records.length > 0
    ? `${label}（${records.length}件中 ${matches.size}件一致）`
    : `${label}（${records.length}件）`;

  const btnRow = document.createElement('div');
  btnRow.style.cssText = 'display:flex;align-items:center;gap:8px;';

  // 全て再カテゴライズボタン
  const bulkBtn = document.createElement('button');
  bulkBtn.textContent = '🔄 全て';
  bulkBtn.style.cssText = 'background:none;border:1px solid var(--border);color:var(--text-dim);font-size:11px;padding:3px 8px;border-radius:6px;cursor:pointer;font-family:inherit;white-space:nowrap;';
  bulkBtn.title = 'この日のレシートを全て再カテゴライズ';
  bulkBtn.addEventListener('click', () => calDayBulkRecat(records, bulkBtn));
  if (records.length === 0) bulkBtn.style.display = 'none';

  // この日付で手入力追加するボタン
  const addBtn = document.createElement('button');
  addBtn.textContent = '＋ 追加';
  addBtn.style.cssText = 'background:none;border:1px solid var(--accent);color:var(--accent);font-size:11px;padding:3px 8px;border-radius:6px;cursor:pointer;font-family:inherit;white-space:nowrap;';
  addBtn.title = 'この日付で手入力追加';
  addBtn.addEventListener('click', () => openManualEntryForDate(dateStr));

  const closeBtn = document.createElement('button');
  closeBtn.className = 'cal-day-panel-close';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
    _calSelectedDate = null;
    _updateCalSelection();
  });

  btnRow.appendChild(addBtn);
  btnRow.appendChild(bulkBtn);
  btnRow.appendChild(closeBtn);
  header.appendChild(titleSpan);
  header.appendChild(btnRow);
  panel.appendChild(header);

  // レシート一覧
  const ul = document.createElement('ul');
  ul.className = 'history-list';
  ul.style.cssText = 'margin:0;padding:8px 12px;';

  records.forEach(r => {
    const li = document.createElement('li');
    const m = searcher ? matches.get(r) : null;
    li.className = 'history-item ' + receiptTypeClass(r) + (searcher ? (m ? ' search-hit-item' : ' search-dim') : '');
    li.style.cursor = 'pointer';

    const left = document.createElement('div');
    left.className = 'history-left';
    // 検索中：店名の一致はマーカー、その下に一致した商品名（日付・金額の一致も）をマーカー付きで表示
    left.innerHTML = `
      <div class="history-store">${m ? _searchStoreHtml(r, searchQuery, m.storeHit) : escHtml(storeDisplayName(r))}</div>
      ${m ? _searchMatchSummaryHtml(m, searchQuery) : ''}
      <div class="history-date">${r.time || ''}</div>`;

    const right = document.createElement('div');
    right.className = 'history-right';

    const topRow = document.createElement('div');
    topRow.style.cssText = 'display:flex;align-items:center;gap:6px;justify-content:flex-end;';

    const recatBtn = document.createElement('button');
    recatBtn.className = 'recat-btn';
    recatBtn.title = '再カテゴライズ';
    recatBtn.innerHTML = recatShownDoneIds.has(r.id) ? '✅' : recatIconHtml();
    recatBtn.addEventListener('click', e => {
      e.stopPropagation();
      recategorizeReceipt(r.id, recatBtn);
    });

    const totalDiv = document.createElement('div');
    totalDiv.className = 'history-total';
    totalDiv.textContent = `¥${effectiveTotal(r).toLocaleString()}`;

    topRow.appendChild(recatBtn);
    topRow.appendChild(totalDiv);

    const countDiv = document.createElement('div');
    countDiv.className = 'history-count';
    countDiv.textContent = `${(r.items || []).length}点`;

    right.appendChild(topRow);
    right.appendChild(countDiv);

    const chevron = document.createElement('span');
    chevron.className = 'history-chevron';
    chevron.textContent = '›';

    li.appendChild(left);
    li.appendChild(right);
    li.appendChild(chevron);
    li.addEventListener('click', () => showDetailFromCal(r.id));
    ul.appendChild(li);
  });

  panel.appendChild(ul);
  panel.style.display = 'block';
  if (!opts.noScroll) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function showDetailFromCal(id) {
  const all = await dbGetAll('receipts');
  const r = all.find(rec => rec.id === id);
  if (r) showDetail(r);
}

// 履歴の初期表示を設定に合わせる（ここでは表示切り替えのみで読み込みはしない。
// 読み込みは switchTab('history') が _historyView を見て行う）
export function applyHistoryViewPref() {
  _historyView = getPref('historyView') === 'list' ? 'list' : 'cal';
  const isList = _historyView === 'list';
  document.getElementById('view-btn-list').classList.toggle('active', isList);
  document.getElementById('view-btn-cal').classList.toggle('active', !isList);
  document.getElementById('history-list-body').style.display = isList ? 'block' : 'none';
  document.getElementById('history-cal-body').style.display  = isList ? 'none' : 'block';
}
