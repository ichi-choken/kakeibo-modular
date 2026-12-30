// 手入力の商品リスト
import { dataState, manualState } from '../state.js';
import { midNameToId, resolveCatLabel } from '../categories/category-def.js';
import { DEFAULT_LARGE_DEF } from '../categories/default-categories.js';
import { escHtml } from '../core/html.js';
import { _manualSmall } from './manual-category.js';
import { _manualEntryType, setManualEntryType } from './manual-entry.js';
import { _syncManualStoreArea } from './manual-save.js';
import { _syncManualSplitUI } from './manual-split.js';
import { unitPriceHtml } from '../receipts/receipt-calc.js';
import { getPref } from '../settings/prefs.js';
import { debugNotice, showNotice } from '../ui/notice.js';
import { hasApiKey } from '../users/onboarding.js';

// 金額欄のプレースホルダー：個数2以上なら「3個分の金額」（単価を入れてしまうのを防ぐ）、1なら「金額」
export function syncManualPricePlaceholder() {
  const qtyEl = document.getElementById('manual-item-qty');
  const priceEl = document.getElementById('manual-item-price');
  if (!qtyEl || !priceEl) return;
  const qty = parseInt(qtyEl.value, 10);
  priceEl.placeholder = qty >= 2 ? `${qty}個分の金額` : '金額';
}

// ===== APIキー未設定のときの手入力 =====
// 自動カテゴライズ（Gemini）が使えないので、カテゴリ未選択の支出は「その他」系に入れて保存する。
// 大カテゴリ lIdx の中から「その他」で始まる中カテゴリ（例：食費 → その他食費）を探す。無ければ null
function _manualFallbackMiddle(lIdx) {
  const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  const ld = (lIdx != null && lIdx >= 0) ? def[lIdx] : null;
  if (!ld) return null;
  const mids = (ld.middles || []).map(entry =>
    (dataState.categoryDef || []).find(m => m.id === entry) || (dataState.categoryDef || []).find(m => m.middle === entry) || null
  ).filter(Boolean);
  return mids.find(m => String(m.middle || '').startsWith('その他')) || null;
}

// 支出ラベル横の注記を APIキーの有無に合わせる
export function _syncManualAutoCatNote() {
  const note = document.getElementById('manual-autocat-note');
  if (!note) return;
  note.textContent = hasApiKey()
    ? '（カテゴリー未選択なら自動でカテゴリー分けをします）'
    : '（APIキー未設定のため自動分類はしません。未選択なら「その他」で保存します）';
}

// 「＋ 商品を追加」の下に理由を出す（空文字で消す）
function _showManualAddMsg(text) {
  const el = document.getElementById('manual-add-msg');
  if (!el) { if (text) showNotice(text, 'error'); return; }
  el.textContent = text || '';
  el.style.display = text ? 'block' : 'none';
  clearTimeout(el._hideTimer);
  if (text) el._hideTimer = setTimeout(() => { el.style.display = 'none'; el.textContent = ''; }, 4000);
}

// 欄を一瞬赤くして揺らす（入力すると元に戻る）
function _flagMissingInput(el) {
  if (!el) return;
  el.classList.remove('input-missing');
  void el.offsetWidth; // アニメーションをやり直すため
  el.classList.add('input-missing');
  el.addEventListener('input', () => el.classList.remove('input-missing'), { once: true });
}

