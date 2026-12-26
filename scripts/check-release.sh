#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./plugin/package.json').version")
archive="moellenbeck-digital-openclaw-local-realtime-voice-$version.tgz"
if [ -n "${1:-}" ] && [ "$1" != "v$version" ]; then
  echo "Release tag must be v$version" >&2
  exit 1
fi
grep -Fq "openclaw-local-realtime-voice:$version" compose.ghcr.yaml
grep -Fq "openclaw-local-realtime-voice/$version" plugin/index.js
docker compose config -q
docker compose -f compose.yaml -f compose.ghcr.yaml config -q
npm run pack:plugin
python3 private/package.py
(cd dist && shasum -a 256 -c "$archive.sha256" openclaw-voice-lab.tar.gz.sha256)
scripts/image/build.sh --load -t voice-release:check
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export_file() {
  docker run --rm --read-only --network none --cap-drop ALL voice-release:check "$1" > "$tmp/$2"
  cmp "dist/$2" "$tmp/$2"
}
export_file lab openclaw-voice-lab.tar.gz
export_file plugin "$archive"
tar xzf "$tmp/openclaw-voice-lab.tar.gz" -C "$tmp"
tar xzf "$tmp/$archive" -C "$tmp"
cd "$tmp/openclaw-voice-lab"
docker compose config -q
test -x private/docker.sh
test -x ../package/runtime/setup.sh
test -f ../package/LICENSE
test -f ../package/THIRD_PARTY.md
export OPENCLAW_STATE_DIR="$PWD/.local/lab/mac/state"
node private/create-config.mjs mac
cp "$OPENCLAW_STATE_DIR/openclaw.json" "$tmp/first-config"
node private/create-config.mjs mac
cmp "$OPENCLAW_STATE_DIR/openclaw.json" "$tmp/first-config"
