#!/usr/bin/env node
/**
 * What her call centre is made of, with no browser:
 *   node tests/call-log.test.mjs
 *
 * lib/call-log.ts, the recent calls: they are kept on the device, five of them,
 * by whoever was called and what was asked, and what the browser hands back is
 * never trusted — an older shape, a stranger's edit or a blocked store is a
 * shorter list, not a crash.
 *
 * lib/call-keys.ts, the six numbers: each one is a question, so each is asked
 * here the way /search asks it, at every season and hour, and has to come back
 * with the kind of place its word names and with nothing the recordings lack. A
 * lost synonym or a changed weight would otherwise turn «٣ بحر» into a mall.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { ok, fails, counts } = makeCheck();

const tmp = mkdtempSync(join(tmpdir(), "wain-call-log-"));
const entry = join(tmp, "entry.ts");
const from = (f) => JSON.stringify(join(ROOT, "src/lib", f));
writeFileSync(
  entry,
  `export * from ${from("call-log.ts")};\n` +
    `export { CALL_KEYS, askShouq } from ${from("call-keys.ts")};\n` +
    `export { buildIndex, search } from ${from("search.ts")};\n` +
    `export { answerOrder, readQuestion } from ${from("answer-order.ts")};\n` +
    `export { answerParts } from ${from("voice-lines.ts")};\n` +
    `export { places } from ${from("places.ts")};\n`
);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm --platform=node ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);
const L = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

/** A Storage double: a Map, and a switch that makes every call throw. */
function store(raw) {
  const m = new Map(raw === undefined ? [] : [[L.CALLS_KEY, raw]]);
  return {
    m,
    blocked: false,
    getItem(k) { if (this.blocked) throw new Error("SecurityError"); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (this.blocked) throw new Error("QuotaExceededError"); m.set(k, String(v)); },
    removeItem(k) { if (this.blocked) throw new Error("SecurityError"); m.delete(k); },
  };
}
// Wednesday 23 December 2026, 17:30 in Kuwait.
const T = Date.UTC(2026, 11, 23, 14, 30);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const kept = (s, now = T) => L.readCalls(s, now).map((c) => `${c.who}:${c.q}`).join(" | ");

console.log("\n── the last five calls ──");
{
  const s = store();
  ok("no calls yet is an empty list", L.readCalls(s, T).length === 0);
  L.logCall("shouq", "  قهوة هادية ", s, T);
  const [c] = L.readCalls(s, T);
  ok("a call is kept: who, when and what was asked", c?.who === "shouq" && c.at === T && c.q === "قهوة هادية", JSON.stringify(c));
  L.logCall("salem", null, s, T + MIN);
  L.logCall("shouq", "", s, T + 2 * MIN);
  ok("nothing asked is null, not an empty question", L.readCalls(s, T + 2 * MIN).slice(0, 2).every((x) => x.q === null));
  ok("the newest first", kept(s, T + 2 * MIN) === "shouq:null | salem:null | shouq:قهوة هادية", kept(s, T + 2 * MIN));
  for (let i = 0; i < 6; i++) L.logCall("shouq", `سؤال ${i}`, s, T + (3 + i) * MIN);
  const now = T + 9 * MIN;
  ok("five and no more", L.readCalls(s, now).length === L.MAX_CALLS && L.MAX_CALLS === 5, String(L.readCalls(s, now).length));
  ok("…and five are what is written", JSON.parse(s.m.get(L.CALLS_KEY)).length === 5);
  ok("the oldest are the ones that went", kept(s, now).startsWith("shouq:سؤال 5") && !kept(s, now).includes("قهوة"), kept(s, now));
  L.clearCalls(s);
  ok("«امسحها» leaves nothing on the device", L.readCalls(s, now).length === 0 && !s.m.has(L.CALLS_KEY));
}
{
  const s = store();
  L.logCall("shouq", "بحر", s, T);
  L.logCall("shouq", "بحر", s, T + 5 * MIN);
  const got = L.readCalls(s, T + 5 * MIN);
  ok("the same question twice running is one line, at the later time", got.length === 1 && got[0].at === T + 5 * MIN, JSON.stringify(got));
  L.logCall("salem", "بحر", s, T + 6 * MIN);
  L.logCall("shouq", "بحر", s, T + 7 * MIN);
  ok("…asked of the other one, or with something between, it is its own", L.readCalls(s, T + 7 * MIN).length === 3, kept(s, T + 7 * MIN));
  L.logCall("shouq", "س".repeat(400), s, T + 8 * MIN);
  ok("a very long question is kept to what سالم's handover carries", L.readCalls(s, T + 8 * MIN)[0].q.length === 120, String(L.readCalls(s, T + 8 * MIN)[0].q.length));
}

