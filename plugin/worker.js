import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import {
  createStreamingPcmResampler,
  mulawToPcm,
} from "openclaw/plugin-sdk/realtime-voice-provider";

export function installed(root, talk) {
  const local = (path) => join(root, path);
  return [
    local(".venv/bin/python"),
    local("voice_worker.py"),
    local("models/silero_vad.onnx"),
    local("models/vosk-model-small-de-0.15/am/final.mdl"),
    ...(talk
      ? [
          local(".local/tts/bin/python"),
          local("models/tiny-voca-de.onnx"),
          local("models/tiny-voca-de.json"),
          local(".local/tiny-voca-de/src/tiny_voca/wyoming_server.py"),
        ]
      : []),
  ].every(existsSync);
}

export function worker(root, req, talk, onMessage) {
  const local = (path) => join(root, path);
  const config = req.providerConfig ?? {};
  const encoding = talk
    ? "pcm16"
    : config.encoding === "g711_ulaw"
      ? "mulaw"
      : (config.encoding ?? "mulaw");
  const rate = talk
    ? 24000
    : (config.sampleRate ?? (encoding === "mulaw" ? 8000 : 16000));
  if (
    !(encoding === "mulaw" && rate === 8000) &&
    !(encoding === "pcm16" && [16000, 24000].includes(rate))
  ) {
    throw new Error("Expected mono mulaw/8000 or pcm16/16000 or pcm16/24000");
  }
  const quietMs = config.silenceDurationMs ?? 288;
  if (!Number.isInteger(quietMs) || quietMs < 160 || quietMs > 1500) {
    throw new Error("silenceDurationMs must be 160–1500");
  }
  const converter = createStreamingPcmResampler(rate, 16000);
  let child,
    timeout,
    failure,
    ready,
    state = "new";
  const closed = Promise.withResolvers();

  function finish() {
    if (state === "closed") return;
    state = "closed";
    clearTimeout(timeout);
    ready?.reject(
      failure ?? new Error("Voice session closed before readiness"),
    );
    closed.resolve();
    if (talk) req.onClose?.(failure ? "error" : "completed");
    else req.onClose?.();
  }

  function end() {
    clearTimeout(timeout);
    if (!child) return finish();
    child.stdin.end();
    timeout = setTimeout(() => child.kill("SIGKILL"), 12000);
  }

  function fail(error) {
    if (failure || state === "closed") return;
    failure = error;
    state = "aborted";
    child?.stdin.destroy();
    end();
    req.onError?.(error);
  }

  function current() {
    try {
      req.assertCurrent?.();
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  }

  function write(message) {
    if (state !== "ready" || !current()) return;
    const line = JSON.stringify(message) + "\n";
    if (child.stdin.writableLength + Buffer.byteLength(line) > 256 * 1024) {
      return fail(new Error("Local audio queue exceeded its limit"));
    }
    child.stdin.write(line);
  }

  function audio(bytes) {
    if (bytes.length)
      write({ action: "audio", data: bytes.toString("base64") });
  }

  return {
    connect() {
      if (state !== "new")
        return Promise.reject(new Error("Voice session already used"));
      ready = Promise.withResolvers();
      state = "opening";
      if (!current()) return ready.promise;
      if (!installed(root, talk)) {
        fail(
          new Error("Local voice dependencies missing. Run ./setup-plugin.sh"),
        );
        return ready.promise;
      }
      child = spawn(
        local(".venv/bin/python"),
        [
          local("voice_worker.py"),
          talk ? "talk" : "stt",
          String(Math.ceil(quietMs / 32)),
        ],
        {
          cwd: local("."),
          env: {
            // Vosk resolves Path.home() even with an explicit model path.
            // Container UIDs may have no entry in /etc/passwd.
            HOME: process.env.HOME,
            PATH: "/usr/bin:/bin",
            LANG: "en_US.UTF-8",
            PYTHONNOUSERSITE: "1",
            OPENBLAS_NUM_THREADS: "1",
            OMP_NUM_THREADS: "1",
            VOICE_THREADS: "1",
          },
          stdio: ["pipe", "pipe", "ignore"],
        },
      );
      timeout = setTimeout(
        () => fail(new Error("Voice worker startup timed out")),
        55000,
      );
      child.on("error", fail);
      child.stdin.on("error", fail);
      child.on("close", (code) => {
        if (state !== "closing" || code !== 0)
          fail(new Error("Local voice worker failed"));
        finish();
      });
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => {
        if (
          state === "aborted" ||
          state === "closed" ||
          (state === "closing" && talk)
        )
          return;
        if (!current()) return;
        try {
          const message = JSON.parse(line);
          if (state === "opening" && message.event === "ready") {
            clearTimeout(timeout);
            state = "ready";
            ready.resolve();
            req.onReady?.();
          } else if (state === "ready" || state === "closing") {
            onMessage(message);
          }
        } catch (error) {
          fail(error);
        }
      });
      return ready.promise;
    },
    isConnected: () => state === "ready",
    sendAudio(buffer) {
      if (state !== "ready" || !current()) return;
      if (
        buffer.length > 96000 ||
        (encoding === "pcm16" && buffer.length % 2)
      ) {
        return fail(new Error("Invalid audio chunk size"));
      }
      audio(
        converter.process(encoding === "mulaw" ? mulawToPcm(buffer) : buffer),
      );
    },
    write,
    close() {
      if (state === "ready" && !talk && current()) {
        audio(converter.flush());
        write({ action: "drain" });
      }
      if (["new", "opening", "ready"].includes(state)) {
        state = "closing";
        end();
      }
      return closed.promise;
    },
  };
}
