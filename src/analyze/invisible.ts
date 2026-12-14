import type { SourceMap } from "./source.ts";
import type { FlowStep, Locale, Severity, SideEffectFact } from "./types.ts";

export type InvisibleCategory = "bidi" | "tag" | "control" | "zero-width";

export interface EscapeControlsOptions {
  /**
   * Preserve `\t`, `\n`, and CRLF (`\r\n`) for multi-line text such as AI prompts.
   * Standalone `\r` is still escaped. Defaults to `false`.
   */
  preserveWhitespace?: boolean;
  /**
   * Preserve a leading UTF-8 BOM (`U+FEFF`) at index 0. Defaults to `false`.
   */
  preserveLeadingBom?: boolean;
}

export interface InvisibleLineFinding {
  line: number;
  column: number;
  severity: Severity;
  count: number;
  categories: InvisibleCategory[];
  codePoints: number[];
  fact: SideEffectFact;
}

export interface InvisibleScanResult {
  totalChars: number;
  maxSeverity: Severity | null;
  categories: InvisibleCategory[];
  codePoints: number[];
  lineFindings: InvisibleLineFinding[];
  sideEffects: SideEffectFact[];
}

interface CharClassification {
  category: InvisibleCategory;
  severity: Severity;
}

const HIGH_RISK_CONTROLS = new Set<number>([
  0x0000, // NUL
  0x0008, // BS
  0x000d, // standalone CR
  0x001b, // ESC
  0x007f, // DEL
  0x009b, // CSI
]);

const CHAR_NAMES: Readonly<Record<number, string>> = {
  0x0000: "NUL",
  0x0007: "BEL",
  0x0008: "BS",
  0x000b: "VT",
  0x000c: "FF",
  0x000d: "CR",
  0x001b: "ESC",
  0x007f: "DEL",
  0x009b: "CSI",
  0x00ad: "SHY",
  0x061c: "ALM",
  0x200b: "ZWSP",
  0x200c: "ZWNJ",
  0x200d: "ZWJ",
  0x200e: "LRM",
  0x200f: "RLM",
  0x202a: "LRE",
  0x202b: "RLE",
  0x202c: "PDF",
  0x202d: "LRO",
  0x202e: "RLO",
  0x2060: "WJ",
  0x2066: "LRI",
  0x2067: "RLI",
  0x2068: "FSI",
  0x2069: "PDI",
  0xfeff: "BOM/ZWNBSP",
  0xe0001: "TAG-LANG",
  0xe007f: "TAG-CANCEL",
};

const EXTENDED_PICTOGRAPHIC = /^\p{Extended_Pictographic}$/u;

function isEmojiJoinParticipant(cp: number): boolean {
  if (cp === 0xfe0f || cp === 0x20e3) return true;
  if (cp >= 0x1f3fb && cp <= 0x1f3ff) return true; // skin tone modifiers
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return true; // regional indicators
  return EXTENDED_PICTOGRAPHIC.test(String.fromCodePoint(cp));
}

function previousCodePoint(text: string, index: number): number | null {
  if (index <= 0) return null;
  const low = text.charCodeAt(index - 1);
  if (low >= 0xdc00 && low <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return text.codePointAt(index - 2) ?? null;
    }
  }
  return low;
}

/**
 * Returns true when `U+200D` (ZWJ) at `index` joins two emoji components
 * (e.g., family or profession emoji sequences).
 */
function isEmojiZwj(text: string, index: number): boolean {
  const prev = previousCodePoint(text, index);
  const next = index + 1 < text.length
    ? text.codePointAt(index + 1) ?? null
    : null;
  if (prev === null || next === null) return false;
  return isEmojiJoinParticipant(prev) && isEmojiJoinParticipant(next);
}

