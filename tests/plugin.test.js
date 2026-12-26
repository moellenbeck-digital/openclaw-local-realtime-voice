import assert from "node:assert/strict";
import { probe, checkText } from "./probe.js";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { createRealtimeVoiceBridgeSession } from "openclaw/plugin-sdk/realtime-voice";
import {
  REALTIME_VOICE_AUDIO_FORMAT_PCM16_24KHZ as pcm,
  REALTIME_VOICE_AGENT_CONSULT_TOOL_NAME as consult,
  pcmToMulaw,
  resamplePcm,
} from "openclaw/plugin-sdk/realtime-voice-provider";
import plugin from "../plugin/index.js";

let stt, talk;
plugin.register({
  rootDir: fileURLToPath(new URL("../plugin/", import.meta.url)),
  registerRealtimeTranscriptionProvider(provider) {
    stt = provider;
  },
  registerRealtimeVoiceProvider(provider) {
    talk = provider;
  },
});

test("single plugin, two provider contracts and explicit audio formats", () => {
  assert.equal(stt.id, plugin.id);
  assert.equal(talk.id, plugin.id);
  assert.throws(
    () => stt.createSession({ providerConfig: { encoding: "bad" } }),
    /mono/,
  );
  assert.throws(
    () => talk.createBridge({ providerConfig: {}, tools: [] }),
    /agent-consult/,
  );
});

test("revoked authority prevents startup and finalization", async () => {
  let revoked = true,
    errors = 0,
    transcripts = 0;
  const closed = Promise.withResolvers();
  const config = {
    providerConfig: { encoding: "pcm16", sampleRate: 24000 },
    assertCurrent() {
      if (revoked) throw new Error("revoked");
    },
    onTranscript() {
      transcripts++;
    },
    onError() {
      errors++;
    },
  };
  await assert.rejects(stt.createSession(config).connect(), /revoked/);
  revoked = false;
  const stream = stt.createSession({ ...config, onClose: closed.resolve });
  await stream.connect();
  stream.sendAudio(probe().subarray(0, 48000));
  revoked = true;
  stream.close();
  await closed.promise;
  assert.equal(errors, 2);
  assert.equal(transcripts, 0);
});

test(
  "close flushes an unfinished phrase exactly once",
  { timeout: 15000 },
  async () => {
    const closed = Promise.withResolvers();
    const texts = [],
      errors = [];
    const stream = stt.createSession({
      providerConfig: { encoding: "pcm16", sampleRate: 24000 },
      onTranscript: (text) => texts.push(text),
      onClose: closed.resolve,
      onError: (error) => errors.push(error),
    });
    await stream.connect();
    const audio = probe().subarray(0, 48000 * 5);
    for (let i = 0; i < audio.length; i += 746)
      stream.sendAudio(audio.subarray(i, i + 746));
    stream.close();
    stream.close();
    await closed.promise;
    assert.deepEqual(errors, []);
    assert.equal(texts.length, 1);
    checkText(texts[0]);
  },
);

test(
  "telephone input at 8 kHz, with no transcript on silence",
  { timeout: 15000 },
  async () => {
    const closed = Promise.withResolvers();
    const texts = [],
      errors = [];
    const stream = stt.createSession({
      providerConfig: {},
      onTranscript: (text) => texts.push(text),
      onClose: closed.resolve,
      onError: (error) => errors.push(error),
    });
    const audio = pcmToMulaw(resamplePcm(probe(), 24000, 8000));
    await stream.connect();
    stream.sendAudio(Buffer.alloc(8000, 0xff));
    for (let i = 0; i < audio.length; i += 160)
      stream.sendAudio(audio.subarray(i, i + 160));
    stream.close();
    await closed.promise;
    assert.deepEqual(errors, []);
    assert.equal(texts.length, 1);
    assert.match(texts[0], /vierzehn uhr/);
  },
);

test(
  "OpenClaw Talk streams German, consults once, speaks and interrupts",
  { timeout: 30000 },
  async (t) => {
    const audio = probe(),
      calls = [],
      finals = [],
      errors = [],
      audioOut = [];
    let started,
      firstPartial,
      final,
      afterClear,
      cancelled = false;
    const packet = Promise.withResolvers();
    const session = createRealtimeVoiceBridgeSession({
      provider: talk,
      capabilities: talk.capabilities,
      providerConfig: { voice: "DE-M", style: "warm" },
      audioFormat: pcm,
      tools: [
        { type: "function", name: consult, parameters: { type: "object" } },
      ],
      audioSink: {
        sendAudio(frame) {
          audioOut.push(frame);
          if (frame.some((byte) => byte !== 0)) packet.resolve();
        },
        clearAudio() {
          afterClear = audioOut.length;
        },
      },
      onTranscript(role, text, isFinal) {
        if (role !== "user") return;
        if (isFinal) {
          final = performance.now();
          finals.push(text);
        } else firstPartial ??= performance.now();
      },
      onToolCall(call, active) {
        calls.push(call);
        active.submitToolResult(call.callId, {
          result: "Das Update kommt nach dem Meeting um vierzehn Uhr dreißig.",
        });
      },
      onResponseDone(event) {
        cancelled = event.status === "cancelled";
      },
      onError(error) {
        errors.push(error);
        packet.reject(error);
      },
    });
    t.after(() => session.close());
    await session.connect();
    started = performance.now();
    for (let i = 0; i < audio.length; i += 960) {
      await sleep(Math.max(0, started + (i + 960) / 48 - performance.now()));
      session.sendAudio(audio.subarray(i, i + 960));
      if (final) break;
    }
    await packet.promise;
    assert.equal(finals.length, 1);
    checkText(finals[0]);
    assert.ok(firstPartial < started + 5100);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, consult);
    assert.equal(calls[0].args.question, finals[0]);
    t.diagnostic(
      JSON.stringify({
        firstPartialMs: Math.round(firstPartial - started),
        finalFromClipBoundaryMs: Math.round(final - started - 5100),
        text: finals[0],
      }),
    );
    for (let i = 0; i < 48000; i += 960)
      session.sendAudio(audio.subarray(i, i + 960));
    await sleep(350);
    assert.ok(cancelled);
    assert.ok(afterClear > 0);
    session.submitToolResult(calls[0].callId, { text: "Verspätet" });
    await sleep(150);
    assert.equal(audioOut.length, afterClear);
    assert.deepEqual(errors, []);
  },
);
