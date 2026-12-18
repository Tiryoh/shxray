import ael
import ael.impl
import ael.ref

# =============================================================================
# Interfaces (ADR 0001, 0003, 0004, 0006, 0007, 0008)
# =============================================================================

ael.Interface("analysis_report_v1") {
    mechanism = "format"
    compatibility = "Additive fields and SideEffectKind values keep version 1; removing or changing field meaning bumps version (ADR 0003, 0007, 0008)."
    title = "AnalysisReport v1"
    statement = "Versioned, JSON-serializable static analysis report consumed by terminal, JSON, and web renderers."
    preserves = [
        ref.invariant("no_guessed_install_defaults")
    ]
}

ael.Interface("analyzer_api") {
    mechanism = "api"
    compatibility = "Pure string-in, AnalysisReport-out async entry shared by CLI and web portal (ADR 0001, 0003, 0006)."
    title = "Analyzer module API"
    statement = "Runtime-independent TypeScript entry point accepting shell script text and options (variant, locale) and returning AnalysisReport v1."
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("analyzer_runtime_purity")
    ]
}

# =============================================================================
# Invariants (Accepted ADRs 0001-0004, 0006-0009)
# =============================================================================

ael.Invariant("never_execute_input_script") {
    category = "security"
    title = "Never execute input scripts"
    statement = "shxray performs static analysis only and never executes input shell scripts or command substitutions in CLI or web."
    scope = [
        ref.component("analyzer")
        ref.component("cli")
        ref.component("portal")
    ]
}

ael.Invariant("analyzer_runtime_purity") {
    category = "consistency"
    title = "Analyzer core has no runtime or UI dependencies"
    statement = "src/analyze does not reference Deno.* runtime APIs, perform file/stdout I/O, read environment variables, or depend on renderers; locale is passed explicitly."
    scope = [ref.component("analyzer")]
}

ael.Invariant("parse_error_exit_code_and_report") {
    category = "consistency"
    title = "Parse errors stop at first failure and exit 2"
    statement = "Syntax errors stop at the first failure without returning a partial AST, produce a report with parse.ok = false (while still scanning for invisible/control characters per ADR 0007), and exit the CLI with code 2."
    scope = [
        ref.component("analyzer")
        ref.component("cli")
    ]
}

ael.Invariant("plain_non_tty_and_privilege_highlight") {
    category = "safety"
    title = "Plain non-TTY output and accurate privilege highlighting"
    statement = "Non-TTY, --plain, or non-empty NO_COLOR output contains no ANSI or OSC control sequences; color mode highlights sudo/doas/su/pkexec escalations without highlighting negated statements; default output omits Details unless --verbose is passed."
    scope = [
        ref.component("cli")
        ref.component("render")
    ]
}

ael.Invariant("no_guessed_install_defaults") {
    category = "consistency"
    title = "Unresolved install control defaults are never guessed"
    statement = "Install destination controls record statically visible defaults only, emit defaultValue = null and locale-independent defaultReason = 'unknown default' when unknown, and exclude built-in shell parameters such as HOME and PATH."
    scope = [ref.component("analyzer")]
}

ael.Invariant("invisible_char_detection_and_escaping") {
    category = "security"
    title = "Invisible and control characters are detected and escaped safely"
    statement = "BiDi controls, Unicode Tag characters, deceptive C0/C1 controls, and zero-width characters are detected even when shell parsing fails and escaped across CLI and web outputs without breaking legitimate Japanese text, emoji ZWJ sequences, CRLF, or leading UTF-8 BOM (ADR 0007)."
    scope = [
        ref.component("analyzer")
        ref.component("render")
        ref.component("portal")
    ]
}

ael.Invariant("web_handoff_safe_launcher_and_plain_output") {
    category = "security"
    title = "CLI web handoff uses direct absolute launchers and respects plain/non-TTY bounds"
    statement = "--web launches only allowlisted absolute launcher paths directly without invoking a shell, includes only the file basename in fragment URLs within 256 KiB / 65,536-char limits, emits no OSC 8/52 escapes in non-TTY/--plain/NO_COLOR mode, and gates OSC 52 on explicit --copy within 72 KiB (ADR 0009)."
    scope = [ref.component("cli")]
}

# =============================================================================
# Constraints (Accepted ADRs 0001-0004, 0006-0009)
# =============================================================================

ael.Constraint("cli_minimal_runtime_permissions") {
    category = "security"
    title = "CLI runtime permissions limited to read, env, and allowlisted launcher paths"
    statement = "The compiled CLI requests only --allow-read, --allow-env, and --allow-run strictly allowlisted to absolute browser launcher paths (/usr/bin/open, xdg-open, wslview); network permissions, unrestricted --allow-run, and bare-name PATH lookups are prohibited (ADR 0001, ADR 0009)."
    scope = [ref.component("cli")]
}

ael.Constraint("pinned_sh_syntax_version") {
    category = "compatibility"
    title = "Pin sh-syntax to 0.8.7 and embed Wasm without --bundle"
    statement = "sh-syntax is pinned to 0.8.7 in both deno.json and site/package.json because AST walking depends on its numeric enums; deno compile must omit --bundle so main.wasm is embedded (ADR 0002, ADR 0006)."
    scope = [
        ref.component("analyzer")
        ref.component("sh_syntax")
        ref.component("portal")
    ]
}

