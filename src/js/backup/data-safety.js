// 永続化の申請とバックアップの催促
import { canShareFiles } from './export.js';
import { dbGetAll } from '../core/receipts-db.js';
import { _saveSettingIDB } from '../core/settings-db.js';
import { getPref } from '../settings/prefs.js';
import { canUseWebAuthn } from '../users/delete-lock.js';
import { DUMMY_USER_NAME } from '../users/onboarding.js';
import { getCurrentUser } from '../users/users.js';

// ===== HTTPS環境向け機能 =====
// Chromeは空き容量が減るとIndexedDBを勝手に削除することがある。
// セキュアコンテキストでは永続化を要求できるので、起動時に一度だけ申請する。
export async function requestPersistentStorage() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (e) {
    console.warn('永続ストレージの申請に失敗', e);
    return null;
  }
}

// ===== データ保全（永続化状態＋バックアップ催促） =====
const BACKUP_AT_KEY      = 'last_backup_at';
const BACKUP_COUNT_KEY   = 'last_backup_count';
// 催促までの日数は設定画面から変更できる（0なら催促しない）
function backupDaysLimit() { return Number(getPref('backupDays')) || 0; }
const BACKUP_COUNT_LIMIT = 20; // 前回バックアップからこれ以上増えたら催促
const BANNER_SNOOZE_KEY  = 'data_safety_banner_snoozed_at';
const BANNER_SNOOZE_DAYS = 7;  // 「閉じる」を押してから再表示しない日数

// 最終バックアップはユーザーごとに { ユーザー名: { at, count } } で持つ。
// localStorage が消える環境（content:// 等）でも残るよう、設定用IDBにも保存して起動時に復元する。
// BACKUP_AT_KEY / BACKUP_COUNT_KEY は旧形式（全ユーザー共通）で、新形式に記録がないときだけ参照する。
export const BACKUP_INFO_KEY = 'backup_info_by_user';