function classifyCodePoint(
  cp: number,
  context: {
    atStart: boolean;
    followedByLf: boolean;
    inEmojiZwj: boolean;
  },
): CharClassification | null {
  // Normal whitespace: TAB, LF, and CR in CRLF.
  if (cp === 0x0009 || cp === 0x000a) return null;
  if (cp === 0x000d && context.followedByLf) return null;

  // Leading UTF-8 BOM is valid and ignored.
  if (cp === 0xfeff && context.atStart) return null;

  // Emoji ZWJ sequences (e.g. 👨‍👩‍👧‍👦, 👩‍💻) are normal emoji, not obfuscation.
  if (cp === 0x200d && context.inEmojiZwj) return null;

  // BiDi control characters (Trojan Source / CVE-2021-42574).
  if (
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0x200e ||
    cp === 0x200f ||
    cp === 0x061c
  ) {
    return { category: "bidi", severity: "high" };
  }

  // Unicode Tag block (invisible payload / prompt injection).
  if (cp >= 0xe0000 && cp <= 0xe007f) {
    return { category: "tag", severity: "high" };
  }

  // C0 / DEL / C1 control characters.
  if (cp < 0x0020 || cp === 0x007f || (cp >= 0x0080 && cp <= 0x009f)) {
    return {
      category: "control",
      severity: HIGH_RISK_CONTROLS.has(cp) ? "high" : "medium",
    };
  }

  // Zero-width and invisible formatting characters.
  if (
    cp === 0x200b ||
    cp === 0x200c ||
    cp === 0x200d ||
    (cp >= 0x2060 && cp <= 0x2064) ||
    cp === 0xfeff ||
    cp === 0x00ad
  ) {
    return { category: "zero-width", severity: "medium" };
  }

  return null;
}

export function formatCodePoint(cp: number): string {
  const hex = cp.toString(16).toUpperCase().padStart(4, "0");
  const name = CHAR_NAMES[cp] ??
    (cp >= 0xe0020 && cp <= 0xe007e ? "TAG" : null);
  return name ? `U+${hex} (${name})` : `U+${hex}`;
}

function escapeSingleCodePoint(cp: number): string {
  if (cp <= 0xffff) {
    return `\\u${cp.toString(16).padStart(4, "0")}`;
  }
  return `\\u{${cp.toString(16)}}`;
}

function escapeJsonCodePoint(text: string, index: number, cp: number): string {
  if (cp <= 0xffff) {
    return `\\u${cp.toString(16).padStart(4, "0")}`;
  }
  const high = text.charCodeAt(index).toString(16).padStart(4, "0");
  const low = text.charCodeAt(index + 1).toString(16).padStart(4, "0");
  return `\\u${high}\\u${low}`;
}

function utf8ByteLength(cp: number): number {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/**
 * Serializes a value to RFC 8259 JSON while escaping BiDi, zero-width,
 * Unicode Tag, DEL, and C1 control characters (`\uXXXX` / UTF-16 surrogate
 * pairs) so JSON output remains lossless under `JSON.parse()` without emitting
 * raw spoofing characters.
 */
export function stringifySafeJson(value: unknown, space?: number): string {
  const raw = JSON.stringify(value, null, space);
  if (raw === undefined) return "";
  let out = "";
  for (let i = 0; i < raw.length;) {
    const cp = raw.codePointAt(i) ?? 0;
    const step = cp > 0xffff ? 2 : 1;
    // JSON.stringify already escapes C0 (< 0x20) inside strings; only literal
    // indentation whitespace (LF/space) appears outside strings.
    if (cp === 0x000a || cp === 0x0009 || cp === 0x000d) {
      out += raw.slice(i, i + step);
      i += step;
      continue;
    }
    const inEmojiZwj = cp === 0x200d && isEmojiZwj(raw, i);
    const classified = classifyCodePoint(cp, {
      atStart: false,
      followedByLf: false,
      inEmojiZwj,
    });
    if (classified !== null || (cp >= 0xd800 && cp <= 0xdfff)) {
      out += escapeJsonCodePoint(raw, i, cp);
    } else {
      out += raw.slice(i, i + step);
    }
    i += step;
  }
  return out;
}

/**
 * Render untrusted source text without letting control, BiDi, zero-width,
 * or Unicode Tag characters spoof or alter terminal / HTML / AI prompt output.
 */
export function escapeControls(
  text: string,
  options: EscapeControlsOptions = {},
): string {
  const preserveWhitespace = options.preserveWhitespace === true;
  const preserveLeadingBom = options.preserveLeadingBom === true;
  let out = "";
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0;
    const step = cp > 0xffff ? 2 : 1;
    const followedByLf = cp === 0x000d && text.charCodeAt(i + 1) === 0x000a;

    if (preserveWhitespace) {
      if (cp === 0x0009 || cp === 0x000a || followedByLf) {
        out += text.slice(i, i + step);
        i += step;
        continue;
      }
    } else if (cp < 0x0020 || cp === 0x007f) {
      out += escapeSingleCodePoint(cp);
      i += step;
      continue;
    }

    if (cp === 0xfeff && i === 0 && preserveLeadingBom) {
      out += text.slice(i, i + step);
      i += step;
      continue;
    }

    const inEmojiZwj = cp === 0x200d && isEmojiZwj(text, i);
    const classified = classifyCodePoint(cp, {
      atStart: false,
      followedByLf,
      inEmojiZwj,
    });
    if (classified !== null || (cp >= 0xd800 && cp <= 0xdfff)) {
      out += escapeSingleCodePoint(cp);
    } else {
      out += text.slice(i, i + step);
    }
    i += step;
  }
  return out;
}

