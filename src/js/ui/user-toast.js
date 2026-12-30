// カメラ起動時のユーザー名トースト
import { getCurrentUser } from '../users/users.js';

// ===== カメラ起動時ユーザー名トースト =====
let _toastTimer = null;
export function showUserToast() {
  const user = getCurrentUser();
  if (!user) return;
  const el = document.getElementById('user-toast');
  el.textContent = '👤 ' + user;
  // 前のタイマーがあればリセット
  if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
  // 一旦クラスを外してリフローさせてからshowを付ける（連続起動時も再アニメーション）
  el.classList.remove('show');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.classList.add('show');
      _toastTimer = setTimeout(() => {
        el.classList.remove('show');
        _toastTimer = null;
      }, 2000);
    });
  });
}
