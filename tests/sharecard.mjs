// The result card's rules, checked without a browser.
//
//   node tests/sharecard.mjs
//
// A share id must be unguessable and must not carry anything about the
// player. The card's text must say what the result is, in both languages,
// and must show the player's name only when the player chose one.
import { newShareId, shareLines } from "../src/game/sharecard.ts";
import { randomBytes } from "node:crypto";

const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); return ok ? "ok" : "FAIL"; };

const ids = new Set();
for (let i = 0; i < 5000; i++) ids.add(newShareId((n) => new Uint8Array(randomBytes(n))));
console.log(`ids     5000 drawn: ${ids.size} distinct ` + check(ids.size === 5000, "share ids collided"));
const sample = newShareId((n) => new Uint8Array(randomBytes(n)));
console.log(`format  "${sample}" ` + check(/^[A-Za-z0-9_-]{22}$/.test(sample), "share id is not 22 url-safe characters (16 bytes)"));

// Fixed bytes give a fixed id, so the encoding itself is pinned.
const fixed = newShareId(() => new Uint8Array(16).fill(255));
console.log(`encode  all-ones -> ${fixed} ` + check(fixed === "_____________________w", `encoding changed: ${fixed}`));

const base = { kind: "lap", carName: "Black Demon", carNameAr: "الشيطان الأسود", value: "1:02.4", date: "2026-12-03" };
const anon = shareLines(base);
const named = shareLines({ ...base, playerName: "  Sara  " });
console.log(`text    ${anon.title} | ${anon.value} | ${anon.sub}`);
console.log("anon    " + check(!anon.sub.includes("·") || anon.sub === "2026-12-03", `anonymous card shows a name: ${anon.sub}`));
console.log("named   " + check(named.sub === "2026-12-03 · Sara", `named card shows ${named.sub}`));
console.log("both    " + check(/[a-zA-Z]/.test(anon.title) && /[؀-ۿ]/.test(anon.title), "title is missing English or Arabic"));
for (const kind of ["lap", "drift", "battle"]) {
  const t = shareLines({ ...base, kind });
  console.log(`kind    ${kind.padEnd(6)} ${t.title}`);
  check(/[؀-ۿ]/.test(t.title), `${kind} title has no Arabic`);
}
const leaks = Object.keys(anon).filter((k) => /id|token|save|pid/i.test(k));
console.log("private " + check(leaks.length === 0, `card fields that look like ids: ${leaks}`));

if (fail.length) {
  console.log(`\n${fail.length} problem${fail.length === 1 ? "" : "s"}:`);
  for (const f of fail) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("\nthe result card names the result in both languages, and carries no id.");
