import { analyze } from "./analyze/analyze.ts";
import { parseLocale } from "./analyze/locale.ts";
import type { Locale, ShellVariant } from "./analyze/types.ts";
import { escapeControls } from "./render/escape.ts";
import { renderJson } from "./render/json.ts";
import { renderTerminal } from "./render/terminal.ts";
import { VERSION } from "./version.ts";
import {
  buildWebHandoffUrl,
  formatOsc52Copy,
  formatOsc8Hyperlink,
  formatWebLinkLabel,
  openInBrowser,
} from "./web.ts";

const HELP = `shxray — inspect a shell installer without executing it

Usage:
  shxray [options] [file]
  curl -fsSL https://example.com/install.sh | shxray

Options:
  --json          Print the versioned analysis report as JSON
  --verbose       After the summary and flow, print detailed flow and category details
  --web           Compress the script into a #s= URL fragment and open it in the browser
  --no-browser    With --web, print the URL instead of opening the browser (OSC 8 on TTY)
  --copy          With --web, copy the URL to the clipboard via OSC 52 on a TTY
  --lang <en|ja>  Output language (default: from LC_ALL, LC_MESSAGES, or LANG)
  --plain         Plain text, without color or terminal escape sequences
  --no-color      Same as --plain
  --posix         Parse as POSIX sh (default: bash)
  --bash          Parse as bash (default)
  -h, --help      Show this help
  -V, --version   Show the version

The script is never executed. With no file, shxray reads stdin.
If stdin is a terminal, pass a file path instead.
With --web, the #s= fragment is not sent to the server, but is passed as a
local browser-launch argument. Override the host with SHXRAY_WEB_URL.

Exit codes:
  0  analysis finished
  1  usage or I/O error
  2  the script could not be parsed
`;

interface Flags {
  json: boolean;
  verbose: boolean;
  web: boolean;
  noBrowser: boolean;
  copy: boolean;
  plain: boolean;
  variant: ShellVariant;
  lang: Locale | undefined;
  help: boolean;
  version: boolean;
  file: string | undefined;
}

export async function main(argv: string[] = Deno.args): Promise<void> {
  let flags: Flags;
  try {
    flags = parseArgs(argv);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "invalid arguments";
    console.error(`shxray: ${escapeControls(message)}`);
    console.error("Run shxray --help for usage.");
    Deno.exit(1);
  }

  if (flags.help) {
    console.log(HELP);
    Deno.exit(0);
  }
  if (flags.version) {
    console.log(`shxray ${VERSION}`);
    Deno.exit(0);
  }

  if (
    (flags.file === undefined || flags.file === "-") &&
    Deno.stdin.isTerminal()
  ) {
    console.error(
      "shxray: no script on stdin. Pass a file or pipe a script.\n",
    );
    console.error(HELP);
    Deno.exit(1);
  }

  let source: string;
  let name: string;
  try {
    const input = await readInput(flags.file);
    source = input.source;
    name = input.name;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`shxray: ${escapeControls(message)}`);
    Deno.exit(1);
  }

  const locale = resolveLocale(flags.lang);
  if (flags.web) {
    await runWebHandoff({
      source,
      name,
      variant: flags.variant,
      locale,
      noBrowser: flags.noBrowser,
      copy: flags.copy,
      plain: flags.plain,
    });
    return;
  }

  const report = await analyze(source, {
    name,
    variant: flags.variant,
    locale,
  });
  const color = flags.json ? false : colorEnabled(flags.plain);
  const rendered = flags.json
    ? renderJson(report)
    : renderTerminal(report, { color, verbose: flags.verbose, locale });
  await Deno.stdout.write(new TextEncoder().encode(rendered));

  if (!report.parse.ok) {
    const error = report.parse.error;
    const where = error?.line ? ` (line ${error.line})` : "";
    console.error(
      `shxray: parse error${where}: ${
        escapeControls(error?.message ?? "unknown error")
      }`,
    );
    Deno.exit(2);
  }
}

function parseArgs(argv: string[]): Flags {
  const flags: Flags = {
    json: false,
    verbose: false,
    web: false,
    noBrowser: false,
    copy: false,
    plain: false,
    variant: "bash",
    lang: undefined,
    help: false,
    version: false,
    file: undefined,
  };
  const rest: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] ?? "";
    if (arg === "--") {
      rest.push(...argv.slice(index + 1));
      break;
    }
    if (arg === "--json") flags.json = true;
    else if (arg === "--verbose") flags.verbose = true;
    else if (arg === "--web") flags.web = true;
    else if (arg === "--no-browser") flags.noBrowser = true;
    else if (arg === "--copy") flags.copy = true;
    else if (arg === "--plain" || arg === "--no-color") flags.plain = true;
    else if (arg === "--posix") flags.variant = "posix";
    else if (arg === "--bash") flags.variant = "bash";
    else if (arg === "--lang") {
      const value = argv[++index];
      flags.lang = parseLangFlag(value);
    } else if (arg.startsWith("--lang=")) {
      flags.lang = parseLangFlag(arg.slice("--lang=".length));
    } else if (arg === "-h" || arg === "--help") flags.help = true;
    else if (arg === "-V" || arg === "--version") flags.version = true;
    else if (arg === "-") rest.push(arg);
    else if (arg.startsWith("-")) throw new Error(`unknown option: ${arg}`);
    else rest.push(arg);
  }
  if (flags.web && flags.json) {
    throw new Error("--web cannot be combined with --json");
  }
  if (flags.noBrowser && !flags.web) {
    throw new Error("--no-browser requires --web");
  }
  if (flags.copy && !flags.web) {
    throw new Error("--copy requires --web");
  }
  if (rest.length > 1) throw new Error("too many file arguments");
  flags.file = rest[0];
  return flags;
}

