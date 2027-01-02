/**
 * Is every answer said in her own voice?   npm run test:voice-cover
 *
 * voice.ts plays an answer from recordings or not at all: one sentence with no
 * recording hands the whole of it to the phone's own voice. On 1 January that
 * was three questions in four about a café, an opening hour or what is on, and
 * nothing said so: audit:voice counts the recordings there are, and the browser
 * tests play a made-up library.
 *
 * So this asks the real modules the app's own fixtures, every fact of every
 * place, every kind of café and what is on, in January and in July, and reads
 * the answers against the committed library by voice.ts's rule.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck, makeSection } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

const tmp = mkdtempSync(join(tmpdir(), "wain-voice-cover-"));
let m;
try {
  const entry = join(tmp, "entry.ts");
  writeFileSync(entry, `
export { answerParts, buildClipLines } from "@/lib/voice-lines";
export { places } from "@/lib/places";
export { buildIndex, search } from "@/lib/search";
export { answerOrder } from "@/lib/answer-order";
export { tell } from "@/lib/told";
export { CAFE_TAG_AR } from "@/lib/cafes";
export { TRENDS } from "@/lib/trends";
`);
  const bundle = join(tmp, "bundle.mjs");
  execFileSync("npx", ["-y", "esbuild", entry, "--bundle", "--format=esm", "--platform=node", `--alias:@=${join(ROOT, "src")}`,
    "--log-level=error", `--outfile=${bundle}`], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
  m = await import(pathToFileURL(bundle).href);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const manifest = JSON.parse(readFileSync(join(ROOT, "public/voice/manifest.json"), "utf8"));
const recorded = new Set(Object.keys(manifest.clips).filter((k) => k.startsWith("shouq/")).map((k) => k.slice(6)));
const index = m.buildIndex(m.places);
const bySlug = new Map(m.places.map((p) => [p.slug, p]));

/** What she says to a question, as /search puts it together (WainApp). */
function answer(q, { month, hour, now, first }) {
  const order = m.answerOrder(q, m.search(q, index, 30), index, m.places, { month, hour });
  const told = m.tell(order.wants, m.places, { asked: q, elsewhere: order.special?.kind === "elsewhere", now, first });
  const found = order.hits.filter((h) => h.doc.kind === "place").map((h) => bySlug.get(h.doc.id.replace(/^place:/, ""))).filter(Boolean);
  return m.answerParts(order.hits, found, { month, hour, special: order.special, opener: order.opener, missed: order.missed, told: told?.parts });
}
/** voice.ts, resolveClips: the recording of each sentence, or null for the phone's voice. */
function played(parts) {
  const out = [];
  for (const p of parts) {
    const key = [p.key, p.clip].find((k) => recorded.has(k));
    if (key) out.push(key);
    else if (!p.optional && !p.spare) return null;
  }
  return out.length ? out : null;
}

const fixture = (f) => JSON.parse(readFileSync(join(ROOT, "flutter_app/test/fixtures", `${f}.json`), "utf8"));
const words = (x) => (typeof x === "string" ? x : x.q ?? x.asked ?? x.text ?? x.m ?? "");
const QUESTIONS = {
  "the app's search questions": fixture("search_parity").cases.map(words),
  "what people type": [...fixture("understand_cases").questions, ...fixture("understand_cases").asked].map(words),
  "the questions that are not «where»": fixture("told_parity").asked.map(words),
  "seven facts of every place": m.places.flatMap((p) => ["متى يفتح ", "بكم دخول ", "رقم ", "انستقرام ", "موقع ", "حجز ", "مواقف "].map((w) => w + p.nameAr)),
  "every kind of café, in four areas and in none": Object.values(m.CAFE_TAG_AR).flatMap((t) =>
    ["", " بالسالمية", " بحولي", " بالجهراء", " بالفحيحيل"].map((a) => `${/قهوة|محمصة|ماتشا/.test(t) ? "" : "كافيه "}${t}${a}`)),
  "what is on": ["شنو صاير بالكويت", "شنو الترند", "فعاليات هالويكند", "معارض الحين", "مباريات اليوم", "فعاليات للعيال"],
};
const WHEN = [
  ["a winter evening", { month: 0, hour: 20, now: new Date("2027-01-02T17:00:00Z") }],
  ["a summer noon", { month: 6, hour: 13, now: new Date("2026-07-02T10:00:00Z") }],
];

