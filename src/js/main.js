// 起動処理。イベントの登録 → 表示の初期化 → データの読み込みの順に行う
import { statsState } from './state.js';
import { initApp } from './app-init.js';
import { initEscapeKey, initPopstate } from './core/navigation.js';
import { abortAllApiWork, initApiAbortOnLeave } from './gemini/client.js';
import { applyHistoryViewPref, setupCalendarSwipe } from './history/calendar.js';
import { ensurePointIncomeCategory } from './income/income-categories.js';
import { _initStatsListRecatObserver } from './recat/bulk-recategorize.js';
import { setupLongPressPicker } from './scan/upload.js';
import { getPref, updateUploadLabelByPref } from './settings/prefs.js';
import { initThemeWatcher } from './settings/theme.js';
import { renderBuildLabel } from './settings/version-info.js';
import { monthBtnLabel } from './stats/period.js';
import { initStorePickerOutsideClose } from './stores/store-picker.js';
import { initHoldRepeat } from './ui/hold-repeat.js';
import { initErrorNotice } from './ui/notice.js';
import { switchTab } from './ui/tabs.js';
import { showUserToast } from './ui/user-toast.js';
import { exposeHandlers } from './bridge.js';

exposeHandlers();
registerGlobalEvents();
setupUploadZone();
showInitialLabels();
start();

function registerGlobalEvents() {
  initErrorNotice();
  initThemeWatcher();
  initApiAbortOnLeave();
  initPopstate();
  initEscapeKey();
  initHoldRepeat();
  initStorePickerOutsideClose();
  setupCalendarSwipe();
  _initStatsListRecatObserver();

  // アプリをバックグラウンドから復帰したとき（タブ切り替え・スリープ解除など）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resume();
  });
  // bfcache（戻るボタンなど）からの復帰
  window.addEventListener('pageshow', e => {
    if (e.persisted) resume();
  });
}

// 画面を読み込み直すので、実行中のカテゴライズ・解析は中断する
async function resume() {
  abortAllApiWork();
  await initApp(true);
}

// 通常モード：長押しで「ファイルから選択」を有効化する。
// タップ側はゾーン全面を覆う input（#file-input）なので、
// 設定に従って capture 属性を付け外しし、「タップ側」と「長押し側」の役割を入れ替える。
function setupUploadZone() {
  const zone = document.getElementById('upload-zone');
  const tapInput = document.getElementById('file-input');
  const longInput = document.getElementById('file-input-gallery');
  if (getPref('cameraMode') === 'gallery') {
    tapInput.removeAttribute('capture');              // タップ＝ファイル選択
    longInput.setAttribute('capture', 'environment'); // 長押し＝撮影
  }
  tapInput.addEventListener('click', showUserToast);
  setupLongPressPicker(zone, tapInput, longInput);
  updateUploadLabelByPref();
}

function showInitialLabels() {
  applyHistoryViewPref();
  renderBuildLabel();
  const now = new Date();
  document.getElementById('period-yearly').textContent = `${statsState.yearlyYear}年`;
  document.getElementById('period-yearmonth').textContent = monthBtnLabel(now.getFullYear(), now.getMonth() + 1);
}

async function start() {
  ensurePointIncomeCategory();
  await initApp(false);
  // initApp の中で IndexedDB から設定が復元されることがあるので、
  // localStorage が消えていたケースに備えてここでもう一度適用する。
  applyHistoryViewPref();
  updateUploadLabelByPref();
  // 起動時に開くタブ（DB接続完了後に切り替える）
  const startTab = getPref('startTab');
  if (startTab === 'history' || startTab === 'stats') switchTab(startTab);
}
