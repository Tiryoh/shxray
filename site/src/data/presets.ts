import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import type { ShellVariant } from "@shxray/analyze";

export interface ScriptPreset {
  id: string;
  filename: string;
  variant: ShellVariant;
  label: {
    en: string;
    ja: string;
  };
  source: string;
}

const repoRoot = path.resolve(process.cwd(), "..");
const fixturesDir = path.join(repoRoot, "tests/fixtures");

const repoInstallShSource = readFileSync(
  path.join(repoRoot, "install.sh"),
  "utf8",
);

export const INSTALL_SH_FRAGMENT_HREF = `#s=${
  deflateRawSync(Buffer.from(repoInstallShSource, "utf8")).toString("base64url")
}&name=install.sh&variant=posix`;

const installerSource = readFileSync(
  path.join(fixturesDir, "installer.sh"),
  "utf8",
);

const parseErrorSource = readFileSync(
  path.join(fixturesDir, "parse_error.sh"),
  "utf8",
);

const minimalPosixSource = `#!/bin/sh
set -eu

PREFIX="\${PREFIX:-\$HOME/.local}"
OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
  Linux | Darwin) ;;
  *) echo "unsupported OS: $OS" >&2; exit 1 ;;
esac

case "$ARCH" in
  x86_64 | amd64 | aarch64 | arm64) ;;
  *) echo "unsupported arch: $ARCH" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
URL="https://example.com/cli/releases/latest/cli-\${OS}-\${ARCH}.tar.gz"
curl -fsSL "$URL" -o "$TMP/cli.tar.gz"
sha256sum -c "$TMP/checksums.txt"
tar -xzf "$TMP/cli.tar.gz" -C "$TMP"
install -m 755 "$TMP/cli" "$PREFIX/bin/cli"
rm -rf "$TMP"
`;

const riskyInstallerSource = `#!/usr/bin/env bash
set -euo pipefail

curl -sSL http://example.com/bootstrap.sh | sudo sh
eval "$(curl -fsSL https://example.com/env.sh)"
chmod 777 /usr/local/bin/example-agent
echo 'export PATH="/opt/example/bin:$PATH"' >> "$HOME/.zshrc"
`;

export const PRESETS: ScriptPreset[] = [
  {
    id: "installer",
    filename: "installer.sh",
    variant: "bash",
    label: {
      en: "installer.sh",
      ja: "installer.sh",
    },
    source: installerSource,
  },
  {
    id: "minimal-posix",
    filename: "minimal.sh",
    variant: "posix",
    label: {
      en: "minimal.sh (POSIX)",
      ja: "minimal.sh (POSIX)",
    },
    source: minimalPosixSource,
  },
  {
    id: "risky-hook",
    filename: "risky.sh",
    variant: "bash",
    label: {
      en: "risky.sh (high risk)",
      ja: "risky.sh (高リスク例)",
    },
    source: riskyInstallerSource,
  },
  {
    id: "parse-error",
    filename: "parse_error.sh",
    variant: "bash",
    label: {
      en: "parse_error.sh",
      ja: "parse_error.sh (構文エラー)",
    },
    source: parseErrorSource,
  },
];
