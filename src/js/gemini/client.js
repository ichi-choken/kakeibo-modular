// Gemini API の呼び出し（リトライ・中断）
import { buildGeminiHttpError } from './errors.js';

// ===== API処理の中断（リロード・ページを離れる・アプリへ戻ったとき） =====
// 中断するとGeminiへの通信と再試行の待ち時間を打ち切り、途中まで進んだ結果は保存しない
let _apiAbortCtl = new AbortController();
let _apiGeneration = 0; // 中断のたびに増える。処理開始時の値と違っていたら中断されたとみなす
let _apiBusyCount = 0;  // 実行中のAPI処理（解析・再カテゴライズ・一括処理）の数
export function apiWorkBegin() { _apiBusyCount++; return _apiGeneration; }
export function apiWorkEnd() { _apiBusyCount = Math.max(0, _apiBusyCount - 1); }
function isApiWorkBusy() { return _apiBusyCount > 0; }
export function isApiWorkCancelled(gen) { return gen !== _apiGeneration; }
export function makeApiAbortError() {
  const e = new Error('ページの再読み込みなどのため、処理を中断しました');
  e.name = 'AbortError';
  e.cancelled = true;
  return e;
}
export function isApiAbortError(e) { return !!(e && (e.cancelled || e.name === 'AbortError')); }
// 実行中の処理があれば中断して true を返す
export function abortAllApiWork() {
  if (!isApiWorkBusy()) return false;
  _apiGeneration++;
  try { _apiAbortCtl.abort(); } catch (_) {}
  _apiAbortCtl = new AbortController();
  return true;
}
// 処理中にリロード・タブを閉じようとしたら確認を出す（引っ張って更新などの誤操作を防ぐ）
export function initApiAbortOnLeave() {
  window.addEventListener('beforeunload', e => {
    if (!isApiWorkBusy()) return;
    e.preventDefault();
    e.returnValue = '';
  });
  // 実際にページを離れる（リロードを含む）ときは中断し、途中の結果を書き込まない
  window.addEventListener('pagehide', () => { abortAllApiWork(); });
}

export async function callGeminiWithRetry(url, fetchOptions, opts = {}) {
  const maxRetries  = opts.maxRetries  ?? 5;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const onRetry     = opts.onRetry     ?? null;
  const signal      = _apiAbortCtl.signal; // 呼び出し時点の中断信号（中断後の新しい処理には影響しない）
  if (signal.aborted) throw makeApiAbortError();

  // リトライ対象とするHTTPステータス
  const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, { ...fetchOptions, signal });

      // 成功 or リトライ不要なエラー（400, 401, 403 など）はそのまま返す
      if (res.ok || !RETRYABLE_STATUS.has(res.status)) {
        return res;
      }

      // リトライ対象ステータス
      const errBody = await res.json().catch(() => ({}));
      lastError = buildGeminiHttpError(res.status, errBody);

    } catch (networkErr) {
      // 中断されたときはリトライしない
      if (signal.aborted || isApiAbortError(networkErr)) throw makeApiAbortError();
      // ネットワーク障害もリトライ対象
      lastError = networkErr;
    }

    // 最後の試行だった場合はリトライせずループを抜ける
    if (attempt >= maxRetries) break;

    // 1日あたりの使用制限はリセットまで待っても無駄なので、すぐにエラーを返す
    if (lastError?.quotaKind === 'daily') break;
    // 使用制限で 1 分を超える待機を求められたら、待たせずにエラーを返す
    if (lastError?.status === 429 && lastError.retryDelaySec > 60) break;

    let delayMs = baseDelayMs * Math.pow(2, attempt);
    if (lastError?.status === 429 && lastError.retryDelaySec) {
      delayMs = Math.max(delayMs, lastError.retryDelaySec * 1000);
    }
    const reason = lastError?.status === 429 ? 'quota' : 'busy';
    if (onRetry) onRetry(attempt + 1, delayMs, reason);
    // 待機中に中断されたらすぐに抜ける
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, delayMs);
      signal.addEventListener('abort', () => { clearTimeout(t); reject(makeApiAbortError()); }, { once: true });
    });
  }

  throw lastError;
}
