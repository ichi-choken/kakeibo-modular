// 1件の再カテゴライズ
import { dataState, detailState } from '../state.js';
import { midNameToId } from '../categories/category-def.js';
import { dbGetAll, dbPut } from '../core/receipts-db.js';
import {
  apiWorkBegin, apiWorkEnd, callGeminiWithRetry, isApiAbortError, isApiWorkCancelled, makeApiAbortError,
} from '../gemini/client.js';
import { buildGeminiHttpError, toJapaneseGeminiError } from '../gemini/errors.js';
import { getGeminiModel } from '../gemini/models.js';
import { loadHistory } from '../history/history-list.js';
import { incomeCategoryNames, itemIsIncome } from '../income/mixed-receipt.js';
import { _renderDetail } from '../receipts/receipt-detail.js';
import {
  autoRegisterStoreBrand, cleanStoreBrand, knownStoreBrandsPromptText,
} from '../stores/store-names.js';
import { isStoreTypeCategory, unifyDiningReceiptItems } from '../stores/store-type.js';
import { promptSetup } from '../users/onboarding.js';

// ===== 再カテゴライズ =====
// 再カテゴライズボタンの中身（通常時は線画の循環矢印，処理中（.spinning）はきらめき）
// 関数宣言にしているのは，この行より前に定義された描画処理からも呼べるようにするため
export function recatIconHtml() {
  return '<svg class="recat-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M4.27 9.93 A8 8 0 0 1 19.73 9.93"/><polyline points="21.9 7.3 20.1 11.4 16.5 8.7"/>'
    + '<g transform="rotate(180 12 12)"><path d="M4.27 9.93 A8 8 0 0 1 19.73 9.93"/><polyline points="21.9 7.3 20.1 11.4 16.5 8.7"/></g>'
    + '</svg>'
    + '<svg class="recat-spark" viewBox="0 0 24 24" aria-hidden="true">'
    + '<path class="s1" d="M10 4 L11.6 10.4 L18 12 L11.6 13.6 L10 20 L8.4 13.6 L2 12 L8.4 10.4 Z"/>'
    + '<path class="s2" d="M18 2 L18.8 5.2 L22 6 L18.8 6.8 L18 10 L17.2 6.8 L14 6 L17.2 5.2 Z"/>'
    + '<path class="s3" d="M18 15 L18.7 17.3 L21 18 L18.7 18.7 L18 21 L17.3 18.7 L15 18 L17.3 17.3 Z"/>'
    + '</svg>';
}
export const RECAT_MAX_CONCURRENT = 5;
export let recatActiveCount = 0;
export const recatDoneIds = new Set(); // 再カテゴライズ完了済みID（ページリロードまで保持。手入力の自動カテゴライズの成否判定に使う）
export const recatShownDoneIds = new Set(); // ✅表示中のID（タブを切り替えたら消して、丸い再カテゴライズアイコンに戻す）

// opts.onlyIndices: 指定 index の商品だけを分類・更新する（手入力の自動カテゴライズ用）
// opts.largeHint:   大カテゴリ名。指定時はその配下の中カテゴリを優先させる
// opts.skipStoreBrand: true なら store_brand を更新しない
// 小カテゴリ名 small を持つ支出の中カテゴリを探す。ただ1つに決まればその中カテゴリ名、決まらなければ null
// 複数見つかったとき、largeName が大カテゴリ名なら、その大カテゴリに属するものだけに絞り込む
function findMiddleBySmall(small, largeName, incNames) {
  if (!small || !dataState.categoryDef) return null;
  let cands = dataState.categoryDef.filter(m =>
    Array.isArray(m.small) && m.small.includes(small) && !(incNames && incNames.has(m.middle))
  );
  if (cands.length > 1 && largeName && dataState.largeDef && dataState.largeDef.length > 0) {
    const ld = dataState.largeDef.find(l => l.large === largeName);
    if (ld) {
      const inLarge = new Set(ld.middles || []);
      const narrowed = cands.filter(m => inLarge.has(m.id) || inLarge.has(m.middle));
      if (narrowed.length > 0) cands = narrowed;
    }
  }
  return cands.length === 1 ? cands[0].middle : null;
}

