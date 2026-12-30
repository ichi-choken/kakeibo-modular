// 商品カテゴリの編集画面（大カテゴリ・中カテゴリの割り当て）
import { dataState } from '../state.js';
import { _genMiddleId, midIdToName, saveCategoryDef, validateCategoryDef } from './category-def.js';
import { migrateLargeDefMiddlesToIds, saveLargeDef, validateLargeDef } from './large-def.js';
import { initLargeDragDrop, initMidCardDragDrop } from './large-editor-dnd.js';
import { createSmallTag, openAddSmallModal, openEditMiddleModal } from './small-editor.js';
import { initSmallDragDrop } from './small-editor-dnd.js';
import { escHtml } from '../core/html.js';
import { _handlingPopstate, _pushNavState, closeModal } from '../core/navigation.js';
import { refreshManualCategoryUI } from '../manual/manual-category.js';
import { _closeSettingsInner } from '../settings/settings-modal.js';

// ===== 大中カテゴリエディタ =====
let largeEditIndex = null; // null=新規, 数値=編集中index
let moveMiddleName = null; // 移動対象の中カテゴリ名
let moveMiddleFromLargeIdx = null; // 移動元の大カテゴリindex
// 大中エディタで展開中の中カテゴリ（midIdのSet）
const _largeEditorOpenSet = new Set();
// 大中エディタで展開中の大カテゴリ（largeNameのSet）。デフォルト閉じ
const _largeCardOpenSet = new Set();

export function openLargeEditorFromSettings() {
  _closeSettingsInner();
  openLargeEditor();
  _pushNavState('large-editor');
}

function openLargeEditor() {
  renderLargeEditorList();
  document.getElementById('large-editor-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';

  // 商品カテゴリ一括インポートイベント登録
  const allCatImport = document.getElementById('all-cat-import-file');
  allCatImport.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      // { largeDef, categoryDef } 形式チェック
      if (!data.largeDef || !data.categoryDef) {
        alert('JSONの形式が正しくありません：largeDef / categoryDef キーが必要です');
        allCatImport.value = ''; return;
      }
      const errL = validateLargeDef(data.largeDef);
      if (errL) { alert(`largeDef の形式が正しくありません：${errL}`); allCatImport.value = ''; return; }
      const errC = validateCategoryDef(data.categoryDef);
      if (errC) { alert(`categoryDef の形式が正しくありません：${errC}`); allCatImport.value = ''; return; }
      if (!confirm(`大カテゴリ ${data.largeDef.length}件・中小カテゴリ ${data.categoryDef.length}件で上書きします。よろしいですか？`)) {
        allCatImport.value = ''; return;
      }
      // categoryDef を先に適用（idを補完）
      dataState.categoryDef = data.categoryDef.map(m => ({ id: m.id || _genMiddleId(), ...m }));
      saveCategoryDef();
      // largeDef を適用
      dataState.largeDef = data.largeDef;
      migrateLargeDefMiddlesToIds(dataState.largeDef);
      // largeDef に存在しない中カテゴリIDを未分類に補完
      {
        const allIds = dataState.categoryDef.map(m => m.id);
        const registered = dataState.largeDef.flatMap(l => l.middles);
        const unregistered = allIds.filter(id => !registered.includes(id));
        if (unregistered.length > 0) {
          let unclassified = dataState.largeDef.find(l => l.large === '未分類');
          if (!unclassified) { unclassified = { large: '未分類', middles: [] }; dataState.largeDef.push(unclassified); }
          unclassified.middles.push(...unregistered);
        }
      }
      saveLargeDef();
      renderLargeEditorList();
      allCatImport.value = '';
      alert('商品カテゴリのインポートが完了しました。');
    } catch(e2) {
      alert(`読み込みエラー：${e2.message}`);
      allCatImport.value = '';
    }
  };
}

export function closeLargeEditor() {
  if (_handlingPopstate) { _closeLargeEditorInner(); return; }
  history.back();
}

export function _closeLargeEditorInner() {
  document.getElementById('large-editor-overlay').classList.remove('open');
  document.body.style.overflow = '';
  syncCategoryDefOrderFromLargeDef();
  // 追加タブのカテゴリUIを最新化。これがないとタブ切替まで編集内容が反映されない。
  refreshManualCategoryUI();
}

// 大中エディタが開いていれば再描画（中小側の変更後に呼ぶ）
export function syncRenderLargeEditor() {
  if (document.getElementById('large-editor-overlay').classList.contains('open')) {
    renderLargeEditorList();
  }
}

