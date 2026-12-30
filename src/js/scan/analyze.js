// レシート画像の解析
import { scanState } from '../state.js';
import { buildCategoryPrompt } from '../gemini/category-prompt.js';
import {
  apiWorkBegin, apiWorkEnd, callGeminiWithRetry, isApiAbortError, isApiWorkCancelled, makeApiAbortError,
} from '../gemini/client.js';
import { buildGeminiHttpError, toJapaneseGeminiError } from '../gemini/errors.js';
import { fileToBase64 } from '../gemini/image-compress.js';
import { getGeminiModel } from '../gemini/models.js';
import { INCOME_POINT_CAT } from '../income/income-categories.js';
import { incomeCategoryNames } from '../income/mixed-receipt.js';
import {
  _normalizeScannedIncomeItems, reconcileReceiptTax, stripTotalRowFromItems,
} from './receipt-normalize.js';
import { renderResult } from './scan-result.js';
import { _scanLocked, currentMode, selectedFile, selectedFiles, setScanLock } from './upload.js';
import { cleanStoreBrand, isNonStoreName, knownStoreBrandsPromptText } from '../stores/store-names.js';
import { unifyDiningReceiptItems } from '../stores/store-type.js';
import { debugNotice } from '../ui/notice.js';
import { requestNotificationPermission } from '../ui/notification.js';
import { showStatus } from '../ui/status.js';
import { promptSetup } from '../users/onboarding.js';
import { getCurrentUser } from '../users/users.js';

