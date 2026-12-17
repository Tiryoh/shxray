import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "@std/assert";

import {
  buildWebHandoffUrl,
  extractWebFilename,
  formatOsc52Copy,
  formatOsc8Hyperlink,
  formatWebLinkLabel,
  MAX_OSC52_BASE64_CHARS,
  MAX_WEB_SOURCE_BYTES,
  normalizeWebBaseUrl,
} from "../../src/web.ts";

async function decodeFragmentSource(urlString: string): Promise<{
  source: string;
  name: string | null;
  variant: string | null;
}> {
  const url = new URL(urlString);
  const params = new URLSearchParams(url.hash.slice(1));
  const encoded = params.get("s") ?? "";
  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const source = await new Response(stream).text();
  return { source, name: params.get("name"), variant: params.get("variant") };
}

Deno.test("buildWebHandoffUrl builds EN and JA fragment URLs with basename only", async () => {
  const script = '#!/bin/sh\n# 日本語コメント 🚀\necho "hello"\n';
  const en = await buildWebHandoffUrl({
    source: script,
    name: "/home/alice/private/dir/setup.sh",
    variant: "posix",
    locale: "en",
  });
  assert(en.url.startsWith("https://shxray.tiryoh.com/#s="));
  assert(!en.url.includes("alice"));
  assert(!en.url.includes("private"));
  assertEquals(en.displayName, "setup.sh");
  assertEquals(en.host, "shxray.tiryoh.com");

  const decodedEn = await decodeFragmentSource(en.url);
  assertEquals(decodedEn.source, script);
  assertEquals(decodedEn.name, "setup.sh");
  assertEquals(decodedEn.variant, "posix");

  const ja = await buildWebHandoffUrl({
    source: script,
    name: "<stdin>",
    variant: "bash",
    locale: "ja",
    baseUrl: "http://127.0.0.1:4321/",
  });
  assert(ja.url.startsWith("http://127.0.0.1:4321/ja/#s="));
  const decodedJa = await decodeFragmentSource(ja.url);
  assertEquals(decodedJa.source, script);
  assertEquals(decodedJa.name, "stdin.sh");
  assertEquals(decodedJa.variant, "bash");
});

Deno.test("normalizeWebBaseUrl validates scheme and rejects unsafe URLs", () => {
  assertEquals(
    normalizeWebBaseUrl(undefined).href,
    "https://shxray.tiryoh.com/",
  );
  assertEquals(
    normalizeWebBaseUrl("https://pr-11-shxray.tiryoh.workers.dev/").origin,
    "https://pr-11-shxray.tiryoh.workers.dev",
  );
  assertThrows(() => normalizeWebBaseUrl("javascript:alert(1)"));
  assertThrows(() => normalizeWebBaseUrl("file:///etc/passwd"));
  assertThrows(() => normalizeWebBaseUrl("https://user:pass@example.com"));
  assertThrows(() => normalizeWebBaseUrl("https://example.com/?q=1"));
  assertThrows(() => normalizeWebBaseUrl("https://example.com/#frag"));
});

Deno.test("buildWebHandoffUrl rejects scripts exceeding size limits", async () => {
  const oversized = "a".repeat(MAX_WEB_SOURCE_BYTES + 1);
  await assertRejects(
    () =>
      buildWebHandoffUrl({
        source: oversized,
        name: "huge.sh",
        variant: "bash",
        locale: "en",
      }),
    Error,
    "too large for --web",
  );
});

Deno.test("extractWebFilename strips directories, control chars, and enforces code-point cap", () => {
  assertEquals(extractWebFilename("<stdin>"), "stdin.sh");
  assertEquals(extractWebFilename("C:\\Users\\me\\install.sh"), "install.sh");
  assertEquals(extractWebFilename("dir/bad\u001b[2J.sh"), "bad[2J.sh");
  const longEmoji = `${"a".repeat(63)}🚀.sh`;
  const clipped = extractWebFilename(longEmoji);
  assertEquals(Array.from(clipped).length, 64);
  assert(clipped.endsWith("🚀"));
});

Deno.test("OSC 8 hyperlink escapes malicious filenames in labels", () => {
  const labelEn = formatWebLinkLabel(
    "bad\u202e\u001b[2J.sh",
    "shxray.tiryoh.com",
    "en",
  );
  assertStringIncludes(labelEn, "\\u202e");
  assertStringIncludes(labelEn, "\\u001b");
  assert(!labelEn.includes("\u202e"));

  const labelJa = formatWebLinkLabel("installer.sh", "shxray.tiryoh.com", "ja");
  assertEquals(labelJa, "shxray.tiryoh.com で installer.sh を開く");

  const link = formatOsc8Hyperlink(
    "https://shxray.tiryoh.com/#s=abc&name=installer.sh",
    labelJa,
  );
  assertEquals(
    link,
    "\u001b]8;;https://shxray.tiryoh.com/#s=abc&name=installer.sh\u001b\\shxray.tiryoh.com で installer.sh を開く\u001b]8;;\u001b\\",
  );
});

Deno.test("OSC 52 encodes clipboard sequence and enforces size limit", () => {
  const url = "https://shxray.tiryoh.com/#s=abc&name=install.sh&variant=bash";
  const ok = formatOsc52Copy(url);
  assertEquals(ok.ok, true);
  if (ok.ok) {
    assert(ok.sequence.startsWith("\u001b]52;c;"));
    assert(ok.sequence.endsWith("\u001b\\"));
    const b64 = ok.sequence.slice("\u001b]52;c;".length, -"\u001b\\".length);
    assertEquals(atob(b64), url);
  }

  const huge = "x".repeat(MAX_OSC52_BASE64_CHARS);
  const tooLarge = formatOsc52Copy(huge);
  assertEquals(tooLarge.ok, false);
});
