import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import numpy as np

from engine import FRAME, Detector, Session


class Levels:
    probability = 0

    def run(self, outputs, feed):
        return np.array([self.probability]), feed["state"]


class Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.vad = Levels()
        self.engine = SimpleNamespace(vad=self.vad, uri="unix://test", readers=set())
        self.session = Session(self.engine, AsyncMock(), AsyncMock())
        self.frame = bytes(FRAME * 2)

    def test_thresholds_and_pre_roll(self):
        detector = Detector(self.vad)
        for _ in range(50):
            self.assertEqual(detector.feed(self.frame), (None, None))
        self.vad.probability = 0.9
        self.assertEqual(detector.feed(self.frame), (None, None))
        self.assertEqual(detector.feed(self.frame), ("start", None))
        self.vad.probability = 0.1
        for _ in range(15):
            self.assertEqual(detector.feed(self.frame), (None, None))
        event, audio = detector.feed(self.frame)
        self.assertEqual(event, "end")
        self.assertEqual(len(audio), 24 * FRAME)
        with self.assertRaises(ValueError):
            detector.feed(b"x")

    async def test_interrupt_stops_queued_audio(self):
        async def fake(*args):
            yield bytes(48000)

        with patch("engine.synthesize", fake):
            await self.session.start(text="Test")
            await asyncio.sleep(0.025)
            self.vad.probability = 1
            await self.session.input(self.frame)
            await self.session.input(self.frame)
            sent = self.session.audio.await_count
            self.assertTrue(0 < sent < 50)
            self.assertEqual(
                self.session.send.await_args_list[-2].args, ({"event": "clear"},)
            )
            await asyncio.sleep(0.08)
            self.assertEqual(sent, self.session.audio.await_count)
            await self.session.reset()
            self.assertFalse(self.session.detector.speech)

    async def test_cancel_during_synthesis_drains_without_playing(self):
        finish = asyncio.Event()

        async def fake(*args):
            yield bytes(4096)
            await finish.wait()
            yield bytes(4096)

        with patch("engine.synthesize", fake):
            await self.session.start(text="Test")
            await asyncio.sleep(0.025)
            await self.session.stop()
            sent = self.session.audio.await_count
            self.assertTrue(self.engine.readers)
            finish.set()
            await asyncio.gather(*self.engine.readers)
            self.assertEqual(self.session.audio.await_count, sent)
            self.assertFalse(self.engine.readers)

    async def test_resume_before_recognition_finishes(self):
        self.engine.transcribe = lambda audio: asyncio.sleep(10)
        await self.session.start(samples=np.ones(20 * FRAME))
        await asyncio.sleep(0)
        self.vad.probability = 1
        await self.session.input(self.frame)
        await self.session.input(self.frame)
        self.assertEqual(len(self.session.detector.speech), 22)
        self.assertTrue(self.session.detector.speech[0].all())
        self.assertIsNone(self.session.pending_input)
        await self.session.reset()

    async def test_late_transcription_is_discarded(self):
        future = asyncio.get_running_loop().create_future()
        self.engine.transcribe = lambda audio: asyncio.shield(future)
        await self.session.start(samples=np.zeros(FRAME))
        await asyncio.sleep(0)
        await self.session.reset()
        future.set_result("too late")
        await asyncio.sleep(0)
        self.assertFalse(self.session.audio.called)
        self.assertEqual(self.session.send.await_args.args, ({"event": "recognizing"},))
