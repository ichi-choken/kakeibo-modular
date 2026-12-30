// 長押しで連続実行するボタン（data-hold-repeat）

// ===== 長押しで連続実行（data-hold-repeat を付けたボタン：割り勘人数の −／＋、日付の ‹／›） =====
// 短いタップは onclick で1回。押し続けると HOLD_DELAY 後から連続実行し、続けるほど間隔を縮める。
// 連続実行した後に届く click は捨てる（離した瞬間にもう1回動くのを防ぐ）
const HOLD_DELAY = 400;          // 連続実行を始めるまで（ms）
const HOLD_INTERVAL_START = 150; // 最初の連続間隔（ms）
const HOLD_INTERVAL_MIN = 50;    // 最速の連続間隔（ms）
let _hold = null; // { btn, timer, fired }

function _holdStop() {
  if (!_hold) return;
  clearTimeout(_hold.timer);
  if (_hold.fired) {
    const btn = _hold.btn;
    btn._holdSuppressClick = true;
    // click が来なかった場合（指が外れた等）に、次の普通のタップまで捨てないよう解除
    setTimeout(() => { btn._holdSuppressClick = false; }, 600);
  }
  _hold = null;
}

export function initHoldRepeat() {
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const btn = e.target.closest('[data-hold-repeat]');
    if (!btn || btn.disabled || typeof btn.onclick !== 'function') return;
    _holdStop();
    const h = { btn, timer: null, fired: false };
    _hold = h;
    let interval = HOLD_INTERVAL_START;
    const step = () => {
      if (_hold !== h) return;
      h.fired = true;
      btn.onclick.call(btn);
      interval = Math.max(HOLD_INTERVAL_MIN, interval * 0.85);
      h.timer = setTimeout(step, interval);
    };
    h.timer = setTimeout(step, HOLD_DELAY);
  });
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, _holdStop));
  document.addEventListener('pointerleave', _holdStop);
  document.addEventListener('pointerout', e => {
    if (_hold && e.target === _hold.btn && !_hold.btn.contains(e.relatedTarget)) _holdStop();
  });
  window.addEventListener('blur', _holdStop);
  // 長押しで連続実行した後の click を捨てる（capture で onclick より先に止める）
  document.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('[data-hold-repeat]');
    if (btn && btn._holdSuppressClick) {
      btn._holdSuppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('contextmenu', e => {
    if (e.target.closest && e.target.closest('[data-hold-repeat]')) e.preventDefault();
  });
}