const CATEGORY_ORDER: readonly InvisibleCategory[] = [
  "bidi",
  "tag",
  "control",
  "zero-width",
];

function categoryLabel(category: InvisibleCategory, locale: Locale): string {
  if (locale === "ja") {
    switch (category) {
      case "bidi":
        return "BiDi 制御文字";
      case "tag":
        return "Unicode Tag 文字";
      case "control":
        return "制御文字";
      case "zero-width":
        return "ゼロ幅文字";
    }
  }
  switch (category) {
    case "bidi":
      return "BiDi control";
    case "tag":
      return "Unicode Tag";
    case "control":
      return "control char";
    case "zero-width":
      return "zero-width";
  }
}

function summarizeCodePoints(codePoints: number[], limit = 4): string {
  const shown = codePoints.slice(0, limit).map(formatCodePoint);
  const extra = codePoints.length - shown.length;
  return extra > 0 ? `${shown.join(", ")}, +${extra} more` : shown.join(", ");
}

function orderCategories(
  set: ReadonlySet<InvisibleCategory>,
): InvisibleCategory[] {
  return CATEGORY_ORDER.filter((category) => set.has(category));
}

function severityRank(severity: Severity): number {
  switch (severity) {
    case "info":
      return 0;
    case "low":
      return 1;
    case "medium":
      return 2;
    case "high":
      return 3;
  }
}

/**
 * Scans the entire raw script text for invisible, BiDi, Unicode Tag, and
 * non-whitespace control characters, aggregated to one finding per line.
 */
export function scanInvisibleCharacters(
  source: SourceMap,
): InvisibleScanResult {
  const text = source.text;
  const perLine = new Map<
    number,
    {
      firstColumn: number;
      severity: Severity;
      count: number;
      categories: Set<InvisibleCategory>;
      codePoints: number[];
      seenCodePoints: Set<number>;
    }
  >();

  let line = 1;
  let column = 1;
  let totalChars = 0;
  let maxSeverity: Severity | null = null;
  const allCategories = new Set<InvisibleCategory>();
  const allCodePoints: number[] = [];
  const seenAllCodePoints = new Set<number>();

  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0;
    const step = cp > 0xffff ? 2 : 1;

    if (cp === 0x000a) {
      line++;
      column = 1;
      i += step;
      continue;
    }

    const followedByLf = cp === 0x000d && text.charCodeAt(i + 1) === 0x000a;
    const inEmojiZwj = cp === 0x200d && isEmojiZwj(text, i);
    const classified = classifyCodePoint(cp, {
      atStart: i === 0,
      followedByLf,
      inEmojiZwj,
    });

    if (classified !== null) {
      totalChars++;
      allCategories.add(classified.category);
      if (!seenAllCodePoints.has(cp)) {
        seenAllCodePoints.add(cp);
        allCodePoints.push(cp);
      }
      if (
        maxSeverity === null ||
        severityRank(classified.severity) > severityRank(maxSeverity)
      ) {
        maxSeverity = classified.severity;
      }

      let record = perLine.get(line);
      if (!record) {
        record = {
          firstColumn: column,
          severity: classified.severity,
          count: 0,
          categories: new Set(),
          codePoints: [],
          seenCodePoints: new Set(),
        };
        perLine.set(line, record);
      }
      record.count++;
      record.categories.add(classified.category);
      if (severityRank(classified.severity) > severityRank(record.severity)) {
        record.severity = classified.severity;
      }
      if (!record.seenCodePoints.has(cp)) {
        record.seenCodePoints.add(cp);
        record.codePoints.push(cp);
      }
    }

    column += utf8ByteLength(cp);
    i += step;
  }

  const lineFindings: InvisibleLineFinding[] = [];
  const sideEffects: SideEffectFact[] = [];

  for (const [lineNumber, record] of perLine.entries()) {
    const categories = orderCategories(record.categories);
    const catText = categories.map((c) => categoryLabel(c, "en")).join(", ");
    const cpText = summarizeCodePoints(record.codePoints);
    const unit = record.count === 1 ? "char" : "chars";
    const detail = `${catText}: ${cpText} (${record.count} ${unit})`;
    const fact: SideEffectFact = {
      kind: "invisible-char",
      severity: record.severity,
      detail,
      evidence: {
        line: lineNumber,
        column: record.firstColumn,
        snippet: source.lineText(lineNumber),
      },
    };
    lineFindings.push({
      line: lineNumber,
      column: record.firstColumn,
      severity: record.severity,
      count: record.count,
      categories,
      codePoints: record.codePoints,
      fact,
    });
    sideEffects.push(fact);
  }

  return {
    totalChars,
    maxSeverity,
    categories: orderCategories(allCategories),
    codePoints: allCodePoints,
    lineFindings,
    sideEffects,
  };
}

