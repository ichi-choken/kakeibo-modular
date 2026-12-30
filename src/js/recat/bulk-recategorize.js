// 複数レシートの一括再カテゴライズ
import { historyState } from '../state.js';
import { dbGetAll } from '../core/receipts-db.js';
import { apiWorkBegin, apiWorkEnd, isApiWorkCancelled } from '../gemini/client.js';
import { renderCalendar } from '../history/calendar.js';
import { loadHistory } from '../history/history-list.js';
import { RECAT_MAX_CONCURRENT, recatIconHtml, recategorizeReceipt } from './recategorize.js';
import { debugNotice } from '../ui/notice.js';
import { promptSetup } from '../users/onboarding.js';

export async function calDayBulkRecat(records, bulkBtn) {
  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) { promptSetup(); return; }

  // 手入力・手動カテゴライズ済みでも再カテゴライズできるようにする
  const targets = records.slice();

  if (targets.length === 0) {
    const orig = bulkBtn.textContent;
    bulkBtn.textContent = '🚫 スキップ';
    setTimeout(() => { bulkBtn.textContent = orig; }, 2000);
    return;
  }

  bulkBtn.disabled = true;
  bulkBtn.textContent = `⏳ 0/${targets.length}`;

  const _apiGen = apiWorkBegin();
  let done = 0;
  for (const r of targets) {
    if (isApiWorkCancelled(_apiGen)) break; // リロード・アプリ復帰などで中断
    const dummyBtn = document.createElement('button');
    dummyBtn.textContent = '🔄';
    await recategorizeReceipt(r.id, dummyBtn).catch(() => {});
    done++;
    bulkBtn.textContent = `⏳ ${done}/${targets.length}`;
  }
  apiWorkEnd();

  if (isApiWorkCancelled(_apiGen)) {
    bulkBtn.textContent = `中断（${done}/${targets.length}）`;
    bulkBtn.disabled = false;
    return;
  }
  bulkBtn.textContent = `✅ 完了`;
  bulkBtn.disabled = false;
  // カレンダー再描画
  historyState.calRecords = await dbGetAll('receipts');
  renderCalendar();
  // パネル内のボタンを✅に更新
  document.querySelectorAll('#cal-day-panel .recat-btn').forEach(btn => {
    btn.textContent = '✅';
  });
}

// ===== 統計リストの表示中レシートを一括再カテゴライズ =====
function _statsListRecatTargets() {
  return Array.from(document.querySelectorAll('#stats-receipt-list .recat-btn[data-rid]'));
}

function _updateStatsListRecatBtn() {
  const btn = document.getElementById('stats-list-recat-btn');
  if (!btn || btn.dataset.busy === '1') return;
  const n = _statsListRecatTargets().length;
  btn.style.display = n > 0 ? '' : 'none';
  btn.innerHTML = recatIconHtml();
  btn.style.fontSize = '17px';
  btn.disabled = false;
  btn.classList.remove('spinning');
  btn.title = n > 0 ? `表示中の${n}件を一括再カテゴライズ` : '表示中のレシートを一括再カテゴライズ';
}

export async function bulkRecatStatsList() {
  const btn = document.getElementById('stats-list-recat-btn');
  if (!btn) { debugNotice('bulkRecatStatsList', '再カテゴライズのボタンが見つかりません', null, 'error'); return; }
  if (btn.dataset.busy === '1') { debugNotice('bulkRecatStatsList', '再カテゴライズの処理中です。終わるまでお待ちください'); return; }

  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) { promptSetup(); return; }

  const targets = _statsListRecatTargets();
  if (targets.length === 0) { debugNotice('bulkRecatStatsList', '表示中の一覧に再カテゴライズできるレシートがありません'); return; }
  if (!confirm(`表示中の${targets.length}件を再カテゴライズします。よろしいですか？`)) return;

  btn.dataset.busy = '1';
  btn.disabled = true;
  btn.style.fontSize = '13px';

  const _apiGen = apiWorkBegin();
  let done = 0;
  btn.textContent = `0/${targets.length}`;
  for (const t of targets) {
    if (isApiWorkCancelled(_apiGen)) break; // リロード・アプリ復帰などで中断
    const id = Number(t.dataset.rid);
    if (!Number.isFinite(id)) { done++; continue; }
    t.classList.remove('error');
    delete t.dataset.errorMsg;
    await recategorizeReceipt(id, t).catch(() => {});
    done++;
    btn.textContent = `${done}/${targets.length}`;
  }
  apiWorkEnd();

  btn.textContent = isApiWorkCancelled(_apiGen) ? '中断' : '\u2705';
  btn.style.fontSize = isApiWorkCancelled(_apiGen) ? '12px' : '17px';
  setTimeout(() => {
    delete btn.dataset.busy;
    _updateStatsListRecatBtn();
  }, 1500);
}

