# Lifeolio 開発ガイド

## 共通 Skill の参照先

[shikou0918/skills](https://github.com/shikou0918/skills) のローカルチェックアウトを直接参照する。共通 Skill はこのリポジトリにコピーしない。

1. `SKILLS_REPO` が設定されていればその値を使い、未設定なら `$HOME/project/skills` を使う。作業ツリーの位置には依存しない。
2. 依頼に合う Skill を選び、作業前に `${SKILLS_REPO:-$HOME/project/skills}/.agents/skills/<Skill名>/SKILL.md` を読む。同名のインストール済み Skill がある場合も、共通リポジトリの内容を優先する。
3. Skill 内の相対パスは、その Skill のディレクトリを基準に解決する。ローカルにない場合は上記 GitHub リポジトリの同じパスを確認する。参照できない場合は、必要な Skill 名と確認した場所を報告する。

## 工程ごとの選び方

| 作業 | Skill |
| --- | --- |
| 目的・利用者・要件・受け入れ条件の整理 | `requirements-definition` |
| 保存先や同期方式の比較、システム構成の検討 | `system-design` |
| 画面・処理・データモデルの概要設計 | `overview-design` |
| API 契約の設計 | `overview-api-design` |
| OpenAPI 仕様の生成・更新 | `openapi-spec-generation` |
| 画面構成・操作・状態遷移の設計 | `overview-ui-design` |
| 設計に基づくバックエンド実装 | `backend-implementation-from-design` |
| 設計に基づくフロントエンド実装 | `frontend-implementation-from-design` |

依頼に必要な工程だけを進める。設計資料は `docs/` にまとめ、決定事項・提案・未決事項を区別する。設計レビューから実装に進むのは、ユーザーが実装開始を明示した後とする。

## プロジェクトの前提

- Mac と iPhone で記録を同期し、Mac 停止中にも iPhone から記録できるようにする。クラウド版は本人認証と Supabase を使う。ローカル試用はログインなしの SQLite 構成でループバックに限定する。初回はオンライン専用とし、オフライン入力・教材の端末保存・復帰時の自動同期は対象外とする。
- README の現行方針を確認する。Reading Lab 時代の資料は参考として扱い、既存の `mock/` を可能な範囲で活用する。
- 作業前に `git status --short` を確認し、未コミットの変更を保護する。
- 公開リポジトリに個人の記録・教材・認証情報を含めない。デモとテストには架空のデータを使う。外部公開と本番反映には別途承認を得る。
- ディレクトリ構成や主要ファイルの役割を変更したら、同じ変更内で README.md の「ディレクトリ構成」も更新する。
