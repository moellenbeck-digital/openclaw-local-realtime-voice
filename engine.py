"""One local speech session. Input is 16 kHz PCM16, output is 24 kHz PCM16."""

import asyncio
import os
import tempfile
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from time import perf_counter

import numpy as np
import onnxruntime as ort
from wyoming.audio import AudioChunk, AudioStop
from wyoming.client import AsyncClient
from wyoming.tts import Synthesize, SynthesizeVoice

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
THREADS = int(os.environ.get("VOICE_THREADS", "4"))
if not 1 <= THREADS <= 32:
    raise ValueError("VOICE_THREADS must be between 1 and 32")
FRAME = 512  # 32 ms of input
OUT_BYTES = 960  # 20 ms of output
VOICES = ("DE-F", "DE-M")
STYLES = (
    "neutral",
    "warm",
    "happy",
    "excited",
    "amused",
    "empathetic",
    "sad",
    "surprised",
    "thinking",
    "serious",
    "whisper",
    "annoyed",
)


class Detector:
    """Keep Silero recurrent state and a short pre-roll per microphone."""

    def __init__(self, model, quiet_frames=16):
        self.quiet_frames = quiet_frames
        self.model = model
        self.state = np.zeros((2, 1, 128), np.float32)
        self.context = np.zeros(64, np.float32)
        self.preroll = deque(maxlen=8)
        self.speech = []
        self.loud = self.quiet = 0

    def feed(self, pcm):
        if len(pcm) != FRAME * 2:
            raise ValueError("Expected 32 ms of mono PCM16")
        samples = np.frombuffer(pcm, "<i2").astype(np.float32) / 32768
        prob, self.state = self.model.run(
            None,
            {
                "input": np.concatenate((self.context, samples))[None, :],
                "state": self.state,
                "sr": np.array(16000, dtype=np.int64),
            },
        )
        self.context = samples[-64:]
        p = prob.item()
        if not self.speech:
            self.preroll.append(samples)
            self.loud = self.loud + 1 if p >= 0.6 else 0
            if self.loud >= 2:
                self.speech = list(self.preroll)
                self.preroll.clear()
                self.loud = 0
                return "start", None
        else:
            self.speech.append(samples)
            self.quiet = self.quiet + 1 if p < 0.35 else 0
            if self.quiet >= self.quiet_frames or len(self.speech) >= 900:
                audio = np.concatenate(self.speech)
                self.speech.clear()
                self.quiet = 0
                return "end", audio
        return None, None


@asynccontextmanager
async def speech_service():
    # A short private socket path also fits macOS's sockaddr_un limit.
    with tempfile.TemporaryDirectory(
        dir=os.environ.get("VOICE_TMPDIR", "/tmp"), prefix="voca-"
    ) as directory:
        # eSpeak truncates long data paths. Import its loader through a short
        # private symlink so deeply nested Gateway profiles work as well.
        loader = ROOT / ".local/tts/lib/python3.12/site-packages/espeakng_loader"
        (Path(directory) / "espeakng_loader").symlink_to(
            loader, target_is_directory=True
        )
        python_path = os.pathsep.join(
            [directory, str(ROOT / ".local/tiny-voca-de/src")]
        )
        path = Path(directory) / "tts.sock"
        uri = f"unix://{path}"
        proc = await asyncio.create_subprocess_exec(
            ROOT / ".local/tts/bin/python",
            "-m",
            "tiny_voca.wyoming_server",
            "--model",
            MODELS / "tiny-voca-de.onnx",
            "--threads",
            str(THREADS),
            "--uri",
            uri,
            env={**os.environ, "PYTHONPATH": python_path},
        )
        try:
            async with asyncio.timeout(45):
                while not path.exists():
                    if proc.returncode is not None:
                        raise RuntimeError("Tiny Voca exited. Run ./setup.sh first.")
                    await asyncio.sleep(0.05)
            yield uri
        finally:
            if proc.returncode is None:
                proc.terminate()
                await proc.wait()


async def synthesize(uri, text, voice, style):
    """Use one Wyoming connection per reply so interrupts discard pending audio."""
    if voice not in VOICES or style not in STYLES:
        raise ValueError("Unsupported voice or style")
    async with AsyncClient.from_uri(uri, connect_timeout=3, read_timeout=10) as client:
        request = Synthesize(
            text=f"[{style}] {text}", voice=SynthesizeVoice(name=voice)
        )
        await client.write_event(request.event())
        while event := await client.read_event():
            if AudioStop.is_type(event.type):
                return
            if AudioChunk.is_type(event.type):
                chunk = AudioChunk.from_event(event)
                if (chunk.rate, chunk.width, chunk.channels) != (24000, 2, 1):
                    raise ValueError("Unexpected speech format")
                yield chunk.audio
            elif event.type == "error":
                raise RuntimeError("Speech synthesis failed")
        raise ConnectionError("Speech service disconnected")


