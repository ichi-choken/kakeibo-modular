// ブラウザ通知の許可

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return; // 非対応ブラウザ
  if (Notification.permission === 'granted') return; // 既に許可済み
  if (Notification.permission === 'denied') return; // 拒否済みは再要求しない
  await Notification.requestPermission();
}
