// モーダル・詳細画面の「戻る」制御。
// 開くときに history へ積み，閉じるボタン・戻るボタン・Esc はすべて popstate 経由で _closeTopLayer に集約する
import { dialogState, statsState } from '../state.js';
import { _closeLargeEditorInner } from '../categories/large-editor.js';
import { _closeIncomeCatEditorInner } from '../income/income-editor.js';
import { _backFromDetailInner, _closeStatsDetailInner } from '../receipts/receipt-detail.js';
import { _closeSettingsInner } from '../settings/settings-modal.js';
import { _drillUpInner } from '../stats/drill.js';
import { _closeStoreEditorInner } from '../stores/store-editor.js';
import { hideOnboardToast } from '../users/onboarding.js';

// モーダルを開くユーティリティ（closeModalとペア）
export function openModal(id) {
  document.getElementById(id).classList.add('open');
  _pushNavState(id);
}

// ===== 統合History管理（PC Esc / スマホ・ブラウザ戻るボタン 両対応） =====
// 方針:
//   - 画面を「開く」ときに history.pushState でスタックを積む
//   - 「閉じる」ボタンを押したとき → history.back() でスタックを戻す
//   - ブラウザ/スマホの戻るボタン → popstate で対応するUIを閉じる
//   - PCのEscキー → 同じ優先順位で閉じる
//   - _handlingPopstate フラグで二重back防止

export let _handlingPopstate = false;

// historyスタックに状態を積む
export function _pushNavState(type) {
  history.pushState({ navType: type }, '');
}

// UIを「純粋に閉じるだけ」の内部関数群（history操作なし）
// これらをpopstateハンドラとEscから呼ぶ
export function _closeModalInner(id) {
  const el = document.getElementById(id);
  el.classList.remove('open');
  if (el.dataset.mode) delete el.dataset.mode;
  // 案内元のモーダルを閉じたら案内トーストも下げる
  if (id === 'user-modal') hideOnboardToast();
}

// 優先度順に「今開いている最前面のUI」を閉じる共通ロジック
async function _closeTopLayer() {
  if (document.getElementById('store-add-confirm-modal').classList.contains('open')) {
    _closeModalInner('store-add-confirm-modal');
    if (dialogState.storeAddConfirmResolve) { const r = dialogState.storeAddConfirmResolve; dialogState.storeAddConfirmResolve = null; r(null); }
    return;
  }
  if (document.getElementById('wipe-confirm-modal').classList.contains('open')) {
    _closeModalInner('wipe-confirm-modal');
    if (dialogState.wipeConfirmResolve) { const r = dialogState.wipeConfirmResolve; dialogState.wipeConfirmResolve = null; r(false); }
    return;
  }
  if (document.getElementById('delete-auth-modal').classList.contains('open')) {
    _closeModalInner('delete-auth-modal');
    document.getElementById('delete-auth-password').value = '';
    if (dialogState.deleteAuthResolve) { const r = dialogState.deleteAuthResolve; dialogState.deleteAuthResolve = null; r(false); }
    return;
  }
  if (document.getElementById('delete-lock-modal').classList.contains('open')) {
    _closeModalInner('delete-lock-modal'); return;
  }
  if (document.getElementById('income-cat-edit-modal').classList.contains('open')) {
    _closeModalInner('income-cat-edit-modal'); dialogState.incomeCatEditIndex = null; return;
  }
  if (document.getElementById('add-store-modal').classList.contains('open')) {
    _closeModalInner('add-store-modal'); return;
  }
  if (document.getElementById('add-small-modal').classList.contains('open')) {
    _closeModalInner('add-small-modal'); return;
  }
  if (document.getElementById('add-middle-modal').classList.contains('open')) {
    _closeModalInner('add-middle-modal'); return;
  }
  if (document.getElementById('item-edit-modal').classList.contains('open')) {
    _closeModalInner('item-edit-modal'); return;
  }
  if (document.getElementById('receipt-edit-modal').classList.contains('open')) {
    _closeModalInner('receipt-edit-modal'); return;
  }
  if (document.getElementById('yearmonth-modal').classList.contains('open')) {
    _closeModalInner('yearmonth-modal'); return;
  }
  if (document.getElementById('yearly-modal').classList.contains('open')) {
    _closeModalInner('yearly-modal'); return;
  }
  if (document.getElementById('custom-period-modal').classList.contains('open')) {
    _closeModalInner('custom-period-modal'); return;
  }
  if (document.getElementById('user-modal').classList.contains('open')) {
    _closeModalInner('user-modal'); return;
  }
  if (document.getElementById('move-middle-modal').classList.contains('open')) {
    _closeModalInner('move-middle-modal'); return;
  }
  if (document.getElementById('add-large-modal').classList.contains('open')) {
    _closeModalInner('add-large-modal'); return;
  }
  if (document.getElementById('add-middle-to-large-modal').classList.contains('open')) {
    _closeModalInner('add-middle-to-large-modal'); return;
  }
  if (document.getElementById('income-cat-editor-overlay').classList.contains('open')) {
    _closeIncomeCatEditorInner(); return;
  }
  if (document.getElementById('large-editor-overlay').classList.contains('open')) {
    _closeLargeEditorInner(); return;
  }
  if (document.getElementById('store-editor-overlay').classList.contains('open')) {
    _closeStoreEditorInner(); return;
  }
  if (document.getElementById('settings-modal').classList.contains('open')) {
    _closeSettingsInner(); return;
  }
  if (document.getElementById('stats-detail-view').style.display !== 'none') {
    _closeStatsDetailInner(); return;
  }
  if (document.getElementById('history-detail-view').style.display !== 'none') {
    _backFromDetailInner(); return;
  }
  if (statsState.isDrill || statsState.drillLarge || statsState.drillMiddle) {
    await _drillUpInner(); return;
  }
}

