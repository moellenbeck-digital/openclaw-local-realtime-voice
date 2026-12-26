# Third-party licensing notes

## Release scope for v0.1.0

Original project code is provided under [Apache-2.0](LICENSE). This inventory distinguishes the published files from the software that users download separately. It describes the reviewed artifacts and is not a legal opinion.

| Artifact | Included | License handling |
| --- | --- | --- |
| GitHub Packages npm archive | Plugin source, Python worker and engine, setup scripts, manifest, README and notices | Apache-2.0. OpenClaw is a peer dependency. No installed npm tree, wheels, native engines, model weights or recordings are bundled. |
| Voice Lab archive | Source, Compose and setup files, selected upstream license texts | Apache-2.0 for original work. The upstream license texts retain their own terms. |
| Published GHCR image | Both archives and a statically compiled Go installer and relay on an empty base | Apache-2.0 for original code. The Go runtime and standard library include BSD-3-Clause code. See [Go license](https://go.dev/LICENSE) and [patent grant](https://go.dev/PATENTS), copied to `/go.txt` and `/go-patents.txt` in the image. No Linux distribution, OpenClaw runtime, speech dependencies or model files are embedded. |
| Locally built gateway and benchmark images | OS, host runtime, dependencies and models, plus sample audio in benchmark targets | Private evaluation builds. The project release workflow excludes them. See the eSpeak NG section below before redistributing. |

The development lockfile covers the OpenClaw SDK and its transitive dependencies, including optional and platform-specific packages. These are used for testing. The npm packer verifies the exact file list. The installer uses a separate allowlist. Neither includes `node_modules`. The two archives exported by the image are compared byte for byte with the release files.

## Separately installed software

| Component | Upstream terms | Intended use |
| --- | --- | --- |
| [Ollama](https://github.com/ollama/ollama/blob/main/LICENSE) | MIT for upstream code | Separate local inference service. Container components have their own terms. |
| [Qwen3 4B Instruct 2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507) | Apache-2.0 per upstream model card | [Quantized model](https://ollama.com/library/qwen3:4b-instruct-2507-q4_K_M) downloaded during private setup. |
| [OpenClaw](https://github.com/openclaw/openclaw/blob/main/LICENSE) | MIT | Installed host and plugin SDK |
| [Vosk API](https://github.com/alphacep/vosk-api) | Apache-2.0 upstream | Streaming recognition. Review the native libraries in each platform wheel separately before redistribution. |
| [vosk-model-small-de-0.15](https://alphacephei.com/vosk/models) | Apache-2.0 per model catalog and bundled COPYING | German streaming model, installed outside the JS package |
| [Silero VAD](https://github.com/snakers4/silero-vad/blob/master/LICENSE) | MIT | Detect when the user speaks |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp/blob/master/LICENSE) | MIT | Local transcription runtime |
| [OpenAI Whisper](https://github.com/openai/whisper#license) | MIT for upstream code and weights | Multilingual recognition model. Check the source of any converted weights. |
| [Tiny Voca DE v0.2.0](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/README.md#licence-and-credits) | Apache-2.0 for code and weights per upstream | German speech synthesis |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng#license-information) | GPL-3.0-or-later | German phonemes for Tiny Voca DE |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) | MIT | Inference for Silero and Tiny Voca |
| [pywhispercpp](https://github.com/absadiki/pywhispercpp) | MIT | Python binding for whisper.cpp |
| [Wyoming](https://github.com/OHF-Voice/wyoming) | MIT | Local speech protocol |
| [aiohttp](https://github.com/aio-libs/aiohttp) | Apache-2.0 AND MIT per wheel metadata | Browser demo server |
| [NumPy](https://numpy.org/doc/stable/license.html) | BSD-3-Clause plus additional bundled component notices | Audio buffers |

The [Whisper Base conversion](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin) is downloaded by checksum. The Silero model comes from upstream v6.2. The Tiny Voca DE runtime and weights come from v0.2.0.

## The eSpeak NG boundary

Tiny Voca DE's [NOTICE](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/NOTICE) identifies eSpeak NG as a separate dependency. Its [default Python path](https://github.com/marselnenaj/tiny-voca-de/blob/v0.2.0/README.md#phonemes) loads that library into the same process via `espeakng-loader`. A package that includes the loader can therefore bring in GPL-covered software.

The demo uses a separate Python environment and a private Wyoming Unix socket for the speech service. Its espeakng-loader 0.2.4 wheel contains the native eSpeak NG library. The [loader wrapper](https://github.com/thewh1teagle/espeakng-loader/blob/0ddc87adf77e5850d7eeb542ac8a87d421b64daa/LICENSE) uses MIT upstream. The library inside the wheel has its own license. Keep the engine, loader and weights out of the plugin package. A process boundary alone does not determine whether components form a combined work. Reassess the actual integration and [GPLv3 sections 5 and 6](https://opensource.org/license/gpl-3.0) before shipping a bundled service, binary, container or installer.

## Internal benchmark image

The offline benchmark includes the unmodified public [DE-F sample](https://github.com/marselnenaj/tiny-voca-de/releases/tag/v0.2.0) solely as its test input. The image is for internal evaluation. Check recording rights and source obligations separately before any external redistribution. Selected upstream notices are included in `licenses/` alongside the Tiny Voca DE license and NOTICE in the image. Python dependencies retain their installed package metadata.

## Before distributing software

1. Record the exact source, revision, license and provenance of each shipped dependency and model. Inspect the built archive, including transitive dependencies and native libraries.
2. Preserve copyright and permission notices for redistributed MIT components.
3. For Apache-licensed material, include the license, retain applicable notices, mark modified files and carry forward relevant upstream NOTICE attributions as required by [section 4](https://www.apache.org/licenses/LICENSE-2.0).
4. If GPL-covered software is conveyed, review the scope of the combined work and meet applicable licensing, notice and corresponding-source obligations before release.
5. Check any added recordings, demo assets, model conversions and voice data separately.
