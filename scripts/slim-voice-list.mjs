#!/usr/bin/env node
/**
 * Ship what the page reads of her list of recordings, and no more:
 * out/voice/manifest.json with the files, and their volumes when it has any.
 *   node scripts/slim-voice-list.mjs [<manifest.json>]
 *
 * The repository's copy also holds every sentence and a hash of how it was
 * recorded, which voice:import and audit:voice need and voice.ts never looks
 * at. With 216 recordings that is 50 KB for a phone to fetch before she can say
 * a word, 14 of it used.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = process.argv[2] ?? join(ROOT, "out", "voice", "manifest.json");

const whole = readFileSync(FILE, "utf8");
const { version, clips, gains } = JSON.parse(whole);
if (!clips || typeof clips !== "object") {
  console.error(`slim-voice-list: ${FILE} names no recordings.`);
  process.exit(1);
}
const slim = JSON.stringify({ version, clips, ...(gains ? { gains } : {}) });
writeFileSync(FILE, slim);
const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
console.log(`▸ her recordings: ${Object.keys(clips).length} named in ${kb(slim)}, of ${kb(whole)} in the repository`);
