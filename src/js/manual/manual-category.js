// 手入力のカテゴリ選択
import { dataState, manualState } from '../state.js';
import { DEFAULT_LARGE_DEF } from '../categories/default-categories.js';
import { _manualEntryType, setManualEntryType } from './manual-entry.js';

// 現在選択中の大カテゴリindex（-1 = 未選択。未選択なら中・小カテゴリは隠し、保存後に自動で振り分ける）
const MANUAL_CAT_UNSELECTED = '未選択';
export let _manualSmall = ''; // 手入力で選択中の小カテゴリ（未選択は空文字列）

export function toggleManualCatDropdown() {
  const list = document.getElementById('manual-cat-list');
  const arrow = document.getElementById('manual-cat-arrow');
  const trigger = document.getElementById('manual-cat-selected');
  const open = list.style.display === 'none';
  if (open) {
    // 上下どちらに開くか判定
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const maxH = window.innerHeight * 0.45;
    if (spaceBelow < maxH && spaceAbove > spaceBelow) {
      list.style.top = 'auto';
      list.style.bottom = '100%';
      list.style.marginTop = '0';
      list.style.marginBottom = '4px';
    } else {
      list.style.top = '100%';
      list.style.bottom = 'auto';
      list.style.marginTop = '4px';
      list.style.marginBottom = '0';
    }
  }
  list.style.display = open ? 'block' : 'none';
  arrow.textContent = open ? '▲' : '▼';
}

export function chooseManualCat(idx, name) {
  if (idx == null || idx < 0) { idx = -1; name = MANUAL_CAT_UNSELECTED; }
  manualState.largeIdx = idx;
  const label = document.getElementById('manual-cat-label');
  label.textContent = name;
  label.style.color = idx < 0 ? 'var(--text-dim)' : 'var(--text)';
  document.getElementById('manual-cat-list').style.display = 'none';
  document.getElementById('manual-cat-arrow').textContent = '▼';
  document.querySelectorAll('#manual-cat-list .manual-cat-opt').forEach(el => {
    el.classList.toggle('active', Number(el.dataset.idx) === idx);
  });
  onManualLargeChange(idx);
  rebuildManualMidDropdown(idx);
}

export function toggleManualMidDropdown() {
  const list = document.getElementById('manual-mid-list');
  const arrow = document.getElementById('manual-mid-arrow');
  const trigger = document.getElementById('manual-mid-selected');
  const isHidden = list.style.display === 'none' || list.style.display === '';
  if (isHidden) {
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const maxH = Math.min(200, window.innerHeight * 0.4);
    if (spaceBelow < maxH && spaceAbove > spaceBelow) {
      list.style.top = 'auto';
      list.style.bottom = '100%';
      list.style.marginTop = '0';
      list.style.marginBottom = '4px';
    } else {
      list.style.top = '100%';
      list.style.bottom = 'auto';
      list.style.marginTop = '4px';
      list.style.marginBottom = '0';
    }
  }
  list.style.display = isHidden ? 'block' : 'none';
  arrow.textContent = isHidden ? '▲' : '▼';
}

export function chooseMidCat(midName) {
  midName = midName || '';
  const lbl = document.getElementById('manual-mid-label');
  lbl.textContent = midName || MANUAL_CAT_UNSELECTED;
  lbl.style.color = midName ? 'var(--text)' : 'var(--text-dim)';
  document.getElementById('manual-mid-list').style.display = 'none';
  document.getElementById('manual-mid-arrow').textContent = '▼';
  document.querySelectorAll('.manual-mid-opt').forEach(el => {
    el.classList.toggle('active', (el.dataset.mid || '') === midName);
  });
  // 既存の hidden select に反映（addManualItem が参照）。未選択なら空＝保存後に自動で振り分け
  const midSel = document.getElementById('manual-item-middle');
  if (midSel && !midName) midSel.value = '';
  if (midSel && midName) {
    for (let opt of midSel.options) {
      if (opt.value === midName) { midSel.value = midName; break; }
    }
  }
  // 小カテゴリをこの中カテゴリの内容で作り直す
  rebuildManualSmallDropdown(midName);
}

