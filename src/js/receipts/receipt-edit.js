// レシート・商品の編集と削除
import { detailState, scanState } from '../state.js';
import { midNameToId, resolveMiddleName } from '../categories/category-def.js';
import { _pushNavState, closeModal } from '../core/navigation.js';
import { dbDelete, dbPut } from '../core/receipts-db.js';
import { loadIncomeCategories } from '../income/income-categories.js';
import { incomeCategoryNames, normalizeItemEntryType } from '../income/mixed-receipt.js';
import { receiptStoreForPicker } from '../manual/manual-save.js';
import { buildMiddleCategorySelectFromItem } from './category-select.js';
import { itemQty, receiptExtraOf } from './receipt-calc.js';
import { _renderDetail } from './receipt-detail.js';
import { previewEditItemIndex } from '../scan/preview-edit.js';
import { renderResult } from '../scan/scan-result.js';
import { _applyAddedStore, _resolveStoreToAdd, _showStoreAddMsg } from '../stores/store-add.js';
import { autoRegisterStoreBrand, cleanStoreBrand } from '../stores/store-names.js';
import { _spSt, initStorePicker } from '../stores/store-picker.js';
import { debugNotice } from '../ui/notice.js';

// レシート情報編集
export function openReceiptEditModal() {
  const isIncome = detailState.record.entry_type === 'income';
  // 支出・収入どちらも店舗を選ぶ（収入のカテゴリは商品の編集で変える）
  document.getElementById('edit-store-text-row').style.display = 'block';
  document.getElementById('edit-income-cat-row').style.display = 'none';
  const lbl = document.querySelector('#edit-store-text-row .modal-label');
  if (lbl) lbl.textContent = isIncome ? '収入元（店舗）' : '店舗名';
  initStorePicker('edit', receiptStoreForPicker(detailState.record));
  document.getElementById('edit-date-input').value = detailState.record.date || '';
  document.getElementById('edit-time-input').value = detailState.record.time || '';
  document.getElementById('receipt-edit-modal').classList.add('open');
  _pushNavState('receipt-edit-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export async function saveReceiptEdit() {
  const modal = document.getElementById('receipt-edit-modal');
  const isPreview = modal.dataset.mode === 'preview';
  let newStore;
  {
    // 「追加」欄に確定前の店舗名があれば、似ている店舗名の確認をしてから保存する
    if (_spSt('edit').mode === 'input') {
      const txt = document.getElementById('edit-store-text');
      if (txt && txt.value.trim()) {
        txt.blur();
        const res = await _resolveStoreToAdd(txt.value);
        if (res.status === 'busy') { debugNotice('saveReceiptEdit', '店舗名の確認中です。確認画面で選んでから保存してください'); return; }
        if (res.status === 'cancel') { _showStoreAddMsg('保存を中止しました（店舗名を確認してください）', true, 'edit'); return; }
        if (res.status === 'invalid') { _showStoreAddMsg(`「${res.name}」は店舗名として登録できません`, true, 'edit'); return; }
        if (res.status === 'ok') _applyAddedStore(res.name, 'edit');
      }
    }
    newStore = _spSt('edit').selected;
  }
  const newDate  = document.getElementById('edit-date-input').value;
  const newTime  = document.getElementById('edit-time-input').value || null;
  // 店舗名が変わったときだけ、ブランド名と店ID も新しい店名に合わせる（空にしたら店舗なし）
  const target = isPreview ? scanState.parsedData : detailState.record;
  const storeChanged = (newStore || '') !== (isPreview ? (target.store || '') : receiptStoreForPicker(target));

  if (isPreview) {
    // parsedData を直接更新
    if (storeChanged) {
      scanState.parsedData.store = newStore || null;
      scanState.parsedData.store_brand = newStore ? cleanStoreBrand(newStore) : null;
    }
    if (newDate)  scanState.parsedData.date = newDate;
    scanState.parsedData.time = newTime;
    closeModal('receipt-edit-modal');
    renderResult(scanState.parsedData);
  } else {
    if (storeChanged) {
      detailState.record.store = newStore || null;
      const brand = newStore ? cleanStoreBrand(newStore) : null;
      detailState.record.store_brand = brand;
      detailState.record.store_brand_id = brand ? autoRegisterStoreBrand(brand) : null;
    }
    detailState.record.date  = newDate  || detailState.record.date;
    detailState.record.time  = newTime;
    await dbPut('receipts', detailState.record);
    closeModal('receipt-edit-modal');
    _renderDetail();
  }
}

// 商品編集
export function openItemEditModal(idx) {
  detailState.itemIndex = idx;
  const item = detailState.record.items[idx];
  document.getElementById('edit-item-name').value = item.name || '';
  document.getElementById('edit-item-price').value = item.price || 0;
  document.getElementById('edit-item-qty').value = itemQty(item);

  // 収入レシートかどうかで UI を切り替える
  // （支出レシートのマイナス金額は割引・ポイント利用なので収入扱いにしない）
  const isIncome = detailState.record.entry_type === 'income';

  const largeCatSel  = document.getElementById('edit-item-large-cat');
  const largeCatLabel= document.getElementById('edit-large-label');
  const midSel       = document.getElementById('edit-item-large');
  const smallCon     = document.getElementById('small-cat-container');
  const midLabel     = midSel.previousElementSibling; // 「中カテゴリ」ラベル
  const smallLabel   = smallCon.previousElementSibling; // 「小カテゴリ」ラベル

  if (isIncome) {
    // ── 収入モード：大/中/小カテゴリ行を非表示にして収入カテゴリselectを表示 ──
    largeCatSel.style.display   = 'none';
    largeCatLabel.style.display = 'none';
    midSel.style.display        = 'none';
    if (midLabel)   midLabel.style.display   = 'none';
    smallCon.style.display      = 'none';
    if (smallLabel) smallLabel.style.display = 'none';

    // 収入カテゴリselectをmidSel代わりに組み立て
    midSel.innerHTML = '';
    const incomeNames = loadIncomeCategories();
    const currentMid = resolveMiddleName(item) || item.middle_category || '';
    incomeNames.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      if (name === currentMid) opt.selected = true;
      midSel.appendChild(opt);
    });
    midSel.style.display = 'block';
    if (midLabel) { midLabel.style.display = 'block'; midLabel.textContent = '収入カテゴリ'; }
  } else {
    // ── 支出モード：通常の大/中/小カテゴリ ──
    if (midLabel)   midLabel.style.display   = 'block';
    if (midLabel)   midLabel.textContent     = '中カテゴリ';
    midSel.style.display = 'block';
    smallCon.style.display = 'block';
    if (smallLabel) smallLabel.style.display = 'block';

    buildMiddleCategorySelectFromItem(item);
    // small_category の初期値を正しくセット
    const smallEl = document.getElementById('edit-item-small');
    if (smallEl && item.small_category) {
      if (smallEl.tagName === 'SELECT') {
        const match = [...smallEl.options].find(o => o.value === item.small_category);
        if (match) smallEl.value = item.small_category;
      } else {
        smallEl.value = item.small_category;
      }
    }
  }

  document.getElementById('item-edit-modal').classList.add('open');
  _pushNavState('item-edit-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export async function saveItemEdit() {
  const modal = document.getElementById('item-edit-modal');
  const isPreview = modal.dataset.mode === 'preview';

  const newName  = document.getElementById('edit-item-name').value.trim();
  const newMid   = document.getElementById('edit-item-large').value;
  const newSmall = document.getElementById('edit-item-small')?.value?.trim() || '';
  const newPrice = parseInt(document.getElementById('edit-item-price').value) || 0;
  const newQty   = Math.max(1, parseInt(document.getElementById('edit-item-qty').value, 10) || 1);

  // 収入レシートかどうか（支出レシートのマイナス金額は割引として扱う）
  const isIncome = !isPreview && !!detailState.record && detailState.record.entry_type === 'income';
  // 支出レシートでも、収入カテゴリ（ポイントなど）を選んだ商品は収入として同じレシートに入れる
  const itemIncome = !isIncome && incomeCategoryNames().has(newMid);
  // 外税（合計 − 商品合計）は商品を直しても保つ
  const _keepExtra = receiptExtraOf(isPreview ? scanState.parsedData : detailState.record);

  if (isPreview) {
    let item;
    if (previewEditItemIndex !== null) {
      item = scanState.parsedData.items[previewEditItemIndex];
      item.name = newName || item.name;
      item.middle_category = newMid;
      item.middle_category_id = itemIncome ? null : (midNameToId(newMid) || null);
      item.small_category = newSmall || (itemIncome ? '' : item.small_category);
      item.price = newPrice;
      item.quantity = newQty;
    } else {
      item = {
        name: newName || '新しい商品',
        middle_category: newMid,
        middle_category_id: itemIncome ? null : (midNameToId(newMid) || null),
        small_category: newSmall,
        price: newPrice,
        quantity: newQty
      };
      scanState.parsedData.items.push(item);
    }
    normalizeItemEntryType(item, itemIncome);
    scanState.parsedData.total = scanState.parsedData.items.reduce((s, i) => s + (i.price || 0), 0) + _keepExtra;
    closeModal('item-edit-modal');
    renderResult(scanState.parsedData);
  } else {
    const item = detailState.record.items[detailState.itemIndex];
    item.name = newName || item.name;
    item.middle_category = newMid;
    item.middle_category_id = (isIncome || itemIncome) ? null : (midNameToId(item.middle_category) || null);
    if (!isIncome) item.small_category = newSmall || (itemIncome ? '' : item.small_category);
    item.price = newPrice;
    item.quantity = newQty;
    item.manually_categorized = true;
    // 支出レシート内の商品：収入カテゴリなら収入（金額はマイナス）、それ以外は支出
    if (!isIncome) normalizeItemEntryType(item, itemIncome);
    detailState.record.total = detailState.record.items.reduce((s, i) => s + (i.price || 0), 0) + _keepExtra;
    await dbPut('receipts', detailState.record);
    closeModal('item-edit-modal');
    _renderDetail();
  }
}

