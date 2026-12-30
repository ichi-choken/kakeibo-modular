// 集計から開くレシート一覧
import { statsState } from '../state.js';
import { resolveMidId, resolveMiddleName } from '../categories/category-def.js';
import { escHtml } from '../core/html.js';
import { dbGetAll } from '../core/receipts-db.js';
import { incomeCategoryNames, receiptTypeClass, splitReceiptForStats } from '../income/mixed-receipt.js';
import { recatIconHtml, recategorizeReceipt } from '../recat/recategorize.js';
import { _statItemAmount, effectiveTotal } from '../receipts/receipt-calc.js';
import { _openStatsDetailWithMatch } from '../receipts/receipt-detail.js';
import { _keepStatsScroll } from './keep-scroll.js';
import { filterByPeriod } from './period.js';
import { loadStoreDefFromStorage } from '../stores/store-def.js';
import { storeDisplayName } from '../stores/store-names.js';
import { _trackAfterIncomeCat, _trackAfterSmallDrill } from '../track/track-drill.js';

// ===== 収入カテゴリ別レシート一覧（支出の小カテゴリ段階と同じ構造） =====
async function _renderIncomeCatReceiptsBase(catName) {
  const all = await dbGetAll('receipts');
  const records = filterByPeriod(all, statsState.period).filter(r => r.entry_type === 'income');
  const isMatch = (r, item) => (item.middle_category || 'その他収入') === catName;

  const matched = records
    .map(r => {
      const matchItems = (r.items || []).filter(item => isMatch(r, item));
      if (matchItems.length === 0) return null;
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      const matchTotal = matchItems.reduce((s, i) => s + _statItemAmount(r, i) * ratio, 0);
      return { r, matchItems, matchTotal };
    })
    .filter(Boolean)
    .sort((a, b) => (b.r.id || 0) - (a.r.id || 0));

  const section = document.getElementById('stats-receipt-list-section');
  const titleEl = document.getElementById('stats-receipt-list-title');
  const listEl  = document.getElementById('stats-receipt-list');

  titleEl.textContent = `「${catName}」の収入（${matched.length}件）`;
  const grandTotal = matched.reduce((s, { matchTotal }) => s + matchTotal, 0);
  document.getElementById('stats-receipt-list-total').textContent = grandTotal > 0 ? `¥${Math.ceil(grandTotal).toLocaleString()}` : '';
  listEl.innerHTML = '';

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="empty-state">該当レシートがありません</div>';
  } else {
    matched.forEach(({ r, matchItems, matchTotal }) => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      const itemNames = matchItems.map(i => i.name || '').filter(Boolean);
      const itemLabel = itemNames.length > 0
        ? (itemNames.length > 3 ? itemNames.slice(0, 3).join('、') + '…' : itemNames.join('、'))
        : '';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${r.store || catName}</div>
          <div class="history-date">${dateTime}</div>
          ${itemLabel ? `<div class="history-date" style="margin-top:3px;color:var(--text-dim);font-size:11px;">${itemLabel}</div>` : ''}
        </div>
        <div class="history-right">
          <div class="history-total">¥${Math.ceil(matchTotal).toLocaleString()}</div>
          <div class="history-count">${matchItems.length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      li.addEventListener('click', () => _openStatsDetailWithMatch(r, catName, isMatch));
      listEl.appendChild(li);
    });
  }

  section.style.display = 'block';
}

export function renderIncomeCatReceipts(catName) {
  return _keepStatsScroll(async () => {
    _statsListRerender = () => _renderIncomeCatReceiptsBase(catName);
    await _renderIncomeCatReceiptsBase(catName);
    await _trackAfterIncomeCat(catName);
  });
}

async function _renderStoreReceiptsBase(storeName, records) {
  const storeDef = loadStoreDefFromStorage();
  const storeEntry = storeDef.find(s => s.name === storeName);
  const matched = records
    .filter(r => {
      // id優先でマッチ
      if (storeEntry && r.store_brand_id === storeEntry.id) return true;
      // フォールバック：名前照合
      const key = (r.store_brand && r.store_brand !== r.store ? r.store_brand : null) || r.store || '不明';
      return key === storeName;
    })
    .sort((a, b) => (b.id || 0) - (a.id || 0));

  const section = document.getElementById('stats-receipt-list-section');
  const titleEl = document.getElementById('stats-receipt-list-title');
  const listEl = document.getElementById('stats-receipt-list');

  titleEl.textContent = `「${storeName}」のレシート（${matched.length}件）`;
  const grandTotal = matched.reduce((s, r) => s + Math.abs(effectiveTotal(r)), 0);
  document.getElementById('stats-receipt-list-total').textContent = grandTotal > 0 ? `¥${Math.ceil(grandTotal).toLocaleString()}` : '';
  listEl.innerHTML = '';

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="empty-state">該当レシートがありません</div>';
  } else {
    matched.forEach(r => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${escHtml(storeDisplayName(r))}</div>
          <div class="history-date">${dateTime}</div>
        </div>
        <div class="history-right">
          <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
            <button class="recat-btn" data-rid="${r.id}" title="再カテゴライズ">${recatIconHtml()}</button>
            <div class="history-total">¥${effectiveTotal(r).toLocaleString()}</div>
          </div>
          <div class="history-count">${(r.items || []).length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      const recatBtn = li.querySelector('.recat-btn');
      recatBtn.addEventListener('click', e => {
        e.stopPropagation();
        recategorizeReceipt(r.id, recatBtn);
      });
      li.addEventListener('click', () => _openStatsDetailWithMatch(r, '', null));
      listEl.appendChild(li);
    });
  }

  section.style.display = 'block';
}

