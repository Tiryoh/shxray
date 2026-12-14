import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnalysisReport, Locale } from "@shxray/analyze";
import { stringifySafeJson } from "@shxray/escape";
import { buildWebHandoffUrl } from "../../src/web.ts";

import {
  buildAiPrompt,
  mentionsEscalation,
  renderPlainTerminal,
  riskLabel,
} from "../src/lib/format.ts";
import { parseScriptFragment } from "../src/lib/fragment.ts";
import {
  escapeHtml,
  renderDetailsHtml,
  renderFlowItemsHtml,
} from "../src/lib/report-html.ts";

function sampleReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  const locale: Locale = overrides.locale ?? "en";
  return {
    version: 1,
    locale,
    tool: { name: "shxray", version: "0.1.0" },
    source: {
      name: "installer.sh",
      bytes: 1200,
      lines: 42,
      shebang: "#!/usr/bin/env bash",
    },
    parse: { ok: true, variant: "bash", error: null },
    summary: {
      risk: "high",
      headline: "Pipes input into a shell; uses privilege escalation.",
      sentences: locale === "ja"
        ? [
          "$PREFIX/bin/tool にインストールします。",
          "sudo で権限昇格します。",
        ]
        : [
          "Installs to $PREFIX/bin/tool.",
          "Uses sudo for privilege escalation.",
        ],
      counts: {
        options: 1,
        environment: 1,
        installs: 1,
        privileges: 1,
        downloads: 1,
        integrity: 1,
        sideEffects: 1,
      },
    },
    flow: {
      entry: "main",
      note: null,
      steps: [
        {
          text: locale === "ja"
            ? "curl でアーカイブをダウンロード。"
            : "Downloads archive with curl.",
          unresolved: null,
          line: 10,
          children: [],
        },
        {
          text: locale === "ja"
            ? "sudo で $PREFIX/bin/tool へインストール。"
            : "With sudo, installs to $PREFIX/bin/tool.",
          unresolved: locale === "ja"
            ? "$PREFIX は実行時に決まります。"
            : "$PREFIX is resolved at runtime.",
          line: 25,
          children: [
            {
              text: locale === "ja"
                ? "apt-get で依存パッケージを導入。"
                : "Installs dependencies with apt-get.",
              unresolved: null,
              line: 28,
              children: [
                {
                  text: "Nested action",
                  unresolved: "Nested note",
                  line: 29,
                  children: [],
                },
              ],
            },
          ],
        },
      ],
      detailed: [],
    },
    platforms: {
      operatingSystems: ["darwin", "linux"],
      architectures: ["aarch64", "x86_64"],
      detections: [],
    },
    interface: {
      options: [
        {
          flags: ["--prefix"],
          takesValue: true,
          evidence: { line: 4, column: 1, snippet: "--prefix)" },
        },
      ],
      environment: [
        {
          name: "PREFIX",
          defaultValue: "/usr/local",
          origin: "parameter-default",
          evidence: { line: 3, column: 1, snippet: 'PREFIX="${PREFIX:-/usr/local}"' },
        },
      ],
    },
    installs: [
      {
        action: "install",
        destination: "$PREFIX/bin/tool",
        mode: "755",
        controls: [],
        evidence: { line: 25, column: 1, snippet: "sudo install -m 755 ..." },
      },
    ],
    privileges: [
      {
        kind: "sudo",
        detail: 'sudo install -m 755 "$TMP/tool" "$PREFIX/bin/tool"',
        evidence: { line: 25, column: 1, snippet: "sudo install -m 755 ..." },
      },
    ],
    network: {
      downloads: [
        {
          tool: "curl",
          urls: ["https://example.com/tool.tar.gz"],
          references: ['"$URL"'],
          evidence: { line: 10, column: 1, snippet: 'curl -fsSL "$URL"' },
        },
      ],
      integrity: [
        {
          tool: "sha256sum",
          verifies: true,
          detail: 'sha256sum -c "$TMP/checksums.txt"',
          evidence: { line: 12, column: 1, snippet: "sha256sum -c ..." },
        },
      ],
    },
    sideEffects: [
      {
        kind: "pipe-to-shell",
        severity: "high",
        detail: "curl -fsSL https://example.com/hook.sh | bash",
        evidence: { line: 35, column: 1, snippet: "curl ... | bash" },
      },
    ],
    notes: [],
    ...overrides,
  };
}