function parseLangFlag(value: string | undefined): Locale {
  if (!value) throw new Error("--lang requires a value (en or ja)");
  const lower = value.trim().toLowerCase();
  if (lower === "en" || lower.startsWith("en_") || lower.startsWith("en-")) {
    return "en";
  }
  if (lower === "ja" || lower.startsWith("ja_") || lower.startsWith("ja-")) {
    return "ja";
  }
  throw new Error(`unsupported language: ${value} (expected en or ja)`);
}

function resolveLocale(explicit: Locale | undefined): Locale {
  if (explicit) return explicit;
  const permission = Deno.permissions.querySync({ name: "env" });
  if (permission.state !== "granted") return "en";
  for (const key of ["LC_ALL", "LC_MESSAGES", "LANG"]) {
    const value = Deno.env.get(key);
    if (value && value.trim().length > 0) return parseLocale(value) ?? "en";
  }
  const language = Deno.env.get("LANGUAGE");
  if (language) {
    const first = language.split(":")[0];
    const parsed = parseLocale(first);
    if (parsed) return parsed;
  }
  return "en";
}

async function readInput(
  file: string | undefined,
): Promise<{ source: string; name: string }> {
  if (file === undefined || file === "-") {
    if (Deno.stdin.isTerminal()) {
      throw new Error("no script on stdin. Pass a file or pipe a script.");
    }
    const source = await new Response(Deno.stdin.readable).text();
    return { source, name: "<stdin>" };
  }
  try {
    const source = await Deno.readTextFile(file);
    return { source, name: file };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown error";
    throw new Error(`cannot read ${file}: ${detail}`);
  }
}

function readOptionalEnv(key: string): string | undefined {
  const permission = Deno.permissions.querySync({ name: "env", variable: key });
  if (permission.state !== "granted") return undefined;
  return Deno.env.get(key);
}

function noColorSet(): boolean {
  const noColor = readOptionalEnv("NO_COLOR");
  return noColor !== undefined && noColor.length > 0;
}

function colorEnabled(plain: boolean): boolean {
  if (plain || !Deno.stdout.isTerminal()) return false;
  return !noColorSet();
}

async function runWebHandoff(options: {
  source: string;
  name: string;
  variant: ShellVariant;
  locale: Locale;
  noBrowser: boolean;
  copy: boolean;
  plain: boolean;
}): Promise<void> {
  const baseUrl = readOptionalEnv("SHXRAY_WEB_URL");
  let handoff;
  try {
    handoff = await buildWebHandoffUrl({
      source: options.source,
      name: options.name,
      variant: options.variant,
      locale: options.locale,
      baseUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`shxray: ${escapeControls(message)}`);
    Deno.exit(1);
  }

  const encoder = new TextEncoder();
  const richStdout = colorEnabled(options.plain);

  if (options.copy) {
    const ttyTarget = !options.plain && !noColorSet()
      ? (Deno.stderr.isTerminal()
        ? Deno.stderr
        : Deno.stdout.isTerminal()
        ? Deno.stdout
        : null)
      : null;
    if (!ttyTarget) {
      console.error(
        options.locale === "ja"
          ? "shxray: --copy (OSC 52) は --plain / NO_COLOR なしの対話端末でのみ有効です。"
          : "shxray: --copy (OSC 52) skipped (requires an interactive terminal without --plain or NO_COLOR).",
      );
    } else {
      const osc52 = formatOsc52Copy(handoff.url);
      if (osc52.ok) {
        await ttyTarget.write(encoder.encode(osc52.sequence));
        console.error(
          options.locale === "ja"
            ? "shxray: URL を OSC 52 でクリップボードに送信しました。"
            : "shxray: copied URL to clipboard via OSC 52.",
        );
      } else {
        console.error(
          options.locale === "ja"
            ? `shxray: URL が OSC 52 の上限を超えているためクリップボードへのコピーを省略しました（${osc52.base64Chars} 文字）。`
            : `shxray: URL exceeds OSC 52 clipboard limit (${osc52.base64Chars} base64 chars); skipped clipboard copy.`,
        );
      }
    }
  }

  const printUrl = async () => {
    const line = richStdout
      ? formatOsc8Hyperlink(
        handoff.url,
        formatWebLinkLabel(handoff.displayName, handoff.host, options.locale),
      )
      : handoff.url;
    await Deno.stdout.write(encoder.encode(`${line}\n`));
  };

  if (options.noBrowser) {
    await printUrl();
    return;
  }

  const launched = await openInBrowser(handoff.url);
  if (!launched.opened) {
    console.error(
      `shxray: could not open browser (${escapeControls(launched.reason)})`,
    );
    await printUrl();
  }
}
