# Third-party licensing notes

This initial repository contains original project documentation and the Apache 2.0 license text. It ships no third-party implementation, voice clips, weights, or runtimes. The table covers candidates for the first prototype. It is not a dependency lockfile.

| Component | Upstream terms | Intended use |
| --- | --- | --- |
| [OpenClaw](https://github.com/openclaw/openclaw/blob/main/LICENSE) | MIT | Installed host and plugin SDK |
| [Silero VAD](https://github.com/snakers4/silero-vad/blob/master/LICENSE) | MIT | Detect when the user speaks |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp/blob/master/LICENSE) | MIT | Local transcription runtime |
| [OpenAI Whisper](https://github.com/openai/whisper#license) | MIT for upstream code and weights | Multilingual recognition model. Check the source of any converted weights. |
| [Tiny Voca DE v0.2.0](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/README.md#licence-and-credits) | Apache-2.0 for code and weights per upstream | German speech synthesis |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng#license-information) | GPL-3.0-or-later | German phonemes for Tiny Voca DE |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) | MIT | Candidate inference runtime |

## The eSpeak NG boundary

Tiny Voca DE's [NOTICE](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/NOTICE) identifies eSpeak NG as a separate dependency. Its [default Python path](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/README.md#phonemes) loads that library into the same process via `espeakng-loader`. A package that includes the loader can therefore bring in GPL-covered software.

The proposed plugin exchanges text and audio with an independently installed speech service. Keep the engine, loader and weights out of the plugin package. A process boundary alone does not determine whether components form a combined work. Reassess the actual integration and [GPLv3 sections 5 and 6](https://opensource.org/license/gpl-3.0) before shipping a bundled service, binary, container or installer.

## Before distributing software

1. Record the exact source, revision, license and provenance of each shipped dependency and model. Inspect the built archive, including transitive dependencies and native libraries.
2. Preserve copyright and permission notices for redistributed MIT components.
3. For Apache-licensed material, include the license, retain applicable notices, mark modified files and carry forward relevant upstream NOTICE attributions as required by [section 4](https://www.apache.org/licenses/LICENSE-2.0).
4. If GPL-covered software is conveyed, review the scope of the combined work and meet applicable licensing, notice and corresponding-source obligations before release.
5. Check any added recordings, demo assets, model conversions and voice data separately.
