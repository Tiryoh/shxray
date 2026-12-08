# ADR: Invisible and control character detection and escaping

- Status: Accepted
- Date: 2026-12-08
- Extends: [ADR 0003](0003-tui-first-with-structured-analysis.md), [ADR 0004](0004-summary-and-execution-flow.md)

## Context

シェルスクリプトは見た目のテキストと実行されるバイト列が一致しない難読化・偽装手法の影響を受けやすい。代表例として以下がある。

- **BiDi 制御文字（Trojan Source / CVE-2021-42574 系）**: `U+202A`–`U+202E` や `U+2066`–`U+2069` 等により、コメントや文字列の見た目の順序を反転させ、実際に実行されるコマンドを隠す。
- **Unicode Tag 文字（`U+E0000`–`U+E007F`）**: 人間の目には一切表示されない領域に任意テキストやプロンプトインジェクションを埋め込む。
- **ゼロ幅・不可視書式文字（`U+200B`, `U+200C`, 絵文字結合外の `U+200D`, `U+2060`–`U+2064`, 非先頭 `U+FEFF`, `U+00AD`）**: 識別子・コマンドの見た目偽装や構文挙動の撹乱に悪用される。
- **C0 / C1 制御文字（`U+0000`–`U+001F`, `U+007F`, `U+0080`–`U+009F`）**: 生の `ESC`（`U+001B`）や `CSI`（`U+009B`）による端末エスケープ注入、単独の `CR`（`U+000D`）や `BS`（`U+0008`）による行上書き偽装を起こす。

従来の `shxray` は AST 上のコマンドだけを解析しており、コメントや文字列内に潜む不可視文字・制御文字を検出していなかった。また `src/render/escape.ts` の `escapeControls` は ASCII 制御文字（`< 0x20`, `0x7f`）のみを対象としており、BiDi・ゼロ幅・Unicode Tag・C1 制御文字が端末出力や Web 表示、AI 向けプロンプトにそのまま流れてしまう課題があった。

## Decision

ソース文字列全体に対する純粋な Unicode 文字スキャナを `src/analyze/` に追加し、検出結果を `sideEffects`（新設 `SideEffectKind`: `"invisible-char"`）および `summary`・`flow`・`Details` へ反映する。同時に、同じ分類テーブルに基づく可視化エスケープ関数 `escapeControls` を純粋関数として拡張し、CLI（`src/render/`）とポータルサイト（`site/`、Web HTML 表示・Terminal タブ・AI プロンプト整形）の双方で共有する。

`AnalysisReport.version` は `1` のままとし、`SideEffectKind` への `"invisible-char"` 追加という加法的変更にとどめる（ADR 0003）。

## Decision Details

- **対象カテゴリと `severity`（2 段階）**:
  - **`high`**:
    - BiDi 制御文字：`U+202A`–`U+202E`, `U+2066`–`U+2069`, `U+200E`, `U+200F`, `U+061C`
    - Unicode Tag 文字：`U+E0000`–`U+E007F`
    - 偽装・注入に直結する C0 / C1 制御文字：`U+0000` (NUL), `U+0008` (BS), 単独 `U+000D` (CR), `U+001B` (ESC), `U+007F` (DEL), `U+009B` (CSI)
  - **`medium`**:
    - ゼロ幅・不可視書式文字：`U+200B` (ZWSP), `U+200C` (ZWNJ), 絵文字結合外の `U+200D` (ZWJ), `U+2060`–`U+2064`, 非先頭 `U+FEFF`, `U+00AD` (SHY)
    - 上記以外の C0 / C1 制御文字（`U+0001`–`U+001F` のうち `\t`, `\n`, CRLF の `\r` を除くもの、および `U+0080`–`U+009F`）
- **誤検知防止の線引き**:
  - 正規の日本語（ひらがな・カタカナ・漢字・全角記号・全角スペース `U+3000`）は対象外とする。
  - 絵文字の異体字セレクタ（`U+FE0F`）は対象外とする。`U+200D`（ZWJ）は前後が絵文字構成文字（`\p{Extended_Pictographic}`、スキントーン修飾子 `U+1F3FB`–`U+1F3FF`、`U+FE0F`、地域指標 `U+1F1E6`–`U+1F1FF` 等）に挟まれる結合シーケンス内であれば除外し、それ以外の位置の `U+200D` のみを検出する。
  - CRLF（`\r\n`）の行末 `\r`（`U+000D`）は Windows 改行として除外し、直後が `\n` でない単独の `\r` のみを検出する。
  - ファイル先頭（オフセット 0）の `U+FEFF` は UTF-8 BOM として除外し、2 文字目以降の `U+FEFF` のみをゼロ幅文字として検出する。
  - `printf '\033[31m...'` のような通常の ASCII バックスラッシュ表記は対象外とし、生の制御文字コードポイントが埋め込まれている場合のみ検出する。
