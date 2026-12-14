import type { AnalysisReport, FlowStep, Locale } from "@shxray/analyze";
import { escapeControls } from "@shxray/escape";

const PRIVILEGE_PATTERN =
  /\b(?:With|with) (?:sudo|doas|su|pkexec)\b|\b(?:sudo|doas|pkexec)\b|\b(?:sudo|doas|su|pkexec)(?:・(?:sudo|doas|su|pkexec))*\s*で|(?<=with )su\b|\bsu(?=\s*で)/;
const NEGATED_PRIVILEGE_PATTERN =
  /^(?:No |sudo \/ doas \/ su \/ pkexec の使用は検出されませんでした|sudo\s+などの権限昇格は検出されませんでした|権限昇格は使)|\bdoes\s+not\s+use\s+(?:sudo|doas|su|pkexec)\b/i;

export function mentionsEscalation(text: string): boolean {
  if (NEGATED_PRIVILEGE_PATTERN.test(text.trim())) return false;
  if (text.includes("権限昇格は") && text.includes("ません")) return false;
  return PRIVILEGE_PATTERN.test(text);
}

function truncateUnicode(text: string, maxCodeUnits: number): string {
  if (maxCodeUnits <= 0) return "";
  let result = "";
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    // Replace any lone surrogate so encodeURIComponent never throws URIError.
    const safe =
      code !== undefined && code >= 0xd800 && code <= 0xdfff ? "\uFFFD" : ch;
    if (units + safe.length > maxCodeUnits) break;
    result += safe;
    units += safe.length;
  }
  return result;
}

export function renderPlainTerminal(report: AnalysisReport): string {
  const isJa = (report.locale ?? "en") === "ja";
  const lines: string[] = [];

  lines.push(isJa ? "要約" : "Summary");
  for (const sentence of report.summary.sentences) {
    lines.push(`  ${escapeControls(sentence)}`);
  }

  lines.push("");
  lines.push(isJa ? "処理の流れ" : "Flow");
  if (report.flow.note) {
    lines.push(`  ${escapeControls(report.flow.note)}`);
  }
  if (report.flow.steps.length === 0) {
    lines.push(isJa ? "  (該当する手順なし)" : "  (no steps)");
  } else {
    report.flow.steps.forEach((step, idx) => {
      formatStep(step, `${idx + 1}.`, "  ", lines);
    });
  }

  if (report.parse.error) {
    lines.push("");
    lines.push(isJa ? "構文エラー" : "Parse error");
    const loc = report.parse.error.line
      ? ` (line ${report.parse.error.line}:${report.parse.error.column ?? 1})`
      : "";
    lines.push(`  ${escapeControls(report.parse.error.message)}${loc}`);
  }

  return lines.join("\n");
}

function formatStep(
  step: FlowStep,
  prefix: string,
  indent: string,
  out: string[],
): void {
  const lineTag = step.line ? ` [L${step.line}]` : "";
  out.push(`${indent}${prefix} ${escapeControls(step.text)}${lineTag}`);
  if (step.unresolved) {
    out.push(`${indent}   (${escapeControls(step.unresolved)})`);
  }
  for (const child of step.children) {
    formatStep(child, "-", `${indent}   `, out);
  }
}

export function riskLabel(risk: AnalysisReport["summary"]["risk"], locale: Locale): string {
  if (locale === "ja") {
    switch (risk) {
      case "high":
        return "高リスク";
      case "medium":
        return "中リスク";
      case "low":
        return "低リスク";
      case "info":
        return "情報";
    }
  }
  switch (risk) {
    case "high":
      return "High risk";
    case "medium":
      return "Medium risk";
    case "low":
      return "Low risk";
    case "info":
      return "Info";
  }
}

export interface BuiltPrompt {
  text: string;
  trimmed: boolean;
}

