#!/usr/bin/env node
// Measure every shipped sound once, so the game can level them at load.
//
//   npm run audio:loudness            measure and write public/audio/loudness.json
//   npm run audio:loudness -- --check fail if a file is missing from it or
//                                     has changed since it was measured
//
// Why a file of numbers and not a re-encode. The music, the effects and
// the rival voice lines come out of ElevenLabs at whatever level the
// model chose: measured here, the music is -12.9 and -11.7 LUFS with true
// peaks above 0 dBFS, the six effects span -31 to -6 LUFS, and the 27
// voice lines span -28 to -13. Re-encoding the MP3s to fix that would add
// a lossy generation and replace kept files. The engine decodes to float,
// where a gain costs nothing, so it needs only the numbers: this file
// writes them, src/game/loudness.ts turns them into a gain per file, and
// the three loaders apply it.
//
// Each entry carries the SHA-1 of the file it was measured from. That is
// what --check compares, and it needs no ffmpeg, so it can run anywhere a
// new render might be committed: a file nobody measured cannot ship.
//
// Measurement is EBU R128 (ffmpeg's ebur128 filter): integrated loudness
// in LUFS and the true peak in dBFS. Silence has no loudness, so such a
// file is recorded with lufs null and the game leaves its gain at 1.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "public/audio/loudness.json");
// Keys in loudness.json are relative to public/audio, so they read
// "music/cruise.mp3" whichever folder the audio sits in.
const DIRS = ["music", "sfx", "voices"];
const CHECK = process.argv.includes("--check");

const sha1 = (path) => createHash("sha1").update(readFileSync(path)).digest("hex");

const files = [];
for (const d of DIRS) {
  const dir = join(ROOT, "public/audio", d);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).sort()) if (f.endsWith(".mp3")) files.push(`${d}/${f}`);
}

const read = () => {
  try {
    return JSON.parse(readFileSync(OUT, "utf8")).files ?? {};
  } catch {
    return {};
  }
};

if (CHECK) {
  const have = read();
  const problems = [];
  for (const f of files) {
    const e = have[f];
    if (!e) problems.push(`${f} has no loudness entry — run npm run audio:loudness`);
    else if (e.sha1 !== sha1(join(ROOT, "public/audio", f))) problems.push(`${f} changed since it was measured — run npm run audio:loudness`);
  }
  for (const f of Object.keys(have)) if (!files.includes(f)) problems.push(`${f} is in loudness.json but not on disk`);
  if (problems.length) {
    console.log(`${problems.length} problem(s):\n`);
    for (const p of problems) console.log(`  ${p}`);
    process.exit(1);
  }
  console.log(`${files.length} files, every one measured and unchanged.`);
  process.exit(0);
}

const num = (s) => (s === undefined || /inf/i.test(s) ? null : Number(s));

function measure(rel) {
  const path = join(ROOT, "public/audio", rel);
  const r = spawnSync(
    "ffmpeg",
    ["-nostats", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (r.error) {
    console.error(`cannot run ffmpeg: ${r.error.message}`);
    process.exit(2);
  }
  // ffmpeg prints a running log and then one Summary block; only the
  // summary is the whole-file figure.
  const log = r.stderr;
  const s = log.slice(log.lastIndexOf("Summary:"));
  const i = s.match(/\bI:\s+(-?[\d.]+|-?inf)\s+LUFS/);
  const lra = s.match(/\bLRA:\s+([\d.]+|-?inf)\s+LU\b/);
  const tp = s.match(/True peak:\s+Peak:\s+(-?[\d.]+|-?inf)\s+dBFS/);
  if (!i || !tp) {
    console.error(`could not read a loudness summary for ${rel}`);
    process.exit(2);
  }
  return {
    lufs: num(i[1]),
    tp: num(tp[1]),
    lra: lra ? num(lra[1]) : null,
    sha1: sha1(path),
  };
}

const out = {};
for (const f of files) {
  out[f] = measure(f);
  const e = out[f];
  console.log(`${f.padEnd(42)} ${String(e.lufs).padStart(6)} LUFS  true peak ${String(e.tp).padStart(6)} dBFS  LRA ${e.lra}`);
}
const body = {
  note: "Written by tools/audio/loudness.mjs. EBU R128 integrated loudness (LUFS) and true peak (dBFS) of each shipped file, and the SHA-1 it was measured from. Read by src/game/loudness.ts.",
  files: out,
};
writeFileSync(OUT, JSON.stringify(body, null, 1) + "\n");
console.log(`\nwrote ${files.length} entries to public/audio/loudness.json`);
