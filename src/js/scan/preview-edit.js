// 保存前の解析結果の編集
import { scanState } from '../state.js';
import { _pushNavState } from '../core/navigation.js';
import { buildMiddleCategorySelect, buildMiddleCategorySelectFromItem } from '../receipts/category-select.js';
import { itemQty } from '../receipts/receipt-calc.js';
import { pauseAutoSave } from './auto-save.js';
import { initStorePicker } from '../stores/store-picker.js';

// ===== プレビュー編集（保存前の解析結果を直接編集） =====
export let previewEditItemIndex = null; // null=新規追加, 数値=編集中index

// 店舗・日付を編集
export function openPreviewReceiptEdit() {
  pauseAutoSave();
  initStorePicker('edit', scanState.parsedData.store || '');
  document.getElementById('edit-date-input').value = scanState.parsedData.date || '';
  document.getElementById('edit-time-input').value = scanState.parsedData.time || '';
  // 保存ボタンをプレビュー用に差し替え
  const modal = document.getElementById('receipt-edit-modal');
  modal.dataset.mode = 'preview';
  modal.classList.add('open');
  _pushNavState('receipt-edit-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

// 商品を編集（index指定）または新規追加（引数なし）
export function openPreviewItemEdit(idx) {
  pauseAutoSave();
  previewEditItemIndex = (idx !== undefined) ? idx : null;
  const modal = document.getElementById('item-edit-modal');
  modal.dataset.mode = 'preview';

  if (previewEditItemIndex !== null) {
    const item = scanState.parsedData.items[previewEditItemIndex];
    document.getElementById('edit-item-name').value = item.name || '';
    document.getElementById('edit-item-price').value = item.price || 0;
    document.getElementById('edit-item-qty').value = itemQty(item);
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
  } else {
    // 新規追加
    document.getElementById('edit-item-name').value = '';
    document.getElementById('edit-item-price').value = 0;
    document.getElementById('edit-item-qty').value = 1;
    buildMiddleCategorySelect('');
  }
  modal.classList.add('open');
  _pushNavState('item-edit-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

// 商品追加ボタン用
export function openPreviewAddItem() {
  openPreviewItemEdit(undefined);
}