// ===== Gemini 解析 =====
export async function analyzeReceipt() {
  if (!getCurrentUser()) { promptSetup(); return; }
  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) { promptSetup(); return; }
  if (currentMode === 'single' && !selectedFile) { debugNotice('analyzeReceipt', 'レシート画像を選択してください', { currentMode }); return; }
  if (currentMode === 'multi' && selectedFiles.length === 0) { debugNotice('analyzeReceipt', 'レシート画像を選択してください（複数モード）', { currentMode }); return; }
  if (_scanLocked) { debugNotice('analyzeReceipt', '解析中・保存待ちのレシートがあります。保存するか「やり直す」を押してください'); return; }

  // 解析〜保存（または「やり直す」）まで新しい画像を受け付けない
  setScanLock(true, 'analyzing');

  // 初回のみ通知許可を求める
  await requestNotificationPermission();

  showStatus('loading');
  document.getElementById('analyze-btn').disabled = true;
  document.getElementById('result-preview').style.display = 'none';

  const _apiGen = apiWorkBegin();
  try {
    // 画像パーツ構築（通常 or 分割）
    // fileToBase64 内で縮小圧縮済み。mime_type は常に image/jpeg。
    let imageParts = [];
    if (currentMode === 'multi') {
      for (const f of selectedFiles) {
        const b64 = await fileToBase64(f);
        imageParts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
        await new Promise(r => setTimeout(r, 30)); // 1枚ごとにGC機会
      }
    } else {
      const base64 = await fileToBase64(selectedFile);
      imageParts.push({ inline_data: { mime_type: 'image/jpeg', data: base64 } });
    }

    await new Promise(r => setTimeout(r, 30)); // JSON化前にGC機会

    const categoryPrompt = buildCategoryPrompt();
    const categorySection = categoryPrompt
      ? categoryPrompt
      : `カテゴリ定義：
middle_category（中カテゴリ）: 野菜、肉類、魚介類、飲料、麺類、乳製品、パン、菓子、調味料、冷凍食品、その他 のいずれか
small_category（小カテゴリ）: 居酒屋メニューレベルの一般名称（例：じゃがいも、豚肉、緑茶、ビール、そうめん、牛乳、食パン）
メーカー名・ブランド名は使わない。判断困難な場合は middle_category="その他"、small_category="その他"`;

    const prompt = `このレシート画像を読み取り、以下のJSON形式のみで返してください。他のテキストは一切不要です。

{
  "store": "店舗名（レシートに記載の正式名称。例：アピタ名古屋）。店名が読み取れなければ null",
  "store_brand": "チェーン・ブランド名（地名・番号・支店名などを除いた共通名称。例：アピタ）。判別できなければ null",
  "date": "YYYY-MM-DD",
  "time": "HH:MM",
  "total": 合計金額(数値),
  "tax_type": "外税" または "内税"（判別できなければ null）,
  "tax_lines": [ { "rate": 税率(8 または 10), "tax": その税率の税額(数値) } ],
  "items": [
    {
      "name": "商品名（レシートの表記を省略せず正確に。黒・白・塩・糖などの修飾語も含めること）",
      "middle_category": "中カテゴリ",
      "small_category": "小カテゴリ",
      "quantity": 個数(整数。レシートに「2個」「×2」「2点」「@150×2」等の記載があればその数、なければ1),
      "unit_price": 単価(数値。「2コX単198」「@150×2」等の単価の記載があればその単価、なければ null),
      "tax_rate": 税率(軽減税率マーク「※」「＊」「軽」等が付いた商品や8%対象の商品は 8、それ以外の10%対象は 10、判別できなければ null),
      "price": 金額(数値、その商品行の合計金額＝単価×個数。レシートに印字されている行の金額を一字一句そのまま読む。税抜表示（外税）でも税込に換算・加算しないこと。税はアプリ側で tax_lines から配分する)
    }
  ]
}

${categorySection}

store_brand（チェーン・ブランド名）の抽出ルール：
- store（正式店舗名）から地名・番号・支店名・方角などを除いた、チェーン共通の名称を入れること
- 例：「アピタ名古屋」→「アピタ」、「イオン八事店」→「イオン」、「セブン-イレブン渋谷3丁目店」→「セブン-イレブン」
- 例：「マクドナルド梅田店」→「マクドナルド」、「スターバックスコーヒー表参道店」→「スターバックスコーヒー」
- 個人店で店名が読み取れている場合は store と同じ値を入れる
- 店名がレシートに印字されていない・読み取れない場合は store・store_brand とも null にする（商品カテゴリ名や「スーパー」「コンビニ」などの一般語、推測した名前で埋めないこと）
- 支店名・住所・電話番号だけで、チェーン名が分からない場合も store_brand は null
${knownStoreBrandsPromptText()}

注意：
- dateが読み取れない場合は今日の日付
- timeはレシートに購入時刻が記載されている場合のみHH:MM形式で入れる。読み取れない場合はnull
- 合計金額は税・割引をすべて反映した実際の支払い金額（税込み合計）。小計ではなく、レシートに「合計」「お買上金額」「お支払い金額」として印字されている金額
- 「合計」の後に「ポイント値引」「クーポン」などが続き「差引合計」「お支払い」等が印字されている場合は、その最終的な支払い額（差引合計）を total にする
- tax_type：商品の金額が税抜で、小計の後に「10%税額」「外税」「消費税」などの税額が加算されて合計になっている（小計＋税額＝合計）なら "外税"。商品の金額が税込で「内消費税」「(内税)」等と表示されているなら "内税"
- tax_lines：外税のとき、小計の直後〜「合計」の直前に印字された税率別の税額（例：「10%税額 ¥39」→ {"rate":10,"tax":39}）を入れる。ポイント値引などの後に「税率別の税額は以下を参照」等として再計算された税額欄は使わないこと。内税・不明のときは []
- 単価と個数の記載がある行は、price が 単価×個数 と一致するか必ず検算すること（例：「2コX単198」→ price は 396）
- 商品名は絶対に省略・短縮しないこと
- 同じ商品を複数個買った行は1つの item にまとめ、quantity に個数、price に行の合計金額を入れる（単価を price にしない）。個数・単価の補足行（例：「2個 × 単150」）は独立した item にしない
- 会員情報・税額明細・ポイント付与（獲得ポイント・ポイント残高）・「合計」「お会計」等の合計行はitemsに含めない
- 割引・値引・クーポン・ポイント利用（ポイント支払い・ポイント充当）の行は、それぞれ独立した item として price をマイナスの数値で入れる（例：「値引 −50」→ price: -50、「ポイント利用 300」→ price: -300）。元の商品の price からは差し引かず、商品行はレシートに印字された金額のままにする
- 割引系 item の name はレシートの表記どおり（例：「値引」「クーポン割引」「ポイント利用」）。quantity は 1
- 値引・クーポンの item の middle_category / small_category は、特定の商品に対する割引ならその商品と同じカテゴリ、レシート全体に対する割引なら price が最も大きい商品と同じカテゴリにする
- ポイント利用（ポイント支払い・ポイント充当）の item は収入として扱う：middle_category は "${INCOME_POINT_CAT}"、small_category は ""、"entry_type": "income" を付け、price はマイナスのまま
- ほかにも収入にあたる行（キャッシュバックなど）は、収入カテゴリ（${[...incomeCategoryNames()].map(c => `"${c}"`).join('、')}）から選んで middle_category に入れ、"entry_type": "income" を付けて price はマイナスにする。収入カテゴリは通常の商品には使わない
- 内税レシートでは items の price をすべて足した値が total（実際の支払い金額）と一致するようにする。外税レシートでは items の price の合計＋tax_lines の税額合計が total と一致する`;

    const _geminiUrl1 = `https://generativelanguage.googleapis.com/v1beta/models/${getGeminiModel()}:generateContent?key=${apiKey}`;
    const _geminiBody1 = JSON.stringify({
      contents: [{
        parts: [
          ...imageParts,
          { text: currentMode === 'multi'
            ? `これらの画像は1枚のレシートを分割して撮影したものです。上から順に読み取り、1つのレシートとして統合して解析してください。

${prompt}`
            : prompt
          }
        ]
      }]
    });
    // base64文字列を含む imageParts を即解放（最大メモリ使用箇所）
    imageParts = null;

    // ローディング表示を「解析中」に戻す（リトライ後の再表示用）
    const _restoreLoadingMsg1 = () => {
      const sp = document.querySelector('#status-loading span');
      if (sp) sp.textContent = 'Geminiで解析中...';
    };

    const res = await callGeminiWithRetry(
      _geminiUrl1,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: _geminiBody1 },
      {
        maxRetries: 5,
        baseDelayMs: 1000,
        onRetry: (attempt, delayMs, reason) => {
          const sec = Math.round(delayMs / 1000);
          showStatus('loading');
          const sp = document.querySelector('#status-loading span');
          const why = reason === 'quota' ? 'APIの使用制限（1分あたり）に達したため待機しています' : '混雑しているため再試行しています';
          if (sp) sp.textContent = `${why}… (${attempt}/5回目・${sec}秒後)`;
        }
      }
    );
    _restoreLoadingMsg1();

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw buildGeminiHttpError(res.status, err);
    }

    const data = await res.json();
    if (isApiWorkCancelled(_apiGen)) throw makeApiAbortError();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const clean = text.replace(/```json|```/g, '').trim();
    scanState.parsedData = JSON.parse(clean);
    stripTotalRowFromItems(scanState.parsedData);
    _normalizeScannedIncomeItems(scanState.parsedData);
    // 外税（税抜表示）レシートの税額を商品に配分し、単価×個数の読み違いを直す
    const _taxFix = reconcileReceiptTax(scanState.parsedData);
    // 店ブランドの表記ゆれを登録済みの表記に揃える（例：welcia → ウエルシア）。店名でないものは null
    scanState.parsedData.store = (scanState.parsedData.store && String(scanState.parsedData.store).trim() && !isNonStoreName(scanState.parsedData.store)) ? String(scanState.parsedData.store).trim() : null;
    scanState.parsedData.store_brand = cleanStoreBrand(scanState.parsedData.store_brand);
    // 飲食店のレシートなら、外食から漏れた飲み物なども外食にそろえる
    {
      const _incN = incomeCategoryNames();
      unifyDiningReceiptItems(scanState.parsedData.items, scanState.parsedData.store, {
        isIncome: it => it.entry_type === 'income' || _incN.has(it.middle_category),
      });
    }

    if (!scanState.parsedData.items || scanState.parsedData.items.length === 0) {
      scanState.parsedData = null;
      throw Object.assign(new Error('商品が検出されませんでした。レシートが正しく映っているか確認してください。'), { _custom: true });
    }

    renderResult(scanState.parsedData);
    setScanLock(true, 'waiting-save');
    showStatus('success', '解析完了！' + (_taxFix ? _taxFix + '。' : '') + '内容を確認して保存してください。');
    // 解析完了音（Web Audio API）
    try {
      const actx = new (window.AudioContext || window.webkitAudioContext)();
      const now = actx.currentTime;
      [0, 0.18].forEach((offset, i) => {
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.frequency.value = i === 0 ? 880 : 1100;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.3, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.25);
        osc.start(now + offset);
        osc.stop(now + offset + 0.25);
      });
    } catch(e) {}

  } catch (err) {
    document.getElementById('analyze-btn').disabled = false;
    setScanLock(false); // 解析に失敗したら、撮り直し・別の画像を選べるようにする
    if (isApiAbortError(err)) {
      // リロード・アプリへの復帰などで中断したときはエラー音を鳴らさない
      showStatus('error', '解析を中断しました（ページの再読み込み・アプリの切り替えなど）。もう一度お試しください。');
      return;
    }
    showStatus('error', toJapaneseGeminiError(err));
    // エラー音（下降・不協和）
    try {
      const actx = new (window.AudioContext || window.webkitAudioContext)();
      const now = actx.currentTime;
      [0, 0.2].forEach((offset, i) => {
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.frequency.value = i === 0 ? 440 : 330;
        osc.type = 'sawtooth';
        gain.gain.setValueAtTime(0.25, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.3);
        osc.start(now + offset);
        osc.stop(now + offset + 0.3);
      });
    } catch(e) {}
  } finally {
    apiWorkEnd();
  }
}
