# Lifeolio 概要設計書

## 採用方針

当面は本人専用として Mac で Lifeolio をホスティングする。Mac 上の Node.js が PWA の画面と API を提供し、本棚・章の要点・学習記録と、Money の目標・資産・引き落とし・予算・収支前提を既存の SQLite に保存する。Mac 停止中の利用はこの運用の対象外とする。本人の書名・教材・計画・日付・金額・支払先・目標値はソースに固定せず、保存データと入力から画面を構成する。元の機能要件は[要件定義書](requirements.md)を参照。

### 構成図（Mac のブラウザは2通りのアクセス方法）


<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/lifeolio-architecture-dark.png">
  <img src="assets/lifeolio-architecture.png" alt="Mac と iPhone の3つの通信経路。Macの直接HTTP、同じMacのServeを通るHTTPS、iPhoneからVPN経由のHTTPSが同じNode.jsとSQLiteに到達する。">
</picture>

[自己完結型 HTML 図](assets/lifeolio-architecture.html)（stack-diagram で作成。ロゴ: svgl、Gilbarbara、同梱の汎用アイコン。各ブランドはそれぞれの権利者に帰属。）

Mac のブラウザは **① localhost の URL で直接接続**、または **② Tailscale の HTTPS URL で同じ Mac 内の Serve を経由** のどちらでも利用できる。iPhone からは ③ Tailscale の HTTPS URL を使う。

```mermaid
flowchart TD
    subgraph Phone["iPhone（外出先など）"]
        Safari["Safari / PWA"]
        PhoneTS["Tailscale VPN"]
        Safari -->|"③ HTTPS URL"| PhoneTS
    end
    Network["端末間の VPN 通信<br/>WireGuard で暗号化"]
    subgraph Mac["自宅の Mac（ホスティング先）"]
        direction TB
        Browser["Mac の Chrome / Safari"]
        MacTS["Mac 上の Tailscale"]
        Serve["Tailscale Serve<br/>HTTPS 443 / TLS 終端"]
        App["Lifeolio / Node.js<br/>127.0.0.1:4173"]
        DB[("SQLite（共通データ）")]
        Browser -->|"① 直接 HTTP / localhost:4173"| App
        Browser -->|"② 同じ Mac の HTTPS URL"| Serve
        MacTS -->|"③ VPN からの HTTPS"| Serve
        Serve -->|"②・③ Mac 内 HTTP / 4173"| App
        App <-->|読み書き| DB
    end
    PhoneTS --> Network --> MacTS
```

| アクセス方法 | 実際の通信経路 | Tailscale は必要か |
| --- | --- | --- |
| ① Mac から直接 | Mac のブラウザ → `http://127.0.0.1:4173` → Node.js | 不要 |
| ② Mac から HTTPS | Mac のブラウザ → 同じ Mac の Tailscale Serve（443）→ Node.js（4173） | 必要。Mac の外へ往復する経路ではない |
| ③ iPhone から HTTPS | iPhone → Tailscale VPN → Mac の Tailscale Serve（443）→ Node.js（4173） | 必要。両方の端末が接続 |

①〜③で同じ Node.js と SQLite を使うため、データは共通。いずれも Mac が稼働していることが前提。

| 項目 | 方針・状態 |
| --- | --- |
| Mac 上の利用 | ① `http://127.0.0.1:4173` から直接、または ② 自分の Tailscale HTTPS URL から同じ Mac 内の Serve 経由で利用できる。 |
| iPhone からの利用 | Tailscale Serve 経由で同じ Mac に接続する。2026-12-27 に iPhone 実機で表示成功。 |
| データ共有 | 両端末が同じ API を通じて Mac 上の同じデータベースを読み書きする。 |
| 稼働条件 | Mac、Lifeolio サーバー、iPhone 用の接続経路が稼働している間に利用できる。 |

## iPhone の接続設計

