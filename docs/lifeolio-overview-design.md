# Lifeolio 概要設計

## 採用方針

当面は本人専用として Mac で Lifeolio をホスティングする。Mac 上の Node.js が PWA の画面と API を提供し、本棚・章の要点・学習記録を既存の SQLite に保存する。Mac 停止中の利用はこの運用の対象外とする。元の機能要件は[要件定義書](requirements.md)を参照。

![Mac ホスティングとクラウド構成例](assets/lifeolio-hosting.png)

### 構成図（Mermaid）

```mermaid
flowchart LR
    subgraph Local["採用方針 · Mac で運用"]
        Phone["iPhone"] -->|"HTTPS · 接続は未設定"| Serve["Mac 上の Tailscale Serve"]
        Serve -->|"Mac 内の接続"| App["Mac 上の Lifeolio"]
        Browser["Mac のブラウザ"] -->|"localhost:4173"| App
        App <-->|読み書き| SQLite["SQLite"]
    end
    subgraph Future["比較用 · クラウドへのデプロイは現時点で予定なし"]
        Client["iPhone / Mac"] -->|HTTPS| Render["Render 上の Lifeolio"]
        GitHub["GitHub"] -.->|デプロイ| Render
        Render <-->|認証・読み書き| Supabase["Supabase"]
    end
```

| 項目 | 方針・状態 |
| --- | --- |
| Mac 上の利用 | ブラウザから `http://127.0.0.1:4173` を開く。既存の SQLite に登録した本を表示できる。 |
| iPhone からの利用 | Tailscale Serve 経由で同じ Mac に接続する案を採用する。接続設定と実機確認は未実施。 |
| データ共有 | 両端末が同じ API を通じて Mac 上の同じデータベースを読み書きする。 |
| 稼働条件 | Mac、Lifeolio サーバー、iPhone 用の接続経路が稼働している間に利用できる。 |

## iPhone の接続設計

Tailscale Serve は、Tailscale のプライベートネットワーク内で、Mac 上のサービスに HTTPS で接続できるようにするリバースプロキシ。iPhone は本人のネットワークに参加し、Serve にアクセスする。Serve はリクエストを Mac 上の Lifeolio に転送する。[Tailscale Serve 公式資料](https://tailscale.com/docs/reference/tailscale-cli/serve)

### どこでアクセスを確認するか

1. **Tailscale が接続元を確認する。** iPhone から Serve の URL を開ける端末を、自分の Tailscale ネットワーク内で許可した端末に絞る。ローカル版の Lifeolio はログイン画面を省略しているので、ここで利用者を絞る。
2. **Serve が Mac 内の Lifeolio に転送する。** Lifeolio は Mac 自身からのみ接続できるアドレス（`127.0.0.1:4173`）で待ち受ける。iPhone が Serve の HTTPS URL を開くと、同じ Mac 上の Serve が通信を Lifeolio に転送する。
3. **Lifeolio がリクエストの宛先と送信元を確認する。** `Host` はリクエスト先のホスト名。 `Origin` は、ブラウザから保存などのリクエストを送ったページのサイトを示す。たとえば iPhone で Serve の URL を開いて本を保存すると、ブラウザはその HTTPS サイトを `Origin` に入れる。現行版はローカルのアドレスを前提としているため、Serve で転送される `Host` を確認し、既存のローカル利用に加えて、設定した Serve の HTTPS URL からの操作を受け付けられるよう調整する。

### API の接続ルール

ブラウザは、本棚を読み込む `POST /list` と本を保存する `POST /save` を、画面を開いたサイトと同じ宛先に送る。画面と API を同じ URL で提供し、既存の JSON 形式を使う。Lifeolio は引き続き Mac 内の `127.0.0.1:4173` に限定して待ち受ける。

| 接続経路 | Lifeolio で確認する内容 |
| --- | --- |
| Mac から直接 | `Host` は `127.0.0.1:4173` または `localhost:4173`。API に `Origin` が付く場合は、同じホストとポートの HTTP URL と完全一致すること。 |
| iPhone から Serve 経由 | 設定された Serve の HTTPS URL 一つを許可する。 `Host` がその URL のホスト名と一致し、API の POST では `Origin` も設定済み HTTPS URL と完全一致すること。 |
| 検証に失敗 | 許可外の `Host`、不一致の `Origin`、Serve 経由の API POST で `Origin` がない場合は、データを操作する前に `403 Forbidden` を返す。 |

Serve の公開実装では、TCP 上の HTTP バックエンドに元の `Host` を渡し、`Origin` は書き換えない。この挙動に合わせ、SQLite 版では `TAILSCALE_SERVE_ORIGIN` に設定した HTTPS オリジンを照合する。判定には `Host` と `Origin` を使う。端末のアクセス許可は Tailscale のアクセスルールで管理する。Mac 上の Serve と iPhone を使った実測は未実施。[Tailscale のリバースプロキシ実装](https://github.com/tailscale/tailscale/blob/main/ipn/ipnlocal/serve.go#L1048)

実装後のテストでは、Mac の直接接続を維持しながら、許可 URL からの閲覧・保存が成功し、許可外の Host や Origin では本が保存されないことを確認する。最後に、Mac の画面を消した状態で iPhone から本を追加し、Mac で再表示できることを確認する。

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

この図は設定後の予定フロー。iPhone で架空の本を登録し、Mac で本棚を開き直すと同じ本が表示されることを実機で確認する。

## クラウド構成例

**クラウドへのデプロイは現時点で予定していません。**

将来 Mac の電源を切った状態でも利用する場合は、Render などで Node.js を動かし、Supabase Auth と PostgreSQL で本人認証とデータ保存を行う構成を比較対象とする。クラウド版へ切り替える場合は、認証と所有者ごとのアクセス制御を確認してから既存の SQLite データを移行する。
