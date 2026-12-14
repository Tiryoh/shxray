# ADR: CLI web handoff (--web, --no-browser, and --copy)

- Status: Accepted
- Date: 2026-12-14
- Extends: [ADR 0003](0003-tui-first-with-structured-analysis.md), [ADR 0006](0006-portal-site.md)

## Context

ADR 0006 で公式ポータルサイト（`shxray.tiryoh.com`）を構築し、URL フラグメント（`#s=<deflate-raw-base64url>[&name=<filename>][&variant=bash|posix]`）からスクリプトをブラウザ内で展開・解析する受け口を実装した。フラグメント（`#` 以降）は HTTP 仕様上サーバーへ送信されず、展開直後に `history.replaceState` で `#workbench` に書き換わる。

CLI の既定出力はターミナル要約と実行フローだが、行番号ジャンプや Details タブの横断、Ask AI 連携をブラウザのワークベンチでそのまま使いたい場面がある。また、SSH 先などのヘッドレス環境では長い圧縮 URL をそのまま端末へ流し込むと折り返されて扱いにくいため、端末ハイパーリンク（OSC 8）や端末経由クリップボードコピー（OSC 52）にも対応できると利便性が高い。一方で、`shxray` の原則（スクリプトを実行しない・外部サーバーへ送信しない・非 TTY / `--plain` / `NO_COLOR` では制御シーケンスを出さない）を厳格に保つ必要がある。

## Decision

CLI に `--web`、`--no-browser`、`--copy` の 3 オプションを追加する。

- `--web`: 入力スクリプト（ファイルまたは stdin）を `deflate-raw` + base64url で圧縮したフラグメント付き URL を生成し、既定ブラウザで開く（ターミナル要約は出力しない）。
- `--no-browser`: `--web` と併用し、ブラウザを起動せず URL を標準出力へ出力する（`gh browse --no-browser`、`gcloud --no-browser`、`jupyter --no-browser` の慣例に揃える）。
  - stdout が TTY かつ `--plain` / `NO_COLOR` でないときは、短いラベル（例: `Open installer.sh in shxray.tiryoh.com` / 日本語: `shxray.tiryoh.com で installer.sh を開く`）に **OSC 8 ハイパーリンク** を貼って出力する。
  - stdout が非 TTY（パイプ・リダイレクト）、または `--plain` / `NO_COLOR` のときは、制御シーケンスを一切含まない**生の URL 1 行**を出力する（ADR 0003 準拠）。
- `--copy`: `--web` と併用するオプトイン機能として、**OSC 52**（`\x1b]52;c;<base64(url)>\x1b\\`）で URL を端末のクリップボードへコピーする（既定 OFF とし、ユーザーの既存クリップボードを無断で上書きしない）。

## Decision Details

- **URL 生成仕様（ADR 0006 の受け口と完全互換）**:
  - 既定のベース URL は `https://shxray.tiryoh.com` とする。環境変数 `SHXRAY_WEB_URL` で上書き可能とし（ローカルプレビュー・PR プレビューでの検証用）、`http://` または `https://` スキームのみ許可して末尾スラッシュを正規化する。
  - ロケール解決（`--lang` / `LC_ALL` / `LC_MESSAGES` / `LANG` / `LANGUAGE`）に従い、`ja` のときは `<base>/ja/#...`、`en` のときは `<base>/#...` とする。
  - フラグメント形式は `#s=<deflate-raw-base64url>&name=<basename>&variant=<bash|posix>` とする。
  - `name` には入力ファイルパスの `basename` のみ（stdin の場合は `stdin.sh`）を載せ、ローカルのディレクトリ構成を URL に含めない。
  - 圧縮・URL 組み立て・OSC 8 / OSC 52 フォーマットは `Deno.*` に依存しない純粋関数（Web 標準 `CompressionStream("deflate-raw")`）として切り出し、`site/src/lib/fragment.ts` の `parseScriptFragment` と可逆であることをテストする。
- **OSC 8 / OSC 52 の安全ガード**:
  - OSC 8 の表示ラベルに含まれるファイル名は `escapeControls` で無害化し、URL 側に制御文字が含まれないことも検証する。
  - OSC 52 は対話端末（TTY）かつ `--plain` / `NO_COLOR` でないときのみ stderr（TTY 接続先、stdout パイプを汚さない）へ送出する。非 TTY や `--plain` / `NO_COLOR` で `--copy` が指定された場合は制御シーケンスを送出せず、stderr にスキップ理由を通知する。
  - 端末側の OSC 52 ペイロード上限（多くの端末・tmux で約 74 KiB〜100 KiB）を考慮し、base64 エンコード後が 72 KiB（73,728 文字）を超える場合は OSC 52 送出をスキップして stderr に案内を出す。
- **サイズ上限とエラー処理**:
  - 受け口の上限（展開前 `s` 最大 65,536 文字、展開後最大 256 KiB）を超過する場合は URL を生成せず、ローカルの `.sh` ファイル読み込みを案内するエラーを stderr に出して終了コード `1` で終了する。
  - Windows 環境でブラウザ起動を行う場合はコマンドライン引数長制限（約 32 KiB）を考慮し、URL 全体が 30,000 文字を超える場合は自動起動を行わずフォールバック出力に切り替える。
