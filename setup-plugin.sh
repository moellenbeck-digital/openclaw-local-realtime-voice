#!/bin/sh
set -eu
cd "$(dirname "$0")"
./setup.sh "${1:-}"
case "$(uname -s)" in
  Darwin) version=0.3.44 ;;
  Linux) version=0.3.45 ;;
  *) echo "Use macOS or Linux" >&2; exit 1 ;;
esac
uv pip install --python .venv/bin/python "vosk==$version"
model=vosk-model-small-de-0.15
archive=.local/$model.zip
if [ ! -f "$archive" ]; then
    curl -fsSL --retry 2 --max-time 300 "https://alphacephei.com/vosk/models/$model.zip" -o "$archive.part"
    mv "$archive.part" "$archive"
fi
echo "b7e53c90b1f0a38456f4cd62b366ecd58803cd97cd42b06438e2c131713d5e43  $archive" | shasum -a 256 -c -
.venv/bin/python -m zipfile -e "$archive" models/
