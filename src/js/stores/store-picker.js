// 店舗名の選択欄（手入力とレシート編集で共用）
import { _showStoreAddMsg, addStoreFromSearch } from './store-add.js';
import { loadStoreDefFromStorage } from './store-def.js';

// ===== 店舗名の選択UI（追加タブの手入力・レシート情報の編集で共用） =====
// key: 'manual'（追加タブ）| 'edit'（レシート情報を編集）
//   要素IDは `${prefix}-select-wrap` `${prefix}-search-input` などで、prefix 以外の作りは同じ
const _STORE_PICKERS = {
  manual: { prefix: 'store',      textId: 'manual-store-text', msgId: 'store-add-msg',      hiddenId: 'manual-store' },
  edit:   { prefix: 'edit-store', textId: 'edit-store-text',   msgId: 'edit-store-add-msg', hiddenId: null },
};
// mode: 'select' | 'input'（追加）、selected: 今の入力欄の確定値、committed: 最後に確定した店名
const _storePickerState = {
  manual: { mode: 'select', selected: '', committed: '' },
  edit:   { mode: 'select', selected: '', committed: '' },
};
export function _spCfg(key) { return _STORE_PICKERS[key] || _STORE_PICKERS.manual; }
export function _spSt(key)  { return _storePickerState[key] || _storePickerState.manual; }
export function _spEl(key, part) { return document.getElementById(`${_spCfg(key).prefix}-${part}`); }

// 追加タブの hidden（manual-store）に今の店名を同期する（edit には hidden がない）
function _spSyncHidden(key) {
  const cfg = _spCfg(key);
  if (!cfg.hiddenId) return;
  const st = _spSt(key);
  let v = st.selected;
  if (st.mode !== 'select') {
    const t = document.getElementById(cfg.textId);
    v = t ? t.value.trim() : '';
  }
  document.getElementById(cfg.hiddenId).value = v || '手入力';
}

// 店名を指定して初期化する（編集モーダルを開くときなど）。一覧にない店名（支店名つき等）もそのまま選択済みにする
export function initStorePicker(key, name) {
  const st = _spSt(key);
  st.selected = st.committed = name || '';
  const input = _spEl(key, 'search-input');
  if (input) input.value = st.selected;
  const txt = document.getElementById(_spCfg(key).textId);
  if (txt) txt.value = '';
  closeStoreDropdown(key);
  setStoreMode('select', key);
}

export function setStoreMode(mode, key = 'manual') {
  const st = _spSt(key);
  st.mode = mode;
  const accentTextColor = document.body.classList.contains('theme-light') ? '#fff' : '#111';
  const isSelect = mode === 'select';
  _spEl(key, 'select-wrap').style.display = isSelect ? 'block' : 'none';
  _spEl(key, 'input-wrap').style.display = isSelect ? 'none' : 'block';
  const selBtn = _spEl(key, 'mode-select-btn');
  const inpBtn = _spEl(key, 'mode-input-btn');
  if (selBtn) {
    selBtn.style.background    = isSelect ? 'var(--accent)' : 'var(--surface2)';
    selBtn.style.color         = isSelect ? accentTextColor : 'var(--text-dim)';
    selBtn.style.borderColor   = isSelect ? 'var(--accent)' : 'var(--border)';
    selBtn.style.fontWeight    = isSelect ? '700' : '400';
  }
  if (inpBtn) {
    inpBtn.style.background    = isSelect ? 'var(--surface2)' : 'var(--accent)';
    inpBtn.style.color         = isSelect ? 'var(--text-dim)' : accentTextColor;
    inpBtn.style.borderColor   = isSelect ? 'var(--border)' : 'var(--accent)';
    inpBtn.style.fontWeight    = isSelect ? '400' : '700';
  }
  _showStoreAddMsg('', false, key);
  _spSyncHidden(key);
}

