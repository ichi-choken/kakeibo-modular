// 画像の選択（通常・分割モード）と読み取り中のロック
import { scanState } from '../state.js';
import { analyzeReceipt } from './analyze.js';
import { resetAutoSaveState } from './auto-save.js';
import { debugNotice } from '../ui/notice.js';
import { hideStatus } from '../ui/status.js';
import { showUserToast } from '../ui/user-toast.js';

// ===== ファイル選択 =====
export let selectedFile = null;
export let selectedFiles = []; // 分割モード用
export let currentMode = 'single';

export function setMode(mode) {
  if (_scanLocked) { debugNotice('setMode', '解析中・保存待ちのレシートがあります。保存するか「やり直す」を押してから切り替えてください'); return; }
  currentMode = mode;
  document.getElementById('mode-single').classList.toggle('active', mode === 'single');
  document.getElementById('mode-multi').classList.toggle('active', mode === 'multi');
  document.getElementById('single-mode-ui').style.display = mode === 'single' ? 'block' : 'none';
  document.getElementById('multi-mode-ui').style.display = mode === 'multi' ? 'block' : 'none';
  // 通常モードは自動解析なのでボタン非表示、分割モードはボタン表示
  const analyzeBtn = document.getElementById('analyze-btn');
  analyzeBtn.style.display = mode === 'multi' ? 'block' : 'none';
  // リセット
  selectedFile = null;
  selectedFiles = [];
  document.getElementById('file-input').value = '';
  document.getElementById('preview-img').style.display = 'none';
  renderMultiPreview();
  analyzeBtn.disabled = true;
  document.getElementById('result-preview').style.display = 'none';
  hideStatus();
}

// ===== スキャン中・保存待ちのロック =====
// 解析を始めてから、保存する／「やり直す」まで（解析エラー時は解除）、
// 新しい画像の撮影・選択とモード切り替えを受け付けない。
export let _scanLocked = false;
export function setScanLock(on, phase) {
  _scanLocked = !!on;
  const zone = document.getElementById('upload-zone');
  const multi = document.getElementById('multi-preview');
  zone.classList.toggle('scan-locked', _scanLocked);
  multi.classList.toggle('scan-locked', _scanLocked);
  document.querySelectorAll('#file-input, #file-input-gallery, #multi-preview input[type="file"]')
    .forEach(inp => { inp.disabled = _scanLocked; });
  ['mode-single', 'mode-multi'].forEach(id => { document.getElementById(id).disabled = _scanLocked; });
  const msg = document.getElementById('scan-lock-msg');
  if (msg) {
    msg.innerHTML = !_scanLocked ? ''
      : phase === 'analyzing' ? '⏳ 解析中です<br><span style="font-weight:400;font-size:11px;">終わるまで次の画像は選べません</span>'
      : '💾 保存待ちのレシートがあります<br><span style="font-weight:400;font-size:11px;">保存するか「やり直す」を押すと次を撮影できます</span>';
  }
}
function _rejectIfScanLocked(e, where) {
  if (!_scanLocked) return false;
  if (e && e.target) e.target.value = '';
  debugNotice(where, '解析中・保存待ちのレシートがあります。保存するか「やり直す」を押してから次の画像を選んでください');
  return true;
}

export function onFileSelected(e) {
  if (_rejectIfScanLocked(e, 'onFileSelected')) return;
  const file = e.target.files[0];
  if (!file) return;
  selectedFile = file;
  const url = URL.createObjectURL(file);
  const img = document.getElementById('preview-img');
  img.onload = () => URL.revokeObjectURL(url); // 表示後すぐ解放
  img.src = url;
  img.style.display = 'block';
  document.getElementById('analyze-btn').disabled = false;
  hideStatus();
  document.getElementById('result-preview').style.display = 'none';
  // 画像選択後すぐに自動解析開始
  analyzeReceipt();
}

export function onMultiFileSelected(e) {
  if (_rejectIfScanLocked(e, 'onMultiFileSelected')) return;
  const file = e.target.files[0];
  if (!file) return;
  selectedFiles.push(file);
  e.target.value = '';
  renderMultiPreview();
  document.getElementById('analyze-btn').disabled = selectedFiles.length === 0;
  hideStatus();
  document.getElementById('result-preview').style.display = 'none';
}

function removeMultiFile(idx) {
  if (_scanLocked) return;
  selectedFiles.splice(idx, 1);
  renderMultiPreview();
  document.getElementById('analyze-btn').disabled = selectedFiles.length === 0;
}

