// 収入カテゴリの編集画面
import { dialogState } from '../state.js';
import { escHtml } from '../core/html.js';
import { _handlingPopstate, _pushNavState, closeModal, openModal } from '../core/navigation.js';
import { dbGetAll, dbPut } from '../core/receipts-db.js';
import { loadIncomeCategories, saveIncomeCategories } from './income-categories.js';
import { initIncomeCatDragDrop } from './income-editor-dnd.js';
import { refreshManualCategoryUI } from '../manual/manual-category.js';
import { _closeSettingsInner } from '../settings/settings-modal.js';
import { loadStats } from '../stats/stats-view.js';
import { STORE_DEF_KEY, loadStoreDefFromStorage, updateStoreDefStatus } from '../stores/store-def.js';
import { debugNotice } from '../ui/notice.js';

export function updateIncomeCatStatus() {
  const el = document.getElementById('income-cat-status');
  if (!el) return;
  const list = loadIncomeCategories();
  el.textContent = list.length + ' 件';
}

export function openIncomeCatEditorFromSettings() {
  _closeSettingsInner();
  document.getElementById('income-cat-editor-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  renderIncomeCatList();
  _pushNavState('income-cat-editor');
}

export function closeIncomeCatEditor() {
  if (_handlingPopstate) { _closeIncomeCatEditorInner(); return; }
  history.back();
}

export function _closeIncomeCatEditorInner() {
  document.getElementById('income-cat-editor-overlay').classList.remove('open');
  document.body.style.overflow = '';
  updateIncomeCatStatus();
  // 手入力フォームのドロップダウンも最新化
  refreshManualCategoryUI();
}

export function renderIncomeCatList() {
  const ul = document.getElementById('income-cat-list-ui');
  if (!ul) return;
  const list = loadIncomeCategories();
  ul.innerHTML = '';
  if (list.length === 0) {
    ul.innerHTML = '<div style="font-size:13px;color:var(--text-dim);padding:8px 0;">カテゴリがありません</div>';
    return;
  }
  list.forEach((name, idx) => {
    const row = document.createElement('div');
    row.className = 'income-cat-row';
    row.dataset.idx = idx;
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--border);background:var(--surface);';
    row.innerHTML = `
      <span class="income-cat-drag-handle" title="ドラッグで並び替え"
        style="color:var(--text-dim);font-size:14px;cursor:grab;flex-shrink:0;padding:0 4px;touch-action:none;user-select:none;">⠿</span>
      <span style="flex:1;font-size:14px;">${escHtml(name)}</span>
      <button onclick="openEditIncomeCatModal(${idx})"
        style="background:none;border:1px solid var(--border);border-radius:6px;color:var(--text-dim);font-size:13px;padding:4px 10px;cursor:pointer;font-family:inherit;">✏️</button>
      <button onclick="deleteIncomeCatItem(${idx})"
        style="background:none;border:1px solid var(--border);border-radius:6px;color:var(--danger);font-size:13px;padding:4px 10px;cursor:pointer;">削除</button>
    `;
    ul.appendChild(row);
  });
  initIncomeCatDragDrop(ul);
}

export function addIncomeCatItem() {
  const input = document.getElementById('income-cat-new-input');
  const name = input.value.trim();
  const msg = document.getElementById('income-cat-msg');
  if (!name) { msg.style.color='var(--danger)'; msg.textContent='カテゴリ名を入力してください'; return; }
  const list = loadIncomeCategories();
  if (list.includes(name)) { msg.style.color='var(--danger)'; msg.textContent='同じ名前がすでに存在します'; return; }
  list.push(name);
  saveIncomeCategories(list);
  input.value = '';
  msg.style.color='var(--accent)'; msg.textContent='追加しました';
  setTimeout(() => { if(msg) msg.textContent=''; }, 2000);
  renderIncomeCatList();
}

export function openEditIncomeCatModal(idx) {
  const list = loadIncomeCategories();
  if (!list[idx]) { debugNotice('openEditIncomeCatModal', 'この収入カテゴリが見つかりません。画面を開き直してください', { idx, list }, 'error'); return; }
  dialogState.incomeCatEditIndex = idx;
  const input = document.getElementById('income-cat-edit-input');
  input.value = list[idx];
  openModal('income-cat-edit-modal');
  setTimeout(() => { input.focus(); input.select(); }, 50);
}