// opts.silent：保存時に書きかけの1件を取り込むときは、空でも何も言わない
export function addManualItem(opts = {}) {
  const silent = !!(opts && opts.silent);
  const nameEl = document.getElementById('manual-item-name');
  const priceEl = document.getElementById('manual-item-price');
  if (!nameEl || !priceEl) {
    if (!silent) debugNotice('addManualItem', '入力欄が見つかりません（画面を再読み込みしてください）', { nameEl, priceEl }, 'error');
    return false;
  }
  const name = nameEl.value.trim();
  const priceRaw = priceEl.value.trim();
  const price = parseInt(priceRaw) || 0;
  const qtyEl = document.getElementById('manual-item-qty');
  const quantity = Math.max(1, parseInt(qtyEl && qtyEl.value, 10) || 1);

  // type="number" の欄に「1e」など数値にならない文字があると value は空になり、0円として積まれてしまう
  if (priceEl.validity && priceEl.validity.badInput) {
    // 保存時（silent）でも黙って0円にはせず、理由を出す
    _showManualAddMsg('金額は数字で入力してください');
    _flagMissingInput(priceEl);
    priceEl.focus();
    console.warn('[家計簿] addManualItem: 金額が数値として読めないため追加しませんでした');
    return false;
  }

  // 商品名も金額も未入力のときは積まない（空アイテムの混入防止）
  if (!name && !priceRaw) {
    if (!silent) {
      _showManualAddMsg('商品名か金額を入力してください');
      _flagMissingInput(nameEl);
      _flagMissingInput(priceEl);
      nameEl.focus();
      console.warn('[家計簿] addManualItem: 商品名・金額とも未入力のため追加しませんでした');
    }
    return false;
  }
  _showManualAddMsg('');

  // 中カテゴリ：ドロップダウンで選ばれた値を優先して使う
  let middle = 'その他';
  let middleId = null;
  const midSel = document.getElementById('manual-item-middle');
  const selVal = midSel ? midSel.value : '';
  if (selVal) {
    middle = selVal;
    const entry = (dataState.categoryDef || []).find(m => m.middle === selVal);
    middleId = entry ? entry.id : null;
  }

  // 支出で中カテゴリ未選択の商品は、保存後に自動カテゴライズする対象として印を付ける
  let autoCat = false;
  try { autoCat = !selVal && _manualEntryType === 'expense'; } catch (_) {}
  // APIキーが無いと自動カテゴライズできないので、印は付けずにその場で「その他」系へ入れて保存できるようにする
  //（大カテゴリを選んでいればその中の「その他◯◯」、未選択なら「未分類 › その他」）
  let noKeyFallback = false;
  if (autoCat && !hasApiKey()) {
    const fb = _manualFallbackMiddle(manualState.largeIdx);
    middle = fb ? fb.middle : 'その他';
    middleId = fb ? fb.id : null;
    autoCat = false;
    noKeyFallback = true;
  }

  // 支出／収入は商品ごとに持つ（同じレシートに支出の商品と収入の商品を混在できる）
  const isIncomeItem = _manualEntryType === 'income';
  manualState.items.push({
    name,
    middle_category: middle,
    middle_category_id: isIncomeItem ? null : (middleId || midNameToId(middle) || null),
    small_category: isIncomeItem ? '' : (_manualSmall || ''),
    price,
    quantity,
    entry_type: isIncomeItem ? 'income' : 'expense',
    ...(autoCat ? { _autoCat: true } : {}),
    ...(noKeyFallback ? { _noKeyFallback: true } : {})
  });
  nameEl.value = '';
  priceEl.value = '';
  if (qtyEl) qtyEl.value = 1;
  syncManualPricePlaceholder();
  // 設定「追加毎にカテゴリ選択状態を初期化」：支出／収入はそのままで、カテゴリだけ初期状態に戻す
  if (getPref('manualResetCat')) setManualEntryType(_manualEntryType);
  renderManualItems();
  nameEl.focus();
  return true;
}

export function deleteManualItem(idx) {
  manualState.items.splice(idx, 1);
  renderManualItems();
}

export function renderManualItems() {
  const ul = document.getElementById('manual-items-list');
  ul.innerHTML = '';
  _syncManualStoreArea();
  _syncManualSplitUI();
  if (manualState.items.length === 0) {
    document.getElementById('manual-total').textContent = '¥0';
    return;
  }
  manualState.items.forEach((item, idx) => {
    const li = document.createElement('li');
    const isInc = item.entry_type === 'income';
    li.className = 'manual-item-row' + (isInc ? ' income-item' : '');
    li.innerHTML = `
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;word-break:break-all;">${escHtml(item.name) || '<span style="color:var(--text-dim);">商品名なし</span>'}</div>
        <span class="item-cat">${isInc ? '💰 収入 › ' : ''}${escHtml(resolveCatLabel(item))}</span>
      </div>
      <span class="item-price" style="font-family:'Space Mono',monospace;white-space:nowrap;">${unitPriceHtml(item)}${isInc ? `+¥${Math.abs(item.price||0).toLocaleString()}` : `¥${(item.price||0).toLocaleString()}`}</span>
      <button class="manual-item-del" onclick="deleteManualItem(${idx})" title="削除">✕</button>
    `;
    ul.appendChild(li);
  });
  // 合計は支払額（支出 − 収入）。収入だけなら収入額
  const exp = manualState.items.filter(i => i.entry_type !== 'income').reduce((s, i) => s + (i.price || 0), 0);
  const inc = manualState.items.filter(i => i.entry_type === 'income').reduce((s, i) => s + Math.abs(i.price || 0), 0);
  const total = exp > 0 ? exp - inc : inc;
  document.getElementById('manual-total').textContent = '¥' + total.toLocaleString() +
    (exp > 0 && inc > 0 ? `（支出 ¥${exp.toLocaleString()} − 収入 ¥${inc.toLocaleString()}）` : '');
}
