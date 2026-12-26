#!/bin/sh
# MaintainerOS installer — installs the Python CLI as `maintaineros`
# into ~/.local/bin (no sudo, no network, no dependencies).
#
#   ./install.sh            install the CLI
#   ./install.sh --check    only verify python3 is available
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
BIN_DIR="${HOME}/.local/bin"
TARGET="${BIN_DIR}/maintaineros"

if ! command -v python3 >/dev/null 2>&1; then
    echo "error: python3 (3.9+) is required for the CLI." >&2
    echo "The web console needs nothing — just open index.html." >&2
    exit 1
fi

PY_VERSION=$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')
echo "Found python3 ${PY_VERSION}"

if [ "${1:-}" = "--check" ]; then
    echo "Check passed. Run ./install.sh to install the CLI."
    exit 0
fi

mkdir -p "${BIN_DIR}"
cp "${SCRIPT_DIR}/cli/maintaineros_cli.py" "${TARGET}"
chmod +x "${TARGET}"
echo "Installed: ${TARGET}"

case ":${PATH}:" in
    *":${BIN_DIR}:"*) ;;
    *)
        echo "Note: ${BIN_DIR} is not on your PATH yet. Add this to your shell profile:"
        echo "  export PATH=\"\$HOME/.local/bin:\$PATH\""
        ;;
esac

echo ""
echo "Try it:"
echo "  maintaineros triage cli/examples/issues.json"
echo "  maintaineros duplicates cli/examples/issues.json"
echo "  maintaineros risk cli/examples/prs.json"
echo ""
echo "Web console:  python3 -m http.server 8080   # then open localhost:8080"
