# Build on the test host for local use. Do not redistribute this image.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim@sha256:e5b65587bce7de595f299855d7385fe7fca39b8a74baa261ba1b7147afa78e58 AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl git libdigest-sha-perl libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 voicelab
WORKDIR /home/voicelab
USER voicelab
ENV UV_NO_CACHE=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --chown=voicelab:voicelab setup.sh requirements.txt ./
RUN ./setup.sh

FROM deps AS fixture
RUN curl --fail --location --retry 2 --max-time 90 --output sample-DE-F.wav \
    https://github.com/marselnenaj/tiny-voca-de/releases/download/v0.2.0/sample-DE-F.wav \
    && echo "349b81c924636c398ff4cca04bf4561f96b200af8fb90cb498f5a0b5986e4180  sample-DE-F.wav" | shasum -a 256 -c -

# No git checkout, build tools, browser service, or credentials from the build context.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim@sha256:e5b65587bce7de595f299855d7385fe7fca39b8a74baa261ba1b7147afa78e58 AS benchmark
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 10001 -g 10001 -m 0700 /work
WORKDIR /home/voicelab
COPY --from=deps /home/voicelab/.venv .venv
COPY --from=deps /home/voicelab/.local/tts .local/tts
COPY --from=deps /home/voicelab/.local/tiny-voca-de/src .local/tiny-voca-de/src
COPY --from=deps /home/voicelab/.local/tiny-voca-de/LICENSE /home/voicelab/.local/tiny-voca-de/NOTICE licenses/tiny-voca-de/
COPY --from=deps /home/voicelab/models models
COPY --from=fixture /home/voicelab/sample-DE-F.wav ./
COPY LICENSE THIRD_PARTY.md ./
COPY licenses/*.txt licenses/
COPY engine.py benchmark.py benchmark-entrypoint.sh ./
# Rosetta may open /tmp directly even with TMPDIR set. Keep all scratch files under /work.
RUN rmdir /tmp && ln -s /work /tmp
USER 10001:10001
ENV HOME=/work TMPDIR=/work VOICE_TMPDIR=/work XDG_CACHE_HOME=/work/cache XDG_CONFIG_HOME=/work/config \
    PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 VOICE_THREADS=1 \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
# Override the build tool metadata inherited from the uv base.
ARG BUILD_CREATED
LABEL org.opencontainers.image.title="Local Realtime Voice Benchmark" \
      org.opencontainers.image.description="Internal offline German speech benchmark for linux/amd64" \
      org.opencontainers.image.source="" \
      org.opencontainers.image.url="" \
      org.opencontainers.image.created="${BUILD_CREATED}" \
      org.opencontainers.image.revision="" \
      org.opencontainers.image.licenses="NOASSERTION" \
      org.opencontainers.image.version="a274-1"
ENTRYPOINT ["/bin/sh", "benchmark-entrypoint.sh"]
CMD ["--runs", "7"]

FROM deps AS smoke
COPY --chown=voicelab:voicelab *.py ./
COPY --chown=voicelab:voicelab tests ./tests
COPY --chown=voicelab:voicelab web ./web
ENTRYPOINT [".venv/bin/python"]
CMD ["-m", "unittest", "discover", "-s", "tests", "-v"]

# Local Talk bridge with only the SDK functions used by the plugin.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS stream-node
FROM fixture AS stream-deps
COPY --chown=voicelab:voicelab setup-plugin.sh ./
RUN ./setup-plugin.sh

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim@sha256:e5b65587bce7de595f299855d7385fe7fca39b8a74baa261ba1b7147afa78e58 AS stream-runtime
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 10001 -g 10001 -m 0700 /work
WORKDIR /home/voicelab
COPY --from=stream-node /usr/local/bin/node /usr/local/bin/node
COPY --from=stream-node /usr/local/LICENSE licenses/node.txt
COPY --from=stream-deps /home/voicelab/.venv .venv
COPY --from=deps /home/voicelab/.local/tts .local/tts
COPY --from=deps /home/voicelab/.local/tiny-voca-de/src .local/tiny-voca-de/src
COPY --from=deps /home/voicelab/.local/tiny-voca-de/LICENSE /home/voicelab/.local/tiny-voca-de/NOTICE licenses/tiny-voca-de/
COPY --from=stream-deps /home/voicelab/models/vosk-model-small-de-0.15 models/vosk-model-small-de-0.15
COPY --from=deps /home/voicelab/models/silero_vad.onnx /home/voicelab/models/tiny-voca-de.* models/
COPY --from=fixture /home/voicelab/sample-DE-F.wav .local/plugin-probe.wav
RUN rmdir /tmp && ln -s /work /tmp
USER 10001:10001
ENV HOME=/work TMPDIR=/work VOICE_TMPDIR=/work XDG_CACHE_HOME=/work/cache XDG_CONFIG_HOME=/work/config \
    PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 VOICE_THREADS=1 \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1

FROM stream-runtime AS stream-benchmark
COPY LICENSE THIRD_PARTY.md engine.py voice_worker.py ./
COPY licenses/*.txt dist/stream-bench/*.txt licenses/
COPY dist/stream-bench/runner.mjs ./
LABEL org.opencontainers.image.title="Local Realtime Voice streaming benchmark" \
      org.opencontainers.image.description="Internal offline German Talk bridge" \
      org.opencontainers.image.source="" org.opencontainers.image.url="" \
      org.opencontainers.image.licenses="NOASSERTION" org.opencontainers.image.version="a275-1"
ENTRYPOINT ["/usr/local/bin/node","runner.mjs"]
CMD []

FROM smoke AS default
