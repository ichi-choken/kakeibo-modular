// 初回起動時の案内とお試しデータの用意
import { dataState } from '../state.js';
import { importData } from '../backup/import.js';
import { _loadSettingIDB, _saveSettingIDB } from '../core/settings-db.js';
import { openSettingsWithHistory } from '../settings/settings-modal.js';
import { getCurrentUser, getUsers, openUserModalWithHistory, saveUsers, setCurrentUser } from './users.js';

// ===== 初期セットアップの促し（ユーザー追加 → APIキー保存） =====
// 方針：未設定のものだけを順に案内する。ユーザーが未登録なら必ずユーザー追加から始め、
// ユーザーがいてAPIキーだけ無い場合はAPIキーの案内から始める。
// 案内は画面下部のトーストで出すだけなので操作を妨げず、「閉じる」でいつでも中断できる。

function hasAppUser() { return !!getCurrentUser(); }
export function hasApiKey()  { return !!localStorage.getItem('gemini_api_key'); }
// 「APIキーなしで使う」を選んだか。選んでいれば起動時・ユーザー追加時に設定画面を自動で開かない
//（レシート読み取りや🔄など、キーが必要な操作をしたときは従来どおり案内する）
export const API_KEY_SKIP_KEY = 'api_key_skipped';
function isApiKeySkipped() { return localStorage.getItem(API_KEY_SKIP_KEY) === '1'; }
export function shouldAutoPromptApiKey() { return !hasApiKey() && !isApiKeySkipped(); }
// 起動時の案内：ユーザー未登録ならユーザー追加、キー未設定かつ「キーなしで使う」を選んでいなければキーの案内
export function promptSetupOnLaunch() {
  if (!hasAppUser()) { promptAddUser(); return; }
  if (shouldAutoPromptApiKey()) promptApiKey();
}

// 案内は画面下部のトースト。履歴スタックには積まず、
// 対象の操作が完了するか、案内元のモーダルを閉じた時点で自動的に消える。
function showOnboardToast(main, sub) {
  const el = document.getElementById('onboard-toast');
  if (!el) return;
  el.innerHTML = `${main}<span class="onboard-sub">${sub}</span>`;
  el.classList.add('show');
}

export function hideOnboardToast() {
  const el = document.getElementById('onboard-toast');
  if (el) el.classList.remove('show');
}

function promptAddUser() {
  openUserModalWithHistory();
  setTimeout(() => showOnboardToast(
    '👤 ユーザーを追加してください',
    '「新しいユーザーを追加」に名前を入力して「追加」'
  ), 300);
}

export function promptApiKey() {
  openSettingsWithHistory();
  setTimeout(() => showOnboardToast(
    '🔑 APIキーを保存してください',
    'レシート解析には Gemini の APIキーが必要です'
  ), 300);
}

// ===== 初回起動時のダミーユーザー =====
// 初めてのブラウザで開いたとき（ユーザーが1人もいない）に「ダミー」ユーザーを作り、
// ページ内に埋め込んだ愛知県のお試しデータを読み込んで、すぐに使い心地を確かめられるようにする。
// 作成したら印を残し、ダミーを削除したあとに再び作られることはない。
export const DUMMY_USER_NAME  = 'ダミー';
const DUMMY_SEEDED_KEY = 'dummy_user_seeded';

export async function seedDummyUserIfFirstRun() {
  if (getUsers().length > 0 || getCurrentUser()) return false;
  if (localStorage.getItem(DUMMY_SEEDED_KEY)) return false;
  if (await _loadSettingIDB(DUMMY_SEEDED_KEY)) { localStorage.setItem(DUMMY_SEEDED_KEY, '1'); return false; }
  const el = document.getElementById('dummy-seed-data');
  if (!el || !el.textContent.trim()) return false;

  // 読み込みに失敗しても再試行を繰り返さないよう、先に印を付ける
  localStorage.setItem(DUMMY_SEEDED_KEY, '1');
  _saveSettingIDB(DUMMY_SEEDED_KEY, '1');

  saveUsers([DUMMY_USER_NAME]);
  setCurrentUser(DUMMY_USER_NAME);
  dataState.db = null;
  await importData(new Blob([el.textContent], { type: 'application/json' }));
  return true;
}

// セットアップが未完了なら案内する共通の入口。すべて設定済みなら何もしない。
export function promptSetup() {
  if (!hasAppUser()) { promptAddUser(); return; }
  if (!hasApiKey())  { promptApiKey();  return; }
}
