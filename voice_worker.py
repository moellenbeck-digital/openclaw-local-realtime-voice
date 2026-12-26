"""One private streaming decoder per OpenClaw session. No listening socket."""

import asyncio
import base64
import json
import os
import sys
from contextlib import AsyncExitStack
from types import SimpleNamespace

import numpy as np
import onnxruntime as ort
import vosk

from engine import FRAME, MODELS, Detector, Session, speech_service


class StreamingSTT:
    def __init__(self, emit, quiet_frames):
        vosk.SetLogLevel(-1)
        self.model = vosk.Model(str(MODELS / "vosk-model-small-de-0.15"))
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        vad = ort.InferenceSession(
            str(MODELS / "silero_vad.onnx"), opts, providers=["CPUExecutionProvider"]
        )
        self.detector = Detector(vad, quiet_frames=quiet_frames)
        self.emit = emit
        self.decoder = None
        self.pending = bytearray()

    def feed(self, data):
        self.pending.extend(data)
        while len(self.pending) >= FRAME * 2:
            frame = bytes(self.pending[: FRAME * 2])
            del self.pending[: FRAME * 2]
            event, _ = self.detector.feed(frame)
            if event == "start":
                self.emit("start")
                self.decoder = vosk.KaldiRecognizer(self.model, 16000)
                self.parts = []
                self.previous = ""
                # The ring already includes both frames that triggered speech.
                frame = (
                    (np.concatenate(self.detector.speech) * 32768)
                    .astype("<i2")
                    .tobytes()
                )
            if self.decoder is None:
                continue
            if self.decoder.AcceptWaveform(frame):
                self.parts.append(json.loads(self.decoder.Result())["text"])
            if event == "end":
                self.finish()
            else:
                tail = json.loads(self.decoder.PartialResult())["partial"]
                partial = " ".join([*self.parts, tail]).strip()
                if partial and partial != self.previous:
                    self.emit("partial", text=partial)
                    self.previous = partial

    def finish(self):
        if self.decoder is None:
            return
        tail = json.loads(self.decoder.FinalResult())["text"]
        self.decoder = None
        self.emit("final", text=" ".join([*self.parts, tail]).strip())

    def drain(self):
        if self.pending:
            self.feed(bytes(FRAME * 2 - len(self.pending)))
        self.finish()


async def run(emit):
    mode, quiet = sys.argv[1:]
    stt = StreamingSTT(emit, int(quiet))
    reader = asyncio.StreamReader(limit=512 * 1024)
    transport, _ = await asyncio.get_running_loop().connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), sys.stdin.buffer
    )
    playback = None
    async with AsyncExitStack() as stack:
        try:
            if mode == "talk":
                uri = await stack.enter_async_context(speech_service())
                engine = SimpleNamespace(vad=stt.detector.model, uri=uri, readers=set())

                async def status(msg):
                    if msg["event"] in ("done", "empty", "error"):
                        emit(msg["event"], turn=turn)

                async def audio(data):
                    emit(
                        "audio", turn=turn, data=base64.b64encode(data).decode("ascii")
                    )

                playback = Session(engine, status, audio)
            emit("ready")
            while line := await reader.readline():
                msg = json.loads(line)
                action = msg["action"]
                if action == "audio":
                    stt.feed(base64.b64decode(msg["data"], validate=True))
                elif action == "drain" and not playback:
                    stt.drain()
                    break
                elif action == "stop" and playback:
                    await playback.stop()
                elif action == "say" and playback:
                    await playback.stop()
                    turn = msg["turn"]
                    playback.voice, playback.style = msg["voice"], msg["style"]
                    await playback.start(text=msg["text"])
                else:
                    raise ValueError("Invalid voice command")
        finally:
            transport.close()
            if playback:
                await playback.stop()
                if engine.readers:
                    await asyncio.gather(*engine.readers, return_exceptions=True)


if __name__ == "__main__":
    # Keep library output and any child process logs out of the protocol.
    pipe = os.fdopen(os.dup(1), "w", encoding="utf-8")
    os.dup2(2, 1)

    def send(event, **fields):
        print(json.dumps({"event": event, **fields}), file=pipe, flush=True)

    asyncio.run(run(send))