export function _initStatsListRecatObserver() {
  const listEl = document.getElementById('stats-receipt-list');
  if (!listEl) return;
  new MutationObserver(() => _updateStatsListRecatBtn())
    .observe(listEl, { childList: true, subtree: true });
  _updateStatsListRecatBtn();
}

// ===== 一括再カテゴライズ =====
let _bulkRecatCancelled = false;

export async function startBulkRecategorize() {
  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) { promptSetup(); return; }

  const all = await dbGetAll('receipts');
  if (!all.length) { alert('レシートがありません'); return; }

  _bulkRecatCancelled = false;

  // UI切り替え
  document.getElementById('bulk-recat-btn').style.display = 'none';
  document.getElementById('bulk-recat-progress').style.display = 'block';

  const label = document.getElementById('bulk-recat-label');
  const fill  = document.getElementById('bulk-recat-bar-fill');

  // 手入力・手動カテゴライズ済みも含めて全件を対象にする
  const targets = all.slice();
  const skipped = 0;

  const ids = targets.map(r => r.id);
  const total = ids.length;
  let done = 0, errCount = 0;

  label.textContent = `0 / ${total} 件完了`;
  fill.style.width = '0%';

  const _apiGen = apiWorkBegin();
  // 5件ずつ並列処理（RECAT_MAX_CONCURRENTを活用）
  const CHUNK = RECAT_MAX_CONCURRENT;
  for (let i = 0; i < ids.length; i += CHUNK) {
    if (_bulkRecatCancelled || isApiWorkCancelled(_apiGen)) break;

    const chunk = ids.slice(i, i + CHUNK);

    // ダミーボタンを生成してrecategorizeReceiptに渡す
    await Promise.all(chunk.map(id => {
      if (_bulkRecatCancelled) return Promise.resolve();
      const dummyBtn = document.createElement('button');
      dummyBtn.textContent = '🔄';
      return recategorizeReceipt(id, dummyBtn).then(() => {
        if (dummyBtn.dataset.cancelled) return; // 中断されたものは完了に数えない
        done++;
        label.textContent = `${done} / ${total} 件完了${errCount ? `（エラー ${errCount} 件）` : ''}`;
        fill.style.width = `${Math.round(done / total * 100)}%`;
      }).catch(() => {
        done++;
        errCount++;
        label.textContent = `${done} / ${total} 件完了${errCount ? `（エラー ${errCount} 件）` : ''}`;
        fill.style.width = `${Math.round(done / total * 100)}%`;
      });
    }));
  }

  apiWorkEnd();
  // 完了
  const cancelled = _bulkRecatCancelled || isApiWorkCancelled(_apiGen);
  _bulkRecatCancelled = false;

  if (cancelled) {
    label.textContent = `中断しました（${done} / ${total} 件完了）`;
    fill.style.background = 'var(--text-dim)';
  } else {
    fill.style.width = '100%';
    const skipNote = skipped > 0 ? `・スキップ ${skipped} 件` : '';
    label.textContent = errCount
      ? `完了（${total} 件中 ${errCount} 件エラー${skipNote}）`
      : `✅ ${total} 件完了${skipNote}`;
  }

  // 3秒後にリセット
  setTimeout(() => {
    document.getElementById('bulk-recat-btn').style.display = '';
    document.getElementById('bulk-recat-progress').style.display = 'none';
    fill.style.width = '0%';
    fill.style.background = 'var(--accent)';
    loadHistory();
  }, 3000);
}

export function cancelBulkRecategorize() {
  _bulkRecatCancelled = true;
  document.getElementById('bulk-recat-label').textContent = 'キャンセル中...';
}
