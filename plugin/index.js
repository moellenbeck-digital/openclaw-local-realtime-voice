import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import {
  REALTIME_VOICE_AGENT_CONSULT_TOOL_NAME as consult,
  REALTIME_VOICE_AUDIO_FORMAT_PCM16_24KHZ as pcm,
} from "openclaw/plugin-sdk/realtime-voice-provider";
import { installed, worker } from "./worker.js";

const id = "local-realtime-voice";
const voices = ["DE-F", "DE-M"];
const styles = [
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
];

function createSession(root, req) {
  const io = worker(root, req, false, (event) => {
    if (event.event === "start") req.onSpeechStart?.();
    if (event.event === "partial") req.onPartial?.(event.text);
    if (event.event === "final" && event.text) req.onTranscript?.(event.text);
  });
  return {
    connect: io.connect,
    sendAudio: io.sendAudio,
    isConnected: io.isConnected,
    close() {
      void io.close();
    },
  };
}

function createBridge(root, req) {
  const { voice = "DE-F", style = "warm" } = req.providerConfig;
  if (!voices.includes(voice) || !styles.includes(style))
    throw new Error("Unknown voice or style");
  if (
    req.audioFormat &&
    (req.audioFormat.encoding !== "pcm16" ||
      req.audioFormat.sampleRateHz !== 24000 ||
      req.audioFormat.channels !== 1)
  ) {
    throw new Error("Talk requires mono PCM16 at 24 kHz");
  }
  if (
    req.autoRespondToAudio === false ||
    !req.onToolCall ||
    !req.tools?.some((tool) => tool.name === consult)
  ) {
    throw new Error(
      "Use gateway-relay with agent-consult and provider-direct routing",
    );
  }
  let pending, playing;
  function interrupt() {
    pending = undefined;
    const previous = playing;
    playing = undefined;
    if (previous) io.write({ action: "stop" });
    req.onClearAudio("barge-in");
    if (previous)
      req.onResponseDone?.({ status: "cancelled", responseId: previous });
  }

  const io = worker(root, req, true, (event) => {
    if (event.event === "start") {
      interrupt();
    } else if (event.event === "partial") {
      req.onTranscript?.("user", event.text, false, { textMode: "snapshot" });
    } else if (event.event === "final" && event.text) {
      req.onTranscript?.("user", event.text, true, { textMode: "snapshot" });
      if (!io.isConnected()) return;
      pending = randomUUID();
      req.onToolCall({
        name: consult,
        callId: pending,
        itemId: pending,
        args: {
          question: event.text,
          responseStyle: "Antworte kurz auf Deutsch zum Vorlesen.",
        },
      });
    } else if (playing && playing === event.turn) {
      if (event.event === "audio") {
        req.onAudio(Buffer.from(event.data, "base64"), { itemId: playing });
      } else {
        const responseId = playing;
        playing = undefined;
        if (event.event === "done")
          req.onResponseDone?.({ status: "completed", responseId });
        else
          req.onResponseDone?.({
            status: "failed",
            responseId,
            message: "Local speech failed",
          });
      }
    }
  });

  return {
    connect: io.connect,
    sendAudio: io.sendAudio,
    isConnected: io.isConnected,
    announcesResponseStart: false,
    supportsToolResultSuppression: true,
    supportsToolResultContinuation: false,
    handlesInputAudioBargeIn: true,
    setMediaTimestamp() {},
    acknowledgeMark() {},
    handleBargeIn: interrupt,
    submitToolResult(callId, result, options) {
      if (
        !io.isConnected() ||
        !pending ||
        callId !== pending ||
        options?.willContinue
      )
        return;
      pending = undefined;
      if (options?.suppressResponse) return;
      const raw =
        typeof result === "string"
          ? result
          : (result?.text ?? result?.result ?? result?.output);
      const text = typeof raw === "string" ? raw.trim().slice(0, 1800) : "";
      if (!text) {
        req.onResponseDone?.({
          status: "failed",
          responseId: callId,
          message: "No spoken reply",
        });
        return;
      }
      playing = callId;
      io.write({ action: "say", turn: callId, text, voice, style });
      req.onTranscript?.("assistant", text, true);
    },
    close() {
      pending = playing = undefined;
      return io.close();
    },
  };
}

export default definePluginEntry({
  id,
  name: "Local Realtime Voice",
  description: "German streaming STT and Talk",
  register(api) {
    // OpenClaw may stage the JS entry in a cache. Resolve from the original
    // package so a linked checkout and an installed archive both work.
    const pkg = api.rootDir ?? resolve(api.source, "..");
    const root = existsSync(resolve(pkg, "runtime/setup-plugin.sh"))
      ? resolve(homedir(), ".local/share/openclaw-local-realtime-voice/0.1.0")
      : resolve(pkg, "..");
    api.registerRealtimeTranscriptionProvider({
      id,
      label: "Vosk Deutsch",
      isConfigured: () => installed(root, false),
      isConfiguredAsync: async () => installed(root, false),
      createSession: (req) => createSession(root, req),
    });
    api.registerRealtimeVoiceProvider({
      id,
      label: "Vosk + Tiny Voca DE",
      voices,
      capabilities: {
        transports: ["gateway-relay"],
        inputAudioFormats: [pcm],
        outputAudioFormats: [pcm],
        supportsBargeIn: true,
        handlesInputAudioBargeIn: true,
        supportsToolCalls: true,
      },
      isConfigured: () => installed(root, true),
      isConfiguredAsync: async () => installed(root, true),
      createBridge: (req) => createBridge(root, req),
    });
  },
});
