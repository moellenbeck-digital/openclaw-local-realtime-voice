// Fixed offline probe for the actual plugin. No Gateway access or agent credentials.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { REALTIME_VOICE_AGENT_CONSULT_TOOL_NAME as consult } from "openclaw/plugin-sdk/realtime-voice-provider";
import plugin from "../plugin/index.js";
import { probe, checkText } from "./probe.js";

const start = performance.now();
const audio = probe();
let provider;
plugin.register({
  rootDir: resolve("plugin"),
  registerRealtimeVoiceProvider(value) {
    provider = value;
  },
  registerRealtimeTranscriptionProvider() {},
});

const reply = "Das Update kommt nach dem Meeting um vierzehn Uhr dreißig.";
const elapsed = (since) => Math.round(performance.now() - since);
const median = (values) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

async function measure(silenceMs) {
  const beginning = performance.now();
  let turn, failure, disconnected;
  const bridge = provider.createBridge({
    providerConfig: {
      voice: "DE-M",
      style: "warm",
      silenceDurationMs: silenceMs,
    },
    audioFormat: provider.capabilities.inputAudioFormats[0],
    tools: [
      { type: "function", name: consult, parameters: { type: "object" } },
    ],
    onClearAudio() {},
    onTranscript(role, text, final) {
      if (role !== "user") return;
      if (!final) {
        turn.partial ??= performance.now();
        return;
      }
      turn.transcripts.push(text);
      turn.final = performance.now();
    },
    onToolCall(call) {
      turn.calls.push(call);
      turn.submitted = performance.now();
      bridge.submitToolResult(call.callId, { result: reply });
    },
    onAudio(chunk) {
      turn.first ??= performance.now();
      turn.bytes += chunk.length;
      if (!turn.signal) {
        for (let i = 0; i < chunk.length; i += 2) {
          if (Math.abs(chunk.readInt16LE(i)) > 1000) {
            turn.signal = true;
            break;
          }
        }
      }
    },
    onResponseDone(event) {
      turn.outcome = event.status;
    },
    onError(e) {
      failure = e;
    },
    onClose(reason) {
      disconnected = reason;
    },
  });
  const results = [];
  let startupMs;
  try {
    await bridge.connect();
    startupMs = elapsed(beginning);
    for (let pass = 0; pass < 5; pass++) {
      turn = { transcripts: [], calls: [], bytes: 0 };
      let maxLateMs = 0;
      const t0 = performance.now();
      for (let offset = 0; offset < audio.length; offset += 960) {
        const due = t0 + (offset + 960) / 48;
        await sleep(Math.max(0, due - performance.now()));
        if (failure) throw failure;
        maxLateMs = Math.max(maxLateMs, elapsed(due));
        bridge.sendAudio(audio.subarray(offset, offset + 960));
      }
      while (!turn.outcome && !failure && !disconnected && elapsed(t0) < 45000)
        await sleep(20);
      if (failure) throw failure;
      assert.equal(turn.outcome, "completed");
      assert.equal(turn.transcripts.length, 1);
      const [text] = turn.transcripts;
      checkText(text);
      assert.equal(turn.calls.length, 1);
      assert.equal(turn.calls[0].name, consult);
      assert.equal(turn.calls[0].args.question, text);
      assert.ok(
        turn.partial < turn.final && turn.signal && turn.bytes >= 12000,
      );
      results.push({
        partialMs: Math.round(turn.partial - t0),
        sttMs: Math.round(turn.final - t0 - 5100),
        ttsMs: Math.round(turn.first - turn.submitted),
        responseMs: Math.round(turn.first - t0 - 5100),
        maxLateMs,
        nice: /\bnice\b/i.test(text),
      });
    }
  } finally {
    await bridge.close();
  }
  if (failure) throw failure;
  assert.equal(disconnected, "completed");
  const medians = {};
  for (const key of ["partialMs", "sttMs", "ttsMs", "responseMs"])
    medians[key] = median(results.map((r) => r[key]));
  return { silenceMs, startupMs, medians, results };
}

assert.ok(provider.isConfigured({}));
const measurements = [await measure(288), await measure(224)];
let peakBytes = null;
try {
  peakBytes = Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8"));
} catch {}
console.log(
  JSON.stringify({
    schema: 1,
    provider: plugin.id,
    arch: process.arch,
    elapsedMs: elapsed(start),
    peakBytes,
    measurements,
  }),
);
