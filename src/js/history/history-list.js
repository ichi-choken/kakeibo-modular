// 履歴のリスト表示
import { dataState, historyState } from '../state.js';
import { midNameToId } from '../categories/category-def.js';
import { escHtml } from '../core/html.js';
import { dbGetAll, dbPut } from '../core/receipts-db.js';
import { _historyView, renderCalendar, showCalDayPanel } from './calendar.js';
import { _searchMatchSummaryHtml, _searchStoreHtml, buildReceiptSearcher } from './history-search.js';
import { receiptTypeClass } from '../income/mixed-receipt.js';
import { recatIconHtml, recatShownDoneIds, recategorizeReceipt } from '../recat/recategorize.js';
import { effectiveTotal } from '../receipts/receipt-calc.js';
import { showDetail } from '../receipts/receipt-detail.js';
import {
  STORE_DEF_KEY, _genStoreId, loadStoreDefFromStorage, updateStoreDefStatus,
} from '../stores/store-def.js';
import {
  findStoreEntry, isNonStoreName, migrateStoreBrandsInRecords, storeDisplayName,
} from '../stores/store-names.js';

// ===== 履歴表示 =====
let currentHistorySort = 'added';
export let currentHistorySearch = '';

export function onHistorySearchInput() {
  const val = document.getElementById('history-search-input').value;
  currentHistorySearch = val;
  document.getElementById('history-search-clear').style.display = val ? 'block' : 'none';
  _refreshHistorySearchView();
}

export function clearHistorySearch() {
  currentHistorySearch = '';
  document.getElementById('history-search-input').value = '';
  document.getElementById('history-search-clear').style.display = 'none';
  _refreshHistorySearchView();
}

// 検索語が変わったら、表示中のビュー（カレンダー／リスト）を描き直す
function _refreshHistorySearchView() {
  if (_historyView === 'cal') {
    renderCalendar();
    // 開いている日別パネルも、一致レシートの強調・マーカーを付け直す
    const panel = document.getElementById('cal-day-panel');
    const date = panel && panel.style.display !== 'none' ? panel.dataset.date : null;
    if (date) showCalDayPanel(date, historyState.calRecords.filter(r => r.date === date), { noScroll: true });
  } else {
    loadHistory();
  }
}

export function setHistorySort(sort) {
  currentHistorySort = sort;
  ['added', 'date-desc', 'date-asc'].forEach(s => {
    document.getElementById('sort-' + s).classList.toggle('active', s === sort);
  });
  loadHistory();
}

