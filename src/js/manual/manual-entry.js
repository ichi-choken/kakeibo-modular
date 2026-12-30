// 手入力欄の初期化・支出／収入の切り替え・日付
import { dataState, manualState } from '../state.js';
import { DEFAULT_LARGE_DEF } from '../categories/default-categories.js';
import { loadIncomeCategories } from '../income/income-categories.js';
import { _exitManualEditTarget, _manualEditTargetId } from './add-to-receipt.js';
import {
  _manualSmall, chooseManualCat, chooseMidCat, chooseSmallCat, rebuildManualCatDropdown,
  rebuildManualSmallDropdown, refreshManualCategoryUI,
} from './manual-category.js';
import { _syncManualAutoCatNote, renderManualItems, syncManualPricePlaceholder } from './manual-items.js';
import { _syncManualStoreArea } from './manual-save.js';
import { getPref } from '../settings/prefs.js';
import { _spSt, rebuildStoreDropdown } from '../stores/store-picker.js';
import { switchTab } from '../ui/tabs.js';

export function initManualEntry() {
  const today = new Date();
  const pad = n => String(n).padStart(2, '0');
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
  const dateEl = document.getElementById('manual-date');
  if (dateEl && !dateEl.value) dateEl.value = todayStr;
  // HTMLに直書きされた初期カテゴリのままにならないよう、保存済み定義で必ず作り直す
  refreshManualCategoryUI();
  rebuildStoreDropdown();
  renderManualItems();
  _syncManualAutoCatNote(); // APIキーの有無で「未選択なら自動分類／その他で保存」の注記を切り替える
}

// ===== 手入力：支出 / 収入 切り替え =====
export let _manualEntryType = 'expense'; // 'expense' | 'income'

export function setManualEntryType(type) {
  _manualEntryType = type;
  const isExpense = type === 'expense';
  document.getElementById('entry-type-expense').classList.toggle('active', isExpense);
  document.getElementById('entry-type-income').classList.toggle('active', !isExpense);
  // 店舗エリア：収入だけのレシートでは非表示（支出の商品を積んでいれば表示したまま）
  _syncManualStoreArea();
  // ラベル切り替え
  const label = document.querySelector('#manual-large-row .modal-label');
  // 支出は中カテゴリ未選択のときの扱い（APIキーの有無で変わる）を添える
  if (label) label.innerHTML = isExpense ? '支出<span id="manual-autocat-note" style="font-size:11px;color:var(--text-dim);font-weight:400;margin-left:6px;"></span>' : '収入';
  _syncManualAutoCatNote();

  const INCOME_NAMES = loadIncomeCategories();
  const catList  = document.getElementById('manual-cat-list');
  const catLabel = document.getElementById('manual-cat-label');
  const midWrap  = document.getElementById('manual-mid-dropdown');

  if (!isExpense) {
    // ── 収入モード：ドロップダウンを収入カテゴリ名で上書き、中カテゴリ非表示 ──
    if (catList) {
      catList.innerHTML = '';
      INCOME_NAMES.forEach((name, i) => {
        const div = document.createElement('div');
        div.className = 'manual-cat-opt' + (i === 0 ? ' active' : '');
        div.textContent = name;
        div.onclick = () => {
          catList.querySelectorAll('.manual-cat-opt').forEach((el,j) => el.classList.toggle('active', j===i));
          if (catLabel) catLabel.textContent = name;
          catList.style.display = 'none';
          document.getElementById('manual-cat-arrow').textContent = '▼';
          // hidden select に反映
          const midSel = document.getElementById('manual-item-middle');
          if (midSel) midSel.value = name;
        };
        catList.appendChild(div);
      });
    }
    if (catLabel) { catLabel.textContent = INCOME_NAMES[0]; catLabel.style.color = 'var(--text)'; }
    if (midWrap)  midWrap.style.display = 'none';
    rebuildManualSmallDropdown(''); // 収入モードでは小カテゴリも非表示
    // hidden select を収入カテゴリで作り直す
    // （支出用の option しかないと value が弱く無視され、保存時に「その他」になってしまう）
    const midSel = document.getElementById('manual-item-middle');
    if (midSel) {
      midSel.innerHTML = '';
      INCOME_NAMES.forEach(n => {
        const opt = document.createElement('option');
        opt.value = n;
        opt.textContent = n;
        midSel.appendChild(opt);
      });
      midSel.value = INCOME_NAMES[0];
    }
  } else {
    // ── 支出モード：通常の大カテゴリドロップダウンに戻し、大・中カテゴリとも未選択から始める ──
    manualState.largeIdx = -1;
    rebuildManualCatDropdown();
    chooseManualCat(-1);
  }
}