// No answer is left to the phone's voice.
for (const [what, list] of Object.entries(QUESTIONS)) await section(what, async () => {
  const asked = [...new Set(list.filter(Boolean))];
  for (const [when, clock] of WHEN) {
    const robot = asked.filter((q) => !played(answer(q, clock)));
    ok(`${what}, on ${when}: ${asked.length} answered in her voice`, asked.length > 4 && !robot.length, `${robot.length} are not, e.g. ${robot.slice(0, 3).join(" · ")}`);
  }
});

await section("a stand-in says the same thing, more shortly", async () => {
  const fixed = m.buildClipLines("shouq", m.places);
  const all = Object.values(QUESTIONS).flat().filter(Boolean).flatMap((q) => answer(q, WHEN[0][1]));
  const stands = [...new Set(all.flatMap((p) => (p.clip ? [p.clip] : [])))];
  ok("every one of them is a sentence the library holds", stands.length > 15 && stands.every((c) => fixed[c] && recorded.has(c)), stands.filter((c) => !fixed[c] || !recorded.has(c)).join(" "));
  // Left out only when nothing is lost: the sentence that answers never is.
  const mute = Object.values(QUESTIONS).flat().filter(Boolean).filter((q) => {
    const parts = answer(q, WHEN[0][1]).filter((p) => !p.optional);
    return parts.length && parts.every((p) => p.spare);
  });
  ok("no answer is made only of sentences that may be left out", mute.length === 0, mute.slice(0, 3).join(" · "));
  const gone = m.places.filter((p) => p.closed);
  const quiet = gone.filter((p) => !(played(answer(`متى يفتح ${p.nameAr}`, WHEN[0][1])) ?? []).some((k) => k === `closed-${p.slug}` || k === "any-closed"));
  ok(`a place that has closed is always said to have closed (${gone.length})`, gone.length > 4 && !quiet.length, quiet.map((p) => p.slug).join(" "));
});

await section("a phone fetches the names of the files, and not every sentence", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wain-voice-list-"));
  try {
    const file = join(dir, "manifest.json");
    writeFileSync(file, JSON.stringify(manifest, null, 2));
    execFileSync("node", ["scripts/slim-voice-list.mjs", file], { cwd: ROOT, stdio: "ignore" });
    const slim = JSON.parse(readFileSync(file, "utf8"));
    ok("every recording is still named", JSON.stringify(slim.clips) === JSON.stringify(manifest.clips) && slim.version === manifest.version);
    ok("and nothing else is", Object.keys(slim).every((k) => ["version", "clips", "gains"].includes(k)), Object.keys(slim).join(" "));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await section("the one that was tapped", async () => {
  const on = m.TRENDS.find((t) => t.until && t.until >= "2027-01-20");
  const said = on && answer("شنو صاير بالكويت", { ...WHEN[0][1], first: on.id });
  ok("an event opened from its card is not called the biggest thing in Kuwait", said?.[0]?.clip === "any-hours" && said[0].text.startsWith(on.titleAr), JSON.stringify(said?.[0]));
});

await section("matcha is a drink", async () => {
  const note = (q) => answer(q, WHEN[0][1]).some((p) => /جدول المباريات/.test(p.text));
  ok("«ماتشا» is not told there is no fixture list", !note("ترند الماتشا") && !note("ماتشا وين الترند"));
  ok("«مباريات» is", note("شنو صاير مباريات اليوم") || note("مباريات اليوم"));
});

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
