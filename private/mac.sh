#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH:$HOME/.openclaw/tools/node/bin"
exec /usr/bin/python3 private/lab.py "${1:-open}"
