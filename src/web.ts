import type { Locale, ShellVariant } from "./analyze/types.ts";
import { escapeControls } from "./render/escape.ts";

export const DEFAULT_WEB_URL = "https://shxray.tiryoh.com";
export const MAX_WEB_SOURCE_BYTES = 256 * 1024;
export const MAX_WEB_ENCODED_CHARS = 65_536;
export const MAX_OSC52_BASE64_CHARS = 73_728;
export const MAX_WINDOWS_CMD_URL_CHARS = 30_000;

export interface BuildWebUrlOptions {
  source: string;
  name: string;
  variant: ShellVariant;
  locale: Locale;
  baseUrl?: string;
}

export interface WebHandoffResult {
  url: string;
  host: string;
  displayName: string;
  sourceBytes: number;
  encodedChars: number;
}

export type Osc52Result =
  | { ok: true; sequence: string; base64Chars: number }
  | { ok: false; reason: "too-large"; base64Chars: number };

export type OpenBrowserResult =
  | { opened: true; command: string }
  | { opened: false; reason: string };

export function normalizeWebBaseUrl(raw?: string): URL {
  const input = raw?.trim();
  const candidate = input && input.length > 0 ? input : DEFAULT_WEB_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`invalid SHXRAY_WEB_URL: ${candidate}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `SHXRAY_WEB_URL must use http:// or https:// (got ${parsed.protocol})`,
    );
  }
  if (parsed.username || parsed.password) {
    throw new Error("SHXRAY_WEB_URL must not contain credentials");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("SHXRAY_WEB_URL must not contain query or fragment parts");
  }
  return parsed;
}

export function extractWebFilename(name: string): string {
  if (!name || name === "<stdin>" || name === "-") return "stdin.sh";
  const parts = name.split(/[/\\]+/).filter((part) => part.length > 0);
  const last = parts[parts.length - 1] ?? "";
  const chars: string[] = [];
  for (const ch of last) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code < 0x20 || code === 0x7f) continue;
    if (code >= 0xd800 && code <= 0xdfff) continue;
    chars.push(ch);
  }
  const trimmed = Array.from(chars.join("").trim()).slice(0, 64).join("");
  return trimmed.length > 0 ? trimmed : "stdin.sh";
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return globalThis.btoa(binary);
}

function encodeBase64Url(bytes: Uint8Array): string {
  return encodeBase64(bytes)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Compresses a shell script into a `#s=<deflate-raw-base64url>` fragment URL
 * compatible with `site/src/lib/fragment.ts`. Pure Web APIs only (no `Deno.*`).
 */
export async function buildWebHandoffUrl(
  options: BuildWebUrlOptions,
): Promise<WebHandoffResult> {
  const baseUrl = normalizeWebBaseUrl(options.baseUrl);
  const rawBytes = new TextEncoder().encode(options.source);
  if (rawBytes.byteLength > MAX_WEB_SOURCE_BYTES) {
    throw new Error(
      `script is too large for --web (${rawBytes.byteLength} bytes; limit is ${MAX_WEB_SOURCE_BYTES} bytes). Open ${baseUrl.origin} and load the .sh file locally instead.`,
    );
  }

  const compressed = await deflateRaw(rawBytes);
  const encoded = encodeBase64Url(compressed);
  if (encoded.length > MAX_WEB_ENCODED_CHARS) {
    throw new Error(
      `compressed script is too large for --web (${encoded.length} chars; limit is ${MAX_WEB_ENCODED_CHARS} chars). Open ${baseUrl.origin} and load the .sh file locally instead.`,
    );
  }

  const displayName = extractWebFilename(options.name);
  const params = new URLSearchParams();
  params.set("s", encoded);
  params.set("name", displayName);
  params.set("variant", options.variant);

  const basePath = baseUrl.pathname.replace(/\/+$/, "");
  const localePath = options.locale === "ja" ? "/ja/" : "/";
  const url = `${baseUrl.origin}${basePath}${localePath}#${params.toString()}`;

  return {
    url,
    host: baseUrl.host,
    displayName,
    sourceBytes: rawBytes.byteLength,
    encodedChars: encoded.length,
  };
}

export function formatWebLinkLabel(
  displayName: string,
  host: string,
  locale: Locale,
): string {
  const safeName = escapeControls(displayName);
  const safeHost = escapeControls(host);
  return locale === "ja"
    ? `${safeHost} で ${safeName} を開く`
    : `Open ${safeName} in ${safeHost}`;
}

export function formatOsc8Hyperlink(url: string, label: string): string {
  let safeUrl = "";
  for (const ch of url) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) continue;
    safeUrl += ch;
  }
  const safeLabel = escapeControls(label);
  return `\u001b]8;;${safeUrl}\u001b\\${safeLabel}\u001b]8;;\u001b\\`;
}

