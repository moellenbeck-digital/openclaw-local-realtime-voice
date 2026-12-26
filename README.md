# Local Realtime Voice for OpenClaw

[![Test and publish](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/actions/workflows/release.yml/badge.svg)](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/actions/workflows/release.yml)

Speak German to an OpenClaw agent or dictate a message. The same plugin handles both modes. Silero detects pauses, Vosk transcribes speech as you talk, and Tiny Voca DE reads the agent's finished reply. You can interrupt playback by speaking again.

**Choose an installation**

| Goal | Start here |
| --- | --- |
| Try a separate gateway with a local language model | [Voice Lab for macOS and Docker Compose](private/README.md) |
| Add voice to an existing gateway | [Plugin installation](plugin/README.md) using the [release archive](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/releases/latest) or [GitHub Packages](https://github.com/orgs/moellenbeck-digital/packages/npm/package/openclaw-local-realtime-voice) |
| Work on the plugin or run the echo demo | [Development, tests and benchmarks](DEVELOPMENT.md) |

## Quick start with Docker

The [GHCR image](https://github.com/orgs/moellenbeck-digital/packages/container/package/openclaw-local-realtime-voice) exports the release files and provides the local TCP relay for Compose. Build the speech runtime on your machine so the model weights, eSpeak NG and other native dependencies stay outside the published image.

```sh
image=ghcr.io/moellenbeck-digital/openclaw-local-realtime-voice:0.1.1
docker run --rm --network none "$image" lab > voice-lab.tar.gz
tar xzf voice-lab.tar.gz
cd openclaw-voice-lab
COMPOSE_FILE=compose.yaml:compose.ghcr.yaml ./private/docker.sh open
```

This uses a local Docker context, Docker Compose and Python 3. The first run downloads several GB. The launcher opens an authenticated dashboard on loopback port 18894. To use the built-in relay instead, download the Voice Lab archive from the release, unpack it and run `./private/docker.sh open`. On Apple Silicon, use `./private/mac.sh open` for native GPU inference.

In the dashboard, choose an agent and click **Tap to talk** beside the message field. Allow microphone access. **Dictate** fills the text field without contacting the agent. The separate Voice Lab sets this provider for all its agents. Enabling it in a shared gateway changes the default for other agents there too.

## What stays local

The speech workers run on the gateway machine. The browser sends audio to that gateway. An existing agent may use remote inference, tools and persistent history. Voice Lab uses local Ollama with Qwen3 4B Instruct and separate test workspaces. Setup requires internet access. The native installation does not enforce a network block.

Streaming recognition does not guarantee an instant spoken reply. Model loading, prompt processing and answer generation can dominate latency. Test a warm conversation on the intended hardware before relying on it.

## Install from a checkout

Tested with OpenClaw 2026.12.18, Node 24, Python 3.12 and Apple Silicon. Install Git, curl, shasum and uv. Use a trusted checkout. Run this in the repository root on the Gateway machine.

```sh
./setup-plugin.sh --stream-only
```

This installs the Vosk runtime and the checksum-verified German small model. The plugin loads from the `plugin/` subdirectory. Keep its parent directory intact so it can locate the Python environments, worker and models. Copying the JS package alone is insufficient. No registry installation or API key is needed for local recognition.

Merge the following into the intended test profile, replacing the path with the absolute path to the checkout's **plugin subdirectory**. Preserve existing entries and add the plugin ID to any existing allowlist. Use an isolated profile for evaluation. This example selects the provider for Talk in that profile.

```json
{
  "plugins": {
    "load": { "paths": ["/absolute/path/openclaw-local-realtime-voice/plugin"] },
    "entries": { "local-realtime-voice": { "enabled": true } }
  },
  "talk": {
    "transcription": { "provider": "local-realtime-voice" },
    "realtime": {
      "provider": "local-realtime-voice",
      "transport": "gateway-relay",
      "brain": "agent-consult",
      "consultRouting": "provider-direct",
      "providers": {
        "local-realtime-voice": { "voice": "DE-F", "style": "warm", "silenceDurationMs": 288 }
      }
    }
  }
}
```

Validate with `openclaw config validate` and `openclaw plugins inspect local-realtime-voice --runtime` for that profile. Once the Gateway has loaded the profile, `openclaw gateway call talk.catalog --json` should report the transcription and realtime providers as configured. Start Talk in realtime mode with the Gateway relay. Use headphones during testing.

- **Realtime Talk** uses mono PCM16 at 24 kHz. Choose DE-F or DE-M. Styles include warm, neutral, happy, serious and empathetic. The Gateway must offer the agent consult tool. Only complete text replies up to 1,800 characters are spoken. There is no independent speech-only provider.
- **Transcription** uses mono G.711 μ-law at 8 kHz for the Gateway transcription relay. Direct SDK callers can also set `encoding: "pcm16"` with `sampleRate: 16000` or `24000`. This mode starts no speech synthesis service and makes no agent requests.
- **Timing** uses 32 ms frames. The default 288 ms of silence can be adjusted between 160 and 1,500 ms, rounded up to the next frame. Shorter waits can split sentences at natural pauses. Continuous speech is segmented at about 29 seconds. A small German model may mishear names and English words.
- **Privacy** applies to the local decoder and speech backend. The Gateway receives audio and transcripts. A configured agent can send text to a remote model, store history and invoke tools. Review the agent's permissions before enabling it.

## License and releases

The original code is [Apache-2.0](LICENSE). See [third-party licenses and distribution boundaries](THIRD_PARTY.md) for the Go relay and separately installed engines. This is an independent community project.

[User changelog](Changelog.md) · [Developer changelog](Changelog-Dev.md) · [GitHub releases](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/releases)
