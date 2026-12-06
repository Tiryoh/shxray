import type { ShellVariant } from "@shxray/analyze";

export interface FragmentPayload {
  source: string;
  name: string;
  variant?: ShellVariant;
}

const MAX_ENCODED_CHARS = 65_536;
const MAX_DECOMPRESSED_BYTES = 256 * 1024;

function decodeBase64Url(encoded: string): Uint8Array | null {
  if (encoded.length === 0 || encoded.length > MAX_ENCODED_CHARS) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const padLen = (4 - (base64.length % 4)) % 4;
  const padded = base64 + "=".repeat(padLen);
  try {
    const binary = globalThis.atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function inflateRawBounded(bytes: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_DECOMPRESSED_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(merged);
  } catch {
    return null;
  }
}

function sanitizeFilename(raw: string | null): string {
  if (!raw) return "stdin.sh";
  const chars: string[] = [];
  for (const ch of raw) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code < 0x20 || code === 0x7f) continue;
    if (code >= 0xd800 && code <= 0xdfff) continue;
    chars.push(ch);
  }
  const trimmed = Array.from(chars.join("").trim()).slice(0, 64).join("");
  return trimmed.length > 0 ? trimmed : "stdin.sh";
}

/**
 * Parses a URL hash of the form:
 *   #s=<deflate-raw-base64url>[&name=<filename>][&variant=bash|posix]
 *
 * Everything lives in the URL fragment, so nothing is sent to the server.
 */
export async function parseScriptFragment(
  hash: string,
): Promise<FragmentPayload | null> {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!body.includes("s=")) return null;

  const params = new URLSearchParams(body);
  const encoded = params.get("s");
  if (!encoded) return null;

  const compressed = decodeBase64Url(encoded);
  if (!compressed) return null;

  const source = await inflateRawBounded(compressed);
  if (source === null) return null;

  const rawVariant = params.get("variant");
  const variant: ShellVariant | undefined =
    rawVariant === "bash" || rawVariant === "posix" ? rawVariant : undefined;

  return {
    source,
    name: sanitizeFilename(params.get("name")),
    variant,
  };
}
