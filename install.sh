#!/usr/bin/env bash
# dspi installer - one-liner install from GitHub Releases
# Usage: curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash
#        curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash -s v0.2.50
#
# dspi ships as an npm package tarball. The bundled dist/ still imports its
# runtime dependencies (pi-tui, the DSH plugins, and native modules such as
# sherpa-onnx and web-tree-sitter), so npm is required to resolve them — the
# script installs the published tarball globally instead of copying dist/ into
# a bin directory, which would leave those imports unresolved.

set -euo pipefail

REPO="cotapelu/dspi"
VERSION="${1:-latest}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[dspi]${NC} $*"; }
warn() { echo -e "${YELLOW}[dspi]${NC} $*"; }
err() { echo -e "${RED}[dspi]${NC} $*" >&2; }

# Node.js >= 24 and npm are both required: the bundle imports its runtime
# dependencies, and only npm can resolve them.
check_prerequisites() {
  if ! command -v node >/dev/null; then
    err "Node.js not found. Please install Node.js >= 24 first."
    exit 1
  fi
  local major
  major=$(node -v | sed 's/^v//' | cut -d. -f1)
  if (( major < 24 )); then
    err "Node.js >= 24 required, found v${major}. Please upgrade."
    exit 1
  fi
  if ! command -v npm >/dev/null; then
    err "npm not found. dspi imports its runtime dependencies, so npm is required."
    exit 1
  fi
  log "Node.js $(node -v) and npm $(npm -v) OK"
}

# Resolve "latest" to a concrete tag through the GitHub API.
get_latest_version() {
  curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" \
    | grep '"tag_name":' | head -1 | sed 's/.*"tag_name": "\([^"]*\)".*/\1/'
}

install_dspi() {
  local tag="$1"
  # The tarball is named after the version without the leading "v".
  local semver="${tag#v}"
  local url="https://github.com/${REPO}/releases/download/${tag}/dspi-${semver}.tgz"

  log "Installing dspi ${tag} from ${url}"
  if ! curl -fsSL "$url" -o "/tmp/dspi-${semver}.tgz"; then
    err "Download failed. Check that release ${tag} exists and ships dspi-${semver}.tgz."
    exit 1
  fi

  npm install -g "/tmp/dspi-${semver}.tgz"
  rm -f "/tmp/dspi-${semver}.tgz"

  log "Installed dspi ${tag}"
}

# main
main() {
  check_prerequisites

  if [[ "$VERSION" == "latest" ]]; then
    log "Fetching latest release..."
    VERSION=$(get_latest_version)
    if [[ -z "$VERSION" ]]; then
      err "Could not read the latest release tag from the GitHub API."
      err "Pass an explicit version instead: install.sh v0.2.50"
      exit 1
    fi
    log "Latest version: ${VERSION}"
  fi

  install_dspi "$VERSION"

  # npm links the binary into its global prefix; warn when that is not on PATH.
  local bindir
  bindir=$(npm prefix -g 2>/dev/null)/bin || true
  if [[ -n "${bindir}" && ":$PATH:" != *":$bindir:"* ]]; then
    warn "npm's global bin directory is not on your PATH:"
    echo "  export PATH=\"\$PATH:${bindir}\""
  fi

  log "Done! Run: dspi --help"
}

main "$@"