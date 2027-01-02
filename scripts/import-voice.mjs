#!/usr/bin/env node
/**
 * Put recorded takes into the site's clip library.
 *
 *   npm run voice:import -- <folder>
 *   npm run voice:import -- --prune
 *
 * gen-voice.mjs records with an API key against api.elevenlabs.io. Where
 * neither is available the takes come through the ElevenLabs connector
 * instead, and this turns them into the same library:
 * public/voice/<persona>/<key>.mp3 and the manifest voice.ts reads.
 *
 * <folder>/takes.json says what each sentence is cut from:
 *   { "persona": "shouq", "voiceId": "…", "model": "eleven_v4",
 *     "takes": { "<the sentence, as `gen-voice --lines` prints it>": "20.mp3",
 *                "<another>": { "file": "b0.mp3", "from": 2.9, "to": 5.1 } } }
 *
 * A file of its own, or a stretch of a longer one: ten sentences read in one
 * go come back with one voice, one level and her own pauses, and a one-word
 * line («تمام!») recorded alone does not. Cut in the quiet between two lines —
 * the sound itself is trimmed here.
 *
 * Matched by sentence, not by key: several places share a best time, so one
 * take serves all of them, and a take for a sentence the site no longer writes
 * is refused rather than filed under a key that has moved on.
 *
 * Clips already in the library are kept unless the folder holds a new take for
 * them, so a second folder can fix one line.
 *
 * --prune records nothing. It drops the clips of sentences the site no longer
 * writes: a corrected area or best time left her saying the old one aloud over
 * the new one in writing (17 of them on 23 December 2026). Until the new
 * sentence is recorded, the phone's own voice says it.
 */
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VOICE_DIR = process.env.WAIN_VOICE_DIR
  ? path.resolve(process.env.WAIN_VOICE_DIR)
  : path.join(root, "public/voice");
const MANIFEST = path.join(VOICE_DIR, "manifest.json");

/** Every sentence the site writes, by persona and key. */
const allLines = JSON.parse(
  execFileSync("node", ["scripts/gen-voice.mjs", "--lines"], { cwd: root, encoding: "utf8" })
);

/** Write the manifest, and delete the files nothing in it plays any more. */
function save(manifest) {
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  const used = new Set(Object.values(manifest.clips));
  for (const persona of Object.keys(manifest.personas)) {
    const folder = path.join(VOICE_DIR, persona);
    if (!existsSync(folder)) continue;
    for (const f of readdirSync(folder)) if (!used.has(`/voice/${persona}/${f}`)) rmSync(path.join(folder, f));
  }
}

if (process.argv[2] === "--prune") {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const old = Object.keys(manifest.clips).filter((id) => {
    const cut = id.indexOf("/");
    return allLines[id.slice(0, cut)]?.[id.slice(cut + 1)] !== manifest.texts?.[id];
  });
  for (const id of old) for (const part of ["clips", "texts", "hashes", "gains"]) delete manifest[part]?.[id];
  save(manifest);
  console.log(`voice:import: ${old.length} clip(s) dropped, ${Object.keys(manifest.clips).length} kept.`);
  for (const id of old) console.log(`  ${id}`);
  process.exit(0);
}

const dir = process.argv[2] && path.resolve(process.argv[2]);
if (!dir || !existsSync(path.join(dir, "takes.json"))) {
  console.error("voice:import <folder> — the folder needs a takes.json (see the header of this script).");
  process.exit(1);
}
const { persona, voiceId, model, takes } = JSON.parse(readFileSync(path.join(dir, "takes.json"), "utf8"));
const lines = allLines[persona];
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

const FORMAT = "mp3_44100_64";
const manifest = existsSync(MANIFEST)
  ? JSON.parse(readFileSync(MANIFEST, "utf8"))
  : { version: 2, model, format: FORMAT, personas: {}, clips: {}, hashes: {}, texts: {} };
// `settings: null` because the connector takes none and reports none: these are
// the voice's own defaults, not gen-voice's RENDITION. Recorded so a later run
// with a key sees a different rendition and re-records, which is the truth.
manifest.personas[persona] = { voiceId, settings: null };

/*
 * The sound: the warmer of two, chosen by the owner by ear on 1 January. It was
 * cleared for a phone in the street until then — a hard lift at 3.4 kHz, the
 * bottom of her voice cut off at 90 Hz and a gate on every pause — and it made
 * her thin and close to a telephone.
 *
 * CLEAN takes the hiss out over the whole file, where it has the pauses to
 * learn the room from, and only then is the sentence cut. A raw take is quiet
 * (-33 LUFS), and turned up it hisses; 12 dB is enough of it, and 18 took some
 * of her breath with it.
 *
 * TRIM leaves 60ms at each end, so the pause between two sentences is voice.ts's
 * and not the file's. The end is found lower than the start: at -45 dB it
 * stopped before the last consonant had finished in 32 of 121 lines («…الكويت»,
 * «…الصبح»), and a phone would have played them clipped.
 *
 * WARM gives her back the body at 190 Hz, takes a little of the box out at 480,
 * keeps the consonants apart with a small lift at 3 kHz and a de-esser over it,
 * and lets the compressor open slowly, so a word still starts like a word.
 */