// 文字の揺れ（ひらがな/カタカナ・全角/半角・大小文字・空白）を吸収して比較する
export function _normStoreText(t) {
  return String(t || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s・\-ー－]/g, '');
}

// 一覧の位置を決める。スマホでキーボードが出ている間は visualViewport の高さで判定する
function _positionStoreList(key = 'manual') {
  const list = _spEl(key, 'select-list');
  const trigger = list && list.previousElementSibling;
  if (!list || !trigger) return;
  const rect = trigger.getBoundingClientRect();
  const vv = window.visualViewport;
  const viewH = vv ? vv.height + vv.offsetTop : window.innerHeight;
  const spaceBelow = viewH - rect.bottom;
  const spaceAbove = rect.top - (vv ? vv.offsetTop : 0);
  const maxH = Math.max(120, Math.min(220, Math.max(spaceBelow, spaceAbove) - 12));
  list.style.maxHeight = maxH + 'px';
  if (spaceBelow < maxH && spaceAbove > spaceBelow) {
    list.style.top = 'auto'; list.style.bottom = '100%';
    list.style.marginTop = '0'; list.style.marginBottom = '4px';
  } else {
    list.style.top = '100%'; list.style.bottom = 'auto';
    list.style.marginTop = '4px'; list.style.marginBottom = '0';
  }
}

export function openStoreDropdown(key = 'manual') {
  const list = _spEl(key, 'select-list');
  const input = _spEl(key, 'search-input');
  // 確定済みの店名が入っているときは全件を出す（打ち始めたら絞り込む）
  const q = (input && input.value.trim() !== _spSt(key).selected) ? input.value : '';
  rebuildStoreDropdown(q, key);
  _positionStoreList(key);
  list.style.display = 'block';
  _spEl(key, 'select-arrow').textContent = '▲';
  // スマホでキーボードが出た後に位置を取り直す
  setTimeout(() => _positionStoreList(key), 350);
}

export function closeStoreDropdown(key = 'manual') {
  const list = _spEl(key, 'select-list');
  if (list) list.style.display = 'none';
  const arrow = _spEl(key, 'select-arrow');
  if (arrow) arrow.textContent = '▼';
}

export function toggleStoreDropdown(key = 'manual') {
  const list = _spEl(key, 'select-list');
  const isHidden = list.style.display === 'none' || list.style.display === '';
  if (isHidden) {
    openStoreDropdown(key);
    const input = _spEl(key, 'search-input');
    if (input) input.focus();
  } else {
    closeStoreDropdown(key);
  }
}

export function onStoreSearchInput(key = 'manual') {
  const input = _spEl(key, 'search-input');
  const q = input.value;
  const st = _spSt(key);
  // 入力が確定済みの店名から変わったら未確定に戻す（登録済み店名と完全一致なら自動で確定）
  const exact = loadStoreDefFromStorage().find(s => _normStoreText(s.name) === _normStoreText(q) && q.trim());
  st.selected = exact ? exact.name : '';
  _spSyncHidden(key);
  rebuildStoreDropdown(q, key);
  _positionStoreList(key);
  _spEl(key, 'select-list').style.display = 'block';
  _spEl(key, 'select-arrow').textContent = '▲';
}

