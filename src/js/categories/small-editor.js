// 中・小カテゴリの編集
import { dataState, dialogState } from '../state.js';
import { _genMiddleId, saveCategoryDef } from './category-def.js';
import { syncLargeDefOnMiddleAdd, syncLargeDefOnMiddleDelete } from './large-def.js';
import { syncRenderLargeEditor } from './large-editor.js';
import { initSmallDragDrop } from './small-editor-dnd.js';
import { escHtml } from '../core/html.js';
import { _pushNavState, closeModal, openModal } from '../core/navigation.js';
import { loadStats } from '../stats/stats-view.js';

// ===== カテゴリ編集 アコーディオン対応 =====
// 展開中の中カテゴリindexを管理（Set で複数展開も可能、初期は全閉）
let _catEditorOpenSet = new Set();

export function renderCatEditorList() {
  const container = document.getElementById('cat-editor-list');
  // 中小エディタは大中エディタに統合済みで #cat-editor-list は存在しない。
  // ここで例外になると、呼び出し元（小カテゴリ追加・中カテゴリ編集・並び替えなど）の
  // 後続処理（大中エディタの再描画・モーダルを閉じる）が止まるため、要素がなければ何もしない
  if (!container) return;
  container.innerHTML = '';
  (dataState.categoryDef || []).forEach((mid, mIdx) => {
    const isOpen = _catEditorOpenSet.has(mIdx);

    const wrap = document.createElement('div');
    wrap.className = 'middle-card';
    wrap.dataset.midx = mIdx;
    wrap.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:10px;margin-bottom:10px;overflow:hidden;';

    // ── 中カテゴリヘッダー（タップで展開/折りたたみ） ──
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--surface2);cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;';
    header.setAttribute('role', 'button');
    header.setAttribute('aria-expanded', isOpen ? 'true' : 'false');

    // 展開アイコン
    const chevron = document.createElement('span');
    chevron.className = 'cat-chevron';
    chevron.style.cssText = `font-size:12px;color:var(--text-dim);transition:transform 0.2s;transform:${isOpen ? 'rotate(90deg)' : 'rotate(0deg)'};flex-shrink:0;`;
    chevron.textContent = '▶';

    const nameSpan = document.createElement('span');
    nameSpan.style.cssText = 'flex:1;font-size:14px;font-weight:700;';
    nameSpan.textContent = mid.middle;

    const countSpan = document.createElement('span');
    countSpan.style.cssText = 'font-size:11px;color:var(--text-dim);flex-shrink:0;';
    countSpan.textContent = `小${mid.small.length}件`;

    const editBtn = document.createElement('button');
    editBtn.style.cssText = 'background:none;border:1px solid var(--border);color:var(--text-dim);cursor:pointer;font-size:13px;padding:4px 8px;border-radius:6px;flex-shrink:0;';
    editBtn.textContent = '✏️';
    editBtn.title = '中カテゴリを編集';
    editBtn.onclick = (e) => { e.stopPropagation(); openEditMiddleModal(mIdx); };

    const delBtn = document.createElement('button');
    delBtn.style.cssText = 'background:none;border:1px solid var(--danger);color:var(--danger);cursor:pointer;font-size:13px;padding:4px 8px;border-radius:6px;flex-shrink:0;';
    delBtn.textContent = '🗑';
    delBtn.title = '中カテゴリを削除';
    delBtn.onclick = (e) => { e.stopPropagation(); deleteMiddleCategory(mIdx); };

    header.appendChild(chevron);
    header.appendChild(nameSpan);
    header.appendChild(countSpan);
    header.appendChild(editBtn);
    header.appendChild(delBtn);

    // ヘッダークリックで開閉
    header.addEventListener('click', () => {
      if (_catEditorOpenSet.has(mIdx)) {
        _catEditorOpenSet.delete(mIdx);
      } else {
        _catEditorOpenSet.add(mIdx);
      }
      renderCatEditorList();
    });

    wrap.appendChild(header);

    // ── 小カテゴリ一覧（展開時のみ表示） ──
    if (isOpen) {
      const smallSection = document.createElement('div');
      smallSection.style.cssText = 'border-top:1px solid var(--border);';

      const smallList = document.createElement('div');
      smallList.style.cssText = 'padding:8px 12px;display:flex;flex-wrap:wrap;gap:6px;';
      smallList.dataset.midx = mIdx;

      mid.small.forEach((sm, sIdx) => {
        smallList.appendChild(createSmallTag(sm, mIdx, sIdx));
      });

      // 小カテゴリ追加ボタン
      const addSmBtn = document.createElement('button');
      addSmBtn.className = 'small-add-btn';
      addSmBtn.style.cssText = 'background:none;border:1px dashed var(--border);border-radius:20px;padding:4px 12px;font-size:12px;color:var(--text-dim);cursor:pointer;';
      addSmBtn.textContent = '＋ 小カテゴリ追加';
      addSmBtn.onclick = () => openAddSmallModal(mIdx);
      smallList.appendChild(addSmBtn);

      initSmallDragDrop(smallList, mIdx);

      smallSection.appendChild(smallList);
      wrap.appendChild(smallSection);
    }

    container.appendChild(wrap);
  });

  // ＋ 中カテゴリ追加ボタン（リスト末尾）
  const addMidBtn = document.createElement('button');
  addMidBtn.style.cssText = 'width:100%;padding:10px;background:none;border:1px dashed var(--border);border-radius:10px;color:var(--text-dim);font-size:13px;cursor:pointer;margin-top:4px;font-family:inherit;';
  addMidBtn.textContent = '＋ 中カテゴリを追加';
  addMidBtn.onclick = () => openAddMiddleModal();
  container.appendChild(addMidBtn);
}

