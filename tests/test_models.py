"""Offline smoke test against the installed models. Uses only in-memory audio."""

import unittest
from statistics import median
from time import perf_counter

import numpy as np

from engine import FRAME, STYLES, VOICES, Detector, Engine, speech_service, synthesize


class Models(unittest.IsolatedAsyncioTestCase):
    async def test_roundtrip(self):
        async with speech_service() as uri:
            engine = Engine(uri)
            self.addCleanup(engine.close)
            delays = []
            for voice in VOICES:
                outputs = []
                for style in STYLES:
                    start = perf_counter()
                    pcm = bytearray()
                    async for chunk in synthesize(
                        uri, "Hallo, wie geht es dir heute?", voice, style
                    ):
                        if not pcm:
                            delays.append(1000 * (perf_counter() - start))
                        pcm.extend(chunk)
                    self.assertGreater(len(pcm), 12000)
                    self.assertGreater(np.abs(np.frombuffer(pcm, "<i2")).max(), 1000)
                    outputs.append(len(pcm))
                self.assertGreater(len(set(outputs)), 1)
                # Reduce to mic rate for this fixture only. Browser handles live resampling.
                raw = np.frombuffer(pcm, "<i2")
                mic = np.interp(np.arange(0, raw.size, 1.5), np.arange(raw.size), raw)
                mic = np.pad(mic.astype("<i2"), (0, 16000))
                detector = Detector(engine.vad)
                events = []
                for i in range(0, len(mic) - FRAME + 1, FRAME):
                    event, audio = detector.feed(mic[i : i + FRAME].tobytes())
                    if event:
                        events.append(event)
                    if event == "end":
                        start = perf_counter()
                        transcript = await engine.transcribe(audio)
                        print(
                            voice,
                            round(1000 * (perf_counter() - start)),
                            "ms STT",
                            transcript,
                        )
                        self.assertIn("heute", transcript.lower())
                self.assertEqual(events, ["start", "end"])
            print(
                len(delays),
                "runs, median time to first PCM chunk:",
                round(median(delays)),
                "ms",
            )
