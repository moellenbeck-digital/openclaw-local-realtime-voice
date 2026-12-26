#!/bin/sh
# Install local dependencies. No downloads occur at server startup.
set -eu
cd "$(dirname "$0")"
mkdir -p .local models
if [ ! -x .venv/bin/python ]; then uv venv --python 3.12 .venv; fi
if [ "${1:-}" = "--stream-only" ]; then
    uv pip install --python .venv/bin/python numpy==2.5.5 onnxruntime==1.32.0 wyoming==1.12.0
else
    uv pip install --python .venv/bin/python -r requirements.txt
fi
if [ ! -x .local/tts/bin/python ]; then uv venv --python 3.12 .local/tts; fi
uv pip install --python .local/tts/bin/python numpy==2.5.5 onnxruntime==1.32.0 wyoming==1.12.0 espeakng-loader==0.2.4

src=.local/tiny-voca-de
if [ ! -d "$src" ]; then
    git clone --depth 1 --branch v0.2.0 https://github.com/marselnenaj/tiny-voca-de.git "$src"
fi
test "$(git -C "$src" rev-parse HEAD)" = 32f5e5f5f31f8e41fe4158138626770915c1433e || {
    echo 'Expected Tiny Voca DE v0.2.0 in .local/tiny-voca-de' >&2
    exit 1
}

fetch() {
    dest=models/$1
    if [ ! -f "$dest" ]; then
        curl --fail --location --retry 2 --max-time 300 --output "$dest.part" "$2"
        echo "$3  $dest.part" | shasum -a 256 -c -
        mv "$dest.part" "$dest"
    fi
    echo "$3  $dest" | shasum -a 256 -c -
}

release=https://github.com/marselnenaj/tiny-voca-de/releases/download/v0.2.0
fetch tiny-voca-de.onnx "$release/tiny-voca-de.onnx" 6cf45a6f7add6724c74e95f1fe7d1fd4980a0cd4ee13277006d27ea53293fd7d
fetch tiny-voca-de.json "$release/tiny-voca-de.json" fedd2fc9f426306291bbed055a269d82cf8f75a760de42603c7174909e5e4d59
fetch silero_vad.onnx https://raw.githubusercontent.com/snakers4/silero-vad/be95df9152c0d7618fa1edfeb296fc3dae32376f/src/silero_vad/data/silero_vad.onnx 1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3

if [ "${1:-}" = "--stream-only" ]; then exit 0; fi
fetch ggml-base.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe
