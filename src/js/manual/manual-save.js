// 手入力の保存と自動カテゴリ分け
import { dataState, manualState } from '../state.js';
import { DEFAULT_LARGE_DEF } from '../categories/default-categories.js';
import { dbAdd } from '../core/receipts-db.js';
import { incomeCategoryNames } from '../income/mixed-receipt.js';
import { _manualEditTargetId, _saveManualIntoExistingReceipt } from './add-to-receipt.js';
import { _manualEntryType, clearManualEntry } from './manual-entry.js';
import { addManualItem } from './manual-items.js';
import {
  RECAT_MAX_CONCURRENT, recatActiveCount, recatDoneIds, recategorizeReceipt,
} from '../recat/recategorize.js';
import { _refreshHistoryAfterEdit } from '../receipts/receipt-detail.js';
import { _applyAddedStore, _resolveStoreToAdd } from '../stores/store-add.js';
import { autoRegisterStoreBrand, cleanStoreBrand, sanitizeStoreName } from '../stores/store-names.js';
import { _spSt } from '../stores/store-picker.js';
import { debugNotice } from '../ui/notice.js';
import { playAutoCatDoneChime, playAutoCatFailChime, playSaveChime } from '../ui/sound.js';
import { showManualStatus } from '../ui/status.js';
import { promptSetup } from '../users/onboarding.js';
import { getCurrentUser } from '../users/users.js';

// 店舗欄：支出の商品がある、または支出を入力中なら表示（収入だけのときは店舗なし）
// 店舗欄：支出・収入どちらでも表示（収入は給料の支払元などを記録できる）。
// 収入だけを入力中は見出しを「収入元（店舗）」にする
export function _syncManualStoreArea() {
  const storeArea = document.getElementById('manual-store-area');
  if (!storeArea) return;
  storeArea.style.display = 'block';
  const label = document.getElementById('manual-store-label');
  if (label) {
    const hasExpense = manualState.items.some(i => i.entry_type !== 'income');
    label.textContent = (_manualEntryType === 'income' && !hasExpense) ? '収入元（店舗）' : '店舗名';
  }
}

// 収入レシートの店名欄。以前は収入カテゴリ名（「給与・賞与」など）を店名欄に入れていたので、
// それは「店舗なし」として扱う（表示はこれまでどおりカテゴリ名になる）
export function receiptStoreForPicker(r) {
  if (!r || !r.store) return '';
  if (r.entry_type === 'income' && incomeCategoryNames().has(r.store)) return '';
  return r.store;
}