ael.Constraint("report_v1_additive_compatibility") {
    category = "compatibility"
    title = "AnalysisReport v1 JSON serializability and additive evolution"
    statement = "AnalysisReport holds only JSON-serializable values and retains version 1 for additive fields and SideEffectKind values; removing fields or changing existing semantics requires a version bump (ADR 0003, 0004, 0006, 0007, 0008)."
    scope = [
        ref.interface("analysis_report_v1")
        ref.component("analyzer")
    ]
}

ael.Constraint("offline_fixture_verification") {
    category = "policy"
    title = "Offline verification using local fixtures only"
    statement = "Tests and tooling verify installer analysis strictly against local fixtures and never fetch real installer scripts over the network (ADR 0004, ADR 0006)."
    scope = [
        ref.component("analyzer")
        ref.component("cli")
    ]
}

ael.Constraint("portal_client_only_csp_and_no_url_fetch") {
    category = "security"
    title = "Portal stays 100% client-side with strict CSP and no remote URL fetch"
    statement = "The portal provides no arbitrary remote URL fetching (paste, local FileReader, and URL fragment only), never sends input scripts to a server, and declares connect-src 'self' in site/public/_headers (ADR 0006)."
    scope = [ref.component("portal")]
}

ael.Constraint("portal_fragment_bounds") {
    category = "security"
    title = "Bounded URL fragment decompression and immediate history cleanup"
    statement = "URL fragments (#s=<deflate-raw-base64url>) are bounded to a 256 KiB decompressed limit and cleared via history.replaceState to #workbench immediately after expansion (ADR 0006, ADR 0009)."
    scope = [
        ref.component("portal")
        ref.component("cli")
    ]
}

# =============================================================================
# Decisions (Accepted ADRs only; Proposed ADR 0005 intentionally excluded)
# =============================================================================

ael.Decision("adr_0001_typescript_and_deno") {
    title = "ADR 0001: TypeScript and Deno"
    statement = "Implement shxray in TypeScript on Deno, distribute a single binary via deno compile, and keep src/analyze runtime-independent for CLI and web sharing."
    rationale = "Sharing one TypeScript analyzer core and AnalysisReport type between the standalone CLI binary and HTML/web viewers avoids duplicating types and tests."
    motivated_by = [
        ref.constraint("cli_minimal_runtime_permissions")
        ref.invariant("analyzer_runtime_purity")
    ]
    governs = [
        ref.component("analyzer")
        ref.component("render")
        ref.component("cli")
    ]
    rejected_alternatives = {
        go_mvdan_sh = "Produces a smaller binary but cannot share report types directly with an HTML/web viewer."
        rust_with_wasm = "Requires an additional TypeScript boundary to share analysis between CLI and web."
        node_or_bun_compile = "Deno keeps testing and deno compile single-binary verification in one toolchain."
        python = "Unsuitable for both single-binary distribution and browser sharing."
    }
}

ael.Decision("adr_0002_sh_syntax_parser") {
    title = "ADR 0002: sh-syntax parser"
    statement = "Parse POSIX sh and Bash scripts into ASTs using sh-syntax 0.8.7 (mvdan/sh Wasm) with Bash as default and --posix for POSIX sh; Zsh is out of scope."
    rationale = "Line-based regexes confuse quoted strings and heredocs with real commands; AST walking via mvdan/sh Wasm gives accurate POSIX sh and Bash syntax boundaries inside a single Deno binary."
    motivated_by = [
        ref.constraint("pinned_sh_syntax_version")
        ref.invariant("parse_error_exit_code_and_report")
    ]
    governs = [
        ref.component("analyzer")
        ref.component("sh_syntax")
    ]
    rejected_alternatives = {
        regex_line_scan = "Produces frequent false positives across quoting and heredocs."
        tree_sitter_bash = "mvdan/sh was prioritized for POSIX sh coverage and proven shell parsing."
        native_mvdan_sh_subprocess = "Adds an external binary dependency and breaks single-binary deno compile."
        unstable_raw_wasm_imports = "Standard deno compile without --bundle already embeds main.wasm without unstable flags."
    }
}

ael.Decision("adr_0003_tui_first_structured_analysis") {
    title = "ADR 0003: TUI first with structured analysis"
    statement = "Default output is a non-interactive terminal summary (preserving stdin for piped scripts) with color only on TTY, --json prints AnalysisReport v1 directly, and src/analyze has no display or file I/O knowledge."
    rationale = "The primary invocation is curl | shxray, where stdin carries the script and pipes/CI require clean plain text, while terminal and HTML renderers project the same versioned AnalysisReport."
    motivated_by = [
        ref.constraint("report_v1_additive_compatibility")
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("analyzer_runtime_purity")
    ]
    governs = [
        ref.interface("analysis_report_v1")
        ref.interface("analyzer_api")
        ref.component("analyzer")
        ref.component("render")
        ref.component("cli")
    ]
    rejected_alternatives = {
        fullscreen_interactive_tui = "Conflicts with stdin being consumed by piped scripts in curl | shxray."
        json_only_output = "Degrades human readability for interactive curl | shxray usage."
        html_first = "Delays local terminal pipe inspection workflow."
    }
}

