# Project notes

## Design preferences

- **No beige.** Never use beige, cream, sand-tinted or warm "paper" tones for
  backgrounds and surfaces. Use **white** for the page and cards, with
  near-neutral cool greys for recessed surfaces (inputs, hover) and borders.
  This applies to the website, the app, and any generated document or mockup.
  The brand amber (`--sand-vivid`, a fill with black on it, and an ornament)
  is a deliberate ink on white surfaces and
  is not affected by this rule — it governs backgrounds and surfaces only.

## Almuhallab Code — `almuhallab/`

### 🔒 NAMING: the system is **النوخذة**, never "Nokha"

"Nokha" / "Nokha1" was the user's **private shorthand for النوخذة, for their own
use only**. It must never appear on the live site, in any published page, name,
title, filename, or artefact. Write **النوخذة** in Arabic; where a Latin
filename or key is unavoidable, use `nokhatha` (matching the `nokhatha-*`
storage keys). The portal lives at `nokhatha.html`, reachable as `/nokhatha` on **any** host:
the extensionless form is a rewrite in `.htaccess` for Apache, and a
`<name>/index.html` stub for GitHub Pages, which ignores that file. The stub is
a script, not only a `<meta refresh>`, because a **fragment never reaches the
server** and a refresh would drop it — `/safi#/x` must keep its tab. Each stub
is `noindex` with a canonical to the `.html`, so a clean URL is an entry point
and not a second indexable copy. There is deliberately **no `/nokha1/`**: the
stub file keeps old links alive, but a new directory carrying the shorthand
would be introducing it afresh. `nokha1.html`
survives only as an unlinked redirect for links published before the rename.
`design/test_suite.py` fails if the shorthand reappears in **any authored
artefact**, not only a page — it was found in `.htaccess`, in `SECURITY.md`'s
own title, in the HTTP/3 server configs, and printed on the cover of the
generated PDF sample. Two uses are sanctioned and stay: the `nokha1.html`
redirect stub, and the `nokha1-admin-*` storage keys the console migrates old
records *from* — renaming those would strand real data.

### 🔒 THE ALMUHALLAB STYLE IS FINAL — NEVER CHANGE IT

**2026-12-22 — the owner replaced the identity** («remove old logo then rebuild
ux ui»). The table below is current. Wherever an older bullet in this file still
says boum, astrolabe, brown ink, brown bar, brown accents or rails, the table wins.

**2026-12-22, later — the owner redesigned the company page** («redesing ux
ui»). Three phone designs were drawn and he chose **A, «Bold»**: a black hero
with very large Arabic type and big lists. The black hero goes past "a black bar and white everything else" — he was told so and
chose it.

**2026-12-22, last — a full redesign** («make full redesing ux ui»). Three new
directions were drawn, each as the company page and the tools (الجملة · اللوحة ·
المسار), and he chose **C, «المسار»**. It replaced the black hero, the cut corners
and the boxed icons on every page. The table below describes it; where an older
bullet in this file still says Bold, cut corner, eyebrow, band or reveal, the table
wins.

This identity is the company's own, taken from the live site. It is **not** open
to redesign, refresh, "improvement", or substitution — not by me, not on my own
initiative, not as a side effect of another task. Change it **only** when the
user asks for that change in so many words, and change only what they name.

Locked, exactly as they are:

| | Locked value |
|---|---|
| Mark | the **amber terminal logo** the owner supplied: `banner.png`, used byte for byte and never redrawn or recoloured («dont change it never»). `logo-header.png` is a crop and resize of it for the masthead and footer. The small mark is the **`>_` prompt** from that logo, amber `#f2b24a` on black (`favicon.svg`, `logo.svg`, `#i-prompt`). The astrolabe and boum are retired from the page |
| Wordmark | the logo itself carries **ALMUHALLAB CODE · SOFTWARE & SYSTEMS**; under it on the black bar, «شركة برمجة وأنظمة», and **المهلب كود** in the footer and the logo's alt text |
| Brand ink | **the logo's black and amber, and no brown anywhere** (owner's request, 2026-12-22: «fix colors»). `--tint-strong` `#000000` (the bar and dark fills) · `--text` `#111317` (every word, line, chevron and drawing) · `--sand-vivid` `#f2b24a` (logo amber: **the line**, and solid amber means press, with black on it — never a word on white, where it is 1.9:1). Green and red carry a meaning (profit/loss, valid/invalid) and nothing else. `--tint`, `--sand` and `--info` are gone: the first two were browns a shade apart, and two order states used them |
| Surfaces | white page, cool near-neutral greys, no dark theme, on every device. **One dark surface: the black masthead bar** (the logo's own black) with white ink; `theme-color` `#000000` matches it. The hero is white. There is **no sadu band**: the owner removed it from every page (2026-12-22, «remove sadu bar»), and the suite fails if one comes back |
| Icons | drawn with the logo's own lettering, generated by `design/icons.py` — edit the shapes there and re-run it, never the path data in a page. At 14–18px use the `-s` form. An icon sits in a **black disc** 38px wide, 20px mark, amber (the contact channels, the folded forms). **The services, the portal's tools and the tabs carry stations, not icons.** No emoji anywhere |
| Edges | **three shapes** (`route` in the suite): a **pill** is pressed, a **field** with 14px corners is filled in, a **round station** is a place on the line. A shape sets `--round`, `--edge`, `--fill`, `--line`, `--ring` and never declares its own border, background or radius; the two recipe rules are identical on every page. No cut corners, no 2px rules over groups: space separates, a `--viz-grid` hairline divides rows |
| Layout | **one amber line, 8px, from «فكرتك» to the button that sends the message.** Down the right past the seven services (`details`, a station each), a 45° crossing, down the far side past the seven steps (on a wide screen the crossing itself carries them), a crossing back that drops a branch to each of the four projects, then the four facts, the technologies and the form, and into «أرسل عبر واتساب». `.leg` is a stretch, `.stop` a station, `.turn`/`.knee` the corners, `.branch` the projects, `.end` the button it runs into; `--x` is the line's middle, `--rail` where the words begin. **App screens:** the tabs are five stations on a line (a bottom bar on a phone); المركز المالي is two lines meeting in their sum; a share is drawn against its cost (gain left, loss right, one scale); an order is a four-stop track; the filing is six stops ending at «توليد وتنزيل XBRL» · **one content edge per page:** 16px on a phone, 20px from tablet up, inside a 1020px column (the console's is 1200px), and one edge for the words beside the line, both pinned by `alignment` |
| Products | **النوخذة only.** The in-browser code editor was retired at the owner's request — do not reintroduce it |
| Contact | واتساب `+965 6589 4110` · انستغرام `@almuhallab.code` · `hello@almuhallab-code.com` |

