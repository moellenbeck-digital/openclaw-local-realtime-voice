#!/bin/sh
set -eu
cd "$(dirname "$0")"
out=dist/stream-bench
mkdir -p "$out"
node -e 'console.error("OpenClaw SDK package",require("./node_modules/openclaw/package.json").version)'
cp node_modules/openclaw/LICENSE "$out/openclaw.txt"
typebox=node_modules/openclaw/node_modules/typebox/license
if [ ! -f "$typebox" ]; then typebox=node_modules/typebox/license; fi
cp "$typebox" "$out/typebox.txt"
npm install --prefix .local/stream-build --no-audit --no-fund --ignore-scripts esbuild@0.25.12 >&2
.local/stream-build/node_modules/.bin/esbuild tests/talk-benchmark.js \
  --bundle --platform=node --target=node24 --format=esm --minify --outfile="$out/runner.mjs" \
  --metafile=.local/stream-build/runner-meta.json
docker buildx build --platform linux/amd64 --target stream-benchmark --provenance=false \
  --load --metadata-file .local/stream-build/image.json -t local-realtime-voice:stream-amd64 . >&2
docker run --platform linux/amd64 --rm --network none --read-only --user 10001:10001 \
  --tmpfs /work:rw,nosuid,nodev,noexec,size=512m,uid=10001,gid=10001,mode=0700 \
  --cap-drop=ALL --security-opt=no-new-privileges --cpus=1 --memory=1g --memory-swap=1g \
  local-realtime-voice:stream-amd64 > "$out/local.json"
cat "$out/local.json"