export function _loadBackupMap(raw) {
  try {
    const m = JSON.parse(raw);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

// 2つの記録をユーザーごとに比べ、新しいほうを残す（IDB復元時に使う）
export function mergeBackupMaps(a, b) {
  const out = Object.assign({}, a);
  Object.keys(b).forEach(u => {
    const x = out[u], y = b[u];
    const tx = x ? new Date(x.at).getTime() : NaN;
    const ty = y ? new Date(y.at).getTime() : NaN;
    if (isNaN(tx) || (!isNaN(ty) && ty > tx)) out[u] = y;
  });
  return out;
}

// エクスポート／共有が成功したタイミングで呼ぶ
export function markBackupDone(count) {
  const user = getCurrentUser() || '';
  try {
    const map = _loadBackupMap(localStorage.getItem(BACKUP_INFO_KEY));
    map[user] = { at: new Date().toISOString(), count };
    const json = JSON.stringify(map);
    localStorage.setItem(BACKUP_INFO_KEY, json);
    _saveSettingIDB(BACKUP_INFO_KEY, json);
  } catch (e) {}
  updateDataSafetyBanner();
  renderEnvCheck();
}

function getBackupInfo() {
  let at = null, count = null;
  try {
    const entry = _loadBackupMap(localStorage.getItem(BACKUP_INFO_KEY))[getCurrentUser() || ''];
    const rawAt = entry ? entry.at : localStorage.getItem(BACKUP_AT_KEY);
    const rawCount = entry ? entry.count : localStorage.getItem(BACKUP_COUNT_KEY);
    if (rawAt) { const d = new Date(rawAt); if (!isNaN(d)) at = d; }
    const c = parseInt(rawCount, 10);
    if (!isNaN(c)) count = c;
  } catch (e) {}
  // 端末の時計が巻き戻っても負の日数にしない
  const days = at ? Math.max(0, Math.floor((Date.now() - at.getTime()) / 86400000)) : null;
  return { at, count, days };
}

function isDataSafetyBannerSnoozed() {
  try {
    const raw = localStorage.getItem(BANNER_SNOOZE_KEY);
    if (!raw) return false;
    const t = new Date(raw).getTime();
    if (isNaN(t)) return false;
    const elapsed = Date.now() - t;
    // 端末の時計が巻き戻った場合は記録を捨てて表示に戻す
    if (elapsed < 0) { localStorage.removeItem(BANNER_SNOOZE_KEY); return false; }
    return elapsed < BANNER_SNOOZE_DAYS * 86400000;
  } catch (e) { return false; }
}

export function snoozeDataSafetyBanner() {
  try { localStorage.setItem(BANNER_SNOOZE_KEY, new Date().toISOString()); } catch (e) {}
  const el = document.getElementById('data-safety-banner');
  if (el) el.style.display = 'none';
  renderEnvCheck();
}

// 「永続化されているか」と「バックアップが古くないか」を確認してバナーを出す
export async function updateDataSafetyBanner() {
  const el = document.getElementById('data-safety-banner');
  if (!el) return;
  if (isDataSafetyBannerSnoozed()) { el.style.display = 'none'; return; }
  // お試し用のダミーユーザーは守るべきデータではないので警告しない
  if (getCurrentUser() === DUMMY_USER_NAME) { el.style.display = 'none'; return; }

  let persisted = null;
  try {
    if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted();
  } catch (e) {}

  let total = null;
  try { total = (await dbGetAll('receipts')).length; } catch (e) {}

  const { at, count, days } = getBackupInfo();
  const unsaved = (total !== null && count !== null) ? Math.max(0, total - count) : null;
  const limit = backupDaysLimit();
  const backupStale = (limit > 0) && (total !== null && total > 0) && (
    at === null || days >= limit || (unsaved !== null && unsaved >= BACKUP_COUNT_LIMIT)
  );

  const msgs = [];
  if (persisted !== true) {
    msgs.push('<b>⚠ データが自動削除される可能性があります</b><br>'
      + 'ブラウザの永続化が未許可です（空き容量が減ると保存データがまとめて削除されることがあります）。'
      + 'このサイトをホーム画面に追加する／ブックマークして何度か開くと許可されやすくなります。');
  }
  if (backupStale) {
    const detail = at === null
      ? 'まだ一度もバックアップしていません。'
      : `前回のバックアップから${days}日${(unsaved !== null && unsaved > 0) ? `、未保存 ${unsaved} 件` : ''}です。`;
    msgs.push('<b>📤 バックアップをおすすめします</b><br>' + detail
      + ' ユーザー設定の「エクスポート」からJSONを保存してください。');
  }

  if (msgs.length === 0) { el.style.display = 'none'; return; }

  el.innerHTML = msgs.map(m => `<div style="margin-bottom:6px;">${m}</div>`).join('')
    + '<div style="display:flex; gap:8px; margin-top:8px;">'
    + '<button onclick="openUserModalWithHistory()" style="flex:1;padding:6px;border-radius:6px;border:1px solid var(--accent);background:var(--accent);color:var(--btn-on-accent,#111);font-size:12px;font-family:inherit;font-weight:700;cursor:pointer;">ユーザー設定を開く</button>'
    + `<button onclick="snoozeDataSafetyBanner()" style="flex:1;padding:6px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text-dim);font-size:12px;font-family:inherit;cursor:pointer;">閉じる（${BANNER_SNOOZE_DAYS}日間）</button>`
    + '</div>';
  el.style.display = 'block';
}

// 設定画面に出す環境チェック。HTTPS移行がうまくいったか一目で分かるようにする。
export async function renderEnvCheck() {
  const el = document.getElementById('env-check');
  if (!el) return;
  const rows = [];
  const mark = ok => ok ? '<span style="color:var(--accent);">✅</span>' : '<span style="color:var(--danger);">❌</span>';

  const isHttps = location.protocol === 'https:'
    || (location.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));
  rows.push(`${mark(isHttps)} HTTPS配信（現在：${location.protocol}//${location.hostname || '（なし）'}）`);
  rows.push(`${mark(canUseWebAuthn())} 生体認証（WebAuthn）`);
  rows.push(`${mark(canShareFiles())} ファイル共有（Web Share）`);
  rows.push(`${mark(!!(window.crypto && window.crypto.subtle))} 強度の高いパスワードハッシュ（PBKDF2）`);

  let persisted = null;
  try {
    if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted();
  } catch (e) {}
  rows.push(`${mark(persisted === true)} データの永続化（自動削除の防止）`);

  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const mb = x => (x / 1024 / 1024).toFixed(1);
      rows.push(`<span style="color:var(--text-dim);">使用量：${mb(est.usage || 0)}MB / ${mb(est.quota || 0)}MB</span>`);
    }
  } catch (e) {}

  const { at, days } = getBackupInfo();
  if (at) {
    const limit = backupDaysLimit();
    rows.push(`${mark(limit === 0 || days < limit)} 最終バックアップ：${at.getFullYear()}/${at.getMonth()+1}/${at.getDate()}（${days}日前）`);
  } else {
    rows.push(`${mark(false)} 最終バックアップ：まだ実施していません`);
  }

  if (isDataSafetyBannerSnoozed()) {
    rows.push('<span style="color:var(--text-dim);">警告バナーは非表示中（閉じるを押してから'
      + `${BANNER_SNOOZE_DAYS}日間）</span>`);
  }

  el.innerHTML = rows.map(r => `<div style="padding:3px 0;">${r}</div>`).join('');
}
