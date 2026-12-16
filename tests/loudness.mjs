// Every shipped sound is measured, and the gain the game applies to it
// does what it says.
//
//   npm run test:loudness      (no browser, no dev server, no ffmpeg)
//
// Two halves. First the law, on made-up entries, so it says what the
// game does to ANY file: a hot file is cut to its class's target, a quiet
// one is boosted to it only as far as its true-peak headroom allows, a
// file already at the ceiling is never boosted, and a file with no
// measurement is left alone. Then the shipped numbers in
// public/audio/loudness.json, run through the same law: every file is
// there, and after its gain each lands within a LU of its target or is
// held short of it for a reason the test names (the clamp, or the peak).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  TARGETS, TP_CEILING, MIN_GAIN, MAX_GAIN, normGain, classOf,
} from "../src/game/loudness.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok  " : "FAIL"; };
const db = (g) => 20 * Math.log10(g);
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

console.log("the law");
{
  // Hot music comes down to its target.
  const g = normGain({ lufs: -12, tp: 0.2 }, "music");
  console.log(`${check(near(db(g), -6, 0.01), `a -12 LUFS music bed got ${db(g).toFixed(2)} dB, not -6`)} hot music     -12 -> ${TARGETS.music} LUFS, ${db(g).toFixed(2)} dB`);
}
{
  // A quiet voice with headroom is boosted to target.
  const g = normGain({ lufs: -20, tp: -8 }, "voice");
  console.log(`${check(near(db(g), 4, 0.01), `a -20 LUFS voice with room got ${db(g).toFixed(2)} dB, not +4`)} quiet voice   -20 -> ${TARGETS.voice} LUFS, ${db(g).toFixed(2)} dB`);
}
{
  // The same loudness with the peak at the ceiling is not boosted.
  const g = normGain({ lufs: -20, tp: TP_CEILING }, "voice");
  console.log(`${check(g === 1, `a voice already at ${TP_CEILING} dBTP was boosted by ${db(g).toFixed(2)} dB`)} no headroom   peak at ${TP_CEILING} dBTP -> no boost`);
}
{
  // A boost stops where the peak reaches the ceiling.
  const g = normGain({ lufs: -26, tp: -4 }, "voice");
  console.log(`${check(near(db(g), 3, 0.01), `a boost with 3 dB of room got ${db(g).toFixed(2)} dB`)} peak-limited  wanted +10, room for +3 -> ${db(g).toFixed(2)} dB`);
}
{
  // The recorded effects are peak-trimmed to -1 before the gain: an over
  // is not extra headroom, and a measured peak below the ceiling is.
  const hot = normGain({ lufs: -25, tp: 2 }, "sfx");
  const lo = normGain({ lufs: -25, tp: -7 }, "sfx");
  console.log(`${check(hot === 1, `an effect measured over 0 dBFS was boosted by ${db(hot).toFixed(2)} dB`)} sfx over 0     measured +2 dBTP -> trimmed to ${TP_CEILING}, no boost`);
  console.log(`${check(near(db(lo), 5, 0.01), `a quiet effect with room got ${db(lo).toFixed(2)} dB`)} sfx with room  -25 LUFS, -7 dBTP -> ${db(lo).toFixed(2)} dB`);
}
{
  // The clamp, both ways.
  const cut = normGain({ lufs: 0, tp: -30 }, "music");
  const up = normGain({ lufs: -60, tp: -80 }, "voice");
  console.log(`${check(cut === MIN_GAIN, `a 0 LUFS file was cut by ${db(cut).toFixed(1)} dB, not clamped to ${db(MIN_GAIN).toFixed(1)}`)} clamp down    ${db(cut).toFixed(1)} dB`);
  console.log(`${check(up === MAX_GAIN, `a -60 LUFS file was boosted by ${db(up).toFixed(1)} dB, not clamped to ${db(MAX_GAIN).toFixed(1)}`)} clamp up      ${db(up).toFixed(1)} dB`);
}
{
  // Nothing measured, nothing changed.
  const a = normGain(undefined, "music");
  const b = normGain({ lufs: null, tp: null }, "sfx");
  const c = normGain({ lufs: NaN, tp: 0 }, "voice");
  console.log(`${check(a === 1 && b === 1 && c === 1, `unmeasured files got gains ${a}, ${b}, ${c}`)} unmeasured    gain 1`);
}
{
  const want = { "music/cruise.mp3": "music", "sfx/impact.mp3": "sfx", "sfx/skid-loop.mp3": "bed", "voices/x.mp3": "voice", "radio/x.mp3": null };
  const bad = Object.entries(want).filter(([k, v]) => classOf(k) !== v);
  console.log(`${check(!bad.length, `classOf wrong for ${bad.map(([k]) => k)}`)} classOf       music / sfx / bed / voice / none`);
}

