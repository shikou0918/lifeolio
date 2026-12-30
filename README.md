# Lifeolio（ライフォリオ）

**人生を、もっと豊かに。**

Lifeolio は、お金・健康・学習の記録を日々の行動につなげる、Mac と iPhone 向けの個人用 Web アプリ（PWA）です。現在は学習用の本棚と、ローカル版でカードの月別引き落とし額を確認できます。将来は各分野を単独で利用できるようにし、ホームでは、今日やることや目標の進み具合を確認し、猫のサポートキャラクターと一緒に次の一歩を考えられるようにします。

## Learning MVP v0.1 を試す

Node.js 24 以上で次を実行し、[Lifeolio](http://127.0.0.1:4173) を開きます。

```sh
npm ci
npm start
```

ローカルではログインなしで本棚が開きます。本を追加し、章ごとの要点を登録できます。学習の集計は「振り返り」で確認できます。初期状態ではローカルの SQLite に保存します。実 AI と Supabase は未接続です。[試用手順・仮仕様・テスト範囲](docs/learning-mvp.md) を参照してください。

### 表紙を検索する

「本を追加」または登録済みの本の「書籍情報を編集」で書名か ISBN を入力し、「表紙を検索」を押します。検索語は [Open Library](https://openlibrary.org/) に送信されます。候補が1件なら自動選択し、複数なら表紙を選べます。版や書名を確認して保存してください。未収録の場合は画像を手動で登録できます。

## モックを試す

リポジトリを取得し、[mock/index.html](mock/index.html) をブラウザで開きます。Mac ではリポジトリのルートから次のコマンドで起動できます。ビルドやパッケージのインストールは不要です。

```sh
open mock/index.html
```

1. 本棚で本を検索し、読みたい章を選びます。
2. 図解を再生し、一時停止やステップ送りで処理の流れを確認します。
3. 章にメモを書き、本を復習リストに追加します。

モックの入力内容は再読み込みで消えます。端末への保存や同期は画面上のシミュレーションです。詳しい操作は[モックのレビュー項目](docs/mock-review.md)を参照してください。

## 計画している機能

| 領域 | できるようにすること |
| --- | --- |
| Money | 収支を記録し、貯蓄・資産・投資・年収の推移を確認する |
| Health | 体重の7日平均、食事、筋トレ、睡眠を振り返る |
| Learning | 読書を中断した位置から再開し、疑問や解説を本の枠を越えてテーマ別に整理する |
| ホーム・目標 | 今日の行動や復習予定を確認し、週・月・四半期ごとに目標を振り返る |

## 保存と同期

Mac と iPhone で記録を同期し、Mac が停止中でも iPhone から記録できることを必須要件としています。全領域のデータの保存先に Supabase を採用します。初回リリースはオンライン専用です。記録の入力・保存や教材の閲覧にはインターネット接続が必要です。

このリポジトリは公開されています。実際の健康・金融データ、認証情報、書籍本文、個人のメモや教材、データベースはコミットせず、デモやテストには架空のデータを使います。

## ディレクトリ構成

```text
lifeolio/
├── .env.example             # Supabase の接続設定例
├── AGENTS.md                # AI エージェント向け開発ルール
├── README.md                # プロジェクト概要と起動手順
├── package.json             # 実行コマンドと依存関係
├── package-lock.json        # 依存パッケージのバージョンを固定
├── tsconfig.json            # TypeScript のビルド設定
├── scripts/dev.mjs          # 開発サーバーの起動・変更監視
├── server.ts                # HTTP サーバー、認証、教材生成 API
├── covers.ts                # 書名・ISBN から表紙を検索
├── storage.ts               # SQLite と Supabase への読み書き
├── learning/                # Learning MVP の画面と学習ロジック
│   ├── index.html           # 画面の入口
│   ├── app.ts               # 起動、画面遷移、共通の画面状態
│   ├── api.ts               # API 通信と保存の再送
│   ├── bookshelf.ts         # 本棚、目次、書籍と章の編集
│   ├── covers.ts            # 表紙検索、候補選択、画像の縮小
│   ├── coach.ts             # 最新の学習提案と実績に基づく根拠
│   ├── roadmap.ts           # 読書計画と読了目安、実際の本棚進捗
│   ├── money.ts             # カード引き落としの月次集計、記録、予算
│   ├── manual-study.ts      # 本別・自由学習の時間の手入力
│   ├── study.ts             # 教材、復習、振り返り
│   ├── library.ts           # 保存データから本棚と読書進捗を組み立てる
│   ├── dom.ts               # DOM 操作と HTML のエスケープ
│   ├── types.ts             # 書籍・教材・保存データの型
│   ├── examples.js          # 本棚と章のサンプル
│   ├── model.js             # 入力検証、復習日、週次集計
│   ├── style.css            # 学習画面のスタイル
│   ├── manifest.webmanifest # PWA の表示設定
│   ├── sw.js                # オンライン専用の Service Worker
│   └── icon.svg             # アプリアイコン
├── supabase/migrations/     # データベース定義とアクセス制御
├── tests/                   # 自動テスト
├── docs/                    # 要件定義、設計書、試用ガイド
└── mock/                    # 旧 Reading Lab の操作モック
```

学習画面は `mock/style.css` も共通スタイルとして読み込みます。`npm start` と `npm test` は実行前に型を検査し、`dist/` にサーバー実行用とブラウザ配信用の JavaScript を生成します。型検査とビルドだけを行うには `npm run build` を実行します。生成物とローカル試用時の `data/learning.sqlite` は Git の管理対象外です。

## 開発中の自動反映

`npm ci` の後に `npm run dev` を実行し、[開発版 Lifeolio](http://127.0.0.1:4174/) を開きます。終了は Ctrl+C です。4174番ポートが使用中の場合は新しい開発サーバーの起動に失敗します。

開発版はループバック限定で、起動ごとに一時ディレクトリにビルドとSQLiteを作ります。開発中の再起動では同じ開発DBを使い、コマンド終了時に削除します。接続設定は読み込まず、通常版の4173番ポート、`dist/`、`data/learning.sqlite` から分離しています。

CSSだけの変更はスタイルシートを交換し、入力中のフォームや表示位置を保ちます。TypeScript、JavaScript、HTMLなどを変えると、自動ビルド成功後に開発サーバーを再起動し、ブラウザを再読み込みします。これはページ全体を読み直すライブリロードで、JavaScriptの状態を保つHMRとは異なります。ビルドに失敗した場合はエラーをターミナルに出し、最後に成功した画面を配信したまま修正を待ちます。

## カード引き落としの月次集計

ローカル版の「お金」で、銀行の支払月ごとのカード引き落とし額を入力・訂正し、月次の合計と予算との差を確認できます。入力とAPIの仕様は [カード引き落としの月次集計](docs/money-mvp.md) を参照してください。

## テスト

Google Chrome をインストールし、`npm ci` の実行後にリポジトリのルートで `npm test` を実行します。テストには一時サーバーとメモリ上のデータベースを使います。

## Mac でホスティング

当面は Mac 上の Node.js と SQLite で運用します。iPhone から同じ本棚に接続する Tailscale Serve を設定し、実機での表示を確認済みです。本人の端末に限定したネットワーク内で利用します。クラウドへのデプロイは現時点で予定していません。[Lifeolio の概要設計と構成図](docs/overview-design.md)

Serve を使う場合は、許可する端末を tailnet のアクセスルールで絞り、`tailscale serve http://127.0.0.1:4173` を実行します。表示された HTTPS URL を末尾のスラッシュなしで `.env` の `TAILSCALE_SERVE_ORIGIN` に設定し、Lifeolio を再起動します。

## 開発資料

開発手順と[共通 Skill](https://github.com/shikou0918/skills) の参照方法は [AGENTS.md](AGENTS.md) にまとめています。

[Lifeolio の要件定義](docs/requirements.md) に、合意した機能構成、利用フロー、本棚の受け入れ条件と未決事項をまとめています。

Reading Lab 時代の参考資料は [旧要件定義](docs/reading-lab-requirements.md)・[旧概要設計](docs/reading-lab-overview-design.md)・[旧開発原則](docs/reading-lab-constitution.md) です。