`design/test_suite.py` pins every one of these (section `identity`). If a change
makes those checks fail, the change is wrong — fix the change, never the test.

**Almuhallab Code (المهلب كود) is a software company.** `www.almuhallab-code.com`
is the *company* website. **النوخذة is one system the company built and
runs — a product inside the site, never the site itself.** Do not put النوخذة's
portal, registration, plans or dashboard on the root page.

Static HTML5 PWA, Arabic-first (RTL), no build step and no dependencies.

- `index.html` — the company site: services, work, how we work, contact.
  Carries no account UI. Built from **one shared vocabulary**
  — hero, `h2.section` + `.sub`, a `.grid` of uniform `.card`s with `.chip`s, plus
  the first version's own components: `ol.flow` for how we work, and the
  `.channels` bar.
- `nokhatha.html` — the النوخذة portal · `nizam.html` (the unified system: المركز المالي · صافي ·
  XBRL · التوصيل in four tabs over one data core, plus **التواصل** — the social
  media centre, a fifth tab that is a reference desk and not a publishing tool:
  the real channels, the generated brand assets with the size each platform
  actually renders them at, and copy written only from facts already on the
  site. It stores nothing — those are the company's facts, not the user's
  records, and an editable copy would be a second source of truth. No follower
  counts and no engagement figures: the page cannot measure either without
  inventing it) ·
  `admin.html` · `sw.js` · `manifest.webmanifest` (its `start_url` is
  `nokhatha.html` — the installable app is النوخذة, not the company brochure)
- `safi.html`, `xbrl.html`, `delivery.html` are **redirect stubs** to
  `nizam.html#/<tab>`. There is one implementation of each unit — do not
  reintroduce standalone copies.
- The units are linked, not merely co-located: portfolio market value feeds the
  XBRL investments line (rolling into non-current assets), delivered-order
  totals feed XBRL revenue.
- **النوخذة is free.** One plan, every unit open, no price and nothing to upgrade
  to — in the portal and in the admin console alike. Don't reintroduce tiers,
  prices or projected revenue.
- The XBRL unit is the **Kuwaiti annual filing**: subtotals are computed from
  line items (never typed), and an audit pass reports errors that block filing,
  companies-law warnings, and suggestions with amounts (statutory reserve 10%,
  zakat 1% for KSCC, labour support 2.5% + KFAS 1% for listed). The entity is
  identified by its commercial-registration number. Final submission is via the
  Ministry of Commerce portal — say so, never imply the file itself is the
  submission.
- **Spacing is one scale on every page**: 4 · 6 · 8 · 12 · 16 · 20 · 24 · 32 · 40 ·
  56 · 80. **Sections on the company and service pages start one distance apart**:
  80px on a desktop, 56px on a phone (owner's request, «make padding», 2026-12-22;
  a phone had 72, 56 and 40 on one page). Interactive rows (`.btn`, nav links, table cells) sit at `12px 16px` so they
  measure ~44px — set by intent, not by snapping to the scale. Before this, the
  four pages carried 27 distinct values, 7 off any scale.
- **A computed total is a statement total, not another input.** Every readonly
  field in the XBRL filing carries `label.total` and owns a full-width row —
  label at the RTL start, amount at the end, `border-top` separator (heavier for
  the two roll-ups), stacking on mobile. Pinned by the suite.
