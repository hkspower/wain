/**
 * The first thing on a page whose content the one-screen app draws around it.
 *
 * The router scrolls to the first element of the page it opened. On the home
 * page that would be «كيف يشتغل وين؟», 52 places down, so opening «/» from
 * another page landed at the bottom of it. This is a line at the very top of
 * the document for it to find instead.
 */
export default function PageStart() {
  return <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px" />;
}
