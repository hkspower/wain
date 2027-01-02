#!/usr/bin/env node
/**
 * The knowledge base شوق is briefed on.
 *
 * docs/wain-ai-agent.md is what gets pasted into the ElevenLabs console, so it
 * is not documentation — it is the agent's entire model of the world. Two ways
 * it can be wrong, and neither shows up anywhere else:
 *
 *   - it drifts from src/lib/places.ts, and she states facts the site no
 *     longer has, confidently, out loud;
 *   - it omits something the site can do, and she never offers it. Ordering
 *     and the queue both shipped without a word of it reaching her.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let pass = 0;
const fails = [];
const ok = (n, c, d = "") => {
  if (c) { pass++; console.log(`  ✓ ${n}`); }
  else { fails.push(n); console.log(`  ✗ ${n}${d ? "\n      " + d : ""}`); }
};

const tmp = mkdtempSync(join(tmpdir(), "wain-brief-"));
/**
 * Both outputs go to the temp directory, not just the brief.
 *
 * The generator writes two files now, and redirecting only one of them left
 * every fixture run overwriting the committed `docs/wain-ai-kb.md` with
 * whatever the fixture said. It happened not to show, because the fixtures
 * here only flip `acceptsOrders` and `takesQueue` and neither appears in the
 * knowledge base — so the file was rewritten with identical bytes. A fixture
 * that renamed a place would have quietly replaced the real knowledge base
 * with test data, and the next `git commit -a` would have shipped it.
 */
const regenerate = (placesFile) => {
  const seed = Math.random().toString(36).slice(2);
  const out = join(tmp, `brief-${seed}.md`);
  const kbOut = join(tmp, `kb-${seed}.md`);
  execFileSync("node", ["scripts/wain-ai-brief.mjs"], {
    env: { ...process.env, WAIN_PLACES_FILE: placesFile, WAIN_BRIEF_OUT: out, WAIN_KB_OUT: kbOut },
    stdio: "pipe",
  });
  return readFileSync(out, "utf8");
};

/** The same run, but returning the knowledge base rather than the brief. */
const regenerateKb = (placesFile) => {
  const seed = Math.random().toString(36).slice(2);
  const out = join(tmp, `brief-${seed}.md`);
  const kbOut = join(tmp, `kb-${seed}.md`);
  execFileSync("node", ["scripts/wain-ai-brief.mjs"], {
    env: { ...process.env, WAIN_PLACES_FILE: placesFile, WAIN_BRIEF_OUT: out, WAIN_KB_OUT: kbOut },
    stdio: "pipe",
  });
  return readFileSync(kbOut, "utf8");
};

const committed = readFileSync("docs/wain-ai-agent.md", "utf8");
const places = readFileSync("src/lib/places.ts", "utf8");

console.log("\n── the committed brief matches the data ──");
{
  const fresh = regenerate("src/lib/places.ts");
  ok("docs/wain-ai-agent.md is in sync with places.ts", fresh === committed,
    "run: npm run ai:brief");
  // Every place must actually be in there. A generator that silently drops
  // one leaves شوق denying a place the site shows.
  const slugs = [...places.matchAll(/slug: "([^"]+)"/g)].map((m) => m[1]);
  const missing = slugs.filter((s) => !committed.includes(`\`${s}\``));
  ok("every shipped place is in the knowledge base", missing.length === 0, missing.join(", "));
  ok("and the count in the heading agrees",
    committed.includes(`(${slugs.length} مكان)`), `expected ${slugs.length}`);
}