// ===== 長押しで「ファイルから選択」 =====
// 通常タップ : capture 付き input → カメラ起動
// 長押し     : capture なし input → Android のファイル／ギャラリー選択
// ※ ファイル選択ダイアログはユーザー操作内でしか開けないため、
//   「長押し成立をバイブと枠線で通知 → 指を離した瞬間に開く」としている
const LONG_PRESS_MS = 500;      // 長押しとみなす時間
const LONG_PRESS_MOVE_TOL = 12; // これ以上動いたらスクロールとみなしてキャンセル（px）

export function setupLongPressPicker(zone, camInput, galInput) {
  let timer = null;   // 長押し判定タイマー
  let ready = false;  // 長押し成立（指を離せばファイル選択）
  let fired = false;  // ファイル選択を開いた＝カメラの click を打ち消す
  let sx = 0, sy = 0;

  const reset = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    ready = false;
    zone.classList.remove('lp-ready');
  };

  zone.addEventListener('pointerdown', (e) => {
    fired = false;              // 新しい操作の開始でフラグをクリア
    reset();
    sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      ready = true;
      zone.classList.add('lp-ready');
      if (navigator.vibrate) { try { navigator.vibrate(30); } catch (_) {} }
    }, LONG_PRESS_MS);
  });

  zone.addEventListener('pointermove', (e) => {
    if (!timer && !ready) return;
    if (Math.abs(e.clientX - sx) > LONG_PRESS_MOVE_TOL ||
        Math.abs(e.clientY - sy) > LONG_PRESS_MOVE_TOL) reset();
  });

  zone.addEventListener('pointerup', () => {
    if (ready) {
      fired = true;             // 直後に来る camInput の click を拒否させる
      reset();
      showUserToast();
      galInput.click();         // ユーザー操作内なのでダイアログを開ける
    } else {
      reset();
    }
  });

  ['pointercancel', 'pointerleave'].forEach(ev => zone.addEventListener(ev, reset));

  // 長押しが成立したときは、カメラ起動の click をキャンセル
  camInput.addEventListener('click', (e) => {
    if (fired) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // 長押しで出るコンテキストメニューを抑止
  zone.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function renderMultiPreview() {
  const container = document.getElementById('multi-preview');
  container.innerHTML = '';
  selectedFiles.forEach((file, idx) => {
    const url = URL.createObjectURL(file);
    const div = document.createElement('div');
    div.className = 'preview-thumb';
    const thumbImg = document.createElement('img');
    thumbImg.alt = `${idx+1}枚目`;
    thumbImg.onload = () => URL.revokeObjectURL(url); // 表示後すぐ解放
    thumbImg.src = url;
    const delBtn = document.createElement('button');
    delBtn.className = 'preview-thumb-del';
    delBtn.textContent = '✕';
    delBtn.onclick = () => removeMultiFile(idx);
    const label = document.createElement('div');
    label.className = 'preview-thumb-label';
    label.textContent = `${idx+1}枚目`;
    div.appendChild(thumbImg);
    div.appendChild(delBtn);
    div.appendChild(label);
    container.appendChild(div);
  });
  // 追加ボタン（最大5枚）
  if (selectedFiles.length < 5) {
    const btn = document.createElement('button');
    btn.className = 'add-photo-btn';
    btn.innerHTML = `
      <input type="file" accept="image/*" capture="environment" class="cam-input" onchange="onMultiFileSelected(event)">
      <input type="file" accept="image/*" class="gallery-input" style="display:none;" onchange="onMultiFileSelected(event)">
      <span style="font-size:24px;">＋</span>
      <span>${selectedFiles.length === 0 ? '撮影 / 選択' : '追加'}</span>
      <span style="font-size:10px;opacity:0.7;">長押しでファイル</span>
    `;
    container.appendChild(btn);
    const camInput = btn.querySelector('.cam-input');
    const galInput = btn.querySelector('.gallery-input');
    camInput.addEventListener('click', showUserToast);
    setupLongPressPicker(btn, camInput, galInput);
    camInput.disabled = galInput.disabled = _scanLocked;
  }
}

export function resetUpload() {
  resetAutoSaveState();
  selectedFile = null;
  selectedFiles = [];
  scanState.parsedData = null;
  document.getElementById('file-input').value = '';
  const previewImg = document.getElementById('preview-img');
  previewImg.src = '';
  previewImg.style.display = 'none';
  document.getElementById('analyze-btn').disabled = true;
  document.getElementById('result-preview').style.display = 'none';
  setScanLock(false);
  renderMultiPreview();
  hideStatus();
}
