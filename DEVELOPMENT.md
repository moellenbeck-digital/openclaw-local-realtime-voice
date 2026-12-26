# Development and testing

The [OpenClaw provider API](https://docs.openclaw.ai/plugins/sdk-provider-plugins/voice-and-audio) supplies audio and controls agent access. Each session starts a local Python worker over private pipes. Silero detects speech and Vosk decodes incoming audio continuously. The plugin sends changing partial transcripts as snapshots. Only final phrases request `openclaw_agent_consult` through the Gateway. Tiny Voca DE plays the completed text reply. New speech interrupts playback and invalidates any earlier reply. The Gateway owns tasks that it has already accepted.

## Plugin verification

For the Node tests, install the development dependency with `npm ci --ignore-scripts` in a fresh checkout, or link a matching installed OpenClaw package under `node_modules/openclaw`. Download the public test fixture only for local testing.

```sh
./setup-plugin.sh --stream-only
curl -fsSL https://github.com/marselnenaj/tiny-voca-de/releases/download/v0.2.0/sample-DE-F.wav -o .local/plugin-probe.wav
npm test
node tests/stream-benchmark.js 288
node tests/stream-benchmark.js 224
```

Tests use the OpenClaw bridge session helper with a simulated agent reply and real local audio inference. They cover permission revocation, closing mid-phrase, telephone input, partial and final transcripts, spoken output, interruption and stale results. They make no calls to a live agent.

The streaming benchmark sends the same 5.1-second clip in paced 20 ms frames five times, with silence after each clip. It checks three keywords and reports the time from the end of the fixed clip to the final transcription callback. This is a timing probe on one recording. The last voiced sample may differ from the clip boundary. The metric excludes agent inference and playback. The Linux benchmark below still measures Whisper batch recognition and cannot establish the plugin's streaming latency.

## Run the echo demo

Tested on macOS with Apple Silicon and Chrome. Use Git, curl, shasum and [uv](https://docs.astral.sh/uv/). Setup installs Python 3.12 environments in this directory and downloads the models and the separate Tiny Voca DE backend. See the [dependency notes](THIRD_PARTY.md) before installation.

```sh
./setup.sh
.venv/bin/python server.py
```

On macOS, double-click `Stimmprobe.command` for subsequent starts. Open [the local demo](http://127.0.0.1:18791/) on the same machine. Choose a voice and expression, then press **Read aloud**. To test interruption, click **Start microphone**, begin playback and speak over it. The transcript should include your first word. Start with headphones to avoid speaker feedback. Use **Stop microphone** to release the microphone and Ctrl+C in the terminal to stop both services.

### What the demo measures

- Silero VAD processes 32 ms frames. Two consecutive speech frames trigger interruption. Sixteen quiet frames (512 ms) trigger transcription. Speech that resumes during decoding rejoins the previous phrase for short turns. A rolling buffer keeps up to 256 ms of initial audio. Long turns split at about 29 seconds.
- **Recognition** measures whisper.cpp decoding after the end detector fires. **Time to first audio** measures time from requesting speech to the first audio chunk from the local Wyoming service.
- Neither timer includes endpoint detection, all playback buffering or the time until a listener hears speech. Agent inference is absent in echo mode.

The demo sends 16 kHz microphone PCM only to the loopback server and plays 24 kHz mono output in 20 ms frames. The server stops forwarding further frames on interruption and the browser clears scheduled audio. An already running native computation may finish in the background. The browser requests acoustic echo cancellation. Effectiveness depends on the device.

No microphone data or transcripts are intentionally saved. The local demo uses no cloud API. Run it on a trusted machine only. It has no user authentication and should stay on loopback.

### Verify

```sh
.venv/bin/python -m unittest discover -s tests -v
```

The offline checks exercise the two voices across all 12 style settings, a German synthesis-to-recognition round trip, speech boundaries, interrupted playback and late results. These tests run without a microphone.

## Compare against a Linux host

From a workstation with Docker, curl and shasum, run the tests and a seven-run benchmark. The current Docker context determines where the image is built and executed. Choose a dedicated test host with at least four CPUs and enough free memory and disk for the build. The runtime limit is four CPUs and 4 GiB.

```sh
mkdir -p .local
./linux-test.sh --runs 7 > .local/linux.json
```

For a remote host that already allows Docker over SSH, use its existing SSH alias in place of `voice-test`. No public audio endpoint is needed.

```sh
DOCKER_HOST=ssh://voice-test ./linux-test.sh --runs 7 > .local/remote.json
```

The build downloads the dependencies on the target. Each runtime container is temporary, has a read-only filesystem with writable scratch space, and runs without networking. Docker keeps the image and build cache. Build only for local testing. Do not publish the image, which includes eSpeak NG and other dependencies. See [third-party licensing notes](THIRD_PARTY.md).

The benchmark accepts only the checksum-verified public Tiny Voca DE v0.2.0 female sample, never microphone input. Repeat the same measurement natively after setup with

```sh
curl -fsSL https://github.com/marselnenaj/tiny-voca-de/releases/download/v0.2.0/sample-DE-F.wav \
  | .venv/bin/python benchmark.py --runs 7 > .local/native.json
```

The first 5.1 seconds are replayed in memory. Each run checks speech boundaries and German keywords, then synthesizes a fixed German reply with DE-M. JSON separates startup, first turn and warm medians. Startup begins after imports and includes the backend's own warm-up. VAD measures batch compute. The combined metric sums recognition and first-chunk synthesis per turn before taking the median. It excludes silence detection delay, browser playback, network round trips and agent inference. A local Docker VM measures that VM only.

## Offline streaming benchmark on Linux

Run `./build-stream.sh` after installing the Node development dependency as described above. The build downloads dependencies and creates an internal linux/amd64 image, then starts one container with 1 CPU, 1 GiB RAM, a read-only root filesystem, a writable scratch mount at `/work`, and no network. Use the image entrypoint without arguments. Keep the image private. It includes upstream models, native libraries and a public audio fixture.

The runner bundles the plugin and the OpenClaw SDK functions it uses. It opens the Talk bridge directly, streams the verified 5.1-second sample in real time, checks three German keywords and uses one fixed reply per turn. It verifies non-silent output. A single job measures five turns at 288 ms of silence and five at 224 ms. The result is one JSON line, also saved locally in `dist/stream-bench/local.json`.

- `partialMs` measures time from the beginning of the test stream to the first partial transcript.
- `sttMs` and `responseMs` measure time from the scheduled end of the clip to the final transcription and first PCM packet, respectively. `ttsMs` starts with submission of the fixed text reply.
- `maxLateMs` measures input scheduling delay. `nice` checks the English word separately. `peakBytes` comes from cgroup v2 where available.

No browser, live agent, remote model or running Gateway participates in this test. Each profile includes its first turn in the median. Emulation is a packaging check. Use native hardware to assess latency.

## Offline single-CPU image

Use the `benchmark` build target for a single offline run. The default build remains the multi-CPU test suite. Build for internal testing only. The image includes dependencies, weights and an upstream audio sample, so the repository license does not apply to the image as a whole.

```sh
docker buildx build --platform linux/amd64 --target benchmark --provenance=false \
  --load -t local-realtime-voice:benchmark-amd64 .
docker run --platform linux/amd64 --rm --network none --read-only \
  --tmpfs /work:rw,nosuid,nodev,noexec,size=512m,uid=10001,gid=10001,mode=0700 \
  --cap-drop=ALL --security-opt=no-new-privileges --cpus=1 --memory=1g --memory-swap=1g \
  local-realtime-voice:benchmark-amd64 --runs 7
```

The entrypoint reads the checksum-verified public fixture embedded at build time. Keep the image entrypoint and use `args: ["--runs", "7"]`. The process runs as UID and GID 10001, needs a writable scratch volume at `/work`, and requires no network or credentials. The Unix socket and temporary diagnostics reside under that mount. The application limits Whisper and Tiny Voca to one inference thread each. The container CPU quota is separate.

A successful run exits with status zero and prints one JSON line. It includes a first pass, seven measured passes, their medians, elapsed time after imports, and cgroup peak memory in bytes where available. Errors go to stderr with nonzero exit status. Compare performance on native hardware only. Running AMD64 on Apple Silicon tests functionality under emulation.

## Manual checks for a new build

- [ ] Complete a German voice turn through the browser with both DE-F and DE-M.
- [ ] Interrupt mid-sentence and verify that the next turn keeps its first word.
- [ ] Test speaker echo and headphones separately. Playback alone must not trigger an interruption.
- [ ] Measure end of speech to first audible reply and interruption to silence. Report cold and warm runs separately.
- [ ] Review the exact dependencies and release contents before distributing a package.


## Release workflow

Use Node 24, Python 3, Go 1.27.5, shasum and Docker with Buildx and Compose. From a clean checkout, run `scripts/check-release.sh v0.1.1`. It builds the npm archive from an explicit file list, prepares the Compose installer, checks both digests, builds the native image and compares its two exports with the exact archives. Run `scripts/check-gateway.sh` next to build the private image from the extracted installer. It checks read access as the gateway user, starts the gateway without network access and verifies both active providers through `talk.catalog`. This check never publishes the private image or loads a language model. The Go entry point also supports a fixed TCP relay and a readiness probe. Linux AMD64 and ARM64 builds use static binaries.

The [workflow](.github/workflows/release.yml) checks pull requests and main pushes. The speech tests fetch a checksum-verified public audio fixture on the runner. They use local inference with a simulated agent answer. Publication starts when a matching stable version tag passes testing. The publishing job uses the ephemeral GitHub Actions token with package and release permissions.

For a new version, update the plugin version, the installed runtime path, the Compose image tag, examples and both changelogs. Push main, check CI and tag the tested commit. The publishing job sends the relay and installer to GHCR, the exact npm tarball to GitHub Packages and the two archives with their SHA-256 files to GitHub Releases. GitHub package visibility is managed independently of repository visibility. Never upload the benchmark targets, the private gateway build, credentials or model caches.

### Resume a partial publication

If the GHCR image exists but the npm upload or release creation failed, run **Test and publish** from main with the original tag in `resume_tag`. The workflow tests the tagged source, checks its commit against the published image and compares both archives before resuming. It leaves the image tags in place and verifies the integrity of any existing npm version. Leave the input empty for a test-only manual run.
