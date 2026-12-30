// 設定画面の開閉
import { renderEnvCheck } from '../backup/data-safety.js';
import { updateExportStatus } from '../backup/export-status.js';
import { updateCategoryStatus } from '../categories/category-def.js';
import { _handlingPopstate, _pushNavState } from '../core/navigation.js';
import { getGeminiModel, renderGeminiModelOptions } from '../gemini/models.js';
import { refreshManualCategoryUI } from '../manual/manual-category.js';
import { renderPrefsUI } from './prefs.js';
import { _updateThemeBtns } from './theme.js';
import { renderVersionInfo } from './version-info.js';
import { loadStats } from '../stats/stats-view.js';
import { updateStoreDefStatus } from '../stores/store-def.js';
import { updateDeleteLockStatus } from '../users/delete-lock.js';
import { hasApiKey, hideOnboardToast } from '../users/onboarding.js';

// ===== 設定（APIキー） =====
// APIキー未設定のときだけ、設定画面の最上部に取得ページへのリンクを出す
export function updateApiKeyGetBox() {
  const box = document.getElementById('api-key-get-box');
  if (box) box.style.display = hasApiKey() ? 'none' : 'block';
}

function openSettings() {
  const key = localStorage.getItem('gemini_api_key') || '';
  document.getElementById('api-key-input').value = key;
  updateApiKeyGetBox();
  renderGeminiModelOptions();
  document.getElementById('gemini-model-select').value = getGeminiModel();
  updateCategoryStatus();
  updateStoreDefStatus();
  updateExportStatus();
  updateDeleteLockStatus();
  renderEnvCheck();
  renderPrefsUI();
  renderVersionInfo();
  _updateThemeBtns();
  document.getElementById('settings-modal').classList.add('open');
}
export function _closeSettingsInner() {
  document.getElementById('settings-modal').classList.remove('open');
  hideOnboardToast();
  if (document.getElementById('tab-stats').classList.contains('active')) {
    loadStats();
  }
  // 設定内でカテゴリを編集した場合に備え、追加タブのカテゴリUIを作り直す
  refreshManualCategoryUI();
}

// --- 「開く」系関数：pushState を付与 ---

export function openSettingsWithHistory() {
  openSettings();
  _pushNavState('settings');
}

export function closeSettings() {
  if (_handlingPopstate) { _closeSettingsInner(); return; }
  history.back(); // popstate 経由で _closeSettingsInner が呼ばれる
}
