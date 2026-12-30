// 解析結果の自動保存カウントダウン
import { scanState } from '../state.js';
import { saveReceipt } from './scan-result.js';
import { getPref } from '../settings/prefs.js';
import { playCountdownTick } from '../ui/sound.js';

// ===== 自動保存（解析結果を一定時間さわらなければ保存） =====
// 秒数は設定画面から変更できる（0なら自動保存しない）
let _autoSaveTick = null;     // setInterval のID
let _autoSaveLeft = 0;        // 残り秒
let _autoSaveStopped = false; // ユーザーがトーストをタップして止めたか（次の写真までON）

function _autoSaveToastEl() { return document.getElementById('autosave-toast'); }

function showAutoSaveToast(html) {
  const el = _autoSaveToastEl();
  if (!el) return;
  el.innerHTML = html;
  el.classList.add('show');
}

function hideAutoSaveToast() {
  const el = _autoSaveToastEl();
  if (el) el.classList.remove('show');
}

function renderAutoSaveToast() {
  showAutoSaveToast(
    `<span class="autosave-count">${_autoSaveLeft}秒後</span>に自動保存します`
    + '<span class="autosave-sub">内容を編集するとカウントし直します／タップで自動保存を止める</span>'
  );
}

// カウントダウンを開始（再呼び出しで最初からやり直し）。
// renderResult から呼ばれるので、プレビューを編集するたびにリセットされる。
export function scheduleAutoSave() {
  clearAutoSaveTimer();
  if (_autoSaveStopped) return;
  if (!scanState.parsedData) return;
  // プレビューが表示されていないときは何もしない
  const pv = document.getElementById('result-preview');
  if (!pv || pv.style.display === 'none') return;

  const sec = Number(getPref('autosaveSec')) || 0;
  if (sec <= 0) return; // 設定で自動保存を切っている
  _autoSaveLeft = sec;
  renderAutoSaveToast();
  _autoSaveTick = setInterval(() => {
    _autoSaveLeft--;
    if (_autoSaveLeft <= 3 && _autoSaveLeft > 0) playCountdownTick(_autoSaveLeft);
    if (_autoSaveLeft <= 0) {
      clearAutoSaveTimer();
      hideAutoSaveToast();
      saveReceipt();
    } else {
      renderAutoSaveToast();
    }
  }, 1000);
}

function clearAutoSaveTimer() {
  if (_autoSaveTick) { clearInterval(_autoSaveTick); _autoSaveTick = null; }
}

// 一時停止（編集モーダルを開いている間など）。停止フラグは立てない。
export function pauseAutoSave() {
  clearAutoSaveTimer();
  hideAutoSaveToast();
}

// トーストをタップしたとき。この写真については以降カウントしない。
export function stopAutoSaveByUser() {
  clearAutoSaveTimer();
  _autoSaveStopped = true;
  showAutoSaveToast('自動保存を止めました<span class="autosave-sub">「💾 保存する」で手動保存してください</span>');
  setTimeout(hideAutoSaveToast, 2500);
}

// 新しい写真を解析するときに停止フラグを戻す
export function resetAutoSaveState() {
  clearAutoSaveTimer();
  hideAutoSaveToast();
  _autoSaveStopped = false;
}
