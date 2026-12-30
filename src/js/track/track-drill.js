// カテゴリ追跡と掘り下げ位置の同期
import { dataState, statsState, trackState } from '../state.js';
import { drillDown } from '../stats/drill.js';
import { renderSmallDrillReceipts } from '../stats/drill-receipts.js';
import { _syncTrackPathFromDrill, _trackSmall, _trackTop, renderTrack, trackChart } from './track-chart.js';

export let _trackRestoring = false;
function _saveTrackDrill() {
  const sm = trackState.path.find(p => p.kind === 'small');
  const small = sm && statsState.drillMiddle && sm.middle === statsState.drillMiddle ? sm.name : null;
  trackState.drillState = (statsState.drillLarge || statsState.drillMiddle) ? { large: statsState.drillLarge, middle: statsState.drillMiddle, small } : null;
}
export async function _restoreTrackDrill(st, seq) {
  const useLarge = dataState.largeDef && dataState.largeDef.length > 0;
  _trackRestoring = true;
  try {
    // 途中で別の loadStats() が始まったら、そちらに任せて打ち切る
    if (useLarge && st.large) { await drillDown(st.large); if (seq !== statsState.loadSeq) return; }
    if (st.middle && (!useLarge || st.large)) { await drillDown(st.middle); if (seq !== statsState.loadSeq) return; }
    if (st.small && st.middle) await renderSmallDrillReceipts(st.middle, st.small);
  } finally {
    _trackRestoring = false;
  }
}

// カテゴリ選択で折れ線グラフを描いたら、集計グラフのスクロール位置復元が終わった後に
// 追跡エリアへ自動スクロールする（実際のスクロールは _keepStatsScroll の最後で行う）
let _trackAutoScrollPending = false;
function _requestTrackAutoScroll() {
  if (_trackRestoring) return; // 期間変更後の掘り直しでは画面を動かさない
  if (statsState.groupMode === 'track' && trackChart) _trackAutoScrollPending = true;
}
export function _doTrackAutoScroll() {
  if (!_trackAutoScrollPending) return;
  _trackAutoScrollPending = false;
  const sec = document.getElementById('stats-track-section');
  if (!sec || sec.style.display === 'none' || !trackChart) return;
  sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// タップ・戻る操作に追跡を差し込む
export async function _trackAfterDrillDown() {
  statsState.smallSel = null; // 階層が変わったら小カテゴリの選択は外れる
  if (statsState.groupMode !== 'track') return;
  _syncTrackPathFromDrill();
  _saveTrackDrill();
  await renderTrack();
  _requestTrackAutoScroll();
}
export async function _trackAfterIncomeCat(catName) {
  if (statsState.groupMode !== 'track') return;
  trackState.path = [_trackTop(catName)];
  await renderTrack();
  _requestTrackAutoScroll();
}
export async function _trackAfterSmallDrill(middle, small) {
  statsState.smallSel = { middle, small }; // モード切り替え時に引き継ぐため記録
  if (statsState.groupMode !== 'track') return;
  _syncTrackPathFromDrill();
  // 小カテゴリは1本だけ（別の小カテゴリを選んだら入れ替え）
  trackState.path = trackState.path.filter(p => p.kind !== 'small').concat(_trackSmall(middle, small));
  _saveTrackDrill();
  await renderTrack();
  _requestTrackAutoScroll();
}
export async function _trackAfterDrillUp() {
  statsState.smallSel = null;
  if (statsState.groupMode !== 'track') return;
  _syncTrackPathFromDrill();
  _saveTrackDrill();
  await renderTrack();
}
