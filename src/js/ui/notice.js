// 画面下の通知・デバッグ記録・想定外エラーの表示

// ===== 画面下の通知・デバッグ表示 =====
// ボタンを押しても何も起きないように見える場面（未入力・対象なし・処理中など）で理由を出す。
// debugNotice は画面に出すのに加えて、コンソールにも [家計簿] 付きで記録する。
// コンソールで kakeiboDebugLog() と打つと、直近の記録（最大100件）を表で見られる。
const _APP_DEBUG_LOG = [];

export function showNotice(msg, type = 'info', ms = 3500) {
  let el = document.getElementById('app-notice');
  if (!el) {
    if (!document.body) { console.warn('[家計簿]', msg); return; }
    el = document.createElement('div');
    el.id = 'app-notice';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.onclick = () => el.classList.remove('show'); // タップで消せる
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = type + ' show';
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// where：どの処理か（関数名など）、msg：利用者向けの説明、detail：調べるときの補足
export function debugNotice(where, msg, detail, type = 'info') {
  const rec = { time: new Date().toLocaleTimeString('ja-JP'), where, msg, detail: detail === undefined ? '' : detail };
  _APP_DEBUG_LOG.push(rec);
  if (_APP_DEBUG_LOG.length > 100) _APP_DEBUG_LOG.shift();
  console.warn(`[家計簿] ${where}: ${msg}`, detail === undefined ? '' : detail);
  showNotice(msg, type, type === 'error' ? 6000 : 3500);
}

export function kakeiboDebugLog() { console.table(_APP_DEBUG_LOG); return _APP_DEBUG_LOG; }

// 想定外のエラー（DB保存失敗など、どこにも表示されずに止まるもの）を画面に出す
function _errText(e) {
  if (!e) return '不明なエラー';
  if (typeof e === 'string') return e;
  return e.message || e.name || String(e);
}
export function initErrorNotice() {
  window.addEventListener('error', ev => {
    // 画像・スクリプトの読み込み失敗（ev.error なし）は表示しない
    if (!ev.error && !ev.message) return;
    const where = ev.filename ? `${(ev.filename.split('/').pop() || '')}:${ev.lineno}` : 'error';
    debugNotice(where, `エラーが発生しました：${_errText(ev.error || ev.message)}`, ev.error || ev.message, 'error');
  });
  window.addEventListener('unhandledrejection', ev => {
    const r = ev.reason;
    // 共有のキャンセルなど、利用者の操作で中断しただけのものは出さない
    if (r && r.name === 'AbortError') return;
    debugNotice('unhandledrejection', `処理に失敗しました：${_errText(r)}`, r, 'error');
  });
}
