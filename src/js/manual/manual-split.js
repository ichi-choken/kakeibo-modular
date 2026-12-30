// 手入力の割り勘
import { manualState } from '../state.js';

export function toggleManualSplit() {
  manualState.split.on = !manualState.split.on;
  _syncManualSplitUI();
}
export function changeManualSplitCount(delta) {
  manualState.split.count = Math.max(2, (manualState.split.count || 2) + delta);
  _syncManualSplitUI();
}
export function _resetManualSplit(on = false, count = 2) {
  manualState.split = { on: !!on, count: Math.max(2, parseInt(count, 10) || 2) };
  _syncManualSplitUI();
}
export function _syncManualSplitUI() {
  const t = document.getElementById('split-toggle-manual');
  if (!t) return;
  t.classList.toggle('on', manualState.split.on);
  document.getElementById('split-count-wrap-manual').classList.toggle('hidden', !manualState.split.on);
  document.getElementById('split-count-val-manual').textContent = manualState.split.count;
  // 1人あたりの負担額（追加済みの商品の支払額 ÷ 人数、切り上げ）
  const share = document.getElementById('manual-split-share');
  const exp = manualState.items.filter(i => i.entry_type !== 'income').reduce((s, i) => s + (i.price || 0), 0);
  const inc = manualState.items.filter(i => i.entry_type === 'income').reduce((s, i) => s + Math.abs(i.price || 0), 0);
  const total = exp > 0 ? exp - inc : inc;
  share.textContent = (manualState.split.on && manualState.items.length > 0)
    ? `1人 ¥${Math.ceil(total / manualState.split.count).toLocaleString()}`
    : '';
}