console.log("\n── what the browser hands back is not trusted ──");
for (const [what, raw] of [
  ["not JSON", "{oops"],
  ["not a list", '{"who":"shouq"}'],
  ["a number", "7"],
  ["null", "null"],
  ["a list of the wrong things", '[null, 3, "x", {"who":"faisal","at":1,"q":"x"}, {"who":"shouq"}, {"who":"shouq","at":"soon","q":"x"}]'],
]) {
  let got = "threw";
  try { got = L.readCalls(store(raw), T).length; } catch { /* «threw» is the red */ }
  ok(`${what} is no calls`, got === 0, String(got));
}
{
  const row = (at, q = "بحر") => ({ who: "shouq", at, q });
  const mixed = store(JSON.stringify([row(T - 2 * MIN, "الثاني"), { who: "salem", at: T - MIN, q: 5 }, row(T + DAY, "باچر"), row(T - 3 * MIN, "الثالث"), { who: "x" }]));
  ok("a bad line goes and the good ones stay, in order", kept(mixed) === "salem:null | shouq:الثاني | shouq:الثالث", kept(mixed));
  ok("a call from the future is not a call", !kept(mixed).includes("باچر"));
  const many = store(JSON.stringify(Array.from({ length: 12 }, (_, i) => row(T - i * MIN, `س${i}`))));
  ok("a longer list than we write is read as five", L.readCalls(many, T).length === 5);
}
{
  const s = store();
  s.blocked = true;
  let threw = "";
  try {
    if (L.readCalls(s, T).length !== 0) threw = "it read something";
    L.logCall("shouq", "قهوة", s, T);
    L.clearCalls(s);
    L.readCalls(null, T);
    L.logCall("shouq", "قهوة", null, T);
  } catch (e) { threw = String(e); }
  ok("a browser that keeps nothing (private mode) has no list, and nothing breaks", threw === "", threw);
}

console.log("\n── when it was, in the words people use ──");
for (const [ago, want, note] of [
  [0, "قبل شوي", "this moment"],
  [9 * MIN, "قبل شوي", "nine minutes"],
  [45 * MIN, "اليوم ٤:٤٥ م", "earlier this afternoon"],
  [9 * 60 * MIN, "اليوم ٨:٣٠ ص", "this morning"],
  [17 * 60 * MIN + 25 * MIN, "اليوم ١٢:٠٥ ص", "five past midnight, not ٠:٠٥"],
  [18 * 60 * MIN, "أمس", "last night, eighteen hours ago"],
  [2 * DAY, "الاثنين", "two days"],
  [6 * DAY, "الخميس", "six days"],
  [7 * DAY, "١٦ ديسمبر", "a week, when the day's name would be today's"],
  [60 * DAY, "٢٤ أكتوبر", "two months"],
]) {
  const got = L.callWhen(T - ago, T);
  ok(`${note}: «${want}»`, got === want, got);
}
ok("on Kuwait's clock, whatever the device's says: 00:30 there is today, not yesterday",
  L.callWhen(Date.UTC(2026, 11, 22, 21, 30), Date.UTC(2026, 11, 22, 23, 0)) === "اليوم ١٢:٣٠ ص",
  L.callWhen(Date.UTC(2026, 11, 22, 21, 30), Date.UTC(2026, 11, 22, 23, 0)));

console.log("\n── the six keys ──");
/** What each word has to come back with: the category of the place she names. */
const WANT = { قهوة: "coffee", مطاعم: "restaurants", بحر: "outdoors", "مع العيال": "family", تسوّق: "shopping", معالم: "landmarks" };
ok("six of them, each a different word and a different question",
  L.CALL_KEYS.length === 6 && new Set(L.CALL_KEYS.map((k) => k.ar)).size === 6 && new Set(L.CALL_KEYS.map((k) => k.q)).size === 6);
ok("in the order they were asked for", L.CALL_KEYS.map((k) => k.ar).join(" ") === Object.keys(WANT).join(" "), L.CALL_KEYS.map((k) => k.ar).join(" "));
{
  const clips = JSON.parse(readFileSync(join(ROOT, "public/voice/manifest.json"), "utf8")).clips;
  const index = L.buildIndex(L.places);
  const bySlug = new Map(L.places.map((p) => [p.slug, p]));
  const clocks = [];
  for (const month of [0, 3, 6, 9]) for (const hour of [3, 9, 14, 18, 22]) clocks.push({ month, hour });
  for (const key of L.CALL_KEYS) {
    const wrong = [], few = [], silent = [];
    for (const clock of clocks) {
      const read = L.readQuestion(key.q);
      const o = L.answerOrder(key.q, L.search(read.query, index, { limit: 40 }), index, L.places, clock);
      const found = o.hits.filter((h) => h.doc.kind === "place").map((h) => bySlug.get(h.doc.id.replace(/^place:/, ""))).filter(Boolean);
      const at = `${clock.month + 1}/${clock.hour}h`;
      if (found[0]?.category !== WANT[key.ar]) wrong.push(`${at}: ${found[0]?.slug} (${found[0]?.category})`);
      if (found.length < 3) few.push(`${at}: ${found.length}`);
      const parts = L.answerParts(o.hits, found, { asked: key.q, ...clock, special: o.special, opener: o.opener, missed: o.missed });
      const lost = parts.filter((p) => !p.optional && !clips[`shouq/${p.key ?? p.clip}`]);
      if (lost.length > 0) silent.push(`${at}: ${lost.map((p) => p.text).join(" ")}`);
    }
    ok(`«${key.ar}» leads with one (${WANT[key.ar]}) at all ${clocks.length} moments`, wrong.length === 0, wrong.slice(0, 3).join(" · "));
    ok(`…with others under it`, few.length === 0, few.slice(0, 3).join(" · "));
    ok(`…and every sentence of the answer is one she has recorded`, silent.length === 0, silent.slice(0, 2).join(" · "));
  }
}
{
  // No window here, which is also a browser with everything blocked: the
  // question still has to reach the page that answers it.
  const went = [];
  let threw = "";
  try { L.askShouq("طلعة مع العيال", (href) => went.push(href)); } catch (e) { threw = String(e); }
  ok("a press sends its question to her results", !threw && went.length === 1 && decodeURIComponent(went[0]) === "/search?q=طلعة مع العيال", threw || went.join());
}

console.log(`\n${fails.length ? "✗" : "✓"} call-log: ${counts.pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED: " + fails.join(" | ")); process.exit(1); }