// 閉じるボタン用：history.back() を呼び，実際に閉じる処理は popstate 側で行う
export function closeModal(id) {
  if (_handlingPopstate) { _closeModalInner(id); return; }
  history.back(); // popstate 経由で _closeModalInner が呼ばれる
}
export function initPopstate() {
  window.addEventListener('popstate', async e => {
    if (dialogState.skipNextCloseTopLayer) { dialogState.skipNextCloseTopLayer = false; return; }
    _handlingPopstate = true;
    try {
      await _closeTopLayer();
    } finally {
      _handlingPopstate = false;
    }
  });
}

// --- PCはEscキーでも閉じる（history.back()経由で統一） ---
export function initEscapeKey() {
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    // 何か開いていれば history.back() → popstate → _closeTopLayer の流れで閉じる
    const anyOpen =
      document.getElementById('store-add-confirm-modal').classList.contains('open') ||
      document.getElementById('add-small-modal').classList.contains('open') ||
      document.getElementById('add-middle-modal').classList.contains('open') ||
      document.getElementById('item-edit-modal').classList.contains('open') ||
      document.getElementById('receipt-edit-modal').classList.contains('open') ||
      document.getElementById('yearmonth-modal').classList.contains('open') ||
      document.getElementById('custom-period-modal').classList.contains('open') ||
      document.getElementById('user-modal').classList.contains('open') ||
      document.getElementById('large-editor-overlay').classList.contains('open') ||
      document.getElementById('add-large-modal').classList.contains('open') ||
      document.getElementById('add-middle-to-large-modal').classList.contains('open') ||
      document.getElementById('move-middle-modal').classList.contains('open') ||
      document.getElementById('store-editor-overlay').classList.contains('open') ||
      document.getElementById('settings-modal').classList.contains('open') ||
      document.getElementById('stats-detail-view').style.display !== 'none' ||
      document.getElementById('history-detail-view').style.display !== 'none' ||
      statsState.isDrill;
    if (anyOpen) history.back();
  });
}