Tailscale Serve は、Tailscale のプライベートネットワーク内で、Mac 上のサービスに HTTPS で接続できるようにするリバースプロキシ。iPhone は本人のネットワークに参加し、Serve にアクセスする。Serve はリクエストを Mac 上の Lifeolio に転送する。[Tailscale Serve 公式資料](https://tailscale.com/docs/reference/tailscale-cli/serve)

### 通信経路の詳細（現在の構成）

普段の HTTPS 通信に、端末間のプライベート VPN を組み合わせている。Tailscale の管理サーバーはログイン・端末情報・鍵の公開情報・アクセスルール等の配布を担い、Lifeolio の DB を保持しない。

```mermaid
flowchart LR
    subgraph Phone["iPhone"]
        Safari["Safari / PWA"]
        IOS["iOS ネットワークスタック"]
        VPNi["Tailscale（WireGuard）"]
        Safari -->|"HTTPS リクエスト"| IOS -->|"仮想 IP パケット"| VPNi
    end
    subgraph Network["Wi-Fi / モバイル通信・インターネット"]
        Route["直結できる場合は端末間で直接<br/>困難なら Peer Relay / DERP 等で中継"]
    end
    subgraph Mac["自宅の Mac"]
        VPNm["Tailscale（WireGuard）"]
        Serve["Tailscale Serve<br/>TCP 443 / TLS を終端"]
        Node["Node.js / Lifeolio API<br/>127.0.0.1:4173"]
        DB[("SQLite<br/>本棚・教材・学習記録")]
        VPNm -->|"復号した IP 通信"| Serve
        Serve -->|"Mac 内 HTTP"| Node
        Node <-->|"読み書き"| DB
        Chrome["Chrome / Safari"]
        Chrome -->|"① Mac 内 HTTP / localhost:4173"| Node
        Chrome -->|"② 自分の Tailscale HTTPS URL / 443"| Serve
    end
    VPNi <-->|"暗号化 WireGuard パケット"| Route
    Route <-->|"暗号化 WireGuard パケット"| VPNm
    Control["Tailscale 管理サーバー<br/>端末登録・鍵情報・接続ルール配布"]
    Control -.-> VPNi
    Control -.-> VPNm
```

- **名前解決（DNS）**：iPhone の Safari が Serve の名前を指定。MagicDNS により Mac の Tailscale IP を名前で参照できる。
- **VPN（ネットワーク層）**：iOS の通信は Tailscale のプライベート経路を通る。WireGuard で暗号化される。通信の条件により直結または中継になり、中継時も暗号化される。直結か中継かはその時の通信状況次第。
- **HTTPS（アプリケーション通信）**：Safari は TCP 443 の Tailscale Serve に HTTPS 接続する。Serve が証明書を提示し TLS を終端する。Mac 内だけの HTTP で Node.js の `127.0.0.1:4173` に転送する。
- **データ読み書き**：Node.js が同じ SQLite に対し、画面の取得、`POST /list`、`POST /save` 等を処理。レスポンスは逆経路で Safari へ返る。Mac からは localhost で直接、または同じ Mac 上の Serve 経由で同じサーバー・SQLite を利用するため、別の DB を同期する必要はない。

関連する公式資料：[MagicDNS](https://tailscale.com/docs/features/magicdns)、[接続方式](https://tailscale.com/docs/reference/connection-types)、[Control plane / Data plane](https://tailscale.com/docs/concepts/control-data-planes)、[Serve](https://tailscale.com/docs/features/tailscale-serve)。個別の Tailscale IP や DNS 名は公開リポジトリに記載しない。

### どこでアクセスを確認するか

1. **Tailscale が接続元を確認する。** iPhone から Serve の URL を開ける端末を、自分の Tailscale ネットワーク内で許可した端末に絞る。ローカル版の Lifeolio はログイン画面を省略しているので、ここで利用者を絞る。
2. **Serve が Mac 内の Lifeolio に転送する。** Lifeolio は Mac 自身からのみ接続できるアドレス（`127.0.0.1:4173`）で待ち受ける。iPhone が Serve の HTTPS URL を開くと、同じ Mac 上の Serve が通信を Lifeolio に転送する。
3. **Lifeolio がリクエストの宛先と送信元を確認する。** `Host` はリクエスト先のホスト名。 `Origin` は、ブラウザから保存などのリクエストを送ったページのサイトを示す。たとえば iPhone で Serve の URL を開いて本を保存すると、ブラウザはその HTTPS サイトを `Origin` に入れる。Serve が転送する `Host` とブラウザの `Origin` を照合し、既存のローカル利用と設定した Serve の HTTPS URL の両方からの操作を受け付ける。

### API の接続ルール

ブラウザは、本棚を読み込む `POST /list` と本を保存する `POST /save` を、画面を開いたサイトと同じ宛先に送る。画面と API を同じ URL で提供し、既存の JSON 形式を使う。Lifeolio は引き続き Mac 内の `127.0.0.1:4173` に限定して待ち受ける。

| 接続経路 | Lifeolio で確認する内容 |
| --- | --- |
| Mac から直接 | `Host` は `127.0.0.1:4173` または `localhost:4173`。API に `Origin` が付く場合は、同じホストとポートの HTTP URL と完全一致すること。 |
| Mac または iPhone から Serve 経由 | 設定された Serve の HTTPS URL 一つを許可する。 `Host` がその URL のホスト名と一致し、API の POST では `Origin` も設定済み HTTPS URL と完全一致すること。 |
| 検証に失敗 | 許可外の `Host`、不一致の `Origin`、Serve 経由の API POST で `Origin` がない場合は、データを操作する前に `403 Forbidden` を返す。 |

Serve の公開実装では、TCP 上の HTTP バックエンドに元の `Host` を渡し、`Origin` は書き換えない。この挙動に合わせ、SQLite 版では `TAILSCALE_SERVE_ORIGIN` に設定した HTTPS オリジンを照合する。判定には `Host` と `Origin` を使う。端末のアクセス許可は Tailscale のアクセスルールで管理する。Mac 上の Serve からの HTTPS 応答・API の読み取りと iPhone 実機での画面表示を確認済み。iPhone からの記録保存と Mac での再表示は別途確認する。[Tailscale のリバースプロキシ実装](https://github.com/tailscale/tailscale/blob/main/ipn/ipnlocal/serve.go#L1048)

実装後のテストでは、Mac の直接接続を維持しながら、許可 URL からの閲覧・保存が成功し、許可外の Host や Origin では本が保存されないことを確認する。最後に、Mac の画面を消した状態で iPhone から本を追加し、Mac で再表示できることを確認する。

### 初回接続の手順（Mac と iPhone）

Lifeolio を一般公開せず、本人の端末だけから同じ SQLite に接続する。ここでの URL・IP は例示であり、実際のものは各自の設定で確認する。

1. Mac に [Tailscale のスタンドアロン版](https://tailscale.com/docs/install/mac) をインストールする。iPhone には [Tailscale iOS 版](https://tailscale.com/docs/install/ios) をインストールし、VPN 構成を許可する。Mac と iPhone は同じ個人アカウント／tailnet でログインする（会社管理のネットワークは使わない）。Mac で必要に応じ Tailscale の Settings から CLI integration をインストールする。
2. [Tailscale 管理画面](https://login.tailscale.com/admin/machines) で端末を確認し、Lifeolio 用 Mac への TCP 443 を本人の iPhone に限るようにアクセスルールを設定・検証する。初期の全許可ルールを残したまま狭い許可を追加しても制限されない。既存 tailnet 全体のルールを無条件に置き換えず、他の用途への影響を確認して必要な変更だけを行う。[Grants の公式仕様](https://tailscale.com/docs/reference/syntax/grants) を参照。
3. HTTPS 証明書の発行前に Tailscale 側の Mac の機器名を個人名を含まない名称（例：`lifeolio-mac`）にする。証明書発行時にはホスト名と tailnet DNS 名が公開 CT ログに登録されるため、公開してよい名前を選ぶ。Web アプリの内容が公開されるわけではない。[HTTPS 公式手順](https://tailscale.com/docs/how-to/set-up-https-certificates) を参照。
4. アクセスルールを確認した後、Mac のターミナルで `tailscale serve --bg http://127.0.0.1:4173` を実行する。必要な場合は表示される公式 HTTPS 有効化画面で本人が承認する。`tailscale serve status` で **tailnet 内のみ**・転送先 `http://127.0.0.1:4173` を確認する。公開用の Funnel は使わない。
5. Lifeolio リポジトリの `.env` に Serve が表示した HTTPS URL を末尾のスラッシュなしで `TAILSCALE_SERVE_ORIGIN=https://lifeolio-mac.example-tailnet.ts.net` の形式で追加・更新する。他の設定は保持する。`.env` は Git 管理外とする。Lifeolio の待受は既存どおり `127.0.0.1:4173` を維持し、`npm start` で起動する（起動済みなら設定を反映するために再起動）。
6. iPhone の Tailscale を接続状態にし、Safari で Serve の HTTPS URL を開く。必要なら Safari の共有メニューから「ホーム画面に追加」。Mac の `http://127.0.0.1:4173` で編集した教材が iPhone でも表示されること、実際の復習として登録した記録が Mac の再表示時にも確認できることを検証する。通常利用時の DB に架空の学習記録を追加しない。
7. Wi-Fi を一時的に切りモバイル通信でも開けること、Tailscale を切ると同じ URL へアクセスできないことを確認する。Mac と Lifeolio サーバーが稼働していることが利用条件。Mac のスリープ・電源断中は利用できない。停止したい場合は、既存用途への影響を確認したうえで該当 Serve の公開を止める（コマンド例：`tailscale serve --https=443 off`）。

**現在の検証範囲（2026-12-27）**：許可済み Host／Origin と異なる Host／Origin の拒否を自動テストで確認。Tailscale の設定は本人の iPhone から Mac の TCP 443 に限定し、Serve の tailnet 限定表示、HTTPS 証明書の検証と HTTP 200、既存データの API 読み取り、iPhone 実機の表示成功を確認した。iPhone での保存後の Mac 反映・モバイル回線・Tailscale 切断時の拒否は未確認。

### 本の保存と Mac での再表示

```mermaid
sequenceDiagram
    actor Phone as iPhone の Safari
    participant Serve as Mac 上の Tailscale Serve
    participant App as Mac 上の Lifeolio
    participant DB as Mac 上の SQLite
    actor Mac as Mac のブラウザ

    Phone->>Serve: HTTPS URL で本棚を開く
    Note over Phone,Serve: Tailscale のアクセスルールで接続できる端末を制限
    Serve->>App: Mac 内の 127.0.0.1:4173 に転送
    App->>DB: 本棚を読み込む
    DB-->>App: 本棚データ
    App-->>Phone: Serve 経由で本棚を返す
    Phone->>Serve: 本を保存する
    Serve->>App: 保存リクエストを転送
    Note over Serve,App: Lifeolio が設定済みの Host・Origin を確認
    App->>DB: 本を保存
    App-->>Phone: Serve 経由で保存完了を返す
    Mac->>App: 本棚を開き直す（localhost）
    App->>DB: 同じ本棚を読み込む
    DB-->>App: 追加した本を含むデータ
    App-->>Mac: 更新された本棚を返す
```

この図は現在の構成での保存フロー。iPhone からの保存と Mac での再表示は、次に実際の学習記録を登録した時に確認する。架空の記録を実運用 DB に追加しない。

## クラウド構成例

**クラウドへのデプロイは現時点で予定していません。**

将来 Mac の電源を切った状態でも利用する場合は、Render などで Node.js を動かし、Supabase Auth と PostgreSQL で本人認証とデータ保存を行う構成を比較対象とする。クラウド版へ切り替える場合は、認証と所有者ごとのアクセス制御を確認してから既存の SQLite データを移行する。


## 学習時間の記録（ローカル版）

本別・自由学習の手入力は既存の `POST /save` で `session` を追加する。旧タイマー由来の学習履歴も同じ集計に含む。`POST /timer` は状態確認、開始、一時停止、再開、終了、破棄を受け付ける。終了時はリビジョンを照合し、セッションの保存と計測中状態の削除を一つのトランザクションで行う。Mac と iPhone は共有 SQLite を参照する。


## Money の画面と保存

ローカル版の `/#money` で目標・資産・クレカ・予算を表示する。Money の読み書きには既存の `POST /list` と `POST /save` を使う。各レコードは SQLite にイベントとして追記し、画面では種類と対象月・確認日に応じて最新の記録を採用する。目標・資産・支払先・家計カテゴリ・月次金額・特別費・完済後の減額は利用者の入力で追加・変更・現行設定から除外できる。保存値から計算する合計・差額は編集欄を持たない。編集は新しいイベントを保存し、過去の履歴は保持する。Money の保存はローカル版に限定する。[画面・API仕様](money-mvp.md)を参照。

月の積立目標も任意の項目名と金額で保存できる。旧イベントにある NISA/iDeCo の2値は読み取り時に同名項目へ変換し、利用者が編集して保存すると任意項目リストとして追記する。旧イベント自体は変更しない。