export function buildAiPrompt(
  report: AnalysisReport,
  locale: Locale,
  maxLength = 5000,
): BuiltPrompt {
  const isJa = locale === "ja";
  const header = isJa
    ? [
      "以下は shxray がシェルスクリプトを実行せずに静的解析した結果（AnalysisReport v1）です。",
      "この結果をもとに、次の3点をわかりやすく教えてください。",
      "1. このスクリプトは何をインストール・変更しようとしているか",
      "2. sudo などの権限昇格や危険な処理（pipe-to-shell、eval、rm -rf 等）で注意すべき箇所",
      "3. 実行前に確認しておくべきポイント",
      "※ 静的解析で未解決の変数（$URL など）は推測で断定せず、手動確認が必要と明記してください。",
    ].join("\n")
    : [
      "Below is the static analysis output (AnalysisReport v1) produced by shxray without executing the shell script.",
      "Based on this report, please explain:",
      "1. What this script installs or changes on the system",
      "2. Any privilege escalation (sudo, etc.) or risky patterns (pipe-to-shell, eval, rm -rf) to watch closely",
      "3. What to double-check before running it",
      "Do not guess unresolved runtime variables (such as $URL); note them as requiring manual verification.",
    ].join("\n");

  const sections: string[] = [];
  sections.push(
    isJa
      ? `対象: ${report.source.name} (${report.parse.variant}, ${report.source.lines} 行) / リスク: ${report.summary.risk}`
      : `Target: ${report.source.name} (${report.parse.variant}, ${report.source.lines} lines) / Risk: ${report.summary.risk}`,
  );

  if (!report.parse.ok && report.parse.error) {
    const loc = report.parse.error.line ? ` (L${report.parse.error.line})` : "";
    sections.push(
      `${isJa ? "構文エラー" : "Parse error"}: ${report.parse.error.message}${loc}`,
    );
  }

  if (report.summary.sentences.length > 0) {
    sections.push(
      `${isJa ? "要約" : "Summary"}:\n${report.summary.sentences.map((s) => `- ${s}`).join("\n")}`,
    );
  }

  if (report.flow.steps.length > 0) {
    const stepLines = report.flow.steps.slice(0, 15).map((step, i) => {
      const ln = step.line ? ` [L${step.line}]` : "";
      return `${i + 1}. ${step.text}${ln}`;
    });
    if (report.flow.steps.length > 15) {
      stepLines.push(
        isJa
          ? `…ほか ${report.flow.steps.length - 15} ステップ`
          : `…and ${report.flow.steps.length - 15} more steps`,
      );
    }
    sections.push(`${isJa ? "処理の流れ" : "Flow"}:\n${stepLines.join("\n")}`);
  }

  const details: string[] = [];
  if (
    report.platforms.operatingSystems.length > 0 ||
    report.platforms.architectures.length > 0
  ) {
    details.push(
      `Platforms: OS=[${report.platforms.operatingSystems.join(", ")}] Arch=[${report.platforms.architectures.join(", ")}]`,
    );
  }
  if (report.privileges.length > 0) {
    details.push(
      `Privileges: ${report.privileges.map((p) => `${p.kind} (L${p.evidence.line})`).join(", ")}`,
    );
  }
  if (report.installs.length > 0) {
    details.push(
      `Installs: ${report.installs.map((i) => `${i.action} ${i.destination} (L${i.evidence.line})`).join(", ")}`,
    );
  }
  if (report.network.downloads.length > 0) {
    details.push(
      `Downloads: ${
        report.network.downloads
          .map((d) => `${d.tool} ${[...d.urls, ...d.references].join(" ")} (L${d.evidence.line})`)
          .join("; ")
      }`,
    );
  }
  if (report.network.integrity.length > 0) {
    details.push(
      `Integrity: ${report.network.integrity.map((i) => `${i.tool} (${i.verifies ? "verifies" : "runs"}, L${i.evidence.line})`).join(", ")}`,
    );
  }
  if (report.sideEffects.length > 0) {
    details.push(
      `Side effects: ${report.sideEffects.map((s) => `${s.kind}[${s.severity}] ${s.detail} (L${s.evidence.line})`).join("; ")}`,
    );
  }

  if (details.length > 0) {
    sections.push(`${isJa ? "検出項目" : "Detected facts"}:\n${details.map((d) => `- ${d}`).join("\n")}`);
  }

  const full = escapeControls(`${header}\n\n---\n${sections.join("\n\n")}`, {
    preserveWhitespace: true,
  });
  if (full.length <= maxLength) {
    return { text: truncateUnicode(full, full.length), trimmed: false };
  }
  const suffix = isJa ? "\n…(URL長制限のため省略)" : "\n…(truncated for URL length)";
  const budget = Math.max(0, maxLength - suffix.length);
  return {
    text: truncateUnicode(full, budget) + suffix,
    trimmed: true,
  };
}
