# 家計簿アプリ（複数ファイル構成版）

レシートを撮るだけで商品ごとに分類・集計する家計簿 Web アプリ．単一 HTML で作っていた [kakeibo](https://github.com/ichi-choken/ichi-choken.github.io/tree/main/kakeibo) を，保守しやすいように機能ごとのファイルへ分割したものです．

機能・見た目・保存データの形式は元の版（2026-12-10 12:04 版）と同じです．機能の一覧は [docs/機能概要.md](docs/機能概要.md) にあります．

## 考え方

**書くときは複数ファイル，配るときは1つの HTML．**

- `src/` を編集し，`npm run build` で `dist/index.html` にまとめる
- できあがる HTML は単独で動くので，GitHub Pages に置くことも，スマホで直接開くこともできる
- 配信が1ファイルなので，キャッシュで新旧のファイルが混ざらない

## 使い方

Node.js 20 以上が必要です．

```bash
npm install
npm run dev      # http://localhost:5173/ で確認．保存 → 再読み込みで反映
npm run check    # 静的検査とテスト
npm run release  # 検査 → APP_BUILD を現在の日本時間に更新 → dist/index.html を作成
```

## 構成

```text
src/
├── html/    index.html（全体の骨組み），tabs/（各タブ），modals/（各モーダル）
├── css/     main.css が読み込み順を決める
├── data/    初回起動時のお試しデータ（アプリのインポートでも読み込める）
└── js/
    ├── main.js      起動処理
    ├── state.js     複数のファイルから書き換える値
    ├── bridge.js    HTML の onclick などから呼ぶ関数の登録
    ├── version.js   APP_BUILD
    ├── core/        IndexedDB，「戻る」制御，HTML エスケープ
    ├── ui/          通知，タブ，効果音などの共通部品
    ├── gemini/      API 呼び出し，プロンプト，画像圧縮
    ├── scan/        レシートの読み取りと保存
    ├── manual/      手入力
    ├── receipts/    金額計算，レシート詳細・編集
    ├── recat/       再カテゴライズ
    ├── history/     履歴（リスト・カレンダー・検索）
    ├── stats/       集計
    ├── track/       カテゴリ追跡
    ├── categories/  支出カテゴリ
    ├── income/      収入カテゴリ
    ├── stores/      店舗名
    ├── settings/    設定
    ├── backup/      エクスポート・インポート
    └── users/       ユーザー，初回案内，削除ロック
scripts/   build（結合），dev（確認用サーバー），stamp（版の更新）
tests/     npm test で動くテスト
```

各 JS ファイルの先頭に，そのファイルの役割を1行で書いています．

## 変更するときの決まり

- **共有する値は `state.js` に置く．** import した変数には代入できないため，複数のファイルから書き換える値は `statsState.period = 'week'` のように更新する．1つのファイルの中だけで使う値は，そのファイルの `let` でよい．
- **`onclick` などで呼ぶ関数は `bridge.js` に登録する．** 登録を忘れると `npm test` が失敗する．
- **関数を後から上書きしない．** 処理を足すときは，元の関数の中に書くか，別の関数で包む．
- **読み込んだだけで画面や保存データに触れない．** イベントの登録は `initXxx()` に書いて `main.js` から呼ぶ．Node のテストから import できる状態を保つため．
- **モーダルを開くときは `_pushNavState()` を呼び，閉じる処理は `core/navigation.js` の `_closeTopLayer()` に足す．** 戻るボタンと Esc で閉じられるようにするため．

## 公開するときの注意

保存データ（IndexedDB・localStorage）はドメインごとに共有されます．`ichi-choken.github.io` の下に公開すると，元の家計簿と**同じデータを読み書きします**．並行して試すときは，先に元の版でエクスポートしてバックアップを取ってください．

また，リポジトリ名を `kakeibo` にして GitHub Pages を有効にすると，元の版の URL と重なります．

## ライセンス

MIT License
