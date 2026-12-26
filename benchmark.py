"""Measure the local speech engine on a fixed, public Tiny Voca DE fixture."""

import argparse
import asyncio
import hashlib
import json
import platform
import sys
from pathlib import Path
from statistics import median
from time import perf_counter

import numpy as np

from engine import FRAME, THREADS, Detector, Engine, speech_service, synthesize

FIXTURE = "349b81c924636c398ff4cca04bf4561f96b200af8fb90cb498f5a0b5986e4180"
PROMPT = "Das Update kommt nach dem Meeting um vierzehn Uhr dreißig."


def prepare(wav):
    if hashlib.sha256(wav).hexdigest() != FIXTURE:
        raise ValueError(
            "Expected the original sample-DE-F.wav from Tiny Voca DE v0.2.0"
        )
    # This verified fixture is mono IEEE float at 24 kHz. Use its first sentence.
    data = np.frombuffer(wav, "<f4", offset=wav.index(b"data") + 8, count=122400)
    signal = np.interp(np.arange(0, data.size, 1.5), np.arange(data.size), data)
    pcm = (np.clip(signal, -1, 1) * 32767).round().astype("<i2")
    pad = 16000 + (-(pcm.size + 16000) % FRAME)
    return np.pad(pcm, (0, pad)).reshape(-1, FRAME)


def ms(start):
    return round(1000 * (perf_counter() - start), 1)


async def measure(engine, frames):
    detector = Detector(engine.vad)
    speech = []
    start = perf_counter()
    for frame in frames:
        event, audio = detector.feed(frame.tobytes())
        if event == "end":
            speech.append(audio)
    vad = ms(start)
    if len(speech) != 1:
        raise RuntimeError(f"Expected one utterance, detected {len(speech)}")
    start = perf_counter()
    text = (await engine.transcribe(speech[0])).lower()
    recognition = ms(start)
    if not all(word in text for word in ("update", "meeting", "feedback")):
        raise RuntimeError("Transcript failed keyword check")
    # Hold the reply constant so transcription differences cannot skew TTS timing.
    first = None
    audio_bytes = 0
    audible = False
    start = perf_counter()
    async for chunk in synthesize(engine.uri, PROMPT, "DE-M", "warm"):
        if first is None and chunk:
            first = ms(start)
        audio_bytes += len(chunk)
        if not audible and chunk:
            audible = bool(np.any(np.abs(np.frombuffer(chunk, "<i2")) > 1000))
    if first is None or not audible or audio_bytes < 12000:
        raise RuntimeError("Speech output missing, silent or too short")
    return {
        "vad_batch_ms": vad,
        "stt_ms": recognition,
        "tts_first_ms": first,
        "stt_plus_tts_first_ms": round(recognition + first, 1),
    }


async def benchmark(frames, runs):
    start = perf_counter()
    async with speech_service() as uri:
        engine = Engine(uri)
        try:
            startup = ms(start)
            initial = await measure(engine, frames)
            results = [await measure(engine, frames) for _ in range(runs)]
        finally:
            engine.close()
    elapsed = ms(start)
    try:
        peak = int(Path("/sys/fs/cgroup/memory.peak").read_text())
    except (OSError, ValueError):
        peak = None
    return {
        "schema": 1,
        "threads": THREADS,
        "elapsed_ms": elapsed,
        "cgroup_peak_bytes": peak,
        "os": platform.system(),
        "arch": platform.machine(),
        "fixture_sha256": FIXTURE,
        "startup_ms": startup,
        "first_run": initial,
        "warm_median": {key: median(r[key] for r in results) for key in initial},
        "warm_runs": results,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=5, choices=range(1, 51))
    parser.add_argument(
        "--fixture",
        type=Path,
        help="Read the verified WAV from this path instead of stdin",
    )
    args = parser.parse_args()
    if args.fixture is None:
        wav = sys.stdin.buffer.read(820431)
    else:
        with args.fixture.open("rb") as source:
            wav = source.read(820431)
    result = asyncio.run(benchmark(prepare(wav), args.runs))
    print(json.dumps(result, allow_nan=False, separators=(",", ":")))
