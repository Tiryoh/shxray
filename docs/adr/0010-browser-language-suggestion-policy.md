# ADR: Browser language switch suggestion policy

- Status: Proposed
- Date: 2026-12-24
- Extends: [ADR 0006](0006-portal-site.md)

## Context

ADR 0006 で構築した公式ポータルサイト（`shxray.tiryoh.com`）は英語（`/`）と日本語（`/ja/`）の静的ルートを持ち、ヘッダーおよびフッターに言語切り替えリンクを配置している。一方、検索結果や外部リンクから英語ページへ到達した日本語環境の訪問者（またはその逆）が、翻訳済みページの存在に気づきにくい課題がある。

しかし、言語設定に基づく自動リダイレクトは共有 URL の意図やユーザーの選択を損ない、モーダルや全幅バナーはコンテンツ閲覧を妨げる。さらに、提案の拒否・明示的な言語選択・ブラウザ優先言語の変更に伴う再評価をページ横断で扱う挙動は、単一 UI コンポーネントの実装詳細を超えたサイト全体の持続的なポリシーとなるため、その設計判断・状態遷移・ガードレールを明文化する必要がある。

## Decision

ポータルサイトでは**自動リダイレクトおよび画面を遮る UI を採用せず**、ブラウザの優先言語と現在のページの表示言語が異なる場合に限り、ヘッダーの言語切り替えボタン直下に控えめな吹き出し型ポップオーバーで翻訳済みページへの切り替えを提案する。

提案の表示可否・拒否・明示選択の永続化およびブラウザ優先言語変更時の再評価は、クライアントサイドの純粋な判定ポリシーと `localStorage` の単一状態レコードでページ横断的に一貫管理する。

## Decision Details

- **言語検出ポリシー（クライアント完結・外部推定なし）**:
  - `navigator.languages` を優先順位順に評価し、未設定・空配列・空白のみの場合は `navigator.language` へフォールバックする。IP アドレスや位置情報による言語推定および外部通信は行わない（ADR 0006 の `connect-src 'self'` を維持する）。
  - BCP 47 タグを正規化し、サイト対応ロケール群に対して「完全一致 → 言語+地域一致 → 言語+スクリプト一致 → 言語コード一致」の順で最初に一致したロケールを検出優先言語とする。
  - `ja-JP` → `ja`、`en-GB` → `en` のように地域コード付きタグを基本ロケールへ解決する一方、簡体字中国語（`zh-Hans` / `zh-CN` / `zh-SG` / `zh-MY` / 単独の `zh`）と繁体字中国語（`zh-Hant` / `zh-TW` / `zh-HK` / `zh-MO`）、および `sr-Latn` / `sr-Cyrl` などの明示スクリプト違いは混同しない。
- **表示条件（4 条件の AND）**:
  - 検出された優先言語に対応する翻訳済みページが現在のページに存在する。
  - 現在のページの表示言語と検出された優先言語が異なる。
  - 現在の検出優先言語に対して、ユーザーが過去にサジェストを明示的に拒否していない。
  - 現在の検出優先言語に対して、ユーザーが既に明示的に表示言語を選択していない。
- **状態遷移と永続化（`localStorage` + メモリフォールバック）**:
  - 永続化キーは `shxray:lang-suggestion` とし、`{ status: "dismissed" | "selected", preferredLang: string | null, selectedLang?: string }` の JSON を保存する。
  - 状態遷移は以下の通りとする:
    1. **初期状態（保存なし）**: 4 条件をすべて満たす場合のみ吹き出しを表示する。
    2. **拒否（`×` クリックまたは `Escape` キー）**: `{ status: "dismissed", preferredLang }` を保存して非表示にする。以降のページ遷移・再訪問でも `preferredLang` が同じ間は再表示しない。
    3. **明示選択（ヘッダー言語切替・フッター言語切替・サジェスト内リンクのクリック）**: `{ status: "selected", preferredLang, selectedLang }` を保存し、通常のリンク遷移を妨げずに非表示にする。`preferredLang` が同じ間は再表示しない（ワークベンチ内のレポート出力言語切替 `data-wb-locale` はページ表示言語の選択に含めない）。
    4. **優先言語の変更**: 現在のブラウザ設定から検出された `preferredLang` が保存済み `state.preferredLang` と異なる場合、過去の拒否・選択を新言語へ引き継がず表示条件を再評価する（`languagechange`・他タブからの `storage`・bfcache 復帰の `pageshow` イベントでも再評価する）。
  - `localStorage` が利用不可・例外送出（`SecurityError` / `QuotaExceededError` 等）・破損 JSON を保持している場合でも例外を外へ漏らさず、現在ドキュメント内のメモリ状態へフォールバックして通常閲覧および言語切り替えを維持する。