ael.Decision("adr_0004_summary_and_execution_flow") {
    title = "ADR 0004: Summary and execution flow"
    statement = "Default output shows short summary sentences and a shallow (max 2-level) side-effect-focused execution flow; detailed call/branch trees and per-category details move to --verbose Details; locale (en/ja) is resolved in src/cli.ts and passed explicitly."
    rationale = "Verbatim AST trees bury key actions under logging helpers and lookup branches, while keeping branches unchosen avoids static guesswork and separating env lookup keeps src/analyze pure."
    motivated_by = [
        ref.constraint("report_v1_additive_compatibility")
        ref.constraint("offline_fixture_verification")
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("analyzer_runtime_purity")
    ]
    governs = [
        ref.component("analyzer")
        ref.component("render")
        ref.component("cli")
    ]
    rejected_alternatives = {
        always_show_details = "Leaves long category excerpts dominating default output."
        verbatim_ast_flow_by_default = "Produces 100+ deeply nested lines on real installers such as mise.run."
        pick_likely_branch = "Branch execution cannot be determined statically without guessing."
        bump_report_version_to_2 = "Adding summary.sentences, flow, and locale is backward-compatible under ADR 0003."
    }
}

ael.Decision("adr_0006_install_destination_controls") {
    title = "ADR 0006: Install destination controls"
    statement = "Attach controlling environment variables, CLI options, and statically known defaults to installs[].controls and surface them once on first mention in Summary and Flow without bumping AnalysisReport version."
    rationale = "Users should see directly alongside each install destination which environment variables or flags change it, without guessing unknown defaults."
    motivated_by = [
        ref.constraint("report_v1_additive_compatibility")
        ref.invariant("no_guessed_install_defaults")
    ]
    governs = [
        ref.component("analyzer")
        ref.component("render")
        ref.interface("analysis_report_v1")
    ]
    rejected_alternatives = {
        bump_report_version_to_2 = "Adding installs[].controls is additive under ADR 0003."
        annotate_builtin_vars_like_home = "Built-in shell variables are not installer-specific knobs and clutter summaries."
        copy_var_default_to_option = "Options do not declare their own defaults in the script, so copying would be guessing."
    }
}

ael.Decision("adr_0006_portal_site") {
    title = "ADR 0006: Portal site (shxray.tiryoh.com)"
    statement = "Build the official portal under site/ with Astro SSG and a TypeScript Web Worker executing src/analyze and sh-syntax@0.8.7 100% client-side, deployed via Cloudflare Workers Static Assets with strict CSP and no remote URL fetching."
    rationale = "Reusing src/analyze directly keeps CLI and Web on a single source of truth while preserving no-execution and no-network guarantees in the browser and prerendering initial samples for fast/no-JS viewing."
    motivated_by = [
        ref.constraint("pinned_sh_syntax_version")
        ref.constraint("portal_client_only_csp_and_no_url_fetch")
        ref.constraint("portal_fragment_bounds")
        ref.invariant("never_execute_input_script")
    ]
    governs = [
        ref.component("portal")
        ref.interface("analyzer_api")
        ref.interface("analysis_report_v1")
    ]
    rejected_alternatives = {
        vite_vanilla_ts = "Requires hand-building static i18n routes and build-time HTML prerendering."
        deno_native_ssg = "Astro (Vite-based) provides better browser Wasm and Web Worker bundling for static output."
        github_pages = "Cannot set strict custom CSP and Wasm cache response headers via _headers."
        server_side_analysis_api = "Sending user scripts to a remote server violates shxray's local, non-transmitting principle."
    }
}

ael.Decision("adr_0007_invisible_and_control_characters") {
    title = "ADR 0007: Invisible and control character detection and escaping"
    statement = "Add a pure Unicode scanner in src/analyze/invisible.ts recording 'invisible-char' side effects (high for BiDi/Tag/deceptive C0-C1, medium for zero-width/other controls) even on parse errors, and share escapeControls across CLI and site via @shxray/escape."
    rationale = "AST-only analysis misses Trojan Source BiDi controls, Unicode Tag payloads, and raw control injections in comments or strings; sharing one pure table keeps detection and escaping aligned without pulling Wasm into the portal main thread."
    motivated_by = [
        ref.constraint("report_v1_additive_compatibility")
        ref.invariant("invisible_char_detection_and_escaping")
        ref.invariant("analyzer_runtime_purity")
    ]
    governs = [
        ref.component("analyzer")
        ref.component("render")
        ref.component("portal")
        ref.interface("analysis_report_v1")
    ]
    rejected_alternatives = {
        all_invisible_chars_high = "Zero-width spaces can appear via copy-paste accidents; two-tier severity (high vs medium) improves triage."
        multiple_side_effect_kinds = "Splitting into bidi-control, zero-width, unicode-tag, and control-char fragments consumers; a single 'invisible-char' kind with detailed breakdown is simpler."
        separate_render_escape_table = "Duplicating tables risks drift between detection and escaping and cannot be reused cleanly by site/."
    }
}

ael.Decision("adr_0008_inline_interpreter_execution") {
    title = "ADR 0008: Inline foreign-interpreter execution detection"
    statement = "Detect inline code invocations of foreign interpreters (python, node, deno, perl, ruby, php, lua, pwsh, osascript) as 'inline-interpreter' side effects and Flow steps with medium baseline severity, escalating to high on risky hints or PowerShell encoded commands while excluding awk."
    rationale = "Shell ASTs treat inline foreign-language strings as opaque arguments, hiding escalation or network calls; flagging opaque inline execution directly avoids heavy multi-language parsers and respects shxray's fact-first approach."
    motivated_by = [
        ref.constraint("report_v1_additive_compatibility")
    ]
    governs = [
        ref.component("analyzer")
        ref.interface("analysis_report_v1")
    ]
    rejected_alternatives = {
        embed_foreign_language_parsers = "Severely increases binary/Wasm size and maintenance cost while remaining bypassable via obfuscation."
        always_high_severity = "Causes alert fatigue on benign probes such as ruby -e \"require 'erb'\" in real installers."
        no_secondary_risk_hints = "Makes it hard to distinguish benign version probes from inline subprocess/sudo payloads in default output."
    }
}

