// ユーザーの一覧・追加・切り替え・削除
import { dataState, dialogState, settingsState } from '../state.js';
import { updateDataSafetyBanner } from '../backup/data-safety.js';
import { canShareFiles, prepareShareFile } from '../backup/export.js';
import { setExportStatus, updateExportStatus } from '../backup/export-status.js';
import { importData } from '../backup/import.js';
import { loadCategoryDefFromStorage } from '../categories/category-def.js';
import { loadLargeDefFromStorage } from '../categories/large-def.js';
import { _closeModalInner, _pushNavState } from '../core/navigation.js';
import { openDB, openDBOnce } from '../core/receipts-db.js';
import { _saveSettingIDB } from '../core/settings-db.js';
import { loadHistory } from '../history/history-list.js';
import { updateIncomeCatStatus } from '../income/income-editor.js';
import { resetUpload } from '../scan/upload.js';
import { loadStats } from '../stats/stats-view.js';
import { updateStoreDefStatus } from '../stores/store-def.js';
import { showStatus } from '../ui/status.js';
import { requireDeleteAuth } from './delete-lock.js';
import { hideOnboardToast, promptApiKey, shouldAutoPromptApiKey } from './onboarding.js';

// ===== ユーザー管理 =====
export const USERS_KEY = 'app_users';
export const CURRENT_USER_KEY = 'current_user';

export function getUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY)) || []; }
  catch { return []; }
}

export function saveUsers(users) {
  const json = JSON.stringify(users);
  localStorage.setItem(USERS_KEY, json);
  _saveSettingIDB(USERS_KEY, json);
}

export function getCurrentUser() {
  return localStorage.getItem(CURRENT_USER_KEY) || null;
}

export function setCurrentUser(name) {
  localStorage.setItem(CURRENT_USER_KEY, name);
  document.getElementById('current-user-label').textContent = name;
  _saveSettingIDB(CURRENT_USER_KEY, name);
}

export function dbNameForUser(name) {
  return 'receipt_db_' + name;
}

async function openUserModal() {
  // DB接続より先にモーダルを表示する。
  // DBのオープンに失敗しても「ユーザー切り替え」画面だけは必ず開けるようにして、
  // 復旧手段（別ユーザーへ切り替え・インポート）を失わないため。
  document.getElementById('user-modal').classList.add('open');
  renderUserList();
  document.getElementById('new-user-input').value = '';

  // インポートリスナー登録（重複防止のため onchange で上書き）
  const importInput = document.getElementById('import-file-input');
  importInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    await importData(file);
    importInput.value = '';
  };

  // 共有はHTTPS配信時のみ使えるため、使える環境でだけボタンを出す
  const shareBtn = document.getElementById('share-export-btn');
  if (shareBtn) shareBtn.style.display = canShareFiles() ? 'block' : 'none';
  settingsState.shareFileCache = null;

  if (!dataState.db) {
    try {
      dataState.db = await openDB();
    } catch (err) {
      console.error('openDB失敗', err);
      setExportStatus(`⚠ データベースを開けませんでした：${err.message}`, 'var(--danger)');
      return;
    }
  }
  updateExportStatus();
  prepareShareFile(); // タップ時に待たずに共有できるよう先に作っておく
}

function renderUserList() {
  const users = getUsers();
  const current = getCurrentUser();
  const ul = document.getElementById('user-list');
  ul.innerHTML = '';
  if (users.length === 0) {
    ul.innerHTML = '<li style="color:var(--text-dim);font-size:13px;padding:8px 0;">ユーザーがいません</li>';
    return;
  }
  users.forEach(name => {
    const li = document.createElement('li');
    li.className = 'user-item' + (name === current ? ' active-user' : '');
    li.innerHTML = `
      <span class="user-item-name">${name}</span>
      ${name === current ? '<span class="user-item-badge">使用中</span>' : ''}
      <button class="user-item-del" onclick="deleteUser('${name}', event)" title="削除">🗑</button>
    `;
    if (name !== current) {
      li.addEventListener('click', () => switchUser(name));
    }
    ul.appendChild(li);
  });
}