describe("mentionsEscalation", () => {
  it("detects sudo, doas, su, and pkexec in EN and JA", () => {
    const positives = [
      "Uses sudo for privilege escalation.",
      "With sudo, installs to /usr/local/bin/tool.",
      "Runs package install with doas.",
      "Executes command with su.",
      "Uses pkexec to elevate privileges.",
      "sudo で /usr/local/bin にインストールします。",
      "doas・pkexec で実行します。",
      "su でコマンドを実行します。",
    ];
    for (const sentence of positives) {
      assert.equal(mentionsEscalation(sentence), true, `expected true: ${sentence}`);
    }
  });

  it("does not false-positive on EN or JA negation statements", () => {
    const negatives = [
      "No sudo, doas, su, or pkexec use was found.",
      "No sudo usage detected.",
      "sudo / doas / su / pkexec の使用は検出されませんでした。",
      "sudo などの権限昇格は検出されませんでした。",
      "権限昇格は使用していません。",
      "This script does not use sudo.",
      "Downloads archive with curl.",
      "Installs to $HOME/.local/bin/tool.",
    ];
    for (const sentence of negatives) {
      assert.equal(mentionsEscalation(sentence), false, `expected false: ${sentence}`);
    }
  });
});

describe("renderPlainTerminal", () => {
  it("formats EN summary, nested flow, and unresolved notes", () => {
    const out = renderPlainTerminal(sampleReport({ locale: "en" }));
    assert.match(out, /^Summary\n/);
    assert.ok(out.includes("Installs to $PREFIX/bin/tool."));
    assert.ok(out.includes("\nFlow\n"));
    assert.ok(out.includes("1. Downloads archive with curl. [L10]"));
    assert.ok(out.includes("2. With sudo, installs to $PREFIX/bin/tool. [L25]"));
    assert.ok(out.includes("($PREFIX is resolved at runtime.)"));
    assert.ok(out.includes("- Installs dependencies with apt-get. [L28]"));
  });

  it("formats JA summary, flow, and parse error details", () => {
    const report = sampleReport({
      locale: "ja",
      parse: {
        ok: false,
        variant: "bash",
        error: { message: "unexpected EOF", line: 12, column: 4 },
      },
      flow: {
        entry: null,
        note: "構文エラーのため未構築。",
        steps: [],
        detailed: [],
      },
    });
    const out = renderPlainTerminal(report);
    assert.match(out, /^要約\n/);
    assert.ok(out.includes("\n処理の流れ\n"));
    assert.ok(out.includes("構文エラーのため未構築。"));
    assert.ok(out.includes("(該当する手順なし)"));
    assert.ok(out.includes("\n構文エラー\n"));
    assert.ok(out.includes("unexpected EOF (line 12:4)"));
  });

  it("escapes control, BiDi, and Unicode Tag chars while preserving Japanese and emoji ZWJ", () => {
    const report = sampleReport({
      locale: "ja",
      summary: {
        ...sampleReport({ locale: "ja" }).summary,
        sentences: ["日本語 👨‍👩‍👧‍👦 \u202eRLO \u{e0041} \u001b[2J"],
      },
    });
    const out = renderPlainTerminal(report);
    assert.ok(out.includes("日本語"));
    assert.ok(out.includes("👨‍👩‍👧‍👦"));
    assert.ok(out.includes("\\u202e"));
    assert.ok(out.includes("\\u{e0041}"));
    assert.ok(out.includes("\\u001b"));
    assert.ok(!out.includes("\u202e"));
    assert.ok(!out.includes("\u{e0041}"));
    assert.ok(!out.includes("\u001b"));
  });
});

describe("buildAiPrompt", () => {
  it("generates EN and JA prompts from structured report facts without raw script body", () => {
    const en = buildAiPrompt(sampleReport({ locale: "en" }), "en", 5000);
    assert.equal(en.trimmed, false);
    assert.ok(en.text.includes("AnalysisReport v1"));
    assert.ok(en.text.includes("Target: installer.sh (bash, 42 lines) / Risk: high"));
    assert.ok(en.text.includes("Summary:"));
    assert.ok(en.text.includes("Flow:"));
    assert.ok(en.text.includes("Detected facts:"));
    assert.ok(en.text.includes("pipe-to-shell[high]"));
    assert.ok(!en.text.includes("#!/usr/bin/env bash"));

    const ja = buildAiPrompt(sampleReport({ locale: "ja" }), "ja", 5000);
    assert.equal(ja.trimmed, false);
    assert.ok(ja.text.includes("対象: installer.sh (bash, 42 行) / リスク: high"));
    assert.ok(ja.text.includes("要約:"));
    assert.ok(ja.text.includes("処理の流れ:"));
    assert.ok(ja.text.includes("検出項目:"));
  });

  it("truncates to maxLength with trimmed: true without breaking surrogate pairs", () => {
    const report = sampleReport({ locale: "en" });
    report.summary.sentences = [`${"x".repeat(40)}${"🚀".repeat(120)}`];
    for (const maxLength of [180, 181, 240, 241]) {
      const built = buildAiPrompt(report, "en", maxLength);
      assert.equal(built.trimmed, true);
      assert.ok(built.text.length <= maxLength, `length ${built.text.length} > ${maxLength}`);
      assert.doesNotThrow(() => encodeURIComponent(built.text));
    }
  });

  it("neutralizes BiDi and Unicode Tag characters inside prompts while preserving newlines", () => {
    const report = sampleReport({ locale: "en" });
    report.source.name = "bad\u202e\u{e0041}.sh";
    const built = buildAiPrompt(report, "en", 5000);
    assert.ok(built.text.includes("\n"));
    assert.ok(built.text.includes("\\u202e"));
    assert.ok(built.text.includes("\\u{e0041}"));
    assert.ok(!built.text.includes("\u202e"));
    assert.ok(!built.text.includes("\u{e0041}"));
  });
});

