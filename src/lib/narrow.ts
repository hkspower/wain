import { categories } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import type { SearchHit } from "@/lib/search";

/**
 * Where an answer ends, and what cuts it smaller (23 December, «improve
 * search»).
 *
 * The engine keeps every place that shares one word with the question, best
 * first. «مطعم رخيص بالسالمية» came back as 38 of the 52, twelve of them on
 * the map for being cheap and nothing else, and the four tabs over them said
 * what kind of record each row was («أماكن»، «تصنيفات»). `closeHits` finds
 * where the answer ends; the rest stays one tap away. `narrowings` offers cuts
 * a person would ask for: an area, a kind of place, inside, not dear.
 */

/** A place this far under the best match shares a word with the question and is not what was asked. */
export const CLOSE = 0.33;
/** The first few are always shown: the season and the price asked for reorder what the words scored. */
const ALWAYS = 3;

export function closeHits(all: SearchHit[]): { close: SearchHit[]; rest: SearchHit[] } {
  // Asked for an area and nothing else, its own row («السالمية — منطقة») leads
  // back to these same results, and every place in it is what was asked.
  const lead = all.find((h) => h.doc.kind === "place");
  const area = lead && all.find((h) => h.doc.kind === "area" && h.tokens.length >= lead.tokens.length)?.doc;
  const hits = all.filter((h) => h.doc !== area);
  const best = Math.max(0, ...hits.map((h) => (h.doc.kind === "place" ? h.score : 0)));
  const near = (h: SearchHit, i: number) => i < ALWAYS || h.score >= best * CLOSE || (area && h.doc.area === area.title);
  return { close: hits.filter(near), rest: hits.filter((h, i) => !near(h, i)) };
}

export interface Narrowing {
  id: string;
  label: string;
  n: number;
  /** An area is drawn with a pin, «مو غالي» with coins, «مكيّف» with the cool air, a kind of place with its own icon. */
  icon?: string;
  test: (p: Place) => boolean;
}

/** The most that fits a row a thumb swipes once. */
const MAX = 7;

/** The cuts worth offering: each leaves two places or more, and fewer than there are. */
export function narrowings(places: Place[]): Narrowing[] {
  const cut = (id: string, label: string, test: (p: Place) => boolean, icon?: string): Narrowing => ({
    id,
    label,
    n: places.filter(test).length,
    icon,
    test,
  });
  const most = (list: Narrowing[]) => list.sort((a, b) => b.n - a.n).slice(0, 3);
  const areas = most([...new Set(places.map((p) => p.areaAr))].map((a) => cut(`area:${a}`, a, (p) => p.areaAr === a, "pin")));
  const kinds = most(categories.map((c) => cut(c.id, c.ar, (p) => p.category === c.id, c.icon)));
  return [
    cut("cheap", "مو غالي", (p) => p.priceLevel === 1, "coins"),
    cut("indoor", "مكيّف", (p) => p.setting === "indoor", "cool"),
    ...areas,
    ...kinds,
  ]
    .filter((c) => c.n > 1 && c.n < places.length)
    .slice(0, MAX);
}
