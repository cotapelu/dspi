#!/usr/bin/env bash
# lazydsh installer - install from GitHub Releases (no npm required)
# Usage: curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash
#        curl -fsSL https://raw.githubusercontent.com/cotapelu/lazydsh/main/install.sh | bash -s v0.2.40

set -euo pipefail

REPO="cotapelu/lazydsh"
INSTALL_DIR="${HOME}/.local/bin"
VERSION="${1:-latest}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[lazydsh]${NC} $*"; }
warn() { echo -e "${YELLOW}[lazydsh]${NC} $*"; }
err() { echo -e "${RED}[lazydsh]${NC} $*" >&2; }

# Check Node.js >= 24
check_node() {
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
  log "Node.js $(node -v) OK"
}

# Get latest release version from GitHub API
get_latest_version() {
  curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" \
    | grep '"tag_name":' | head -1 | sed 's/.*"tag_name": "\([^"]*\)".*/\1/'
}

# Download and extract
install_lazydsh() {
  local tag="$1"
  local url="https://github.com/${REPO}/releases/download/${tag}/dist.tar.gz"
  local tmpdir
  tmpdir=$(mktemp -d)
  trap 'rm -rf "$tmpdir"' EXIT

  log "Downloading ${tag} from ${url}"
  if ! curl -fsSL "$url" -o "${tmpdir}/dist.tar.gz"; then
    err "Download failed. Check if release ${tag} exists."
    exit 1
  fi

  log "Extracting..."
  mkdir -p "${tmpdir}/dist"
  tar -xzf "${tmpdir}/dist.tar.gz" -C "${tmpdir}/dist"

  # Verify cli.mjs exists
  if [[ ! -f "${tmpdir}/dist/cli.mjs" ]]; then
    err "Invalid release package: cli.mjs not found"
    exit 1
  fi

  # Install to ~/.local/bin
  mkdir -p "$INSTALL_DIR"
  cp -r "${tmpdir}/dist"/* "$INSTALL_DIR/"
  chmod +x "$INSTALL_DIR/cli.mjs"

  # Create lazydsh wrapper script
  cat > "$INSTALL_DIR/lazydsh" <<'EOF'
#!/usr/bin/env bash
exec node "$HOME/.local/bin/cli.mjs" "$@"
EOF
  chmod +x "$INSTALL_DIR/lazydsh"

  log "Installed to ${INSTALL_DIR}/lazydsh"
}

# Main
main() {
  check_node

  if [[ "$VERSION" == "latest" ]]; then
    log "Fetching latest release..."
    VERSION=$(get_latest_version)
    log "Latest version: ${VERSION}"
  fi

  install_lazydsh "$VERSION"

  # PATH check
  if [[ ":$PATH:" != *":$INSTALL_DIR:"* ]]; then
    warn "Add ${INSTALL_DIR} to your PATH:"
    echo "  export PATH=\"\$PATH:${INSTALL_DIR}\""
    echo "  # Or add to ~/.bashrc / ~/.zshrc"
  fi

  log "Done! Run: lazydsh --help"
}

main "$@"