// ユーザー削除のロック（生体認証・パスワード）
import { dialogState } from '../state.js';
import { closeModal, openModal } from '../core/navigation.js';
import { _closeSettingsInner } from '../settings/settings-modal.js';

// ===== ユーザー削除ロック =====
// 注意：これは「誤操作・第三者による軽率な削除」を防ぐための確認ゲートであり、
// 端末を持つ人が本気で回避しようとすれば localStorage 編集等で突破できる。
// ブラウザ上のローカルアプリである以上、真の機密保護にはならない点に留意。
const DEL_LOCK_MODE_KEY = 'delete_lock_mode';   // 'none' | 'webauthn' | 'password'
const DEL_LOCK_CRED_KEY = 'delete_lock_cred';   // WebAuthn credential rawId (base64)
const DEL_LOCK_PASS_KEY = 'delete_lock_pass';   // {algo, salt, hash, iter}

export function getDeleteLockMode() {
  return localStorage.getItem(DEL_LOCK_MODE_KEY) || 'none';
}

// WebAuthn が実際に使える環境か。HTTPS/localhost 以外（file:// content:// 等）は
// isSecureContext が true でも RP ID を決定できないため利用不可。
export function canUseWebAuthn() {
  if (!window.PublicKeyCredential || !window.isSecureContext) return false;
  const p = location.protocol;
  if (p === 'https:') return true;
  if (p === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return true;
  return false;
}

function _b64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function _unb64(str) {
  return Uint8Array.from(atob(str), c => c.charCodeAt(0));
}

// パスワードハッシュ。crypto.subtle があれば PBKDF2、無ければ簡易ハッシュにフォールバック。
// 検証時は保存時の algo をそのまま使うので、環境が変わっても一致する。
async function _hashPassword(password, saltB64, algo) {
  const salt = _unb64(saltB64);
  if (algo === 'pbkdf2' && window.crypto?.subtle) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
    return _b64(bits);
  }
  // フォールバック（crypto.subtle 非対応環境用・強度は低い）
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const src = saltB64 + '\u0000' + password;
  for (let round = 0; round < 5000; round++) {
    for (let i = 0; i < src.length; i++) {
      h1 = ((h1 ^ src.charCodeAt(i)) * 16777619) >>> 0;
      h2 = ((h2 + h1) ^ (h2 << 5)) >>> 0;
    }
  }
  return 'fb:' + h1.toString(16) + h2.toString(16);
}

function _newSalt() {
  const a = new Uint8Array(16);
  (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a)
    : a.forEach((_, i) => a[i] = Math.floor(Math.random() * 256));
  return _b64(a);
}

export function requireDeleteAuth(targetLabel, message) {
  const mode = getDeleteLockMode();
  if (mode === 'none') return Promise.resolve(true); // 未設定なら従来通り confirm のみ

  return new Promise(resolve => {
    dialogState.deleteAuthResolve = resolve;
    document.getElementById('delete-auth-target').textContent = message || `「${targetLabel}」を削除するには本人確認が必要です。`;
    document.getElementById('delete-auth-msg').textContent = '';
    const bio = document.getElementById('delete-auth-bio');
    const form = document.getElementById('delete-auth-form');
    const pw = document.getElementById('delete-auth-password');
    pw.value = '';

    if (mode === 'webauthn' && canUseWebAuthn()) {
      bio.style.display = 'block'; form.style.display = 'none';
    } else {
      bio.style.display = 'none'; form.style.display = 'block';
      if (mode === 'webauthn') {
        document.getElementById('delete-auth-msg').style.color = 'var(--text-dim)';
        document.getElementById('delete-auth-msg').textContent = 'この環境では生体認証が使えないため、パスワードで確認します。';
      }
      setTimeout(() => pw.focus(), 250);
    }
    openModal('delete-auth-modal');
  });
}

function _finishDeleteAuth(ok) {
  const r = dialogState.deleteAuthResolve;
  dialogState.deleteAuthResolve = null;
  document.getElementById('delete-auth-password').value = '';
  closeModal('delete-auth-modal');
  if (r) r(ok);
}

export function cancelDeleteAuth() { _finishDeleteAuth(false); }

export async function runDeleteAuthBiometric() {
  const msg = document.getElementById('delete-auth-msg');
  const credId = localStorage.getItem(DEL_LOCK_CRED_KEY);
  if (!credId) { msg.style.color = 'var(--danger)'; msg.textContent = '登録済みの生体認証がありません'; return; }
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: _unb64(credId) }],
        userVerification: 'required',
        timeout: 60000
      }
    });
    if (assertion) { _finishDeleteAuth(true); return; }
    msg.style.color = 'var(--danger)'; msg.textContent = '認証できませんでした';
  } catch (e) {
    console.error(e);
    msg.style.color = 'var(--danger)';
    msg.textContent = '認証に失敗しました：' + (e.name || e.message);
  }
}

