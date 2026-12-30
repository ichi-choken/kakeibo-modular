// 大・中カテゴリのドラッグ＆ドロップ並べ替え
import { dataState } from '../state.js';
import { saveLargeDef } from './large-def.js';
import { renderLargeEditorList } from './large-editor.js';
import { createDragAutoScroll } from '../ui/drag-auto-scroll.js';

// ===== 中カテゴリ ドラッグ＆ドロップ（大中エディタ用、PC mouse + スマホ touch 対応） =====
// ===== 大カテゴリ 縦並びドラッグ＆ドロップ =====
export function initLargeDragDrop(container) {
  // container（#large-editor-list）は再描画しても同じ要素なので、毎回登録すると
  // mousedown/touchstart が描画回数ぶん重なり、1回のドラッグで何度も並び替えが走る。
  // カード一覧は getCards() で毎回取り直すので、登録は最初の1回だけでよい
  if (container._largeDnDInit) return;
  container._largeDnDInit = true;
  let dragging = null, ghost = null, offsetX = 0, offsetY = 0, lastTarget = null, didMove = false;
  const autoScroll = createDragAutoScroll({ isDragging: () => !!dragging, onScroll: (x, y) => { if (dragging && ghost) updateIndicator(getCardUnder(x, y)); } });

  function getCards() { return [...container.querySelectorAll('.large-card')]; }

  function getCardUnder(cx, cy) {
    return getCards().filter(c => c !== dragging).find(c => {
      const r = c.getBoundingClientRect();
      return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }) || null;
  }

  function startDrag(card, cx, cy) {
    dragging = card;
    didMove = false;
    const rect = card.getBoundingClientRect();
    offsetX = cx - rect.left; offsetY = cy - rect.top;
    ghost = card.cloneNode(true);
    ghost.style.cssText += ';position:fixed;pointer-events:none;opacity:0.7;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.5);transition:none;width:' + rect.width + 'px;';
    document.body.appendChild(ghost);
    moveGhost(cx, cy);
    autoScroll.start(card, cx, cy);
    card.style.opacity = '0.35';
    card.style.outline = '2px dashed var(--accent)';
  }

  function moveGhost(cx, cy) {
    ghost.style.left = (cx - offsetX) + 'px';
    ghost.style.top  = (cy - offsetY) + 'px';
  }

  function updateIndicator(target) {
    if (lastTarget && lastTarget !== target) {
      lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = '';
    }
    lastTarget = target;
    if (!target) return;
    const r = target.getBoundingClientRect();
    const ghostCy = parseFloat(ghost.style.top) + ghost.offsetHeight / 2;
    if (ghostCy < r.top + r.height / 2) {
      target.style.borderTop = '3px solid var(--accent)'; target.style.borderBottom = '';
    } else {
      target.style.borderBottom = '3px solid var(--accent)'; target.style.borderTop = '';
    }
  }

  function drop(cx, cy) {
    autoScroll.stop();
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) { lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = ''; lastTarget = null; }
    if (dragging) { dragging.style.opacity = ''; dragging.style.outline = ''; }
    const target = getCardUnder(cx, cy);
    if (didMove && target && target !== dragging) {
      const cards = getCards();
      const fromIdx = cards.indexOf(dragging);
      const toIdx   = cards.indexOf(target);
      if (fromIdx < 0 || toIdx < 0) { dragging = null; return; }
      const r = target.getBoundingClientRect();
      const ghostCy = cy - offsetY + offsetY; // = cy
      const insertBefore = cy < r.top + r.height / 2;
      const [moved] = dataState.largeDef.splice(fromIdx, 1);
      const newTo = insertBefore ? toIdx - (fromIdx < toIdx ? 1 : 0) : toIdx - (fromIdx < toIdx ? 1 : 0) + 1;
      dataState.largeDef.splice(Math.max(0, newTo), 0, moved);
      saveLargeDef();
      renderLargeEditorList();
    }
    dragging = null;
  }

  function onMouseMove(e) {
    if (!dragging) return;
    didMove = true;
    moveGhost(e.clientX, e.clientY);
    autoScroll.move(e.clientX, e.clientY);
    updateIndicator(getCardUnder(e.clientX, e.clientY));
  }
  function onMouseUp(e) { if (!dragging) return; drop(e.clientX, e.clientY); }

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);

  container.addEventListener('mousedown', e => {
    const handle = e.target.closest('.large-drag-handle');
    if (!handle) return;
    const card = handle.closest('.large-card');
    if (!card) return;
    startDrag(card, e.clientX, e.clientY);
    e.preventDefault();
  });

  container.addEventListener('touchstart', e => {
    const handle = e.target.closest('.large-drag-handle');
    if (!handle) return;
    const card = handle.closest('.large-card');
    if (!card) return;
    const t = e.touches[0];
    startDrag(card, t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  // touchmove: ドラッグ中のみ document レベルでスクロールを止める
  function onTouchMoveLarge(e) {
    if (!dragging) return;
    didMove = true;
    const t = e.touches[0];
    moveGhost(t.clientX, t.clientY);
    autoScroll.move(t.clientX, t.clientY);
    updateIndicator(getCardUnder(t.clientX, t.clientY));
    e.preventDefault();
  }
  document.addEventListener('touchmove', onTouchMoveLarge, { passive: false });

  container.addEventListener('touchend', e => {
    if (!dragging) return;
    const t = e.changedTouches[0];
    drop(t.clientX, t.clientY);
  });
}

// ===== 中カテゴリ 縦並びドラッグ＆ドロップ（大カテゴリ内） =====
export function initMidCardDragDrop(midSection, lIdx) {
  let dragging = null, ghost = null, offsetX = 0, offsetY = 0, lastTarget = null, didMove = false;
  const autoScroll = createDragAutoScroll({ isDragging: () => !!dragging, onScroll: (x, y) => { if (dragging && ghost) updateIndicator(getCardUnder(x, y)); } });

  function getCards() { return [...midSection.querySelectorAll('.mid-card')]; }

  function getCardUnder(cx, cy) {
    return getCards().filter(c => c !== dragging).find(c => {
      const r = c.getBoundingClientRect();
      return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }) || null;
  }

  function startDrag(card, cx, cy) {
    dragging = card;
    didMove = false;
    const rect = card.getBoundingClientRect();
    offsetX = cx - rect.left; offsetY = cy - rect.top;
    ghost = card.cloneNode(true);
    ghost.style.cssText += ';position:fixed;pointer-events:none;opacity:0.7;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,0.5);transition:none;width:' + rect.width + 'px;';
    document.body.appendChild(ghost);
    moveGhost(cx, cy);
    autoScroll.start(card, cx, cy);
    card.style.opacity = '0.35';
    card.style.outline = '2px dashed var(--accent)';
  }

  function moveGhost(cx, cy) {
    ghost.style.left = (cx - offsetX) + 'px';
    ghost.style.top  = (cy - offsetY) + 'px';
  }

  function updateIndicator(target) {
    if (lastTarget && lastTarget !== target) {
      lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = '';
    }
    lastTarget = target;
    if (!target) return;
    const r = target.getBoundingClientRect();
    const ghostCy = parseFloat(ghost.style.top) + ghost.offsetHeight / 2;
    if (ghostCy < r.top + r.height / 2) {
      target.style.borderTop = '3px solid var(--accent)'; target.style.borderBottom = '';
    } else {
      target.style.borderBottom = '3px solid var(--accent)'; target.style.borderTop = '';
    }
  }

  function drop(cx, cy) {
    autoScroll.stop();
    if (ghost) { ghost.remove(); ghost = null; }
    if (lastTarget) { lastTarget.style.borderTop = ''; lastTarget.style.borderBottom = ''; lastTarget = null; }
    if (dragging) { dragging.style.opacity = ''; dragging.style.outline = ''; }
    const target = getCardUnder(cx, cy);
    if (didMove && target && target !== dragging) {
      const cards = getCards();
      const fromIdx = cards.indexOf(dragging);
      const toIdx   = cards.indexOf(target);
      if (fromIdx < 0 || toIdx < 0) { dragging = null; return; }
      const r = target.getBoundingClientRect();
      const insertBefore = cy < r.top + r.height / 2;
      const arr = dataState.largeDef[lIdx].middles;
      const [moved] = arr.splice(fromIdx, 1);
      const newTo = insertBefore ? toIdx - (fromIdx < toIdx ? 1 : 0) : toIdx - (fromIdx < toIdx ? 1 : 0) + 1;
      arr.splice(Math.max(0, newTo), 0, moved);
      saveLargeDef();
      renderLargeEditorList();
    }
    dragging = null;
  }

  function onMouseMove(e) {
    if (!dragging) return;
    didMove = true;
    moveGhost(e.clientX, e.clientY);
    autoScroll.move(e.clientX, e.clientY);
    updateIndicator(getCardUnder(e.clientX, e.clientY));
  }
  function onMouseUp(e) { if (!dragging) return; drop(e.clientX, e.clientY); }

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);

  midSection.addEventListener('mousedown', e => {
    const handle = e.target.closest('.mid-drag-handle');
    if (!handle) return;
    const card = handle.closest('.mid-card');
    if (!card) return;
    startDrag(card, e.clientX, e.clientY);
    e.preventDefault();
  });

  midSection.addEventListener('touchstart', e => {
    const handle = e.target.closest('.mid-drag-handle');
    if (!handle) return;
    const card = handle.closest('.mid-card');
    if (!card) return;
    const t = e.touches[0];
    startDrag(card, t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  // touchmove: ドラッグ中のみ document レベルでスクロールを止める
  function onTouchMoveMid(e) {
    if (!dragging) return;
    didMove = true;
    const t = e.touches[0];
    moveGhost(t.clientX, t.clientY);
    autoScroll.move(t.clientX, t.clientY);
    updateIndicator(getCardUnder(t.clientX, t.clientY));
    e.preventDefault();
  }
  document.addEventListener('touchmove', onTouchMoveMid, { passive: false });

  midSection.addEventListener('touchend', e => {
    if (!dragging) return;
    const t = e.changedTouches[0];
    drop(t.clientX, t.clientY);
  });
}