// 中小エディタが開いていれば再描画（大中側の変更後に呼ぶ）
// 中小エディタは廃止済み（大中エディタに統合）
function syncRenderCatEditor() { /* noop */ }

function syncCategoryDefOrderFromLargeDef() {
  if (!dataState.categoryDef || !dataState.largeDef) return;
  const seen = new Set();
  const orderedIds = [];
  for (const l of dataState.largeDef) {
    for (const id of (l.middles || [])) {
      if (!seen.has(id)) { seen.add(id); orderedIds.push(id); }
    }
  }
  const idToEntry = new Map(dataState.categoryDef.map(m => [m.id, m]));
  const reordered = orderedIds.map(id => idToEntry.get(id)).filter(Boolean);
  dataState.categoryDef.forEach(m => { if (!seen.has(m.id)) reordered.push(m); });
  dataState.categoryDef.length = 0;
  reordered.forEach(m => dataState.categoryDef.push(m));
  saveCategoryDef();
}

export function renderLargeEditorList() {
  const container = document.getElementById('large-editor-list');
  container.innerHTML = '';
  (dataState.largeDef || []).forEach((ld, lIdx) => {
    const isLargeOpen = _largeCardOpenSet.has(ld.large);

    const wrap = document.createElement('div');
    wrap.className = 'large-card';
    wrap.dataset.lidx = lIdx;
    wrap.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:10px;margin-bottom:10px;overflow:hidden;';

    // 大カテゴリヘッダー
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 12px;' + (isLargeOpen ? 'border-bottom:1px solid var(--border);' : '') + 'background:var(--surface2);cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;';

    const largeHandle = document.createElement('span');
    largeHandle.className = 'large-drag-handle';
    largeHandle.style.cssText = 'color:var(--text-dim);font-size:14px;cursor:grab;flex-shrink:0;padding:0 2px;touch-action:none;';
    largeHandle.textContent = '⠿';
    largeHandle.title = 'ドラッグで並び替え';

    const largeChevron = document.createElement('span');
    largeChevron.style.cssText = `font-size:11px;color:var(--text-dim);transition:transform 0.2s;transform:${isLargeOpen ? 'rotate(90deg)' : 'rotate(0deg)'};flex-shrink:0;`;
    largeChevron.textContent = '▶';

    const largeName = document.createElement('span');
    largeName.style.cssText = 'flex:1;font-size:14px;font-weight:700;';
    largeName.textContent = ld.large;

    const midCountSpan = document.createElement('span');
    midCountSpan.style.cssText = 'font-size:11px;color:var(--text-dim);flex-shrink:0;';
    midCountSpan.textContent = `中${(ld.middles||[]).length}件`;

    const editLargeBtn = document.createElement('button');
    editLargeBtn.onclick = (e) => { e.stopPropagation(); openEditLargeModal(lIdx); };
    editLargeBtn.style.cssText = 'background:none;border:1px solid var(--border);color:var(--text-dim);cursor:pointer;font-size:13px;padding:4px 8px;border-radius:6px;flex-shrink:0;';
    editLargeBtn.textContent = '✏️';

    const delLargeBtn = document.createElement('button');
    delLargeBtn.onclick = (e) => { e.stopPropagation(); deleteLargeCategory(lIdx); };
    delLargeBtn.style.cssText = 'background:none;border:1px solid var(--danger);color:var(--danger);cursor:pointer;font-size:13px;padding:4px 8px;border-radius:6px;flex-shrink:0;';
    delLargeBtn.textContent = '🗑';

    // ヘッダークリックで大カテゴリ開閉（ドラッグハンドル・ボタン以外）
    header.addEventListener('click', (e) => {
      if (e.target.closest('.large-drag-handle') || e.target.closest('button')) return;
      if (_largeCardOpenSet.has(ld.large)) _largeCardOpenSet.delete(ld.large);
      else _largeCardOpenSet.add(ld.large);
      renderLargeEditorList();
    });

    header.appendChild(largeHandle);
    header.appendChild(largeChevron);
    header.appendChild(largeName);
    header.appendChild(midCountSpan);
    header.appendChild(editLargeBtn);
    header.appendChild(delLargeBtn);
    wrap.appendChild(header);

    // 中カテゴリ一覧（大カテゴリが開いているときのみ表示）
    if (isLargeOpen) {
    const midSection = document.createElement('div');
    midSection.className = 'mid-section';
    midSection.style.cssText = 'padding:8px 12px;display:flex;flex-direction:column;gap:6px;';
    midSection.dataset.lidx = lIdx;

    (ld.middles || []).forEach(midId => {
      const midEntry = (dataState.categoryDef || []).find(m => m.id === midId);
      const midName = midEntry ? midEntry.middle : midId;
      const isOpen = _largeEditorOpenSet.has(midId);

      const midCard = document.createElement('div');
      midCard.className = 'mid-card';
      midCard.dataset.midid = midId;
      midCard.style.cssText = 'border:1px solid var(--border);border-radius:8px;overflow:hidden;';

      const midHeader = document.createElement('div');
      midHeader.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--surface2);user-select:none;-webkit-tap-highlight-color:transparent;';

      const midHandle = document.createElement('span');
      midHandle.className = 'mid-drag-handle';
      midHandle.style.cssText = 'color:var(--text-dim);font-size:13px;cursor:grab;flex-shrink:0;padding:0 2px;touch-action:none;';
      midHandle.textContent = '⠿';
      midHandle.title = 'ドラッグで並び替え';

      const chevron = document.createElement('span');
      chevron.style.cssText = `font-size:11px;color:var(--text-dim);transition:transform 0.2s;transform:${isOpen ? 'rotate(90deg)' : 'rotate(0deg)'};flex-shrink:0;cursor:pointer;`;
      chevron.textContent = '▶';

      const midNameSpan = document.createElement('span');
      midNameSpan.style.cssText = 'flex:1;font-size:13px;font-weight:700;cursor:pointer;';
      midNameSpan.textContent = midName;

      const smallCountSpan = document.createElement('span');
      smallCountSpan.style.cssText = 'font-size:11px;color:var(--text-dim);flex-shrink:0;';
      smallCountSpan.textContent = midEntry ? `小${midEntry.small.length}件` : '';

      const moveBtn = document.createElement('button');
      moveBtn.textContent = '↔';
      moveBtn.title = '大カテゴリ割り当て変更';
      moveBtn.style.cssText = 'background:none;border:1px solid var(--border);color:var(--text-dim);cursor:pointer;font-size:12px;padding:3px 7px;border-radius:6px;flex-shrink:0;';
      moveBtn.onclick = (e) => { e.stopPropagation(); openMoveMiddleModal(midId, lIdx); };

      const editMidBtn = document.createElement('button');
      editMidBtn.textContent = '✏️';
      editMidBtn.title = '名前を変更';
      editMidBtn.style.cssText = 'background:none;border:1px solid var(--border);color:var(--text-dim);cursor:pointer;font-size:12px;padding:3px 7px;border-radius:6px;flex-shrink:0;';
      const mIdxForEdit = dataState.categoryDef.findIndex(m => m.id === midId);
      editMidBtn.onclick = (e) => { e.stopPropagation(); openEditMiddleModal(mIdxForEdit); };

      const delMidBtn = document.createElement('button');
      delMidBtn.textContent = '🗑';
      delMidBtn.title = '削除';
      delMidBtn.style.cssText = 'background:none;border:1px solid var(--danger);color:var(--danger);cursor:pointer;font-size:12px;padding:3px 7px;border-radius:6px;flex-shrink:0;';
      delMidBtn.onclick = (e) => { e.stopPropagation(); deleteMiddleFromLarge(midId, lIdx); };

      // クリックで展開/折りたたみ（ハンドル以外）
      const toggleExpand = () => {
        if (_largeEditorOpenSet.has(midId)) _largeEditorOpenSet.delete(midId);
        else _largeEditorOpenSet.add(midId);
        renderLargeEditorList();
      };
      chevron.addEventListener('click', toggleExpand);
      midNameSpan.addEventListener('click', toggleExpand);
      smallCountSpan.addEventListener('click', toggleExpand);

      midHeader.appendChild(midHandle);
      midHeader.appendChild(chevron);
      midHeader.appendChild(midNameSpan);
      midHeader.appendChild(smallCountSpan);
      midHeader.appendChild(moveBtn);
      midHeader.appendChild(editMidBtn);
      midHeader.appendChild(delMidBtn);
      midCard.appendChild(midHeader);

      // 小カテゴリ一覧（展開時のみ）
      if (isOpen && midEntry) {
        const smallSection = document.createElement('div');
        smallSection.style.cssText = 'border-top:1px solid var(--border);';
        const smallList = document.createElement('div');
        smallList.style.cssText = 'padding:8px 10px;display:flex;flex-wrap:wrap;gap:6px;';
        const mIdx = dataState.categoryDef.findIndex(m => m.id === midId);
        midEntry.small.forEach((sm, sIdx) => smallList.appendChild(createSmallTag(sm, mIdx, sIdx)));
        const addSmBtn = document.createElement('button');
        addSmBtn.className = 'small-add-btn';
        addSmBtn.style.cssText = 'background:none;border:1px dashed var(--border);border-radius:20px;padding:4px 12px;font-size:12px;color:var(--text-dim);cursor:pointer;';
        addSmBtn.textContent = '＋ 小カテゴリ追加';
        addSmBtn.onclick = () => openAddSmallModal(mIdx);
        smallList.appendChild(addSmBtn);
        if (mIdx !== -1) initSmallDragDrop(smallList, mIdx);
        smallSection.appendChild(smallList);
        midCard.appendChild(smallSection);
      }

      midSection.appendChild(midCard);
    });

    if ((ld.middles || []).length === 0) {
      const empty = document.createElement('span');
      empty.style.cssText = 'font-size:12px;color:var(--text-dim);padding:4px 0;';
      empty.textContent = '中カテゴリなし';
      midSection.appendChild(empty);
    }

    const addMidBtn = document.createElement('button');
    addMidBtn.textContent = '＋ 中カテゴリ追加';
    addMidBtn.style.cssText = 'width:100%;background:none;border:1px dashed var(--border);border-radius:8px;padding:8px;font-size:12px;color:var(--text-dim);cursor:pointer;font-family:inherit;margin-top:2px;';
    addMidBtn.addEventListener('mouseenter', () => { addMidBtn.style.borderColor = 'var(--accent)'; addMidBtn.style.color = 'var(--accent)'; });
    addMidBtn.addEventListener('mouseleave', () => { addMidBtn.style.borderColor = 'var(--border)'; addMidBtn.style.color = 'var(--text-dim)'; });
    addMidBtn.onclick = () => openAddMiddleFromLargeModal(lIdx);
    midSection.appendChild(addMidBtn);

    wrap.appendChild(midSection);
    } // end if(isLargeOpen)
    container.appendChild(wrap);
  });

  // ドラッグ初期化
  initLargeDragDrop(container);
  container.querySelectorAll('.mid-section').forEach((sec) => {
    initMidCardDragDrop(sec, parseInt(sec.dataset.lidx));
  });
}

