#!/bin/sh
# Stage only release artifacts, the relay and notices for Docker.
set -eu
cd "$(dirname "$0")/../.."
version=$(node -p "require('./plugin/package.json').version")
context=$(mktemp -d)
trap 'rm -rf "$context"' EXIT
cp LICENSE THIRD_PARTY.md licenses/go*.txt dist/openclaw-voice-lab.tar.gz "$context/"
cp "dist/moellenbeck-digital-openclaw-local-realtime-voice-$version.tgz" "$context/plugin.tgz"
for arch in arm64 amd64; do
  CGO_ENABLED=0 GOOS=linux GOARCH=$arch go build -trimpath -buildvcs=false -ldflags="-s -w" \
    -o "$context/voice-$arch" scripts/image/main.go
done
docker buildx build -f scripts/image/Dockerfile --build-arg "VERSION=$version" \
  --build-arg "REVISION=$(git rev-parse HEAD)" "$@" "$context"
