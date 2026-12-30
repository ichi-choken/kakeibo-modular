// レシート詳細の表示（履歴・集計で共用）
import { dataState, detailState, historyState } from '../state.js';
import { resolveCatLabel, resolveMiddleName } from '../categories/category-def.js';
import { escHtml } from '../core/html.js';
import { _handlingPopstate, _pushNavState } from '../core/navigation.js';
import { dbGetAll, dbPut } from '../core/receipts-db.js';
import { _historyView, renderCalendar, showCalDayPanel } from '../history/calendar.js';
import { currentHistorySearch, loadHistory } from '../history/history-list.js';
import {
  _markSearchHtml, _searchMarkRanges, _searchStoreHtml, buildReceiptSearcher,
} from '../history/history-search.js';
import { incomeCategoryNames, itemIsIncome } from '../income/mixed-receipt.js';
import { taxRowHtml, unitPriceHtml } from './receipt-calc.js';
import { _refreshStatsAfterEdit } from '../stats/stats-view.js';
import { storeDisplayName } from '../stores/store-names.js';
import { _syncTrackSection } from '../track/track-chart.js';

// 集計のカテゴリ別レシート一覧から開いたとき、詳細で色を付ける「該当商品」の条件
// { label: 'カテゴリ名', match: (record, item) => bool }。店別一覧などから開いたときは null
let _statsDetailCatMatch = null;
export function _openStatsDetailWithMatch(r, label, match) {
  _statsDetailCatMatch = match ? { label, match } : null;
  return showDetailFromStats(r);
}

export async function _showDetailBase(r) {
  detailState.context = 'history';
  await _loadAndShowDetail(r);
  document.getElementById('history-list-view').style.display = 'none';
  document.getElementById('history-detail-view').style.display = 'block';
  window.scrollTo(0, 0);
}
// 詳細を開く（戻るボタンで閉じられるように履歴へ積む）。履歴を積まずに表示だけ戻すときは _showDetailBase を使う
export async function showDetail(r) {
  await _showDetailBase(r);
  _pushNavState('history-detail');
}

export async function _showDetailFromStatsBase(r) {
  detailState.context = 'stats';
  await _loadAndShowDetail(r);
  // 集計タブ内で他エリアを隠して詳細を表示
  document.getElementById('stats-summary').style.display = 'none';
  document.getElementById('stats-chart-section').style.display = 'none';
  document.getElementById('stats-empty').style.display = 'none';
  document.getElementById('stats-track-section').style.display = 'none';
  document.getElementById('stats-receipt-list-section').style.display = 'none';
  document.getElementById('stats-detail-view').style.display = 'block';
  window.scrollTo(0, 0);
}
// 詳細を開く（戻るボタンで閉じられるように履歴へ積む）。履歴を積まずに表示だけ戻すときは _showDetailFromStatsBase を使う
async function showDetailFromStats(r) {
  await _showDetailFromStatsBase(r);
  _pushNavState('stats-detail');
}

async function _loadAndShowDetail(r) {
  try {
    const all = await dbGetAll('receipts');
    const latest = all.find(rec => rec.id === r.id);
    detailState.recordId = r.id;
    detailState.record = JSON.parse(JSON.stringify(latest || r));
  } catch(e) {
    detailState.recordId = r.id;
    detailState.record = JSON.parse(JSON.stringify(r));
  }
  _renderDetail();
}

