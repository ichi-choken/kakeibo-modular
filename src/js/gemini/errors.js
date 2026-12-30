// Gemini API エラーの日本語化
import { getGeminiModel } from './models.js';

// ===== Gemini APIエラーメッセージ 日本語変換 =====
export function toJapaneseGeminiError(err) {
  if (err?._custom) return err.message;
  const msg = (err?.message || String(err)).toLowerCase();
  const status = err?.status;

  // API の使用制限（他の判定より先に見る）
  if (status === 429 || /quota|rate.?limit|resource.?exhausted|too many request/i.test(msg)) {
    const model = err?.quotaModel || getGeminiModel();
    if (/limit:\s*0\b/.test(msg)) {
      return `APIの使用制限：${model} は無料枠で使える回数が0回のため使えません。設定から別のモデルに切り替えてください。`;
    }
    if (err?.quotaKind === 'daily') {
      const reset = nextGeminiDailyResetLabel();
      return `APIの使用制限：${model} の1日あたりの上限に達しました。` +
        (reset ? `${reset}ごろにリセットされます。` : '日本時間の夕方（16〜17時ごろ）にリセットされます。') +
        '設定で別のモデルに切り替えると続けて使える場合があります。';
    }
    if (err?.quotaKind === 'minute') {
      const wait = err.retryDelaySec ? `約${err.retryDelaySec}秒` : '1分ほど';
      return `APIの使用制限：1分あたりの上限に達しました。${wait}待ってから再試行してください。`;
    }
    return 'APIの使用制限に達しました。しばらく経ってから再試行するか、設定で別のモデルに切り替えてください。';
  }

  // メモリ不足（Android WebView / 低メモリ端末）
  if (/メモリ不足|out.?of.?memory|alloc|oom|memory|compress|canvas/i.test(msg)) {
    return 'メモリ不足で処理できませんでした。他のアプリをすべて閉じてから再試行してください。';
  }
  if (status === 503 || /overload|unavailable|server.?busy|capacity/i.test(msg)) {
    return 'サーバーが混雑しています。しばらく待ってから再試行してください。';
  }
  if (status === 500 || status === 502 || status === 504) {
    return 'サーバーで一時的なエラーが発生しました。しばらく経ってから再試行してください。';
  }

  // モデルが使用不可
  if (/model.*not.*found|not.*support|deprecated|no longer available|invalid model/i.test(msg)) {
    return '選択中のモデルは現在使用できません。設定から別のモデルに切り替えてください。';
  }
  if (/model.*overload|model.*busy/i.test(msg)) {
    return '選択中のモデルが混雑しています。しばらく待つか、設定から別のモデルを試してください。';
  }

  // 認証・APIキー
  if (status === 401 || status === 403 || /api.?key|invalid.*key|unauthorized|permission/i.test(msg)) {
    return 'APIキーが無効または権限がありません。設定を確認してください。';
  }

  // リクエスト不正
  if (status === 400 || /invalid.*request|bad.?request|parse.*error/i.test(msg)) {
    return 'リクエストが不正です。画像やデータを確認してもう一度お試しください。';
  }

  // ネットワーク
  if (/network|fetch|failed to fetch|connection|timeout/i.test(msg)) {
    return 'ネットワークエラーが発生しました。接続を確認してから再試行してください。';
  }

  // JSONパースエラー（Geminiの返答が壊れている）
  if (/json|unexpected token|syntax/i.test(msg)) {
    return '解析結果の読み取りに失敗しました。もう一度試してください。';
  }

  // その他（元のメッセージをそのまま添える）
  return `エラーが発生しました（${err?.message || err}）`;
}

// ===== Gemini API 指数バックオフ リトライラッパー =====
/**
 * Gemini API fetch を指数バックオフ付きでリトライする共通関数
 *
 * @param {string}   url          - fetch 先 URL
 * @param {object}   fetchOptions - fetch() の第2引数（method/headers/body など）
 * @param {object}   [opts]       - リトライ設定
 * @param {number}   [opts.maxRetries=5]      - 最大リトライ回数
 * @param {number}   [opts.baseDelayMs=1000]  - 初回待機時間(ms)
 * @param {Function} [opts.onRetry]           - リトライ直前に呼ばれるコールバック (attempt, delayMs) => void
 * @returns {Promise<Response>} - 成功時の Response オブジェクト
 */
// Gemini のエラー応答から Error を作る。429 のときは使用制限の種類（日次／分間）と待ち時間も付ける
// 例: details に QuotaFailure（quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier"）と RetryInfo（retryDelay: "43s"）
export function buildGeminiHttpError(status, body) {
  const e = new Error(body?.error?.message || `HTTP ${status}`);
  e.status = status;
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  const violations = details.flatMap(d => Array.isArray(d.violations) ? d.violations : []);
  const ids = violations.map(v => `${v.quotaId || ''} ${v.quotaMetric || ''}`).join(' ');
  if (/PerDay/i.test(ids)) e.quotaKind = 'daily';
  else if (/PerMinute/i.test(ids)) e.quotaKind = 'minute';
  const model = violations.map(v => v.quotaDimensions?.model).find(Boolean);
  if (model) e.quotaModel = model;
  const delay = details.map(d => d.retryDelay).find(Boolean);
  if (delay) {
    const sec = parseFloat(delay);
    if (isFinite(sec)) e.retryDelaySec = Math.ceil(sec);
  }
  return e;
}

// 日次上限（太平洋時間 0 時にリセット）が次にリセットされる日時を端末の時刻で返す
function nextGeminiDailyResetLabel() {
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(fmt.formatToParts(now).map(x => [x.type, x.value]));
    const elapsed = ((+p.hour) % 24) * 3600 + (+p.minute) * 60 + (+p.second);
    const reset = new Date(now.getTime() + (24 * 3600 - elapsed) * 1000);
    return reset.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return null;
  }
}
