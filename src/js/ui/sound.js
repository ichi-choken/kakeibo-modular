// 効果音
import { getPref } from '../settings/prefs.js';

// ===== 効果音 =====
// 解析完了音（実際に鳴っている）と同じ方式にする。
//   - 呼ばれるたび new AudioContext() を作る
//   - currentTime をその場で読んで予約する（resume 待ちをしない）
//   - ゲインは setValueAtTime → exponentialRampToValueAtTime(0.001)
// 作ったコンテキストは上限に当たらないよう、鳴り終わったら閉じる。
// notes: [{ f: 周波数, at: 開始オフセット(秒), d: 長さ(秒), vol, atk: 立ち上がり(秒), harm: 倍音の音量比 }]
// 耳障りを避けるためのポイント：
//   - 音量をいきなり最大にするとブチッというクリックノイズが出るので、数msかけて上げる
//   - ピッチを急に変えない（定常の鐘のような減衰にする）
//   - オクターブ上の倍音を薄く重ねて柔らかな響きにする
function _playNotes(notes) {
  try {
    if (getPref('soundMode') === 'off') return;
    const volScale = Number(getPref('soundVolume')) || 1;
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const now = actx.currentTime;
    let last = 0;

    const voice = (f, t0, dur, vol, atk) => {
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.connect(gain);
      gain.connect(actx.destination);
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + atk);          // ゆるやかな立ち上がり
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);  // 鐘のような減衰
      gain.gain.setValueAtTime(0, t0 + dur);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };

    notes.forEach(n => {
      const t0 = now + (n.at || 0);
      const dur = n.d || 0.4;
      const vol = (n.vol == null ? 0.25 : n.vol) * volScale;
      const atk = n.atk == null ? 0.012 : n.atk;
      voice(n.f, t0, dur, vol, atk);
      if (n.harm) voice(n.f * 2, t0, dur * 0.6, vol * n.harm, atk);
      last = Math.max(last, (n.at || 0) + dur);
    });

    setTimeout(() => { try { actx.close(); } catch (e) {} }, (last + 0.5) * 1000);
  } catch (e) {}
}

// 自動保存の残り3・2・1秒で鳴らす柔らかい音
// E メジャーの和音を順に上げ、保存時の E6 へ自然につなげる
export function playCountdownTick(left) {
  if (getPref('soundMode') !== 'all') return; // カウント音を切っている
  const table = { 3: 329.63, 2: 415.30, 1: 493.88 }; // E4 / G#4 / B4
  const f = table[left] || 329.63;
  _playNotes([{ f, d: 0.42, vol: 0.20, atk: 0.018, harm: 0.10 }]);
}

// 保存完了音「ぴぃこんこん」
export function playSaveChime() {
  _playNotes([
    { f: 659.25, at: 0.00, d: 0.32, vol: 0.20, atk: 0.014, harm: 0.10 }, // ぴぃ E5
    { f: 329.63, at: 0.22, d: 0.50, vol: 0.26, atk: 0.018, harm: 0.10 }, // こん E4
    { f: 329.63, at: 0.50, d: 0.65, vol: 0.26, atk: 0.018, harm: 0.10 }, // こん E4
  ]);
}

// 手入力の自動カテゴリ分け完了音「ぴろりん」（保存音と区別できるよう上昇する3音）
export function playAutoCatDoneChime() {
  _playNotes([
    { f: 987.77,  at: 0.00, d: 0.22, vol: 0.18, atk: 0.010, harm: 0.08 }, // B5
    { f: 1318.51, at: 0.11, d: 0.24, vol: 0.18, atk: 0.010, harm: 0.08 }, // E6
    { f: 1661.22, at: 0.22, d: 0.50, vol: 0.16, atk: 0.012, harm: 0.06 }, // G#6
  ]);
}

// 手入力の自動カテゴリ分け失敗音（低めに下がる2音）
export function playAutoCatFailChime() {
  _playNotes([
    { f: 392.00, at: 0.00, d: 0.30, vol: 0.22, atk: 0.014, harm: 0.08 }, // G4
    { f: 311.13, at: 0.20, d: 0.50, vol: 0.22, atk: 0.016, harm: 0.08 }, // D#4
  ]);
}

// 設定画面からの動作確認用
export function testSaveChime() {
  playCountdownTick(3);
  setTimeout(() => playCountdownTick(2), 700);
  setTimeout(() => playCountdownTick(1), 1400);
  setTimeout(() => playSaveChime(), 2100);
}