// 大カテゴリ追加モーダル
export function openAddLargeModal() {
  largeEditIndex = null;
  document.getElementById('add-large-title').textContent = '＋ 大カテゴリ追加';
  document.getElementById('add-large-input').value = '';
  document.getElementById('add-large-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-large-input').focus(), 50);
  _pushNavState('add-large-modal');
}

function openEditLargeModal(lIdx) {
  largeEditIndex = lIdx;
  document.getElementById('add-large-title').textContent = '✏️ 大カテゴリ編集';
  document.getElementById('add-large-input').value = dataState.largeDef[lIdx].large;
  document.getElementById('add-large-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-large-input').focus(), 50);
  _pushNavState('add-large-modal');
}

export function saveLargeCategory() {
  const name = document.getElementById('add-large-input').value.trim();
  if (!name) { alert('カテゴリ名を入力してください'); return; }
  if (largeEditIndex === null) {
    if (dataState.largeDef.some(l => l.large === name)) { alert('同じ名前の大カテゴリが既に存在します'); return; }
    dataState.largeDef.push({ large: name, middles: [] });
  } else {
    if (name !== dataState.largeDef[largeEditIndex].large && dataState.largeDef.some(l => l.large === name)) { alert('同じ名前の大カテゴリが既に存在します'); return; }
    dataState.largeDef[largeEditIndex].large = name;
  }
  saveLargeDef();
  renderLargeEditorList();
  closeModal('add-large-modal');
}