- **The page is drawn edge to edge on an iPhone** (`viewport-fit=cover`), so it
  keeps its own distance (owner's request, «improve css», 2026-12-22): `--side` is
  every page's side margin and grows to clear the notch, `--top` is the status bar.
  Use them, never a bare 16 or 20px at the edge of the screen. The installed app's
  status bar is `black`, not `black-translucent`, which put the masthead under the
  clock. Heights are `100svh` (with `100vh` first), and `text-size-adjust` is set, or
  Safari enlarges the text when the phone turns. Small text is 12 · 14 · 16 · 18.
- **One scale for the whole stylesheet** (owner's request, «improve style sheet»,
  2026-12-22; there were 12 line spacings and 11 speeds). Three line spacings: 1.6 on
  `body`, `--lh-head` for headings and controls, `--lh-text` for paragraphs. Two speeds,
  `--fast` and `--slow`, with one curve, `--ease`. Sizes are 12 · 14 · 16 · 18 · 20 · 24 ·
  48, and a `clamp()` for headlines. Pinned on every page. A page **must** set a line
  spacing on `body`: without one each font uses its own (Cairo 1.87, the code face 1.17),
  and a share's symbol stood five pixels above its numbers.
- **Amber is never laid thin.** Over black it is brown and over white it is cream, the two
  colours this site does not have: البحار's pulse was such a wash and turned the button
  brown every two seconds. It is a ring drawn outside the button now.
- **Every `:hover` rule sits inside `@media (hover: hover)`.** On a phone a tap
  leaves hover applied, so a row just closed went on looking open. Pinned,
  with a second check that every `animation` names keyframes that exist — a
  missing one is silent, and the technology cloud stood still unnoticed.
- **The parts every page shares are written once** (`design/shared_css.py`; owner's
  request, «update all css», 2026-12-22): the button, the icon, a link in the black bar
  and its dot, the focus rings, the text selection. There is no stylesheet file, so each
  page carries a copy, and four copies had drifted: the button lifted under a pointer on
  one page only, the bar's links were two sizes, a small icon was drawn thinner in the
  tools. Edit them in the script and run it, then `service_pages.py`; a page's own rules
  come after the block. An icon takes the colour of the words it stands with. The suite
  also puts a button on every page and measures it.
- **The eleven small pages are generated too** (`design/small_pages.py`): four old
  addresses, six clean ones and `404.html`. Written by hand, they went on wearing brown
  links and an emoji after the identity changed, because every check named the big
  pages; the palette, emoji and font checks now read **whatever `.html` is there**. Their
  words wait half a second, so a visitor who is moved on at once sees nothing flash. The
  not-found page leads to `/`, never to a relative address: it is served in place of
  `/a/b`, where «index.html» sent it back to itself forever.
- Every colour is a CSS custom property in one `:root` block. **All pages must
  carry the identical token set** — divergence between pages has been a real bug
  before.
- Colour values are **solved numerically against WCAG targets**, never picked by
  eye. Text ≥ 4.5:1 (body ≥ 7:1) against the darkest surface it can land on;
  essential UI boundaries ≥ 3:1; chart marks ≥ 2:1.
- **The company's real identity, from the live site**: the mark is a Kuwaiti
  boum under sail — wide form in `logo.svg`/`#i-boum` (masthead), square form in
  `favicon.svg`/`#i-sail` (footer, tab) — the
  wordmark is **المهلب** in brand brown, and the palette is brown on white.
  النوخذة keeps the ⚓ anchor (`icon.svg`) — the company and the product are
  marked differently on purpose.
- Contact channels are the real ones and must not be replaced with placeholders:
  واتساب `+965 6589 4110` · انستغرام `@almuhallab.code` · البريد
  `hello@almuhallab-code.com`.
- Arabic and Latin are both set in bundled **Cairo** (SIL OFL, `almuhallab/fonts/`).
  The Arabic letters are an Arabic subset, one file per weight (400/500/700/800;
  500 also serves the 600 slot). English letters and digits come from one variable
  file, `cairo-latin.woff2` (wght 200–1000), declared at each weight. Each glyph is
  drawn by the face whose `unicode-range` holds it, so the English on the page and
  its numerals match the Arabic on every device. Each Latin rule shares its Arabic
  partner's weight: a single 200–1000 rule lost the Arabic headings to DejaVu.
  Chosen at the owner's request for a modern face (2026-08-01) by rendering
  Cairo, Almarai, Readex Pro, Alexandria and IBM Plex Sans Arabic side by side
  in the page's own copy and looking at them. Plex is ruled out — that is the
  face the owner rejected when asking for a better Arabic font. Never link a
  webfont CDN — the CSP blocks it. Any new page must declare a face for each weight
  it uses, carry `font-src 'self'` (six small pages declared fonts their own policy
  blocked), and be precached. A page preloads the files its first screen is set in and
  no other, on a phone and on a wide screen (`media` on the link where they differ). Arabic set in
  Cairo needs `line-height` ≥ 1.35 on display sizes, or a damma collides with
  the line above.
- **There is no dark theme.** The site is white whatever the device prefers:
  no `prefers-color-scheme: dark` block anywhere and `color-scheme: light` on
  `:root`. `theme-color` is the masthead black `#000000` on every page so the
  browser chrome continues the bar — that is not a dark theme, and the page
  below the bar stays white. The suite fails if a dark override reappears.
- **The company page's masthead is one row in three zones** (owner's request,
  2026-12-22, «make redisign header layout», then «improve topbar ux ui»): the brand
  at the start, three links centred on the page (خدماتنا · كيف نعمل · أعمالنا), and the
  actions (the call to action, and on phones the menu) at the end. A `1fr auto 1fr`
  grid keeps the links on the centre line whatever the other zones measure. The bar
  is 86px and shrinks to 62px once scrolled (two thresholds: 60px down, 24px up).
  Its links and button sit at 44px: the body's line height made them 52px and set
  the height of the compacted bar.
  **It says where the reader is**: an 8px amber dot under the section being read,
  the line's own station made small (`[aria-current]`, on the portal too). **The
  phone's menu is the page's line**: a station for each section, the one being read
  filled, running into the WhatsApp button. The service pages carry the same bar,
  generated from `design/service_pages.py`; from 641 to 760px its padding tightens,
  since there it holds two buttons. The phone bar keeps logo, action and menu on one
  line down to 320px. In the tools and the console the mark is the way back to the
  portal. On the black bar the ink is white, the one call to action is the amber
  pill, and logout is an outline: the brand red must never appear there. Set the
  colour on `.brand` itself, not only
  on its children: two pages shipped a dark wordmark because their markup was
  a `<div>`/`<span>` the colour rule never named. The suite measures every
  masthead label on every page.
