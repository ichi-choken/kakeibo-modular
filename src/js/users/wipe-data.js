// 現在ユーザーのデータ全消去
import { dataState, dialogState, historyState, settingsState } from '../state.js';
import { prepareShareFile } from '../backup/export.js';
import { updateExportStatus } from '../backup/export-status.js';
import { closeModal, openModal } from '../core/navigation.js';
import { ensureDB } from '../core/receipts-db.js';
import { _historyView, loadCalendar } from '../history/calendar.js';
import { loadHistory } from '../history/history-list.js';
import { loadStats } from '../stats/stats-view.js';
import { showStatus } from '../ui/status.js';
import { getDeleteLockMode, requireDeleteAuth } from './delete-lock.js';
import { getCurrentUser } from './users.js';

function _askWipeConfirm(name) {
  return new Promise(resolve => {
    dialogState.wipeConfirmResolve = resolve;
    document.getElementById('wipe-confirm-text').textContent = `${name}さんのデータを全て消去しますか？`;
    openModal('wipe-confirm-modal');
  });
}

export function _finishWipeConfirm(ok) {
  const r = dialogState.wipeConfirmResolve;
  dialogState.wipeConfirmResolve = null;
  closeModal('wipe-confirm-modal');
  if (r) r(ok);
}

export async function wipeCurrentUserData() {
  const name = getCurrentUser();
  if (!name) { alert('ユーザーが選択されていません'); return; }

  // 認証設定済みなら先に本人確認（未設定なら素通り）
  if (getDeleteLockMode() !== 'none') {
    const authed = await requireDeleteAuth(name, `${name}さんのデータを全て消去するには本人確認が必要です。`);
    if (!authed) return;
  }
  // 認証モーダルの閉じ処理（history.back）が終わってから確認モーダルを開く
  await new Promise(r => setTimeout(r, 300));
  const ok = await _askWipeConfirm(name);
  if (!ok) return;

  try {
    const d = await ensureDB();
    await new Promise((resolve, reject) => {
      const tx = d.transaction('receipts', 'readwrite');
      tx.objectStore('receipts').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    dataState.receiptsDirty = true;
    try { historyState.calRecords = []; } catch (_) {}
    try { updateExportStatus(); } catch (_) {}
    try { settingsState.shareFileCache = null; prepareShareFile(); } catch (_) {}
    try {
      if (typeof _historyView !== 'undefined' && _historyView === 'cal') await loadCalendar();
      else await loadHistory();
    } catch (_) {}
    try { if (document.getElementById('tab-stats').classList.contains('active')) loadStats(); } catch (_) {}
    showStatus('success', `${name}さんのデータを全て消去しました`);
  } catch (err) {
    console.error('データ全消去に失敗', err);
    showStatus('error', `消去に失敗しました：${err.message || err}`);
  }
}
