# Sporta — colour, type and layout

The rules the site is actually built on, and the measurements behind them.
Everything here is checked by `npm run test:contrast`, which walks the real page
in a real browser in **both themes and both languages** and fails the build on
anything under WCAG AA. If a rule below and the code disagree, the test says
which.

---

## 1. The one-orange rule

This is the whole colour scheme in one sentence:

> **One orange, the logo's `#FF7B17`, on every fill; one darker step, `#B34D00`,
> for words on a light ground; charcoal `#171A1E` for the page.** Dark text sits
> on the orange. White never does.

Measured, not assumed (the pairs the add-on's brand file measures):

| pair | ratio | verdict |
|---|---|---|
| `#171A1E` on `#FF7B17` | **6.73:1** | passes — buttons, chips, the bar |
| `#FFFFFF` on `#FF7B17` | **2.59:1** | fails for text — never white on the logo orange |
| `#B34D00` on `#FFFFFF` | **5.28:1** | passes — the dark step: small text on a light ground |
| `#FF7B17` on `#171A1E` | **6.73:1** | passes — the logo orange as text on the charcoal page |
| `#B34D00` on `#171A1E` | **3.31:1** | fails for small text — the dark step is never used on charcoal |

`#B34D00` is the same hue as the logo, one step darker. It is the text colour on
light grounds (a price or a link on a white card), the hover fill of the orange
buttons, and the e-mail buttons (white on `#B34D00` is 5.28:1).

### Tokens

| token | value | use |
|---|---|---|
| `brand` (Tailwind) | `#FF7B17` | orange **surfaces**, icons, rules, the logo mark, gradients |
| `brand.dark` (Tailwind) | `#B34D00` | orange **words** on light grounds, the hover fill |
| `--accent-text` / `.text-accent` | `#B34D00` light, `#FF7B17` dark | orange **words**: prices, links, eyebrows |
| `--on-brand` / `.on-brand` | `#171A1E` | anything sitting on brand orange |
| `ink` | `#171A1E` | canvas of the header/footer; headline colour on light |
| `sand` | `#171A1E` | the page canvas (charcoal: the shop is dark only) |
| `--accent` | indigo in `theme.css` | the admin's accent token; the live add-on sets it to the dark orange on every page |

### One definition, held in four places

The palette is written where it is used. `npm run test:colour-schema` holds every
place to the same value, and keeps the retired colours out of code (comments may
still name them).

| place | orange | dark step | charcoal |
|---|---|---|---|
| `src/styles/theme.css` (design tokens) | `--brand`, `--primary` | `--accent-text` (light) | `--on-brand` |
| `public/sporta-brand-theme.css` (add-on, every page) | `--brand`, `--primary` | `--brand-deep`, `--accent-text-light` | |
| `dropin/php-store/store.php` (API, Theme screen, e-mails) | `STORE_BRAND_ORANGE` | `STORE_BRAND_DARK` | `STORE_BRAND_CANVAS` |
| `tailwind.config.js`, `index.html` | `brand` | `brand.dark` | `sand`, theme colour |

The shop's colours are the palette, not a choice. The public theme and the Theme
screen answer `store_theme_palette()` whatever a saved row holds, and a colour
sent from the Theme screen is not kept. The owner's Theme choices are the fonts
and the radius.

### The grey rule

`text-slate-500` is a **card-interior** colour: 4.76:1 on white. The beige canvas
it was once measured against went with the light theme (2026-12-18). The page is
charcoal now and its words are light; the grey rule is the rule for a word on a
white card.

On the charcoal header the logo orange `#FF7B17` is **6.73:1**, so the active nav
link and the words on the header use it (`brand.bright`, and `.text-accent` in
the dark theme). The dark step is never used on charcoal: it is 3.31:1 there.

Two utilities carry the roles so a component never repeats a hex:
`.text-accent` (orange words) and `.on-brand` (near-black on orange). Reaching
for `text-brand` on a *word* is the mistake this system exists to prevent —
`text-brand` is for icons and rules, which need 3:1 and clear it on both
canvases.

### Dark mode is one token flip

`[data-theme='dark']` re-points `--accent-text` at `#FF7B17`, and every price,
link and eyebrow that used the **role** rather than the hex follows. That is why
roles are worth the indirection: the alternative is a dark-mode override per
component, and the one that gets forgotten is invisible until someone complains.

---

## 2. Hierarchy on the product page

The rule that matters more than any single value: **one orange per column.**

Before, the product name was `brand.dark` and the price was `brand` — two
oranges, two shouts, no hierarchy, and the price was the *less* readable of the
two at 2.77:1. Now:

1. **Name** — ink (`text-slate-900`, auto-inverted in dark), Alexandria, 3xl,
   extrabold. It carries the weight.
2. **Description** — `slate-600`, relaxed leading. Quiet on purpose.
3. **Price** — the only orange in the column, Alexandria, `tabular-nums`.
   Because it is the only orange, it is where the eye lands second.
4. **Size chips** — white on a hairline border; the chosen one is near-black on
   orange **plus a ring**, so the selection survives colour blindness.
5. **Add** — solid orange. **Buy now** — ghost, orange words. **Save** — an
   outline circle. Three weights for three levels of intent.

---

## 2a. The option boxes

Under the photograph: the **brand plate** — the Sporta mark (theme-aware:
`logo.png` on light, `logo-white` on dark) and, for AHED pieces, `AHED ·
Collection`. Who you buy from and who made it, in that order.

In the buy column: three boxes, all from one component (`OptionBox` / `Chip`),
so they cannot drift into three different ideas of what "chosen" looks like.

| box | values | behaviour |
|---|---|---|
| **Size** | S · M · L · XL · 2XL · 3XL · 4XL · 5XL | the full ladder always draws; sizes this piece is not carried in are struck through |
| **Fit** | Normal · Slim fit · Loose fit · Oversize · Boxy · Tank | per-garment subset, one preselected |
| **Colour** | the other colourways of the same garment | swatches are **links**, not toggles |

Three rules behind that table:

- **The ladder is always complete.** Before, a page showed only the sizes the
  piece was bought in, so a 3XL customer saw `S M L XL` and could not tell
  whether the shop does not carry 3XL or has sold out of it. Striking it through
  answers the question; hiding it says "we never made this".
- **A disabled chip still has to be readable.** WCAG exempts inactive controls
  from the contrast floor, and this one is not exempt in practice: the
  struck-through label *is* the message. `slate-400` on `slate-100` measured
  2.4:1, so it is `slate-600` (6.9:1) — plainly inactive from the grey fill and
  the strike, not from being illegible.
- **Colour is a different product, not a variant.** Each colourway has its own
  slug, price, stock and photographs, so choosing one navigates. That is what
  keeps "Only 2 left" on the page honest.

Fit subsets are per garment (`FIT_BY_GARMENT` in `src/lib/options.js`): leggings
offer slim and normal only, accessories offer no fit at all. Offering all six
everywhere is how a shop takes an order for a "tank legging".

**They reach the order.** The line key is `slug__size__fit`, so an L oversize
tee and an L slim tee are two lines to pick and pack. `create_order` validates
both against fixed lists and stores them on `order_items` — see
`order_items.size` / `order_items.fit` in `schema.mysql.sql`. Before it, a customer picked L, paid for
L, and the shop received "2 × Cloudsoft Jacket" with no size on it.

---

## 2b. Checkout, and quick checkout

**Quick checkout is not a second checkout.** Same `form` object, same
`validateDelivery()`, same `create_order`, same server-side pricing — it is the
full checkout with nothing left to fill in. The gate is `canQuickCheckout()`: if
one required field is missing, the shopper sees the form, because something in
it genuinely needs them.

What it shows, in this order, and why each is non-negotiable:

1. **The address, in full.** The failure mode of express checkout is delivering
   to the flat someone moved out of two years ago. Showing it — with **Change**
   one tap away — is the defence.
2. **The bag, with size and fit on every line.** A collapsed checkout that hides
   the bag is how someone pays for the wrong size.
3. **The payment method**, as radios. "Pay now on the bank's page" vs "pay the
   driver" is the whole decision and must be readable without a tap.

`/cart` and the cart drawer say **Quick checkout** when it will actually be
quick, so it is a reason to come back rather than a pleasant surprise.

### One track id per attempt, not per tap

`create_order` has an idempotency guard — same `track_id`, same pending order,
returned rather than duplicated — and **it could never fire**, because the
browser minted a fresh id on every call. A shopper who tapped Pay, hit a slow
network and tapped again got two orders; so did anyone who backed out of the
bank page to try another card.

The id is now derived from a fingerprint of *(bag + address + method)* and kept
in **sessionStorage** — not localStorage, or someone reopening the shop a week
later would be handed the same order number for a different bag. Change the bag,
the size, or the address and it changes, because that is genuinely a different
order. `clearAttempt()` runs when the order is placed.

It lives in `src/lib/attempt.js`, deliberately free of `import.meta.env`, so
`npm run test:quick` can exercise it in plain Node — which is the only way to
prove "two taps, one order" without standing up a bank.

---

## 2c. The hero carousel

Three slides — strength, cardio, the arena (football / kickboxing / swim) —
in `src/components/HeroSlider.jsx`. Each slide prefers the owner's photograph
from **`/hero/mobile/<id>.jpg` and `/hero/desktop/<id>.jpg`** (ids `strength`,
`cardio`, `arena`; server-only, uploaded in hPanel File Manager, exactly like
`/cats`) and falls back to the drawn scene: anatomically proportioned athletes as
backlit silhouettes — skeleton + width-profile outlines generated by
`scripts/generate-hero-figures.mjs` into `src/components/heroFigures.js`
(edit the generator, re-run it, commit both) — with an ember rim on the whole
silhouette union (per-part rims drew seams inside the body), contact shadows,
haze and film grain. The sports-poster treatment: a deliberate idiom, chosen
over fake "photography" of people who do not exist.

Rules the component encodes, learned by measurement:

- **Each slide clips its own scene** (`overflow-hidden`): the scene svg is
  wider than the slide, and without the clip slide 2's runners bled across
  slide 1 on a phone.
- **The slide height is fixed** (`min-h`, copy centred): content-driven
  padding let the Arabic font swap change the hero's height and shift the
  whole page below it — CLS 0.0456, measured; 0 after.
- **The scenes mirror under RTL, the S mark and any photograph never do.**
- Slide 1's title is the page **h1**; slides 2–3 use a styled `<p>`.
- Autoplay pauses on hover, focus, hidden tab and the explicit pause button,
  and `prefers-reduced-motion` kills it entirely (WCAG 2.2.2). Arrows are
  desktop-only; phones swipe (the arrows sat on the copy at 390px).
- The home request budget in `perf-budget-test.mjs` is 26, not 25: the first
  slide's photo probe is a real request, priced in like the tiles' probes.

## 3. Type

| role | face | notes |
|---|---|---|
| Display (`h1`–`h3`, `.font-display`, prices) | **Alexandria** | geometric, confident large, draws Arabic-Indic numerals properly |
| UI and body | **IBM Plex Sans Arabic** | humanist, legible small |
| Eyebrows (`.eyebrow`) | Alexandria 600, 0.22em tracking | uppercase in Latin |

**Arabic is never letter-spaced.** Tracking breaks the connected letterforms, so
`[dir='rtl']` zeroes it on headings, display sizes, `.eyebrow`, `.tracking-*`
and `.uppercase`, and gives Arabic *more* leading (1.3 on headings, 1.7 on body)
rather than less. The eyebrow gets a slightly larger size and heavier weight in
Arabic instead, because Arabic has no capitals to give a label its weight.

**12px is the floor.** Nothing a customer reads renders smaller, in either
language — verified across seven routes. The shop previously set labels at 10px
and 11px (the cart badge, the announcement bar, brand eyebrows, payment chips),
which is small in Latin and a squint in Arabic.

**Arabic gets one step more.** `[dir='rtl'] .text-xs` is 13px against 12px,
because Arabic reads smaller at an identical size — no capitals, and its meaning
sits in dots and strokes above and below the baseline.

This is the NARROW version of a change that was tried and reverted. Raising the
RTL *root* to 17–18px is the textbook fix and it cost `/shop [ar]` a CLS of
0.027 against a 0.02 budget, because the whole product grid reflows as the cards
settle. Scoping it to `.text-xs` — labels, badges and captions, never body copy,
never headings, never anything that sizes a grid cell — left every route's CLS
unchanged from baseline, `/shop [ar]` included at 0.0018. If this is ever
widened, re-run `npm run test:perf` and read `/shop [ar]` specifically.

Prices and quantities are `tabular-nums` everywhere so 10.000 and 8.000 line up
digit for digit down a column.

---

### Radius

`rounded-lg` · `rounded-xl` · `rounded-2xl` · `rounded-3xl` · `rounded-full`,
and nothing else in customer-facing code. `rounded-md` was used twice — a grid
badge and the footer's payment chips — which is a value the rest of the shop
never uses; both are now `rounded-lg`. The admin keeps bare `rounded` on inline
`<code>` chips, which is consistent within `/backends`.

---

## 4. Layout

- **Reserved space before content arrives.** The gallery frame is
  `aspect-square` with `width`/`height` on the `<img>`; the stock lines sit in a
  fixed `min-h-10` slot. The product page's CLS was 0.0515 before that slot
  existed, because "Only 2 left" pushed the Add button down under a thumb
  already reaching for it.
- **Sticky image column on desktop only** (`md:sticky md:top-24`). On a phone
  one column means it would eat the screen.
- **44px of finger.** `.tap`, `.btn` and form controls get `min-height: 44px`
  under `@media (pointer: coarse)`. Text links that must be tappable get
  `-my-2.5 py-2.5` — a bigger target without a bigger line box.
- **24px is the floor for everything else** (WCAG 2.5.8). Where a control is
  deliberately small — the carousel dots are 10px pills — the *button* carries
  the 24px and the pill sits inside it, so the target grows and the design does
  not. Do not reach for a negative-inset `::after` to keep the spacing tight:
  at that pitch the hit areas overlap, and overlapping targets are worse than
  small ones because a tap in the overlap silently goes to whichever paints
  last. Tighten the gap instead. `npm run audit:mobile` reports every control
  under 24px, per phone.
- **The sticky buy bar clears the home indicator** (`safe-bottom`) and is
  followed by a spacer, so it never covers the last of the page.

---

## 5. Checking it

```bash
npx vite preview --port 4173          # in one terminal
npm run test:contrast                 # AA, both themes, both languages
npm run test:product                  # product page structure and behaviour
npm run test:perf                     # CLS, scroll, unused JS, request count
npm run test:a11y                     # keyboard, PWA, offline
node scripts/shot.mjs /product/<slug> shots [dark]   # look at it
```

`test:contrast` reports the offending element's tag and classes, not just the
colours — "orange on beige" appears in four files and the fix differs in each.

Two things it deliberately does **not** fail on, both stated in its output
rather than hidden:

- **`aria-hidden` text.** The `/` between breadcrumbs and the `·` between an
  eyebrow and a heading are separators. WCAG 1.4.3 covers text that conveys
  information; darkening these would turn punctuation into a second row of
  content.
- **Text over art.** A headline on `.hero-glow` sits on a radial gradient
  painted as a background-*image*, and no colour-stack walk can measure that.
  Those are counted and reported as "N over art, not measurable here" —
  "unmeasurable" is a real answer and "fine" is not. Check those by eye.

It composites colours **on a canvas** rather than parsing them, because Tailwind
v4 emits `lab()` and `oklab()`: a regex that understood only `rgb()` skipped the
header's background entirely and reported the active nav link as
orange-on-beige when it is orange-on-charcoal.