async def playback_stream(engine, text, voice, style):
    """Read Wyoming at inference speed, independently of paced browser playback.

    Wyoming does not support cancelling a Synthesize request. Closing the socket
    mid-write makes the upstream server fail. Finish reading that bounded request
    and discard its output if the consumer has already moved to another turn.
    """
    queue = asyncio.Queue()
    discarded = False

    async def read():
        size = 0
        try:
            async for data in synthesize(engine.uri, text, voice, style):
                size += len(data)
                if size > 48000 * 120:
                    raise ValueError("Speech exceeds two minutes")
                if not discarded:
                    queue.put_nowait(data)
        except (OSError, ValueError, RuntimeError, asyncio.IncompleteReadError) as exc:
            if not discarded:
                queue.put_nowait(exc)
        finally:
            queue.put_nowait(None)

    task = asyncio.create_task(read())
    engine.readers.add(task)
    task.add_done_callback(engine.readers.discard)
    try:
        while (item := await queue.get()) is not None:
            if isinstance(item, Exception):
                raise item
            yield item
    finally:
        discarded = True


class Engine:
    def __init__(self, uri):
        self.uri = uri
        self.readers = set()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        self.vad = ort.InferenceSession(
            str(MODELS / "silero_vad.onnx"), opts, providers=["CPUExecutionProvider"]
        )
        weights = MODELS / "ggml-base.bin"
        if not weights.is_file():
            raise FileNotFoundError("Run ./setup.sh to install Whisper")
        from pywhispercpp.model import Model

        self.model = Model(
            str(weights),
            language="de",
            n_threads=THREADS,
            no_context=True,
            print_progress=False,
            print_realtime=False,
            redirect_whispercpp_logs_to=None,
        )
        # Native inference may finish after cancellation. Never overlap model use.
        self.worker = ThreadPoolExecutor(max_workers=1)

    async def transcribe(self, samples):
        segments = await asyncio.get_running_loop().run_in_executor(
            self.worker, self.model.transcribe, samples
        )
        return " ".join(s.text.strip() for s in segments).strip()

    def close(self):
        self.worker.shutdown(cancel_futures=True)


class Session:
    def __init__(self, engine, send, audio):
        self.engine = engine
        self.send = send
        self.audio = audio
        self.detector = Detector(engine.vad)
        self.voice, self.style = "DE-F", "warm"
        self.task = None
        self.pending_input = None

    async def stop(self):
        self.pending_input = None
        if self.task:
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
            self.task = None

    async def reset(self):
        await self.stop()
        self.detector = Detector(self.engine.vad)

    async def input(self, pcm):
        event, samples = self.detector.feed(pcm)
        if event == "start":
            # A brief mid-sentence pause can trigger a speculative transcription.
            # If it has not returned yet, keep both halves of the utterance.
            previous = self.pending_input
            await self.stop()
            if previous is not None and len(previous) < 800 * FRAME:
                self.detector.speech[:0] = list(previous.reshape(-1, FRAME))
            await self.send({"event": "clear"})
            await self.send({"event": "listening"})
        elif event == "end":
            await self.start(samples=samples)

    async def start(self, text=None, samples=None):
        await self.stop()
        await self.send({"event": "clear"})
        self.pending_input = samples
        self.task = asyncio.create_task(
            self.reply(text, samples, self.voice, self.style)
        )

    async def reply(self, text, samples, voice, style):
        try:
            if samples is not None:
                await self.send({"event": "recognizing"})
                started = perf_counter()
                try:
                    text = await self.engine.transcribe(samples)
                finally:
                    self.pending_input = None
                elapsed = round(1000 * (perf_counter() - started))
                await self.send({"event": "transcript", "text": text, "ms": elapsed})
                if not text:
                    await self.send({"event": "empty"})
                    return
            # Echo mode deliberately has no agent access or tool permissions.
            started = perf_counter()
            sent = 0
            pending = bytearray()
            async for data in playback_stream(self.engine, text, voice, style):
                if sent == 0 and not pending:
                    clock = perf_counter()
                    await self.send(
                        {"event": "speaking", "ms": round(1000 * (clock - started))}
                    )
                pending.extend(data)
                while len(pending) >= OUT_BYTES:
                    # Keep at most 60 ms queued ahead of real time on the wire.
                    await asyncio.sleep(
                        max(0, clock + sent / 48000 - 0.06 - perf_counter())
                    )
                    await self.audio(bytes(pending[:OUT_BYTES]))
                    del pending[:OUT_BYTES]
                    sent += OUT_BYTES
            if pending:
                await self.audio(bytes(pending))
            await self.send({"event": "done" if sent or pending else "empty"})
        except (OSError, ValueError, RuntimeError, asyncio.IncompleteReadError) as exc:
            print("Turn failed:", type(exc).__name__, flush=True)
            await self.send({"event": "error"})
