// 追加タブの処理結果メッセージ
import { selectedFile, selectedFiles } from '../scan/upload.js';

export function showStatus(type, msg) {
  hideStatus();
  if (type === 'loading') {
    document.getElementById('status-loading').style.display = 'flex';
  } else if (type === 'error') {
    const el = document.getElementById('status-error');
    document.getElementById('status-error-msg').textContent = msg;
    const canRetry = (selectedFile || selectedFiles.length > 0);
    document.getElementById('retry-btn').style.display = canRetry ? 'block' : 'none';
    el.style.display = 'block';
  } else if (type === 'success') {
    const el = document.getElementById('status-success');
    el.textContent = msg;
    el.style.display = 'block';
  }
}

export function hideStatus() {
  document.getElementById('status-loading').style.display = 'none';
  document.getElementById('status-error').style.display = 'none';
  document.getElementById('status-success').style.display = 'none';
}

export function showManualStatus(type, msg) {
  if (type === 'loading') { showStatus(type, msg); return; }

  // 成功・エラーは「保存する」ボタンのすぐ上に表示する
  const el = document.getElementById('manual-save-msg');
  if (!el) { showStatus(type, msg); setTimeout(hideStatus, 3000); return; }
  el.textContent = msg;
  el.style.color = (type === 'error') ? 'var(--danger)' : 'var(--accent)';
  el.style.display = 'block';
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => {
    el.style.display = 'none';
    el.textContent = '';
  }, 3000);
}
