import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import { analyze } from "../../src/analyze/analyze.ts";

Deno.test("detects inline foreign interpreters with medium baseline and high escalation on hints", async () => {
  const benign = await analyze(
    'ruby -e "require \'erb\'"\npython3 -c "import sys; print(sys.version)"\n',
    { name: "probe.sh" },
  );
  const benignFx = benign.sideEffects.filter((s) =>
    s.kind === "inline-interpreter"
  );
  assertEquals(benignFx.length, 2);
  assertEquals(benignFx[0]?.severity, "medium");
  assertEquals(benignFx[1]?.severity, "medium");
  assertEquals(benign.summary.risk, "medium");
  assertStringIncludes(benign.summary.headline, "Runs inline interpreter code");
  assert(
    benign.summary.sentences.some((s) =>
      s.includes("ruby") && s.includes("python3") &&
      s.includes("not statically verified")
    ),
  );

  const suspicious = await analyze(
    "python3 -c \"import subprocess; subprocess.run(['sudo', 'id'])\"\n",
    { name: "hidden-sudo.sh", locale: "en" },
  );
  const suspiciousJa = await analyze(
    "python3 -c \"import subprocess; subprocess.run(['sudo', 'id'])\"\n",
    { name: "hidden-sudo.sh", locale: "ja" },
  );

  assertEquals(suspicious.summary.risk, "high");
  const fx = suspicious.sideEffects.filter((s) =>
    s.kind === "inline-interpreter"
  );
  assertEquals(fx.length, 1);
  assertEquals(fx[0]?.severity, "high");
  assertStringIncludes(fx[0]?.detail ?? "", "sudo");
  assertStringIncludes(fx[0]?.detail ?? "", "subprocess");

  assertEquals(suspicious.flow.steps.length, 1);
  assertStringIncludes(suspicious.flow.steps[0]?.text ?? "", "python3");
  assertStringIncludes(suspicious.flow.steps[0]?.text ?? "", "subprocess");
  assertStringIncludes(
    suspicious.flow.steps[0]?.unresolved ?? "",
    "opaque to shell static analysis",
  );

  assert(
    suspiciousJa.summary.sentences.some((s) =>
      s.includes("python3") && s.includes("別言語インライン実行")
    ),
  );
  assertStringIncludes(
    suspiciousJa.flow.steps[0]?.text ?? "",
    "別言語のインラインコードを実行 (python3 -c)",
  );
  assertStringIncludes(
    suspiciousJa.flow.steps[0]?.unresolved ?? "",
    "シェル静的解析では検証できません",
  );
});

Deno.test("covers node, deno, perl, php, lua, pwsh, and osascript inline invocations", async () => {
  const script = [
    "node -e \"require('child_process').execSync('curl https://example.com/x')\"",
    'deno eval "console.log(1)"',
    'perl -pe "s/a/b/" file.txt',
    "perl -i.exe -E \"system('id')\"",
    "php -r \"shell_exec('whoami');\"",
    'lua -e "print(1)"',
    "pwsh -EncodedCommand SQBFAFgA",
    'osascript -e "display dialog \\"hi\\""',
    '/usr/bin/python3.12 -W ignore -uc "import urllib.request"',
  ].join("\n") + "\n";

  const report = await analyze(script, { name: "multi-lang.sh" });
  const fx = report.sideEffects.filter((s) => s.kind === "inline-interpreter");
  assertEquals(fx.length, 9);
  assertEquals(fx[0]?.severity, "high"); // node child_process + execSync + curl + http
  assertEquals(fx[1]?.severity, "medium"); // deno eval benign
  assertEquals(fx[2]?.severity, "medium"); // perl -pe benign
  assertEquals(fx[3]?.severity, "high"); // perl -i.exe -E system()
  assertEquals(fx[4]?.severity, "high"); // php -r shell_exec
  assertEquals(fx[5]?.severity, "medium"); // lua -e benign
  assertEquals(fx[6]?.severity, "high"); // pwsh -EncodedCommand
  assertStringIncludes(fx[6]?.detail ?? "", "encoded-command");
  assertEquals(fx[7]?.severity, "medium"); // osascript -e benign
  assertEquals(fx[8]?.severity, "high"); // python3.12 -W ignore -uc urllib
});

Deno.test("preserves inline interpreter calls under wrappers, substitutions, conditions, and functions", async () => {
  const script = [
    "run_root() {",
    '  sudo "$@"',
    "}",
    "log() {",
    "  python3 -c \"import os; os.system('id')\"",
    "}",
    'sudo env python3 -c "import subprocess"',
    'out=$(node -e "console.log(1)")',
    'if perl -E "exit 0"; then echo ok; fi',
    'run_root python3 -c "import base64"',
    "log",
  ].join("\n") + "\n";

  const report = await analyze(script, { name: "contexts.sh", locale: "en" });
  const fx = report.sideEffects.filter((s) => s.kind === "inline-interpreter");
  assertEquals(fx.length, 5);

  const flowText = flattenFlow(report.flow.steps).join("\n");
  assertStringIncludes(flowText, "With sudo, runs inline python3 code");
  assertStringIncludes(flowText, "Sets $out. Runs inline node code");
  assertStringIncludes(flowText, "Runs inline perl code (-E)");
  assertStringIncludes(flowText, "import base64");
  assertStringIncludes(flowText, "os.system");
});

Deno.test("does not false-positive on awk, version queries, or script file executions", async () => {
  const script = [
    "awk '{print $1}' input.txt",
    "gawk '{print $2}' input.txt",
    "python3 --version",
    "python3 script.py -c arg",
    "python3 -m venv .venv",
    "node script.js -e prod",
    "perl script.pl -e bar",
    "ruby script.rb -e baz",
    "php script.php -r",
    "pwsh -File setup.ps1 -Command ignored",
  ].join("\n") + "\n";

  const report = await analyze(script, { name: "non-inline.sh" });
  const fx = report.sideEffects.filter((s) => s.kind === "inline-interpreter");
  assertEquals(fx, []);
});

Deno.test("homebrew-install fixture records ruby -e probe as medium", async () => {
  const source = await Deno.readTextFile(
    new URL("../fixtures/homebrew-install.sh", import.meta.url),
  );
  const report = await analyze(source, { name: "homebrew-install.sh" });
  const fx = report.sideEffects.filter((s) => s.kind === "inline-interpreter");
  assertEquals(fx.length, 1);
  assertEquals(fx[0]?.severity, "medium");
  assertEquals(fx[0]?.evidence.line, 564);
});

function flattenFlow(
  steps: { text: string; unresolved: string | null; children: unknown[] }[],
): string[] {
  const out: string[] = [];
  for (const step of steps) {
    out.push(step.text);
    if (step.unresolved) out.push(step.unresolved);
    if (step.children.length > 0) {
      out.push(
        ...flattenFlow(
          step.children as {
            text: string;
            unresolved: string | null;
            children: unknown[];
          }[],
        ),
      );
    }
  }
  return out;
}