console.log("\nthe shipped files");
const table = JSON.parse(readFileSync("public/audio/loudness.json", "utf8")).files;
{
  // Every file on disk is measured and unchanged: the tool's own check.
  const r = spawnSync("node", ["tools/audio/loudness.mjs", "--check"], { encoding: "utf8" });
  console.log(`${check(r.status === 0, `loudness.json is out of date:\n${r.stdout}`)} measured      ${r.stdout.trim().split("\n").pop()}`);
}
const rows = [];
for (const [key, e] of Object.entries(table)) {
  const cls = classOf(key);
  const g = normGain(e, cls);
  const lufs = e.lufs + db(g);
  // After conditioning, effects peak no higher than the ceiling.
  const peak0 = cls === "sfx" || cls === "bed" ? Math.min(e.tp, TP_CEILING) : e.tp;
  const peak = peak0 + db(g);
  const off = lufs - TARGETS[cls];
  let why = "";
  if (Math.abs(off) > 1) {
    if (g === MAX_GAIN || g === MIN_GAIN) why = "clamped";
    else if (g > 1 && near(peak, TP_CEILING, 0.05)) why = "peak";
    else if (g === 1 && peak0 >= TP_CEILING) why = "no headroom";
  }
  rows.push({ key, cls, g, lufs, peak, off, why });
  const within = Math.abs(off) <= 1 || why !== "";
  check(within, `${key} lands at ${lufs.toFixed(1)} LUFS, ${off.toFixed(1)} from its ${TARGETS[cls]} target, and nothing limits it`);
  // A boosted file never leaves the ceiling behind.
  if (g > 1) check(peak <= TP_CEILING + 0.05, `${key} was boosted past ${TP_CEILING} dBTP, to ${peak.toFixed(2)}`);
}
console.log("file".padEnd(40), "class".padEnd(6), "gain".padStart(7), "-> LUFS".padStart(8), "peak".padStart(7), " ");
for (const r of rows) {
  console.log(r.key.padEnd(40), r.cls.padEnd(6), `${db(r.g) >= 0 ? "+" : ""}${db(r.g).toFixed(1)} dB`.padStart(9), r.lufs.toFixed(1).padStart(8), r.peak.toFixed(1).padStart(7), r.why ? `(${r.why})` : "");
}
{
  // The point of it: the spread inside each class closes.
  for (const cls of ["voice", "sfx"]) {
    const all = rows.filter((r) => r.cls === cls);
    const before = Object.entries(table).filter(([k]) => classOf(k) === cls).map(([, e]) => e.lufs);
    const spread = (xs) => Math.max(...xs) - Math.min(...xs);
    const b = spread(before), a = spread(all.map((r) => r.lufs));
    console.log(`${check(a < b, `${cls} spread did not close: ${b.toFixed(1)} -> ${a.toFixed(1)} LU`)} ${cls} spread   ${b.toFixed(1)} LU -> ${a.toFixed(1)} LU`);
  }
}

if (fail.length) {
  console.log(`\n${fail.length} failure(s):`);
  for (const f of fail) console.log("  - " + f);
  process.exit(1);
}
console.log("\nall loudness checks pass");