console.log("\n── the agent the site actually calls is the one documented ──");
{
  // The call was not a call for as long as this id lived only in a repository
  // variable: the agent existed, the brief was written, and every visitor still
  // got the browser's one-question speech recognition. It is compiled in now,
  // which makes drift between the code and the brief the new way to break it —
  // a build pointing at one agent while the brief describes another.
  //
  // Since 2 October the live site builds WITHOUT her (free mode) and only the
  // staging sandbox builds with the id, so the code no longer compiles one in:
  // it names the id in the build line it documents for the sandbox, and that
  // is the id that has to match the brief.
  const src = readFileSync("src/lib/wain-ai.ts", "utf8");
  const inCode = (src.match(/NEXT_PUBLIC_ELEVENLABS_AGENT_ID=(agent_[0-9a-z]+)/) || [])[1];
  ok("the code names the sandbox's agent id in the build line it documents",
    !!inCode && inCode.startsWith("agent_"), String(inCode));
  ok("and does not compile any agent in by default",
    !/DEFAULT_AGENT_ID\s*=/.test(src) && /\|\| OFF\)/.test(src));
  ok("and the brief documents that same agent",
    !!inCode && committed.includes(inCode), `${inCode} not in docs/wain-ai-agent.md`);
  // An id is public by construction here — it reaches the browser — so what
  // keeps a copy from being useful is the origin lock, and the brief is where
  // that is written down.
  ok("the brief says why a public id is safe", committed.includes("require_origin_header"));
  // The off switch has to be a word the code knows. The deploy workflow tells
  // whoever reads the log that «none» ships the fallback; if that word is only
  // in the workflow, a build set to "none" calls an agent by that name.
  //
  // The file can be disabled (renamed to deploy.yml.disabled) without its
  // content changing — see CLAUDE.md — so this reads either name rather than
  // assuming the live one. A crash here would silently cancel every section
  // after it, which is a coverage hole, not a red: `readFileSync` on a path
  // that does not exist throws before `ok()` is ever reached.
  const deployWorkflow = ["deploy.yml", "deploy.yml.disabled"]
    .map((n) => `.github/workflows/${n}`)
    .find(existsSync);
  ok("«none» is the documented off switch, and the code implements it",
    /OFF = "none"/.test(src) &&
      !!deployWorkflow &&
      readFileSync(deployWorkflow, "utf8").includes('= "none"'),
    deployWorkflow ? "the workflow and wain-ai.ts must agree on the sentinel" : "no deploy workflow file found under any name");
}

