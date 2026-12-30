// JSON エクスポートと共有
import { dataState, settingsState } from '../state.js';
import { markBackupDone } from './data-safety.js';
import { setExportStatus } from './export-status.js';
import { dbGetAll } from '../core/receipts-db.js';
import { loadIncomeCategories } from '../income/income-categories.js';
import { recordWithQuantity } from '../receipts/receipt-calc.js';
import { loadPrefs } from '../settings/prefs.js';
import { getCurrentUser } from '../users/users.js';

// ===== エクスポート =====
// エクスポート内容とファイル名を組み立てる（ダウンロード／共有で共通利用）
async function buildExportFile() {
  // version 3：各商品に quantity（個数）を必ず含める。個数のない旧データは1で出力
  const records = (await dbGetAll('receipts')).map(recordWithQuantity);
  const payload = {
    version: 3,
    exported_at: new Date().toISOString(),
    categoryDef: dataState.categoryDef || [],
    largeDef: dataState.largeDef || [],
    incomeCategories: loadIncomeCategories(),
    prefs: loadPrefs(),
    records
  };
  const json = JSON.stringify(payload, null, 2);
  const dateStr = (() => {
    const n = new Date(); const pad = x => String(x).padStart(2, '0');
    return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}_${n.getHours()}_${pad(n.getMinutes())}`;
  })();
  const userName = getCurrentUser() || 'unknown';
  const filename = `エクスポートデータ_${userName}_${dateStr}.json`;
  return { json, filename, count: records.length };
}

export async function exportData() {
  try {
    const { json, filename, count } = await buildExportFile();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    markBackupDone(count);
    setExportStatus(`✅ ${count}件をエクスポートしました`, 'var(--accent)');
  } catch(e) {
    setExportStatus(`❌ エクスポート失敗：${e.message}`, 'var(--danger)');
  }
}

// ダウンロードフォルダを経由せず、共有シートで直接アプリへ送る。
// HTTPS(セキュアコンテキスト)かつユーザー操作起点でのみ動作する。
export function canShareFiles() {
  try {
    if (!navigator.canShare || !navigator.share) return false;
    const probe = new File(['{}'], 'probe.json', { type: 'application/json' });
    return navigator.canShare({ files: [probe] });
  } catch (e) { return false; }
}

export async function prepareShareFile() {
  if (!canShareFiles()) { settingsState.shareFileCache = null; return; }
  try {
    const { json, filename, count } = await buildExportFile();
    settingsState.shareFileCache = {
      file: new File([json], filename, { type: 'application/json' }),
      count
    };
  } catch (e) {
    console.warn('共有ファイルの準備に失敗', e);
    settingsState.shareFileCache = null;
  }
}

// awaitを挟まず同期的に navigator.share() を呼ぶ（asyncにしないこと）
export function shareExportData() {
  if (!canShareFiles()) {
    setExportStatus('❌ この環境では共有が使えません（HTTPS配信が必要です）', 'var(--danger)');
    return;
  }
  if (!settingsState.shareFileCache) {
    setExportStatus('⏳ 準備中です。もう一度タップしてください', 'var(--text-dim)');
    prepareShareFile();
    return;
  }
  const { file, count } = settingsState.shareFileCache;
  navigator.share({ files: [file], title: '家計簿データ', text: `${count}件の記録` })
    .then(() => {
      markBackupDone(count);
      setExportStatus(`✅ ${count}件を共有しました`, 'var(--accent)');
      prepareShareFile(); // 次回用に作り直す
    })
    .catch(e => {
      if (e && e.name === 'AbortError') return; // ユーザーがキャンセルしただけ
      setExportStatus(`❌ 共有失敗：${e.message}（📤エクスポートをお使いください）`, 'var(--danger)');
    });
}
