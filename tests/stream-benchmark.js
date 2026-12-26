import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import plugin from "../plugin/index.js";
import { probe, checkText } from "./probe.js";

const silenceDurationMs = Number(process.argv[2] ?? 288);
const audio = probe();
let provider;
plugin.register({
  rootDir: fileURLToPath(new URL("../plugin/", import.meta.url)),
  registerRealtimeVoiceProvider() {},
  registerRealtimeTranscriptionProvider(p) {
    provider = p;
  },
});

const turns = [];
let started,
  partial,
  errors = [],
  finals = [];
const session = provider.createSession({
  providerConfig: { encoding: "pcm16", sampleRate: 24000, silenceDurationMs },
  onPartial() {
    partial ??= performance.now() - started;
  },
  onTranscript(text) {
    finals.push({ text, fromClipEndMs: performance.now() - started - 5100 });
  },
  onError(error) {
    errors.push(error);
  },
});
try {
  await session.connect();
  for (let run = 0; run < 5; run++) {
    partial = undefined;
    finals = [];
    started = performance.now();
    for (let i = 0; i < audio.length; i += 960) {
      await sleep(Math.max(0, started + (i + 960) / 48 - performance.now()));
      session.sendAudio(audio.subarray(i, i + 960));
    }
    await sleep(100);
    assert.deepEqual(errors, []);
    assert.equal(
      finals.length,
      1,
      "Expected exactly one completed phrase within 1 s of the clip end",
    );
    checkText(finals[0].text);
    assert.ok(partial < 5100);
    turns.push({
      firstPartialMs: Math.round(partial),
      fromClipEndMs: Math.round(finals[0].fromClipEndMs),
      text: finals[0].text,
    });
  }
  console.log(
    JSON.stringify(
      {
        silenceDurationMs,
        medianMs: turns.map((t) => t.fromClipEndMs).sort((a, b) => a - b)[2],
        turns,
      },
      null,
      2,
    ),
  );
} finally {
  session.close();
}