- **UI・アクセシビリティ・静的生成の制約**:
  - 吹き出しは既存の言語切り替えボタン（`.nav-lang`）直下に `position: absolute` で配置し、上向きキャレットの先端をボタン中央へ合わせる。表示ラベルは対象言語の自称（例: `日本語 → ×`、`English → ×`）のみとし、長い説明文は置かない。
  - 静的 HTML では `#lang-suggest` に初期 `hidden` 属性を付与し、クライアントスクリプト（Astro バンドル外部モジュール、インラインスクリプト不使用）でのみ表示を切り替えることで、CLS（レイアウトシフト）、Hydration mismatch、CSP 違反を防ぐ。
  - `role="region"` とロケール別の `aria-label`、装飾要素への `aria-hidden="true"`、`lang` / `hreflang` 属性、`Escape` 押下およびキーボードでの `×` 操作時の `.nav-lang` へのフォーカス復帰、モバイル幅収まり・`prefers-color-scheme: dark`・`prefers-reduced-motion` に対応する。
  - 既存の `<link rel="canonical">` および `<link rel="alternate" hreflang="...">` は変更せず、サジェストを閉じた後も通常の言語切り替えリンクを常に利用可能に保つ。

## Alternatives Considered

- **ブラウザ言語や `Accept-Language` に基づく自動リダイレクト（エッジ / クライアント）**: 共有 URL で意図した言語ページを直接開けなくなり、SEO のクローラ評価やユーザーの明示的意思を損なうため不採用。
- **画面上部の全幅バナーやモーダルダイアログ**: ページの閲覧体験を遮り、特にモバイルではファーストビューを圧迫しレイアウトシフトの要因にもなるため不採用。
- **`localStorage` に単純な真偽値（`dismissed=true`）のみを保存する案**: ブラウザの優先言語を別の対応言語へ変更した後に新しい言語の提案を再評価できないため、決定時の `preferredLang` を併せて記録する構造を選んだ。
- **外部 i18n / ポップオーバーライブラリの導入**: 静的サイトと厳格な CSP の最小構成（ADR 0006）を維持するため、外部依存を増やさず純粋な TypeScript と CSS で実装した。

## Consequences

- 多言語対応の存在をコンテンツ閲覧を妨げずに伝え、希望する訪問者がワンクリックで翻訳ページへ移動できる。
- 判定ロジックと DOM 制御が分離されているため、将来 3 言語以上（簡体字・繁体字中国語やドイツ語など）や一部未翻訳ページを追加しても同じポリシーで拡張できる。
- 初期 HTML で `hidden` としているため、JavaScript 無効環境では吹き出しは表示されない（既存のヘッダー・フッター言語切り替えリンクは引き続き機能する）。
- `localStorage` が制限された環境では、ページ再読み込みを跨いだ拒否状態の保持はできない（同一ドキュメント内ではメモリ状態で抑止する）。

## Verification / Guardrails

1. ユニットテスト（`site/tests/lang-suggest.test.ts`）で `navigator.languages` / `navigator.language` フォールバック、BCP 47 の地域・文字種区別（簡体字/繁体字・`sr-Latn`/`sr-Cyrl`）、4 つの表示条件、拒否・明示選択後の抑止、優先言語変更時の再評価、および `localStorage` 非対応・例外・破損 JSON 時の安全なフォールバックを検証する。
2. 静的ビルドテスト（`site/tests/build.test.ts`）で、ビルド済み HTML が `#lang-suggest` を初期 `hidden` で出力し、既存の `canonical`・`hreflang`・厳格な CSP（`script-src 'self'`、`connect-src 'self'`）および外部アセット非参照を維持していることを検証する。
3. `npm --prefix site run check`、`npm --prefix site run build`、`npm --prefix site test` がすべて通過する。
4. 実装とレビューが確定し本番へマージする段階で、本 ADR の Status を `Proposed` から `Accepted` へ更新する。