export async function recategorizeReceipt(id, btn, opts = {}) {
  // エラー状態のタップ → エラー内容をクリップボードにコピー
  if (btn.classList.contains('error')) {
    const errText = btn.dataset.errorMsg || btn.title || '（エラー内容なし）';
    try {
      await navigator.clipboard.writeText(errText);
      const prev = btn.innerHTML;
      btn.textContent = '📋';
      setTimeout(() => { btn.innerHTML = prev; }, 1200);
    } catch {
      // クリップボードAPI未対応の場合はそのままリトライへ
      btn.classList.remove('error');
      btn.title = '再カテゴライズ';
      delete btn.dataset.errorMsg;
      recategorizeReceipt(id, btn);
    }
    return;
  }

  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) { promptSetup(); return; }

  // （手入力・手動カテゴライズ済みをブロックする判定は廃止し、どのレシートでも実行できる）

  if (recatActiveCount >= RECAT_MAX_CONCURRENT) {
    const orig = btn.innerHTML;
    btn.textContent = '⚠️';
    btn.title = `同時実行は最大${RECAT_MAX_CONCURRENT}件までです`;
    setTimeout(() => { btn.innerHTML = orig; btn.title = '再カテゴライズ'; }, 2000);
    return;
  }

  recatActiveCount++;
  const _apiGen = apiWorkBegin();
  let _retryTimer = null;
  btn.classList.remove('error');
  btn.title = '再カテゴライズ';
  delete btn.dataset.errorMsg;
  delete btn.dataset.cancelled;
  btn.classList.add('spinning');
  btn.innerHTML = recatIconHtml();

  try {
    const all = await dbGetAll('receipts');
    const record = all.find(r => r.id === id);
    if (!record || !record.items?.length) { btn.classList.remove('spinning'); return; }

    // 中カテゴリ名一覧・小カテゴリマップを作成（検証用）
    const midNames = dataState.categoryDef.map(m => m.middle);
    const smallMap = {}; // { "中カテゴリ": Set(["小1","小2",...]) }
    dataState.categoryDef.forEach(m => { smallMap[m.middle] = new Set(m.small); });

    // カテゴリ定義を列挙（largeDef が利用可能なら大カテゴリ階層を付与）
    let catLines;
    if (dataState.largeDef && dataState.largeDef.length > 0) {
      const idToMid = new Map(dataState.categoryDef.map(m => [m.id, m]));
      const renderedIds = new Set();
      const blocks = [];
      for (const ld of dataState.largeDef) {
        const midLines = [];
        for (const midId of (ld.middles || [])) {
          const m = idToMid.get(midId);
          if (!m) continue;
          renderedIds.add(midId);
          midLines.push(`  "${m.middle}": [${m.small.map(s => `"${s}"`).join(', ')}]`);
        }
        if (midLines.length > 0) {
          blocks.push(`【${ld.large}】\n${midLines.join('\n')}`);
        }
      }
      const orphans = dataState.categoryDef.filter(m => !renderedIds.has(m.id));
      if (orphans.length > 0) {
        const orphanLines = orphans.map(m =>
          `  "${m.middle}": [${m.small.map(s => `"${s}"`).join(', ')}]`
        );
        blocks.push(`【未分類】\n${orphanLines.join('\n')}`);
      }
      catLines = blocks.join('\n');
    } else {
      catLines = dataState.categoryDef.map(m =>
        `"${m.middle}": [${m.small.map(s => `"${s}"`).join(', ')}]`
      ).join('\n');
    }

    // 有効な中カテゴリ名の配列（Geminiへの明示的な制約）
    const validMidList = dataState.categoryDef.map(m => `"${m.middle}"`).join(', ');

    // 収入の商品（ポイント利用など）は再カテゴライズしない（支出カテゴリに移ると収入から消えるため）
    const _incNames = incomeCategoryNames();
    const targetIdx = (Array.isArray(opts.onlyIndices)
      ? opts.onlyIndices.filter(i => record.items[i])
      : record.items.map((_, i) => i)
    ).filter(i => !itemIsIncome(record, record.items[i], _incNames));
    if (targetIdx.length === 0) { btn.classList.remove('spinning'); return; }
    const itemLines = targetIdx.map(i => `${i}: ${record.items[i].name || '（名称なし）'}`).join('\n');
    const store = record.store || '';

    // 大カテゴリのヒント（手入力で大カテゴリだけ選ばれていた場合）
    let largeHintText = '';
    if (opts.largeHint && dataState.largeDef && dataState.largeDef.length > 0) {
      const ld = dataState.largeDef.find(l => l.large === opts.largeHint);
      const idToMid = new Map(dataState.categoryDef.map(m => [m.id, m]));
      const mids = (ld?.middles || []).map(e => idToMid.get(e) || dataState.categoryDef.find(m => m.middle === e)).filter(Boolean).map(m => m.middle);
      if (mids.length > 0) {
        largeHintText = `【大カテゴリの指定】
- ユーザーは大カテゴリ「${opts.largeHint}」を選んでいる。可能な限り次の中カテゴリから選ぶこと：${mids.map(c => `「${c}」`).join('、')}`;
      }
    }

    // 店舗タイプ系カテゴリ（コンビニ・外食等）を抽出して店名判定ルールを組み立てる
    const storeTypeMids = dataState.categoryDef
      .map(m => m.middle)
      .filter(isStoreTypeCategory);
    const storeTypeRuleText = storeTypeMids.length > 0
      ? `【店名による一括カテゴライズ（最優先）】
- 店名が以下の店舗タイプに明らかに該当する場合、全商品の middle_category をそのカテゴリで統一すること
- 対象カテゴリ：${storeTypeMids.map(c => `「${c}」`).join('、')}
- 例：アピタ・イオン・ヨークベニマル等のスーパーは商品別カテゴリを適用、セブン-イレブン・ローソン・ファミリーマート等は「コンビニ」、マクドナルド・吉野家・スターバックス等は「外食・テイクアウト」
- 居酒屋・焼き鳥屋・串カツ屋・バル等（例：鳥貴族、串カツ田中、世界の山ちゃん、新時代、てけてけ、魚民、磯丸水産）は「外食」。ビール・サワー・ハイボール・ソフトドリンク等の飲み物も「お酒」「ソフトドリンク」にせず、料理と同じ外食のカテゴリにすること
- 店名に「居酒屋」と書かれていなくても、注文内容（生ビール・サワー・串・枝豆・おでん等）から飲食店のレシートと分かる場合は同様に扱うこと
- 店名から判断できない・個人店・スーパー等は通常の商品別カテゴライズを行うこと`
      : '';

    const prompt = `以下の商品リストを、指定したカテゴリ定義に従って分類してください。

店名: ${store}
商品リスト:
${itemLines}

【使用可能な中カテゴリ名一覧】（この中から完全一致で選ぶこと）:
[${validMidList}]

【カテゴリ定義】（中カテゴリ名: [使用できる小カテゴリ一覧]）
${catLines}

${storeTypeRuleText}

${largeHintText}

【厳守ルール】
- middle_category は【使用可能な中カテゴリ名一覧】の文字列を一字一句そのまま使うこと（変更・追加・削除禁止）
- small_category はその中カテゴリの小カテゴリ一覧の文字列を一字一句そのまま使うこと
- リストにない文字列を絶対に作らないこと（「交通-」「交通（新幹線）」などNG）
- どれにも当てはまらない場合のみ middle_category="その他", small_category="その他" を使うこと
- 【収入】に属する中カテゴリは使わないこと（ここに並ぶのは支出の商品だけ）
- 全商品を必ず分類すること

また、店名から store_brand（チェーン・ブランド名）も抽出してください。
${knownStoreBrandsPromptText()}

JSONのみ返してください（説明文・マークダウン・コードブロック不要）。形式：
{"store_brand":"チェーン名（例：アピタ、イオン、セブン-イレブン。店名が無い・判別できなければ null）","items":[{"index":0,"middle_category":"...","small_category":"..."},...]}`;

    const _geminiUrl2 = `https://generativelanguage.googleapis.com/v1beta/models/${getGeminiModel()}:generateContent?key=${apiKey}`;
    const _geminiBody2 = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] });

    // リトライ中はボタンに残り時間を表示する
    const _origBtnText = btn.textContent;

    const res = await callGeminiWithRetry(
      _geminiUrl2,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: _geminiBody2 },
      {
        maxRetries: 5,
        baseDelayMs: 1000,
        onRetry: (attempt, delayMs, reason) => {
          // ボタンにカウントダウン表示
          let remaining = Math.round(delayMs / 1000);
          btn.textContent = `⏳${remaining}s`;
          btn.title = reason === 'quota'
            ? `APIの使用制限（1分あたり）のため待機中 (${attempt}/5回目)`
            : `混雑しているため再試行中 (${attempt}/5回目)`;
          if (_retryTimer) clearInterval(_retryTimer);
          _retryTimer = setInterval(() => {
            remaining--;
            if (remaining > 0) {
              btn.textContent = `⏳${remaining}s`;
            } else {
              clearInterval(_retryTimer);
              btn.innerHTML = recatIconHtml();
            }
          }, 1000);
        }
      }
    );
    if (_retryTimer) { clearInterval(_retryTimer); _retryTimer = null; }
    btn.innerHTML = recatIconHtml();
    btn.title = '再カテゴライズ';

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw buildGeminiHttpError(res.status, err);
    }

    const data = await res.json();
    // 応答待ちの間に中断されていたら、レシートには書き込まない
    if (isApiWorkCancelled(_apiGen)) throw makeApiAbortError();
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const clean = raw.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);

    // レスポンスが {store_brand, items:[...]} 形式か、旧来の [...] 形式かを吸収
    const results = Array.isArray(parsed) ? parsed : (parsed.items || []);
    const newStoreBrand = Array.isArray(parsed) ? null : (parsed.store_brand || null);

    // store_brand を更新（値があり、かつ空文字でなければ）
    if (!opts.skipStoreBrand && record.store && newStoreBrand && newStoreBrand.trim()) {
      const _canon = cleanStoreBrand(newStoreBrand.trim());
      if (_canon) {
        record.store_brand = _canon;
        record.store_brand_id = autoRegisterStoreBrand(_canon) || record.store_brand_id || null;
      }
    }

    // カテゴリ検証＆フォールバック付きで更新
    results.forEach(({ index: rawIndex, middle_category, small_category }) => {
      const index = Number(rawIndex);
      if (!record.items[index]) return;
      if (!targetIdx.includes(index)) return;

      let mid = middle_category;
      let sm = small_category;

      // 中カテゴリが定義に存在しない・収入カテゴリの場合
      // →小カテゴリ名から中カテゴリを探し、ただ1つに決まればそれを使う。決まらなければ「その他」
      if (!midNames.includes(mid) || _incNames.has(mid)) {
        const bySmall = findMiddleBySmall(sm, mid, _incNames);
        if (bySmall) {
          console.info(`[家計簿] 再カテゴライズ：中カテゴリ「${middle_category}」が定義に無いため、小カテゴリ「${sm}」から「${bySmall}」を採用`);
          mid = bySmall;
        } else {
          mid = 'その他';
          sm = 'その他';
        }
      } else {
        // 小カテゴリが定義に存在しない場合→その中カテゴリの最後の小カテゴリ
        if (!smallMap[mid]?.has(sm)) {
          const smalls = dataState.categoryDef.find(m => m.middle === mid)?.small || [];
          sm = smalls[smalls.length - 1] || 'その他';
        }
      }

      record.items[index].middle_category = mid;
      record.items[index].middle_category_id = midNameToId(mid) || null;
      record.items[index].small_category = sm;
    });

    // 飲食店のレシートなら、外食から漏れた飲み物なども外食にそろえる
    unifyDiningReceiptItems(record.items, record.store, {
      targetIdx,
      isIncome: it => itemIsIncome(record, it, _incNames),
    });

    await dbPut('receipts', record);

    if (detailState.recordId === id) {
      detailState.record = JSON.parse(JSON.stringify(record));
      _renderDetail();
    }

    recatDoneIds.add(id);
    recatShownDoneIds.add(id);

    // 押されたボタン（統計一覧・カレンダー等）は必ず完了表示にする
    btn.classList.remove('spinning');
    btn.textContent = '✅';

    // 履歴タブの一覧を実際に開いているときだけ再描画してstore_brandバッジを即時反映
    // （タブが非表示でも history-list-view 自体の display は 'none' にならないため、タブの active も見る）
    const historyTab = document.getElementById('tab-history');
    const historyListView = document.getElementById('history-list-view');
    if (historyTab && historyTab.classList.contains('active')
        && historyListView && historyListView.style.display !== 'none') {
      // 再描画前にスクロール位置を保存
      const scrollY = window.scrollY;
      await loadHistory();
      // スクロール位置を復元
      window.scrollTo({ top: scrollY, behavior: 'instant' });
      // 再描画でボタンが差し替わるので、新しいボタンを取得して✅をセット
      const newBtn = historyListView.querySelector(`[data-id="${id}"] .recat-btn`);
      if (newBtn) {
        newBtn.classList.remove('spinning');
        newBtn.textContent = '✅';
      }
    }

  } catch(e) {
    if (_retryTimer) { clearInterval(_retryTimer); _retryTimer = null; }
    btn.classList.remove('spinning');
    if (isApiAbortError(e)) {
      // 中断：エラー扱いにせず、最初の再カテゴライズアイコンに戻す
      btn.innerHTML = recatIconHtml();
      btn.title = '再カテゴライズ（中断しました）';
      btn.dataset.cancelled = '1';
      return;
    }
    btn.textContent = '❌';
    btn.classList.add('error');
    const errMsg = `再カテゴライズ失敗：${toJapaneseGeminiError(e)}`;
    btn.title = errMsg + '（タップでコピー）';
    btn.dataset.errorMsg = errMsg;
    console.error('再カテゴライズエラー:', e);
  } finally {
    recatActiveCount--;
    apiWorkEnd();
  }
}