// ===== 小カテゴリ（任意） =====
export function toggleManualSmallDropdown() {
  const list = document.getElementById('manual-small-list');
  const arrow = document.getElementById('manual-small-arrow');
  const trigger = document.getElementById('manual-small-selected');
  const isHidden = list.style.display === 'none' || list.style.display === '';
  if (isHidden) {
    // 画面下部で開くと見切れるため、余白に応じて上側に開く
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const maxH = Math.min(200, window.innerHeight * 0.4);
    if (spaceBelow < maxH && spaceAbove > spaceBelow) {
      list.style.top = 'auto';
      list.style.bottom = '100%';
      list.style.marginTop = '0';
      list.style.marginBottom = '4px';
    } else {
      list.style.top = '100%';
      list.style.bottom = 'auto';
      list.style.marginTop = '4px';
      list.style.marginBottom = '0';
    }
  }
  list.style.display = isHidden ? 'block' : 'none';
  arrow.textContent = isHidden ? '▲' : '▼';
}

export function chooseSmallCat(smallName) {
  _manualSmall = smallName || '';
  const lbl = document.getElementById('manual-small-label');
  if (lbl) {
    lbl.textContent = _manualSmall || '選択（オプション）';
    lbl.style.color = _manualSmall ? 'var(--text)' : 'var(--text-dim)';
  }
  const list = document.getElementById('manual-small-list');
  if (list) list.style.display = 'none';
  const arrow = document.getElementById('manual-small-arrow');
  if (arrow) arrow.textContent = '▼';
  document.querySelectorAll('.manual-small-opt').forEach(el => {
    el.classList.toggle('active', el.dataset.small === _manualSmall);
  });
}

// 中カテゴリ名から小カテゴリ一覧を作る。
// midName が空・定義なし・小カテゴリ0件のいずれも非表示にする。
export function rebuildManualSmallDropdown(midName) {
  const wrap = document.getElementById('manual-small-dropdown');
  const list = document.getElementById('manual-small-list');
  if (!wrap || !list) return;

  _manualSmall = '';
  const entry = midName ? (dataState.categoryDef || []).find(m => m.middle === midName) : null;
  const smalls = (entry && Array.isArray(entry.small)) ? entry.small : [];

  if (smalls.length === 0) {
    wrap.style.display = 'none';
    list.innerHTML = '';
    return;
  }

  wrap.style.display = 'block';
  list.innerHTML = '';

  // 任意項目なので「選択しない」を先頭に置く
  const none = document.createElement('div');
  none.className = 'manual-cat-opt manual-small-opt active';
  none.dataset.small = '';
  none.textContent = '— 選択しない —';
  none.onclick = () => chooseSmallCat('');
  list.appendChild(none);

  smalls.forEach(sm => {
    const div = document.createElement('div');
    div.className = 'manual-cat-opt manual-small-opt';
    div.dataset.small = sm;
    div.textContent = sm;
    div.onclick = () => chooseSmallCat(sm);
    list.appendChild(div);
  });

  // 初期は未選択
  const lbl = document.getElementById('manual-small-label');
  if (lbl) {
    lbl.textContent = '選択（オプション）';
    lbl.style.color = 'var(--text-dim)';
  }
  list.style.display = 'none';
  document.getElementById('manual-small-arrow').textContent = '▼';
}