ael.Decision("adr_0009_cli_web_handoff") {
    title = "ADR 0009: CLI web handoff (--web, --no-browser, and --copy)"
    statement = "Add --web, --no-browser, and opt-in --copy flags that compress the input script into a deflate-raw base64url fragment URL, launch only allowlisted absolute browser launchers directly without a shell, and guard OSC 8 / OSC 52 output behind TTY and plain/NO_COLOR checks."
    rationale = "Users can jump from curl | shxray --web to the client-side workbench without transmitting scripts to a server, while keeping strict launcher allowlisting and clean non-TTY output."
    motivated_by = [
        ref.constraint("cli_minimal_runtime_permissions")
        ref.constraint("portal_fragment_bounds")
        ref.invariant("web_handoff_safe_launcher_and_plain_output")
        ref.invariant("plain_non_tty_and_privilege_highlight")
    ]
    governs = [
        ref.component("cli")
        ref.component("portal")
    ]
    rejected_alternatives = {
        osc52_enabled_by_default = "Silently overwriting the user's clipboard is surprising; explicit --copy opt-in is safer."
        raw_long_url_as_osc8_label = "Compressed URLs span thousands of characters and wrap awkwardly on TTYs; short labels keep TTY output readable while --plain/pipes print raw URLs."
        print_terminal_summary_with_web = "Mixing summary output with --web breaks piping --web --no-browser URLs."
        unrestricted_allow_run_or_bare_names = "Weakens non-execution guarantees and introduces PATH-hijacking risk."
    }
}

# =============================================================================
# Components (Major components per Accepted ADRs)
# =============================================================================

ael.Component("sh_syntax") {
    external = True
    title = "sh-syntax Wasm parser"
    statement = "Pinned sh-syntax@0.8.7 (mvdan/sh Wasm) shell syntax parser."
}

