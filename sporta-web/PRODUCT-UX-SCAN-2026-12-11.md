# Product page UX scan, 2026-12-11

Scope: the product page `/product/<slug>` of the live shop. Read-only throughout: GET only, no sign-in, no order, no form, no click,
no POST. Live numbers were measured on the VPS (Chromium, one-shot jobs, deleted afterwards). Local traces used a captured copy of the
live build served with the repo's add-ons; its product data are a fixture, so local numbers differ from live. Chromium only: not seen on
a real phone, in Safari or in Firefox.

## Live numbers

Layout shift (CLS, lower is better), read at page load:

| Product | 390 ar | 390 en | 768 ar | 768 en | 1280 ar | 1280 en |
|---|---|---|---|---|---|---|
| cloudsoft-jacket-army-green | 0.0057 | 0.0133 | 0.0496 | 0.0514 | 0.0129 | 0.0116 |
| denver-nuggets-cap-navy (one size, sold out) | 0.0008 | 0.0012 | 0.0766 | 0.0826 | 0.0452 | 0.0479 |
| vanquish-tank-navy | 0.0016 | 0.0018 | 0.0135 | 0.0142 | 0.0085 | 0.0087 |
| cloudsoft-leggings-navy | not measured | 0.0064 | 0.0592 | 0.0531 | 0.0115 | 0.0117 |

- Sideways scroll: none on the jacket at any width.
- Largest contentful paint on the jacket at 390 px: 570 to 588 ms. The cap at 390 ar gave 3,206 ms on its first page of the run (cold
  cache; its other pages 550 to 820 ms). One sample: rerun before acting on it.
- Above the fold on a 390 px phone: price, title, first photo and the Add button (in the fixed bar, 73 px tall, y 771 to 844).
- Keyboard and structure (`scripts/live-product-ux-check.mjs`): cagliari-calcio-sweatshirt-navy, 4 pages: 0 of 30 keyboard stops without
  a visible ring, 0 unnamed controls, one h1, no skipped heading levels, the fixed bar not over a footer link, 0 page errors, 0 console
  errors, 0 answers of 400 or more. The same checks on the cap, vanquish and leggings pages: no focus gaps, no unnamed controls, one h1,
  no errors.
- Sizes: cagliari has 8 size buttons, all with a pressed state, one disabled with its sold-out words. Vanquish has 8 sizes, 7 sold out with
  their words. The leggings page: the size check found one size button; not investigated.

## The PRODUCT ACTIONS row (PRODUCT ACTIONS 1213)

Correction: the earlier reading, that the row drives the largest tablet shift, was wrong. Two different things had been mixed up.

- The live row is never removed. Three live runs of `scripts/live-pact-trace.mjs` (cap 768 en, cagliari 768 en, cap 390 ar): the row is
  added once and no removal happens. The "removed, then reappears" reading came from layout-shift sources with a rect of 0. Those entries
  also appear on elements that stay in the document (the footer and grid cards in the same runs), so a rect of 0 is not a removal.
- The row's arrival does move content on the live build. On the cap at 768 px (English), the row was added at 3,884 ms and the related
  grid moved 736 to 797 px in the next layout (CLS 0.0154). The row was placed one animation frame after the summary, so the layout had
  already drawn the summary without it. The 224 px growth above the list, at about 3,962 ms (CLS 0.0646 with the list, the row and its
  icons), is compiled content; the row moved with the list.
- The captured build does not show that step: there the list and the row share a frame. On it, total CLS with the row on and off is the
  same or lower with the row on: cap 768 en 0.1296 on, 0.1703 off; cap 768 ar 0.1224 on, 0.1275 off; cap 390 en 0.0245 and 0.0247;
  cagliari 768 en 0.0185 both ways; cagliari 390 ar 0.0091 both ways. "Off" is the row's block returning at once when
  `window.__sportaProductActions` is set.
