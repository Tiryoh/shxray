# ADR: Inline foreign-interpreter execution detection

- Status: Accepted
- Date: 2026-12-08
- Extends: [ADR 0003](0003-tui-first-with-structured-analysis.md), [ADR 0004](0004-summary-and-execution-flow.md)

## Context

`shxray` は `sh-syntax` によるシェル AST を解析してインストール先・権限昇格・ネットワーク取得・副作用を抽出している。しかし、シェルスクリプト内で `python3 -c '...'` や `node -e '...'` のように別言語インタプリタへインラインコードを渡す場合、そのコード文字列はシェル AST 上では単なる 1 つの文字列引数として扱われる。

その結果、たとえば `python3 -c "import subprocess; subprocess.run(['sudo', ...])"` のように別言語経由で権限昇格や外部コマンド実行・ダウンロードを隠蔽するパターンでは、従来の `shxray` は `sideEffects` にも既定の `Flow` にも残さず完全に見落としてしまう。一方で、`homebrew-install.sh` の `ruby -e "require 'erb'"` のように、実インストーラが依存モジュールの存在確認として正当にワンライナーを使うケースもあるため、過剰な `high` 誤警報を避けつつ「シェル静的解析では中身を検証できない不透明な実行」であることを正直に示す必要がある。

## Decision

主要な別言語インタプリタのインラインコード実行コマンドを検出し、`sideEffects`（新設 `SideEffectKind`: `"inline-interpreter"`）に記録するとともに、`Summary` と `Flow`（`steps` / `detailed` 双方）へ必ず残す。別言語コード自体の完全な構文解析は行わず、「不透明なインライン実行である」という事実を基本 `medium` で報告し、コード文字列内に高リスク語（補助ヒント）が含まれる場合のみ `high` へ引き上げてヒントを併記する。

`AnalysisReport.version` は `1` のままとし、`SideEffectKind` への `"inline-interpreter"` 追加という加法的変更にとどめる（ADR 0003）。

## Decision Details

- **対象インタプリタとインライン実行フラグ**:
  - `unwrapCommand` によりパス（`/usr/bin/python3` 等）やラッパー（`sudo`, `doas`, `env`, `exec` 等）を取り除いたコマンド名に対して以下を対象とする。
  - `python`, `python2`, `python3`, `python3.x`, `pypy`, `pypy3`：`-c`（結合ショートフラグ `-uc` や `-cCODE` 形式を含む）
  - `node`, `nodejs`, `bun`：`-e`, `--eval`, `-p`, `--print`
  - `deno`：`eval` サブコマンド
  - `perl`, `perl5`, `perl5.x`：`-e`, `-E`（`-pe`, `-ne`, `-i -e` 等の結合ショートフラグを含む）
  - `ruby`, `rubyX.Y`：`-e`（結合ショートフラグを含む）
  - `php`, `phpX.Y`：`-r`, `--run`
  - `lua`, `luajit`（バージョン接尾辞含む）：`-e`
  - `pwsh`, `powershell`：`-c`, `-Command`, `-e`, `-EncodedCommand`, `-enc`（大文字・小文字無視）
  - `osascript`：`-e`
- **意図的に対象外とする範囲（スコープ境界）**:
  - `awk` / `gawk` / `mawk` / `nawk` はシェル標準のテキスト処理で実インストーラに頻出するため対象外とする。
  - `python3 --version` や `node script.js` のようにインライン実行フラグを伴わない呼び出しは対象外とする。
  - パイプやヒアドキュメント経由の標準入力実行（`curl ... | python3`, `python3 - <<EOF`）および Python 等ターゲット言語自体の本格的な静的解析は本 ADR のスコープ外とする（将来対応するかどうかは未定）。