- **オプションの検証・排他**:
  - `--web` と `--json` は出力モードが異なるため併用不可とし、usage エラー（終了コード `1`）を返す。
  - `--no-browser` および `--copy` は `--web` なしでは使用不可とし、usage エラー（終了コード `1`）を返す。
- **ブラウザ起動の安全性と権限設計**:
  - ブラウザ起動は `Deno.Command` へ引数配列を直接渡して行い、シェル（`sh -c` や Windows の `cmd /c start`）は一切経由しない。これにより、URL 内の `&name=...` 等がコマンド区切りとして解釈されるインジェクション経路を構造的に防ぐ。
    - macOS (`darwin`): `open <url>`
    - Linux (`linux`): `xdg-open <url>`（WSL 環境または `xdg-open` 不在時は `wslview <url>` を試行）
    - Windows (`windows`): `rundll32 url.dll,FileProtocolHandler <url>`
  - `deno.json` の `compile` タスクおよび `.github/workflows/release.yml` の `deno compile` に付与する実行権限は、ランチャーバイナリの**絶対パス**（macOS: `/usr/bin/open`、Linux: `/usr/bin/xdg-open`, `/usr/local/bin/xdg-open`, `/run/current-system/sw/bin/xdg-open`, `/usr/bin/wslview`, `/usr/local/bin/wslview`）に厳格限定する（無制限の `--allow-run` は付与しない）。絶対パス指定にすることで `$PATH` ハイジャックを防ぎ、未導入コマンドに対する Deno 起動時の `Info Failed to resolve ...` 警告が stderr に漏れるのも防ぐ。
  - SSH 環境や `DISPLAY` / `WAYLAND_DISPLAY` 不在・ランチャー不在・実行権限未付与などでブラウザを起動できなかった場合は、クラッシュさせず stderr に理由を出したうえで `--no-browser` と同じ形式で URL（TTY なら OSC 8 リンク、非 TTY / `--plain` なら生 URL）を出力して終了コード `0` でフォールバックする。
- **プライバシー上の注意の明記**:
  - `#` 以降のフラグメントは HTTP サーバーへ送信されない一方、ブラウザ起動時のローカルプロセス引数には一時的に渡る。機密情報を含むスクリプトへの配慮として、この性質を `--help` に記載する。

## Alternatives Considered

- **OSC 52 を既定 ON＋`--no-clipboard` で無効化する案**: SSH 作業では便利だが、ユーザーが予期せず既存のクリップボード内容を上書きされるリスクがあるため、明示的なオプトイン（`--copy`）を採用した。
- **OSC 8 のラベルに長い URL 文字列そのものを出す案**: 圧縮済み URL は数千〜数万文字に及ぶため端末の表示領域を大きく圧迫する。TTY では短いクリック可能ラベルとし、生 URL が必要な場合は `--plain` またはパイプで取得できる設計とした。
- **`--web` 実行時にターミナル要約も同時に出力する案**: `--web` は `--json` と並ぶ出力モード切替として責務を絞る方が一貫性があり、`--web --no-browser` の出力をパイプで受け取る用途とも衝突しないため不採用。
- **Windows で `cmd /c start "" <url>` を使う案**: URL フラグメント中の `&` が `cmd.exe` のコマンド連結演算子として解釈される危険があるため不採用。
- **無制限の `--allow-run` を配布バイナリに付与する案**: 「入力スクリプトを一切実行しない」安全性の保証を弱めるため不採用とし、ランチャー 4 コマンドに限定した。

## Consequences

- `curl -fsSL https://example.com/install.sh | shxray --web` の 1 コマンドで、外部サーバーへスクリプトを送らずにポータルサイトのワークベンチへ直結できる。
- SSH 先でも `shxray --web --no-browser`（OSC 8 クリック）や `shxray --web --no-browser --copy`（OSC 52 コピー）、`shxray --web --no-browser --plain`（生 URL）を用途に応じて使い分けられる。
- 非 TTY・`--plain`・`NO_COLOR` で制御シーケンスが出ない ADR 0003 の保証がそのまま維持される。
- 配布バイナリの権限にランチャー限定 `--allow-run` が加わるが、シェルや入力スクリプトの実行権限は引き続き一切持たない。

## Verification / Guardrails

1. ユニットテストで URL 組み立て（`en` / `ja` パス、basename 抽出、`bash` / `posix` variant、`SHXRAY_WEB_URL` バリデーション、サイズ上限超過エラー）、OSC 8 / OSC 52 フォーマット（エスケープ・上限ガード）、および `site/src/lib/fragment.ts` との可逆ラウンドトリップを検証する。
2. E2E テスト（`tests/e2e/cli_test.ts`）で `--web --no-browser`（ファイル引数・stdin・`--lang ja`・`--posix`・`SHXRAY_WEB_URL`・非 TTY での生 URL 出力とエスケープ非混入）、`--web --no-browser --copy`（非 TTY 時の安全なスキップ）、および排他エラー（`--web --json`、`--no-browser` / `--copy` 単独）を検証する。
3. `deno compile`（`tests/e2e/compile_test.ts` および `.github/workflows/release.yml`）がランチャー限定の `--allow-run` でビルド・スモーク通過することを確認する。
4. `tests/unit/architecture_test.ts`（`src/analyze/` の `Deno.*` 非参照）に影響がないことを確認する。
