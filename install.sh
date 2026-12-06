#!/bin/sh
set -eu

REPO="Tiryoh/shxray"
INSTALL_DIR="${SHXRAY_INSTALL_DIR:-$HOME/.local/bin}"
VERSION="${SHXRAY_VERSION:-}"

usage() {
  cat <<'EOF'
Install shxray from GitHub Releases.

Usage:
  install.sh [--dir DIR] [--version TAG] [-h | --help]

Environment variables:
  SHXRAY_INSTALL_DIR  Destination directory (default: $HOME/.local/bin)
  SHXRAY_VERSION      Release tag to install, e.g. v0.1.0 (default: latest)
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dir)
      if [ "$#" -lt 2 ]; then
        echo "error: --dir requires a path" >&2
        exit 1
      fi
      INSTALL_DIR="$2"
      shift 2
      ;;
    --dir=*)
      INSTALL_DIR="${1#*=}"
      shift
      ;;
    --version)
      if [ "$#" -lt 2 ]; then
        echo "error: --version requires a release tag" >&2
        exit 1
      fi
      VERSION="$2"
      shift 2
      ;;
    --version=*)
      VERSION="${1#*=}"
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ -z "$INSTALL_DIR" ]; then
  echo "error: install directory must not be empty" >&2
  exit 1
fi

OS_RAW="$(uname -s)"
case "$OS_RAW" in
  Linux) OS="linux" ;;
  Darwin) OS="darwin" ;;
  *)
    echo "error: unsupported operating system: $OS_RAW" >&2
    exit 1
    ;;
esac

ARCH_RAW="$(uname -m)"
case "$ARCH_RAW" in
  x86_64 | amd64) ARCH="x86_64" ;;
  aarch64 | arm64) ARCH="aarch64" ;;
  *)
    echo "error: unsupported architecture: $ARCH_RAW" >&2
    exit 1
    ;;
esac

if [ -n "$VERSION" ]; then
  case "$VERSION" in
    *[!A-Za-z0-9._+-]* | *..* | -*)
      echo "error: invalid version tag: $VERSION" >&2
      exit 1
      ;;
  esac
  BASE_URL="https://github.com/${REPO}/releases/download/${VERSION}"
else
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
fi

ARCHIVE="shxray-${OS}-${ARCH}.tar.gz"
ARCHIVE_URL="${BASE_URL}/${ARCHIVE}"
CHECKSUMS_URL="${BASE_URL}/SHA256SUMS"

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

download() {
  url="$1"
  dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$url" -o "$dest"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$dest" "$url"
  else
    echo "error: curl or wget is required to download shxray" >&2
    exit 1
  fi
}

echo "Downloading ${ARCHIVE}..."
download "$ARCHIVE_URL" "$TMP_DIR/$ARCHIVE"
download "$CHECKSUMS_URL" "$TMP_DIR/SHA256SUMS"

EXPECTED_LINE="$(awk -v file="$ARCHIVE" '$2 == file || $2 == "*" file { print $1 "  " file; exit }' "$TMP_DIR/SHA256SUMS")"
if [ -z "$EXPECTED_LINE" ]; then
  echo "error: checksum entry for ${ARCHIVE} not found in SHA256SUMS" >&2
  exit 1
fi
printf '%s\n' "$EXPECTED_LINE" > "$TMP_DIR/expected.sha256"

if command -v sha256sum >/dev/null 2>&1; then
  (cd "$TMP_DIR" && sha256sum -c expected.sha256)
elif command -v shasum >/dev/null 2>&1; then
  (cd "$TMP_DIR" && shasum -a 256 -c expected.sha256)
else
  echo "error: sha256sum or shasum is required to verify the download" >&2
  exit 1
fi

tar -xzf "$TMP_DIR/$ARCHIVE" -C "$TMP_DIR"
mkdir -p "$INSTALL_DIR"
install -m 755 "$TMP_DIR/shxray" "$INSTALL_DIR/shxray"

echo "Installed shxray to ${INSTALL_DIR}/shxray"
case ":${PATH:-}:" in
  *":${INSTALL_DIR}:"*) ;;
  *)
    echo "Note: ${INSTALL_DIR} is not in your PATH."
    echo "Add it to your shell profile, for example:"
    echo "  export PATH=\"${INSTALL_DIR}:\$PATH\""
    ;;
esac