export function invisibleSummarySentence(
  scan: InvisibleScanResult,
  locale: Locale,
): string | null {
  if (scan.totalChars === 0) return null;
  const lineNums = scan.lineFindings.map((f) => f.line);
  const shownLines = lineNums.slice(0, 5);
  const extraLines = lineNums.length - shownLines.length;
  const cpText = summarizeCodePoints(scan.codePoints, 4);

  if (locale === "ja") {
    const cats = scan.categories.map((c) => categoryLabel(c, "ja")).join("・");
    const lineText = extraLines > 0
      ? `${shownLines.join(", ")} ほか ${extraLines} 行`
      : shownLines.join(", ");
    return `${lineText}行目に不可視文字・制御文字（${cats}）を検出しました（計 ${scan.totalChars} 文字: ${cpText}）。`;
  }
  const cats = scan.categories.map((c) => categoryLabel(c, "en")).join(", ");
  const lineText = extraLines > 0
    ? `${shownLines.join(", ")} (+${extraLines} more)`
    : shownLines.join(", ");
  const lineWord = lineNums.length === 1 ? "line" : "lines";
  const charWord = scan.totalChars === 1 ? "char" : "chars";
  return `Contains invisible or control characters (${cats}) on ${lineWord} ${lineText} (${scan.totalChars} ${charWord}: ${cpText}).`;
}

export function invisibleFlowStepText(
  finding: InvisibleLineFinding,
  locale: Locale,
): { text: string; unresolved: string } {
  const cpText = summarizeCodePoints(finding.codePoints, 4);
  if (locale === "ja") {
    const cats = finding.categories.map((c) => categoryLabel(c, "ja")).join(
      "・",
    );
    return {
      text:
        `${finding.line}行目に不可視文字・制御文字（${cats}）を検出: ${cpText}（${finding.count} 文字）。`,
      unresolved:
        "見た目の表示と実際に解釈されるバイト列が異なる可能性があります。",
    };
  }
  const cats = finding.categories.map((c) => categoryLabel(c, "en")).join(", ");
  const charWord = finding.count === 1 ? "char" : "chars";
  return {
    text:
      `Contains invisible or control characters (${cats}) on line ${finding.line}: ${cpText} (${finding.count} ${charWord}).`,
    unresolved:
      "Visual rendering may differ from the bytes executed or parsed by the shell.",
  };
}

export function buildInvisibleFlowSteps(
  scan: InvisibleScanResult,
  locale: Locale,
  maxIndividual = 3,
): FlowStep[] {
  if (scan.lineFindings.length === 0) return [];
  const steps: FlowStep[] = [];
  const shown = scan.lineFindings.slice(0, maxIndividual);
  for (const finding of shown) {
    const { text, unresolved } = invisibleFlowStepText(finding, locale);
    steps.push({
      text,
      unresolved,
      line: finding.line,
      children: [],
    });
  }
  const rest = scan.lineFindings.slice(maxIndividual);
  if (rest.length > 0) {
    const restLines = rest.map((f) => f.line);
    const restChars = rest.reduce((sum, f) => sum + f.count, 0);
    steps.push({
      text: locale === "ja"
        ? `ほか ${rest.length} 行（${restLines.slice(0, 5).join(", ")}${
          restLines.length > 5 ? " ほか" : ""
        }行目）でも不可視文字・制御文字を計 ${restChars} 文字検出。`
        : `Also contains ${restChars} invisible or control characters across ${rest.length} more line(s) (${
          restLines.slice(0, 5).join(", ")
        }${restLines.length > 5 ? ", ..." : ""}).`,
      unresolved: locale === "ja"
        ? "詳細は --verbose または Details の side effects を確認してください。"
        : "See --verbose or Details side effects for every affected line.",
      line: rest[0]!.line,
      children: [],
    });
  }
  return steps;
}