export async function saveManualReceipt() {
  if (!getCurrentUser()) { promptSetup(); return; }
  // 入力欄に書きかけの1件があれば取り込む
  //（「＋ 商品を追加」で積んだ分は manualItems に保持されている）
  const _priceEl = document.getElementById('manual-item-price');
  if (_priceEl && _priceEl.validity && _priceEl.validity.badInput) {
    addManualItem({ silent: true }); // 欄の強調と理由の表示だけ行う
    showManualStatus('error', '金額は数字で入力してください');
    return;
  }
  addManualItem({ silent: true });
  if (manualState.items.length === 0) {
    showManualStatus('error', '商品名か金額を入力してください');
    return;
  }
  // 収入の商品だけなら収入レシート、支出の商品が1つでもあれば支出レシート（収入の商品も同じレシートに入れる）
  const allIncome = manualState.items.every(it => it.entry_type === 'income');
  // 「追加」欄に確定前の店舗名があれば、似ている店舗名の確認をしてから保存する
  if (_spSt('manual').mode === 'input') {
    const txt = document.getElementById('manual-store-text');
    if (txt && txt.value.trim()) {
      txt.blur();
      const res = await _resolveStoreToAdd(txt.value);
      if (res.status === 'busy') { debugNotice('saveManualReceipt', '店舗名の確認中です。確認画面で選んでから保存してください'); return; }
      if (res.status === 'cancel') { showManualStatus('error', '保存を中止しました（店舗名を確認してください）'); return; }
      if (res.status === 'ok') _applyAddedStore(res.name);
      // 'invalid'（店名にならない語）は従来どおり下の処理に任せる
    }
  }
  let store = document.getElementById('manual-store').value.trim();

  if (!store || store === '手入力' || store === '店舗を選択') {
    // 店舗未選択なら null（収入で未選択なら一覧などではカテゴリ名を出す）
    // 店舗未選択ならカテゴリ名などで埋めず null のままにする
    store = null;
  }
  // 自動カテゴライズ時のヒントにする大カテゴリ名（保存後にフォームが変わる前に控える）
  const _defForHint = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  const largeHint = _manualEntryType === 'expense' ? (_defForHint[manualState.largeIdx]?.large || '') : '';
  const date = document.getElementById('manual-date').value;
  const time = document.getElementById('manual-time').value || null;

  if (!date)  { showManualStatus('error', '日付を入力してください'); return; }

  try {
    if (store) store = sanitizeStoreName(store) || null;
    const storeBrand = store ? cleanStoreBrand(store) : null;
    const storeBrandId = storeBrand ? autoRegisterStoreBrand(storeBrand) : null;
    // 収入の場合は price を負値にして保存（集計で区別）
  // 自動カテゴライズ対象の商品 index を控え、保存データからは印を外す
  const autoCatIdx = [];
  let noKeyFallbackCount = 0; // APIキー無しで「その他」系に入れた商品の数（保存メッセージ用）
  const signedItems = manualState.items.map((it, i) => {
    const { _autoCat, _existing, _noKeyFallback, ...rest } = it;
    if (_autoCat) autoCatIdx.push(i);
    if (_noKeyFallback) noKeyFallbackCount++;
    const type = rest.entry_type === 'income' ? 'income' : 'expense';
    // 収入はマイナスで保存。支出は入力どおり（値引きのマイナス入力もそのまま）
    return { ...rest, price: type === 'income' ? -Math.abs(rest.price || 0) : (rest.price || 0), entry_type: type };
  });
  const total = signedItems.reduce((s, i) => s + (i.price || 0), 0);
    // 詳細の「＋ 商品を追加」から開いたときは、新しいレシートではなく元のレシートを更新する
    // APIキー無しで「その他」系に入れた商品があれば、保存メッセージに添える
    const noKeyNote = noKeyFallbackCount > 0 ? '（APIキー未設定のため、カテゴリ未選択の商品は「その他」で保存しました）' : '';
    if (_manualEditTargetId != null) {
      await _saveManualIntoExistingReceipt({ store, storeBrand, storeBrandId, date, time, signedItems, allIncome, autoCatIdx, largeHint, noKeyNote });
      return;
    }
    const newId = await dbAdd('receipts', {
      store,
      store_brand: storeBrand,
      store_brand_id: storeBrandId || null,
      date,
      time,
      total,
      entry_type: allIncome ? 'income' : 'expense',
      items: signedItems,
      split_enabled: manualState.split.on,
      split_count: manualState.split.count,
      manually_entered: true,
      saved_at: new Date().toISOString()
    });
    playSaveChime();
    // 連続入力しやすいよう、日付・支出/収入・カテゴリ（大・中・小）は直前の内容を引き継ぐ
    // （設定「追加毎にカテゴリ選択状態を初期化」がONならカテゴリは初期化）
    clearManualEntry({ keepPrevious: true });
    if (autoCatIdx.length > 0 && localStorage.getItem('gemini_api_key')) {
      showManualStatus('success', '保存しました！（カテゴリを自動判定中…）');
      autoCategorizeManualItems(newId, autoCatIdx, largeHint);
    } else {
      showManualStatus('success', '保存しました！' + noKeyNote);
    }
  } catch(err) {
    showManualStatus('error', `保存エラー: ${err.message}`);
  }
}

// 手入力で中カテゴリ未選択だった商品を、保存後に裏で自動カテゴライズする
export async function autoCategorizeManualItems(id, indices, largeHint) {
  const dummyBtn = document.createElement('button');
  // 同時実行上限に当たったら少し待って再試行する
  for (let i = 0; i < 10 && recatActiveCount >= RECAT_MAX_CONCURRENT; i++) {
    await new Promise(r => setTimeout(r, 1500));
  }
  await recategorizeReceipt(id, dummyBtn, { onlyIndices: indices, largeHint, skipStoreBrand: true });
  if (dummyBtn.dataset.cancelled) {
    showManualStatus('error', '自動カテゴライズを中断しました（履歴の🔄で再試行できます）');
    return;
  }
  if (dummyBtn.classList.contains('error')) {
    showManualStatus('error', `自動カテゴライズに失敗しました（履歴の🔄で再試行できます）`);
    playAutoCatFailChime();
    console.warn(dummyBtn.dataset.errorMsg);
    return;
  }
  // 同時実行の上限などで実行されずに戻った場合（エラー印も完了印もない）
  if (!recatDoneIds.has(id)) {
    showManualStatus('error', '自動カテゴライズを実行できませんでした（履歴の🔄で再試行できます）');
    playAutoCatFailChime();
    return;
  }
  showManualStatus('success', 'カテゴリを自動判定しました');
  playAutoCatDoneChime(); // カテゴリ分けが終わったことを音で知らせる
  try { if (typeof _refreshHistoryAfterEdit === 'function') await _refreshHistoryAfterEdit(); } catch (_) {}
}
