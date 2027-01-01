# Brand source

The masters. **Design sources, not site assets**: nothing on wainkw.com links to
them, so they live outside `public/` and are never uploaded.

## `logo/` — the logo, from the owner, 22 December

The word «وين», whose و is a map pin. SVG, in colour, on dark, white and black:
the Arabic word, the English one, both together, and the pin alone. The brand
sheet (`wain-brand-sheet.png`) has the five colours and the two rules: keep the
width of the pin's eye clear on every side, and never the word under 56px wide —
below that it is the pin alone.

What is made from it:

- **The site's own files**, copied as they came: `src/app/icon.svg`,
  `favicon.ico`, `apple-icon.png` and `public/brand/app-icon-{192,512,maskable-512}.png`
  (the installed app and Android's shortcut).
- `public/og.jpg`, the picture a shared link shows, came as he made it too.
  `npm run og` draws it since 23 December, the same picture with its two lines
  in the site's new font.
- `src/components/WainLogo.tsx` **is** the logo a page draws, the same shapes.
  `scripts/lib/logo.mjs` reads it for the share cards (`npm run og`) and the
  design boards, and stops if it no longer matches the files here.
- `npm run icon:app` draws the stores' icons, the iPhone's dark and tinted
  ones, and every launch screen. Android's icon is his vector, unchanged.
- `play-store-512.png` is for the Play Store listing; nothing reads it.

## `previous-logo/`

The mark until 22 December (Kuwait's outline with a pin on it). Nothing uses it.

## `shouq.jpg`, `salem.jpg`

شوق and سالم at full size (1280×720). The pages draw their faces alone, cut
from these at two sizes by `npm run faces` (`public/find/`): a small one for
the chat and the cards, and a big one for the call screen and her page. Hers
left the repository with the page that showed her whole (2 October) and came
back on 1 January, to be cut from.

## `home-hero.png`

The home page's picture (1080×1920), supplied by the owner on 2 October. His new
logo went onto it on 22 December, in the place of the old word; the rest is as
it was. Nothing serves this file: `npm run home-hero` writes the AVIF/WebP sizes
the site serves (`public/home/`: the rows the page shows, enlarged with their
edges kept) and the app's copy (`flutter_app/assets/img/home-hero.webp`, the
whole picture) from it. Replacing it means
re-measuring the sun in `scripts/gen-home-hero.mjs`; `audit:home-hero`
re-measures the disc and stops if the numbers no longer fit the picture.

## `public/brand/kuwait-mix.png`

Kuwait's landmarks on one line, with the flag, drawn by `npm run og` from the
places' own drawings (until 23 December it had line art of its own, in
`scripts/og-compose.html`). **Nothing on the site links to it**; it is kept at a stable public address on purpose, so it can be
shared directly. `scripts/audit-assets.mjs` names it as such rather than
reporting it as dead weight.