export async function submitDeleteAuthPassword() {
  const msg = document.getElementById('delete-auth-msg');
  const input = document.getElementById('delete-auth-password').value;
  if (!input) { msg.style.color = 'var(--danger)'; msg.textContent = 'パスワードを入力してください'; return; }
  let rec;
  try { rec = JSON.parse(localStorage.getItem(DEL_LOCK_PASS_KEY) || 'null'); } catch (e) { rec = null; }
  if (!rec) { msg.style.color = 'var(--danger)'; msg.textContent = 'パスワードが未設定です'; return; }
  const h = await _hashPassword(input, rec.salt, rec.algo);
  if (h === rec.hash) { _finishDeleteAuth(true); }
  else { msg.style.color = 'var(--danger)'; msg.textContent = 'パスワードが違います'; }
}

// ── 設定モーダル ──
export function openDeleteLockModal() {
  _closeSettingsInner();
  renderDeleteLockState();
  document.getElementById('delete-lock-new').value = '';
  document.getElementById('delete-lock-new2').value = '';
  document.getElementById('delete-lock-msg').textContent = '';
  openModal('delete-lock-modal');
}

function renderDeleteLockState() {
  const mode = getDeleteLockMode();
  const el = document.getElementById('delete-lock-current');
  const label = { none: '未設定（確認ダイアログのみ）', webauthn: '生体認証', password: 'パスワード' }[mode];
  el.innerHTML = `現在の設定：<b style="color:var(--accent);">${label}</b>`;

  const bioSec = document.getElementById('delete-lock-bio-section');
  const bioNg  = document.getElementById('delete-lock-bio-unavailable');
  if (canUseWebAuthn()) {
    bioSec.style.display = 'block'; bioNg.style.display = 'none';
  } else {
    bioSec.style.display = 'none'; bioNg.style.display = 'block';
    bioNg.textContent = `生体認証はHTTPSで配信された場合のみ利用できます（現在：${location.protocol}）。パスワードを設定してください。`;
  }
  updateDeleteLockStatus();
}

export function updateDeleteLockStatus() {
  const el = document.getElementById('delete-lock-status');
  if (!el) return;
  const mode = getDeleteLockMode();
  el.textContent = { none: '未設定', webauthn: '生体認証', password: 'パスワード' }[mode];
}

export async function registerDeleteBiometric() {
  const msg = document.getElementById('delete-lock-msg');
  if (!canUseWebAuthn()) { msg.style.color = 'var(--danger)'; msg.textContent = 'この環境では生体認証を登録できません'; return; }
  try {
    const challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);    crypto.getRandomValues(userId);
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'レシート管理' },
        user: { id: userId, name: 'delete-lock', displayName: 'ユーザー削除ロック' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60000,
        attestation: 'none'
      }
    });
    localStorage.setItem(DEL_LOCK_CRED_KEY, _b64(cred.rawId));
    localStorage.setItem(DEL_LOCK_MODE_KEY, 'webauthn');
    renderDeleteLockState();
    msg.style.color = 'var(--accent)'; msg.textContent = '生体認証を登録しました';
  } catch (e) {
    console.error(e);
    msg.style.color = 'var(--danger)';
    msg.textContent = '登録に失敗しました：' + (e.name || e.message);
  }
}

export async function saveDeleteLockPassword() {
  const msg = document.getElementById('delete-lock-msg');
  const p1 = document.getElementById('delete-lock-new').value;
  const p2 = document.getElementById('delete-lock-new2').value;
  if (p1.length < 4) { msg.style.color = 'var(--danger)'; msg.textContent = '4文字以上にしてください'; return; }
  if (p1 !== p2)     { msg.style.color = 'var(--danger)'; msg.textContent = '確認用パスワードが一致しません'; return; }

  const algo = window.crypto?.subtle ? 'pbkdf2' : 'fallback';
  const salt = _newSalt();
  const hash = await _hashPassword(p1, salt, algo);
  localStorage.setItem(DEL_LOCK_PASS_KEY, JSON.stringify({ algo, salt, hash }));
  localStorage.setItem(DEL_LOCK_MODE_KEY, 'password');
  document.getElementById('delete-lock-new').value = '';
  document.getElementById('delete-lock-new2').value = '';
  renderDeleteLockState();
  msg.style.color = 'var(--accent)';
  msg.textContent = 'パスワードを設定しました' + (algo === 'fallback' ? '（簡易方式）' : '');
}

export function clearDeleteLock() {
  if (!confirm('ユーザー削除ロックを無効にしますか？\n以後、確認ダイアログのみで削除できるようになります。')) return;
  localStorage.removeItem(DEL_LOCK_MODE_KEY);
  localStorage.removeItem(DEL_LOCK_CRED_KEY);
  localStorage.removeItem(DEL_LOCK_PASS_KEY);
  renderDeleteLockState();
  const msg = document.getElementById('delete-lock-msg');
  msg.style.color = 'var(--text-dim)'; msg.textContent = 'ロックを解除しました';
}
