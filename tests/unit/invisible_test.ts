import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import { analyze } from "../../src/analyze/analyze.ts";
import { escapeControls } from "../../src/render/escape.ts";

Deno.test("detects BiDi Trojan Source controls as high risk in EN and JA", async () => {
  const script = '# check \u202e" ; echo evil # \u2066\necho ok\n';
  const en = await analyze(script, { name: "bidi.sh", locale: "en" });
  const ja = await analyze(script, { name: "bidi.sh", locale: "ja" });

  assertEquals(en.summary.risk, "high");
  assertStringIncludes(
    en.summary.headline,
    "Contains invisible or control characters",
  );
  const fx = en.sideEffects.filter((s) => s.kind === "invisible-char");
  assertEquals(fx.length, 1);
  assertEquals(fx[0]?.severity, "high");
  assertEquals(fx[0]?.evidence.line, 1);
  assertStringIncludes(fx[0]?.detail ?? "", "U+202E (RLO)");
  assertStringIncludes(fx[0]?.detail ?? "", "U+2066 (LRI)");

  // UTF-8 byte column matches SourceMap.location() after non-ASCII text.
  const nonAscii = await analyze("# 日本語 \u202e\n", { name: "col.sh" });
  const nonAsciiFx = nonAscii.sideEffects.find((s) =>
    s.kind === "invisible-char"
  );
  // "# " (2) + "日本語" (9) + " " (1) = 12 bytes before U+202E -> 1-based byte column 13.
  assertEquals(nonAsciiFx?.evidence.column, 13);

  assert(
    en.summary.sentences.some((s) =>
      s.includes("invisible or control characters") && s.includes("U+202E")
    ),
  );
  assert(
    en.flow.steps.some((step) =>
      step.line === 1 && step.text.includes("U+202E") &&
      step.unresolved !== null
    ),
  );

  assert(
    ja.summary.sentences.some((s) =>
      s.includes("不可視文字・制御文字") && s.includes("BiDi 制御文字")
    ),
  );
  assert(
    ja.flow.steps.some((step) =>
      step.line === 1 && step.text.includes("不可視文字・制御文字") &&
      step.unresolved !== null
    ),
  );
});

Deno.test("detects Unicode Tag payloads as high and aggregates per line", async () => {
  const tags = String.fromCodePoint(
    0xe0001,
    ...Array.from({ length: 40 }, () => 0xe0041),
    0xe007f,
  );
  const report = await analyze(`echo hi # ${tags}\n`, { name: "tags.sh" });

  assertEquals(report.summary.risk, "high");
  const fx = report.sideEffects.filter((s) => s.kind === "invisible-char");
  assertEquals(fx.length, 1);
  assertEquals(fx[0]?.severity, "high");
  assertStringIncludes(fx[0]?.detail ?? "", "Unicode Tag");
  assertStringIncludes(fx[0]?.detail ?? "", "42 chars");
  assertStringIncludes(fx[0]?.detail ?? "", "U+E0001 (TAG-LANG)");
});

Deno.test("classifies deceptive controls as high and zero-width / benign controls as medium", async () => {
  const highScript = [
    "echo a\u001b[2J",
    "echo safe\recho evil",
    "echo b\u0008c",
    "echo d\u009b2J",
    "echo e\u007f",
    "echo f\u0000",
  ].join("\n") + "\n";
  const highReport = await analyze(highScript, { name: "ctrl-high.sh" });
  const highFx = highReport.sideEffects.filter((s) =>
    s.kind === "invisible-char"
  );
  assertEquals(highFx.length, 6);
  for (const fact of highFx) {
    assertEquals(fact.severity, "high");
  }
  // Flow caps individual steps to 3 + 1 summary step.
  const flowInvisible = highReport.flow.steps.filter((s) =>
    s.text.includes("invisible or control characters")
  );
  assertEquals(flowInvisible.length, 4);

  const medScript = [
    "echo z\u200bw",
    "echo z\u200cn",
    "echo a\u200db",
    "echo w\u2060j",
    "echo b\ufeffom",
    "echo s\u00adhyp",
    "echo bel\u0007",
    "echo nel\u0085",
  ].join("\n") + "\n";
  const medReport = await analyze(medScript, { name: "ctrl-med.sh" });
  assertEquals(medReport.summary.risk, "medium");
  const medFx = medReport.sideEffects.filter((s) =>
    s.kind === "invisible-char"
  );
  assertEquals(medFx.length, 8);
  for (const fact of medFx) {
    assertEquals(fact.severity, "medium");
  }
});

