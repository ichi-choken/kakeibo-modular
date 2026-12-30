// 並べ替えドラッグ中の自動スクロール

// ===== ドラッグ中の自動スクロール（カテゴリ編集の並べ替え用） =====
// 指やカーソルがスクロール領域（エディタのモーダル、なければ画面全体）の上下端に近づくと、その方向へ自動でスクロールする。
// スクロールで下のカードが動いたときは onScroll(x, y) を呼ぶので、挿入位置の表示を更新すること
export function createDragAutoScroll({ isDragging, onScroll }) {
  const EDGE = 70;      // 端からこの距離(px)に入ったらスクロールを始める
  const MAX_SPEED = 20; // 1フレームあたりの最大スクロール量(px)。端に近いほど速くなる
  let raf = 0, x = 0, y = 0, scrollers = [];

  function canScrollEl(el) {
    const oy = getComputedStyle(el).overflowY;
    return (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 1;
  }
  // 近い順にスクロールできる祖先を集める（端まで行ったら外側を動かすため）
  function collectScrollers(el) {
    const list = [];
    for (let p = el && el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (canScrollEl(p)) list.push(p);
    }
    // ページ全体（モーダル表示中で body が overflow:hidden のときは動かさない）
    const bodyOy = getComputedStyle(document.body).overflowY;
    const htmlOy = getComputedStyle(document.documentElement).overflowY;
    if (bodyOy !== 'hidden' && htmlOy !== 'hidden') list.push(document.scrollingElement || document.documentElement);
    return list;
  }
  function speedFor(top, bottom) {
    let v = 0;
    if (y < top + EDGE) v = -MAX_SPEED * Math.min(1, (top + EDGE - y) / EDGE);
    else if (y > bottom - EDGE) v = MAX_SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE);
    if (!v) return 0;
    return Math.sign(v) * Math.max(1, Math.round(Math.abs(v)));
  }
  function tick() {
    raf = 0;
    if (!isDragging()) { scrollers = []; return; }
    for (const sc of scrollers) {
      const isPage = sc === document.scrollingElement || sc === document.documentElement;
      let top = 0, bottom = window.innerHeight;
      if (!isPage) {
        const r = sc.getBoundingClientRect();
        top = Math.max(0, r.top);
        bottom = Math.min(window.innerHeight, r.bottom);
      }
      const dy = speedFor(top, bottom);
      if (!dy) continue;
      const before = sc.scrollTop;
      sc.scrollTop = before + dy;
      if (sc.scrollTop !== before) { onScroll(x, y); break; }
    }
    raf = requestAnimationFrame(tick);
  }
  return {
    start(el, cx, cy) { x = cx; y = cy; scrollers = collectScrollers(el); if (!raf) raf = requestAnimationFrame(tick); },
    move(cx, cy) { x = cx; y = cy; },
    stop() { if (raf) cancelAnimationFrame(raf); raf = 0; scrollers = []; },
  };
}
