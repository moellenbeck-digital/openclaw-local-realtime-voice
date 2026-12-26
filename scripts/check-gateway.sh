#!/bin/sh
# Exercise the packaged Voice Lab as the unprivileged Gateway user.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
container=
cleanup() {
  if [ -n "$container" ]; then
    docker rm -fv "$container" >/dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT
tar -xzf dist/openclaw-voice-lab.tar.gz -C "$work"
cd "$work/openclaw-voice-lab"
docker build --load --iidfile "$work/id" -f private/Dockerfile .
container=$(docker run -d --init --network none --cap-drop ALL \
  --security-opt=no-new-privileges --env OPENCLAW_STATE_DIR=/home/node/.openclaw \
  --env OPENCLAW_GATEWAY_PORT=18894 --env OPENCLAW_SKIP_CRON=1 \
  --env OPENCLAW_SKIP_CHANNELS=1 "$(cat "$work/id")")
docker exec "$container" sh -ec '
  test "$(id -u)" -ne 0
  cd /opt/voice/plugin
  test ! -w .
  for f in index.js worker.js package.json openclaw.plugin.json; do
    test -r "$f" && test ! -w "$f" || exit 1
  done
'
docker exec "$container" node -e '
  const wait = require("node:timers/promises").setTimeout;
  (async () => {
    for (let attempt = 0; attempt < 120; attempt++) {
      const result = await fetch("http://127.0.0.1:18894/readyz", {
        signal: AbortSignal.timeout(2000)
      }).catch(() => undefined);
      if (result?.ok) return;
      await wait(1000);
    }
    throw new Error("Voice Lab gateway failed to start");
  })();
'
docker exec "$container" node /app/openclaw.mjs gateway call talk.catalog --json > "$work/catalog.json"
node - "$work/catalog.json" <<'JS'
const assert = require("node:assert/strict");
const catalog = require(process.argv[2]);
for (const mode of ["transcription", "realtime"]) {
  assert.equal(catalog[mode].activeProvider, "local-realtime-voice");
  assert.equal(catalog[mode].ready, true);
  console.log(mode, "provider ready");
}
JS
