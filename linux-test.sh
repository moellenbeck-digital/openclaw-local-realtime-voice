#!/bin/sh
# Run from the checkout. Docker can also target an existing SSH context.
set -eu
cd "$(dirname "$0")"
image=local-realtime-voice:smoke
fixture=$(mktemp)
trap 'rm -f "$fixture"' EXIT
curl -fsSL --max-time 60 -o "$fixture" \
    https://github.com/marselnenaj/tiny-voca-de/releases/download/v0.2.0/sample-DE-F.wav
echo "349b81c924636c398ff4cca04bf4561f96b200af8fb90cb498f5a0b5986e4180  $fixture" | shasum -a 256 -c - >&2
docker build -t "$image" . >&2
run_local_test() {
    docker run --rm -i --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,size=128m \
        --cap-drop=ALL --security-opt=no-new-privileges --cpus=4 --memory=4g \
        "$image" "$@"
}
run_local_test </dev/null >&2
run_local_test benchmark.py "$@" <"$fixture"
