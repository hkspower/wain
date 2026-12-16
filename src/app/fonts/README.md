# Fonts

Every face the site and the game use is a file in `files/`, declared in
`fonts.css`. Both are generated: run `node scripts/fetch-fonts.mjs` to
rebuild them, `--check` to verify them. They are committed on purpose: the
fonts used to come through `next/font/google`, which fetches them from
Google at build time, and Hostinger's build server cannot reach Google
Fonts (the 15 December deploy failed on exactly that). A build now needs no
network for type.

`fonts.css` also declares the `--ff-*` custom properties at `:root`. They
are the plain family names; `globals.css` composes the real stacks
(`--font-display`, `--font-arabic`, ...) from them, with the same names
again as fallbacks. The sets of glyphs are chosen by `unicode-range`, so a
family with a latin and an arabic file (Alexandria) uses each for its own
characters.

## What each family is for

| variable | family | job |
|---|---|---|
| `--ff-sans` | Plus Jakarta Sans | the site's body text (latin) |
| `--ff-display` | Barlow Condensed | racing display face: speed readouts, headings, the HUD's all-caps labels (400-700, italic too) |
| `--ff-arabic` | IBM Plex Sans Arabic | Arabic UI and HUD: engineered, a real weight range, legible at 11 px over a moving road |
| `--ff-arabic-display` | Cairo | Arabic headline moments (700, 900): the VS card, area names, race banners |
| `--ff-poster` | Dela Gothic One | latin poster face for hero moments only (VS card, result banner, champion screen); never the HUD |
| `--ff-arabic-poster` | Reem Kufi | the Arabic half of that pair, 40 px and up only |
| `--ff-arabic-sign` | Noto Naskh Arabic | in-world signage: Gulf road signs are naskh |
| `--ff-alexandria` | Alexandria | one family for both scripts, so bilingual lines such as "GARAGE الكراج" share one x-height and baseline |
| `--ff-site-display` | Big Shoulders | the website's headings and labels, matching the logo's wordmark |
| `--ff-site-mono` | Geist Mono | the website's small print, matching the logo |

Only the subsets the site needs are kept: latin for the latin faces, arabic
plus latin for the Arabic ones (their latin slice sets the spaces, digits and
punctuation inside Arabic text), both for Alexandria.

## Licence

All ten families are published under the SIL Open Font License 1.1, which
allows bundling and redistribution with a project like this one. The
licence text and copyright notices are with each family at
https://fonts.google.com/ (the "License" tab of the specimen page).

## Fallback faces

Each family (except Big Shoulders) also has a "Family Fallback" face: a
local system font (Arial, or Times New Roman for Naskh) scaled with
`size-adjust` and the ascent and descent overrides to the web font's own
metrics. They are copied from the CSS `next/font` used to emit, and they
matter for more than the moment before a file arrives: the Arabic files'
`unicode-range` excludes spaces, digits and punctuation, so those are set
in the fallback face, at the width the web font would have given them.
Without them the Arabic pages re-wrapped, because those characters fell
through to Plus Jakarta Sans.

## Files come from the same place `next/font` got them

Google picks the font build from the requesting browser. The script
sends the User-Agent that `next/font/google` sends (Chrome 104 on macOS),
and the 21 files are byte-identical to the ones the site was serving. A
newer Chrome's User-Agent gets a larger IBM Plex Sans Arabic with
different advance widths.