export function renderStoreReceipts(storeName, records) {
  return _keepStatsScroll(() => {
    _statsListRerender = async () => _renderStoreReceiptsBase(storeName, await _refreshRecords(records));
    return _renderStoreReceiptsBase(storeName, records);
  });
}

async function _renderLargeDrillReceiptsBase(large, midIdToLarge, records) {
  const statType = statsState.statType;
  const isMatch = (r, item) => {
    const isIncomeItem = r.entry_type === 'income';
    const midId = isIncomeItem ? null : resolveMidId(item);
    const itemLarge = isIncomeItem ? '収入' : ((midId && midIdToLarge[midId]) || '未分類');
    if (statType !== 'income' && isIncomeItem) return false;
    return itemLarge === large;
  };
  const matched = records
    .map(r => {
      const matchItems = (r.items || []).filter(item => isMatch(r, item));
      if (matchItems.length === 0) return null;
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      const matchTotal = matchItems.reduce((s, i) => s + _statItemAmount(r, i) * ratio, 0);
      return { r, matchItems, matchTotal };
    })
    .filter(Boolean)
    .sort((a, b) => (b.r.id || 0) - (a.r.id || 0));

  const section = document.getElementById('stats-receipt-list-section');
  const titleEl = document.getElementById('stats-receipt-list-title');
  const listEl  = document.getElementById('stats-receipt-list');

  titleEl.textContent = `「${large}」を含むレシート（${matched.length}件）`;
  const grandTotal = matched.reduce((s, { matchTotal }) => s + matchTotal, 0);
  document.getElementById('stats-receipt-list-total').textContent = grandTotal > 0 ? `¥${Math.ceil(grandTotal).toLocaleString()}` : '';
  listEl.innerHTML = '';

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="empty-state">該当レシートがありません</div>';
  } else {
    matched.forEach(({ r, matchItems, matchTotal }) => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      const itemNames = matchItems.map(i => i.name || '').filter(Boolean);
      const itemLabel = itemNames.length > 0
        ? (itemNames.length > 3 ? itemNames.slice(0, 3).join('、') + '…' : itemNames.join('、'))
        : '';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${escHtml(storeDisplayName(r))}</div>
          <div class="history-date">${dateTime}</div>
          ${itemLabel ? `<div class="history-date" style="margin-top:3px;color:var(--text-dim);font-size:11px;">${itemLabel}</div>` : ''}
        </div>
        <div class="history-right">
          <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
            <button class="recat-btn" data-rid="${r.id}" title="再カテゴライズ">${recatIconHtml()}</button>
            <div class="history-total">¥${Math.ceil(matchTotal).toLocaleString()}</div>
          </div>
          <div class="history-count">${matchItems.length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      const recatBtn = li.querySelector('.recat-btn');
      recatBtn.addEventListener('click', e => {
        e.stopPropagation();
        recategorizeReceipt(r.id, recatBtn);
      });
      li.addEventListener('click', () => _openStatsDetailWithMatch(r, large, isMatch));
      listEl.appendChild(li);
    });
  }

  section.style.display = 'block';
}

export async function renderLargeDrillReceipts(large, midIdToLarge, records) {
  _statsListRerender = async () => _renderLargeDrillReceiptsBase(large, midIdToLarge, await _refreshRecords(records));
  return _renderLargeDrillReceiptsBase(large, midIdToLarge, records);
}