export function _renderDetail() {
  const r = detailState.record;
  const ctx = detailState.context;
  const storeEl  = document.getElementById(ctx === 'stats' ? 'stats-detail-store'  : 'detail-store');
  const dateEl   = document.getElementById(ctx === 'stats' ? 'stats-detail-date'   : 'detail-date');
  const totalEl  = document.getElementById(ctx === 'stats' ? 'stats-detail-total'  : 'detail-total');
  const container= document.getElementById(ctx === 'stats' ? 'stats-detail-items'  : 'detail-items');

  // 履歴で検索中に開いたときは、一致した店名・日付・合計・商品にマーカー／ハイライトを付ける
  const searchQuery = ctx === 'history' ? (currentHistorySearch || '').trim() : '';
  const searcher = searchQuery ? buildReceiptSearcher(searchQuery) : null;
  const sm = searcher ? searcher(r) : null;
  const hitItems = new Set(sm ? sm.items : []);
  // 集計のカテゴリ別一覧から開いたときは、そのカテゴリの商品に色を付ける
  const catMatch = ctx === 'stats' ? _statsDetailCatMatch : null;
  const catHitOf = it => { try { return !!(catMatch && catMatch.match(r, it)); } catch (e) { return false; } };
  const catHitCount = catMatch ? (r.items || []).filter(catHitOf).length : 0;

  if (sm && sm.storeHit) storeEl.innerHTML = _searchStoreHtml(r, searchQuery, true);
  else storeEl.textContent = storeDisplayName(r);
  // store_brand の補足表示
  const brandElId = ctx === 'stats' ? 'stats-detail-store-brand' : 'detail-store-brand';
  const brandDetailEl = document.getElementById(brandElId);
  if (brandDetailEl) {
    const brand = (r.store_brand || '').trim();
    const store = (r.store || '').trim();
    if (brand && brand !== store) {
      brandDetailEl.textContent = '🏷 ' + brand;
      brandDetailEl.style.display = 'inline-block';
    } else {
      brandDetailEl.style.display = 'none';
    }
  }
  const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
  const dateHit = !!(sm && sm.fields.some(f => f.startsWith('日付')));
  if (dateHit) dateEl.innerHTML = _markSearchHtml(dateTime, searchQuery, true);
  else dateEl.textContent = dateTime;

  const splitOn = !!r.split_enabled;
  const splitCount = r.split_count || 2;

  const itemsSum = (r.items || []).reduce((s, i) => s + (i.price || 0), 0);
  const total = (r.total && r.total > itemsSum) ? r.total : (itemsSum || r.total || 0);
  const displayTotal = splitOn ? Math.ceil(total / splitCount) : total;
  const totalHit = !!(sm && sm.fields.some(f => f.startsWith('合計')));
  if (totalHit) totalEl.innerHTML = _markSearchHtml('¥' + displayTotal.toLocaleString(), searchQuery, true);
  else totalEl.textContent = '¥' + displayTotal.toLocaleString();

  // 支出と収入が混在するレシートは内訳（支出 − 収入）を添える
  const _incNames = incomeCategoryNames();
  const mixedIncome = r.entry_type !== 'income';
  const incomeOf = it => mixedIncome && itemIsIncome(r, it, _incNames);
  const incAbs = (r.items || []).filter(incomeOf).reduce((s, i) => s + Math.abs(i.price || 0), 0);
  if (incAbs > 0) {
    const expSum = (r.items || []).filter(i => !incomeOf(i)).reduce((s, i) => s + (i.price || 0), 0);
    totalEl.insertAdjacentHTML('beforeend',
      `<span class="detail-total-breakdown">支出 ¥${expSum.toLocaleString()} − 💰収入 ¥${incAbs.toLocaleString()}</span>`);
  }

  // 割り勘UIを同期
  _syncSplitBar(ctx);

  container.innerHTML = '';
  if (catHitCount > 0) {
    container.insertAdjacentHTML('beforeend',
      `<div class="cat-hit-legend"><span class="cat-hit-swatch"></span>「${escHtml(catMatch.label)}」の商品（${catHitCount}点）に色を付けています</div>`);
  }
  (r.items || []).forEach((item, idx) => {
    const div = document.createElement('div');
    const isHit = hitItems.has(item);
    const isCatHit = catHitCount > 0 && catHitOf(item);
    // 一致した商品の行はハイライト、一致する商品があるレシートでは他の行を暗く
    const isIncomeItem = incomeOf(item);
    div.className = 'detail-item-row' + (isIncomeItem ? ' income-item' : '') +
      (isHit ? ' search-hit-row' : (hitItems.size > 0 ? ' search-dim-row' : '')) +
      (isCatHit ? ' cat-hit-row' : (catHitCount > 0 ? ' cat-dim-row' : ''));
    const price = item.price || 0;
    const splitHtml = splitOn
      ? `<div class="detail-item-split">÷${splitCount} = ¥${Math.ceil(price / splitCount).toLocaleString()}</div>`
      : '';
    const q = isHit ? searchQuery : '';
    const nameStr = item.name || '—';
    // 支出レシート内の収入の商品は「💰 収入 › カテゴリ」と金額「+¥」で区別する
    const catStr = isIncomeItem ? `💰 収入 › ${resolveMiddleName(item) || item.middle_category || ''}` : resolveCatLabel(item);
    const priceStr = isIncomeItem ? `+¥${Math.abs(price).toLocaleString()}` : `¥${price.toLocaleString()}`;
    // 商品名・カテゴリ・金額のどこにも文字列として一致しない（表記ゆれ等）なら商品名全体にマーカー
    const anyLiteral = q && [nameStr, catStr, priceStr].some(t => _searchMarkRanges(t, q).length);
    div.innerHTML = `
      <div class="detail-item-left">
        <div class="detail-item-name">${_markSearchHtml(nameStr, q, !!q && !anyLiteral)}</div>
        <span class="detail-item-cat">${_markSearchHtml(catStr, q)}</span>
      </div>
      <div class="detail-item-price-block">
        <div class="detail-item-price">${unitPriceHtml(item)}${_markSearchHtml(priceStr, q)}</div>
        ${splitHtml}
      </div>
      <button class="item-edit-btn" onclick="openItemEditModal(${idx})">✏️</button>
    `;
    container.appendChild(div);
  });
  // 外税（税抜表示）レシートは「税」を表示専用の行で見せる
  container.insertAdjacentHTML('beforeend', taxRowHtml(r, splitOn, splitCount));
}