export async function deleteCurrentItem() {
  if (!confirm('この商品を削除しますか？')) return;
  const modal = document.getElementById('item-edit-modal');
  const isPreview = modal.dataset.mode === 'preview';

  if (isPreview) {
    if (previewEditItemIndex !== null) {
      const _keepExtra = receiptExtraOf(scanState.parsedData);
      scanState.parsedData.items.splice(previewEditItemIndex, 1);
      scanState.parsedData.total = scanState.parsedData.items.reduce((s, i) => s + (i.price || 0), 0) + _keepExtra;
    }
    closeModal('item-edit-modal');
    renderResult(scanState.parsedData);
  } else {
    const _keepExtra = receiptExtraOf(detailState.record);
    detailState.record.items.splice(detailState.itemIndex, 1);
    detailState.record.total = detailState.record.items.reduce((s, i) => s + (i.price || 0), 0) + _keepExtra;
    await dbPut('receipts', detailState.record);
    closeModal('item-edit-modal');
    _renderDetail();
  }
}

// レシートごと削除
export async function deleteCurrentReceipt() {
  if (!confirm('このレシートを削除しますか？')) return;
  await dbDelete('receipts', detailState.recordId);
  // 詳細を開いたときに pushState 済みなので、戻るだけで popstate 側が閉じて描き直す
  history.back();
}
