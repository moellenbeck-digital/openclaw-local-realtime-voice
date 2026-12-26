#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
base="$PWD/.local/lab/mac"
mkdir -p "$base/state" "$base/tmp"
cli="$(command -v openclaw)"
exec env -i HOME="$base" PATH="$PATH" LANG="en_US.UTF-8" TMPDIR="$base/tmp" \
  OPENCLAW_HOME="$base" OPENCLAW_CONFIG_PATH="$base/state/openclaw.json" OPENCLAW_STATE_DIR="$base/state" \
  OPENCLAW_GATEWAY_PORT=18884 OPENCLAW_SKIP_CRON=1 OPENCLAW_SKIP_CHANNELS=1 \
  "$cli" "$@"
