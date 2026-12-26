import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const dest = join(repo, "dist");
const staging = mkdtempSync(join(tmpdir(), "openclaw-voice-pack-"));
const files = {
  "plugin/": [
    "package.json",
    "openclaw.plugin.json",
    "index.js",
    "worker.js",
    "README.md",
  ],
  "": ["LICENSE", "THIRD_PARTY.md"],
  "runtime/": [
    "voice_worker.py",
    "engine.py",
    "setup.sh",
    "setup-plugin.sh",
    "requirements.txt",
  ],
};
try {
  mkdirSync(dest, { recursive: true });
  mkdirSync(join(staging, "runtime"));
  const expected = [];
  for (const [prefix, paths] of Object.entries(files)) {
    for (const name of paths) {
      const file = prefix === "plugin/" ? name : prefix + name;
      expected.push(file);
      copyFileSync(
        join(repo, prefix === "plugin/" ? "plugin" : "", name),
        join(staging, file),
      );
    }
  }
  const [packed] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", dest],
      { cwd: staging, encoding: "utf8" },
    ),
  );
  const actual = packed.files.map((f) => f.path).sort();
  if (actual.join("\n") !== expected.sort().join("\n"))
    throw new Error("Unexpected archive contents");
  const path = join(dest, packed.filename);
  const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
  writeFileSync(path + ".sha256", digest + "  " + packed.filename + "\n");
  console.log(path);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
