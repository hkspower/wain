// The website's icon pack: one set of line icons on a 24-unit grid, drawn once.
//
// Every emoji on the site (the place categories, the places themselves, the
// rating star, the map pin, the section headings) was a full-colour cartoon
// from whichever font the visitor's system supplied, a different one on every
// machine. These replace them: one stroke weight, round caps and joins, the
// current text colour, so each icon takes the colour of the line it sits in.
//
// `body` is the SVG inner markup, written as plain strings so the same source
// feeds the React component (src/components/SiteIcon.tsx), the SVG files and
// the sprite (tools/icons/build-icon-pack.mjs). Only path, circle, ellipse,
// rect, line and polyline with plain attributes are used: the component
// parses exactly those.
//
//   fill:   the icon is a solid shape (the rating star, the heart): it is drawn
//           with `fill="currentColor"` as well as the stroke.
//   colour: the icon carries its own colours (the flag of Kuwait) and ignores
//           the text colour.

export interface SiteIconDef {
  /** SVG inner markup on a 24x24 grid. */
  body: string;
  /** Solid shape: fill with the text colour too. */
  fill?: boolean;
  /** Carries its own colours; not a line icon. */
  colour?: boolean;
  /** What it is, for the pack's sheet and its file names. */
  label: string;
  /** Group on the sheet. */
  group: "places" | "interface" | "features";
}

