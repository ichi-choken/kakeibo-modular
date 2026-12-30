// 解析結果の表示・割り勘・保存
import { scanState } from '../state.js';
import { midNameToId, resolveCatLabel } from '../categories/category-def.js';
import { escHtml } from '../core/html.js';
import { dbAdd } from '../core/receipts-db.js';
import { incomeCategoryNames, itemIsIncome, normalizeItemEntryType } from '../income/mixed-receipt.js';
import { effectiveTotal, receiptTaxInfo, unitPriceHtml, withQuantity } from '../receipts/receipt-calc.js';
import { pauseAutoSave, scheduleAutoSave } from './auto-save.js';
import { openPreviewItemEdit } from './preview-edit.js';
import { resetUpload } from './upload.js';
import { autoRegisterStoreBrand, cleanStoreBrand } from '../stores/store-names.js';
import { debugNotice } from '../ui/notice.js';
import { playSaveChime } from '../ui/sound.js';
import { showStatus } from '../ui/status.js';

export function renderResult(data) {
  document.getElementById('res-store').textContent = data.store || '不明';
  // store_brand が store と異なる場合はブランド名を補足表示
  const brandEl = document.getElementById('res-store-brand');
  if (brandEl) {
    const brand = (data.store_brand || '').trim();
    const store = (data.store || '').trim();
    if (brand && brand !== store) {
      brandEl.textContent = '🏷 ' + brand;
      brandEl.style.display = 'inline-block';
    } else {
      brandEl.style.display = 'none';
    }
  }
  const dateStr = data.date || '—';
  const timeStr = data.time ? ` ${data.time}` : '';
  document.getElementById('res-date').textContent = dateStr + timeStr;
  // 合計はr.total（税込）優先、なければitemsの合計
  const _itemsSum = (data.items || []).reduce((s, i) => s + (i.price || 0), 0);
  const calcTotal = (data.total && data.total > _itemsSum) ? data.total : (_itemsSum || data.total || 0);
  document.getElementById('res-total').textContent = `¥${calcTotal.toLocaleString()}`;

  const ul = document.getElementById('res-items');
  ul.innerHTML = '';
  const _incNames = incomeCategoryNames();
  (data.items || []).forEach((item, idx) => {
    const li = document.createElement('li');
    // 収入の商品（ポイント利用など）は同じレシートの中で区別して表示
    const isInc = itemIsIncome(data, item, _incNames);
    li.className = 'item-row' + (isInc ? ' income-item' : '');
    li.style.cursor = 'pointer';
    li.innerHTML = `
      <span class="item-name">${escHtml(item.name)}</span>
      <span class="item-cat">${isInc ? `💰 収入 › ${escHtml(item.middle_category || '')}` : escHtml(resolveCatLabel(item))}</span>
      <span class="item-price">${unitPriceHtml(item)}${isInc ? `+¥${Math.abs(item.price || 0).toLocaleString()}` : `¥${(item.price || 0).toLocaleString()}`}</span>
      <button class="item-edit-btn" title="編集" onclick="openPreviewItemEdit(${idx}); event.stopPropagation();">✏️</button>
    `;
    li.addEventListener('click', () => openPreviewItemEdit(idx));
    ul.appendChild(li);
  });
  // 外税（税抜表示）レシートは「税」を表示専用の行で見せる
  const _tax = receiptTaxInfo(data);
  if (_tax.diff) {
    const li = document.createElement('li');
    li.className = 'item-row tax-row';
    li.innerHTML = `
      <span class="item-name">${_tax.isTax ? '税' : '差額'}</span>
      <span class="item-cat">${_tax.isTax ? '外税（商品の金額は税抜）' : '合計と商品の合計の差'}</span>
      <span class="item-price">¥${_tax.diff.toLocaleString()}</span>
      <span class="item-edit-btn tax-row-spacer"></span>
    `;
    ul.appendChild(li);
  }

  _syncScanSplitUI();
  document.getElementById('result-preview').style.display = 'block';

  // 表示・編集のたびにカウントダウンを仕切り直す
  scheduleAutoSave();
}

// ===== スキャン結果の割り勘 =====
// parsedData に split_enabled / split_count を持たせ、保存時にそのまま記録する（詳細画面の割り勘と同じ）
export function toggleScanSplit() {
  if (!scanState.parsedData) return;
  scanState.parsedData.split_enabled = !scanState.parsedData.split_enabled;
  scanState.parsedData.split_count = Math.max(2, parseInt(scanState.parsedData.split_count, 10) || 2);
  _syncScanSplitUI();
  scheduleAutoSave(); // 編集扱いでカウントし直す
}
export function changeScanSplitCount(delta) {
  if (!scanState.parsedData) return;
  scanState.parsedData.split_count = Math.max(2, (parseInt(scanState.parsedData.split_count, 10) || 2) + delta);
  _syncScanSplitUI();
  scheduleAutoSave();
}
function _syncScanSplitUI() {
  const t = document.getElementById('split-toggle-scan');
  if (!t) return;
  const on = !!(scanState.parsedData && scanState.parsedData.split_enabled);
  const count = (scanState.parsedData && scanState.parsedData.split_count) || 2;
  t.classList.toggle('on', on);
  document.getElementById('split-count-wrap-scan').classList.toggle('hidden', !on);
  document.getElementById('split-count-val-scan').textContent = count;
  // 1人あたりの負担額（合計 ÷ 人数、切り上げ。effectiveTotal と同じ計算）
  document.getElementById('scan-split-share').textContent = on
    ? `1人 ¥${effectiveTotal(scanState.parsedData).toLocaleString()}`
    : '';
}

// ===== 保存 =====
export async function saveReceipt() {
  if (!scanState.parsedData) { debugNotice('saveReceipt', '保存する解析結果がありません。もう一度解析してください', { parsedData: scanState.parsedData }, 'error'); return; }
  pauseAutoSave();
  try {
    // store_brand を店カテゴリに自動登録し、idを取得
    scanState.parsedData.store_brand = cleanStoreBrand(scanState.parsedData.store_brand);
    const storeBrandId = scanState.parsedData.store_brand ? autoRegisterStoreBrand(scanState.parsedData.store_brand) : null;
    // 各商品にmiddle_category_idを付与
    const _incNames = incomeCategoryNames();
    const items = (scanState.parsedData.items || []).map(item => {
      const it = { ...withQuantity(item), middle_category_id: midNameToId(item.middle_category) || null };
      // 収入カテゴリ（ポイント利用など）の商品は、収入として同じレシートに入れる
      return normalizeItemEntryType(it, itemIsIncome(scanState.parsedData, it, _incNames));
    });
    await dbAdd('receipts', {
      ...scanState.parsedData,
      items,
      store_brand_id: storeBrandId || null,
      saved_at: new Date().toISOString()
    });
    playSaveChime();
    showStatus('success', '保存しました！');
    resetUpload();
  } catch (err) {
    showStatus('error', `保存エラー: ${err.message}`);
  }
}