export function onStoreSearchKeydown(e, key = 'manual') {
  const list = _spEl(key, 'select-list');
  const opts = [...list.querySelectorAll('.store-select-opt')];
  if (e.key === 'Escape') {
    // 一覧が開いていれば一覧だけ閉じる（編集モーダルごと閉じないようにする）
    if (list.style.display !== 'none') { e.stopPropagation(); closeStoreDropdown(key); }
    return;
  }
  // 一覧にない名前で候補も1件もないときに限り、Enter で「追加しますか？」を確認して追加する
  if (!opts.length) {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      addStoreFromSearch(key);
    }
    return;
  }
  let cur = opts.findIndex(el => el.classList.contains('kbd-focus'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (list.style.display === 'none') openStoreDropdown(key);
    cur = e.key === 'ArrowDown' ? Math.min(opts.length - 1, cur + 1) : Math.max(0, cur - 1);
    opts.forEach((el, i) => el.classList.toggle('kbd-focus', i === cur));
    opts[cur].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    // IME変換確定の Enter では選ばない
    if (e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    const pick = opts[cur >= 0 ? cur : 0];
    if (pick) chooseStore(pick.dataset.name, key);
    e.target.blur();
  }
}

export function onStoreSearchBlur(key = 'manual') {
  // 候補タップ（click）より先に blur が来るので、少し待ってから後始末する
  setTimeout(() => {
    const input = _spEl(key, 'search-input');
    if (document.activeElement === input) return;
    closeStoreDropdown(key);
    const st = _spSt(key);
    if (!input) return;
    if (!input.value.trim()) {
      // 空にしたら未選択にする
      st.selected = st.committed = '';
    } else if (input.value !== st.selected || !st.selected) {
      // 候補から選ばれなかった入力は、最後に確定していた店名に戻す
      st.selected = st.committed;
    }
    input.value = st.selected;
    _spSyncHidden(key);
  }, 200);
}

export function chooseStore(name, key = 'manual') {
  const st = _spSt(key);
  st.selected = st.committed = name;
  const input = _spEl(key, 'search-input');
  if (input) input.value = name;
  closeStoreDropdown(key);
  _spSyncHidden(key);
  const list = _spEl(key, 'select-list');
  if (list) list.querySelectorAll('.store-select-opt').forEach(el => {
    el.classList.toggle('active', el.dataset.name === name);
  });
}

export function rebuildStoreDropdown(query, key = 'manual') {
  const list = _spEl(key, 'select-list');
  if (!list) return;
  const stores = loadStoreDefFromStorage();
  list.innerHTML = '';
  const msg = text => {
    const div = document.createElement('div');
    div.style.cssText = 'padding:10px 12px;font-size:13px;color:var(--text-dim);';
    div.textContent = text;
    list.appendChild(div);
  };
  if (stores.length === 0) { msg(query && query.trim() ? `Enter か「追加」で「${query.trim()}」を新しい店舗として追加` : '登録済み店舗がありません（店名を入力して「追加」）'); return; }

  const q = _normStoreText(query);
  let hits = stores;
  if (q) {
    hits = stores
      .map(s => ({ s, n: _normStoreText(s.name), al: (s.aliases || []).map(_normStoreText) }))
      .filter(x => x.n.includes(q) || x.al.some(a => a.includes(q)))
      .sort((a, b) => (a.n.startsWith(q) ? 0 : 1) - (b.n.startsWith(q) ? 0 : 1))
      .map(x => x.s);
  }
  if (hits.length === 0) { msg(`該当する店舗がありません（Enter か「追加」で「${query.trim()}」を新しい店舗として追加）`); return; }

  const selected = _spSt(key).selected;
  hits.forEach(s => {
    const div = document.createElement('div');
    div.className = 'manual-cat-opt store-select-opt' + (s.name === selected ? ' active' : '');
    div.dataset.name = s.name;
    div.textContent = s.name;
    // スマホでタップ時に入力欄の blur で一覧が先に消えないようにする
    div.addEventListener('mousedown', e => e.preventDefault());
    div.onclick = () => chooseStore(s.name, key);
    list.appendChild(div);
  });
}

// 一覧の外をタップしたら閉じる
export function initStorePickerOutsideClose() {
  document.addEventListener('pointerdown', e => {
    Object.keys(_STORE_PICKERS).forEach(key => {
      const wrap = _spEl(key, 'select-wrap');
      const list = _spEl(key, 'select-list');
      if (!wrap || !list || list.style.display === 'none') return;
      if (!wrap.contains(e.target)) closeStoreDropdown(key);
    });
  });
}
