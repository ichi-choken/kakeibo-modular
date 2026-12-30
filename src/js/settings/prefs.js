// 動作設定
import { settingsState } from '../state.js';
import { updateDataSafetyBanner } from '../backup/data-safety.js';
import { _saveSettingIDB } from '../core/settings-db.js';
import { playCountdownTick } from '../ui/sound.js';

// ===== 動作設定（カスタマイズ） =====
// localStorage に1つのJSONとして保持する。
// 項目を増やすときは PREF_DEFAULTS に追加するだけでよい。
export const PREFS_KEY = 'app_prefs';
export const PREF_DEFAULTS = {
  autosaveSec: 10,      // 0 = 自動保存しない
  soundMode: 'all',     // 'all' | 'save' | 'off'
  soundVolume: 1,       // 音量倍率
  startTab: 'upload',   // 'upload' | 'history' | 'stats'
  historyView: 'cal',   // 'cal' | 'list'
  cameraMode: 'camera', // 'camera' | 'gallery'
  backupDays: 14,       // 0 = 催促しない
  manualResetCat: false, // true = 手入力で商品を追加するたびにカテゴリ選択状態を初期化
};

export function loadPrefs() {
  if (settingsState.prefs) return settingsState.prefs;
  let stored = {};
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (e) { stored = {}; }
  settingsState.prefs = Object.assign({}, PREF_DEFAULTS, stored);
  return settingsState.prefs;
}

export function getPref(key) {
  const v = loadPrefs()[key];
  return v === undefined ? PREF_DEFAULTS[key] : v;
}

function setPref(key, value) {
  loadPrefs();
  settingsState.prefs[key] = value;
  _persistPrefs();
}

// localStorage は「閲覧データの削除」や容量不足で消えるので、
// テーマ・APIキーと同じく IndexedDB にも二重書きしておく。
export function _persistPrefs() {
  const json = JSON.stringify(settingsState.prefs);
  try { localStorage.setItem(PREFS_KEY, json); } catch (e) {}
  _saveSettingIDB(PREFS_KEY, json);
}

// 数値で持つものは select の文字列を変換してから保存する
const _PREF_NUMERIC = ['autosaveSec', 'soundVolume', 'backupDays'];

export function onPrefChange(key, value) {
  setPref(key, _PREF_NUMERIC.includes(key) ? Number(value) : value);
  applyPrefsImmediate();
  // 変更が分かるように音でフィードバックする
  if (key === 'soundMode' || key === 'soundVolume') playCountdownTick(2);
}

export function resetPrefs() {
  settingsState.prefs = Object.assign({}, PREF_DEFAULTS);
  _persistPrefs();
  renderPrefsUI();
  applyPrefsImmediate();
}

// select の選択状態を現在の設定に合わせる
export function renderPrefsUI() {
  const map = {
    'pref-autosave':      'autosaveSec',
    'pref-sound':         'soundMode',
    'pref-volume':        'soundVolume',
    'pref-start-tab':     'startTab',
    'pref-history-view':  'historyView',
    'pref-camera':        'cameraMode',
    'pref-backup-days':   'backupDays',
  };
  Object.keys(map).forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = String(getPref(map[id]));
  });
  const resetCat = document.getElementById('pref-manual-reset-cat');
  if (resetCat) resetCat.checked = !!getPref('manualResetCat');
}

// 値を変えた瞬間に反映できるものを適用する
export function applyPrefsImmediate() {
  updateDataSafetyBanner();          // 催促日数の変更を即反映
  updateUploadLabelByPref();         // タップ／長押しの説明文を差し替え
}

// アップロードゾーンの説明文を設定に合わせる
export function updateUploadLabelByPref() {
  const isCam = getPref('cameraMode') !== 'gallery';
  const label = document.querySelector('#upload-zone .upload-label');
  const sub   = document.querySelector('#upload-zone .upload-sublabel');
  if (label) label.textContent = isCam ? 'タップして撮影' : 'タップしてファイルから選択';
  if (sub)   sub.textContent   = isCam
    ? '長押しでファイルから選択／JPG・PNG対応'
    : '長押しで撮影／JPG・PNG対応';
}