/**
 * 既存レコードの収入カテゴリ名を旧名→新名に置換する。
 * 収入カテゴリは（中カテゴリと違い）idではなく名前で紐付いているため、
 * 名前変更時にレコード側も更新しないと過去データが旧名のまま孤立する。
 * @returns {Promise<number>} 更新したレコード件数
 */
async function migrateIncomeCatName(oldName, newName) {
  const all = await dbGetAll('receipts');
  const brandIds = new Set();
  let updated = 0;

  for (const r of all) {
    const isIncomeReceipt = r.entry_type === 'income';
    let changed = false;

    if (isIncomeReceipt && r.store === oldName)       { r.store = newName;       changed = true; }
    if (isIncomeReceipt && r.store_brand === oldName) { r.store_brand = newName; changed = true; }
    // 支出レシートに混ざった収入の商品（ポイント利用など）も名前を揃える
    (r.items || []).forEach(it => {
      if (it.middle_category === oldName && (isIncomeReceipt || it.entry_type === 'income')) {
        it.middle_category = newName; changed = true;
      }
    });

    if (changed) {
      if (r.store_brand_id) brandIds.add(r.store_brand_id);
      await dbPut('receipts', r);
      updated++;
    }
  }

  // 収入カテゴリは保存時に店ブランドとしても自動登録されるため、
  // 対象レコードが参照している店定義エントリも同時にリネームする
  if (brandIds.size > 0) {
    const stores = loadStoreDefFromStorage();
    let storeChanged = false;
    stores.forEach(s => {
      if (brandIds.has(s.id) && s.name === oldName) { s.name = newName; storeChanged = true; }
    });
    if (storeChanged) {
      stores.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
      localStorage.setItem(STORE_DEF_KEY, JSON.stringify(stores));
      updateStoreDefStatus();
    }
  }

  return updated;
}

export async function saveIncomeCatRename() {
  const input = document.getElementById('income-cat-edit-input');
  const newName = input.value.trim();
  const msg = document.getElementById('income-cat-msg');
  if (dialogState.incomeCatEditIndex === null) { closeModal('income-cat-edit-modal'); return; }
  if (!newName) { alert('カテゴリ名を入力してください'); return; }

  const list = loadIncomeCategories();
  const oldName = list[dialogState.incomeCatEditIndex];
  if (newName === oldName) { closeModal('income-cat-edit-modal'); return; }
  if (list.includes(newName)) { alert('同じ名前がすでに存在します'); return; }

  list[dialogState.incomeCatEditIndex] = newName;
  saveIncomeCategories(list);

  let updated = 0;
  try {
    updated = await migrateIncomeCatName(oldName, newName);
  } catch (e) {
    console.error('収入カテゴリ名の反映に失敗', e);
    if (msg) { msg.style.color = 'var(--danger)'; msg.textContent = 'カテゴリ名は変更しましたが、既存レコードの更新に失敗しました'; }
    dialogState.incomeCatEditIndex = null;
    renderIncomeCatList();
    closeModal('income-cat-edit-modal');
    return;
  }

  dialogState.incomeCatEditIndex = null;
  renderIncomeCatList();
  closeModal('income-cat-edit-modal');

  if (msg) {
    msg.style.color = 'var(--accent)';
    msg.textContent = `「${oldName}」→「${newName}」に変更しました` + (updated > 0 ? `（レコード${updated}件を更新）` : '');
    setTimeout(() => { if (msg) msg.textContent = ''; }, 3000);
  }

  // 集計タブが表示中なら即時反映
  const statsTab = document.getElementById('tab-stats');
  if (statsTab && statsTab.classList.contains('active')) loadStats();
}

export function deleteIncomeCatItem(idx) {
  const list = loadIncomeCategories();
  if (!confirm(`「${list[idx]}」を削除しますか？`)) return;
  list.splice(idx, 1);
  saveIncomeCategories(list);
  renderIncomeCatList();
}
