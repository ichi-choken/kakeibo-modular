// Gemini API キーの保存
import { dialogState } from '../state.js';
import { _saveSettingIDB } from '../core/settings-db.js';
import { _syncManualAutoCatNote } from '../manual/manual-items.js';
import { _closeSettingsInner, updateApiKeyGetBox } from './settings-modal.js';
import { showStatus } from '../ui/status.js';
import { API_KEY_SKIP_KEY, hideOnboardToast } from '../users/onboarding.js';

// 「APIキーなしで使う」：以後は起動時に設定画面を自動で開かない。手入力の保存はキーなしでもできる
export function skipApiKey() {
  localStorage.setItem(API_KEY_SKIP_KEY, '1');
  _saveSettingIDB(API_KEY_SKIP_KEY, '1');
  hideOnboardToast();
  _syncManualAutoCatNote();
  dialogState.skipNextCloseTopLayer = true;
  _closeSettingsInner();
  history.back(); // pushStateエントリを消費（閉じ処理は上で完了済み）
  showStatus('success', 'APIキーなしで使います（手入力で記録できます。キーは後から設定画面で保存できます）');
}

export function saveApiKey() {
  const key = document.getElementById('api-key-input').value.trim();
  if (!key) { alert('APIキーを入力してください'); return; }
  localStorage.setItem('gemini_api_key', key);
  _saveSettingIDB('gemini_api_key', key);
  updateApiKeyGetBox();
  _syncManualAutoCatNote(); // 手入力の注記を「自動でカテゴリー分け」に戻す
  hideOnboardToast();
  dialogState.skipNextCloseTopLayer = true;
  _closeSettingsInner();
  history.back(); // pushStateエントリを消費（閉じ処理は上で完了済み）
  showStatus('success', 'APIキーを保存しました');
}
