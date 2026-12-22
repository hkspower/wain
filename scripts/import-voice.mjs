#!/usr/bin/env node
/**
 * Put recorded takes into the site's clip library.
 *
 *   npm run voice:import -- <folder>
 *
 * gen-voice.mjs records with an API key against api.elevenlabs.io. Where
 * neither is available the takes come through the ElevenLabs connector
 * instead, one download per sentence, and this turns them into the same
 * library: public/voice/<persona>/<key>.mp3 and the manifest voice.ts reads.
 *
 * <folder>/takes.json says what each file is:
 *   { "persona": "shouq", "voiceId": "…", "model": "eleven_v4",
 *     "takes": { "<the sentence, as `gen-voice --lines` prints it>": "20.mp3" } }
 *
 * Matched by sentence, not by key: several places share a best time, so one
 * take serves all of them, and a take for a sentence the site no longer writes
 * is refused rather than filed under a key that has moved on.
 *
 * Clips already in the library are kept unless the folder holds a new take for
 * them, so a second folder can fix one line.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measureClips, SILENCE_PEAK_DB } from "./lib/clip-levels.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.argv[2] && path.resolve(process.argv[2]);
if (!dir || !existsSync(path.join(dir, "takes.json"))) {
  console.error("voice:import <folder> — the folder needs a takes.json (see the header of this script).");
  process.exit(1);
}
const { persona, voiceId, model, takes } = JSON.parse(readFileSync(path.join(dir, "takes.json"), "utf8"));
const lines = JSON.parse(
  execFileSync("node", ["scripts/gen-voice.mjs", "--lines"], { cwd: root, encoding: "utf8" })
)[persona];
if (!lines) {
  console.error(`voice:import: no persona «${persona}».`);
  process.exit(1);
}

const written = new Set(Object.values(lines));
const strangers = Object.keys(takes).filter((t) => !written.has(t));
if (strangers.length) {
  console.error(`voice:import: ${strangers.length} take(s) are for a sentence the site does not say:`);
  for (const t of strangers.slice(0, 5)) console.error(`  ${t}`);
  process.exit(1);
}

const VOICE_DIR = process.env.WAIN_VOICE_DIR
  ? path.resolve(process.env.WAIN_VOICE_DIR)
  : path.join(root, "public/voice");
const MANIFEST = path.join(VOICE_DIR, "manifest.json");
const FORMAT = "mp3_44100_64";
const manifest = existsSync(MANIFEST)
  ? JSON.parse(readFileSync(MANIFEST, "utf8"))
  : { version: 2, model, format: FORMAT, personas: {}, clips: {}, hashes: {}, texts: {} };
// `settings: null` because the connector takes none and reports none: these are
// the voice's own defaults, not gen-voice's RENDITION. Recorded so a later run
// with a key sees a different rendition and re-records, which is the truth.
manifest.personas[persona] = { voiceId, settings: null };

mkdirSync(path.join(VOICE_DIR, persona), { recursive: true });
/* Sentences are played one after another with voice.ts's own pause between
   them, so silence baked into a file is added to that pause. Trimmed at both
   ends, leaving a tenth of a second so no first consonant is clipped. */
const EDGE = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1";
/* Every take is its own request and comes back at its own level — two sample
   greetings were 8.8 dB apart, and voice:levels can only turn a clip down, by
   3 dB at most. These files are re-encoded here anyway, so each is brought to
   one level first. A quiet take with one loud syllable has no
   room to be turned up, so a limiter holds that syllable at -1 dBFS. */
const heard = (await measureClips(
  Object.entries(takes).map(([key, file]) => ({ key, file: path.join(dir, file) }))
));
const bad = heard.filter((r) => r.broken || r.peak < SILENCE_PEAK_DB);
if (bad.length) {
  console.error(`voice:import: ${bad.length} take(s) hold no voice — record them again:`);
  for (const r of bad) console.error(`  ${takes[r.key]} — ${r.key}`);
  process.exit(1);
}
const rms = heard.map((r) => r.rms).sort((a, b) => a - b);
// Never quieter than -18 dBFS: Maryam's first sample sat at -26, which a phone
// speaker in a street loses.
const middle = Math.max(-18, rms[Math.floor(rms.length / 2)]);
const boost = Object.fromEntries(heard.map((r) => [r.key, middle - r.rms]));
let n = 0;
for (const [key, text] of Object.entries(lines)) {
  const take = takes[text];
  if (!take) continue;
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-i", path.join(dir, take),
    "-af", `${EDGE},areverse,${EDGE},areverse,volume=${boost[text].toFixed(2)}dB,alimiter=limit=0.89:level=0`,
    "-ac", "1", "-ar", "44100", "-b:a", "64k",
    "-map_metadata", "-1", "-id3v2_version", "0",
    path.join(VOICE_DIR, persona, `${key}.mp3`),
  ]);
  const id = `${persona}/${key}`;
  manifest.clips[id] = `/voice/${persona}/${key}.mp3`;
  manifest.texts[id] = text;
  manifest.hashes[id] = createHash("sha256")
    .update(JSON.stringify({ text, voiceId, model, format: FORMAT, settings: null }), "utf8")
    .digest("hex")
    .slice(0, 16);
  n++;
}
// Levels are measured against the whole set, so old ones are wrong the moment
// a clip changes. voice:levels writes the new ones.
delete manifest.gains;
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
const missing = Object.keys(lines).filter((k) => !manifest.clips[`${persona}/${k}`]);
console.log(
  `voice:import: ${n} clip(s) written, ${Object.keys(manifest.clips).length} in the library` +
    (missing.length ? `, ${missing.length} still to record: ${missing.slice(0, 4).join(", ")}…` : ".")
);

execFileSync("node", ["scripts/gen-voice-levels.mjs"], {
  cwd: root, stdio: "inherit", env: { ...process.env, WAIN_VOICE_MANIFEST: MANIFEST },
});