- Fixed in `sporta-web/public/sporta-features.js` (not deployed): the body watcher now places the row at once, in the same task as the
  change that brought the summary in, before the browser's next layout. The labels still follow in a frame. New suite
  `npm run test:product-actions-place` (4 checks on the compiled storefront: the row is taken out and put back as the same node, right
  after the list, in one microtask turn; two mutants, a body watcher that waits for a frame and no body watcher, both turn it red).
  Neighbour suites on this tree: `test:product-ux-1120` 177 ok / 14 failed (the same 14 as at HEAD: 13 data failures and the layout-shift
  reading 0.0049, which the captured build cannot show), `test:product-share-ink` 29, `test:product-layout` 98,
  `test:product-shape-1119` 48, `test:product-brand-1118` 22 / 2 (the two failures recorded before this change), `test:js-guard` 46,
  `release-gate-test` 203 / 0.
- Expected on the live build after a deploy, not measured yet: the row's arrival adds no layout shift, and the trace shows the row added in
  the same frame as the list. Run `scripts/live-pact-trace.mjs` again after the deploy to confirm.

## Findings not fixed here

1. Compiled page, not the add-on files. The brand plate's text moves 41 px when the plate's own content arrives; the related grid re-lays
   out its photos; the sizes block grows about 50 px at 768 px; an icon grows from 0 to 16 px; on the leggings page the text and button rows
   move 51 px. Reserving space for these needs the compiled markup changed (a storefront replacement) or an add-on rule with measured heights.
2. Bestseller pill: 11.2 px at 390 and 768 px, 11.6 px at 1280 px (below the 12 px floor the other labels keep). A small add-on CSS change.
3. AHED brand logo: a 1000 x 270 PNG (data URI) drawn at about 93 to 105 px. Heavy for a small box. Upload a smaller logo in /backends, Brands.
4. The struck "ONE" size label on the cap measures 0 px wide. Not investigated.
5. A zero-size "Add" button is flagged at every width on the jacket page. It takes no keyboard stop, so it is probably a hidden duplicate; not verified.
6. Still open from the 2026-12-02 scan, not re-measured today: a centred title among start-aligned lines; room under the sizes; the WhatsApp
   button 303 px against Copy link 260 px; Arabic icons about 2 px low; related product names truncated at 320 to 360 px.

## Live trace of the row (2026-12-11, read-only job on the VPS, deleted afterwards)

| Run | Row added | Row removed | Layout shifts over 0.002 |
|---|---|---|---|
| denver-nuggets-cap-navy, 768 px, English | 1 | 0 | 4 |
| cagliari-calcio-sweatshirt-navy, 768 px, English | 1 | 0 | 2 |
| denver-nuggets-cap-navy, 390 px, Arabic | 1 | 0 | 3 |

After the summary rendered, the list and the title were present in every frame. The probe was `scripts/live-pact-trace.mjs` at commit
`e864a810`, fetched by the job at that commit.

## Changes in this session

- `sporta-web/scripts/live-pact-trace.mjs` (new, read-only): the row's timeline while a product page loads. Commit `e864a810`.
- `sporta-web/public/sporta-features.js`, the PRODUCT ACTIONS block: the body watcher places the row at once (`place()`), not a frame later.
  Not deployed.
- `sporta-web/scripts/product-actions-place-test.mjs` (new, 4 checks, two mutants), registered in `package.json` and in the storefront lane
  of `ops/release/gate.config.json`. `scripts/product-ux-1120-test.mjs`: the mutant "no observer wakes the row" now cuts both watchers
  (`featMulti`), since the head watcher also redraws the row on in-app navigation.
- Storefront files that are NOT live: `sporta-features.js` also carries TRACK INPUT 1121 (commit `391bf7f0`, with `sporta-shadows.css`), the
  one change to that file since the copy that is live. A deploy of the row fix therefore ships the track-order label too.
- No storefront or add-on file in production changed in this session.

## Reproduce

- Live audit: `SLUGS=denver-nuggets-cap-navy node scripts/live-product-audit.mjs` (GET only).
- Keyboard and structure check: `SLUGS=cagliari-calcio-sweatshirt-navy node scripts/live-product-ux-check.mjs`.
- Row timeline: `node scripts/live-pact-trace.mjs denver-nuggets-cap-navy:en:768` (or `BASE=...` for a local copy).
- Placement proof on the captured build: `npm run test:product-actions-place`.
