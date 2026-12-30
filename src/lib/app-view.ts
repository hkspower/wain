/**
 * Which part of the one-screen app an address is, and how to move inside it.
 *
 * Since 23 December the home page, the full list, a category, a search and the
 * map are one screen (components/app/WainApp.tsx), and a place opened from it
 * slides up over it. Each still has its own address, so a link in WhatsApp, a
 * reload and the phone's Back all work: this file is the one reading of those
 * addresses, for the app, the tab bar and the frame that holds them.
 *
 * No imports, on purpose: the tab bar is in the root layout, so whatever this
 * file pulls in is on every page.
 */
export type AppView = "list" | "map" | "place" | "other";

export function viewOf(pathname: string): AppView {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/" || p === "/explore" || p === "/search") return "list";
  if (p === "/map") return "map";
  return /^\/places\/[^/]+$/.test(p) ? "place" : "other";
}

/**
 * The address of each view with what is searched or chosen on it now, so a tap
 * on the other tab shows the same results the other way, and coming back from
 * سالم's chat finds the list as it was left.
 */
export const at = { list: "/", map: "/map/" };

let mover: ((url: string) => void) | null = null;

/** The app takes over moves between its own views while it is on the page. */
export function setMover(fn: ((url: string) => void) | null): void {
  mover = fn;
}

/** Move inside the app without leaving the page. False when it is not open. */
export function moveInApp(url: string): boolean {
  if (!mover) return false;
  mover(url);
  return true;
}
