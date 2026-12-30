// 小カテゴリのドラッグ＆ドロップ並べ替え
import { dataState } from '../state.js';
import { saveCategoryDef } from './category-def.js';
import { syncRenderLargeEditor } from './large-editor.js';
import { renderCatEditorList } from './small-editor.js';
import { createDragAutoScroll } from '../ui/drag-auto-scroll.js';

export function initSmallDragDrop(listEl, mIdx) {
  let dragging = null;       // ドラッグ中のタグ要素
  let ghost = null;          // 半透明クローン
  let offsetX = 0, offsetY = 0;
  let lastTarget = null;
  const autoScroll = createDragAutoScroll({ isDragging: () => !!dragging, onScroll: (x, y) => { if (dragging && ghost) updateDropIndicator(getTagUnder(x, y, listEl)); } });

  // ---- MOUSE ----
  listEl.addEventListener('mousedown', e => {
    // ドラッグハンドル（⠿）のみでドラッグ開始
    const handle = e.target.closest('.drag-handle');
    if (!handle) return;
    const tag = handle.closest('.small-tag');
    if (!tag) return;
    startDrag(tag, e.clientX, e.clientY);
    e.preventDefault();
  });

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);

  function onMouseMove(e) {
    if (!dragging) return;
    moveGhost(e.clientX, e.clientY);
    autoScroll.move(e.clientX, e.clientY);
    const target = getTagUnder(e.clientX, e.clientY, listEl);
    updateDropIndicator(target);
  }
  function onMouseUp(e) {
    if (!dragging) return;
    drop(e.clientX, e.clientY, listEl, mIdx);
  }

  // ---- TOUCH ----
  listEl.addEventListener('touchstart', e => {
    // ドラッグハンドル（⠿）のみでドラッグ開始
    const handle = e.target.closest('.drag-handle');
    if (!handle) return;
    const tag = handle.closest('.small-tag');
    if (!tag) return;
    const t = e.touches[0];
    startDrag(tag, t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  // touchmove: ドラッグ中のみ document レベルでスクロールを止める
  function onTouchMoveSmall(e) {
    if (!dragging) return;
    const t = e.touches[0];
    moveGhost(t.clientX, t.clientY);
    autoScroll.move(t.clientX, t.clientY);
    const target = getTagUnder(t.clientX, t.clientY, listEl);
    updateDropIndicator(target);
    e.preventDefault();
  }
  document.addEventListener('touchmove', onTouchMoveSmall, { passive: false });

  listEl.addEventListener('touchend', e => {
    if (!dragging) return;
    const t = e.changedTouches[0];
    drop(t.clientX, t.clientY, listEl, mIdx);
  });

  // ---- 共通 ----
  function startDrag(tag, cx, cy) {
    dragging = tag;
    const rect = tag.getBoundingClientRect();
    offsetX = cx - rect.left;
    offsetY = cy - rect.top;

    // ゴースト作成
    ghost = tag.cloneNode(true);
    ghost.style.cssText += ';position:fixed;pointer-events:none;opacity:0.75;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,0.5);transition:none;';
    ghost.style.width = rect.width + 'px';
    document.body.appendChild(ghost);
    moveGhost(cx, cy);
    autoScroll.start(tag, cx, cy);

    // 元タグを薄く
    tag.style.opacity = '0.35';
    tag.style.border = '1px dashed var(--accent)';
  }

  function moveGhost(cx, cy) {
    ghost.style.left = (cx - offsetX) + 'px';
    ghost.style.top  = (cy - offsetY) + 'px';
  }

  function getTagUnder(cx, cy, list) {
    const tags = [...list.querySelectorAll('.small-tag')].filter(t => t !== dragging);
    for (const t of tags) {
      const r = t.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return t;
    }
    return null;
  }

  function updateDropIndicator(target) {
    // 前回のインジケータをリセット
    if (lastTarget && lastTarget !== target) {
      lastTarget.style.borderLeft = '';
      lastTarget.style.borderRight = '';
    }
    lastTarget = target;
    if (!target) return;
    const r = target.getBoundingClientRect();
    // ゴーストの中心X で左右判定
    const ghostCx = parseFloat(ghost.style.left) + ghost.offsetWidth / 2;
    if (ghostCx < r.left + r.width / 2) {
      target.style.borderLeft = '2px solid var(--accent)';
      target.style.borderRight = '';
    } else {
      target.style.borderRight = '2px solid var(--accent)';
      target.style.borderLeft = '';
    }
  }

  function drop(cx, cy, list, midxLocal) {
    autoScroll.stop();
    // クリーンアップ
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) {
      lastTarget.style.borderLeft = '';
      lastTarget.style.borderRight = '';
      lastTarget = null;
    }
    dragging.style.opacity = '';
    dragging.style.border = '';

    const target = getTagUnder(cx, cy, list);
    if (target && target !== dragging) {
      const tags = [...list.querySelectorAll('.small-tag')];
      const fromIdx = tags.indexOf(dragging);
      const toIdx   = tags.indexOf(target);

      // 左右どちら寄りか
      const r = target.getBoundingClientRect();
      const insertBefore = cx < r.left + r.width / 2;

      // categoryDef 配列を更新
      const arr = dataState.categoryDef[midxLocal].small;
      const [moved] = arr.splice(fromIdx, 1);
      const newTo = insertBefore ? toIdx - (fromIdx < toIdx ? 1 : 0) : toIdx - (fromIdx < toIdx ? 1 : 0) + 1;
      arr.splice(Math.max(0, newTo), 0, moved);

      saveCategoryDef();
      renderCatEditorList();
      syncRenderLargeEditor();
    }

    dragging = null;
  }
}