console.log("\n── the two indexes cannot name a place the site does not have ──");
{
  // An index is a second copy of the catalogue in a different order, and a
  // second copy is a second thing that can be wrong. Both are generated, so
  // the only question worth asking is whether the generation still holds:
  // every name in them has to be a name in places.ts.
  const names = new Set([...places.matchAll(/nameAr: "([^"]+)"/g)].map((m) => m[1]));
  const section = (h) => {
    const a = committed.indexOf(`## ${h}`);
    const b = committed.indexOf("\n## ", a + 1);
    return committed.slice(a, b < 0 ? undefined : b);
  };
  const namesIn = (body) =>
    body.split("\n").filter((l) => l.startsWith("- **"))
      .flatMap((l) => l.slice(l.indexOf("\u2014") + 1).split("\u00b7").map((n) => n.trim()))
      .filter(Boolean);

  const interest = section("\u062d\u0633\u0628 \u0627\u0644\u0627\u0647\u062a\u0645\u0627\u0645");
  const area = section("\u062d\u0633\u0628 \u0627\u0644\u0645\u0646\u0637\u0642\u0629");
  ok("the interest index is there", interest.length > 200, String(interest.length));
  ok("the area index is there", area.length > 200, String(area.length));

  const strayInterest = namesIn(interest).filter((n) => !names.has(n));
  ok("every place named by an interest is a real place", strayInterest.length === 0,
    strayInterest.slice(0, 5).join(" | "));
  const strayArea = namesIn(area).filter((n) => !names.has(n));
  ok("every place named by an area is a real place", strayArea.length === 0,
    strayArea.slice(0, 5).join(" | "));

  // The stated rule of the interest index: nothing with only one place, since
  // that place's own row already says it. A singleton here means the filter
  // went away and the index doubled in size for no added answer.
  const singleton = interest.split("\n").filter((l) => /^- \*\*.+\*\* \(1\)/.test(l));
  ok("no interest is listed with a single place", singleton.length === 0,
    singleton.slice(0, 3).join(" | "));

  // Areas are data; governorates are not, and the brief says so rather than
  // guessing. If somebody adds a governorate grouping later, this fails and
  // they read the reason next to it.
  ok("it says why areas and not governorates",
    committed.includes("\u0645\u0646\u0627\u0637\u0642 \u0645\u0648 \u0645\u062d\u0627\u0641\u0638\u0627\u062a"));

  // The counts have to be the counts. `(23)` beside nineteen names is exactly
  // the sort of thing nobody reads closely and an agent quotes confidently.
  const badCount = [...interest.matchAll(/^- \*\*(.+?)\*\* \((\d+)\) \u2014 (.+)$/gm)]
    .filter((m) => m[3].split("\u00b7").length !== Number(m[2]))
    .map((m) => m[1]);
  ok("every interest count matches the list beside it", badCount.length === 0,
    badCount.slice(0, 3).join(" | "));
}

console.log("\n── she is told the local rules, and told what she cannot know ──");
{
  const cal = committed.slice(committed.indexOf("## \u0627\u0644\u0643\u0648\u064a\u062a \u2014 \u0627\u0644\u062a\u0642\u0648\u064a\u0645"));
  // Each of these changes an answer, and the answer is wrong without it. The
  // weekend is the clearest: recommending an outing on Friday morning sends
  // somebody to a closed door.
  for (const [needle, why] of [
    ["\u0627\u0644\u062c\u0645\u0639\u0629 \u0648\u0627\u0644\u0633\u0628\u062a", "the weekend is Friday-Saturday"],
    ["\u0631\u0645\u0636\u0627\u0646", "Ramadan turns the day around"],
    ["\u0665 \u0648\u0662\u0666 \u0641\u0628\u0631\u0627\u064a\u0631", "the national days"],
    ["\u0627\u0644\u0633\u0631\u0627\u064a\u0627\u062a", "the spring storms"],
    ["\u0627\u0644\u0643\u0634\u062a\u0629", "winter camping"],
  ]) ok(`she is told: ${why}`, cal.includes(needle), needle);

  // The honest half. She has a clock, not a calendar — Ramadan and Eid move,
  // and an agent that guesses will confidently tell somebody the restaurants
  // are shut in the middle of an ordinary March.
  ok("and told not to guess whether it is Ramadan or Eid",
    cal.includes("\u0645\u0627 \u0639\u0646\u062f\u0643 \u062a\u0642\u0648\u064a\u0645") && cal.includes("\u0644\u0627 \u062a\u062e\u0645\u0651\u0646\u064a\u0646"));

  const vocab = committed.slice(committed.indexOf("## \u0643\u0644\u0645\u0627\u062a \u0643\u0648\u064a\u062a\u064a\u0629"));
  for (const w of ["\u0643\u0634\u062a\u0629", "\u063a\u0628\u0642\u0629", "\u0627\u0644\u0631\u0628\u0639", "\u0645\u0686\u0628\u0648\u0633", "\u0643\u0631\u0643", "\u0627\u0644\u062f\u064a\u0648\u0627\u0646\u064a\u0629"])
    ok(`«${w}» is explained`, vocab.includes(w), w);
  // The one word in that list that is not a place and must not become one.
  ok("a diwaniya is named as a custom, not somewhere to be sent",
    vocab.includes("\u0645\u0648 \u0645\u0643\u0627\u0646 \u062a\u0642\u062f\u0631\u064a\u0646 \u062a\u0631\u0634\u0651\u062d\u064a\u0646\u0647"));
}

console.log("\n── she is told what the site can actually do ──");
{
  ok("the brief has a services section", committed.includes("## الخدمات"));
  ok("ordering is described", committed.includes("طلب مسبق"));
  ok("the queue is described", committed.includes("الطابور"));
  ok("both client tools are still documented",
    committed.includes("show_places") && committed.includes("open_place"));
}

console.log("\n── with nothing switched on, she is told not to offer it ──");
{
  // This is the state that ships today: the features exist, no business has
  // turned either on. An agent told merely that "no place accepts orders"
  // will still cheerfully suggest ordering ahead, so the brief has to forbid
  // it rather than describe it.
  // Not asserted to be zero any more (3 October): the owner is sending menus,
  // and the day one lands this block has to follow the catalogue rather than
  // fail on it. What IS asserted is that the brief agrees with the data,
  // whichever way it reads.
  const anyOrders = /acceptsOrders: true/.test(places);
  const anyQueue = /takesQueue: true/.test(places);
  console.log(`  (catalogue: orders ${anyOrders ? "on somewhere" : "off everywhere"}, queue ${anyQueue ? "on somewhere" : "off everywhere"})`);
  ok(anyOrders ? "ordering is on somewhere, so she is not told to refuse it" : "no place takes orders, so she is told not to offer ordering",
    anyOrders ? !committed.includes("لا تعرضين على أحد يطلب") : committed.includes("لا تعرضين على أحد يطلب"));
  ok(anyQueue ? "a queue is on somewhere, so she is not told to refuse turns" : "no salon runs a queue, so she is told not to offer a turn",
    anyQueue ? !committed.includes("لا تعرضين على أحد ياخذ دور") : committed.includes("لا تعرضين على أحد ياخذ دور"));
  if (!anyOrders && !anyQueue)
    ok("she is given the sentence to say if asked", committed.includes("للحين ما فيه محل مفعّلها"));
  ok("the word «مدفوع» never reaches her", !committed.includes("مدفوع"));
}

console.log("\n── and when a business does switch them on ──");
{
  // The branch that has never shipped. Without exercising it, the day someone
  // turns ordering on is the day it runs for the first time.
  const fixture = join(tmp, "places-fixture.ts");
  writeFileSync(
    fixture,
    places
      .replace(
        /(slug: "kuwait-towers",)/,
        '$1\n    acceptsOrders: true,\n    menuAr: [{ id: "m1", nameAr: "چاي", priceFils: 250 }],'
      )
      .replace(
        /(slug: "souq-al-mubarakiya",)/,
        '$1\n    takesQueue: true,\n    salonKind: "men",'
      )
  );
  const brief = regenerate(fixture);

  ok("the ordering place is named", brief.includes("`kuwait-towers`"), "");
  ok("and listed under ordering, not the queue",
    brief.split("### الطابور")[0].includes("`kuwait-towers`"));
  ok("she is no longer told to refuse ordering", !brief.includes("لا تعرضين على أحد يطلب"));
  ok("payment on collection is spelled out", brief.includes("الدفع عند الاستلام"));
  ok("and she is told never to say «مدفوع»", brief.includes("لا تقولين «مدفوع»"));

  ok("the salon is named", brief.includes("`souq-al-mubarakiya`"));
  ok("with its kind, so nobody is sent to the wrong one", brief.includes("(رجالي)"));
  ok("she is no longer told to refuse turns", !brief.includes("لا تعرضين على أحد ياخذ دور"));
  ok("the wait is framed as an estimate", brief.includes("تقديري"));

  // A menu without the switch is not consent to take orders. The site enforces
  // that; the brief must agree, or she offers ordering somewhere it is off.
  const menuOnly = join(tmp, "places-menu-only.ts");
  writeFileSync(
    menuOnly,
    places.replace(
      /(slug: "kuwait-towers",)/,
      '$1\n    menuAr: [{ id: "m1", nameAr: "چاي", priceFils: 250 }],'
    )
  );
  const b2 = regenerate(menuOnly);
  ok("a menu without the switch does not make her offer ordering",
    b2.includes("لا تعرضين على أحد يطلب"));

  // Likewise a salon that has not switched the queue on.
  const salonOnly = join(tmp, "places-salon-only.ts");
  writeFileSync(
    salonOnly,
    places.replace(/(slug: "souq-al-mubarakiya",)/, '$1\n    salonKind: "men",')
  );
  ok("being a salon is not the same as running a queue",
    regenerate(salonOnly).includes("لا تعرضين على أحد ياخذ دور"));
}

console.log("\n── the fields cannot slip against each other ──");
{
  // The generator once scraped the Place *interface* as if it were a place,
  // which shifted every value by one and told شوق the wrong price for all of
  // them. It throws on misalignment now; this proves the guard still fires.
  const broken = join(tmp, "places-broken.ts");
  writeFileSync(broken, places.replace(/ {2}category: "coffee",\n/, ""));
  let threw = false;
  try { regenerate(broken); } catch { threw = true; }
  ok("a place missing a field stops the build instead of shifting the columns", threw);
}

console.log("\n── she is told what is actually AT each place ──");
{
  /**
   * For a long time شوق was briefed with `taglineAr` alone — one line per
   * place, the same line printed on the card. Every place also carries a
   * `descriptionAr` and a `highlightsAr`, on all 44 of them, and neither
   * reached her. So the site knew «كرك وقهوة مختصة» about Gulf Road and she
   * could not say it; asked for somewhere with a particular thing, she had
   * nothing to answer from but a tagline.
   */
  const kb = readFileSync("docs/wain-ai-kb.md", "utf8");
  // Counted from the catalogue, not written down. These two were `=== 44`,
  // which is a different assertion than the one intended: it says «there are
  // forty-four places» and fails the moment somebody adds a forty-fifth, while
  // the thing actually worth protecting is that EVERY place has a description
  // and highlights and that all of them reach her. Adding eight places turned
  // both green checks red with nothing missing.
  const total = [...places.matchAll(/^ {4}slug: "[a-z0-9-]+"/gm)].length;

  const descs = [...places.matchAll(/^ {4}descriptionAr:\s*"((?:[^"\\]|\\.)*)"/gm)].map((m) => m[1]);
  const missingDesc = descs.filter((d) => !kb.includes(d));
  ok(`every place's description reaches her (${descs.length})`,
    descs.length === total && missingDesc.length === 0,
    missingDesc.length ? missingDesc.slice(0, 2).join(" | ") : `${descs.length} of ${total} places have one`);

  const hls = [...places.matchAll(/^ {4}highlightsAr: \[([^\]]*)\]/gm)]
    .map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  const flat = hls.flat();
  const missingHl = flat.filter((h) => !kb.includes(h));
  ok(`every highlight reaches her (${flat.length} across ${hls.length} places)`,
    hls.length === total && missingHl.length === 0,
    missingHl.length ? missingHl.slice(0, 3).join(" | ") : `${hls.length} of ${total} places have any`);

  // The specific failure that started this: a visitor asks for a thing rather
  // than a place, and the answer has to come from somewhere. It was «محلات حلا»
  // on شارع حمد المبارك until 23 December 2026, when nobody could name one there;
  // شارع تونس is the street of sweets, and says so.
  ok("«حلا» is now findable, not just «قهوة»", kb.includes("كنافة وحلويات شرقية"));
  ok("and so is what the Gulf Road cafés actually serve", kb.includes("كرك وقهوة مختصة"));

  ok("she is told the limits of what she knows", kb.includes("حدود معرفتك"));
  ok("and told she has no menus or dish names",
    kb.includes("ما عندك قوائم طعام") && kb.includes("لا تخترعين"));
}

