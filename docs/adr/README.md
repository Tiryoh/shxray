# ADRs

このディレクトリには Architecture Decision Record（ADR）を保存する。

- **命名規則**：`NNNN-short-kebab-case.md`
- **状態**：本文先頭に `Proposed`、`Accepted`、`Superseded` のいずれかを明記する。
- **更新規則**：実装完了後に `Proposed` から `Accepted` へ更新する。
- **不変性（1 ファイル＝1 判断）**：`Accepted` 後の本文は原則編集しない。
  - 判断を覆す場合は新しい ADR を作り、旧 ADR を `Superseded` にして相互リンクする。
  - 既存判断を拡張・補足する新しい設計判断も新しい ADR を作り、`Extends` / `Amends` で参照する。
- **対象外**：単なるバグ修正や誤検知修正は ADR に書かず、PR・コミット・テストに記録する。
- **言語**：タイトルは英語、本文は日本語で書く。

単なる実装メモではなく、「なぜその設計判断を採用したか」という意思決定の背景と理由を記録する。
