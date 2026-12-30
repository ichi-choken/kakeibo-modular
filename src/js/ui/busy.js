// 処理中オーバーレイ

// ===== 処理中オーバーレイ =====
export function showBusy(msg, sub) {
  let el = document.getElementById('busy-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'busy-overlay';
    el.setAttribute('role', 'alert');
    el.setAttribute('aria-live', 'assertive');
    el.innerHTML = '<div class="busy-box"><div class="busy-spinner"></div><div class="busy-msg"></div><div class="busy-sub"></div></div>';
    document.body.appendChild(el);
  }
  el.querySelector('.busy-msg').textContent = msg || '保存中…';
  el.querySelector('.busy-sub').textContent = sub || '';
  el.classList.add('show');
}
export function updateBusy(sub) {
  const el = document.getElementById('busy-overlay');
  if (el) el.querySelector('.busy-sub').textContent = sub || '';
}
export function hideBusy() {
  const el = document.getElementById('busy-overlay');
  if (el) el.classList.remove('show');
}
// 表示を確実に画面へ描かせてから次へ進む
export function _nextPaint() {
  return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
}
