import type { Locale, Severity } from "./types.ts";

export type InterpreterFamily =
  | "python"
  | "node"
  | "deno"
  | "perl"
  | "ruby"
  | "php"
  | "lua"
  | "powershell"
  | "osascript";

export interface InlineInterpreterMatch {
  command: string;
  family: InterpreterFamily;
  flag: string;
  code: string;
  hints: string[];
  severity: Severity;
}

const HINT_RULES: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  // Privilege escalation
  { label: "sudo", pattern: /\bsudo\b/ },
  { label: "doas", pattern: /\bdoas\b/ },
  { label: "pkexec", pattern: /\bpkexec\b/ },
  { label: "setuid", pattern: /\b(?:setuid|seteuid)\b/ },
  // Process / shell execution
  { label: "subprocess", pattern: /\bsubprocess\b/ },
  { label: "os.system", pattern: /\bos\.system\b/ },
  { label: "os.popen", pattern: /\bos\.popen\b/ },
  { label: "os.exec", pattern: /\bos\.exec[a-z]*\b/ },
  { label: "pty.spawn", pattern: /\bpty\.spawn\b/ },
  { label: "child_process", pattern: /\bchild_process\b/ },
  { label: "execSync", pattern: /\bexecSync\b/ },
  { label: "spawnSync", pattern: /\bspawnSync\b/ },
  { label: "shell_exec", pattern: /\bshell_exec\b/ },
  { label: "passthru", pattern: /\bpassthru\b/ },
  { label: "proc_open", pattern: /\bproc_open\b/ },
  { label: "popen", pattern: /\bpopen\s*\(/ },
  { label: "system()", pattern: /\bsystem\s*\(/ },
  { label: "Kernel.exec", pattern: /\bKernel\.exec\b/ },
  // Network / download
  { label: "http(s)://", pattern: /https?:\/\//i },
  { label: "urllib", pattern: /\burllib\b/ },
  { label: "requests", pattern: /\brequests\b/ },
  { label: "http.client", pattern: /\bhttp\.client\b/ },
  { label: "socket", pattern: /\bsocket\b/ },
  { label: "fetch()", pattern: /\bfetch\s*\(/ },
  { label: "curl", pattern: /\bcurl\b/ },
  { label: "wget", pattern: /\bwget\b/ },
  { label: "Net::HTTP", pattern: /\bNet::HTTP\b/ },
  { label: "LWP", pattern: /\bLWP::/ },
  { label: "file_get_contents", pattern: /\bfile_get_contents\b/ },
  // Dynamic eval / decoding
  { label: "eval()", pattern: /\beval\s*\(/ },
  { label: "exec()", pattern: /\bexec\s*\(/ },
  { label: "__import__", pattern: /\b__import__\b/ },
  { label: "base64", pattern: /\b(?:base64|b64decode)\b/i },
  { label: "fromCharCode", pattern: /\bfromCharCode\b/ },
  { label: "atob()", pattern: /\batob\s*\(/ },
  { label: "marshal", pattern: /\bmarshal\b/ },
  { label: "pickle", pattern: /\bpickle\b/ },
  { label: "compile()", pattern: /\bcompile\s*\(/ },
];

export function classifyInterpreter(command: string): InterpreterFamily | null {
  const base = command.trim();
  if (!base) return null;
  if (/^(?:python(?:[23](?:\.\d+)*)?|pypy3?)$/.test(base)) return "python";
  if (/^(?:node|nodejs|bun)$/.test(base)) return "node";
  if (base === "deno") return "deno";
  if (/^perl(?:5(?:\.\d+)*)?$/.test(base)) return "perl";
  if (/^ruby(?:\d+(?:\.\d+)*)?$/.test(base)) return "ruby";
  if (/^php(?:\d+(?:\.\d+)*)?$/.test(base)) return "php";
  if (/^lua(?:jit)?(?:\d+(?:\.\d+)*)?$/.test(base)) return "lua";
  if (/^(?:pwsh|powershell)(?:\.exe)?$/i.test(base)) return "powershell";
  if (base === "osascript") return "osascript";
  return null;
}

export function extractInlineHints(code: string, encoded = false): string[] {
  const hints: string[] = [];
  if (encoded) hints.push("encoded-command");
  for (const rule of HINT_RULES) {
    if (rule.pattern.test(code)) {
      hints.push(rule.label);
    }
  }
  return hints;
}

/**
 * Detects inline foreign-interpreter execution (e.g., `python3 -c '...'`,
 * `node -e '...'`, `perl -pe '...'`, `ruby -e '...'`, `php -r '...'`).
 * Returns null for file executions, version queries, or non-target commands.
 */
export function detectInlineInterpreter(
  command: string,
  args: string[],
): InlineInterpreterMatch | null {
  const family = classifyInterpreter(command);
  if (!family) return null;

  const parsed = extractInlineCode(family, args);
  if (!parsed) return null;

  const hints = extractInlineHints(parsed.code, parsed.encoded);
  const severity: Severity = hints.length > 0 ? "high" : "medium";
  return {
    command,
    family,
    flag: parsed.flag,
    code: parsed.code,
    hints,
    severity,
  };
}

interface ExtractedInline {
  flag: string;
  code: string;
  encoded?: boolean;
}

function extractInlineCode(
  family: InterpreterFamily,
  args: string[],
): ExtractedInline | null {
  switch (family) {
    case "python":
      return parsePython(args);
    case "node":
      return parseNodeLike(args);
    case "deno":
      return parseDeno(args);
    case "perl":
      return parseMultiFlag(args, {
        inlineShort: new Set(["e", "E"]),
        valueShort: new Set(["I", "M", "m", "x", "0", "F"]),
        attachedOnlyShort: new Set(["i"]),
        valueLong: new Set([]),
        inlineLong: new Set([]),
      });
    case "ruby":
      return parseMultiFlag(args, {
        inlineShort: new Set(["e"]),
        valueShort: new Set(["I", "r", "C", "E", "F", "K", "T", "W", "x"]),
        valueLong: new Set([
          "--encoding",
          "--external-encoding",
          "--internal-encoding",
          "--enable",
          "--disable",
          "--parser",
        ]),
        inlineLong: new Set([]),
      });
    case "php":
      return parseMultiFlag(args, {
        inlineShort: new Set(["r", "R"]),
        valueShort: new Set(["c", "d", "f", "z", "B", "F", "E"]),
        valueLong: new Set([]),
        inlineLong: new Set(["--run", "--process-code"]),
      });
    case "lua":
      return parseMultiFlag(args, {
        inlineShort: new Set(["e"]),
        valueShort: new Set(["l", "W"]),
        valueLong: new Set([]),
        inlineLong: new Set([]),
      });
    case "powershell":
      return parsePowerShell(args);
    case "osascript":
      return parseMultiFlag(args, {
        inlineShort: new Set(["e"]),
        valueShort: new Set(["l", "s"]),
        valueLong: new Set([]),
        inlineLong: new Set([]),
      });
  }
}

function parsePython(args: string[]): ExtractedInline | null {
  const valueFlags = new Set(["-W", "-X", "-Q", "--check-hash-based-pycs"]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--" || arg === "-") return null;
    if (!arg.startsWith("-")) return null; // script path reached
    if (arg.startsWith("--")) {
      if (!arg.includes("=") && valueFlags.has(arg)) i++;
      continue;
    }
    const letters = arg.slice(1);
    for (let j = 0; j < letters.length; j++) {
      const ch = letters[j] ?? "";
      if (ch === "m") return null; // module execution, consumes rest
      if (ch === "c") {
        const rest = letters.slice(j + 1);
        const code = rest.length > 0 ? rest : (args[i + 1] ?? "");
        return { flag: "-c", code };
      }
      if (valueFlags.has(`-${ch}`)) {
        if (letters.slice(j + 1).length === 0) i++;
        break;
      }
    }
  }
  return null;
}

function parseNodeLike(args: string[]): ExtractedInline | null {
  const valueFlags = new Set([
    "-r",
    "-C",
    "--require",
    "--import",
    "--loader",
    "--conditions",
    "--env-file",
    "--max-old-space-size",
    "--title",
    "--redirect-warnings",
  ]);
  const inlineLong = new Set(["--eval", "--print"]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--" || arg === "-") return null;
    if (!arg.startsWith("-")) return null; // script path or subcommand reached
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        const key = arg.slice(0, eq);
        if (inlineLong.has(key)) {
          return { flag: key, code: arg.slice(eq + 1) };
        }
        continue;
      }
      if (inlineLong.has(arg)) {
        return { flag: arg, code: args[i + 1] ?? "" };
      }
      if (valueFlags.has(arg)) i++;
      continue;
    }
    const letters = arg.slice(1);
    for (let j = 0; j < letters.length; j++) {
      const ch = letters[j] ?? "";
      if (ch === "e" || ch === "p") {
        const rest = letters.slice(j + 1);
        const code = rest.length > 0 ? rest : (args[i + 1] ?? "");
        return { flag: `-${ch}`, code };
      }
      if (valueFlags.has(`-${ch}`)) {
        if (letters.slice(j + 1).length === 0) i++;
        break;
      }
    }
  }
  return null;
}

function parseDeno(args: string[]): ExtractedInline | null {
  if (args[0] !== "eval") return null;
  const valueFlags = new Set([
    "-c",
    "--config",
    "--ext",
    "--import-map",
    "--lock",
    "--v8-flags",
    "-L",
    "--log-level",
  ]);
  for (let i = 1; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") {
      return { flag: "eval", code: args[i + 1] ?? "" };
    }
    if (arg.startsWith("-")) {
      if (!arg.includes("=") && valueFlags.has(arg)) i++;
      continue;
    }
    return { flag: "eval", code: arg };
  }
  return { flag: "eval", code: "" };
}

function parseMultiFlag(
  args: string[],
  spec: {
    inlineShort: ReadonlySet<string>;
    valueShort: ReadonlySet<string>;
    attachedOnlyShort?: ReadonlySet<string>;
    inlineLong: ReadonlySet<string>;
    valueLong: ReadonlySet<string>;
  },
): ExtractedInline | null {
  let firstFlag: string | null = null;
  const snippets: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--" || arg === "-") break;
    if (!arg.startsWith("-")) break; // script file reached

    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        const key = arg.slice(0, eq);
        if (spec.inlineLong.has(key)) {
          firstFlag ??= key;
          snippets.push(arg.slice(eq + 1));
        }
        continue;
      }
      if (spec.inlineLong.has(arg)) {
        firstFlag ??= arg;
        snippets.push(args[i + 1] ?? "");
        i++;
        continue;
      }
      if (spec.valueLong.has(arg)) i++;
      continue;
    }

    const letters = arg.slice(1);
    for (let j = 0; j < letters.length; j++) {
      const ch = letters[j] ?? "";
      if (spec.inlineShort.has(ch)) {
        firstFlag ??= `-${ch}`;
        const rest = letters.slice(j + 1);
        if (rest.length > 0) {
          snippets.push(rest);
        } else {
          snippets.push(args[i + 1] ?? "");
          i++;
        }
        break;
      }
      if (spec.attachedOnlyShort?.has(ch)) {
        break;
      }
      if (spec.valueShort.has(ch)) {
        if (letters.slice(j + 1).length === 0) i++;
        break;
      }
    }
  }

  if (firstFlag === null) return null;
  return { flag: firstFlag, code: snippets.join("\n") };
}

function parsePowerShell(args: string[]): ExtractedInline | null {
  const valueFlags = new Set([
    "-executionpolicy",
    "-ep",
    "-workingdirectory",
    "-wd",
    "-inputformat",
    "-outputformat",
    "-settingsfile",
    "-configurationname",
  ]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    const lower = arg.toLowerCase();
    if (lower === "-f" || lower === "-file") return null;
    if (
      lower === "-e" ||
      lower === "-ec" ||
      lower === "-enc" ||
      lower === "-encodedcommand"
    ) {
      return {
        flag: "-EncodedCommand",
        code: args[i + 1] ?? "",
        encoded: true,
      };
    }
    if (lower === "-c" || lower === "-command") {
      return {
        flag: "-Command",
        code: args.slice(i + 1).join(" "),
      };
    }
    if (valueFlags.has(lower)) {
      i++;
      continue;
    }
    if (!arg.startsWith("-")) break;
  }
  return null;
}

export function formatInlineDetail(
  detail: string,
  match: InlineInterpreterMatch,
): string {
  if (match.hints.length === 0) return detail;
  const shown = match.hints.slice(0, 5).join(", ");
  return `${detail} [hints: ${shown}]`;
}

export function inlineInterpreterSummarySentence(
  commands: readonly string[],
  locale: Locale,
): string | null {
  const unique = [...new Set(commands)];
  if (unique.length === 0) return null;
  if (locale === "ja") {
    return `${
      unique.join("・")
    } による別言語インライン実行を含みます（中身は静的検証できません）。`;
  }
  return `Runs opaque inline code via ${
    unique.join(", ")
  } (not statically verified).`;
}

function clipCodePoints(text: string, maxCodePoints: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxCodePoints) return text;
  return chars.slice(0, Math.max(0, maxCodePoints - 3)).join("") + "...";
}

