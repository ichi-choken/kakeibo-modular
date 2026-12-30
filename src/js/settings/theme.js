// テーマ（自動・ダーク・ライト）
import { _saveSettingIDB } from '../core/settings-db.js';

// ===== テーマ切り替え =====
// システム設定変化を監視して自動テーマを追従させる
let _systemThemeMediaQuery = null;
const _themeMedia = () => (_systemThemeMediaQuery ??= window.matchMedia('(prefers-color-scheme: light)'));
export function _applyThemeClass() {
  const theme = localStorage.getItem('app_theme') || 'auto';
  let isLight;
  if (theme === 'light') isLight = true;
  else if (theme === 'dark') isLight = false;
  else isLight = _themeMedia().matches; // auto: システム設定に従う
  document.body.classList.toggle('theme-light', isLight);
}
export function initThemeWatcher() {
  _themeMedia().addEventListener('change', function() {
    if ((localStorage.getItem('app_theme') || 'auto') === 'auto') _applyThemeClass();
  });
}

export function setTheme(theme) {
  localStorage.setItem('app_theme', theme);
  _saveSettingIDB('app_theme', theme);
  _applyThemeClass();
  _updateThemeBtns();
}

export function _updateThemeBtns() {
  const theme = localStorage.getItem('app_theme') || 'auto';
  const autoBtn  = document.getElementById('theme-btn-auto');
  const darkBtn  = document.getElementById('theme-btn-dark');
  const lightBtn = document.getElementById('theme-btn-light');
  if (!darkBtn || !lightBtn) return;
  [
    [autoBtn,  theme === 'auto'],
    [darkBtn,  theme === 'dark'],
    [lightBtn, theme === 'light'],
  ].forEach(([btn, active]) => {
    if (!btn) return;
    btn.style.borderWidth = active ? '2px' : '1px';
    btn.style.borderColor = active ? 'var(--accent)' : 'var(--border)';
    btn.style.color       = active ? 'var(--text)'   : 'var(--text-dim)';
    btn.style.fontWeight  = active ? '700' : '400';
  });
}