async function _renderMiddleDrillReceiptsBase(middle, records) {
  const isMatch = (r, item) => resolveMiddleName(item) === middle;
  const matched = records
    .map(r => {
      const matchItems = (r.items || []).filter(item => isMatch(r, item));
      if (matchItems.length === 0) return null;
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      const matchTotal = matchItems.reduce((s, i) => s + _statItemAmount(r, i) * ratio, 0);
      return { r, matchItems, matchTotal };
    })
    .filter(Boolean)
    .sort((a, b) => (b.r.id || 0) - (a.r.id || 0));

  const section = document.getElementById('stats-receipt-list-section');
  const titleEl = document.getElementById('stats-receipt-list-title');
  const listEl  = document.getElementById('stats-receipt-list');

  titleEl.textContent = `「${middle}」を含むレシート（${matched.length}件）`;
  const grandTotal = matched.reduce((s, { matchTotal }) => s + matchTotal, 0);
  document.getElementById('stats-receipt-list-total').textContent = grandTotal > 0 ? `¥${Math.ceil(grandTotal).toLocaleString()}` : '';
  listEl.innerHTML = '';

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="empty-state">該当レシートがありません</div>';
  } else {
    matched.forEach(({ r, matchItems, matchTotal }) => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      // 該当商品名をサブテキストとして表示（最大3件）
      const itemNames = matchItems.map(i => i.name || '').filter(Boolean);
      const itemLabel = itemNames.length > 0
        ? (itemNames.length > 3 ? itemNames.slice(0, 3).join('、') + '…' : itemNames.join('、'))
        : '';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${escHtml(storeDisplayName(r))}</div>
          <div class="history-date">${dateTime}</div>
          ${itemLabel ? `<div class="history-date" style="margin-top:3px;color:var(--text-dim);font-size:11px;">${itemLabel}</div>` : ''}
        </div>
        <div class="history-right">
          <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
            <button class="recat-btn" data-rid="${r.id}" title="再カテゴライズ">${recatIconHtml()}</button>
            <div class="history-total">¥${Math.ceil(matchTotal).toLocaleString()}</div>
          </div>
          <div class="history-count">${matchItems.length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      const recatBtn = li.querySelector('.recat-btn');
      recatBtn.addEventListener('click', e => {
        e.stopPropagation();
        recategorizeReceipt(r.id, recatBtn);
      });
      li.addEventListener('click', () => _openStatsDetailWithMatch(r, middle, isMatch));
      listEl.appendChild(li);
    });
  }

  section.style.display = 'block';
}

export async function renderMiddleDrillReceipts(middle, records) {
  _statsListRerender = async () => _renderMiddleDrillReceiptsBase(middle, await _refreshRecords(records));
  return _renderMiddleDrillReceiptsBase(middle, records);
}

async function _renderSmallDrillReceiptsBase(middle, small) {
  const all = await dbGetAll('receipts');
  const records = filterByPeriod(all, statsState.period);

  // 対象の小カテゴリを含むレシートを抽出し、該当商品の金額合計も計算
  const isMatch = (r, item) =>
    resolveMiddleName(item) === middle &&
    (item.small_category || 'その他') === small;
  const matched = records
    .map(r => {
      const matchItems = (r.items || []).filter(item => isMatch(r, item));
      if (matchItems.length === 0) return null;
      const ratio = r.split_enabled ? 1 / (r.split_count || 2) : 1;
      return { r, matchItems, matchTotal: matchItems.reduce((s, i) => s + _statItemAmount(r, i) * ratio, 0) };
    })
    .filter(Boolean)
    .sort((a, b) => (b.r.id || 0) - (a.r.id || 0));

  const section = document.getElementById('stats-receipt-list-section');
  const titleEl = document.getElementById('stats-receipt-list-title');
  const listEl = document.getElementById('stats-receipt-list');

  titleEl.textContent = `「${small}」を含むレシート（${matched.length}件）`;
  const grandTotal = matched.reduce((s, { matchTotal }) => s + matchTotal, 0);
  document.getElementById('stats-receipt-list-total').textContent = grandTotal > 0 ? `¥${Math.ceil(grandTotal).toLocaleString()}` : '';
  listEl.innerHTML = '';

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="empty-state">該当レシートがありません</div>';
  } else {
    matched.forEach(({ r, matchItems, matchTotal }) => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${escHtml(storeDisplayName(r))}</div>
          <div class="history-date">${dateTime}</div>
        </div>
        <div class="history-right">
          <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
            <button class="recat-btn" data-rid="${r.id}" title="再カテゴライズ">${recatIconHtml()}</button>
            <div class="history-total">¥${Math.ceil(matchTotal).toLocaleString()}</div>
          </div>
          <div class="history-count">${matchItems.length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      const recatBtn = li.querySelector('.recat-btn');
      recatBtn.addEventListener('click', e => {
        e.stopPropagation();
        recategorizeReceipt(r.id, recatBtn);
      });
      li.addEventListener('click', () => {
        _openStatsDetailWithMatch(r, small, isMatch);
      });
      listEl.appendChild(li);
    });
  }

  section.style.display = 'block';
}

export function renderSmallDrillReceipts(middle, small) {
  return _keepStatsScroll(async () => {
    _statsListRerender = () => _renderSmallDrillReceiptsBase(middle, small);
    await _renderSmallDrillReceiptsBase(middle, small);
    await _trackAfterSmallDrill(middle, small);
  });
}

// ===== 編集内容の即時反映（集計タブ） =====
// 集計の一覧は「どの条件で開いたか」でしか再現できないため、
// 直近の描画呼び出しを覚えておき、レコードだけ最新に差し替えて描き直す。
export let _statsListRerender = null;

// 同じ絞り込み結果のまま、各レコードをDBの最新内容に差し替える（削除済みは除外）
async function _refreshRecords(records) {
  const all = await dbGetAll('receipts');
  const byId = new Map(all.map(r => [r.id, r]));
  // 混在レシートの「支出分」「収入分」は、最新の内容から同じ側を取り直す
  const names = incomeCategoryNames();
  return records.map(r => {
    const latest = byId.get(r.id);
    if (!latest) return null;
    const parts = splitReceiptForStats(latest, names);
    return parts.find(p => p.entry_type === r.entry_type) || parts[0];
  }).filter(Boolean);
}
