// 版の表示と，サーバー最新版との比較
import { escHtml } from '../core/html.js';
import { APP_BUILD } from '../version.js';

// '2026-09-03 22:30' → '2026年9月3日\n22:30更新'
function formatBuildLabel(build) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(build || '');
  if (!m) return build || '';
  const [, y, mo, d, hh, mi] = m;
  return `${Number(y)}年${Number(mo)}月${Number(d)}日\n${hh}:${mi}更新`;
}

export function renderBuildLabel() {
  const el = document.getElementById('build-label');
  if (el) el.textContent = formatBuildLabel(APP_BUILD);
}

function _extractBuild(text) {
  const m = text.match(/APP_BUILD\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : null;
}

// キャッシュを避けて再読み込みする
export function reloadLatestVersion() {
  location.replace(location.pathname + '?v=' + Date.now());
}

export async function renderVersionInfo() {
  const el = document.getElementById('version-info');
  if (!el) return;

  const rows = [`この画面の版：<b>${APP_BUILD}</b>`];
  const paint = extra => {
    el.innerHTML = rows.concat(extra || []).map(r => `<div style="padding:3px 0;">${r}</div>`).join('');
  };
  paint('<span style="color:var(--text-dim);">サーバーの最新版を確認中...</span>');

  let serverBuild = null, failed = null;
  try {
    const res = await fetch(location.pathname + '?_check=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    serverBuild = _extractBuild(await res.text());
    if (!serverBuild) throw new Error('版情報が見つかりません');
  } catch (e) {
    failed = e.message;
  }

  if (failed) {
    rows.push(`<span style="color:var(--text-dim);">サーバーの確認に失敗：${escHtml(failed)}</span>`);
    paint();
  } else if (serverBuild === APP_BUILD) {
    rows.push('<span style="color:var(--accent);">✅ 最新版を表示中です</span>');
    paint();
  } else {
    rows.push(`<span style="color:var(--danger);">⚠ 反映待ち（キャッシュの古い版を表示中）</span>`);
    rows.push(`<span style="color:var(--text-dim);">サーバー側の版：<b>${escHtml(serverBuild)}</b></span>`);
    paint();
    el.innerHTML += '<button class="btn btn-secondary" style="margin-top:6px;" onclick="reloadLatestVersion()">🔄 最新版を読み込む</button>';
  }
}