ael.Component("analyzer") {
    runtime = "pure_typescript_module"
    title = "Static analyzer core"
    statement = "Parses shell scripts via sh-syntax, scans for invisible/control characters and inline foreign interpreters, and produces AnalysisReport v1 without runtime APIs or display knowledge."
    implements = [
        ref.interface("analyzer_api")
        ref.interface("analysis_report_v1")
    ]
    uses = [
        ael.Use(ref.component("sh_syntax")) {
            purpose = "Parses Bash and POSIX sh source text into AST nodes."
        }
    ]
    forbids = [
        ael.Forbid(ref.component("cli")) {
            per = [ref.decision("adr_0001_typescript_and_deno"), ref.decision("adr_0003_tui_first_structured_analysis")]
            reason = "Analyzer core must not depend on CLI I/O, Deno runtime APIs, or environment lookup."
        }
        ael.Forbid(ref.component("render")) {
            per = [ref.decision("adr_0003_tui_first_structured_analysis")]
            reason = "Analysis functions must not know about or depend on display renderers."
        }
        ael.Forbid(ref.component("portal")) {
            per = [ref.decision("adr_0001_typescript_and_deno"), ref.decision("adr_0006_portal_site")]
            reason = "Shared analyzer core must not depend on the web portal."
        }
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("analyzer_runtime_purity")
        ref.invariant("parse_error_exit_code_and_report")
        ref.invariant("no_guessed_install_defaults")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

ael.Component("render") {
    runtime = "pure_typescript_module"
    title = "CLI report renderers"
    statement = "Renders AnalysisReport v1 into plain or ANSI-colored terminal output (compact by default, Details on --verbose) and safe JSON, and re-exports pure control-character escaping."
    consumes = [ref.interface("analysis_report_v1")]
    uses = [
        ael.Use(ref.component("analyzer")) {
            purpose = "Consumes AnalysisReport v1 types, install-control formatting, and shared invisible-char escaping."
            via = [ref.interface("analysis_report_v1")]
        }
    ]
    forbids = [
        ael.Forbid(ref.component("cli")) {
            per = [ref.decision("adr_0001_typescript_and_deno"), ref.decision("adr_0003_tui_first_structured_analysis")]
            reason = "Renderers project AnalysisReport values without CLI I/O or env reads."
        }
        ael.Forbid(ref.component("portal")) {
            per = [ref.decision("adr_0006_portal_site")]
            reason = "CLI terminal/JSON renderers must not depend on the web portal."
        }
        ael.Forbid(ref.component("sh_syntax")) {
            per = [ref.decision("adr_0003_tui_first_structured_analysis")]
            reason = "Renderers draw strictly from AnalysisReport and never parse shell ASTs directly."
        }
    ]
    preserves = [
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

ael.Component("cli") {
    runtime = "deno_cli_binary"
    title = "Deno CLI entry, I/O shell, and web handoff"
    statement = "Parses CLI flags, reads file or stdin input, resolves NO_COLOR, locale, and SHXRAY_WEB_URL env vars, renders terminal/JSON output or --web fragment handoffs with allowlisted launchers, and exits 2 on parse errors."
    consumes = [
        ref.interface("analyzer_api")
        ref.interface("analysis_report_v1")
    ]
    uses = [
        ael.Use(ref.component("analyzer")) {
            purpose = "Runs static analysis on shell script text with resolved variant and locale."
            via = [ref.interface("analyzer_api")]
        }
        ael.Use(ref.component("render")) {
            purpose = "Renders AnalysisReport v1 as terminal text or JSON and escapes control characters in CLI messages and OSC 8 labels."
        }
    ]
    forbids = [
        ael.Forbid(ref.component("portal")) {
            per = [ref.decision("adr_0006_portal_site")]
            reason = "Standalone CLI binary must stay independent of the Astro portal under site/."
        }
        ael.Forbid(ref.component("sh_syntax")) {
            per = [ref.decision("adr_0001_typescript_and_deno"), ref.decision("adr_0002_sh_syntax_parser")]
            reason = "Shell parsing is encapsulated in the analyzer core."
        }
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("parse_error_exit_code_and_report")
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("web_handoff_safe_launcher_and_plain_output")
    ]
}

ael.Component("portal") {
    runtime = "astro_ssg_web_worker"
    title = "Official portal site (shxray.tiryoh.com)"
    statement = "Astro SSG portal and 100% client-side Web Worker playground sharing src/analyze directly (and pure escaping via @shxray/escape), supporting paste, local FileReader input, and bounded URL fragments."
    consumes = [
        ref.interface("analyzer_api")
        ref.interface("analysis_report_v1")
    ]
    uses = [
        ael.Use(ref.component("analyzer")) {
            purpose = "Analyzes preset scripts during Astro SSG, runs user scripts inside the browser Web Worker, and shares pure invisible-character escaping."
            via = [ref.interface("analyzer_api")]
        }
    ]
    forbids = [
        ael.Forbid(ref.component("cli")) {
            per = [ref.decision("adr_0001_typescript_and_deno"), ref.decision("adr_0006_portal_site")]
            reason = "Browser portal must not import Deno CLI entrypoints or runtime I/O."
        }
        ael.Forbid(ref.component("render")) {
            per = [ref.decision("adr_0006_portal_site")]
            reason = "Portal renders HTML and plain summaries from AnalysisReport inside site/ without depending on CLI terminal renderers (src/render/escape.ts is only a pure re-export barrel of src/analyze/invisible.ts)."
        }
        ael.Forbid(ref.component("sh_syntax")) {
            per = [ref.decision("adr_0002_sh_syntax_parser"), ref.decision("adr_0006_portal_site")]
            reason = "Portal invokes sh-syntax only through the shared analyzer core."
        }
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

# =============================================================================
# Key Boundary Operations
# =============================================================================

ael.Operation(ref.component("analyzer"), "analyze") {
    interface = ref.interface("analyzer_api")
    title = "Analyze shell script"
    statement = "Parses a Bash or POSIX sh script via sh-syntax, scans invisible/control chars and inline foreign interpreters, and returns AnalysisReport v1 without executing the script or touching runtime I/O."
    calls = [
        ref.component("analyzer").operation("scan_invisible_characters")
    ]
    effects = { forbids = ["io"] }
    pre = ["Caller supplies raw shell script text and optional name, variant ('bash' | 'posix'), and locale ('en' | 'ja')."]
    post = [
        "Returns a JSON-serializable AnalysisReport with version = 1."
        "On syntax error, returns parse.ok = false with error location and no partial AST extraction, while still reporting invisible/control character findings."
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("analyzer_runtime_purity")
        ref.invariant("parse_error_exit_code_and_report")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

ael.Operation(ref.component("analyzer"), "controls_for_destination") {
    title = "Resolve install destination controls"
    statement = "Maps an install destination string to controlling environment variables, CLI options, and statically known defaults without guessing unknown values."
    effects = { forbids = ["io"] }
    post = [
        "Built-in shell parameters such as HOME and PATH are excluded."
        "Unresolved defaults emit defaultValue = null and defaultReason = 'unknown default'."
    ]
    preserves = [
        ref.invariant("no_guessed_install_defaults")
    ]
}

ael.Operation(ref.component("analyzer"), "scan_invisible_characters") {
    title = "Scan invisible and control characters"
    statement = "Scans raw source text for BiDi, Unicode Tag, deceptive C0/C1, and zero-width characters, aggregating per line while excluding legitimate Japanese text, emoji ZWJ, CRLF, and leading UTF-8 BOM."
    effects = { forbids = ["io"] }
    preserves = [
        ref.invariant("invisible_char_detection_and_escaping")
        ref.invariant("analyzer_runtime_purity")
    ]
}

ael.Operation(ref.component("analyzer"), "detect_inline_interpreter") {
    title = "Detect inline foreign-interpreter execution"
    statement = "Classifies inline foreign-interpreter invocations (python -c, node -e, deno eval, perl/ruby/lua/osascript -e, php -r, pwsh -c/-EncodedCommand) with medium baseline and high escalation on risk hints."
    effects = { forbids = ["io"] }
    preserves = [
        ref.invariant("analyzer_runtime_purity")
    ]
}

ael.Operation(ref.component("render"), "render_terminal") {
    title = "Render terminal report"
    statement = "Formats AnalysisReport v1 as concise summary + shallow flow by default, appending detailed flow and category lists only when verbose is enabled, escaping all control and invisible characters."
    effects = { forbids = ["io"] }
    post = [
        "Emits no ANSI escape codes when color is false."
        "Highlights sudo/doas/su/pkexec escalations only when color is true, excluding negated statements."
    ]
    preserves = [
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

ael.Operation(ref.component("render"), "render_json") {
    title = "Render JSON report"
    statement = "Serializes AnalysisReport v1 as pretty-printed safe JSON without mutating report semantics."
    effects = { forbids = ["io"] }
    post = ["Output parses back to the exact AnalysisReport v1 structure."]
    preserves = [
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

ael.Operation(ref.component("cli"), "main") {
    title = "CLI entry point"
    statement = "Parses flags, reads file or stdin, resolves locale/NO_COLOR/SHXRAY_WEB_URL, dispatches either --web handoff or static analysis + rendering, and exits 2 on parse error."
    calls = [
        ref.component("analyzer").operation("analyze")
        ref.component("render").operation("render_terminal")
        ref.component("render").operation("render_json")
        ref.component("cli").operation("build_web_handoff_url")
    ]
    effects = ["io"]
    errors = {
        UsageOrIoError = "Prints escaped error message to stderr and exits with code 1."
        ParseError = "Prints the AnalysisReport with parse.ok = false to stdout, logs parse error to stderr, and exits with code 2."
    }
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("parse_error_exit_code_and_report")
        ref.invariant("plain_non_tty_and_privilege_highlight")
        ref.invariant("web_handoff_safe_launcher_and_plain_output")
    ]
}

ael.Operation(ref.component("cli"), "build_web_handoff_url") {
    title = "Build CLI web handoff fragment URL"
    statement = "Compresses input script text into a #s=<deflate-raw-base64url>&name=<basename>&variant=<bash|posix> fragment URL compatible with portal::parse_script_fragment, enforcing 256 KiB and 65,536-char limits."
    effects = { forbids = ["io"] }
    preserves = [
        ref.invariant("web_handoff_safe_launcher_and_plain_output")
    ]
}

ael.Operation(ref.component("portal"), "parse_script_fragment") {
    title = "Parse bounded URL script fragment"
    statement = "Decodes and inflates #s=<deflate-raw-base64url>[&name=...][&variant=bash|posix] in the browser with a 256 KiB decompressed limit."
    effects = { forbids = ["io"] }
    post = ["Returns null when encoded input is malformed or decompressed size exceeds 256 KiB."]
}

ael.Operation(ref.component("portal"), "init_portal_client") {
    title = "Initialize browser workbench"
    statement = "Initializes lazy Web Worker analysis, local FileReader script loading, and URL fragment expansion followed by history.replaceState('#workbench')."
    calls = [
        ref.component("portal").operation("parse_script_fragment")
        ref.component("analyzer").operation("analyze")
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

# =============================================================================
# Primary Flows
# =============================================================================

ael.Flow("cli_analysis_pipeline") {
    mode = "pipeline"
    trigger = ref.component("cli").operation("main")
    title = "CLI static analysis pipeline"
    statement = "Reads a shell script from a file argument or stdin pipe, analyzes it statically, and renders either a terminal report or AnalysisReport v1 JSON."
    steps = [
        ael.Step(ref.component("cli").operation("main")) {
            action = "Parse CLI flags, read script input, and resolve locale and color settings."
        }
        ael.Step(ref.component("analyzer").operation("analyze")) {
            action = "Parse AST with sh-syntax, scan invisible chars and inline interpreters, and produce AnalysisReport v1."
        }
        ael.Step(ref.component("render").operation("render_terminal")) {
            action = "Render terminal summary/flow (or render_json when --json is set)."
        }
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("parse_error_exit_code_and_report")
    ]
}

ael.Flow("portal_client_analysis_pipeline") {
    mode = "pipeline"
    trigger = ref.component("portal").operation("init_portal_client")
    title = "Portal client-side analysis pipeline"
    statement = "Accepts pasted text, a local file via FileReader, or a bounded URL fragment (including CLI --web handoffs), clears the fragment, and analyzes the script in a browser Web Worker."
    steps = [
        ael.Step(ref.component("cli").operation("build_web_handoff_url")) {
            action = "Optionally encode script into a bounded #s=... fragment URL from CLI --web."
        }
        ael.Step(ref.component("portal").operation("parse_script_fragment")) {
            action = "Expand optional #s=... fragment within 256 KiB and replace URL with #workbench."
        }
        ael.Step(ref.component("analyzer").operation("analyze")) {
            action = "Run shared analyzer core inside the browser Web Worker without network requests."
        }
    ]
    preserves = [
        ref.invariant("never_execute_input_script")
        ref.invariant("invisible_char_detection_and_escaping")
    ]
}

# =============================================================================
# Implementation & Verification Bindings (impl.Bind)
# =============================================================================

impl.Bind(ref.component("sh_syntax")) {
    packages = ["sh-syntax"]
}

impl.Bind(ref.component("analyzer")) {
    owns = [
        impl.glob("src/analyze/**")
        impl.glob("src/version.ts", purpose = "Shared tool version constant embedded in AnalysisReport.tool.version.")
    ]
}

impl.Bind(ref.component("render")) {
    owns = [impl.glob("src/render/**")]
}

impl.Bind(ref.component("cli")) {
    owns = [
        impl.glob("src/main.ts")
        impl.glob("src/cli.ts")
        impl.glob("src/web.ts")
    ]
}

impl.Bind(ref.component("portal")) {
    owns = [
        impl.glob("site/src/**")
        impl.glob("site/astro.config.mjs")
    ]
    code = [
        impl.file("site/src/worker/analyze.worker.ts", purpose = "Browser Web Worker running shared analyzer core.")
        impl.file("site/public/_headers", purpose = "Strict CSP (connect-src 'self') and /_assets/* cache headers.")
    ]
}

impl.Bind(ref.interface("analysis_report_v1")) {
    code = [
        impl.symbol("AnalysisReport")
        impl.symbol("REPORT_VERSION")
    ]
}

impl.Bind(ref.interface("analyzer_api")) {
    code = [
        impl.file("src/analyze/mod.ts", purpose = "Public analyzer entry module shared by CLI and Astro portal (@shxray/analyze).")
    ]
}

impl.Bind(ref.component("analyzer").operation("analyze")) {
    code = [impl.symbol("analyze")]
    verified_by = [
        impl.symbol("tests::unit::analyze_test::installer_fixture_extracts_platforms_options_paths_and_risk")
        impl.symbol("tests::unit::analyze_test::posix_variant_parses_a_portable_script")
        impl.symbol("tests::unit::analyze_test::parse_errors_become_a_report_and_do_not_throw")
    ]
}

impl.Bind(ref.component("analyzer").operation("controls_for_destination")) {
    code = [impl.symbol("controlsForDestination")]
    verified_by = [
        impl.symbol("tests::unit::analyze_test::install_paths_link_an_unknown_default_and_a_flag_without_guessing")
        impl.symbol("tests::unit::analyze_test::installer_fixture_extracts_platforms_options_paths_and_risk")
    ]
}

impl.Bind(ref.component("analyzer").operation("scan_invisible_characters")) {
    code = [impl.symbol("scanInvisibleCharacters")]
    verified_by = [
        impl.symbol("tests::unit::invisible_test::detects_bidi_trojan_source_controls_as_high_risk_in_en_and_ja")
        impl.symbol("tests::unit::invisible_test::detects_unicode_tag_payloads_as_high_and_aggregates_per_line")
        impl.symbol("tests::unit::invisible_test::still_reports_invisible_characters_when_shell_parsing_fails")
        impl.symbol("tests::unit::invisible_test::does_not_false_positive_on_japanese_emoji_zwj_crlf_leading_bom_or_ansi_text_literals")
    ]
}

impl.Bind(ref.component("analyzer").operation("detect_inline_interpreter")) {
    code = [impl.symbol("detectInlineInterpreter")]
    verified_by = [
        impl.symbol("tests::unit::inline_interpreter_test::detects_inline_foreign_interpreters_with_medium_baseline_and_high_escalation_on_hints")
        impl.symbol("tests::unit::inline_interpreter_test::covers_node_deno_perl_php_lua_pwsh_and_osascript_inline_invocations")
        impl.symbol("tests::unit::inline_interpreter_test::does_not_false_positive_on_awk_version_queries_or_script_file_executions")
    ]
}

impl.Bind(ref.component("render").operation("render_terminal")) {
    code = [impl.symbol("renderTerminal")]
    verified_by = [
        impl.symbol("tests::unit::render_test::terminal_summary_is_plain_without_color_and_colored_when_asked")
        impl.symbol("tests::unit::render_test::verbose_terminal_output_keeps_the_detailed_flow_and_per_category_details")
        impl.symbol("tests::unit::render_test::sudo_and_privilege_steps_are_highlighted_only_when_color_is_enabled")
        impl.symbol("tests::unit::render_test::japanese_locale_renders_localized_summary_flow_and_sudo_highlight")
    ]
}

impl.Bind(ref.component("render").operation("render_json")) {
    code = [impl.symbol("renderJson")]
    verified_by = [
        impl.symbol("tests::unit::render_test::json_renderer_is_the_report")
    ]
}

impl.Bind(ref.component("cli").operation("main")) {
    code = [impl.symbol("main")]
    verified_by = [
        impl.symbol("tests::e2e::cli_test::file_argument_json_reports_installer_facts")
        impl.symbol("tests::e2e::cli_test::stdin_pipe_matches_the_file_report")
        impl.symbol("tests::e2e::cli_test::default_output_is_a_plain_terminal_summary_when_stdout_is_not_a_tty")
        impl.symbol("tests::e2e::cli_test::parse_errors_exit_2_and_still_print_a_report")
        impl.symbol("tests::e2e::cli_test::locale_follows_lang_lc_all_and_lang_overrides_env")
        impl.symbol("tests::e2e::cli_test::web_no_browser_outputs_a_clean_fragment_url_and_validates_flag_combinations")
    ]
}

impl.Bind(ref.component("cli").operation("build_web_handoff_url")) {
    code = [impl.symbol("buildWebHandoffUrl")]
    verified_by = [
        impl.symbol("tests::unit::web_test::buildwebhandoffurl_builds_en_and_ja_fragment_urls_with_basename_only")
        impl.symbol("tests::unit::web_test::buildwebhandoffurl_rejects_scripts_exceeding_size_limits")
        impl.symbol("site::tests::format.test::parsescriptfragment::round_trips_urls_produced_by_cli_buildwebhandoffurl")
    ]
}

impl.Bind(ref.component("portal").operation("parse_script_fragment")) {
    code = [impl.symbol("parseScriptFragment")]
    verified_by = [
        impl.symbol("site::tests::format.test::parsescriptfragment::decodes_deflate_raw_fragment_and_sanitizes_filename_by_code_points")
        impl.symbol("site::tests::format.test::parsescriptfragment::round_trips_urls_produced_by_cli_buildwebhandoffurl")
    ]
}

impl.Bind(ref.component("portal").operation("init_portal_client")) {
    code = [impl.symbol("initPortalClient")]
}

impl.Bind(ref.invariant("never_execute_input_script")) {
    verified_by = [
        impl.symbol("tests::e2e::cli_test::the_input_script_is_not_executed")
    ]
}

impl.Bind(ref.invariant("analyzer_runtime_purity")) {
    verified_by = [
        impl.symbol("tests::unit::architecture_test::analyzer_modules_do_not_touch_the_deno_runtime")
    ]
}

impl.Bind(ref.invariant("parse_error_exit_code_and_report")) {
    verified_by = [
        impl.symbol("tests::unit::analyze_test::parse_errors_become_a_report_and_do_not_throw")
        impl.symbol("tests::e2e::cli_test::parse_errors_exit_2_and_still_print_a_report")
    ]
}

impl.Bind(ref.invariant("plain_non_tty_and_privilege_highlight")) {
    verified_by = [
        impl.symbol("tests::unit::render_test::terminal_summary_is_plain_without_color_and_colored_when_asked")
        impl.symbol("tests::unit::render_test::sudo_and_privilege_steps_are_highlighted_only_when_color_is_enabled")
        impl.symbol("tests::unit::render_test::japanese_locale_renders_localized_summary_flow_and_sudo_highlight")
        impl.symbol("tests::e2e::cli_test::default_output_is_a_plain_terminal_summary_when_stdout_is_not_a_tty")
    ]
}

impl.Bind(ref.invariant("no_guessed_install_defaults")) {
    verified_by = [
        impl.symbol("tests::unit::analyze_test::install_paths_link_an_unknown_default_and_a_flag_without_guessing")
        impl.symbol("tests::unit::analyze_test::installer_fixture_extracts_platforms_options_paths_and_risk")
    ]
}

impl.Bind(ref.invariant("invisible_char_detection_and_escaping")) {
    verified_by = [
        impl.symbol("tests::unit::invisible_test::detects_bidi_trojan_source_controls_as_high_risk_in_en_and_ja")
        impl.symbol("tests::unit::invisible_test::still_reports_invisible_characters_when_shell_parsing_fails")
        impl.symbol("tests::unit::invisible_test::escapecontrols_escapes_bidi_zero_width_tag_and_c0_c1_while_preserving_japanese_and_emoji_zwj")
        impl.symbol("site::tests::format.test::renderplainterminal::escapes_control_bidi_and_unicode_tag_chars_while_preserving_japanese_and_emoji_zwj")
    ]
}

impl.Bind(ref.invariant("web_handoff_safe_launcher_and_plain_output")) {
    verified_by = [
        impl.symbol("tests::unit::web_test::normalizewebbaseurl_validates_scheme_and_rejects_unsafe_urls")
        impl.symbol("tests::unit::web_test::osc_8_hyperlink_escapes_malicious_filenames_in_labels")
        impl.symbol("tests::unit::web_test::osc_52_encodes_clipboard_sequence_and_enforces_size_limit")
        impl.symbol("tests::e2e::cli_test::web_no_browser_outputs_a_clean_fragment_url_and_validates_flag_combinations")
    ]
}

impl.Bind(ref.constraint("cli_minimal_runtime_permissions")) {
    verified_by = [
        impl.symbol("tests::e2e::compile_test::deno_compile_embeds_sh_syntax_and_the_binary_analyzes_a_script")
        impl.file("deno.json", purpose = "Defines compile task with --allow-read, --allow-env, and absolute allowlisted --allow-run paths only.")
        impl.file(".github/workflows/release.yml", purpose = "Builds release binaries with --allow-read, --allow-env, and allowlisted launcher paths only.")
    ]
}

impl.Bind(ref.constraint("pinned_sh_syntax_version")) {
    verified_by = [
        impl.symbol("tests::e2e::compile_test::deno_compile_embeds_sh_syntax_and_the_binary_analyzes_a_script")
        impl.file("deno.json", purpose = "Pins npm:sh-syntax@0.8.7 and omits --bundle in compile task.")
        impl.file("site/package.json", purpose = "Pins sh-syntax to 0.8.7 for the portal build.")
    ]
}

impl.Bind(ref.constraint("report_v1_additive_compatibility")) {
    verified_by = [
        impl.symbol("tests::unit::render_test::json_renderer_is_the_report")
        impl.symbol("tests::e2e::cli_test::file_argument_json_reports_installer_facts")
    ]
}

impl.Bind(ref.constraint("offline_fixture_verification")) {
    verified_by = [
        impl.symbol("tests::unit::architecture_test::tooling_does_not_download_the_installer_fixtures")
        impl.symbol("tests::e2e::cli_test::local_installer_fixtures_are_summarized_without_the_network")
    ]
}

impl.Bind(ref.constraint("portal_client_only_csp_and_no_url_fetch")) {
    verified_by = [
        impl.symbol("site::tests::build.test::static_build_output_site_dist::includes_strict_csp_headers_in_dist_headers")
        impl.symbol("site::tests::build.test::static_build_output_site_dist::contains_no_external_cdn_font_or_asset_references_in_generated_html")
        impl.file("site/public/_headers", purpose = "Declares Content-Security-Policy with connect-src 'self'.")
        impl.file("site/astro.config.mjs", purpose = "Configures static output (SSG) and @shxray/analyze alias.")
    ]
}

impl.Bind(ref.constraint("portal_fragment_bounds")) {
    verified_by = [
        impl.symbol("tests::unit::web_test::buildwebhandoffurl_rejects_scripts_exceeding_size_limits")
        impl.symbol("site::tests::format.test::parsescriptfragment::decodes_deflate_raw_fragment_and_sanitizes_filename_by_code_points")
        impl.symbol("site::tests::format.test::parsescriptfragment::round_trips_urls_produced_by_cli_buildwebhandoffurl")
    ]
}
