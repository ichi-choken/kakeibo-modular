// 収入カテゴリのドラッグ＆ドロップ並べ替え
import { loadIncomeCategories, saveIncomeCategories } from './income-categories.js';
import { renderIncomeCatList } from './income-editor.js';
import { createDragAutoScroll } from '../ui/drag-auto-scroll.js';

// ===== 収入カテゴリ 縦並びドラッグ＆ドロップ（大カテゴリ編集と同じ操作。PC mouse + スマホ touch） =====
export function initIncomeCatDragDrop(container) {
  // 一覧の要素は再描画しても同じなので、イベント登録は最初の1回だけ（重複登録で何度も並び替えが走るのを防ぐ）
  if (container._incomeDnDInit) return;
  container._incomeDnDInit = true;
  let dragging = null, ghost = null, offsetX = 0, offsetY = 0, lastTarget = null, didMove = false;
  const autoScroll = createDragAutoScroll({ isDragging: () => !!dragging, onScroll: (x, y) => { if (dragging && ghost) updateIndicator(getRowUnder(x, y)); } });

  function getRows() { return [...container.querySelectorAll('.income-cat-row')]; }

  function getRowUnder(cx, cy) {
    return getRows().filter(c => c !== dragging).find(c => {
      const r = c.getBoundingClientRect();
      return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }) || null;
  }

  function startDrag(row, cx, cy) {
    dragging = row;
    didMove = false;
    const rect = row.getBoundingClientRect();
    offsetX = cx - rect.left; offsetY = cy - rect.top;
    ghost = row.cloneNode(true);
    ghost.style.cssText += ';position:fixed;pointer-events:none;opacity:0.8;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.5);transition:none;border-radius:8px;width:' + rect.width + 'px;';
    document.body.appendChild(ghost);
    moveGhost(cx, cy);
    autoScroll.start(row, cx, cy);
    row.style.opacity = '0.35';
    row.style.outline = '2px dashed var(--accent)';
  }

  function moveGhost(cx, cy) {
    ghost.style.left = (cx - offsetX) + 'px';
    ghost.style.top  = (cy - offsetY) + 'px';
  }

  // 移動中の行の中心が、相手の行の上半分なら前、下半分なら後ろに入れる
  function insertBeforeTarget(target) {
    const r = target.getBoundingClientRect();
    const ghostCy = parseFloat(ghost.style.top) + ghost.offsetHeight / 2;
    return ghostCy < r.top + r.height / 2;
  }

  function updateIndicator(target) {
    if (lastTarget && lastTarget !== target) {
      lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = '1px solid var(--border)';
    }
    lastTarget = target;
    if (!target) return;
    if (insertBeforeTarget(target)) {
      target.style.borderTop = '3px solid var(--accent)'; target.style.borderBottom = '1px solid var(--border)';
    } else {
      target.style.borderBottom = '3px solid var(--accent)'; target.style.borderTop = '';
    }
  }

  function drop(cx, cy) {
    autoScroll.stop();
    const target = getRowUnder(cx, cy);
    const before = (target && ghost) ? insertBeforeTarget(target) : false;
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) { lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = '1px solid var(--border)'; lastTarget = null; }
    if (dragging) { dragging.style.opacity = ''; dragging.style.outline = ''; }
    if (didMove && target && target !== dragging) {
      const list = loadIncomeCategories();
      const fromIdx = Number(dragging.dataset.idx);
      const toIdx   = Number(target.dataset.idx);
      if (list[fromIdx] !== undefined && list[toIdx] !== undefined) {
        const [moved] = list.splice(fromIdx, 1);
        let newTo = toIdx - (fromIdx < toIdx ? 1 : 0) + (before ? 0 : 1);
        list.splice(Math.max(0, Math.min(list.length, newTo)), 0, moved);
        saveIncomeCategories(list);
        renderIncomeCatList();
      }
    }
    dragging = null;
  }

  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    didMove = true;
    moveGhost(e.clientX, e.clientY);
    autoScroll.move(e.clientX, e.clientY);
    updateIndicator(getRowUnder(e.clientX, e.clientY));
  });
  document.addEventListener('mouseup', e => { if (dragging) drop(e.clientX, e.clientY); });

  container.addEventListener('mousedown', e => {
    const handle = e.target.closest('.income-cat-drag-handle');
    if (!handle) return;
    const row = handle.closest('.income-cat-row');
    if (!row) return;
    startDrag(row, e.clientX, e.clientY);
    e.preventDefault();
  });

  container.addEventListener('touchstart', e => {
    const handle = e.target.closest('.income-cat-drag-handle');
    if (!handle) return;
    const row = handle.closest('.income-cat-row');
    if (!row) return;
    const t = e.touches[0];
    startDrag(row, t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  // ドラッグ中だけスクロールを止める
  document.addEventListener('touchmove', e => {
    if (!dragging) return;
    didMove = true;
    const t = e.touches[0];
    moveGhost(t.clientX, t.clientY);
    autoScroll.move(t.clientX, t.clientY);
    updateIndicator(getRowUnder(t.clientX, t.clientY));
    e.preventDefault();
  }, { passive: false });

  container.addEventListener('touchend', e => {
    if (!dragging) return;
    const t = e.changedTouches[0];
    drop(t.clientX, t.clientY);
  });
  container.addEventListener('touchcancel', () => {
    if (!dragging) return;
    autoScroll.stop();
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) { lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = '1px solid var(--border)'; lastTarget = null; }
    dragging.style.opacity = ''; dragging.style.outline = '';
    dragging = null;
  });
}