const CLEAN = "afftdn=nr=12:nf=-66:tn=1";
const edge = (db) => `silenceremove=start_periods=1:start_threshold=${db}dB:start_silence=0.06`;
const TRIM = `${edge(-45)},areverse,${edge(-55)},areverse`;
const WARM =
  "highpass=f=65,equalizer=f=190:t=q:w=0.9:g=3,equalizer=f=480:t=q:w=1.0:g=-1.5," +
  "equalizer=f=3000:t=q:w=0.9:g=1.5,deesser=i=0.3:m=0.5:f=0.45,highshelf=f=9000:g=1," +
  "acompressor=threshold=-32dB:ratio=2:attack=14:release=200";
/** Speech on a phone, in LUFS: loudness as it is heard, not as a meter reads it. */
const LOUDNESS = -16;
/** Quieter than this before levelling and there is no voice in it. */
const NO_VOICE = -60;

const ffmpeg = (...args) => run("ffmpeg", ["-y", "-hide_banner", "-nostats", ...args], { maxBuffer: 1 << 26 });
const tmp = mkdtempSync(path.join(os.tmpdir(), "wain-voice-"));

/** One sentence, cut, cleaned and level: the file it became, and how it came. */
async function finish(take, n) {
  const { file, from, to } = typeof take === "string" ? { file: take } : take;
  const cut = from === undefined ? "" : `,atrim=${from}:${to},asetpts=PTS-STARTPTS`;
  const wav = path.join(tmp, `${n}.wav`);
  const mp3 = path.join(tmp, `${n}.mp3`);
  await ffmpeg("-i", path.join(dir, file), "-af", `${CLEAN}${cut},${TRIM},${WARM}`, "-ac", "1", "-ar", "44100", wav);
  const { stderr } = await ffmpeg("-i", wav, "-af", "loudnorm=print_format=json", "-f", "null", "-");
  const loud = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(stderr)?.[1]);
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]);
  const seconds = Number(stdout);
  if (!Number.isFinite(loud) || loud < NO_VOICE || !(seconds > 0.2)) return { mp3, seconds, loud, silent: true };
  // The limiter holds one loud syllable, so the rest has room to be turned up.
  const level =
    `volume=${(LOUDNESS - loud).toFixed(2)}dB,alimiter=limit=0.85:level=0:attack=3:release=60,` +
    `afade=t=in:d=0.03,afade=t=out:st=${(seconds - 0.05).toFixed(3)}:d=0.05`;
  await ffmpeg("-i", wav, "-af", level, "-ac", "1", "-ar", "44100", "-b:a", "64k",
    "-map_metadata", "-1", "-id3v2_version", "0", mp3);
  return { mp3, seconds, loud };
}

try {
  // Four at a time: each is a second of one processor, and there are 210.
  const texts = [...new Set(Object.values(lines))].filter((t) => takes[t]);
  const done = {};
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < texts.length) {
      const n = next++;
      done[texts[n]] = await finish(takes[texts[n]], n);
    }
  }));
  const silent = texts.filter((t) => done[t].silent);
  if (silent.length) {
    console.error(`voice:import: ${silent.length} take(s) hold no voice — record them again:`);
    for (const t of silent) console.error(`  ${JSON.stringify(takes[t])} — ${t}`);
    process.exitCode = 1;
  } else {
    mkdirSync(path.join(VOICE_DIR, persona), { recursive: true });
    let n = 0;
    // One file per sentence. Seven places share three best times, and each had
    // its own copy of the same recording.
    const fileOf = {};
    for (const [key, text] of Object.entries(lines)) {
      if (!done[text]) continue;
      if (!fileOf[text]) {
        // The name carries the words: a browser keeps an mp3 for a week under
        // the same name, so a sentence recorded again under its old name would
        // play the old words under the new ones in writing.
        const name = `${key}-${createHash("sha256").update(text).digest("hex").slice(0, 6)}.mp3`;
        fileOf[text] = `/voice/${persona}/${name}`;
        writeFileSync(path.join(VOICE_DIR, persona, name), readFileSync(done[text].mp3));
      }
      const id = `${persona}/${key}`;
      manifest.clips[id] = fileOf[text];
      manifest.texts[id] = text;
      manifest.hashes[id] = createHash("sha256")
        .update(JSON.stringify({ text, voiceId, model, format: FORMAT, settings: null }), "utf8")
        .digest("hex")
        .slice(0, 16);
      n++;
    }
    // No playback volumes: every file is already at one loudness. voice:levels
    // can only turn clips down, to the quietest of them, by a cruder measure.
    delete manifest.gains;
    save(manifest);
    const missing = Object.keys(lines).filter((k) => !manifest.clips[`${persona}/${k}`]);
    const secs = texts.reduce((s, t) => s + done[t].seconds, 0);
    console.log(
      `voice:import: ${n} clip(s) written (${texts.length} sentences, ${Math.round(secs)}s of speech), ` +
        `${Object.keys(manifest.clips).length} in the library` +
        (missing.length ? `, ${missing.length} still to record: ${missing.slice(0, 4).join(", ")}…` : ".")
    );
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
