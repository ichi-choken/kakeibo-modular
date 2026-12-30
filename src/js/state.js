// アプリ全体で共有する「書き換わる値」をまとめたファイル。
//
// ES Modules では import した変数へ直接代入できないため，複数のファイルから
// 書き換える値はここのオブジェクトに置き，`statsState.period = 'week'` のように更新する。
// 1つのファイルの中だけで書き換える値は，そのファイルの `let` に置いてよい（ここに増やさない）。

const now = new Date();

// 保存データとカテゴリ定義
export const dataState = {
  db: undefined,         // 現在のユーザーの明細DB（IndexedDB）。未接続なら undefined / null
  receiptsDirty: false,  // レシートを書き換えたら立つ。詳細を閉じたときに裏の一覧を描き直すために使う
  categoryDef: null,     // 中・小カテゴリ [{ id: "mid_xxx", middle: "野菜", small: ["じゃがいも", ...] }, ...]
  largeDef: null,        // 大カテゴリ [{ large: "食費", middles: [中カテゴリのid, ...] }, ...]
};

// 設定・バックアップ
export const settingsState = {
  prefs: null,           // 動作設定のキャッシュ。null にすると次回 localStorage から読み直す
  shareFileCache: null,  // 共有用に先に作っておくバックアップファイル
};

// モーダルの応答待ち・編集対象
export const dialogState = {
  deleteAuthResolve: null,       // ユーザー削除の認証待ち
  wipeConfirmResolve: null,      // データ全消去の確認待ち
  storeAddConfirmResolve: null,  // 似ている店舗名の確認待ち
  incomeCatEditIndex: null,      // 編集中の収入カテゴリ（null = 未選択）
  catEditMiddleIndex: null,      // 編集中の中カテゴリ（null = 新規）
  catEditSmallIndex: null,       // 編集中の小カテゴリ（null = 新規）
  catEditSmallMiddleIndex: null, // 小カテゴリ編集時の親の中カテゴリ
  skipNextCloseTopLayer: false,  // true なら次の popstate では画面を閉じない（閉じ処理が済んでいるとき）
};

// レシートの読み取り（追加タブ）
export const scanState = {
  parsedData: null,      // Gemini の解析結果（保存前）
};

// 手入力（追加タブ）
export const manualState = {
  items: [],             // { name, middle_category, middle_category_id, small_category, price }
  largeIdx: -1,          // 選択中の大カテゴリ（-1 = 未選択。保存後に自動で振り分ける）
  split: { on: false, count: 2 }, // 割り勘
};

// 履歴・レシート詳細
export const historyState = {
  calRecords: [],        // カレンダーに表示中のレシート
};
export const detailState = {
  recordId: null,
  record: null,          // 詳細に表示中のレシート（編集用の複製）
  itemIndex: null,       // 編集中の商品
  context: 'history',    // 'history' | 'stats'（どのタブから開いたか）
};

// 集計タブ
export const statsState = {
  chart: null,           // Chart.js のインスタンス
  period: 'yearmonth',
  statType: 'expense',   // 'expense' | 'income'
  groupMode: 'category', // 'category' | 'store' | 'track'（track はカテゴリ追跡）
  chartType: 'pie',
  drillLarge: null,      // 掘り下げ中の大カテゴリ
  drillMiddle: null,     // 掘り下げ中の中カテゴリ
  isDrill: false,
  chartMap: {},
  chartTitle: '',
  storeRecords: [],      // 店別モードのタップ処理用
  yearlyYear: now.getFullYear(),
  smallSel: null,        // 選択中の小カテゴリ {middle, small}（カテゴリ別・追跡の両モードで記録）
  pendingDrill: null,    // モード切り替え後に掘り直す位置（setGroupMode → loadStats）
  loadSeq: 0,            // loadStats() の呼び出し番号。追い越されたら古い処理を打ち切る
};

// カテゴリ追跡（集計タブの折れ線グラフ）
export const trackState = {
  path: [],              // 追跡中の階層 [{ kind: 'top'|'middle'|'small', name, match(item) }]
  drillState: null,      // { large, middle, small }（どこまで掘っているか）。期間変更後の掘り直しに使う
};
