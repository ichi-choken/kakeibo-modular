// 起動時・復帰時の初期化（設定の復元 → カテゴリ読み込み → DB接続 → 初回案内）
import { dataState, settingsState } from './state.js';
import {
  BACKUP_INFO_KEY, _loadBackupMap, mergeBackupMaps, requestPersistentStorage, updateDataSafetyBanner,
} from './backup/data-safety.js';
import { exportData } from './backup/export.js';
import { loadCategoryDefFromStorage } from './categories/category-def.js';
import { loadLargeDefFromStorage } from './categories/large-def.js';
import { openDBOnce } from './core/receipts-db.js';
import { _loadSettingIDB, _saveSettingIDB } from './core/settings-db.js';
import { loadHistory } from './history/history-list.js';
import { initManualEntry } from './manual/manual-entry.js';
import { renderMultiPreview } from './scan/upload.js';
import { PREFS_KEY } from './settings/prefs.js';
import { _applyThemeClass } from './settings/theme.js';
import { initMonthPeriod } from './stats/period.js';
import { loadStats } from './stats/stats-view.js';
import { updateStoreDefStatus } from './stores/store-def.js';
import { migrateStoreBrandsInRecords } from './stores/store-names.js';
import { showStatus } from './ui/status.js';
import {
  API_KEY_SKIP_KEY, promptApiKey, promptSetupOnLaunch, seedDummyUserIfFirstRun, shouldAutoPromptApiKey,
} from './users/onboarding.js';
import { CURRENT_USER_KEY, USERS_KEY, getCurrentUser } from './users/users.js';

// ===== 初期化 =====
export async function initApp(isResume) {
  // localStorageの値で先にヘッダー表示を確定させる。
  // このあとのIDB復元が遅れても「未選択」のまま固まらないようにするため。
  {
    const preUser = getCurrentUser();
    const label = document.getElementById('current-user-label');
    if (preUser && label) label.textContent = preUser;
  }

  // ── IDB → localStorage 復元 ──
  // localStorageはリロード・スキーム変更・プライベートブラウズで消えることがある。
  // IDBは永続的なため、起動のたびにIDB値でlocalStorageを上書き同期する。
  // ただしここで待ち続けると初期化全体が止まるので、必ず時間で打ち切る。
  try {
    const restore = Promise.all([
      _loadSettingIDB(CURRENT_USER_KEY),
      _loadSettingIDB(USERS_KEY),
      _loadSettingIDB('app_theme'),
      _loadSettingIDB('gemini_api_key'),
      _loadSettingIDB(PREFS_KEY),
      _loadSettingIDB(API_KEY_SKIP_KEY),
      _loadSettingIDB(BACKUP_INFO_KEY),
    ]);
    const timeout = new Promise(res => setTimeout(() => res(null), 5000));
    const restored = await Promise.race([restore, timeout]);
    if (restored) {
      const [idbUser, idbUsers, idbTheme, idbKey, idbPrefs, idbKeySkip, idbBackup] = restored;
      // IDBに値があれば常にlocalStorageへ同期（localStorageが古くても上書き）
      if (idbUser)  localStorage.setItem(CURRENT_USER_KEY, idbUser);
      if (idbUsers) localStorage.setItem(USERS_KEY, idbUsers);
      if (idbTheme) localStorage.setItem('app_theme', idbTheme);
      if (idbKey)   localStorage.setItem('gemini_api_key', idbKey);
      if (idbKeySkip) localStorage.setItem(API_KEY_SKIP_KEY, idbKeySkip);
      if (idbPrefs) { localStorage.setItem(PREFS_KEY, idbPrefs); settingsState.prefs = null; }
      // バックアップ記録は上書きせず、ユーザーごとに新しいほうを採用する
      if (idbBackup) {
        const merged = JSON.stringify(mergeBackupMaps(
          _loadBackupMap(localStorage.getItem(BACKUP_INFO_KEY)), _loadBackupMap(idbBackup)));
        localStorage.setItem(BACKUP_INFO_KEY, merged);
        if (merged !== idbBackup) _saveSettingIDB(BACKUP_INFO_KEY, merged);
      }
    } else {
      console.warn('IDB設定の復元がタイムアウトしました（localStorageの値で続行）');
    }
  } catch(e) {
    console.warn('IDB設定の復元に失敗:', e);
  }

  // 初めてのブラウザならダミーユーザーとお試しデータを用意する（カテゴリ読み込みより先に行う）
  let seededDummy = false;
  if (!isResume) {
    try { seededDummy = await seedDummyUserIfFirstRun(); }
    catch (e) { console.warn('ダミーユーザーの作成に失敗', e); }
  }

  // historyベースエントリを確保（初回のみ）
  if (!isResume && !history.state) {
    history.replaceState({ navType: 'base' }, '');
  }
  // 分割モードの初期UI描画（初回のみ）
  if (!isResume) renderMultiPreview();
  // カテゴリは常にロード（ユーザー不要・initManualEntry より先に）
  loadCategoryDefFromStorage();
  loadLargeDefFromStorage();
  // 手入力セクション初期化（初回のみ・カテゴリロード後）
  if (!isResume) initManualEntry();
  updateStoreDefStatus();

  // ユーザー復元（IDB→localStorage同期済みなので直接取得できる）
  let currentUser = getCurrentUser();

  // テーマ復元
  _applyThemeClass();

  // 永続ストレージの申請（初回のみ・失敗しても続行）
  if (!isResume) { requestPersistentStorage(); }
  updateDataSafetyBanner();

  if (currentUser) {
    document.getElementById('current-user-label').textContent = currentUser;
    // DB接続が切れていたら再接続（最大3回）。
    // ここで例外を投げると initApp 全体が中断し、db=null のまま操作不能になるため、
    // 失敗しても続行する。以降のDB操作は ensureDB() が自動で開き直す。
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        dataState.db = await openDBOnce();
        break;
      } catch (e) {
        console.warn(`DB接続失敗（${attempt}/3）`, e);
        if (attempt < 3) await new Promise(r => setTimeout(r, 600));
      }
    }
    // 起動時に店名の表記ゆれ・重複登録を整理する（どのタブから開いても反映されるように）
    if (!isResume) {
      try { await migrateStoreBrandsInRecords(); updateStoreDefStatus(); } catch (e) { console.warn('店名統合に失敗', e); }
    }
    // 復帰時は表示中のタブを再描画して真っ暗を防ぐ
    if (isResume) {
      loadHistory();
      if (document.getElementById('tab-stats').classList.contains('active')) { initMonthPeriod(); loadStats(); }
    }
  }

  // 初期セットアップ（ユーザー追加 → APIキー保存）が未完了なら案内する。
  // 復帰時は毎回出さない。
  // ダミーを作った直後も、APIキーが未設定なら設定画面を開いて取得リンクを見せる。
  if (!isResume && seededDummy) {
    setTimeout(() => showStatus('success',
      'お試し用の「ダミー」ユーザーで愛知県のサンプルデータを表示しています。使い始めるときは画面上部の👤から自分のユーザーを追加してください'), 600);
    if (shouldAutoPromptApiKey()) setTimeout(promptApiKey, 400);
  } else if (!isResume) setTimeout(promptSetupOnLaunch, 400);

  // ── URLトリガーによるエクスポート ──
  // 「…/#export」で開かれたら書き出す。自動判断ではなく、MacroDroid等からの
  // 明示的な命令を受ける入口。エクスポートボタンを押すのと同じ動作。
  if (!isResume && location.hash === '#export') {
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (_) {}
    setTimeout(() => { exportData(); }, 800); // DB接続の完了を待つ
  }
}