- **`severity` と補助ヒント**:
  - 基本 `severity` は **`medium`** とする（既存の `eval` / `shell-command-string` と同じ基準）。これにより `ruby -e "require 'erb'"` のような正当な環境確認を無闇に `high` にしない。
  - インラインコード文字列に対する軽量なパターン検査で以下の補助ヒントのいずれかに一致した場合、または PowerShell の `-EncodedCommand` / `-enc` が指定された場合は **`high`** に昇格する。
    - 権限昇格系：`sudo`, `doas`, `pkexec`, `setuid`, `seteuid`
    - 外部コマンド・プロセス実行系：`subprocess`, `os.system`, `os.popen`, `os.exec*`, `pty.spawn`, `child_process`, `execSync`, `spawnSync`, `shell_exec`, `passthru`, `proc_open`, `popen`, `system(`, `Kernel.exec`
    - ネットワーク通信系：`http://`, `https://`, `urllib`, `requests`, `http.client`, `socket`, `fetch(`, `curl`, `wget`, `Net::HTTP`, `LWP::`, `file_get_contents`
    - 動的評価・難読化系：`eval(`, `exec(`, `__import__`, `base64`, `b64decode`, `fromCharCode`, `atob`, `marshal`, `pickle`, `compile(`
  - 一致した補助ヒント語は `SideEffectFact.detail` および `FlowStep.text` に併記する。
- **Flow / Summary / Details への反映**:
  - `flow.steps` / `flow.detailed` に必ずステップを残す（関数本体・条件分岐・コマンド置換 `$(...)`・転送関数内でも省略しない）。`unresolved` フィールドに、別言語インラインコードの中身はシェル静的解析では検証できない旨を EN / JA で明記する。
  - `sudo python3 -c ...` のように権限ラッパーを伴う場合は、既存のラッパー修飾・カラー強調をそのまま適用する。
  - `summary.headline` に `"runs inline interpreter code"` を追加し、`summary.sentences` にも EN / JA で別言語インライン実行を含む旨の要約文を追加する。
  - `Details`（`--verbose` / Web Details）の `sideEffects` に `inline-interpreter` として出力する。

## Alternatives Considered

- **別言語のパーサ（Python / JS / Perl 等）を組み込んで中身を完全解析する案**: バイナリサイズ・Wasm バンドル容量・保守コストが大幅に増大し、難読化コードとのいたちごっこになるため不採用。不透明な実行自体を明示する方が `shxray` の「推測せず事実を示す」方針に合う。
- **すべての別言語インライン実行を一律 `high` にする案**: `homebrew-install.sh` の `ruby -e "require 'erb'"` のような正当な事前チェックも一律 `high` になり警告疲れを招くため、基本 `medium`・高リスクヒント一致時 `high` とした。
- **補助ヒントを一切出さない案**: `python3 -c` が単なるバージョン確認なのか `subprocess`＋`sudo` を含んでいるのかを既定表示で判断しにくくなるため、軽量な補助ヒントを併記する設計を採用した。

## Consequences

- `python3 -c` / `node -e` / `perl -e` / `ruby -e` / `php -r` 等に隠された処理が `sideEffects`・`Summary`・`Flow` に確実に露出し、利用者が手動確認すべき箇所を一目で把握できる。
- 補助ヒントは文字列パターンに基づく参考情報であり、難読化でヒントを回避された場合でも `medium` の `inline-interpreter` 検出と `unresolved` 注記が必ず残る。
- `src/analyze/` の純粋 TypeScript 制約および `AnalysisReport` version 1 の後方互換性を維持する。

## Verification / Guardrails

1. ユニットテストで `python` / `python3 -c`、`node -e`、`deno eval`、`perl -e` / `-E` / `-pe`、`ruby -e`、`php -r`、`lua -e`、`pwsh -EncodedCommand`、`osascript -e`、および `sudo` / `env` ラッパー経由・コマンド置換内の検出を確認する。
2. 補助ヒントなし（例: `ruby -e "require 'erb'"`）が `medium`、補助ヒントあり（例: `python3 -c "import subprocess; subprocess.run(['sudo', 'id'])"`）が `high` となり、EN / JA の Summary・Flow（`unresolved` 含む）・Details に反映されることをテストする。
3. 誤検知防止テストで `awk '{print $1}'`、`python3 --version`、`node script.js` が検出されないことを確認する。
4. 既存フィクスチャ（`homebrew-install.sh` 等）を含む全ユニット・E2E テストと `tests/unit/architecture_test.ts` が通ることを確認する。