function rebuildManualMidDropdown(lIdx) {
  const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  const ld = def[lIdx];
  const wrap = document.getElementById('manual-mid-dropdown');
  const list = document.getElementById('manual-mid-list');
  const label = document.getElementById('manual-mid-label');
  if (!wrap || !list) return;
  if (!ld) {
    // 大カテゴリが未選択：中・小カテゴリのエリアを隠し、中カテゴリも未選択にする
    wrap.style.display = 'none';
    list.innerHTML = '';
    if (label) { label.textContent = MANUAL_CAT_UNSELECTED; label.style.color = 'var(--text-dim)'; }
    const midSel0 = document.getElementById('manual-item-middle');
    if (midSel0) midSel0.value = '';
    rebuildManualSmallDropdown('');
    return;
  }

  // 中カテゴリ一覧を取得
  const midEntries = (ld.middles || []).map(entry => {
    const byId = (dataState.categoryDef || []).find(m => m.id === entry);
    if (byId) return byId;
    return (dataState.categoryDef || []).find(m => m.middle === entry) || null;
  }).filter(Boolean);

  if (midEntries.length === 0) {
    wrap.style.display = 'none';
    rebuildManualSmallDropdown('');
    return;
  }

  wrap.style.display = 'block';
  list.innerHTML = '';
  // 先頭に「未選択」（選び直しで自動振り分けに戻せるように）
  const none = document.createElement('div');
  none.className = 'manual-cat-opt manual-mid-opt active';
  none.dataset.mid = '';
  none.textContent = MANUAL_CAT_UNSELECTED;
  none.onclick = () => chooseMidCat('');
  list.appendChild(none);
  midEntries.forEach(m => {
    const div = document.createElement('div');
    div.className = 'manual-cat-opt manual-mid-opt';
    div.dataset.mid = m.middle;
    div.textContent = m.middle;
    div.onclick = () => chooseMidCat(m.middle);
    list.appendChild(div);
  });

  // 初期は未選択
  label.textContent = MANUAL_CAT_UNSELECTED;
  label.style.color = 'var(--text-dim)';
  list.style.display = 'none';
  document.getElementById('manual-mid-arrow').textContent = '▼';

  // hidden select を空に
  const midSel = document.getElementById('manual-item-middle');
  if (midSel) midSel.value = '';

  // 中カテゴリが未選択に戻るので、小カテゴリも閉じる
  rebuildManualSmallDropdown('');
}

function selectManualLarge(i) {
  const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  chooseManualCat(i, def[i]?.large || '');
}

// 追加タブ切り替え時：largeDef から大カテゴリを抽出してドロップダウンを再構築
export function rebuildManualCatDropdown() {
  const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  const list = document.getElementById('manual-cat-list');
  const label = document.getElementById('manual-cat-label');
  if (!list) return;

  // 現在の選択名を保持して再選択
  const currentName = label ? label.textContent : '';
  list.innerHTML = '';
  let newIdx = -1;
  const none = document.createElement('div');
  none.className = 'manual-cat-opt';
  none.dataset.idx = '-1';
  none.textContent = MANUAL_CAT_UNSELECTED;
  none.onclick = () => chooseManualCat(-1);
  list.appendChild(none);
  def.forEach((ld, i) => {
    const div = document.createElement('div');
    div.className = 'manual-cat-opt';
    div.dataset.idx = String(i);
    div.textContent = ld.large;
    div.onclick = () => chooseManualCat(i, ld.large);
    list.appendChild(div);
    if (ld.large === currentName && manualState.largeIdx >= 0) newIdx = i;
  });

  // active クラスと表示ラベルを更新
  list.querySelectorAll('.manual-cat-opt').forEach(el => el.classList.toggle('active', Number(el.dataset.idx) === newIdx));
  if (label) {
    label.textContent = newIdx >= 0 ? def[newIdx].large : MANUAL_CAT_UNSELECTED;
    label.style.color = newIdx >= 0 ? 'var(--text)' : 'var(--text-dim)';
  }
  manualState.largeIdx = newIdx;
  // 中カテゴリドロップダウンも初期化
  rebuildManualMidDropdown(newIdx);
}

