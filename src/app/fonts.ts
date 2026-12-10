import {
  Plus_Jakarta_Sans,
  Barlow_Condensed,
  IBM_Plex_Sans_Arabic,
  Cairo,
  Noto_Naskh_Arabic,
  Alexandria,
  Dela_Gothic_One,
  Reem_Kufi,
  Big_Shoulders,
  Geist_Mono,
} from "next/font/google";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--ff-sans",
});

// Racing display face: condensed, italic-capable — speed readouts,
// headings and the HUD's all-caps labels.
const barlow = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--ff-display",
});

// Arabic is not one job, so it is not one face.
//
// UI and HUD: IBM Plex Sans Arabic — engineered rather than decorative,
// with a real weight range and the same technical temperament as the
// Latin racing UI it sits beside. Legible at HUD sizes, which the old
// Kufi was not: kufi's uniform strokes and low contrast blur together
// at 11px over a moving road.
const plexAr = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--ff-arabic",
});

// Headline moments — the VS card, area names, race banners. Cairo at
// 900 has the mass to stand next to Barlow Condensed's italic caps
// without either side looking like an afterthought.
const cairo = Cairo({
  subsets: ["arabic"],
  weight: ["700", "900"],
  variable: "--ff-arabic-display",
});

// THE POSTER PAIR — hero moments only, and never the HUD.
//
// Everything above is a working face: it has to survive 11px over a
// moving road with tabular figures. These two are the opposite job —
// the VS card, the result banner, the champion screen, the places where
// the game shouts once and then gets out of the way — and they are
// chosen for a Japanese street-racing poster rather than for an
// instrument cluster.
//
// Dela Gothic One is a Japanese display gothic, and its LATIN is what is
// loaded here: the heavy squared-off poster letterform that this whole
// genre is set in, from a foundry that draws it for kana first. The
// japanese subset is deliberately not requested — it is megabytes, this
// game already carries six faces and a 3D world, and there is no kana in
// the interface to justify it. If kana is ever set here, that subset
// comes with it rather than falling through to whatever the machine has.
const dela = Dela_Gothic_One({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--ff-poster",
});

// And the Arabic half of that pair, because a poster in one script and a
// UI face in the other is not a lockup.
//
// Kufi, which the note under plexAr rejects by name — "kufi's uniform
// strokes and low contrast blur together at 11px over a moving road".
// That is true and it is an argument about SIZE, not about kufi. These
// are 40px and up, where uniform strokes and low contrast read as a
// carved banner, and kufi's angularity is the closest thing Arabic has
// to the squared-off mass of a heavy Japanese gothic. It is used nowhere
// small, which is what keeps both statements true at once.
const reem = Reem_Kufi({
  subsets: ["arabic"],
  weight: ["700"],
  variable: "--ff-arabic-poster",
});

// Signage inside the world. Gulf road signs are naskh, not sans — the
// gantries, kilometre markers and roundabout boards read as real Kuwaiti
// street furniture in it and as a UI element in anything else.
const naskh = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--ff-arabic-sign",
});

// One family that speaks both languages.
//
// Every other face here is good at one script and borrows a stranger
// for the other: Plus Jakarta Sans has no Arabic, IBM Plex Sans Arabic
// has Latin but it is not the Latin the UI is set in. That is invisible
// in a paragraph and obvious in this game, where the two scripts sit
// INSIDE each other — "GARAGE الكراج", "Stake — مبلغ السباق" — on one
// line, at one size, sharing a baseline. Two families cannot agree
// about x-height, stroke weight or how far above the line a cap sits,
// so every one of those pairs is a small mismatch.
//
// Alexandria is drawn for both, so a bilingual pair is one typeface
// setting one line. Loaded as a variable font — one file covering
// 100 to 900 — because the alternative is picking three static weights
// and finding the fourth is the one a card needs.
// The logo's own faces, for the website's headings and labels only: the
// wordmark is set in Big Shoulders and its small print in Geist Mono, so
// the page and the mark share a voice. The game keeps its own stack.
const bigShoulders = Big_Shoulders({
  subsets: ["latin"],
  // The build looks up this face's fallback metrics and the lookup fails
  // intermittently ("Failed to find font override values"). Without the
  // override the page falls back to the stack in globals.css instead.
  adjustFontFallback: false,
  weight: ["600", "700", "800"],
  variable: "--ff-site-display",
});
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--ff-site-mono",
});

const alexandria = Alexandria({
  subsets: ["latin", "arabic"],
  variable: "--ff-alexandria",
});

/** The class list on <html>: every face as a CSS variable. */
export const fontClassNames = `${jakarta.variable} ${barlow.variable} ${plexAr.variable} ${cairo.variable} ${naskh.variable} ${alexandria.variable} ${dela.variable} ${reem.variable} ${bigShoulders.variable} ${geistMono.variable}`;
