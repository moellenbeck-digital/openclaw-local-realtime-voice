# Local Realtime Voice for OpenClaw

The `local-realtime-voice` plugin provides German dictation and interruptible Talk. It runs Vosk, Silero and Tiny Voca DE on the gateway machine. The package contains source and setup scripts. A separate setup step installs the speech runtime and model files.

## Get the plugin

Use Node 24.16 or later in the 24.x line, OpenClaw 2026.12.18, uv, Git, curl, shasum and tar on macOS or Linux. Run the commands as the gateway user. Use a fresh profile for evaluation. For a self-contained test setup with local agent inference, see [Voice Lab](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/blob/main/private/README.md).

Download the `.tgz` file and its matching `.sha256` file from the [GitHub release](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/releases/tag/v0.1.0). Verify both in the same directory.

```sh
archive=moellenbeck-digital-openclaw-local-realtime-voice-0.1.0.tgz
shasum -a 256 -c "$archive.sha256"
```

Alternatively, use an account with package read access. Follow [GitHub's npm authentication instructions](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) and keep credentials outside the checkout. The registry command downloads the same archive.

```sh
archive=$(npm pack @moellenbeck-digital/openclaw-local-realtime-voice@0.1.0 --ignore-scripts --silent --registry=https://npm.pkg.github.com)
```

## Set up the runtime and register the plugin

Inspect the archive first. OpenClaw's `--force` confirms the local source and can replace a plugin with the same ID. The capability flag accepts the transcription and voice providers declared in the manifest.

```sh
runtime="$HOME/.local/share/openclaw-local-realtime-voice/0.1.0"
mkdir -p "$runtime"
tar -xzf "$archive" -C "$runtime" --strip-components=2 package/runtime
sh "$runtime/setup-plugin.sh" --stream-only
openclaw plugins install "./$archive" --force --accept-capabilities
```

Keep the gateway's home directory consistent with the setup account. Merge these keys into the intended profile and preserve its other settings. If it has an allowlist, add `local-realtime-voice` to `plugins.allow`. The Talk default applies to the whole gateway.

```json
{
  "plugins": { "entries": { "local-realtime-voice": { "enabled": true } } },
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

Run `openclaw config validate`, reload the gateway and run `openclaw gateway call talk.catalog --json`. Both `transcription` and `realtime` should report `ready: true` and the active provider `local-realtime-voice`. The separate speech-only entry can remain unavailable. For Live, use **Tap to talk** in the message field. Start with headphones.

## Operation

Choose DE-F or DE-M. Styles include warm, neutral, serious and empathetic. A 224 ms silence threshold may reduce waiting and can split a sentence early. Vosk may mishear proper names and English words. Talk reads up to 1,800 characters of the completed agent reply. Interrupting playback cannot undo a task the agent has already accepted.

The gateway receives audio and transcripts. An agent may send text to external services, invoke tools and persist history. Dictation alone does not consult the agent. See the [license notes](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/blob/main/THIRD_PARTY.md).