export async function loadHistory() {
  const list = document.getElementById('history-list');
  list.innerHTML = '';
  try {
    const records = await dbGetAll('receipts');
    // 店ブランドの表記ゆれ（別表記）を正式名に揃える
    try { await migrateStoreBrandsInRecords(records); } catch (e) { console.warn('店名統合に失敗', e); }
    // store_brandがあるレシートのブランド名のみstore_defに登録（store_brandなしは対象外）
    // 過去に r.store で誤登録された分もここでクリーンアップ
    const validBrands = new Set(
      records.map(r => (r.store_brand || '').trim()).filter(Boolean)
    );
    const storeFullNames = new Set(
      records.map(r => (r.store || '').trim()).filter(Boolean)
    );
    let stores = loadStoreDefFromStorage(); // [{id, name}, ...]
    // store_brandを持つレシートがなく、かつフル店名と一致する登録済み店名を除去
    stores = stores.filter(s => validBrands.has(s.name) || (!storeFullNames.has(s.name)));
    // 未登録のstore_brandを追加（idなし既存レコードの補完）
    let migrated = false;
    validBrands.forEach(brand => {
      if (isNonStoreName(brand)) return;
      if (!findStoreEntry(brand, stores)) {
        stores.push({ id: _genStoreId(), name: brand });
        migrated = true;
      }
    });
    if (migrated || stores.length !== loadStoreDefFromStorage().length) {
      stores.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
      localStorage.setItem(STORE_DEF_KEY, JSON.stringify(stores));
      updateStoreDefStatus();
    }
    // store_brand_idが未設定のレシートにidを付与（既存データの移行）
    let needsDbUpdate = false;
    records.forEach(r => {
      if (r.store_brand && !r.store_brand_id) {
        const entry = stores.find(s => s.name === r.store_brand.trim());
        if (entry) { r.store_brand_id = entry.id; needsDbUpdate = true; }
      }
      // middle_category_idが未設定の商品にidを付与（既存データの移行）
      // またはIDが現在のcategoryDefに存在しない場合も名前で再解決
      (r.items || []).forEach(item => {
        if (item.middle_category && !item.middle_category_id) {
          const mid = item.middle_category || item.large_category;
          const midId = midNameToId(mid);
          if (midId) { item.middle_category_id = midId; needsDbUpdate = true; }
        } else if (item.middle_category && item.middle_category_id) {
          // IDが現在のcategoryDefに存在するか確認（インポート後のID不一致対策）
          const exists = dataState.categoryDef && dataState.categoryDef.some(m => m.id === item.middle_category_id);
          if (!exists) {
            const midId = midNameToId(item.middle_category);
            if (midId) { item.middle_category_id = midId; needsDbUpdate = true; }
          }
        }
      });
    });
    if (needsDbUpdate) {
      for (const r of records) {
        await dbPut('receipts', r);
      }
    }
    if (records.length === 0) {
      list.innerHTML = '<div class="empty-state">まだレシートがありません</div>';
      return;
    }
    if (currentHistorySort === 'added') {
      // id昇順（追加順）
      records.sort((a, b) => (b.id || 0) - (a.id || 0));
    } else if (currentHistorySort === 'date-desc') {
      records.sort((a, b) => {
        const aKey = (a.date || '') + (a.time ? ' ' + a.time : '');
        const bKey = (b.date || '') + (b.time ? ' ' + b.time : '');
        return bKey.localeCompare(aKey);
      });
    } else if (currentHistorySort === 'date-asc') {
      records.sort((a, b) => {
        const aKey = (a.date || '') + (a.time ? ' ' + a.time : '');
        const bKey = (b.date || '') + (b.time ? ' ' + b.time : '');
        return aKey.localeCompare(bKey);
      });
    }
    // 検索フィルタリング（店名・日付・金額・商品名・カテゴリ）
    const searchQuery = (currentHistorySearch || '').trim();
    const matchEl = document.getElementById('history-search-match');
    let displayRecords = records;
    const searcher = searchQuery ? buildReceiptSearcher(searchQuery) : null;
    if (searcher) {
      displayRecords = records.map(r => {
        const m = searcher(r);
        return m ? { ...r, _matchedItems: m.items, _matchedFields: m.fields, _storeHit: m.storeHit } : null;
      }).filter(Boolean);
      const itemCount = displayRecords.reduce((s, r) => s + r._matchedItems.length, 0);
      matchEl.textContent = `「${searchQuery}」に一致：${displayRecords.length}レシート（うち商品 ${itemCount}件）`;
      matchEl.style.display = 'block';
      if (displayRecords.length === 0) {
        list.innerHTML = '<div class="empty-state">該当するレシートが見つかりません</div>';
        return;
      }
    } else {
      matchEl.style.display = 'none';
    }

    displayRecords.forEach(r => {
      const li = document.createElement('li');
      li.className = 'history-item ' + receiptTypeClass(r);
      li.dataset.id = r.id;
      const dateTime = r.date ? (r.time ? `${r.date} ${r.time}` : r.date) : '—';
      // 検索時は一致した項目（日付・金額など）と商品名を表示（店名の一致は上の太字にマーカー）
      const matchedItemsHtml = searcher
        ? _searchMatchSummaryHtml({ fields: r._matchedFields, items: r._matchedItems }, searchQuery)
        : '';
      li.innerHTML = `
        <div class="history-left">
          <div class="history-store">${searcher ? _searchStoreHtml(r, searchQuery, r._storeHit) : escHtml(storeDisplayName(r))}</div>
          ${(() => {
            const brand = (r.store_brand || '').trim();
            const store = (r.store || '').trim();
            if (brand && brand !== store) {
              return `<span style="font-size:10px;color:var(--text-dim);background:var(--surface2);padding:1px 7px;border-radius:8px;display:inline-block;margin-bottom:2px;">🏷 ${brand}</span>`;
            }
            const storeDef = loadStoreDefFromStorage();
            if (r.store_brand_id) {
              const entry = storeDef.find(s => s.id === r.store_brand_id);
              if (entry && entry.name !== store) {
                return `<span style="font-size:10px;color:var(--text-dim);background:var(--surface2);padding:1px 7px;border-radius:8px;display:inline-block;margin-bottom:2px;">🏷 ${entry.name}</span>`;
              }
            }
            const matched = storeDef.find(def => store.includes(def.name) || def.name.includes(store));
            if (matched && matched.name !== store) {
              return `<span style="font-size:10px;color:var(--text-dim);background:var(--surface2);padding:1px 7px;border-radius:8px;display:inline-block;margin-bottom:2px;">🏷 ${matched.name}</span>`;
            }
            if (storeDef.some(s => s.name === store)) {
              return `<span style="font-size:10px;color:var(--text-dim);background:var(--surface2);padding:1px 7px;border-radius:8px;display:inline-block;margin-bottom:2px;">🏷 ${store}</span>`;
            }
            return '';
          })()}
          <div class="history-date">${dateTime}</div>
          ${matchedItemsHtml}
        </div>
        <div class="history-right">
          <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end;">
            <button class="recat-btn" title="再カテゴライズ">${recatIconHtml()}</button>
            <div class="history-total">¥${effectiveTotal(r).toLocaleString()}</div>
          </div>
          <div class="history-count">${(r.items || []).length}点</div>
        </div>
        <span class="history-chevron">›</span>
      `;
      // 再カテゴライズボタン：addEventListener で確実にstopPropagation
      const recatBtn = li.querySelector('.recat-btn');
      if (recatShownDoneIds.has(r.id)) recatBtn.textContent = '✅';
      recatBtn.addEventListener('click', e => {
        e.stopPropagation();
        recategorizeReceipt(r.id, recatBtn);
      });
      li.addEventListener('click', () => showDetail(r));
      list.appendChild(li);
    });
  } catch (err) {
    list.innerHTML = `<div class="empty-state">読み込みエラー: ${err.message}</div>`;
  }
}