// 割り勘バーのUI状態をcurrentRecordに合わせて同期
function _syncSplitBar(ctx) {
  const r = detailState.record;
  const suffix = ctx === 'stats' ? 'stats' : 'history';
  const toggleEl = document.getElementById('split-toggle-' + suffix);
  const wrapEl   = document.getElementById('split-count-wrap-' + suffix);
  const valEl    = document.getElementById('split-count-val-' + suffix);
  if (!toggleEl) return;
  const on = !!r.split_enabled;
  const count = r.split_count || 2;
  toggleEl.classList.toggle('on', on);
  wrapEl.classList.toggle('hidden', !on);
  valEl.textContent = count;
}

export async function toggleSplit(ctx) {
  const r = detailState.record;
  if (!r.split_enabled) {
    r.split_enabled = true;
    r.split_count = r.split_count || 2;
  } else {
    r.split_enabled = false;
  }
  await dbPut('receipts', r);
  _renderDetail();
}

export async function changeSplitCount(ctx, delta) {
  const r = detailState.record;
  const newCount = Math.max(2, (r.split_count || 2) + delta);
  r.split_count = newCount;
  await dbPut('receipts', r);
  _renderDetail();
}

// 詳細で編集・削除した後に履歴タブを最新化する（表示中の月・開いていた日は保つ）
export async function _refreshHistoryAfterEdit() {
  try {
    if (_historyView === 'cal') {
      historyState.calRecords = await dbGetAll('receipts');
      renderCalendar();
      const panel = document.getElementById('cal-day-panel');
      const d = panel && panel.dataset.date;
      if (panel && panel.style.display !== 'none' && d) {
        const recs = historyState.calRecords.filter(r => r.date === d);
        showCalDayPanel(d, recs, { noScroll: true });
      }
    } else {
      await loadHistory();
    }
  } catch (e) {
    console.warn('履歴の再描画に失敗', e);
  }
}
export function _closeStatsDetailInner() {
  document.getElementById('stats-detail-view').style.display = 'none';
  document.getElementById('stats-summary').style.display = '';
  document.getElementById('stats-chart-section').style.display = '';
  _syncTrackSection();
  document.getElementById('stats-receipt-list-section').style.display = 'block';
  const section = document.getElementById('stats-receipt-list-section');
  setTimeout(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  if (dataState.receiptsDirty) { dataState.receiptsDirty = false; _refreshStatsAfterEdit(); }
}
export function _backFromDetailInner() {
  document.getElementById('history-list-view').style.display = 'block';
  document.getElementById('history-detail-view').style.display = 'none';
  if (dataState.receiptsDirty) { dataState.receiptsDirty = false; _refreshHistoryAfterEdit(); }
}

export function closeStatsDetail() {
  if (_handlingPopstate) { _closeStatsDetailInner(); return; }
  history.back(); // popstate 経由で _closeStatsDetailInner が呼ばれる
}

export function backFromDetail() {
  if (_handlingPopstate) { _backFromDetailInner(); return; }
  history.back(); // popstate 経由で _backFromDetailInner が呼ばれる
}