export function formatInlineFlowStep(
  match: InlineInterpreterMatch,
  locale: Locale,
): { text: string; unresolved: string } {
  const compactCode = match.code.replace(/\s+/g, " ").trim();
  const clipped = clipCodePoints(compactCode, 80);
  const shownHints = match.hints.slice(0, 5);

  if (locale === "ja") {
    const hintSuffix = shownHints.length > 0
      ? `（ヒント: ${shownHints.join(", ")}）`
      : "";
    const body = clipped
      ? `別言語のインラインコードを実行 (${match.command} ${match.flag}): ${clipped}${hintSuffix}。`
      : `別言語のインラインコードを実行 (${match.command} ${match.flag})${hintSuffix}。`;
    return {
      text: body,
      unresolved:
        `${match.command} に渡されたインラインコードの中身はシェル静的解析では検証できません。`,
    };
  }
  const hintSuffix = shownHints.length > 0
    ? ` (hints: ${shownHints.join(", ")})`
    : "";
  const body = clipped
    ? `Runs inline ${match.command} code (${match.flag}): ${clipped}${hintSuffix}.`
    : `Runs inline ${match.command} code (${match.flag})${hintSuffix}.`;
  return {
    text: body,
    unresolved:
      `Inline code passed to ${match.command} is opaque to shell static analysis.`,
  };
}