export async function addUser() {
  const input = document.getElementById('new-user-input');
  const name = input.value.trim();
  if (!name) { alert('ユーザー名を入力してください'); return; }
  const users = getUsers();
  if (users.includes(name)) { alert('同じ名前のユーザーが既に存在します'); return; }
  users.push(name);
  saveUsers(users);
  input.value = '';
  hideOnboardToast();
  await switchUser(name);
  // 追加が終わるとユーザーモーダルは閉じる。APIキーが未保存ならそのまま設定へ案内する。
  // switchUser 内の history.back() が処理されるのを待ってから開く。
  if (shouldAutoPromptApiKey()) setTimeout(promptApiKey, 400);
}

async function switchUser(name) {
  setCurrentUser(name);
  const label = document.getElementById('current-user-label');
  if (label) label.textContent = name;

  // DB接続より先にUIを確定させる。
  // 接続待ちの間モーダルが閉じないと「タップしても反応しない」ように見えるため。
  dataState.db = null;
  dialogState.skipNextCloseTopLayer = true;
  _closeModalInner('user-modal');
  history.back(); // pushStateエントリを消費

  loadCategoryDefFromStorage();
  loadLargeDefFromStorage();
  updateStoreDefStatus();
  updateIncomeCatStatus();
  try { resetUpload(); } catch (_) {}

  try {
    dataState.db = await openDBOnce();
  } catch (e) {
    console.warn('切り替え後のDB接続に失敗（以降の操作時に再接続します）', e);
  }

  try { await loadHistory(); } catch (_) {}
  if (document.getElementById('tab-stats').classList.contains('active')) loadStats();
  updateDataSafetyBanner(); // ダミーでは非表示にしているので、切り替えのたびに出し直す
  showStatus('success', `${name} に切り替えました`);
}

export async function deleteUser(name, e) {
  e.stopPropagation();
  if (!confirm(`「${name}」を削除しますか？
このユーザーのデータもすべて削除されます。`)) return;

  // 本人確認（未設定なら素通り）
  const ok = await requireDeleteAuth(name);
  if (!ok) return;

  const isCurrent = getCurrentUser() === name;

  // 削除対象のDB接続が開いたままだと deleteDatabase が onblocked になり永久に待つ。
  // 先に接続を閉じてから削除する。
  if (isCurrent && dataState.db) {
    try { dataState.db.close(); } catch (_) {}
    dataState.db = null;
  }

  // IndexedDBを削除（blocked / タイムアウトも必ず後処理へ進む）
  const delResult = await new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const req = indexedDB.deleteDatabase(dbNameForUser(name));
    req.onsuccess = () => finish('ok');
    req.onerror   = () => finish('error');
    req.onblocked = () => finish('blocked');
    // 念のためのタイムアウト（無反応で固まるのを防ぐ）
    setTimeout(() => finish('timeout'), 5000);
  });

  const users = getUsers().filter(u => u !== name);
  saveUsers(users);

  // 削除したのが現在ユーザーなら、残っているユーザーへ自動で切り替える。
  // 「ユーザー未選択」状態は多くの処理が db=null 前提になっていないため避ける。
  if (isCurrent) {
    localStorage.removeItem(CURRENT_USER_KEY);
    // IDB側も消す。残っていると次回起動時に削除済みユーザーが現在ユーザーとして復元される
    _saveSettingIDB(CURRENT_USER_KEY, '');
    document.getElementById('current-user-label').textContent = '未選択';
    dataState.db = null;
    if (users.length > 0) {
      try {
        setCurrentUser(users[0]);
        dataState.db = await openDB();
        loadCategoryDefFromStorage();
        loadLargeDefFromStorage();
        updateStoreDefStatus();
        updateIncomeCatStatus();
      } catch (err) {
        console.error('切り替え失敗', err);
        dataState.db = null;
      }
    }
    try { resetUpload(); } catch (_) {}
    if (dataState.db) { try { await loadHistory(); } catch (_) {} }
  }
  renderUserList();

  if (delResult === 'ok') {
    const suffix = (isCurrent && users.length > 0) ? `（${users[0]} に切り替えました）` : '';
    showStatus('success', `「${name}」を削除しました${suffix}`);
  } else {
    showStatus('error', `「${name}」を一覧から削除しました。ただしデータ本体の削除が完了していない可能性があります（${delResult}）。他のタブでこのアプリを開いていないか確認してください。`);
  }
}

export function openUserModalWithHistory() {
  openUserModal();
  _pushNavState('user-modal');
}
