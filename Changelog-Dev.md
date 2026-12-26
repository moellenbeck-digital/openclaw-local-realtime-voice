# Developer changelog

## 0.1.1 – 2026-12-26

- `1bc8e02` sets the root-owned plugin directory to 0755 and its files to 0644. The Docker build checks JavaScript and JSON access as the gateway user.
- `scripts/check-gateway.sh` builds the extracted Voice Lab archive and starts the packaged gateway with networking disabled. CI checks the effective user, read-only plugin access and the active transcription and realtime providers.
- `200801e` fixes npm publication from a local archive path and adds a workflow for resuming partial releases without changing the existing GHCR image.
- Updated the npm runtime path, package manifest, Compose relay tag and installation guides for 0.1.1.

## 0.1.0 – 2026-12-26

This release builds on the initial provider design and licensing notes in `6087a51`.

### Implementation

- `5215561` registers transcription and realtime providers in `plugin/`. The bridge consults the active agent on final phrases and cancels stale playback on interruption.
- `engine.py` and `voice_worker.py` handle detection, decoding and speech synthesis through private pipes and a Wyoming Unix socket. The separate echo demo uses `server.py` and `web/`.
- `private/`, `compose.yaml` and `compose.ghcr.yaml` add isolated native and container setups, readiness checks, local Ollama and optional GHCR forwarding.
- `scripts/` and `.github/workflows/release.yml` build and verify the npm archive and the Voice Lab installer. The Linux AMD64 and ARM64 images carry both files and the Go relay.
- `tests/`, `Dockerfile` and the benchmark scripts cover local speech, interruptions, session handling and offline performance probes. These local test images are excluded from publication.

### Documentation and dependencies

The English guides cover installation, development, data flow and latency. The license inventory distinguishes shipped files from runtime downloads. The development lockfile pins OpenClaw 2026.12.18. Original source remains Apache-2.0.
