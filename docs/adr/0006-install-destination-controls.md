# ADR: Install destination controls

- Status: Accepted
- Date: 2026-11-27
- Extends: [ADR 0004](0004-summary-and-execution-flow.md)

## Context

Summary と Flow はインストール先をスクリプトの記述どおり出していた（例: `$PREFIX/bin/tool`）。一方、`interface` は環境変数と CLI フラグを別の配列として、既定値があるときだけ保持していた。そのため利用者は、どの環境変数やオプションを変更すればインストール先が変わるのかを、レポートの別セクションから自分で突き合わせる必要があった。

## Decision

インストール先ごとに、その経路を決める環境変数・CLI オプション、およびスクリプトから静的に分かる既定値を `installs[].controls` として結び付け、Summary と Flow にも併記する。静的に決まらない既定値は推測せず、`unknown default` と明示する。

`AnalysisReport.version` は 1 のままとする。追加したのは `installs[].controls` であり、既存フィールドの削除や意味の変更ではない（ADR 0003）。

## Decision Details

- `installs[].controls` には、インストール先文字列が参照する変数（`kind: "environment"`）と、その変数へ代入する CLI オプション（`kind: "option"`）を記録する。
- シェルの組み込みパラメータ（`HOME` や `PATH` など、`interface.environment` が元から無視している名前）は制御元に含めない。
- 既定値はスクリプトに書かれているときだけ `defaultValue` に入れる。`${VAR:-default}` / `${VAR:=default}` は環境変数で上書きできるため `envOverride` にその変数名を入れる。単一の静的代入は値として示すが、環境変数では上書きできないため `envOverride` は `null` にする。`dirname` や URL ヘルパなど式由来の値は `defaultReason`（例: `dirname of $install_path`）に書き、経路を推測しない。
- 既定値が静的に決まらないときは `defaultValue: null`、`defaultReason: "unknown default"` とする。`$OPTARG` や他の単一変数への代入も既定値にしない。`defaultReason` はロケールにかかわらず英語のままにし、機械処理で照合できるようにする（Summary と Flow の文言はロケールに合わせる）。オプション自体の既定値はスクリプトに無いため、`defaultReason` は `unknown default` とする。
- Summary と Flow では、同じ変数の括弧書き説明を初出の一度だけ表示する（英語の例: `Installs to $PREFIX/bin/tool (PREFIX defaults to /usr/local; override with PREFIX=... or --prefix)`）。JSON の各 `installs[]` 要素には毎回 `controls` を含める。

## Alternatives Considered

- `AnalysisReport.version` を 2 にする案。フィールドの削除や意味の変更ではなく `controls` の追加であるため、ADR 0003 の規則に合わせて不採用。
- `$HOME` などの組み込み変数にも `unknown default` を付ける案。インストーラ固有の設定ではなく、要約が毎回長くなるため不採用。
- オプションの `defaultValue` に、そのオプションが代入する変数の既定値をコピーする案。オプション自体の既定値はスクリプトに書かれておらず推測になるため不採用。

## Consequences

- Summary と Flow で、インストール先とそれを変更する変数・オプション・既定値を一目で追える。
- 既定値が静的に分からない経路は、値を推測して埋めずに `unknown default` として正直に示される。
- `AnalysisReport` の既存コンシューマとの後方互換性が保たれる。

## Verification / Guardrails

1. テストはインラインのスクリプトと `tests/fixtures/` のローカルファイルだけを使い、ネットワーク取得はしない。
2. `tests/fixtures/installer.sh` の `$PREFIX/bin/tool` は、`PREFIX` の既定値 `/usr/local` と `--prefix` を `controls` に持ち、Summary / Flow では初出の 1 回だけ括弧で説明される。
3. 静的に既定値を決められない変数やオプションは `defaultValue: null`、`defaultReason: "unknown default"` となる。