export const SITE_ICONS: Record<string, SiteIconDef> = {
  // ---- places: the six categories and the places themselves ----
  tower: {
    label: "Kuwait Towers",
    group: "places",
    body:
      '<circle cx="9" cy="9" r="2.6"/>' +
      '<path d="M9 2.5v3.9M9 11.6 8 21M9 11.6 10 21"/>' +
      '<circle cx="16" cy="13.5" r="1.7"/>' +
      '<path d="M16 8.5v3.3M16 15.2 15.3 21M16 15.2 16.7 21M4 21h16"/>',
  },
  cup: {
    label: "Coffee cup",
    group: "places",
    body:
      '<path d="M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9Z"/>' +
      '<path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c0 1.2 1 1.3 1 2.5M12 3.5c0 1.2 1 1.3 1 2.5M4 21h13"/>',
  },
  bag: {
    label: "Shopping bag",
    group: "places",
    body: '<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  },
  umbrella: {
    label: "Beach umbrella",
    group: "places",
    body:
      '<path d="M3 12c0-4.5 4-8 9-8s9 3.5 9 8H3Z"/>' +
      '<path d="M12 12v8M9.5 20h5M3 21h3M18 21h3"/>',
  },
  masks: {
    label: "Theatre masks",
    group: "places",
    body:
      '<path d="M3.5 4h8.5v5.5a4.25 4.25 0 0 1-8.5 0V4Z"/>' +
      '<path d="M5.8 8h.01M9.7 8h.01M6 10.4a2.2 2.2 0 0 0 3.5 0"/>' +
      '<path d="M13 11h8v5a4 4 0 0 1-8 0v-5Z"/>' +
      '<path d="M15.2 14.5h.01M18.8 14.5h.01M15.3 18a2 2 0 0 1 3.4 0"/>',
  },
  ferris: {
    label: "Ferris wheel",
    group: "places",
    body:
      '<circle cx="12" cy="10" r="7"/><circle cx="12" cy="10" r="1"/>' +
      '<path d="M12 3v14M5 10h14M7 5l10 10M17 5 7 15M12 10 7 21M12 10l5 11M5 21h14"/>',
  },
  lantern: {
    label: "Lantern",
    group: "places",
    body:
      '<path d="M9 5h6c2 3 2 9 0 12H9C7 14 7 8 9 5Z"/>' +
      '<path d="M12 2v3M10 17v2.5h4V17M10.2 5.6 9.4 16.6M13.8 5.6l.8 11"/>',
  },
  tree: {
    label: "Tree",
    group: "places",
    body:
      '<path d="M12 3c3.3 0 5 2.3 5 4.6 1.6.7 2.5 2.3 2.5 3.9 0 2.5-2 4-4.2 4H8.7C6.5 15.5 4.5 14 4.5 11.5c0-1.6.9-3.2 2.5-3.9C7 5.3 8.7 3 12 3Z"/>' +
      '<path d="M12 15.5V21M12 18l3-2.5M8 21h8"/>',
  },
  mosque: {
    label: "Mosque",
    group: "places",
    body:
      '<path d="M7.5 13a4.5 4.5 0 0 1 9 0"/><path d="M12 5.5v3"/>' +
      '<path d="M6 13h12v8H6Z"/><path d="M10.5 21v-3.5a1.5 1.5 0 0 1 3 0V21"/>' +
      '<path d="M3 21V9.2L4.5 7 6 9.2V21M18 21V9.2L19.5 7 21 9.2V21"/>',
  },
  sailboat: {
    label: "Sailboat",
    group: "places",
    body:
      '<path d="M12 3v13H5.5L12 3Z"/><path d="M12.5 7l6 9h-6"/>' +
      '<path d="M4 18h16l-2.5 3h-11L4 18Z"/>',
  },
  mirror: {
    label: "Mirror",
    group: "places",
    body:
      '<path d="M12 2.5c3.4 0 5.5 3 5.5 7s-2.1 7-5.5 7-5.5-3-5.5-7 2.1-7 5.5-7Z"/>' +
      '<path d="M12 16.5V21M8.5 21h7M9.8 7.5a3 3 0 0 1 1.7-1.7"/>',
  },
  coaster: {
    label: "Roller coaster",
    group: "places",
    body:
      '<path d="M3 19C3 10 5.5 5 8 5s3.5 6 5.5 10c1.2 2.4 3 2.5 5 0"/>' +
      '<path d="M6 19v-6M9.5 19V9M13 19v-3M2 21h20"/>',
  },
  vase: {
    label: "Heritage vase",
    group: "places",
    body:
      '<path d="M9 3h6M10 3v3c-3 1-4 4-4 7 0 4 2.5 8 6 8s6-4 6-8c0-3-1-6-4-7V3"/>' +
      '<path d="M6.3 12h11.4"/>',
  },
  island: {
    label: "Island palm",
    group: "places",
    body:
      '<path d="M5 21c1.5-3 5-4 7-4s5.5 1 7 4M3 21h18"/>' +
      '<path d="M12 17c0-3 .5-6 2-9"/>' +
      '<path d="M14 8c-1-3-4-4-7-3M14 8c0-3 1-5 4-6M14 8c2-1 5-.5 7 2M14 8c-3 .5-4 3-4 5"/>',
  },

  // ---- interface: ratings, places, search, status ----
  star: {
    label: "Rating star",
    group: "interface",
    fill: true,
    body: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/>',
  },
  pin: {
    label: "Map pin",
    group: "interface",
    body: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  },
  search: {
    label: "Search",
    group: "interface",
    body: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
  },
  compass: {
    label: "Compass",
    group: "interface",
    body: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  },
  heart: {
    label: "Heart",
    group: "interface",
    fill: true,
    body: '<path d="M12 20.5S3.5 15 3.5 8.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.5 1.9C20.5 15 12 20.5 12 20.5Z"/>',
  },
  flag: {
    label: "Race flag",
    group: "interface",
    body: '<path d="M5 21V3M5 4h13l-2.5 4 2.5 4H5"/>',
  },
  lock: {
    label: "Lock",
    group: "interface",
    body: '<path d="M6 11h12v9H6Z"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2"/>',
  },
  check: {
    label: "Check",
    group: "interface",
    body: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  },
  sparkle: {
    label: "Sparkle",
    group: "interface",
    body:
      '<path d="m11 4 1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8L11 4Z"/>' +
      '<path d="M19 15v4M17 17h4"/>',
  },
  coins: {
    label: "Price",
    group: "interface",
    body:
      '<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z"/>' +
      '<path d="M4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5"/>',
  },
  clock: {
    label: "Clock",
    group: "interface",
    body: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  },
  empty: {
    label: "Nothing found",
    group: "interface",
    body: '<path d="m4 8 2-4h12l2 4v11H4V8Z"/><path d="M4 8h16M9.5 12.5l5 5M14.5 12.5l-5 5"/>',
  },
  "flag-kw": {
    label: "Flag of Kuwait",
    group: "interface",
    colour: true,
    body:
      '<rect x="3" y="5" width="18" height="4.7" fill="#007a3d" stroke="none"/>' +
      '<rect x="3" y="9.7" width="18" height="4.6" fill="#f5f5f5" stroke="none"/>' +
      '<rect x="3" y="14.3" width="18" height="4.7" fill="#ce1126" stroke="none"/>' +
      '<path d="M3 5l4.5 4.7v4.6L3 19Z" fill="#111111" stroke="none"/>',
  },

  // ---- features: the cards on the home and about pages ----
  flash: {
    label: "Flash",
    group: "features",
    body: '<path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z"/>',
  },
  wrench: {
    label: "Wrench",
    group: "features",
    body: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6 2.4-2.6Z"/>',
  },
  rain: {
    label: "Rain",
    group: "features",
    body:
      '<path d="M7 16a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.6A3.5 3.5 0 0 1 17.5 16Z"/>' +
      '<path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>',
  },
  moon: {
    label: "Night",
    group: "features",
    body: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>',
  },
  speech: {
    label: "Speech",
    group: "features",
    body: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12h5"/>',
  },
  bulb: {
    label: "Idea",
    group: "features",
    body:
      '<path d="M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3Z"/>' +
      '<path d="M9.5 19h5M10.5 21.5h3"/>',
  },
};

/**
 * The emoji the site's copy and data carry, mapped to the icon that replaces
 * them, so the data (src/lib/places.ts) keeps its emoji and the pages draw the
 * icon. Both spellings of an emoji (with and without the variation selector)
 * map the same.
 */
const EMOJI_PAIRS: Array<[string, string]> = [
  ["🗼", "tower"],
  ["☕", "cup"],
  ["🛍", "bag"],
  ["🏖", "umbrella"],
  ["🎭", "masks"],
  ["🎡", "ferris"],
  ["🏮", "lantern"],
  ["🌳", "tree"],
  ["🕌", "mosque"],
  ["⛵", "sailboat"],
  ["🪞", "mirror"],
  ["🎢", "coaster"],
  ["🏺", "vase"],
  ["🏝", "island"],
  ["⭐", "star"],
  ["📍", "pin"],
  ["🔎", "search"],
  ["🧭", "compass"],
  ["❤", "heart"],
  ["🏁", "flag"],
  ["🔒", "lock"],
  ["✓", "check"],
  ["✨", "sparkle"],
  ["💰", "coins"],
  ["🕐", "clock"],
  ["🕛", "clock"],
  ["🤷", "empty"],
  ["🇰🇼", "flag-kw"],
  ["💡", "flash"],
  ["🛠", "wrench"],
  ["🌧", "rain"],
  ["🌙", "moon"],
  ["🗣", "speech"],
];

export const ICON_FOR_EMOJI: Record<string, string> = Object.fromEntries(
  EMOJI_PAIRS.flatMap(([e, n]) => [
    [e, n],
    [`${e}️`, n],
  ]),
);

/** The icon name for an emoji, or undefined for one the pack does not cover. */
export function iconNameFor(emoji: string): string | undefined {
  return ICON_FOR_EMOJI[emoji];
}
