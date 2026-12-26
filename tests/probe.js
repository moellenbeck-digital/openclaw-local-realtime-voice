import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
export function probe() {
  const wav = readFileSync(".local/plugin-probe.wav");
  assert.equal(
    createHash("sha256").update(wav).digest("hex"),
    "349b81c924636c398ff4cca04bf4561f96b200af8fb90cb498f5a0b5986e4180",
  );
  const offset = wav.indexOf("data") + 8;
  const audio = Buffer.alloc(48000 * 6);
  for (let i = 0; i < 122400; i++) {
    const sample = Math.max(-1, Math.min(1, wav.readFloatLE(offset + i * 4)));
    audio.writeInt16LE(Math.round(sample * 32767), i * 2);
  }
  return audio;
}

export function checkText(text) {
  assert.match(text, /update.*meeting.*feedback/i);
}