export function formatOsc52Copy(text: string): Osc52Result {
  const encoded = encodeBase64(new TextEncoder().encode(text));
  if (encoded.length > MAX_OSC52_BASE64_CHARS) {
    return {
      ok: false,
      reason: "too-large",
      base64Chars: encoded.length,
    };
  }
  return {
    ok: true,
    sequence: `\u001b]52;c;${encoded}\u001b\\`,
    base64Chars: encoded.length,
  };
}

function readEnvIfAllowed(key: string): string | undefined {
  const permission = Deno.permissions.querySync({ name: "env", variable: key });
  if (permission.state !== "granted") return undefined;
  return Deno.env.get(key);
}

/**
 * Opens a URL in the default desktop browser without invoking a shell.
 */
export async function openInBrowser(url: string): Promise<OpenBrowserResult> {
  const os = Deno.build.os;
  let candidates: Array<{ cmd: string; args: string[] }>;

  if (os === "darwin") {
    candidates = [
      { cmd: "/usr/bin/open", args: [url] },
      { cmd: "open", args: [url] },
    ];
  } else if (os === "linux") {
    const isWsl = Boolean(
      readEnvIfAllowed("WSL_DISTRO_NAME") || readEnvIfAllowed("WSL_INTEROP"),
    );
    const hasDisplay = Boolean(
      readEnvIfAllowed("DISPLAY") || readEnvIfAllowed("WAYLAND_DISPLAY"),
    );
    if (!isWsl && !hasDisplay) {
      return {
        opened: false,
        reason: "no GUI display detected (DISPLAY/WAYLAND_DISPLAY unset)",
      };
    }
    const wslCandidates = [
      { cmd: "/usr/bin/wslview", args: [url] },
      { cmd: "/usr/local/bin/wslview", args: [url] },
      { cmd: "wslview", args: [url] },
    ];
    const xdgCandidates = [
      { cmd: "/usr/bin/xdg-open", args: [url] },
      { cmd: "/usr/local/bin/xdg-open", args: [url] },
      { cmd: "/run/current-system/sw/bin/xdg-open", args: [url] },
      { cmd: "xdg-open", args: [url] },
    ];
    candidates = isWsl
      ? [...wslCandidates, ...xdgCandidates]
      : [...xdgCandidates, ...wslCandidates];
  } else if (os === "windows") {
    if (url.length > MAX_WINDOWS_CMD_URL_CHARS) {
      return {
        opened: false,
        reason:
          `URL length (${url.length}) exceeds Windows command-line limit (${MAX_WINDOWS_CMD_URL_CHARS})`,
      };
    }
    candidates = [
      {
        cmd: "C:\\Windows\\System32\\rundll32.exe",
        args: ["url.dll,FileProtocolHandler", url],
      },
      { cmd: "rundll32", args: ["url.dll,FileProtocolHandler", url] },
    ];
  } else {
    return { opened: false, reason: `unsupported OS: ${os}` };
  }

  let lastReason = "no browser launcher available";
  for (const candidate of candidates) {
    const perm = Deno.permissions.querySync({
      name: "run",
      command: candidate.cmd,
    });
    if (perm.state !== "granted") {
      lastReason = `run permission not granted for ${candidate.cmd}`;
      continue;
    }
    try {
      const command = new Deno.Command(candidate.cmd, {
        args: candidate.args,
        stdin: "null",
        stdout: "null",
        stderr: "null",
      });
      const status = await command.output();
      if (status.success) {
        return { opened: true, command: candidate.cmd };
      }
      lastReason = `${candidate.cmd} exited with code ${status.code}`;
    } catch (error) {
      lastReason = error instanceof Error ? error.message : "launch failed";
    }
  }
  return { opened: false, reason: lastReason };
}
