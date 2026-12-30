// The hero fix as exact text changes to the built site: the page (html), its flight data (rsc, and the copy inside the html) and the menu's script.
const HERO = "max(54svh, 19rem)", FADE = "linear-gradient(#000 80%, transparent)";
export const RULES = [
  ["dashes start past the badge", 'M-145 -2627V2627M145 -2627V2627', 'M-145 -142V-2627M-145 142V2627M145 -142V-2627M145 142V2627'],
  ["height, html", '<section class="street-hero">', `<section class="street-hero" style="min-height:${HERO}">`],
  ["height, flight", '{"className":"street-hero","children"', `{"className":"street-hero","style":{"minHeight":"${HERO}"},"children"`],
  ["fade, html", 'class="street-hero__art">', `class="street-hero__art" style="-webkit-mask-image:${FADE};mask-image:${FADE}">`],
  ["fade, flight", '"className":"street-hero__art","children"', `"className":"street-hero__art","style":{"WebkitMaskImage":"${FADE}","maskImage":"${FADE}"},"children"`],
];
const esc = (s) => JSON.stringify(s).slice(1, -1);
export function patch(text) { const seen = {}; for (const [n, a, b] of RULES) for (const [x, y] of [[a, b], [esc(a), esc(b)]]) { if (x === a && y === b && esc(a) === a || x !== y) { const c = text.split(x).length - 1; if (c) { text = text.split(x).join(y); seen[n] = (seen[n] ?? 0) + c; } } if (esc(a) === a) break; } return { text, seen }; }
export const NAV = [['className:"hidden text-sm font-medium text-white/85 sm:inline"', 'className:"hidden text-sm font-medium text-white/85 lg:inline"'], ['class="hidden text-sm font-medium text-white/85 sm:inline"', 'class="hidden text-sm font-medium text-white/85 lg:inline"']];