- The **footer is the site's map**, not a copyright line: three columns (the
  company and its channels written out in full · الشركة · الخدمات), on the one
  recessed grey surface, set apart from the page above by that grey alone. Do
  not put an icon-only channel row beside the written one — it repeats the
  same three links while hiding the values.
- **A sticky bar hides whatever an in-page link jumps to.** Every anchor
  target carries `scroll-margin-top` (178px desktop, 152px phone, clearing the
  compact bar's 130px) and `html` uses `scroll-behavior: smooth`, off under
  reduced motion. Tests that measure scroll positions must pass
  `behavior:'instant'` or they race the animation and read mid-flight values.
- **المهلب is the company; النوخذة is النظام الموحد it built and runs.** The
  masthead says «شركة برمجة وأنظمة», and the system is named «النوخذة — النظام
  الموحد» wherever it is introduced. Never let the product name stand in for
  the company's.
- **The النوخذة section is hidden on the company page** (owner's request,
  2026-12-22, «hide alnoketha»): no section, no flow map, and no link into the
  portal from the masthead, the hero or the footer. The portal stays at
  `nokhatha.html`, and the sitemap still lists it. The flow map, its wires and
  its `.fnode`/`.frow` rules went with the section.
- **The line is drawn per section, in CSS, never as one drawing over the page**
  (`.leg::before` grey, `.leg::after` amber). So a row that opens stretches its own
  piece, it needs no measuring, and it is whole with the script blocked. The script
  only fills it: `--go` is how far down each stretch the reader has come, `.ahead`
  is a corner not reached yet and `.wait` a station not reached yet (a grey ring);
  under `prefers-reduced-motion` and in print it is amber from the start. The amber is
  **scaled, not clipped**, and `--go` is registered as not inherited: the browser then
  moves it without painting it again or restyling the words beside it, and a pale
  seam at one bend went with the clipping. A corner's drawing runs 2px past its box
  (`overflow: visible`), or the inside of the bend is cut off as a step. No section fades in: nothing on the page waits to be shown.
  A corner lies **over** the leg it leaves (`.turn > .knee`), and the tools' tab line is one
  piece: where two pieces only touched, a pale hairline showed at 1.25x, 1.5x and 2.625x
  (laptops, many Android phones), and where they overlapped a tick. Look at those ratios,
  not only at 1x and 2x.
  Whether the pieces meet is checked **in pixels** — the suite walks from the first
  station over amber and ink, at four widths, and must reach every stop and the
  button. It caught a hairline at a fractional seam and a label lying on the line.
- **One loop follows the scroll** (`follow` in the company page's script): every part
  reads the boxes it needs, then every part writes. Four handlers used to read and
  write in turn, and each write made the next read lay the page out again.
- **Nothing animates off screen.** The page once carried 80 endless animations and
  all 80 used to run whatever was on screen; an IntersectionObserver marks
  off-screen hosts `.offscreen` and the stylesheet pauses them (applied *by*
  the script, same reason as the reveal). The pause needs `!important`: every
  animation here is declared with the `animation` shorthand, which resets
  `animation-play-state` to running, and those declarations sit below the rule.
  The suite **measures computed play-state in the browser** rather than
  grepping for the rule — the first version was written just after a comment's
  `*/` with its own `*/`, so the parser swallowed it and the source contained a
  perfect rule the page never had. Running fell from ~76 to 16–27, with nothing
  visible ever frozen.
- **«ما نبنيه لعملك» is drawn, not written** (owner's request, 2026-08-01:
  «قلل الكتابة واجعل بدل كتابة أشكال»): five SVG scenes — gears that turn,
  a pen that draws, two devices labelled iOS/Android whose screens fill,
  code that types itself, and the logo drawn as فكرة → بناء → روح (below) —
  each under a two-word label. No Apple or Android
  logo is drawn: the platform names are set as text, which is nominative use;
  reproducing their marks is not ours to do. **Never name a card class
  `.shape`** — that is the hero's floating geometry and carries
  `position: absolute`; the collision stacked all four cards in one grid cell
  and silently killed the rail. The suite now checks each drawn card takes its
  own column and that none is absolutely positioned.
- **A logo is drawn as فكرة → بناء → روح**, not shown as a finished picture:
  the offer card's scene is a bulb, then the mark under construction on its
  geometry, then the finished mark with a halo. The mark drawn there is a
  neutral one — the company's own sail is never used as a sample of client
  work, and the suite fails if that scene ever `<use>`s the sprite.
- **«مشاريعنا الخاصة» is the company's own work.** It holds the four projects
  it runs (سبورتا · وين · Night Racer · Q Arena), and it carries the `#work`
  anchor that «أعمالنا» and the service pages link to.
- **One numeral system across the whole site**, not just the company page:
  placeholders read «٨ أحرف» and the not-found page was titled ٤٠٤ while every
  figure beside them was Latin. Pinned per page.
- **Every form control needs a name** (`label[for]`, a wrapping `<label>`, or
  `aria-label`) and **every interactive target clears 24px** (WCAG 2.2 AA).
  Five admin controls had no name; footer links measured 12px on three pages.
- **One numeral system per page.** Latin digits throughout, matching `+965`
  and the counters — an Arabic-Indic ٢٤/٧ chip beside them is the same defect
  that once printed ١٢٬٠٠٠ next to 850 in one table. Pinned by the suite.
- **Every number on the page is real and checkable**, and said once: the suite's own
  check count, 100% offline, zero dependencies, and RTL. The counters and the three
  commitments used to say the same things twice, so they are one section now. No
  invented "projects completed", "happy clients" or "years of experience", and no
  testimonials or client logos the company cannot show. If a counter's underlying
  fact changes, change the counter (the suite pins the settled values).
- **Phones get a menu** (`details.menu`, native, fills the screen below the bar).
  The bar holds logo, action and menu on one line down to 320px; pinned with the
  rest of the visitor's path in the suite's `journey` section. The public page
  carries no link to the admin console: it only opened a password box.
- The project form asks for a name, a type and a message; the email is optional,
  since the message arrives on WhatsApp. The type starts at «لم أحدد بعد»: with
  «موقع» already chosen, a visitor who never touched it was reported as wanting one.
- **Look at a screen with records in it** (owner's request, «improve ux ui»,
  2026-12-22; pinned by `ux_checks`). Empty screens hid all of these: a row of four
  figures in a five-track grid, a break-even stock printed «+0.000», a bar labelled
  «طلب» with no figure, chart words at 6.5px on a phone. A chart is drawn at the
  width it is shown (`plotW()`), never drawn wide and scaled down. One icon tile
  everywhere: a 38px disc with a 20px mark.
- The project form has **no server** and the CSP forbids `form-action`: a valid
  submission composes the message and hands it to WhatsApp, the same channel the
  bar below offers. It is JS-gated (`html.js .qwrap`) so a failed script leaves
  the channels as the contact surface rather than a dead form.
- **Framer Motion, Lottie and any CDN library are impossible here** — the CSP is
  `default-src 'none'` with no build step. Every effect (scroll reveal, counters,
  ripple, drawn SVG paths, the line that fills) is hand-written CSS/JS. Don't accept a request to "add Framer Motion"
  by adding a script tag; build the effect instead.
- The services are **lists that open, not sliders** (design A,
  2026-12-22). A native `<details name="unit|svc">` each: it works by keyboard
  and with the script blocked, one group holds one row open at a time, and the
  drawing inside is paused while closed like anything else off screen. From 900px
  up the open one is a panel beside the list, and one is always open there.
  Each service has an address (`#svc-web` …) that opens it, and an order button
  that carries its `data-type` into the form; the order of work matters — the row
  is opened **before** the jump, because opening one closes another above it.
  A button in a closed row still answers `getBoundingClientRect` with a box, so
  anything measuring the page must skip closed rows (the voice pill dodged them).
  `innerText` skips a closed row, so a text check has to open the rows first
  (`page_words()` in the suite). "لماذا" is four
  figures (`.stats`), "كيف نعمل" seven stations (`ol.flow`), the channels one bar.
- **Two traps in the route's CSS.** A pseudo-element is not covered by `* { box-sizing }`:
  a 22px ring with a 4px stroke measured 30 and sat off the line. And a grid column
  left to size itself grows to one side in RTL when a name is wider than it, so
  `.proj` holds its column at 100%.
- **Three traps in the stylesheet, each found shipped** (owner's request, «improve css»,
  2026-12-22; pinned by `old_style_checks`). A rule for a phone or a finger does nothing
  if a plain rule for the same thing comes **after** it: the footer's channels were 32px
  on tablets and the tools' bar never left a phone's screen. One selector a browser does
  not know (`::details-content`) drops the **whole rule** it is listed in: it stands alone,
  or it takes reduced motion with it. And a rule can be dead without being unused: about
  115 declarations never changed anything, found by removing each one in every state.
- **No line opens with a dash or a dot**, in Arabic or English. On the service pages the
  generator ties a dash to the word before it (a no-break space), and in a heading on a
  phone the line break takes the dash's place (`.dash`). In the tools a sentence goes through
  `tie()` on its way to the screen; what a copy button copies does not. In a footer the pieces are
  separate and wrap whole, with a gap and no dot between them. **No hint and no choice
  is cut off** in its field either; keep an example short («البنك الوطني», «السالمية، ق 2»).
- Icons on the public site are a **drawn inline-SVG set** (`<symbol>` + `<use>`),
  not emoji: emoji are a different typeface, weight and colour on every platform.
  They are generated by `design/icons.py`.
  No emoji on the النوخذة screens either, messages included.
- **A figure has no direction of its own.** In RTL «-119.000» painted as «119.000-», in
  tables, then in every field of the annual filing, then in its sentences. A cell and a
  field take `unicode-bidi: plaintext` (the field's rule is shared; a phone number needs it
  for its «+»), and a sentence takes `amount()`. The filing's totals are computed in whole
  fils (`fils()`), or a year that breaks even reads «-0.000». Pinned, with the phone cards
  and the console's sideways scroll.
- Charts are hand-built inline SVG — the strict CSP forbids any chart library.
  Colour follows the encoding job: ordinal one-hue ramps where order carries
  meaning, a diverging pair for profit/loss where the sign is *also* shown by
  bar direction and a signed label.
- **`design/film/` builds the النوخذة film** — a page driven by one timeline,
  seeked frame by frame rather than recorded, with the Arabic voice recorded a
  line at a time and the picture re-timed to the measured speech (never the
  other way: the captions are burned in, so a line that overruns speaks one
  sentence under another's caption). Loudness is fixed by measuring, not by
  re-recording — the API offers no target and takes came back 4 LU apart.
  Pinned by `film_checks()`, whose checks were each proved able to fail.
- **The four service pages are generated** (`design/service_pages.py`):
  `/تصميم-مواقع/`, `/تطبيقات-الجوال/`, `/موظف-ذكاء-اصطناعي/`, `/تصميم-شعار/`. They
  used to exist only on the server with a stylesheet of their own, so a change of
  identity passed them by and they went on wearing the brown one. The words are
  the owner's, Arabic and English, in `design/service_pages.json`; every rule is
  taken from `index.html`, cut down to what the markup uses, so there is no second
  look to forget. Re-run it after changing the company page's CSS — the suite
  fails if they have drifted. From 900px up the drawing (or the chat) stands beside the
  list it is about and stays in sight as the list goes by.
- **No style is left behind** (owner's request, 2026-12-22, «remove old css
  style»; `old_style_checks`, where a class counts as used only if it is written as
  one, not as a word in the text): no rule for markup that is gone, no token nothing
  reads, no value written only to be overridden, no stylesheet file. When a
  component goes, its CSS goes with it.
- **النوخذة's tools are built around what goes wrong** (2026-12-22, from using them
  as a new customer on a phone; pinned by `flow_checks`). A form folds away
  (`details.adder`) once its list has records, so records come first. Every form
  is `noValidate` and says what is wrong itself, in Arabic, under each field: the
  browser's bubble speaks the phone's language and names one mistake at a time.
  Anything removed or moved on offers «تراجع» in the message, and undo puts back
  **that one record**, never a snapshot of the list. The filing is kept as a draft
  as it is typed (`nokhatha-xbrl-draft-v1`, read as untrusted, not in `export()`).
  A backup downloads and restores from المركز المالي; restoring merges, so it
  can never erase. **No tab is marked open in the markup**: the first one used to show
  for half a second on a slow phone before the tab asked for, and then jump (a layout
  shift of 0.44) as its figures arrived. The black station **rides the line** to the tab
  that was pressed (`--at`, set by the script). On a phone the header leaves with the
  page; on its side it leaves and the tabs stay. Zero is neither a gain nor a loss and takes no colour or sign.
  The portal's dashboard reads the same records and prints only numbers and
  fixed words. In a test, open the folded forms with `open_forms()`.
- **`window.Nokhatha` is the documented way in and out of the records**
  (`almuhallab/docs/API.md`) — reads, writes, export/import, change events.
  It is a wrapper over the core that is already there, never a parallel one:
  reads go through the same coercion the screens use, writes through the same
  `wr()`, so it cannot hand out a record the screens would refuse nor report a
  save that did not happen. **No server** — it runs in the visitor's browser
  against their own storage, which is what lets the site keep saying the
  records never leave the device. Reads return fresh copies; writes answer
  `{ok, value}` or `{ok, error}` rather than throwing; nothing is formatted
  (an API returning `"1,240.500"` forces every caller to parse it back). A
  negative quantity is **refused, not clamped** — clamping stored a holding of
  zero shares and answered ok, which testing caught. Pinned by the suite in a
  real browser, and what it refuses is pinned as carefully as what it accepts.
- Data lives in `localStorage` under `nokhatha-*` keys (the admin console's own
  four are `almuhallab-admin-*`). Treat it as untrusted input on read: escape all
  rendered strings, re-coerce and **clamp every index** — a stored `plan` from a
  retired tier once crashed the dashboard because `PLANS[plan]` was undefined.
- Numbers are formatted with an **explicit `"en-US"` locale**. A bare
  `toLocaleString()` follows the visitor's device and printed Arabic-Indic digits
  beside Latin ones in the same table.
- `favicon.svg` (the company boum) is the tab icon for `index.html`; `icon.svg`
  (the ⚓ anchor) is النوخذة's. Don't cross them.
- The units print: `nizam.html` carries an `@media print` block that strips the
  chrome, forms and row actions so a statement prints as a document.

## Working practice

- **Run `python3 design/repo_state.py` before touching anything.** This
  container reverts its checkout between turns — it has happened at least seven
  times here, and it looks exactly like a normal working tree. The costs are
  real and all invisible at the time: work rebuilt from scratch, an audit run
  against code that is not the code that ships, and once a commit written on a
  fifteen-commit-old base that would have reverted all fifteen had the push not
  been refused. The script fetches, compares HEAD to origin, and prints the
  recovery command; exit 1 means do not start.
- **A scan that reports nothing is indistinguishable from a broken scan.** An
  ad-hoc `grep` once reported النوخذة clean of null assertions — the bracket
  expression had closed early on an escaped `]`, and the file had twenty. So
  the crash audit is a script with its own fixtures:
  `python3 design/dart_audit.py` refuses to report at all unless every rule
  first proves, against a line it must flag and a line it must not, that it can
  still see. Its own self-test caught the replacement rule flagging `is!`.
  Findings are questions, never verdicts: a `!` inside `if (x != null)` is
  correct and no regex can tell.
- **A test that cannot fail is worse than a missing one, because it is
  counted.** A tamper test once overrode `saltHex`/`hashHex` when the JSON
  keys are `salt`/`hash`: `addAll` appended two ignored entries, the record
  stayed valid, and four cases passed while testing nothing. Tamper tests go
  through `_corrupting()` in `test/auth_test.dart`, which fails if asked to
  corrupt a field the record does not have — and that guard has its own test,
  because otherwise it is the next thing to go quietly blind.
- Verify in a real browser (Playwright + the preinstalled Chromium at
  `/opt/pw-browsers/chromium-1194/chrome-linux/chrome` — pass it as
  `executable_path`, the pip package expects a newer build).
- `python3 design/test_suite.py` is the full system test — 761 checks (the last one fails if the page's figure differs) covering
  token consistency and contrast, SAFI/XBRL/delivery arithmetic, generated
  artefacts, auth, hostile input, storage tampering, offline, layout, and the mobile shell
  (bottom tab bar, 16px inputs, 44px touch targets, [hidden] integrity). Run it
  after any change to `almuhallab/`; it exits non-zero on failure.
- **البحار is the voice assistant** — the sailor to النوخذة's captain. A sticky
  pill on the company page opens the ElevenLabs agent in a new tab; it is
  **never an embedded widget** (the CSP is `default-src 'none'` and widening
  it for a third-party script would undo the site's whole posture). It ships
  hidden and the script reveals it only when `AGENT_URL` (one line, top of
  index.html's script) holds an https link — a sticky button that opens
  nothing is worse than no button. It steps aside over the contact bar and
  the footer — and, since a swept measurement found it sitting on eleven other
  things a phone visitor scrolls past, over **any heading or control** it would
  otherwise cover, list rows and project tiles included. On phones it is an
  icon-only disc in the **inline-end** corner (in RTL a disc there clips where
  a line ends rather than where it starts). Below 1520px the pill shows the
  name alone: the lists fill the column, and the two-line pill sat on them.
  Two traps, both hit and both pinned: the pill's own `<b>البحار</b>` matched
  the dodge's own selector and hid it on every pixel of the page; and `.away`
  translates the pill, so testing its live rect made the test undo its own
  result — measure where it **rests**. The suite sweeps for covered headings
  *and* asserts the pill is still on screen for ≥35% of the page, because a
  dodge that always fires is not a fix.
- `design/voice-agent/` is the Arabic ElevenLabs voice agent + n8n lead
  webhook: an importable n8n workflow (webhook → validate → `voice_leads`
  data table → Arabic JSON reply the agent speaks), and the full agent
  config whose prompt is locked to the company's real facts (real channels,
  النوخذة free, no invented prices/clients). The claude.ai ElevenLabs and n8n
  connectors need interactive authorization before Claude can apply these
  directly; until then the README's manual steps are the path. Do not embed
  the ElevenLabs widget in the site — the CSP stays `default-src 'none'`.
- **A brochure site nobody can find is not finished.** The site carries
  `robots.txt`, a `sitemap.xml` of the three indexable pages plus the four
  Arabic service pages (they link to `/#work`, `/#services`, `/#process` and
  `/#contact`, so those ids must stay), canonical URLs on all seven, Open Graph + Twitter cards, and JSON-LD (Organization ·
  WebSite · SoftwareApplication). The share card `og.png` is **drawn from the
  owner's logo** by `design/og_image.py`, so it cannot drift from the mark
  — re-run it after any change to the logo. The structured data states only
  facts already on the page: the real channels, النوخذة at 0 KWD, and
  **never an aggregateRating** — invented review markup earns a manual action.
  The six non-public pages carry `noindex`, and the suite fails if the sitemap
  ever lists one of them. `robots.txt`, `sitemap.xml` (with real git `lastmod`
  dates) and `llms.txt` are **generated** by `design/seo_files.py` — run it
  after adding a page, and `--check` in the suite fails when the committed
  files have drifted. The company page also declares its **seven** services as an
  `OfferCatalog` (تطوير المواقع · تطبيقات الجوال · برمجيات مخصّصة · حلول الذكاء
  الاصطناعي · تصميم UI/UX · الحلول السحابية · **تطوير الألعاب**, added at the
  owner's request 2026-08-13), each asserted to appear verbatim on the page, and the two
  inner pages carry a `BreadcrumbList`.
- `design/instagram_covers.py` draws the whole Instagram set from the page
  sprite (1080×1080, brown fill, white mark) — `design/instagram/`: twelve
  highlight covers **and the account's profile picture** (`profile-dp`). The DP
  is sized differently on purpose — a cover is one of twelve read at ~64px under
  a title Instagram prints, the DP carries the account alone at ~110px — but it
  is still kept well inside the crop, because **a square's corners sit 29%
  further from its centre than its edges**, so anything sized to the square gets
  shaved by the circle. Measured after generating: zero white pixels fall
  outside the circle. No wordmark on it: «المهلب» at 110px would be ~9px letters
  beside a handle Instagram already prints. The contact sheet shows the DP at
  150/110/44/32px — the four sizes Instagram really renders.
- **The desktop app is النوخذة, so it wears النوخذة's mark** — the ⚓ anchor from
  `almuhallab/icon.svg`. `design/windows_icon.py` used to draw the company's
  boum onto it, which is exactly the crossing the identity rule forbids;
  `design/macos_icon.py` draws the `.appiconset` from the same anchor.
- **macOS is built by generating the platform folder, not committing it**:
  `flutter create --platforms=macos .` runs on a real Mac in CI, then
  `nokhatha_app/tool/macos_setup.sh` asserts what must be true — the Arabic
  display name, `com.almuhallab.nokhatha`, the anchor icon, the App Sandbox on,
  and **no `network.client` entitlement**, because "it cannot phone home" is
  this app's central claim. The built `.app` is checked again with
  `codesign -d --entitlements`, since a build can pick up a different file than
  the script inspected. Hand-writing a `project.pbxproj` is how a build breaks
  in a way nobody can review.
- `design/design_system.py` builds `design/design-system/` — the design-system
  bundle, **extracted** from the site rather than written beside it: tokens from
  the `:root` block, marks from the sprite, component CSS from the stylesheet,
  contrast computed with the suite's own WCAG maths. Each card carries a
  first-line `<!-- @dsCard group="…" -->` marker, so the folder uploads to
  Claude Design unchanged once a design-system authorization exists (it needs
  `/design-login`, which wants an interactive terminal — not available in the
  web container). Three traps, all hit while building it: extraction must be
  scoped to `<style>` blocks or a line of **JavaScript** gets swept in
  (`ev.target.closest(".btn.primary")` parses as a rule) and one syntax error
  silently voids every rule after it; a selector must be matched anywhere in
  the selector *list*, since the base button is written `nav.site a, .btn {`;
  and `.btn.danger` lives in `admin.html`, not on the company page. Pinned by
  `--check` in the suite.
- `design/logo_pack.py` builds `design/logo-pack/` — the 39-file delivery pack a
  printer or a partner asks for: SVG in brown/white/black for both forms, the
  gradient tile, PNGs at three grounds, a multi-size `.ico`, and a README fixing
  clear space (height ÷ 4), the minimum sizes (wide 90px/20mm, square 16px) and
  the CMYK figure for `#6F3F1C` (0·43·75·56, computed from sRGB — ask the
  printer for a proof, it is not a colour-managed conversion). Every file is
  generated from the page's own sprite, so the pack cannot drift from the mark
  the site flies. Re-run it after any change to the logo.
- **The live HTTPS check is `design/ssl_check.py`, run from the owner's
  machine** — redirect ordering (plaintext must reach https on the *same* host
  before any www redirect, or preload is disqualified), certificate validity,
  SAN coverage of both hosts, days remaining, TLS ≥ 1.2 with 1.0/1.1 refused,
  and the HSTS value. Stdlib only. It **refuses to report over an intercepted
  connection**: its first live run from this container returned five PASSes
  about the site that were every one of them facts about the environment's TLS
  proxy — the only tell was the issuer, "Anthropic". It exits 2 for "could not
  check", never 0. `--self-test` proves the verdicts still discriminate, and
  the suite runs that self-test.
- `design/capture.py` drives the site end to end and screenshots every page;
  `design/build_pdf.py` composes those into the PDF sample;
  `design/admin_test.py` exercises the admin console.
- **Everything generated goes under `design/out/`** — the screenshots, the PDF
  sample and its page previews, the plate — never loose in `design/` beside the
  scripts, where the input could not be told from the output. The other folders
  (`film/`, `ship/`, `logo-pack/`, `instagram/`, `design-system/`, `ads/`,
  `brand/`) keep their own output beside their own source, because each is a
  self-contained project rather than a stray file. `design/out/README.md` says
  which script writes each thing.
- **A script resolves its paths from its own file**, never from an absolute
  `/home/user/wain/...`. Nine such literals across `test_suite.py`,
  `capture.py`, `admin_test.py`, `build_pdf.py`, `plate.py`, `dart_audit.py`
  and `repo_state.py` meant the suite silently tested a directory that does not
  exist on any other checkout. The same applies to paths **written into** a
  committed file: `shots/index.json` recorded one machine's layout until it was
  made repo-relative.
- **Dates in generated filings must be computed in UTC** and anchored to the
  first of the opening month. Local-midnight parsing shifts the date east of
  Greenwich, and subtracting months from a 31st overflows into the wrong month.
- **The site deploys to GitHub Pages** (`.github/workflows/pages.yml`), which
  **ignores `.htaccess`** — so every header that file sets is inert in
  production: `nosniff`, `X-Frame-Options`, `Permissions-Policy`, HSTS. Only
  `Referrer-Policy` survives, because it is also a `<meta>`. `frame-ancestors`
  is ignored inside a `<meta>` CSP, so the three pages holding records carry a
  **frame-buster** instead — hide first, navigate second, because a sandboxed
  frame can block the navigation. It is a mitigation, not a fix; the fix is a
  host that reads `.htaccess`. `SECURITY.md` states this in a table.
- **A storage write that fails silently is data loss with a success message.**
  `wr()` swallowed the exception and returned nothing, so on a full quota — or
  in private browsing, where the first write throws — a holding was dropped
  while the toast said «تمت إضافة NBK». Every write now returns whether it
  happened and every caller checks before claiming success. Pinned by
  simulating a refusing `Storage.prototype.setItem`.
- **A formula guard that only knows `= + - @` is not a guard**: Excel strips a
  leading TAB before deciding what a cell is, and a CR inside a name split the
  CSV row in half and put its tail on a new line as a fresh first cell. Collapse
  CR/LF, **trim**, then test — trimming matters because a leading space only
  saves you until an importer strips whitespace. Pinned with real payloads.
- Screenshots must be **looked at**, not just asserted on — layout defects
  (orphaned tiles, wrapped values) do not fail a test.
