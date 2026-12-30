import { viewOf } from "@/lib/app-view";

/**
 * This tab's history, numbered.
 *
 * Every entry the site adds carries its own number, and a place's also says
 * which entry it was opened over. So «is the page behind this one ours» and
 * «how many steps down is the list» are read off the entry on the screen. Both
 * were counted from address changes until 23 December, and the count drifted
 * on a Forward, a link to «#share» or a place reached again with Back: × then
 * left a dark, dead screen, or left the site.
 *
 * Kept in history.state, the one store that follows Back, Forward and a reload.
 */
interface Step {
  i: number;
  /** A place's: the entry it was opened over. None on a place opened by a link. */
  under?: number;
  /** The first word of a question was typed over the entry before this one. */
  typed?: true;
  /** The phone's search sheet, open over the entry before this one: the same
   *  page, there for Back to close. Whatever is opened next takes its place. */
  sheet?: true;
}
const KEY = "wain";
let counting = false;
let popped = false;
const backs = new Set<(from: number) => void>();

export const step = (): Step => (history.state?.[KEY] as Step | undefined) ?? { i: 0 };

/** For pushState: this entry is the first word of a question. A new object each
 *  time, because the router writes its own fields into the one it is handed. */
export const typedOver = () => ({ [KEY]: { typed: true } });
/** For pushState: the search sheet, over the page that is there. For
 *  replaceState: the sheet, in the place of the question it was opened to change. */
export const sheetOver = () => ({ [KEY]: { sheet: true } });

/** The entry on the screen was reached with Back or Forward. */
export const cameBack = () => popped;
/** Calls `fn` on Back and Forward with the number of the entry that was left.
 *  A popstate listener of one's own cannot ask: a window calls its listeners
 *  in the order they were added, and the numbering may come after. */
export function onBack(fn: (from: number) => void): () => void {
  backs.add(fn);
  return () => void backs.delete(fn);
}

/**
 * Numbers every entry from here on. Once, from the root layout, over whatever
 * the browser or the router has put on `history`: the router's own pushes go
 * through these too, and an entry keeps its number when it is written again.
 */
export function countSteps(): void {
  if (counting) return;
  counting = true;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  let last = history.state;
  history.pushState = (data, unused, url) => {
    const from = step();
    const { typed, sheet } = (data?.[KEY] ?? {}) as Partial<Step>;
    const i = from.sheet ? from.i : from.i + 1;
    const next: Step = { i, ...(typed && { typed }), ...(sheet && { sheet }) };
    if (viewOf(new URL(url ?? "", location.href).pathname) === "place") next.under = viewOf(location.pathname) === "place" ? from.under : i - 1;
    popped = false;
    (from.sheet ? replace : push)({ ...data, [KEY]: next }, unused, url);
    last = history.state;
  };
  history.replaceState = (data, unused, url) => {
    const from = step();
    const moved = from.sheet && url && new URL(url, location.href).href !== location.href;
    const next: Step = data?.[KEY]?.sheet ? { i: from.i, sheet: true } : moved ? { i: from.i } : from;
    replace({ ...data, [KEY]: next }, unused, url);
    last = history.state;
  };
  history.replaceState(history.state, "");
  window.addEventListener(
    "popstate",
    () => {
      if (!history.state) return;
      popped = true;
      const from = last?.[KEY]?.i ?? 0;
      last = history.state;
      backs.forEach((fn) => fn(from));
    },
    true
  );
  // A link to a part of the page («تخطَّ إلى المحتوى») is an entry the browser
  // adds by itself, with nothing on it. The router ignores a Back to one of
  // those, and the page stayed on what had been left.
  window.addEventListener("hashchange", () => {
    if (!history.state) replace({ ...last, [KEY]: { ...last?.[KEY], i: (last?.[KEY]?.i ?? 0) + 1 } }, "");
  });
}
