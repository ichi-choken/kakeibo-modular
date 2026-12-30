// 既存のレシートへの商品追加
import { detailState, manualState } from '../state.js';
import { escHtml } from '../core/html.js';
import { dbGetAll, dbPut } from '../core/receipts-db.js';
import { incomeCategoryNames, itemIsIncome } from '../income/mixed-receipt.js';
import { clearManualEntry, setManualEntryType } from './manual-entry.js';
import { renderManualItems } from './manual-items.js';
import { autoCategorizeManualItems, receiptStoreForPicker } from './manual-save.js';
import { _resetManualSplit } from './manual-split.js';
import { _showDetailBase, _showDetailFromStatsBase } from '../receipts/receipt-detail.js';
import { storeDisplayName } from '../stores/store-names.js';
import { initStorePicker } from '../stores/store-picker.js';
import { debugNotice } from '../ui/notice.js';
import { playSaveChime } from '../ui/sound.js';
import { showManualStatus } from '../ui/status.js';
import { switchTab } from '../ui/tabs.js';

// ===== 既存のレシートに商品を追加する（詳細の「＋ 商品を追加」） =====
// 追加タブの手入力フォームに、そのレシートの商品・日付・店舗を読み込んで開く。
// 既存の商品は追加済みの商品として上に並び、保存するとそのレシートを更新する。
// （起動処理の中で clearManualEntry から参照されても大丈夫なよう var にする）
export let _manualEditTargetId = null;     // 追加先のレシートid（null なら通常の新規追加）
let _manualEditReturnCtx = 'history'; // 保存・中止後に戻る詳細の場所（'history' | 'stats'）

export async function addItemsToCurrentReceipt() {
  if (!detailState.record) { debugNotice('addItemsToCurrentReceipt', '追加先のレシートが読み込めていません。詳細を開き直してください', { currentRecord: detailState.record }, 'error'); return; }
  const all = await dbGetAll('receipts');
  const r = all.find(x => x.id === detailState.record.id) || detailState.record;
  _manualEditTargetId = r.id;
  _manualEditReturnCtx = detailState.context === 'stats' ? 'stats' : 'history';

  switchTab('upload');
  clearManualEntry({ keepEditTarget: true });
  // 既存の商品：収入は手入力と同じく正の金額で持ち、保存時にマイナスへ戻す
  const names = incomeCategoryNames();
  manualState.items = (r.items || []).map(it => {
    const inc = itemIsIncome(r, it, names);
    return { ...JSON.parse(JSON.stringify(it)), price: inc ? Math.abs(it.price || 0) : (it.price || 0),
             entry_type: inc ? 'income' : 'expense', _existing: true };
  });
  const hasExpense = manualState.items.some(i => i.entry_type !== 'income');
  setManualEntryType(hasExpense ? 'expense' : 'income');
  if (r.date) document.getElementById('manual-date').value = r.date;
  document.getElementById('manual-time').value = r.time || '';
  initStorePicker('manual', receiptStoreForPicker(r));
  _resetManualSplit(r.split_enabled, r.split_count);
  renderManualItems();
  _renderManualEditBanner(r);

  const sec = document.getElementById('manual-entry-section');
  if (sec) setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  setTimeout(() => document.getElementById('manual-item-name')?.focus(), 300);
}

function _renderManualEditBanner(r) {
  const el = document.getElementById('manual-edit-banner');
  const btn = document.getElementById('manual-save-btn');
  if (!el) return;
  if (_manualEditTargetId == null || !r) {
    el.style.display = 'none';
    el.innerHTML = '';
    if (btn) btn.textContent = '💾 保存する';
    return;
  }
  el.innerHTML = `<span class="meb-text">✏️ 「${escHtml(storeDisplayName(r))}」（${escHtml(r.date || '日付なし')}）のレシートに商品を追加中</span>
    <button type="button" onclick="cancelManualEditTarget()">やめる</button>`;
  el.style.display = 'flex';
  if (btn) btn.textContent = '💾 レシートを更新';
}

export function _exitManualEditTarget() {
  _manualEditTargetId = null;
  _renderManualEditBanner(null);
}

// 追加をやめて、元のレシートの詳細へ戻る（入力内容は捨てる）
export async function cancelManualEditTarget() {
  const id = _manualEditTargetId;
  const ctx = _manualEditReturnCtx;
  _exitManualEditTarget();
  clearManualEntry();
  if (id != null) await _returnToReceiptDetail(id, ctx);
}

// 詳細へ戻る（詳細を開いたときの履歴は残っているので、表示だけ戻す）
// switchTab だとカレンダーの月や集計の期間が初期化されるので、タブの表示切り替えだけ行う
async function _returnToReceiptDetail(id, ctx) {
  const all = await dbGetAll('receipts');
  const r = all.find(x => x.id === id);
  const tab = ctx === 'stats' ? 'stats' : 'history';
  document.querySelectorAll('.tab').forEach((t, i) => t.classList.toggle('active', ['upload','history','stats'][i] === tab));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  if (!r) return;
  if (ctx === 'stats') await _showDetailFromStatsBase(r);
  else await _showDetailBase(r);
}

export async function _saveManualIntoExistingReceipt({ store, storeBrand, storeBrandId, date, time, signedItems, allIncome, autoCatIdx, largeHint, noKeyNote = '' }) {
  const id = _manualEditTargetId;
  const ctx = _manualEditReturnCtx;
  const orig = (await dbGetAll('receipts')).find(x => x.id === id);
  if (!orig) {
    _exitManualEditTarget();
    showManualStatus('error', '追加先のレシートが見つかりません（削除された可能性があります）');
    return;
  }
  const origSum = (orig.items || []).reduce((s, i) => s + (i.price || 0), 0);
  const newSum = signedItems.reduce((s, i) => s + (i.price || 0), 0);
  // 税抜表示レシートなどで合計（税込）が商品の合計より大きかった分は保つ
  const extra = (orig.total && orig.total > origSum) ? orig.total - origSum : 0;
  const updated = {
    ...orig,
    date,
    time,
    items: signedItems,
    total: newSum + extra,
    entry_type: allIncome ? 'income' : 'expense',
    split_enabled: manualState.split.on,
    split_count: manualState.split.count,
    updated_at: new Date().toISOString()
  };
  // 店舗名は変えたときだけ更新（同じ店名ならブランド名・店IDもそのまま）
  if ((store || null) !== (receiptStoreForPicker(orig) || null)) {
    updated.store = store;
    updated.store_brand = storeBrand;
    updated.store_brand_id = storeBrandId || null;
  }
  await dbPut('receipts', updated);
  playSaveChime();
  _exitManualEditTarget();
  clearManualEntry({ keepPrevious: true });
  if (autoCatIdx.length > 0 && localStorage.getItem('gemini_api_key')) {
    showManualStatus('success', 'レシートを更新しました！（カテゴリを自動判定中…）');
    autoCategorizeManualItems(id, autoCatIdx, largeHint);
  } else {
    showManualStatus('success', 'レシートを更新しました！' + noKeyNote);
  }
  // 元のレシートの詳細へ戻って結果を見せる
  await _returnToReceiptDetail(id, ctx);
}