function deleteLargeCategory(lIdx) {
  const ld = dataState.largeDef[lIdx];
  if (ld.middles.length > 0) {
    if (!confirm(`「${ld.large}」を削除しますか？
割り当て中の中カテゴリ（${ld.middles.length}件）は「未分類」に移動します。`)) return;
    // 未分類に移動
    let unclassified = dataState.largeDef.find((l, i) => l.large === '未分類' && i !== lIdx);
    if (!unclassified) {
      unclassified = { large: '未分類', middles: [] };
      dataState.largeDef.push(unclassified);
    }
    unclassified.middles.push(...ld.middles);
  } else {
    if (!confirm(`「${ld.large}」を削除しますか？`)) return;
  }
  dataState.largeDef.splice(lIdx, 1);
  saveLargeDef();
  renderLargeEditorList();
}

// 中カテゴリ追加（大中エディタから）
function openAddMiddleFromLargeModal(defaultLargeIdx) {
  document.getElementById('add-middle-to-large-input').value = '';
  // 大カテゴリ選択肢を生成
  const sel = document.getElementById('add-middle-to-large-select');
  sel.innerHTML = (dataState.largeDef || []).map((l, i) => `<option value="${i}">${escHtml(l.large)}</option>`).join('');
  // 呼び出し元の大カテゴリを初期選択
  if (defaultLargeIdx !== undefined) sel.value = defaultLargeIdx;
  document.getElementById('add-middle-to-large-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-middle-to-large-input').focus(), 50);
  _pushNavState('add-middle-to-large-modal');
}

