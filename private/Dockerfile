FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim@sha256:e5b65587bce7de595f299855d7385fe7fca39b8a74baa261ba1b7147afa78e58 AS speech
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git libdigest-sha-perl libgomp1 libstdc++6
WORKDIR /opt/voice
ENV UV_NO_CACHE=1 UV_PYTHON=/usr/local/bin/python3.12
COPY setup.sh setup-plugin.sh ./
RUN ./setup-plugin.sh --stream-only

FROM ghcr.io/openclaw/openclaw:2026.12.18@sha256:8a6713e6a364ef4d624b4847e53839b2f637b93f07410e8aaae81feff6d8b8fb
USER root
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*
USER node
ENV LD_LIBRARY_PATH=/usr/local/lib PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
COPY --from=speech /usr/local/lib/python3.12 /usr/local/lib/python3.12
COPY --from=speech /usr/local/lib/libpython3.12.so* /usr/local/lib/
COPY --from=speech /usr/local/bin/python3* /usr/local/bin/
COPY --from=speech /opt/voice/.venv /opt/voice/.venv
COPY --from=speech /opt/voice/.local/tts /opt/voice/.local/tts
COPY --from=speech /opt/voice/.local/tiny-voca-de/src /opt/voice/.local/tiny-voca-de/src
COPY --from=speech /opt/voice/.local/tiny-voca-de/LICENSE /opt/voice/.local/tiny-voca-de/NOTICE /opt/voice/licenses/tiny-voca-de/
COPY --from=speech /opt/voice/models /opt/voice/models
RUN /opt/voice/.venv/bin/python -c 'import vosk, onnxruntime' && /opt/voice/.local/tts/bin/python -c 'import espeakng_loader'
COPY --chmod=0644 engine.py voice_worker.py LICENSE THIRD_PARTY.md private/create-config.mjs private/docker-entry.sh /opt/voice/
COPY licenses/*.txt /opt/voice/licenses/
COPY --chmod=0644 plugin/index.js plugin/worker.js plugin/package.json plugin/openclaw.plugin.json /opt/voice/plugin/
USER node
ENTRYPOINT ["/bin/sh","/opt/voice/docker-entry.sh"]
