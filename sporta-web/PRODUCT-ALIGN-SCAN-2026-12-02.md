# Product page alignment scan, 2026-12-02

Owner: "check product page alligment". Read only on the live site; one fix made in the repo (not deployed).

## How it was measured

- **The live compiled storefront** from a fresh read-only mirror (`scripts/live-mirror.mjs`: the shell, every chunk, the add-on files the live
  `index.html` links and the public API answers, fetched on the VPS on 2026-12-02 05:41 UTC). The pages ran with the **live add-on files as
  captured**. Three of them differ from the branch (`sporta-features.js`, `sporta-product-fix.css`, `sporta-shadows.css`: the branch has newer,
  undeployed work).
- `scripts/page-alignment-audit.mjs` on `/product/<many sizes>` (cagliari-calcio-sweatshirt-navy: base and a size picked), a sold-out product
  (denver-nuggets-cap-navy) and a low-stock one (sculpt-jacket-navy), Arabic and English, 320 / 360 / 390 / 430 / 768 / 1024 / 1280 / 1536 px:
  64 page states, 0 requests other than GET. A column measurement of every part of the page at 6 widths x 2 languages, and screenshots.
- Product photos are not in the mirror (the page shows its "photo coming soon" plate). The photo frame has a fixed shape, so the layout around
  it is the same.

## What is right (measured)

- **No sideways scroll** on any of the 64 states. No text in the wrong direction, no Arabic set left-to-right, no English set right-to-left.
- **One column edge for everything.** The brand line, title block, description, price, authenticity plate, sizes, fit, quantity and buy row,
  the delivery list and the action row all share the summary column's two edges at every width (for example 666 / 1242 px at 1280 English,
  38 / 614 px at 1280 Arabic, 16 / 374 px at 390). The gallery and the summary start at the same height (80 px at 1280).
- **Back** sits on the page's start edge, level with the gallery's outer edge (left in English, right in Arabic) at every width.
- The title is centred on its column, as the owner asked on 2026-11-19 ("center name"): at 1280 English its lines span 813-1094 px, centre 954 =
  the column's centre 954. The heart button sits in the end corner, out of the way.
- Sold-out and low-stock pages: same edges, nothing new.

## Defect found and fixed (repo, NOT deployed)

**The black Share / Copy link button showed no words** (live, every width, both languages). The button turns white for its words (SHARE 1122),
but the words and the icon are two spans inside it, and the shop-wide text colour rule (MONO-1112, `sporta-ui-colours.css`) paints every element
`#171a1e !important`: dark grey on black, about 1.2:1. Fix: SHARE 1202 in `sporta-product-fix.css`, one rule, the two spans take the button's own
colour (21:1). Proof: `npm run test:product-share-ink` (21 checks, ar + en, 390 + 1280 px, one mutant).

## Found, not changed (small, or the owner's call)

1. **The centred title has start-aligned lines around it.** The brand line above it, the one-line description and the price under it all start at
   the column edge, so the title floats in the middle of a block that otherwise reads from the edge. Two clean ways: centre the brand line,
   description and price as well (the block reads as one centred unit), or start-align the title again. Not changed: the owner asked for the
   centred title.
2. **Room under the size buttons.** The sizes panel has about 14 px above its title and about 46 px under the last row of sizes. The compiled page
   keeps that space for the "only N left" line, so the buttons below do not jump when a size is picked. Removing it would make them jump. Left as is.
3. **The two action buttons are not the same width** (WhatsApp 303 px, Copy link 260 px at 1280). They size to their words on purpose: equal halves
   would not fit the English WhatsApp label on a 360-390 px phone, so the row would stack there.
4. **Arabic icons sit about 2 px low** next to their words (delivery list, "Size guide", footer contact). The Arabic font's line box is taller than
   its letters. English lines up to under 1.5 px.
5. Related products: a two-line name starts about 11 px higher than its one-line neighbours (names are centred vertically in their slot, prices
   level). At 320-360 px some names are cut to two lines with an ellipsis ("Cloudsoft Jacket - Cherry..."): the colour falls off.

## Tools

- `scripts/live-mirror.mjs` (new): read-only mirror of the live client for the real-app suites; `PART=k/n` runs, `--unpack` joins them.
- Live server for the mirror with the captured add-ons: `scratchpad/ed/live-serve.mjs` (scratch, not committed).