// 追加タブのカテゴリUI（大カテゴリのドロップダウン・グリッド・中カテゴリ）を
// 現在の largeDef / categoryDef / 収入カテゴリで再構築する共通処理。
// 初回ロード・各エディタを閉じたとき・インポート後など、定義が変わりうる箇所から必ず呼ぶ。
export function refreshManualCategoryUI() {
  try {
    // _manualEntryType は後方で let 宣言されているため、初期化直後の呼び出しでは
    // TDZ に入る可能性がある。参照失敗時は支出モード扱いにする。
    let type = 'expense';
    try { type = _manualEntryType; } catch (_) {}

    if (type === 'income') {
      // 収入モードは収入カテゴリで作り直す（setManualEntryType が担当）
      if (typeof setManualEntryType === 'function') setManualEntryType('income');
      return;
    }
    buildManualLargeSelect();
    rebuildManualCatDropdown();
  } catch (e) {
    // ここで例外を投げると initApp 全体が止まり、画面全体が無反応になるため握りつぶす
    console.warn('カテゴリUIの再構築に失敗:', e);
  }
}

function buildManualLargeSelect() {
  const def = (dataState.largeDef && dataState.largeDef.length > 0) ? dataState.largeDef : DEFAULT_LARGE_DEF;
  if (!dataState.largeDef || dataState.largeDef.length === 0) dataState.largeDef = JSON.parse(JSON.stringify(DEFAULT_LARGE_DEF));
  const grid = document.getElementById('manual-large-grid');
  if (!grid) return;
  // largeDef がデフォルトと異なる場合のみ再描画
  grid.innerHTML = '';
  def.forEach((ld, i) => {
    const div = document.createElement('div');
    div.className = 'manual-cat-item' + (i === manualState.largeIdx ? ' active' : '');
    div.textContent = ld.large;
    div.onclick = () => selectManualLarge(i);
    grid.appendChild(div);
  });
  onManualLargeChange(manualState.largeIdx);
}

// 大カテゴリ変更 → 中カテゴリを絞り込む
function onManualLargeChange(lIdx) {
  if (lIdx === undefined) lIdx = manualState.largeIdx;
  manualState.largeIdx = lIdx;
  if (!dataState.largeDef || !dataState.largeDef[lIdx]) return;
  const ld = dataState.largeDef[lIdx];
  const midSel = document.getElementById('manual-item-middle');
  if (!midSel) return;
  midSel.innerHTML = '';

  // id で引く → 見つからなければ名前で引く（未変換の名前文字列にも対応）
  const midEntries = (ld.middles || []).map(entry => {
    const byId = (dataState.categoryDef || []).find(m => m.id === entry);
    if (byId) return byId;
    const byName = (dataState.categoryDef || []).find(m => m.middle === entry);
    return byName || null;
  }).filter(Boolean);

  const list = midEntries.length > 0 ? midEntries : (dataState.categoryDef || []);
  list.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.middle;
    opt.textContent = m.middle;
    midSel.appendChild(opt);
  });
  if (!midSel.innerHTML) midSel.innerHTML = '<option value="その他">その他</option>';
  onManualMiddleChange();
}

// 中カテゴリ変更 → 小カテゴリを更新
function onManualMiddleChange() {
  const middle = document.getElementById('manual-item-middle').value;
  const wrap = document.getElementById('manual-small-wrap');
  // ラベルを保持しつつselectだけ差し替え
  let label = wrap.querySelector('.small-cat-label');
  if (!label) {
    label = document.createElement('div');
    label.className = 'small-cat-label';
    label.style.cssText = 'font-size:11px;color:var(--text-dim);margin-bottom:3px;';
    label.textContent = '小カテゴリ';
    wrap.innerHTML = '';
    wrap.appendChild(label);
  } else {
    // labelより後の要素を削除
    while (label.nextSibling) wrap.removeChild(label.nextSibling);
  }
  const def = (dataState.categoryDef || []).find(m => m.middle === middle);
  const smalls = def ? def.small : ['その他'];
  const sel = document.createElement('select');
  sel.id = 'manual-item-small';
  sel.style.cssText = 'width:100%;background:var(--surface);border:1px solid var(--border);border-radius:6px;padding:10px 12px;color:var(--text);font-size:13px;font-family:inherit;outline:none;appearance:none;cursor:pointer;';
  smalls.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    sel.appendChild(opt);
  });
  wrap.appendChild(sel);
}
