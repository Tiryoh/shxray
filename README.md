# shxray

Inspect a shell installer script without running it.

`shxray` replaces the shell in `curl -fsSL https://example.com/install.sh | bash`.
It parses POSIX sh / Bash with [`sh-syntax`](https://github.com/un-ts/sh-syntax)
(the Wasm build of [`mvdan/sh`](https://github.com/mvdan/sh)) and prints what the
script would do: supported OS and CPU architectures, flags and environment
variables, install paths, privilege escalation, downloads, checksums, and
risky patterns such as `eval`, `curl | sh`, and `rm -rf`.

The script is never executed.

## Usage

```bash
curl -fsSL https://example.com/install.sh | shxray
cat install.sh | shxray
shxray path/to/install.sh
shxray --json path/to/install.sh
shxray --verbose path/to/install.sh
shxray --web path/to/install.sh
shxray --web --no-browser --copy path/to/install.sh
```

With no file argument, `shxray` reads stdin. If stdin is a terminal, it prints
help instead of waiting for a script.

## Install

Download a standalone binary (`linux-x86_64`, `linux-aarch64`, `darwin-x86_64`, `darwin-aarch64`) and `SHA256SUMS` directly from [GitHub Releases](https://github.com/Tiryoh/shxray/releases/latest).

Or use the POSIX installer script (verifies SHA-256 and installs to `$HOME/.local/bin` without `sudo`):

```bash
curl -sSfL https://raw.githubusercontent.com/Tiryoh/shxray/main/install.sh | sh
```

From a clone of this repository:

```bash
deno install --allow-read --allow-env -n shxray src/main.ts
```

Run without installing:

```bash
deno run --allow-read --allow-env src/main.ts path/to/install.sh
```

Single binary (see [deno compile](#deno-compile)):

```bash
deno task compile
./dist/shxray path/to/install.sh
```

## Options

| Flag | Description |
| --- | --- |
| `--json` | Print the versioned analysis report as JSON |
| `--verbose` | After the summary and flow, print the detailed flow and per-category details |
| `--web` | Compress the script into a `#s=` URL fragment and open it in the browser workbench (`shxray.tiryoh.com`; override host with `SHXRAY_WEB_URL`) |
| `--no-browser` | With `--web`, print the URL instead of launching the browser (OSC 8 hyperlink on TTY; raw URL on pipes / `--plain` / `NO_COLOR`) |
| `--copy` | With `--web`, copy the generated URL to the clipboard via OSC 52 on an interactive TTY |
| `--lang <en\|ja>` | Output language (`en` or `ja`). Defaults to `LC_ALL`, `LC_MESSAGES`, or `LANG` (`ja*` selects Japanese, otherwise English) |
| `--plain`, `--no-color` | Plain text. Also implied when stdout is not a terminal, or when `NO_COLOR` is set to a non-empty value |
| `--bash` | Parse as Bash (default) |
| `--posix` | Parse as POSIX sh |
| `-h`, `--help` | Show help |
| `-V`, `--version` | Show the version |

Exit codes: `0` analysis finished, `1` usage or I/O error, `2` the script did not parse.
A parse error still prints a report (`parse.ok: false`) and extracts no facts.

Color is used only when stdout is a terminal. There is no full-screen interface:
stdin is reserved for the script.

## Report

`--json` prints an `AnalysisReport` (`version: 1`). Top-level fields:

- `source` — name, size, line count, shebang
- `parse` — language variant and the first syntax error, if any
- `summary` — `info` / `low` / `medium` / `high`, a one-line headline, and `sentences` (what is installed, where, whether root is used, and which OS and architecture names were recognized)
- `flow` — concise, side-effect-focused steps in execution order (`flow.steps`), with `flow.entry` set when a single top-level entry function is unwrapped and `flow.detailed` holding the fuller call/branch tree for `--verbose`. `flow.note` is set when the top level does not call the functions it defines
- `platforms` — normalized OS and architecture names, and the `uname`, `case`, `$OSTYPE`, and `uname`-derived comparisons that produced them
- `interface` — CLI flags and environment variables, with defaults when they are written as literals or `${VAR:-default}` / `${VAR:=default}`
- `installs` — destinations of `install`, `cp`, `mv`, `ln`, `mkdir`, `tee`, and file redirects other than standard streams, `/dev/null`, and log files. For `cp`, `mv`, `ln`, and `install`, `-t` / `--target-directory` is the destination. Each entry has `controls`: the environment variable or CLI option that changes that path, plus the default written in the script. `defaultValue` is null and `defaultReason` is `unknown default` when the default cannot be determined. A derivation such as `dirname of $install_path` is a `defaultReason`, not a guessed path. `defaultReason` is English in every locale. `$HOME` and other shell parameters are not controls. `envOverride` is the variable a caller sets (`PREFIX` in `PREFIX=...`); it is null when the script assigns the name unconditionally. An option's `assigns` is the variable that option sets, and an option's own default is `unknown default`
- `privileges` — `sudo`, `doas`, `su`, `pkexec`, and root checks (`id -u`, `$EUID`)
- `network` — download tools, literal URLs, URL arguments left as written, and checksum or signature commands
- `sideEffects` — `eval`, pipes into a shell, `sh -c`, recursive `rm`, package managers, shell rc edits, insecure downloads, permissive `chmod`
- `notes` — limits of this static pass

The analyzer returns this object and does not render it. The terminal view is
drawn from the report. A future HTML view can read the same JSON. See
`src/analyze/types.ts`.

## Terminal output

The default text starts with a short summary, then a numbered flow. Category
lists (platforms, options, paths, and the rest) stay in the JSON report and
are printed when you pass `--verbose`.

`tests/fixtures/installer.sh`, plain:

```text
Summary
  Installs to $PREFIX/bin/tool (PREFIX defaults to /usr/local; override with PREFIX=... or --prefix), creates $PREFIX/share/tool, appends $HOME/.bashrc, and runs apt-get.
  Checks whether it is root and may run commands with sudo.
  Recognizes operating systems darwin, freebsd, and linux, and architectures aarch64 and x86_64.

Flow
  1. Sets shell options (set -euo pipefail).
  2. Sets $OS. Reads the kernel name with uname -s.
  3. Sets $ARCH. Reads the machine hardware with uname -m.
  ...
  9. Downloads "$URL" with curl.
  10. Checks a checksum with sha256sum.
  11. Verifies a signature with gpg.
  12. Extracts an archive with tar.
  13. With sudo, installs to $PREFIX/bin/tool (PREFIX defaults to /usr/local; override with PREFIX=... or --prefix).
  14. Creates $PREFIX/share/tool.
  15. Appends $HOME/.bashrc.
```

The parenthetical is repeated for the first install step only. Later steps that use
the same variable omit it. `--json` still records `controls` on every install.

Branches are listed, not chosen. A step says so when the script's `if` or
`case` does not pick a path statically. If the top level never calls the
functions it defines, the flow says that and still shows each function body
as not called.

## Development

Requires Deno 2.9 or newer.

```bash
deno task check
deno task lint
deno fmt --check
deno task test
deno task test:unit
deno task test:e2e
deno task compile
deno task compile:smoke
```

`deno task test` runs unit tests, CLI tests (stdin and file, `--json` and text),
and a `deno compile` smoke test. Real-world installer fixtures under
`tests/fixtures/` (`mise.run.sh`, `get-ros2-install.sh`, `uv-install.sh`,
`rustup-init.sh`, `nvm-install.sh`, `get-docker.sh`, and `homebrew-install.sh`)
are local snapshots with license notices in
[`tests/fixtures/THIRD_PARTY_LICENSES.md`](tests/fixtures/THIRD_PARTY_LICENSES.md).
Tests read them locally and never download or execute them.

## Commit provenance

Commits made with AI assistance end with an `Assisted-by` trailer
(`harness=<harness-id>/<version> model=<provider>/<model-id>`). The format is
defined by [commit-provenance](https://github.com/Tiryoh/commit-provenance) and
checked by the `commit-msg` hook in
[`.pre-commit-config.yaml`](.pre-commit-config.yaml) (`v0.1.0`). Install it
once per clone with `prek install` (`pre-commit install` when using
pre-commit). A commit with no `Assisted-by` line is valid. The one-line
instruction for agents is in [`AGENTS.md`](AGENTS.md).

## `deno compile`

Verified with Deno 2.9.8:

```bash
deno compile --allow-read --allow-env --output dist/shxray src/main.ts
```

No extra `--include` flag is required. The default compile embeds the
`sh-syntax` npm package, including `main.wasm` (about 4 MiB), in the binary's
virtual filesystem (`.deno_compile_node_modules`). The smoke test runs that
binary from `/tmp` against `tests/fixtures/installer.sh`.

Caveats:

- The executable is about 105 MiB on Linux x86_64 (Deno 2.9.8) because it
  contains the Deno runtime. The embedded files are about 4.3 MiB, almost all
  of which is `sh-syntax` and `main.wasm`.
- Do not pass `--bundle`. That experimental mode keeps the JavaScript and drops
  `main.wasm`. The process then fails at startup with `ENOENT` while opening
  `main.wasm` (observed as `/tmp/main.wasm`).
- `--allow-read` is required for file arguments. `--allow-env` lets the binary
  honor `NO_COLOR`. The tool does not use the network, and it does not fetch
  the URLs it reports.
- Wasm is instantiated on startup. One process parses with a single runtime.

## Scope and limitations

- Static analysis only. Nothing in the input is executed, including command
  substitutions.
- Bash is the default. `--posix` selects POSIX sh. Zsh is not supported.
- Every branch and function body is inspected. Unreachable code still appears.
  The flow follows literal function calls from the top level and lists both
  sides of a branch. It does not decide which branch runs. A function that is
  never called is labeled as not called, rather than treated as the entry point.
- Values produced by command substitution, indirect expansion, or the
  environment outside the script are not resolved. A default is reported only
  when it is a literal assignment used once, or a `${VAR:-default}` /
  `${VAR:=default}` expansion. A fallback is not reported when another
  assignment sets that variable to a different value outside a CLI option
  (`PREFIX=/opt` together with `${PREFIX:-/usr/local}` is `unknown default`).
  An option arm such as `--prefix) PREFIX="$2"` does not remove the fallback.
  An install path is linked to that variable, or to a CLI option that assigns
  it. If neither a written default nor a derivation such as `dirname` is
  visible, the report says `unknown default` and does not invent one. A value
  that is only `$OPTARG` or another single variable is not a default.
- OS and architecture tokens are normalized (`amd64` and `arm64` become
  `x86_64` and `aarch64`). The detections list keeps the script's spelling.
  Names come from `uname` (`-s`, `-o`, `-m`), from `case` and `[` comparisons
  on variables assigned from `uname`, and from `$OSTYPE`. Echoed labels such
  as `macos` or `x64` are not scraped. A later assignment that does not call
  `uname` does not drop the earlier mark.
- Redirects to stderr, stdout, stdin, `/dev/null`, `/dev/stderr`,
  `/dev/stdout`, or `/dev/fd/N` are not install paths. A redirect such as
  `>> "$HOME/.bashrc"` still is. Log-file writes are not install paths either:
  a basename ending in `.log`, a `log` or `logs` directory, or a variable
  whose `_` / `-` / camelCase components include `log`, `logs`, `logfile`,
  `logdir`, or `logpath` (`LOG_FILE`, `STEP_LOG`, `stepLog`). `CATALOG`,
  `LOGICAL`, and `LOGNAME` do not match. `install` of a file named `logtool`
  still does. The same writes may still appear in the flow.
- A download URL that is not an absolute `http(s)` literal is reported as
  the argument written in the script (`"$url"`). The variable is not resolved.
  A name assigned more than once is not followed. Literal URLs and written
  operands on the same command are both shown. Only URL operands are
  searched, including `curl --url`. Help and version queries are not
  downloads: `curl` `--version` / `--help` / `--manual` (and `-V` / `-h` /
  `-M`), `wget` `--version` / `--help` (and `-V` / `-h`), `fetch`
  `--version` / `--help`, `aria2c` `--version` / `--help` (and `-v` / `-h`),
  and `axel` `--version` / `--help` (and `-V` / `-h`). A value of another
  option is not one of those flags (`curl -o --version URL` still downloads).
  `curl -k` / `--insecure` and `wget --no-check-certificate` are insecure
  downloads only when they are flags, not when they are option values
  (`curl -o/tmp/sdk`, `curl -H --insecure`).
- Control characters from the script are escaped in the terminal summary and
  in stderr diagnostics, including when color is off.
  A downloader or checksum tool passed as its own argument (`run curl …`) is
  reported. A command hidden inside a quoted string is not.
- Recognition of commands (`curl`, `sudo`, `install`, `rm -rf`, …) is
  heuristic. Unusual wrappers can be missed or over-reported.
- `sh-syntax` stops at the first syntax error and does not return a partial
  tree.
- Heredocs, `eval` of a computed string, and binaries invoked through
  variables other than `$SUDO` are only partly visible.

## Related tools

These tools have different goals. If your use case fits, please check them out
too. shxray is one option for a different purpose: reading an install script
from a file or from stdin, where `bash` would sit in `curl … | bash`, and
reporting its intent (platforms, options, environment variables, install
paths, privilege, network activity, and side effects) before you run it.

- [Tirith](https://tirith.sh/) ([GitHub](https://github.com/sheeki03/tirith))
  intercepts shell commands, pasted content, and scanned files before they
  execute. It looks for homograph URLs, obfuscated payloads, credential
  exfiltration, malicious AI skills and configs, and known-bad packages,
  domains, and IPs from a signed threat-intelligence database.
- [vet](https://github.com/vet-run/vet) is a safety net for `curl | bash`. It
  downloads the remote script, shows what changed since the last time you ran
  that script, lints it with ShellCheck when ShellCheck is installed, and
  asks for your approval before it executes.
- [shellsentry](https://github.com/3leaps/shellsentry) assesses a shell script
  for risky patterns before you execute it. It detects pipe-to-shell, `eval`
  of external input, base64 decode-and-execute, hidden Unicode, and privilege
  escalation, and it can report in text, JSON, or SARIF. Analysis is local.
- [ShellCheck](https://github.com/koalaman/shellcheck) is a static analysis
  tool for bash/sh scripts. It gives warnings and suggestions, with the goals
  of clarifying beginner syntax issues, intermediate semantic problems, and
  subtle pitfalls that can make a working script fail later. Run
  `shellcheck yourscript`, or paste a script on
  [ShellCheck.net](https://www.shellcheck.net).
- [explainshell](https://www.explainshell.com/) matches each argument of a
  command line to the help text in its man page. Write a command on the site
  to see the matching help text.
- [curl-review](https://github.com/ytspar/curl-review) downloads a `curl | sh`
  install script so you can view it with syntax highlighting, and can run an
  AI security review before execution. An interactive shell hook can rewrite
  a pipe-to-shell command into `curl-review` before it runs.

## Acknowledgements

shxray's concept was inspired by
[curl-bash-explain](https://github.com/senko/curl-bash-explain)
([curl-bash-explain.dev](https://curl-bash-explain.dev/)), an AI-powered web
app that explains a `curl | bash` installer without running it. It fetches the
script and uses an LLM to return a plain-English breakdown of the script's
behavior, permissions, network activity, and potential risks.

shxray currently performs local static analysis only, without executing the
script or calling external APIs. In the future, shxray plans to support
combining this deterministic static analysis with optional LLM-based
explanations, so both structured facts and natural-language context are
available together.

## Status

Initial prototype (currently static analysis only; optional LLM-assisted
explanation alongside static analysis is planned). The report schema is
version 1. Adding fields is allowed; removing or redefining a field bumps the
version.

Architecture decisions are in [`docs/adr/`](docs/adr/README.md).

## License

MIT License — see [`LICENSE`](LICENSE).

## Third-party licenses

[`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) lists third-party source
this repository includes directly: `sh-syntax` 0.8.7 (MIT), mvdan/sh
(BSD-3-Clause), and the Go code inside its Wasm (BSD-3-Clause). The Deno
runtime that `deno compile` embeds is MIT-licensed by the Deno authors; that
file refers to the notices Deno maintains for V8 and the other dependencies
bundled in the runtime.

[`tests/fixtures/THIRD_PARTY_LICENSES.md`](tests/fixtures/THIRD_PARTY_LICENSES.md)
lists the installer snapshots under `tests/fixtures/`. Tests read those files
locally and do not download or execute them.
