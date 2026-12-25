import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(testsDir, "..");
const distDir = path.join(siteDir, "dist");

function readDistFile(relativePath: string): string {
  const fullPath = path.join(distDir, relativePath);
  assert.ok(
    existsSync(fullPath),
    `Expected build output "${relativePath}" at ${fullPath}. Run "npm run build" first.`,
  );
  return readFileSync(fullPath, "utf8");
}

const DISALLOWED_EXTERNAL_HOSTS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "use.typekit.net",
];

function assertNoExternalAssetLoads(html: string, label: string): void {
  for (const host of DISALLOWED_EXTERNAL_HOSTS) {
    assert.ok(
      !html.includes(host),
      `${label} must not reference external CDN host "${host}"`,
    );
  }
  const externalScript = html.match(/<script\b[^>]*\bsrc=["']https?:\/\/[^"']+["']/i);
  assert.equal(
    externalScript,
    null,
    `${label} must not load external scripts: ${externalScript?.[0] ?? ""}`,
  );
  const externalStylesheet = html.match(
    /<link\b[^>]*\brel=["'](?:stylesheet|preload|modulepreload|preconnect)["'][^>]*\bhref=["']https?:\/\/[^"']+["']/i,
  );
  assert.equal(
    externalStylesheet,
    null,
    `${label} must not load external stylesheets/preloads: ${externalStylesheet?.[0] ?? ""}`,
  );
  const externalHrefBeforeRel = html.match(
    /<link\b[^>]*\bhref=["']https?:\/\/[^"']+["'][^>]*\brel=["'](?:stylesheet|preload|modulepreload|preconnect)["']/i,
  );
  assert.equal(
    externalHrefBeforeRel,
    null,
    `${label} must not load external stylesheets/preloads: ${externalHrefBeforeRel?.[0] ?? ""}`,
  );
}

describe("static build output (site/dist)", () => {
  it("prerenders EN and JA pages with initial installer.sh analysis results", () => {
    const enHtml = readDistFile("index.html");
    const jaHtml = readDistFile("ja/index.html");

    assert.ok(enHtml.includes('lang="en"'), "index.html should declare lang=en");
    assert.ok(enHtml.includes("High risk"), "EN page should prerender risk badge");
    assert.ok(enHtml.includes("$PREFIX/bin/tool"), "EN page should prerender install target");
    assert.ok(enHtml.includes("wb-flow__children"), "EN page should prerender nested flow steps");
    assert.ok(enHtml.includes("apt-get"), "EN page should include nested apt-get action");
    for (
      const heading of [
        "Downloads",
        "Integrity checks",
        "CLI flags",
        "Environment variables",
      ]
    ) {
      assert.ok(enHtml.includes(heading), `EN page missing Details heading: ${heading}`);
    }

    assert.ok(jaHtml.includes('lang="ja"'), "ja/index.html should declare lang=ja");
    assert.ok(jaHtml.includes("高リスク"), "JA page should prerender JA risk badge");
    assert.ok(jaHtml.includes("$PREFIX/bin/tool"), "JA page should prerender install target");
    assert.ok(jaHtml.includes("wb-flow__children"), "JA page should prerender nested flow steps");
    assert.ok(jaHtml.includes("apt-get"), "JA page should include nested apt-get action");
    assert.ok(jaHtml.includes("ダウンロード"), "JA page should include JA Details headings");

    for (const [label, html] of [["index.html", enHtml], ["ja/index.html", jaHtml]] as const) {
      for (const flag of ["--web", "--no-browser", "--copy", "--no-color"]) {
        assert.ok(html.includes(flag), `${label} missing CLI flag: ${flag}`);
      }
      const match = html.match(
        /<script type="application\/json" id="portal-bootstrap">([\s\S]*?)<\/script>/,
      );
      assert.ok(match, `${label} missing #portal-bootstrap JSON`);
      const bootstrap = JSON.parse(match[1] ?? "{}");
      assert.ok(Array.isArray(bootstrap.presets) && bootstrap.presets.length >= 3);
      assert.equal(bootstrap.presets[0].filename, "installer.sh");
      assert.equal(bootstrap.presets[0].report.version, 1);
      assert.equal(bootstrap.presets[0].report.parse.ok, true);
    }
  });

  it("emits Web Worker bundle, single Wasm binary, and self-hosted fonts in dist/_assets/", () => {
    const assetsDir = path.join(distDir, "_assets");
    assert.ok(existsSync(assetsDir), `Expected ${assetsDir} to exist`);
    const files = readdirSync(assetsDir);

    const workers = files.filter((f) => /^analyze\.worker-.*\.js$/.test(f));
    const wasms = files.filter((f) => /^main-.*\.wasm$/.test(f));
    const fonts = files.filter((f) => f.endsWith(".woff2"));

    assert.equal(
      workers.length,
      1,
      `Expected 1 analyze.worker-*.js in _assets, found: ${workers.join(", ")}`,
    );
    assert.equal(
      wasms.length,
      1,
      `Expected 1 main-*.wasm in _assets (Worker-only), found: ${wasms.join(", ")}`,
    );
    assert.ok(fonts.length > 0, "Expected self-hosted .woff2 fonts in _assets");
  });

  it("includes strict CSP headers in dist/_headers", () => {
    const headers = readDistFile("_headers");
    assert.ok(headers.includes("Content-Security-Policy:"), "Missing CSP header");
    assert.ok(headers.includes("connect-src 'self'"), "CSP must enforce connect-src 'self'");
    assert.ok(headers.includes("'wasm-unsafe-eval'"), "CSP must allow 'wasm-unsafe-eval'");
    assert.ok(headers.includes("font-src 'self'"), "CSP must enforce font-src 'self'");
    assert.ok(headers.includes("worker-src 'self'"), "CSP must enforce worker-src 'self'");
  });

  it("contains no external CDN font or asset references in generated HTML", () => {
    assertNoExternalAssetLoads(readDistFile("index.html"), "dist/index.html");
    assertNoExternalAssetLoads(readDistFile("ja/index.html"), "dist/ja/index.html");
  });

  it("prerenders hidden language suggestion markup while preserving canonical and hreflang links", () => {
    const enHtml = readDistFile("index.html");
    const jaHtml = readDistFile("ja/index.html");

    assert.ok(enHtml.includes('<link rel="canonical" href="https://shxray.tiryoh.com/">'));
    assert.ok(enHtml.includes('<link rel="alternate" hreflang="ja" href="https://shxray.tiryoh.com/ja/">'));
    assert.ok(enHtml.includes('id="lang-suggest"'));
    assert.ok(enHtml.includes('data-current-lang="en"'));
    assert.match(enHtml, /id="lang-suggest"[^>]*\bhidden\b/);
    assert.ok(enHtml.includes('data-lang-switch="ja"'));

    assert.ok(jaHtml.includes('<link rel="canonical" href="https://shxray.tiryoh.com/ja/">'));
    assert.ok(jaHtml.includes('<link rel="alternate" hreflang="en" href="https://shxray.tiryoh.com/">'));
    assert.ok(jaHtml.includes('id="lang-suggest"'));
    assert.ok(jaHtml.includes('data-current-lang="ja"'));
    assert.match(jaHtml, /id="lang-suggest"[^>]*\bhidden\b/);
    assert.ok(jaHtml.includes('data-lang-switch="en"'));
  });
});
