# ADR: Portal site (shxray.tiryoh.com)

- Status: Accepted
- Date: 2026-12-02

## Context

`shxray` は `curl | bash` のシェルを置き換える静的解析 CLI であり、ADR 0001 と ADR 0003 は、解析コア（`src/analyze/`）とレポート型（`AnalysisReport` v1）を将来の HTML ビューアと共有する前提で設計している。

今回、`shxray.tiryoh.com` として公式ポータルサイトを構築する。単なる紹介ページにとどまらず、訪問者がインストール前にツール自体の挙動をブラウザ上で体験でき、かつ `shxray` の設計原則（スクリプトを実行しない、外部ネットワーク通信を行わない、静的解析の事実をそのまま見せる）を Web 上でも一貫して守る構成が必要である。

## Decision

リポジトリ配下の `site/` に **Astro（静的出力・SSG）+ TypeScript Island（Web Worker）** でポータルサイトを実装し、Cloudflare Workers（Static Assets）で `shxray.tiryoh.com` として配信する。解析ロジックは `src/analyze/` を直接参照し、`sh-syntax@0.8.7`（`mvdan/sh` Wasm）をブラウザ内の Web Worker で実行する 100% クライアントサイド構成とする。

## Decision Details

- **静的出力とプリレンダリング**: Astro の完全静的ビルド（`site/dist/`）を採用する。トップページの初期サンプル（`tests/fixtures/installer.sh` 等）の解析結果はビルド時に `src/analyze/` から生成して HTML に埋め込み、Wasm の読み込み完了前および JavaScript 無効環境でも要約・フロー・詳細を読めるようにする。
- **ブラウザ内 Web Worker 解析**: インタラクティブな解析プレイグラウンドは `src/analyze/` と `sh-syntax@0.8.7` の Wasm を Web Worker 内で遅延起動して実行する。メインスレッドをブロックせず、入力スクリプトは一切サーバーへ送信・実行されない。
- **外部 URL 取得の非採用**: ブラウザから任意の URL を自動取得する機能は提供しない。サーバー側で `curl` とブラウザに別の中身を出し分ける偽装（Cloaking）や、閲覧者のネットワーク・IP を踏み台にされるリスクを避けるため、入力手段はテキスト貼り付けおよびローカル `.sh` ファイルの読み込み（`FileReader`）のみとし、その理由をワークベンチ下部にも明記する。
- **URL フラグメント受け口（将来の CLI 連携用）**: 将来 CLI からブラウザ版を開く用途に備え、`#s=<deflate-raw-base64url>[&name=<filename>][&variant=bash|posix]` のフラグメント読み込みに対応する。`#` 以降は HTTP サーバーへ送信されず、展開サイズ上限（256 KiB）で保護したうえで展開直後に `history.replaceState` で URL を `#workbench` へ戻す。
- **多言語対応**: `src/analyze/` の `locale`（`en` / `ja`）に合わせて、英語を既定（`/`）、日本語を `/ja/` として静的生成し、プレイグラウンド内でも解析出力言語を切り替えられるようにする。
- **ホスティングとセキュリティヘッダ**: Cloudflare Workers（Static Assets、`site/wrangler.jsonc`）で配信し、`site/public/_headers` により厳格な `Content-Security-Policy`（外部接続を遮断する `connect-src 'self'` 等）と `main.wasm` のキャッシュヘッダを付与する。本番デプロイおよび PR プレビューは `.github/workflows/deploy-site.yml` から `cloudflare/wrangler-action` で行う。
- **既存 CLI とガードレールの維持**: `src/analyze/` が `Deno.*` を参照しない制約、実インストーラ URL への fetch 記述を禁止するテスト（`tests/unit/architecture_test.ts`）、および `deno task compile` の単一バイナリビルドに影響を与えない。`sh-syntax` のバージョンは ADR 0002 と同じく `0.8.7` に固定する。

## Alternatives Considered

- **Vite + Vanilla TypeScript の単一ページ構成**: 最小構成だが、英語・日本語の静的ルート分離やドキュメントページ拡張・ビルド時 HTML プリレンダリングを自前で整える必要があるため不採用。
- **Deno ネイティブ SSG（Lume / Fresh）**: ツールチェーンを Deno 一本に揃えやすいが、Wasm と Web Worker のブラウザ向けバンドルおよび静的出力との相性で Astro（Vite ベース）に軍配が上がったため不採用。
- **GitHub Pages での配信**: 追加サービス不要だが、厳格な CSP や Wasm 向けカスタムレスポンスヘッダを `_headers` で制御できる Cloudflare Pages を選んだ。
- **サーバーサイド解析 API（Cloudflare Workers 等）**: Wasm をクライアントへ配信せずに済むが、ユーザーが入力したスクリプトを外部サーバーへ送信することになり、`shxray` のローカル完結・非送信の原則に反するため不採用。

## Consequences

- `src/analyze/` と `AnalysisReport`（version 1）が CLI と Web の単一の真実の源（Single Source of Truth）になる。
- ブラウザ側で約 4 MiB の `main.wasm` を初回プレイグラウンド利用時に取得するコストが発生する。ビルド時プリレンダリングと遅延ロード、Brotli 圧縮・長期キャッシュで体感影響を最小化する。
- `site/` ビルド用に Node.js 24（`.cursor` や開発環境で既に導入済み）と npm 依存が `site/` 配下に追加される。CLI 本体の依存・配布バイナリには影響しない。

## Verification / Guardrails

1. 既存の `deno fmt --check`、`deno lint`、`deno task check`、`deno task test`、`deno task compile` が引き続きすべて通る。
2. `site/` のビルド（`npm run build`）が成功し、静的 HTML 内に初期サンプルの解析結果が出力される。
3. ブラウザのネットワークタブで、プレイグラウンド実行時に自オリジン以外への通信が発生しない。
4. `site/public/_headers` が `connect-src 'self'` を含む CSP を宣言している。
