// 設定画面の保存件数表示
import { dataState } from '../state.js';
import { dbGetAll, openDB } from '../core/receipts-db.js';

export async function updateExportStatus() {
  try {
    if (!dataState.db) dataState.db = await openDB();
    const records = await dbGetAll('receipts');
    const el = document.getElementById('export-status');
    if (el) {
      el.textContent = `${records.length}件保存済み`;
      el.style.color = 'var(--accent)';
    }
  } catch(e) {}
}

export function setExportStatus(msg, color) {
  const el = document.getElementById('export-status');
  if (el) { el.textContent = msg; el.style.color = color; }
}
