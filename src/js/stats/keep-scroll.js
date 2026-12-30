// グラフの描き直し中にスクロール位置を保つ
import { _doTrackAutoScroll } from '../track/track-drill.js';

// --- 集計グラフのカテゴリ選択で画面が勝手に動かないようにする ---
// 描き直し中は一覧が空になってページが縮み、ブラウザがスクロール位置を詰めてしまうため、
// 実行中は集計タブの高さを固定し、終わったら元のスクロール位置に戻す。
let _keepStatsScrollDepth = 0; // 入れ子・二重発火時は一番外側だけが自動スクロールを行う
export async function _keepStatsScroll(fn) {
  _keepStatsScrollDepth++;
  const y = window.scrollY;
  const tab = document.getElementById('tab-stats');
  const prevMin = tab.style.minHeight;
  tab.style.minHeight = tab.offsetHeight + 'px';
  try {
    return await fn();
  } finally {
    _keepStatsScrollDepth--;
    const outermost = _keepStatsScrollDepth === 0;
    window.scrollTo(0, y);
    requestAnimationFrame(() => {
      tab.style.minHeight = prevMin;
      window.scrollTo(0, y); // 高さ固定を外した後も、届く範囲で同じ位置を保つ
      if (outermost) _doTrackAutoScroll(); // 位置を戻した後で折れ線グラフへ移動
    });
  }
}