export function createSmallTag(sm, mIdx, sIdx) {
  const tag = document.createElement('div');
  tag.className = 'small-tag';
  tag.draggable = true;
  tag.dataset.sidx = sIdx;
  tag.style.cssText = 'display:inline-flex;align-items:center;gap:4px;background:var(--surface2);border:1px solid var(--border);border-radius:20px;padding:4px 10px;font-size:12px;user-select:none;';
  tag.innerHTML = `
    <span class="drag-handle" style="color:var(--text-dim);font-size:11px;margin-right:2px;cursor:grab;touch-action:none;">⠿</span>
    <span>${escHtml(sm)}</span>
    <button onclick="openEditSmallModal(${mIdx},${sIdx})" style="background:none;border:none;color:var(--text-dim);cursor:pointer;font-size:11px;padding:0 2px;" title="編集">✏️</button>
    <button onclick="deleteSmallCategory(${mIdx},${sIdx})" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:11px;padding:0 2px;" title="削除">✕</button>
  `;
  return tag;
}

// 中カテゴリ追加モーダル
function openAddMiddleModal() {
  dialogState.catEditMiddleIndex = null;
  document.getElementById('add-middle-title').textContent = '＋ 中カテゴリ追加';
  document.getElementById('add-middle-input').value = '';
  document.getElementById('add-middle-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-middle-input').focus(), 50);
  _pushNavState('add-middle-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

// 中カテゴリ編集モーダル
export function openEditMiddleModal(mIdx) {
  dialogState.catEditMiddleIndex = mIdx;
  document.getElementById('add-middle-title').textContent = '✏️ 中カテゴリ編集';
  document.getElementById('add-middle-input').value = dataState.categoryDef[mIdx].middle;
  document.getElementById('add-middle-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-middle-input').focus(), 50);
  _pushNavState('add-middle-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export function saveMiddleCategory() {
  const name = document.getElementById('add-middle-input').value.trim();
  if (!name) { alert('カテゴリ名を入力してください'); return; }

  if (dialogState.catEditMiddleIndex === null) {
    // 新規追加（idを付与）
    if (dataState.categoryDef.some(m => m.middle === name)) { alert('同じ名前の中カテゴリが既に存在します'); return; }
    const newMid = { id: _genMiddleId(), middle: name, small: [] };
    dataState.categoryDef.push(newMid);
    syncLargeDefOnMiddleAdd(newMid.id); // largeDef 同期（id）
  } else {
    // 編集：名前のみ変更。idはそのままなのでlargeDef同期不要
    const oldName = dataState.categoryDef[dialogState.catEditMiddleIndex].middle;
    if (name !== oldName && dataState.categoryDef.some(m => m.middle === name)) { alert('同じ名前の中カテゴリが既に存在します'); return; }
    dataState.categoryDef[dialogState.catEditMiddleIndex].middle = name;
    // idで管理するためlargeDef側は変更不要
  }
  saveCategoryDef();
  renderCatEditorList();
  syncRenderLargeEditor(); // 大中エディタが開いていれば同期
  // 集計タブが表示中なら名前変更をグラフに即時反映
  if (document.getElementById('tab-stats').classList.contains('active')) {
    loadStats();
  }
  closeModal('add-middle-modal');
}

function deleteMiddleCategory(mIdx) {
  const entry = dataState.categoryDef[mIdx];
  if (!confirm(`「${entry.middle}」を削除しますか？\n小カテゴリもすべて削除されます。`)) return;
  const midId = entry.id;
  dataState.categoryDef.splice(mIdx, 1);
  syncLargeDefOnMiddleDelete(midId); // largeDef 同期（id）
  saveCategoryDef();
  renderCatEditorList();
  syncRenderLargeEditor(); // 大中エディタが開いていれば同期
}

// 小カテゴリ追加モーダル
export function openAddSmallModal(mIdx) {
  dialogState.catEditSmallMiddleIndex = mIdx;
  dialogState.catEditSmallIndex = null;
  document.getElementById('add-small-title').textContent = '\uff0b 小カテゴリ追加';
  document.getElementById('add-small-parent-label').textContent = `中カテゴリ：${dataState.categoryDef[mIdx].middle}`;
  document.getElementById('add-small-input').value = '';
  openModal('add-small-modal');
  setTimeout(() => document.getElementById('add-small-input').focus(), 50);
  _pushNavState('add-small-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

// 小カテゴリ編集モーダル
export function openEditSmallModal(mIdx, sIdx) {
  dialogState.catEditSmallMiddleIndex = mIdx;
  dialogState.catEditSmallIndex = sIdx;
  document.getElementById('add-small-title').textContent = '\u270f\ufe0f 小カテゴリ編集';
  document.getElementById('add-small-parent-label').textContent = `中カテゴリ：${dataState.categoryDef[mIdx].middle}`;
  document.getElementById('add-small-input').value = dataState.categoryDef[mIdx].small[sIdx];
  openModal('add-small-modal');
  setTimeout(() => document.getElementById('add-small-input').focus(), 50);
  _pushNavState('add-small-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export function saveSmallCategory() {
  const name = document.getElementById('add-small-input').value.trim();
  if (!name) { alert('カテゴリ名を入力してください'); return; }
  const mIdx = dialogState.catEditSmallMiddleIndex;

  if (dialogState.catEditSmallIndex === null) {
    // 新規追加
    dataState.categoryDef[mIdx].small.push(name);
  } else {
    // 編集
    dataState.categoryDef[mIdx].small[dialogState.catEditSmallIndex] = name;
  }
  saveCategoryDef();
  renderCatEditorList();
  syncRenderLargeEditor();
  closeModal('add-small-modal');
}

export function deleteSmallCategory(mIdx, sIdx) {
  const name = dataState.categoryDef[mIdx].small[sIdx];
  if (!confirm(`「${name}」を削除しますか？`)) return;
  dataState.categoryDef[mIdx].small.splice(sIdx, 1);
  saveCategoryDef();
  renderCatEditorList();
  syncRenderLargeEditor();
}