export function clearManualEntry(opts = {}) {
  // 保存直後は日付・種別・カテゴリを引き継ぐ（商品名・金額・店舗はリセット）
  let keep = null;
  if (opts.keepPrevious) {
    const midSel = document.getElementById('manual-item-middle');
    const catLabel = document.getElementById('manual-cat-label');
    keep = {
      date: document.getElementById('manual-date').value,
      type: _manualEntryType,
      largeIdx: manualState.largeIdx,
      mid: midSel ? midSel.value : '',
      small: _manualSmall,
      incomeName: catLabel ? catLabel.textContent.trim() : ''
    };
  }
  // 「クリア」したら既存レシートへの追加もやめる（詳細から開く処理の中で呼ぶときは保つ）
  if (!opts.keepEditTarget && _manualEditTargetId != null) _exitManualEditTarget();
  manualState.items = [];
  // 割り勘はレシートごとの設定なので、保存後・クリア後は引き継がずオフに戻す
  manualState.split = { on: false, count: 2 };
  document.getElementById('manual-store').value = '手入力';
  // 店舗選択UIをリセット
  _spSt('manual').selected = _spSt('manual').committed = '';
  const storeSearch = document.getElementById('store-search-input');
  if (storeSearch) storeSearch.value = '';
  document.querySelectorAll('#store-select-list .store-select-opt').forEach(el => el.classList.remove('active'));
  const storeTxt = document.getElementById('manual-store-text');
  if (storeTxt) storeTxt.value = '';
  document.getElementById('manual-time').value = '';
  const today = new Date();
  const pad = n => String(n).padStart(2, '0');
  document.getElementById('manual-date').value = `${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
  document.getElementById('manual-item-name').value = '';
  document.getElementById('manual-item-price').value = '';
  document.getElementById('manual-item-qty').value = 1;
  syncManualPricePlaceholder();
  renderManualItems();
  if (!keep) {
    // 支出/収入トグルをリセット
    setManualEntryType('expense');
    return;
  }
  // ── 直前の内容を復元 ──
  if (keep.date) document.getElementById('manual-date').value = keep.date;
  if (getPref('manualResetCat')) {
    // 設定「追加毎にカテゴリ選択状態を初期化」がONなら、日付だけ引き継いでカテゴリは初期状態へ
    setManualEntryType('expense');
    return;
  }
  setManualEntryType(keep.type);
  if (keep.type === 'income') {
    const opt = [...document.querySelectorAll('#manual-cat-list .manual-cat-opt')]
      .find(el => el.textContent === keep.incomeName);
    if (opt && opt.onclick) opt.onclick();
  } else {
    const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
    if (def[keep.largeIdx]) chooseManualCat(keep.largeIdx, def[keep.largeIdx].large);
    if (keep.mid) chooseMidCat(keep.mid);
    if (keep.mid && keep.small) chooseSmallCat(keep.small);
  }
}

// ===== カレンダーから指定日付で手入力を開く =====
export function openManualEntryForDate(dateStr) {
  switchTab('upload');
  const dateEl = document.getElementById('manual-date');
  if (dateEl) dateEl.value = dateStr;
  const sec = document.getElementById('manual-entry-section');
  if (sec) setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

// ===== 手入力：日付前後移動 =====
export function manualDateShift(delta) {
  const input = document.getElementById('manual-date');
  const current = input.value;
  const d = current ? new Date(current + 'T00:00:00') : new Date();
  d.setDate(d.getDate() + delta);
  const pad = n => String(n).padStart(2, '0');
  input.value = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
