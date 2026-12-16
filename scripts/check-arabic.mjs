#!/usr/bin/env node
// Lint the game's Arabic.
//
//   npm run check:arabic
//
// Arabic fails quietly in ways Latin does not. A string can look right
// in an editor and be wrong in a way no reviewer will spot: presentation
// forms pasted in instead of base letters, an invisible bidi control
// left over from a copy, two spellings of the same borrowed word in two
// menus. None of these throw, none of these render as tofu — they just
// look slightly off to someone who reads the language, which is exactly
// the audience this game is for.

import { readFileSync } from "node:fs";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
};

const AR = /[؀-ۿݐ-ݿ]/;
// Player-facing Arabic prose that lives outside src/ — the code that
// builds a screen isn't the only place a string a reader sees can sit.
// An explicit list rather than a second walk() root, so this stays
// scoped to real content and doesn't sweep in scripts/, tests/ or docs.
const EXTRA_FILES = ["public/audio/radio/stations.json"];
const files = [...walk("src"), ...EXTRA_FILES];

/** Every string literal in the tree that contains Arabic. */
const strings = [];
for (const f of files) {
  const txt = readFileSync(f, "utf8");
  const lines = txt.split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`/g)) {
      const v = m[1] ?? m[2] ?? m[3];
      if (v && AR.test(v)) strings.push({ file: f, line: i + 1, text: v });
    }
  });
}

const fail = [];
const bad = (s, why) => fail.push(`${s.file}:${s.line}  ${why}\n      ${s.text}`);

for (const s of strings) {
  const t = s.text;

  // Presentation forms. Base letters shape themselves; these are what
  // you get from copying rendered text out of a PDF or an image, and
  // they break search, selection and any font that lacks them.
  if (/[ﭐ-﷿ﹰ-﻿]/.test(t)) {
    bad(s, "contains Arabic PRESENTATION FORMS — paste the base letters instead");
  }
  // Invisible bidi controls, almost always a paste artifact. The CSS
  // already sets direction and unicode-bidi; these fight it.
  if (/[‎‏‪-‮⁦-⁩]/.test(t)) {
    bad(s, "contains an invisible bidi control character");
  }
  // Tatweel: hand-stretched letters. Justification is the renderer's job.
  if (/ـ/.test(t)) bad(s, "contains tatweel (kashida) — let the shaper set the width");
  // Both digit systems in one string reads as a typo — UNLESS the
  // string is bilingual, where each half correctly uses the digits of
  // its own language. "Flash 3x — لوّح بالضو ٣ مرات" is right, and the
  // first version of this rule called it a bug.
  const bilingual = /[A-Za-z]/.test(t);
  if (!bilingual && /[٠-٩]/.test(t) && /[0-9]/.test(t)) {
    bad(s, "mixes Arabic-Indic and ASCII digits in one Arabic string");
  }
  if (/  +/.test(t)) bad(s, "double space");
  if (t !== t.trim() && AR.test(t.trim())) bad(s, "leading or trailing whitespace");
}

// Borrowed words must be spelled ONE way. Each entry is the spelling
// that wins and the ones that must not appear alongside it.
const CANON = [
  { keep: "تيربو", banish: ["توربو", "تربو"], what: "turbo" },
  { keep: "نيترو", banish: ["نيتروجين"], what: "NOS (nitrous oxide, not nitrogen)" },
  { keep: "يلا", banish: ["يالله"], what: "yalla" },
  { keep: "بريك", banish: ["فرامل"], what: "brakes (the game speaks Gulf, not MSA)" },
  // Tyres. The garage sells تواير and the site described the same
  // object as إطارات — the Arabic half of a split the English half had
  // too, where the shop said "Sport Tires" under an onboarding that
  // said tyres.
  //
  // `unless` exists for this entry and earns its keep: إطار is also
  // "frame", and معدل الإطارات is the frame rate in the settings panel.
  // A rule that demanded تواير there would be demanding nonsense, which
  // is the shape of a rule people switch off.
  { keep: "تواير", banish: ["إطار"], unless: /معدل/, what: "tyres" },
];
// NOT here on purpose: بنزين vs وقود. Both are right, in different
// places — محطة وقود is what a Kuwaiti petrol station actually has
// written on it, and بنزين خلص is what the driver says when the tank
// runs dry. A word with two correct homes does not belong on a list
// whose whole claim is that there is one answer.
for (const c of CANON) {
  for (const wrong of c.banish) {
    for (const s of strings) {
      if (c.unless && c.unless.test(s.text)) continue;
      if (s.text.includes(wrong)) {
        bad(s, `spells ${c.what} as "${wrong}" — this game uses "${c.keep}" everywhere`);
      }
    }
  }
}

// Input filters must not silently delete Arabic.
//
// The crew tag is sanitised in two places — the client and the hub
// server — and both used to strip everything outside A-Z0-9. In a game
// whose menus, rivals and street signs are all Arabic, that meant a crew
// could not write its own name in Arabic: the tag came back empty and
// the server then dropped the whole team without an error. Two copies of
// one rule is the shape of that bug, so the rule is checked rather than
// trusted: both must allow Arabic, and both must say the same thing.
{
  const client = readFileSync("src/game/teams.ts", "utf8");
  const server = readFileSync("server/hub-server.mjs", "utf8");
  // The filter that keeps Arabic, specifically — not merely the first
  // character filter in the file. The server has more than one now (an
  // invite code is deliberately Latin and deliberately narrower), and
  // taking whichever came first made this check compare the tag rule
  // against the referral rule and report a disagreement that did not
  // exist. A filter is identified by what it is FOR: the tag filters are
  // the ones that admit the Arabic ranges, and a file that has none is
  // the failure this was written to catch.
  const grab = (src) =>
    src.match(/\.replace\(\/\[\^([^\]]*\\u0621[^\]]*)\]\/g, ""\)/)?.[1];
  const a = grab(client);
  const b = grab(server);
  if (!a || !b) {
    fail.push("crew tag: could not find the character filter in teams.ts or hub-server.mjs");
  } else {
    if (a !== b) {
      fail.push(`crew tag filters disagree — teams.ts allows [^${a}], hub-server.mjs allows [^${b}]`);
    }
    // ء-ي is the Arabic letter block; without it a tag typed in
    // Arabic is erased character by character.
    if (!a.includes("u0621")) {
      fail.push("crew tag: teams.ts strips Arabic letters, so an Arabic crew tag becomes empty");
    }
  }
}

console.log(`${strings.length} Arabic string literals across ${new Set(strings.map((s) => s.file)).size} files`);
if (fail.length) {
  console.error(`\n${fail.length} problem${fail.length === 1 ? "" : "s"}:\n`);
  for (const f of fail) console.error(`  ${f}\n`);
  process.exit(1);
}
console.log("no presentation forms, no stray bidi controls, no tatweel,");
console.log("no mixed digit systems, and every borrowed word spelled one way.");