- **構文解析失敗時も含めたスキャンと行単位集約**:
  - ソース全体スキャンは `sh-syntax` の構文解析が失敗した場合でも実行し、`sideEffects` に記録する（不可視文字や NUL によって構文エラーが起きた場合も原因を見落とさないため）。
  - 大量の Tag 文字埋め込みによるノイズ爆発を防ぐため、1 行につき 1 件の `SideEffectFact` に集約し、その行の最高 `severity`・最初の出現位置（1-based line, column）・カテゴリ・代表的なコードポイント・総文字数を記録する。
- **Summary / Flow への反映**:
  - `summary.risk` は `sideEffects` の `severity` により自動的に引き上げる。
  - `summary.headline` に `"contains invisible or control characters"` を含め、`summary.sentences` にも英語・日本語それぞれで検出行数・文字数・代表コードポイントを示す要約文を追加する。
  - `flow.steps` と `flow.detailed` にも不可視文字検出を示すステップを追加し、`--verbose` なしの既定表示でも見逃さないようにする（多数行に及ぶ場合は代表行＋件数に集約する）。
- **純粋な可視化エスケープ関数の共有**:
  - 分類ロジックと `escapeControls(text, options?)` を `src/analyze/invisible.ts`（`Deno.*` 不使用）に置き、`src/analyze/mod.ts` および `src/render/escape.ts` から再エクスポートする。
  - BMP 範囲（`<= 0xFFFF`）は `\uXXXX`（4 桁小文字 16 進数、既存の `\u001b` 表現と互換）、補助面（`> 0xFFFF`）は `\u{xxxxx}` 形式で可視化する。
  - 既定では単一行出力向けに `\n` / `\t` / `\r` を含む C0 制御文字もすべてエスケープし、`{ preserveWhitespace: true }` 指定時のみ `\n`・`\t`・CRLF の `\r\n` を保持して複数行テキスト（AI プロンプト等）にそのまま適用できるようにする。絵文字結合内の `U+200D` はエスケープせず保持する。
  - `src/render/terminal.ts` に加え、`site/src/lib/format.ts`（Terminal タブ・AI プロンプト）、`site/src/lib/report-html.ts`（HTML レポート描画）、および `site/src/components/PortalPage.astro`（SSR 要約・注記）でも `escapeControls` を適用する。なお、`site/` のメインスレッドバンドルへ `sh-syntax`（Wasm）を引き込まないよう、`site/astro.config.mjs` / `site/tsconfig.json` に軽量エイリアス `@shxray/escape`（`src/render/escape.ts`）を設けて参照する。

## Alternatives Considered

- **すべての不可視文字・ゼロ幅文字を一律 `high` にする案**: ゼロ幅スペース等は Web ページからのコピー＆ペースト事故でも混入し得るため、視覚偽装・端末注入・不可視ペイロードに直結する BiDi / Tag / 偽装系制御文字を `high`、ゼロ幅・その他制御文字を `medium` とする 2 段階の方が実務上のトリアージに適する。
- **カテゴリごとに複数の `SideEffectKind`（`bidi-control`, `zero-width`, `unicode-tag`, `control-char`）を増やす案**: `SideEffectKind` の種別が細分化しすぎ、`AnalysisReport` のコンシューマが扱う分岐が増えるため、`"invisible-char"` に統一し `detail` にカテゴリとコードポイントを明記する方が簡潔。
- **`src/render/escape.ts` に独立したテーブルを持つ案**: 解析側の検出範囲と表示側のエスケープ範囲が乖離しやすく、`site/` から `@shxray/analyze` 経由で再利用できないため不採用。

## Consequences

- Trojan Source、Unicode Tag 埋め込み、生の ANSI エスケープや単独 CR による行上書き偽装を、`curl | shxray` の既定出力・`--verbose`・`--json`・ブラウザ版ワークベンチ・AI 連携プロンプトのすべてで検知・無害化できる。
- 正規の日本語・絵文字（ZWJ 結合含む）・CRLF・先頭 BOM に対して誤検知を起こさない。
- `src/analyze/` は引き続き `Deno.*` を一切参照しない純粋 TypeScript を維持する。

## Verification / Guardrails

1. ユニットテストで BiDi・ゼロ幅・Unicode Tag・C0/C1 制御文字の検出、`severity` 分類、行単位集約、構文エラー時の検出、EN/JA 要約・Flow 出力を検証する。
2. 誤検知防止テストで、日本語、絵文字（ZWJ 結合 `👨‍👩‍👧‍👦` / `👩‍💻`・`U+FE0F` 含む）、CRLF、先頭 BOM（offset 0）、`printf '\033[31m'` が検出されないこと、および非先頭 `U+FEFF`・単独 `\r`・絵文字外 `U+200D` が検出されることを検証する。
3. レンダラテストおよび `escapeControls` 単体テストで、BiDi・ゼロ幅・Tag・C1 制御文字が `\uXXXX` / `\u{xxxxx}` へ可視化エスケープされ、正規の日本語・絵文字 ZWJ が壊れないことを検証する。
4. `tests/unit/architecture_test.ts`（`Deno.*` 非参照）および既存フィクスチャ全 9 本で誤検知 0 件であることを確認する。
