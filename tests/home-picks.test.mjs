/**
 * The home page's quick picks under the hero (src/lib/home-picks.ts).
 *
 * Asked for on 9 December: three one-tap choices that fit the hour, from the
 * starter list the owner approved the same day. These hold what a pick has to
 * be at every one of the 288 moments (24 hours × 12 months): three different
 * picks, each from that list, each answering at least three places at that
 * hour, and nothing on the sea by day in summer — the rule /find's examples
 * already keep (find-moment.test.mjs).
 */
import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "wain-picks-"));
const bundle = (rel, name) => {
  const out = join(tmp, name);
  execSync(
    `npx -y esbuild ${JSON.stringify(join(ROOT, rel))} --bundle --format=esm ` +
      `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(out)} --log-level=error`,
    { cwd: ROOT, stdio: "pipe" }
  );
  return pathToFileURL(out).href;
};

let failed = 0, passed = 0;
const ok = (name, cond, detail = "") => {
  if (cond) passed++;
  else { failed++; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`); }
};

// The owner's list (9 December), word for word.
const APPROVED = ["ريوق", "غدا", "مول مكيّف", "مشي على البحر", "بحر عقب المغرب", "عشا", "سهرة", "مطعم", "مول"];

let picksFor;
try {
  ({ picksFor } = await import(bundle("src/lib/home-picks.ts", "picks.mjs")));
} catch (e) {
  ok("src/lib/home-picks.ts exists and exports picksFor", false, String(e.message).split("\n")[0]);
}
const { buildIndex, search } = await import(bundle("src/lib/search.ts", "search.mjs"));
const { places } = await import(bundle("src/lib/places.ts", "places.mjs"));
const { answerOrder } = await import(bundle("src/lib/answer-order.ts", "order.mjs"));
const index = buildIndex(places);

if (picksFor) {
  for (let month = 0; month < 12; month++) {
    for (let hour = 0; hour < 24; hour++) {
      const at = `month ${month + 1}, ${hour}:00`;
      const picks = picksFor(hour, month);
      ok(`${at}: three picks`, Array.isArray(picks) && picks.length === 3, JSON.stringify(picks));
      ok(`${at}: three different picks`, new Set(picks).size === picks.length);
      for (const q of picks) {
        ok(`${at}: «${q}» is on the approved list`, APPROVED.includes(q));
        const { hits, fallback } = answerOrder(q, search(q, index), index, places, { month, hour });
        ok(`${at}: «${q}» answers at least three places of its own`, !fallback && hits.length >= 3, `${hits.length}${fallback ? ' (fallback picks)' : ''}`);
      }
      const summer = month >= 5 && month <= 8;
      const day = hour >= 5 && hour < 16;
      if (summer && day) ok(`${at}: nothing on the sea by day in summer`, !picks.some((q) => q.includes("بحر")), JSON.stringify(picks));
    }
  }
}

console.log(`home picks: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
