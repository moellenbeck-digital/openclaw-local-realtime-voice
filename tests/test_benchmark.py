import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from benchmark import prepare
from engine import THREADS, Engine, speech_service


class BenchmarkTests(unittest.IsolatedAsyncioTestCase):
    def test_only_verified_fixture(self):
        with self.assertRaisesRegex(ValueError, "original sample"):
            prepare(b"invalid fixture")

    async def test_wyoming_uses_configured_work_directory(self):
        with (
            tempfile.TemporaryDirectory(dir="/tmp") as work,
            patch.dict(os.environ, {"VOICE_TMPDIR": work}),
        ):
            async with speech_service() as uri:
                self.assertTrue(uri.startswith("unix://" + work + "/"))
            self.assertFalse(list(Path(work).iterdir()))

    def test_thread_limit_reaches_recognizer(self):
        with patch("pywhispercpp.model.Model") as model:
            instance = Engine("unix:///unused")
            self.addCleanup(instance.close)
            self.assertEqual(model.call_args.kwargs["n_threads"], THREADS)