console.log("\n── the knowledge base is a file, not a section someone copies ──");
{
  /**
   * The live knowledge base was assembled by hand from the brief's «الأماكن»
   * section, and arrived without either index — whoever copied it stopped at
   * the horizontal rule, which is what hand-copying a section of a longer
   * document eventually does. The generator emits the whole uploadable file
   * now, so the upload is the file rather than a judgement about the file.
   */
  const kb = readFileSync("docs/wain-ai-kb.md", "utf8");
  ok("the knowledge base carries the interest index", kb.includes("## حسب الاهتمام"));
  ok("and the area index", kb.includes("## حسب المنطقة"));
  ok("and the category list", kb.includes("## التصنيفات"));

  // It must be the places, not the human-facing brief: an agent given the
  // voice settings and the origin allowlist is an agent given noise.
  ok("but not the operator notes meant for people",
    !kb.includes("require_origin_header") && !kb.includes("Stability"));

  const slugs = [...places.matchAll(/^ {4}slug: "([a-z0-9-]+)"/gm)].map((m) => m[1]);
  const absent = slugs.filter((s) => !kb.includes(`\`${s}\``));
  ok(`every place is in it (${slugs.length})`, absent.length === 0, absent.join(", "));

  // First it was «upload the whole file», and somebody copied half of it. Then
  // «import it pinned to a commit», and nobody moved the pin: on 2 January 2027
  // both agents were still on October's, with six places shut since. Now the site
  // publishes the guide and ElevenLabs reads it there every day, so what these
  // hold is that the brief says so, and that the build really writes it.
  ok("the brief names the knowledge base file and forbids copying it by hand",
    committed.includes("docs/wain-ai-kb.md") && committed.includes("لا تنسخه بيدك"));
  ok("and says it travels with the site, not by a pinned commit",
    committed.includes("https://www.wainkw.com/data/agents-guide.txt") && !committed.includes("raw.githubusercontent.com"));
  ok("every build publishes it",
    JSON.parse(readFileSync("package.json", "utf8")).scripts.build.includes("node scripts/gen-agents-guide.mjs &&"));
  const published = join(tmp, "published.txt");
  execFileSync("node", ["scripts/gen-agents-guide.mjs", "--out", published], { stdio: "pipe" });
  ok("and what it publishes is this file, byte for byte", readFileSync(published, "utf8") === kb);

  // Regenerating from the shipped catalogue must reproduce the committed file
  // byte for byte, or the thing uploaded is not the thing in the repo.
  ok("the committed knowledge base matches the data",
    regenerateKb("src/lib/places.ts") === kb);
}

