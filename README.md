# Local Realtime Voice for OpenClaw

A proposed community plugin for German voice conversations with an existing OpenClaw agent. The goal is to keep speech recognition and synthesis on the user's machine while letting OpenClaw handle conversation history and tools.

**Status — design stage.** This repository contains the design and licensing notes. There is no installable plugin yet. The initial target is browser Talk on Apple Silicon.

## First milestone

Start a [Talk session](https://docs.openclaw.ai/plugins/sdk-migration/talk) via the Gateway relay, ask a question in German, hear the answer, and interrupt it with a follow-up.

> **User** — Was steht morgen in meinem Kalender?
>
> **Agent** — Morgen um neun beginnt …
>
> **User** — Nur die Termine am Nachmittag, bitte.

The first reply should stop as soon as the user interrupts. The agent should understand the follow-up in context. Late audio from the first reply must never resume.

## Proposed audio path

```text
Browser microphone → OpenClaw Gateway → Silero VAD → whisper.cpp
                                                          ↓
                                                   OpenClaw agent
                                                          ↓
Browser playback   ← OpenClaw Gateway ← Tiny Voca DE ← reply text
```

- Register a [realtime voice provider](https://docs.openclaw.ai/plugins/sdk-provider-plugins/voice-and-audio) with a TypeScript bridge. Send mono PCM audio at 24 kHz over the relay and resample for recognition as needed.
- Keep the speech models loaded in a local service. Use a separate, independently installed speech synthesis backend. See the [license review](THIRD_PARTY.md) for the eSpeak NG dependency.
- Use the Gateway's agent consultation mechanism. Start with complete replies. Verify whether the host exposes partial replies before attempting sentence-by-sentence playback.
- On interruption, stop synthesis, clear queued playback and discard late chunks for that turn. Cancelling an agent task is a separate action.

Local speech processing covers only part of the data path. The Gateway receives audio, and transcripts may enter session history or reach a remote model or tool. Deployment choices determine what leaves the device.

## Prototype checks

- [ ] Complete a German voice turn through the browser with both DE-F and DE-M.
- [ ] Interrupt mid-sentence and verify that the next turn keeps its first word.
- [ ] Test speaker echo and headphones separately. Playback alone must not trigger an interruption.
- [ ] Measure end of speech to first audible reply and interruption to silence. Report cold and warm runs separately.
- [ ] Review the exact dependencies and release contents before distributing a package.

## License

Original contributions are licensed under [Apache 2.0](LICENSE). See [third-party licensing notes](THIRD_PARTY.md) for the planned components. This is an independent community project.