export function saveMiddleToLarge() {
  const name = document.getElementById('add-middle-to-large-input').value.trim();
  if (!name) { alert('中カテゴリ名を入力してください'); return; }
  if (dataState.categoryDef.some(m => m.middle === name)) { alert('同じ名前の中カテゴリが既に存在します'); return; }
  const lIdx = parseInt(document.getElementById('add-middle-to-large-select').value);
  // categoryDef に追加（idを付与）
  const newMid = { id: _genMiddleId(), middle: name, small: [] };
  dataState.categoryDef.push(newMid);
  saveCategoryDef();
  // largeDef の指定大カテゴリにidで追加
  dataState.largeDef[lIdx].middles.push(newMid.id);
  saveLargeDef();
  renderLargeEditorList();
  syncRenderCatEditor(); // 中小エディタが開いていれば同期
  closeModal('add-middle-to-large-modal');
}

// 中カテゴリの大カテゴリ割り当て変更（複数選択対応）
function openMoveMiddleModal(midId, fromLargeIdx) {
  moveMiddleName = midId;
  moveMiddleFromLargeIdx = fromLargeIdx;
  const midName = midIdToName(midId) || midId;
  document.getElementById('move-middle-name-label').textContent = `中カテゴリ：${midName}`;

  // 現在この中カテゴリが所属している大カテゴリのindexセット
  const currentLargeIdxs = new Set(
    (dataState.largeDef || []).reduce((acc, l, i) => {
      if (l.middles.includes(midId)) acc.push(i);
      return acc;
    }, [])
  );

  const container = document.getElementById('move-middle-checks');
  container.innerHTML = '';
  (dataState.largeDef || []).forEach((l, i) => {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid var(--border);cursor:pointer;font-size:14px;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = i;
    cb.checked = currentLargeIdxs.has(i);
    cb.style.cssText = 'width:16px;height:16px;accent-color:var(--accent);cursor:pointer;flex-shrink:0;';
    const span = document.createElement('span');
    span.textContent = l.large;
    label.appendChild(cb);
    label.appendChild(span);
    container.appendChild(label);
  });

  document.getElementById('move-middle-modal').classList.add('open');
  _pushNavState('move-middle-modal');
}

export function saveMoveMiddle() {
  const midId = moveMiddleName;
  const checks = document.querySelectorAll('#move-middle-checks input[type=checkbox]');
  const selectedIdxs = new Set([...checks].filter(cb => cb.checked).map(cb => parseInt(cb.value)));

  if (selectedIdxs.size === 0) {
    alert('少なくとも1つの大カテゴリを選択してください');
    return;
  }

  // 全大カテゴリに対して所属を更新
  (dataState.largeDef || []).forEach((l, i) => {
    const has = l.middles.includes(midId);
    if (selectedIdxs.has(i) && !has) {
      l.middles.push(midId);
    } else if (!selectedIdxs.has(i) && has) {
      l.middles = l.middles.filter(id => id !== midId);
    }
  });

  saveLargeDef();
  renderLargeEditorList();
  closeModal('move-middle-modal');
}

// 大中エディタから中カテゴリを削除（categoryDefからも削除）
function deleteMiddleFromLarge(midId, lIdx) {
  const midName = midIdToName(midId) || midId;
  if (!confirm(`「${midName}」を削除しますか？\n中小カテゴリ定義からも削除され、小カテゴリもすべて失われます。`)) return;
  // largeDef から削除（id）
  const list = dataState.largeDef[lIdx].middles;
  const i = list.indexOf(midId);
  if (i !== -1) list.splice(i, 1);
  saveLargeDef();
  // categoryDef から削除（id）
  const ci = dataState.categoryDef.findIndex(m => m.id === midId);
  if (ci !== -1) dataState.categoryDef.splice(ci, 1);
  saveCategoryDef();
  renderLargeEditorList();
  syncRenderCatEditor(); // 中小エディタが開いていれば同期
}
