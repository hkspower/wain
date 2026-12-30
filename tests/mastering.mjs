// The master bus's arithmetic, without a browser.
//
//   npm run test:mastering
//
//   makeup    the compressor's own hidden gain is what the spec says, so its
//             inverse puts the level back
//   ceiling   untouched below the knee, never past the top, and no step in it
//   levels    the limits are the ones the mix was mastered to
import { MASTER, SPEECH, ceilingCurve, compressorMakeup } from "../src/game/mastering.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const db = (x) => 20 * Math.log10(x);

// Measured in Chromium on a steady tone: -6 dB at 20:1 lifts by 3.42 dB, -26 at 3:1 by 10.40.
for (const [th, r, want] of [[-6, 20, 3.42], [-26, 3, 10.4]]) {
  const got = db(compressorMakeup(th, r));
  console.log(`makeup    ${th} dB at ${r}:1 lifts ${got.toFixed(2)} dB  ${check(Math.abs(got - want) < 0.02, `makeup for ${th}/${r} is ${got}, measured ${want}`)}`);
}

const c = ceilingCurve(), n = c.length, at = (x) => c[Math.round(((x + 1) / 2) * (n - 1))];
let worst = 0, back = 0, top = 0;
for (let i = 1; i < n; i++) { worst = Math.max(worst, c[i] - c[i - 1]); if (c[i] < c[i - 1]) back++; top = Math.max(top, Math.abs(c[i])); }
console.log(`ceiling   0.5 in, ${at(0.5).toFixed(4)} out; full scale in, ${db(at(1)).toFixed(2)} dBFS out`);
check(at(0) === 0, "silence is not silent");
check(Math.abs(at(0.5) - 0.5) < 1e-3 && Math.abs(at(-0.5) + 0.5) < 1e-3, "the ceiling bends a level it should pass");
check(top <= MASTER.top && db(MASTER.top) <= -1.1, `the ceiling reaches ${db(top)} dBFS`);
check(back === 0 && worst < 2.5 / (n - 1), "the ceiling has a step or folds back");
check(MASTER.limit < db(MASTER.top), "the limiter starts after the ceiling");
check(MASTER.lowCut >= 20 && MASTER.lowCut <= 35, "the high-pass is not a sub-sonic one");
check(SPEECH.ratio > 1 && SPEECH.threshold < -12, "speech is not evened out");

console.log(fail.length ? `\nFAILURES:\n - ${fail.join("\n - ")}` : "\nmaster bus ok");
process.exit(fail.length ? 1 : 0);