Deno.test("still reports invisible characters when shell parsing fails", async () => {
  const broken = 'if [ "$X" = "1"\n# \u202ehidden\n';
  const report = await analyze(broken, { name: "broken.sh" });

  assertEquals(report.parse.ok, false);
  assertEquals(report.summary.risk, "high");
  assert(
    report.sideEffects.some((s) =>
      s.kind === "invisible-char" && s.severity === "high" &&
      s.evidence.line === 2
    ),
  );
  assert(
    report.summary.sentences.some((s) =>
      s.includes("invisible or control characters")
    ),
  );
  assert(
    report.flow.steps.some((step) =>
      step.line === 2 && step.text.includes("U+202E")
    ),
  );
});

Deno.test("does not false-positive on Japanese, emoji ZWJ, CRLF, leading BOM, or ANSI text literals", async () => {
  const cleanScript = "\uFEFF#!/bin/sh\r\n" +
    "# 日本語コメント：インストール先　確認（ひらがな・カタカナ・漢字）\r\n" +
    'echo "家族 👨‍👩‍👧‍👦 開発者 👩‍💻 炎 ❤️‍🔥 承認 👍🏽 注意 ⚠️ 🚀"\r\n' +
    "printf '\\033[31mred\\033[0m\\n'\r\n" +
    "\techo ok\r\n";

  const report = await analyze(cleanScript, { name: "clean.sh", locale: "ja" });
  const fx = report.sideEffects.filter((s) => s.kind === "invisible-char");
  assertEquals(fx, []);
  assertEquals(report.summary.risk, "info");
});

Deno.test("escapeControls escapes BiDi, zero-width, Tag, and C0/C1 while preserving Japanese and emoji ZWJ", () => {
  const input =
    "日本語 👨‍👩‍👧‍👦 👩‍💻 ❤️‍🔥 \u001b[31m \u009b2J \u202eRLO \u200bZWSP a\u200db \u{e0041} \ufeff";
  const escaped = escapeControls(input);

  assertStringIncludes(escaped, "日本語");
  assertStringIncludes(escaped, "👨‍👩‍👧‍👦");
  assertStringIncludes(escaped, "👩‍💻");
  assertStringIncludes(escaped, "❤️‍🔥");
  assertStringIncludes(escaped, "\\u001b");
  assertStringIncludes(escaped, "\\u009b");
  assertStringIncludes(escaped, "\\u202e");
  assertStringIncludes(escaped, "\\u200b");
  assertStringIncludes(escaped, "a\\u200db");
  assertStringIncludes(escaped, "\\u{e0041}");
  assertStringIncludes(escaped, "\\ufeff");
  assert(!escaped.includes("\u001b"));
  assert(!escaped.includes("\u202e"));
  assert(!escaped.includes("\u{e0041}"));

  const multiline = "line1\tcol2\r\nline2\rspoof\n\u202e\u{e0041}";
  const preserved = escapeControls(multiline, { preserveWhitespace: true });
  assertEquals(
    preserved,
    "line1\tcol2\r\nline2\\u000dspoof\n\\u202e\\u{e0041}",
  );
});

Deno.test("real installer fixtures produce zero invisible-char false positives", async () => {
  const fixturesDir = new URL("../fixtures/", import.meta.url);
  for await (const entry of Deno.readDir(fixturesDir)) {
    if (!entry.name.endsWith(".sh")) continue;
    const text = await Deno.readTextFile(new URL(entry.name, fixturesDir));
    const report = await analyze(text, { name: entry.name });
    const hits = report.sideEffects.filter((s) => s.kind === "invisible-char");
    assertEquals(hits, [], `unexpected invisible-char hit in ${entry.name}`);
  }
});