describe("riskLabel and report-html helpers", () => {
  it("returns localized risk labels", () => {
    assert.equal(riskLabel("high", "en"), "High risk");
    assert.equal(riskLabel("high", "ja"), "高リスク");
    assert.equal(riskLabel("info", "ja"), "情報");
  });

  it("escapes HTML and invisible chars and renders recursive flow and all 8 details groups", () => {
    const escaped = escapeHtml('<script>\u202e\u{e0041}</script>');
    assert.equal(escaped, "&lt;script&gt;\\u202e\\u{e0041}&lt;/script&gt;");

    const json = stringifySafeJson({
      note: "日本語 👨‍👩‍👧‍👦 \u202e\u200b\u{e0041}\u009b",
    }, 2);
    assert.ok(!json.includes("\u202e"));
    assert.ok(!json.includes("\u{e0041}"));
    assert.ok(json.includes("\\u202e"));
    assert.ok(json.includes("\\udb40\\udc41"));
    assert.ok(json.includes("👨‍👩‍👧‍👦"));
    assert.deepEqual(JSON.parse(json), {
      note: "日本語 👨‍👩‍👧‍👦 \u202e\u200b\u{e0041}\u009b",
    });

    const report = sampleReport({ locale: "en" });
    const flowHtml = renderFlowItemsHtml(report.flow.steps);
    assert.ok(flowHtml.includes("wb-flow__children"));
    assert.ok(flowHtml.includes("Nested action"));
    assert.ok(flowHtml.includes("Nested note"));
    assert.ok(flowHtml.includes('data-jump-line="29"'));

    const detailsHtml = renderDetailsHtml(
      report,
      {
        platforms: "Platforms",
        installs: "Install paths",
        privileges: "Privileges",
        downloads: "Downloads",
        integrity: "Integrity checks",
        sideEffects: "Side effects",
        options: "CLI flags",
        environment: "Environment variables",
      },
      "None",
    );
    for (
      const heading of [
        "Platforms",
        "Install paths",
        "Privileges",
        "Downloads",
        "Integrity checks",
        "Side effects",
        "CLI flags",
        "Environment variables",
      ]
    ) {
      assert.ok(detailsHtml.includes(heading), `missing heading: ${heading}`);
    }
  });
});

describe("parseScriptFragment", () => {
  it("decodes deflate-raw fragment and sanitizes filename by code points", async () => {
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    await writer.write(new TextEncoder().encode("echo hello\n"));
    await writer.close();
    const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    const b64 = Buffer.from(compressed).toString("base64url");
    const rawName = `${"a".repeat(63)}🚀.sh`;

    const parsed = await parseScriptFragment(
      `#s=${b64}&name=${encodeURIComponent(rawName)}&variant=posix`,
    );
    assert.ok(parsed);
    assert.equal(parsed.source, "echo hello\n");
    assert.equal(parsed.variant, "posix");
    assert.equal(Array.from(parsed.name).length, 64);
    assert.ok(parsed.name.endsWith("🚀"));
    assert.doesNotThrow(() => encodeURIComponent(parsed.name));
  });

  it("round-trips URLs produced by CLI buildWebHandoffUrl", async () => {
    const script = '#!/bin/sh\n# 日本語テスト 🚀\ncurl -fsSL https://example.com/a | sh\n';
    const handoff = await buildWebHandoffUrl({
      source: script,
      name: "/tmp/secret/install.sh",
      variant: "posix",
      locale: "ja",
    });
    const url = new URL(handoff.url);
    assert.equal(url.pathname, "/ja/");
    const parsed = await parseScriptFragment(url.hash);
    assert.ok(parsed);
    assert.equal(parsed.source, script);
    assert.equal(parsed.name, "install.sh");
    assert.equal(parsed.variant, "posix");
  });
});