console.log("\n── she knows where things are, not just what they are ──");
{
  /**
   * شوق knew what all forty-four places were and nothing about where any of
   * them stood relative to any other. The area index grouped by NAME, so
   * «شرق» (one place) and «بنيد القار» (one) read as separate worlds from
   * «مدينة الكويت» (fifteen) — when all three are under a kilometre apart. A
   * visitor in شرق got one suggestion, because the index had no way to say
   * that the capital's fifteen were right there.
   *
   * That matters more here than it sounds: a طلعة is two or three stops, and
   * she could not tell anyone which two go together.
   *
   * The distances are checked against the site's OWN distanceKm rather than
   * against numbers typed here. The brief script reads places.ts as text and
   * repeats the haversine, so this is the assertion that the copy has not
   * drifted from the shipped one.
   */
  // The committed brief — the file that is actually pasted into the console —
  // and the real catalogue module, bundled so distanceKm can be called.
  const brief = readFileSync("docs/wain-ai-agent.md", "utf8");
  const bundle = join(tmp, "places-live.mjs");
  execFileSync("npx", ["-y", "esbuild", "src/lib/places.ts", "--bundle", "--format=esm",
    // An absolute alias: esbuild resolves it relative to its own cwd, and a
    // bare "src" only happens to work when that is the repo root.
    `--alias:@=${join(process.cwd(), "src")}`, `--outfile=${bundle}`,
    "--log-level=error"], { stdio: "pipe" });
  const { distanceKm, places: live } = await import(pathToFileURL(bundle).href);
  const bySlug = new Map(live.map((p) => [p.slug, p]));
  const byName = new Map(live.map((p) => [p.nameAr, p]));

  ok("every place is told its nearest neighbours",
    (brief.match(/^ {2}قريب منه: /gm) || []).length === live.length,
    `${(brief.match(/^ {2}قريب منه: /gm) || []).length} of ${live.length}`);

  // أكوا بارك is next door to the towers and was the first name here, and it was
  // pulled down in 2020: the nearest place is the nearest one somebody can go to.
  const towers = brief.match(/\*\*أبراج الكويت\*\*[\s\S]*?\n {2}قريب منه: ([^\n]+)/);
  ok("أبراج الكويت is told that ميس الغانم is next door, not the park that is gone",
    !!towers && towers[1].startsWith("ميس الغانم"), towers?.[1]);

  // Every stated distance must match the real one, to the precision claimed.
  let worst = 0, worstLine = "";
  for (const m of brief.matchAll(/^- \*\*(.+?)\*\* \(.+?\n(?:.*\n)*? {2}قريب منه: ([^\n]+)/gm)) {
    const from = byName.get(m[1]);
    if (!from) continue;
    for (const entry of m[2].split(" · ")) {
      const [, who, num, unit] = entry.match(/^(.+?) \(([٠-٩.]+) (متر|كم)/) || [];
      if (!who) continue;
      const to = byName.get(who.trim());
      if (!to) { fails.push(`unknown neighbour ${who}`); continue; }
      const claimed = parseFloat(num.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      const real = distanceKm(from, to);
      const err = Math.abs((unit === "متر" ? claimed / 1000 : claimed) - real);
      // Rounded to 100m below a kilometre, 0.1km above, and half a kilometre
      // where either pin is only area-accurate — so 0.3km is the widest
      // honest gap between what is said and what is true.
      if (err > worst) { worst = err; worstLine = `${m[1]} → ${who}: said ${num}${unit}, real ${real.toFixed(3)}km`; }
    }
  }
  ok(`every distance matches the site's own distanceKm (worst ${worst.toFixed(3)}km)`,
    worst <= 0.3, worstLine);

  console.log("\n── and which areas are near which ──");
  ok("the area-cluster index is there", /^## المسافات — وين الشي من الشي$/m.test(brief));
  const sharq = brief.match(/^- \*\*شرق\*\* ← ([^\n]+)/m);
  ok("شرق is told the capital is next door, not a different world",
    !!sharq && /مدينة الكويت/.test(sharq[1]), sharq?.[1]);
  ok("and الخيران is told it is on its own",
    /^- \*\*الخيران\*\* — لحالها/m.test(brief));

  // The one thing she must not do with a straight-line number.
  ok("she is forbidden from turning a distance into a driving time",
    /لا تقولين أبداً كم دقيقة بالسيارة/.test(brief));
  ok("and told the numbers are straight-line, not roads",
    /مسافة مستقيمة على الخريطة/.test(brief));
  void bySlug;
}

console.log("\n── she does not send anybody to a locked door ──");
{
  /**
   * سوق شرق emptied on 31 January 2026 and she went on recommending it until
   * December: the brief had no way to say a place was shut. `closed` in places.ts
   * is that way, and these hold what it must do. The place keeps its row — people
   * ask for it by name — and is in nothing she picks from.
   */
  const kb = readFileSync("docs/wain-ai-kb.md", "utf8");
  const blocks = places.split(/\n {2}\{\n/).slice(1);
  const get = (b, k) => (b.match(new RegExp(`^ {4}${k}:\\s*"([^"]*)"`, "m")) || [])[1];
  const shut = blocks.filter((b) => get(b, "closed")).map((b) => ({ name: get(b, "nameAr"), slug: get(b, "slug"), why: get(b, "closed") }));
  ok("there are shut places to hold this on", shut.length > 0);
  for (const [what, text] of [["the brief", committed], ["the knowledge base", kb]]) {
    const rowOf = (p) => (text.match(new RegExp(`^- \\*\\*${p.name}\\*\\* \\([^\\n]*\\n(?: {2}[^\\n]*\\n?)+`, "m")) || [""])[0];
    const unsaid = shut.filter((p) => !rowOf(p).includes("مسكّر، لا ترشّحينه") || !rowOf(p).includes(p.why));
    ok(`${what}: a shut place's row says so, and since when`, !unsaid.length, unsaid.map((p) => p.slug).join(", "));
    const offered = text.split("\n")
      .filter((l) => /^ {2}قريب منه: /.test(l) || (/^- \*\*.+\*\* \(\d+\) — /.test(l)))
      .filter((l) => shut.some((p) => l.split(/ — | · |: /).some((n) => n.replace(/ \([^)]*\)$/, "").trim() === p.name)));
    ok(`${what}: and it is in no list she picks from`, !offered.length, offered.slice(0, 2).join(" | ").slice(0, 300));
  }
  ok("she is told so in words", committed.includes("مكان مكتوب عنده «مسكّر» ما ترشّحينه أبداً") && kb.includes("ما ترشّحينه أبداً"));
  /* And what the two live agents are told. Both guides had learnt that سوق شرق is
     shut and the instructions beside them still gave it, three times, as the
     example of a good answer — until 2 January 2027, when the calls were about to
     be switched on again. An example outranks the rule beside it, so a shut
     place may not be named in them at all. */
  const prompts = ["shouq", "salem"].map((n) => [n, readFileSync(`docs/agent-live/prompts/${n}.txt`, "utf8")]);
  for (const [who, text] of prompts) {
    const named = shut.filter((p) => text.includes(p.name));
    ok(`${who}'s own instructions name no shut place`, !named.length, named.map((p) => p.name).join("، "));
    ok(`${who} is told what «مسكّر، لا ترشّحينه» means`, /«مسكّر، لا ترشّحينه» ما ترشّح(?:ين)?ه أبداً/.test(text));
  }
  const brief = committed.slice(committed.indexOf("## System prompt"), committed.indexOf("## First message"));
  ok("nor does the brief they are written from", brief.length > 5000 && !shut.some((p) => brief.includes(p.name)));
}

console.log("\n── and she has what people ask before they set out ──");
{
  /**
   * Hours, entry, phones, cafés and what is on, from data/. She used to be told to
   * send all of it to the place's own page.
   */
  const kb = readFileSync("docs/wain-ai-kb.md", "utf8");
  const data = (f) => JSON.parse(readFileSync(`data/${f}.json`, "utf8"));
  const digits = (s) => String(s).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
  const row = (slug) => kb.split("\n- **").find((b) => b.includes(`slug: \`${slug}\``)) ?? "";
  const facts = Object.entries(data("place-facts").places);
  ok("the hours are in the words she would say", row("kuwait-science-centre").includes("الدوام: كل يوم من ٩ الصبح لين ١٠ بالليل، والجمعة من ٢ الظهر"), row("kuwait-science-centre").slice(0, 600));
  const lost = facts.filter(([slug, f]) => (f.hoursAr && !/\n {2}الدوام: /.test(row(slug))) || (f.entryAr && !row(slug).includes(`الدخول: ${f.entryAr}`)) || ((f.phone ?? f.hotline) && !row(slug).includes(digits(f.phone ?? f.hotline))));
  ok("every hour, ticket and phone we have reaches her", !lost.length, lost.map(([s]) => s).join(", "));
  const made = facts.filter(([slug, f]) => (!f.hoursAr && /\n {2}الدوام: /.test(row(slug))) || (!f.entryAr && /\n {2}الدخول: /.test(row(slug))));
  ok("and a place we have none for has no such line", !made.length, made.map(([s]) => s).join(", "));
  const cafes = data("cafes").cafes.filter((c) => !kb.includes(c.knownForAr) || !kb.includes(c.name));
  ok("every café is there by name", !cafes.length, cafes.map((c) => c.id).join(", "));
  ok("and she is told they are not on wain's own map", /ولا\s+لها صفحة/.test(kb) && kb.includes("خرائط جوجل"));
  const on = data("trends").trends.filter((t) => !kb.includes(`**${t.titleAr}** — ${t.whatAr}`));
  ok("what is on is there, whole", !on.length, on.map((t) => t.id).join(", "));
  const undated = kb.slice(kb.indexOf("## شنو صاير")).split("\n").filter((l) => l.startsWith("- **"));
  ok("with its last day wherever it has one", undated.filter((l) => /آخر يوم/.test(l)).length === data("trends").trends.filter((t) => t.until).length);
  ok("and she is told to look at the date first", kb.includes("شوفي تاريخ اليوم قبل"));
}

console.log("\n── a place with nothing to say about it stops the build ──");
{
  // An empty highlightsAr is not caught by the emptiness sweep over strings,
  // and would ship as a bare «فيه: » — a heading promising detail with
  // nothing after it, which reads worse than no heading at all.
  const noHl = join(tmp, "places-nohl.ts");
  writeFileSync(noHl, places.replace(
    /^ {4}highlightsAr: \[[^\]]*\],$/m, "    highlightsAr: [],"));
  let threw = false;
  try { regenerate(noHl); } catch { threw = true; }
  ok("an empty highlights list is refused, not rendered as «فيه:»", threw);

  const noDesc = join(tmp, "places-nodesc.ts");
  writeFileSync(noDesc, places.replace(/^ {4}descriptionAr:\n {6}"[^"]*",$/m, ""));
  let threw2 = false;
  try { regenerate(noDesc); } catch { threw2 = true; }
  ok("and so is a missing description", threw2);
}

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED: " + fails.join(" | ")); process.exit(1); }
