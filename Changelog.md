# Changelog

## 0.1.0 – 2026-12-26

This first release adds German Live conversations and dictation to OpenClaw. Speak again to interrupt playback. Choose one of two voices and twelve speaking styles.

- [Install the plugin](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/blob/v0.1.0/plugin/README.md) using the attached npm archive or GitHub Packages.
- [Try Voice Lab](https://github.com/moellenbeck-digital/openclaw-local-realtime-voice/blob/v0.1.0/private/README.md) with a separate gateway, local Ollama inference and a shared voice default for its test agents.
- Use the GHCR installer and relay on Linux AMD64 or ARM64. Compose builds the speech runtime locally. The attached archives have SHA-256 files.

German recognition can mishear names and English words. Spoken replies start after the agent finishes generating text. CPU inference under Docker Desktop on a Mac can take minutes. For conversations on Apple Silicon, use native macOS.
