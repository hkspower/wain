# Project notes

## Design preferences

- **No beige.** Never use beige, cream, sand-tinted or warm "paper" tones for
  backgrounds and surfaces. Use **white** for the page and cards, with
  near-neutral cool greys for recessed surfaces (inputs, hover) and borders.
  This applies to the website, the app, and any generated document or mockup.
  The brand amber (`--amber`, a fill with black on it) is a deliberate ink and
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

This identity is the company's own. It is **not** open to redesign, refresh, "improvement",
or substitution — not by me, not on my own initiative, not as a side effect of another task.
Change it **only** when the user asks for that change in so many words, and change only what
they name. What stands now is his: he had the old identity replaced (2026-12-22, «remove old
logo then rebuild ux ui»), chose design **B «اطلب»** from three drawings of it the same day
(«redsign ux ui»), and the typeface **Alexandria** from four (2026-12-23, «use new fonts»).
The design before it, «المسار», is kept as the tag `design-a-masar`.

Locked, exactly as they are:

| | Locked value |
|---|---|
| Mark | the **amber terminal logo** the owner supplied: `banner.png`, byte for byte, never redrawn or recoloured («dont change it never»). `almuhallab-code.svg` is that same logo taken from the picture as outlines (`design/logo_trace.py`), for the bar and the page's end. It is shown 256, 192 or 128px wide and at no width between: it is 36 scan lines tall, and only there does a line fall on whole pixels. The small mark is the **`>_` prompt** from the logo, amber on black (`logo.svg`, `#i-prompt`, `apple-touch-icon.png`). The company's **tab icon is «AC»** («use ac icon as fav icon», 2026-12-31): `favicon.svg` and `favicon.ico`, the owner's files byte for byte, never drawn by a script |
| Wordmark | the logo itself says **ALMUHALLAB CODE · SOFTWARE & SYSTEMS**, and nothing is written under it. **المهلب كود** is in the first line of the page, the end of it, and the logo's alt text |
| Colour | **the logo's black and amber, and no brown anywhere** («fix colors»). `--black` `#000000` · `--text` `#111317` (every word, line and drawing) · `--amber` `#f2b24a` (solid or not there; with black on it, or on black; never a word on white, where it is 1.9:1) · `--grey` `#f4f5f7` for what is recessed · greys for lines and quiet words. Green and red carry a meaning (gain/loss, right/wrong) and nothing else |
| Surfaces | white page and white cards on every device, no dark theme. **Black is for four things:** the bar (`theme-color` `#000000` continues it), the order card (`.term`), the one figure a tool is for (`.sum`), and the page's end. No sadu band («remove sadu bar») |
| Type | **Alexandria**, for Arabic and English, two files (Arabic, Latin and digits), weights 400–800 in each. Text is 13 · 14 · 16 · 18 · 20 · 24, a section's name `--t-title`, and `clamp()` for a page's first words. A phone's tab names are 12 |
| Icons | one family drawn on a 24 grid by `design/icons.py`, 1.75px at every size, round ends: edit the shapes there and re-run it, never the path data in a page. An icon takes the colour of the words beside it; in the tools it sits in a 40px disc, black with an amber mark, amber where it is pressed. No emoji anywhere |
| Shapes | what is pressed is a **pill**; what is filled in is a **field**, 14px corners; what belongs together stands in a **card**, 24px, white or black alike, so two side by side match; a **disc** carries an icon, a letter or a number; the page's end has round shoulders, 32px («improve edges») |
| Edges | what only holds has a **hairline**, 1px `--rule`, the one that parts its rows. What is pressed or filled in has a line **half as thick again and darker**, 1.5px. A photograph has none round it: the hairline is drawn over it (`.work`, `.pic`), or a dark cover gets a pale halo («improve borders») |
| Layout, company | the claim and the order card · seven services as pictures, one of them big · our six projects, wide and narrow in turn, and their addresses folded under them · four figures · six folded questions · one black end. Wide screens stand on **five columns** of a 1020px page, and the end on three |
| Layout, tools | every tool opens on its one figure, large, on black, with what it is made of under it. Then what to press, then the records as cards. The tabs are pills, and on a phone a bar at its foot with the plus in the middle |
| Products | **النوخذة only.** The in-browser code editor was retired at the owner's request — do not reintroduce it |
| Contact | واتساب `+965 6589 4110` · انستغرام `@almuhallab.code` · `hello@almuhallab-code.com` |

`design/test_suite.py` pins these (sections `identity`, `design`, `order`, `home`). If a change
makes those checks fail, the change is wrong — fix the change, never the test.

**Almuhallab Code (المهلب كود) is a software company.** `www.almuhallab-code.com`
is the *company* website. **النوخذة is one system the company built and
runs — a product inside the site, never the site itself.** Do not put النوخذة's
portal, registration, plans or dashboard on the root page.

Static HTML5 PWA, Arabic-first (RTL), no build step and no dependencies.

- `index.html` — the company site. Carries no account UI.
- `nokhatha.html` — the النوخذة portal · `nizam.html` (the unified system: المركز المالي · صافي ·
  التوصيل · الميزانية in tabs over one data core, plus **التواصل** — the social
  media centre, a reference desk and not a publishing tool:
  the real channels, the brand pictures shown as they are with the size each platform
  uses, and copy written only from facts already on the
  site. It stores nothing — those are the company's facts, not the user's
  records, and an editable copy would be a second source of truth. No follower
  counts and no engagement figures: the page cannot measure either without
  inventing it) ·
  `admin.html` · `sw.js` · `manifest.webmanifest` (its `start_url` is
  `nokhatha.html` — the installable app is النوخذة, not the company brochure).
  Someone signed in who opens the portal is taken to their dashboard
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
  submission. It is six folded parts, checked again as it is typed. «املأ من سجلاتي»
  counts the orders of the filing's own year, never writes a zero over a figure, and names what
  it replaces. The preview reads as a statement, with the XBRL text folded under it; a filing
  kept twice for the same company and year is one record, and it can be downloaded again.
  The file names its schema first and holds no «--» in its comment: without either it is no
  XBRL document. Arelle (`pip install arelle-release`, offline) passes it against a stand-in for
  the IFRS schema, which cannot be fetched from this container. **No file has been through the
  ministry's portal yet.** The desktop app writes the same file, tag for tag: change both.
- **A computed total is a statement total, not another input.** Every readonly
  field in the filing carries `label.total` and owns a full-width row —
  label at the RTL start, amount at the end, `border-top` separator (heavier for
  the two roll-ups), stacking on mobile. Pinned by the suite.

#### The sheet

- **Every page's `<style>` is in one order**: the scale · the ground · the shapes · the parts ·
  this page. The first four are written once, in `design/shared_css.py`, and only the last is a
  page's own: there is no stylesheet file, so each page carries a copy, and copies drift. Edit
  them in the script, run it, then `service_pages.py`. `design/css_tools.py` gives each page
  only the rules its markup can use, and a page's own part never names a colour. It looks for
  each name by itself, so what a page has and never together is listed in `NEVER`, and
  `cut_checks` asks every page whether that is still so.
- **Five widths and no others**: 374, a small phone · 640, a phone · 760, where a bar with two
  buttons gets tight · 1000, a tablet · 1519, where the voice button has room for its second
  line. (There were seventeen.)
- **Spacing is one scale**: 4 · 6 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 56 · 80. Sections start one
  distance apart, 80px on a desktop and 56 on a phone. The room inside a card is `--in`: 24,
  20 on a phone, 16 on a small one, in big cards and small ones alike, so their words share one
  edge. A thing to press is 44px or more for a finger.
- **A sentence is 16px at 1.75, on every page**, and a line of it is 56ch at most, about seventy
  letters. 14px is for a label, a date, a small figure and the page's end, 13 for the least of
  them; four small cards on a phone keep 14, where 16 left two words to a line. A `b` is 700:
  inside a bold line a browser asks for 900, a weight the font does not have.
- **Three line spacings, two speeds, one curve**: 1.6 on `body`, `--lh-head` for headings and
  controls, `--lh-text` for paragraphs; `--fast` and `--slow`, with `--ease`. A page **must** set
  a line spacing on `body`: without one each font uses its own, and a share's symbol stood five
  pixels above its numbers.
- **A shape says all of what it is once**, through `--round`, `--line`, `--edge`, `--fill`,
  `--ring`, and one recipe rule draws it, the same on every page. Nothing declares a border, a
  background or a radius of its own, and nothing is written only for a later line to undo.
- **No style is left behind** («remove old css style», «renove old css»): no rule for markup
  that is gone, no token nothing reads, no stylesheet file. When a component goes, its CSS goes
  with it. A rule can also be dead without being unused: `design/css_audit.py` takes each
  declaration away in every state at seven widths and lists the ones that never change
  anything, and compares pictures of every page before and after a clean-up. Look at what it
  lists: a hover, a missing script or a sixth record is a state it may not have visited.
- **Three traps in the stylesheet, each found shipped**: a rule for a phone or a finger does
  nothing if a plain rule for the same thing comes **after** it. One selector a browser does
  not know (`::details-content`) drops the **whole rule** it is listed in: it stands alone. And
  a pseudo-element is not covered by `* { box-sizing }`.
- Colour values are **solved numerically against WCAG targets**, never picked by
  eye. Text ≥ 4.5:1 (body ≥ 7:1) against the darkest surface it can land on;
  essential UI boundaries ≥ 3:1; chart marks ≥ 2:1.
- **Amber is never laid thin.** Over black it is brown and over white it is cream, the two
  colours this site does not have: البحار's pulse was such a wash and turned the button
  brown every two seconds. It is a ring drawn outside the button now. A tap flashes a cool
  grey on white and nothing on black.
- **Every `:hover` rule sits inside `@media (hover: hover)`.** On a phone a tap
  leaves hover applied, so a row just closed went on looking open. Pinned,
  with a second check that every `animation` names keyframes that exist.
- **The page is drawn edge to edge on an iPhone** (`viewport-fit=cover`), so it
  keeps its own distance: `--side` is every page's side margin and grows to clear the notch,
  `--top` is the status bar. Use them, never a bare 16 or 20px at the edge of the screen. The
  installed app's status bar is `black`, not `black-translucent`, which put the masthead under
  the clock. Heights are `100svh` (with `100vh` first), and `text-size-adjust` is set, or
  Safari enlarges the text when the phone turns.
- **There is no dark theme.** The site is white whatever the device prefers:
  no `prefers-color-scheme: dark` block anywhere and `color-scheme: light only` on
  `:root`; without «only», Chrome on Android darkens the page itself. The suite fails if a dark
  override reappears.
- **The font files are ours to correct**: `design/font_files.py` sets the heights both
  Alexandria files declare, so every letter fits them, and unpacks the same two for the desktop
  app. Chrome gives a field its text at the
  font's own height whatever `line-height` says, and every Arabic word typed in one lost its
  tail («العلي» read «العلى»). Never link a webfont CDN — the CSP blocks it. Any new page
  carries `font-src 'self'`, preloads both files, and is precached. The digits of a table are
  `tabular-nums`; elsewhere they are not, since Alexandria's are wide that way.

#### The company page

- **The masthead is one row in three zones** (owner's requests, «make redisign header layout»,
  «improve topbar ux ui»): the brand at the start, three links centred on the page
  (خدماتنا · أعمالنا · كيف نعمل), the one action at the end, and on a phone the menu. A
  `1fr auto 1fr` grid keeps the links on the centre line. It shrinks once scrolled (two
  thresholds: 60px down, 24px up), and an amber underscore, the prompt's own, marks the section
  being read (`[aria-current]`, on the portal too). On a phone its button waits until the page
  has moved, since beside the full logo there is no room for it. The phone's menu fills the
  screen below the bar: a row for each section, then WhatsApp. The service pages carry the
  same bar with the language swap. In the tools and the console the name is the way back to
  the portal. The brand red never appears on the black bar.
- **The order card is the page** (design B). What a visitor taps is written into a sentence,
  letter by letter, and the one amber button opens WhatsApp with that sentence ready; every
  other WhatsApp link on the page carries it too. There is **no server** and the CSP forbids
  `form-action`, so the button is a plain link: with the script blocked it still opens the
  conversation, and the choices, which need the script, are not shown. Nothing is chosen for
  the visitor. The sentence has a fixed room and is set smaller when it grows, so no choice
  moves from under the finger. One amber button is on the screen at a time: the bar's turns
  into an outline while the page's own is seen.
- **The services are pictures that open, not sliders.** A native `<details name="svc">` each: it
  works by keyboard and with the script blocked, and one is open at a time. The first is big
  until another is pressed, so the grid never has a hole; on a wide screen the one pressed
  changes places with the open one. Each has an address (`#svc-web` …) that opens it, and an
  order button whose `data-need` writes it into the order; the row is opened **before** the
  jump, because opening one closes another above it.
- **Seven drawings, one idiom and one size**: each fills the box `0 0 160 112`, in a black line
  that is as thick at every size (`non-scaling-stroke`), with what moves in amber. Only the open
  one moves. A drawing of a written page (`.written`) is mirrored in English, so its lines start on the left. No Apple or Android logo is drawn: the platform names are set as text.
- **«أعمالنا» is the owner's own six projects** («add our busniss»): سبورتا · وين ·
  متسابقو الليل · Q Arena, each under its own cover and saying what its own site says, then
  Saud the Fighter and Saud Anime, which he added on the live site (2026-12-26). Those two are
  not open yet: no link and no address, and the card says where the work stands (`.state`) in
  the place of one. When one opens, it becomes a link like the rest. Each project's mail is
  folded under them (`#mails`), as he published it. A scene
  takes a wide place and a logo on a plain ground a narrow one, cut to them by
  `design/work_covers.py` from the pictures in `design/work/` («improve images layout»). Never
  a mawsoool cover: its page carries placeholder phone numbers. The section holds the `#work`
  anchor the service pages link to, beside `#services`, `#process` and `#contact`.
- **What is not needed at once waits folded under its own name** («make layout drop page»):
  `.drop`, a native `<details>`, opening at a pace the eye can follow.
- **The page ends on one black surface** («improve footer ux ui», twice): the last question and
  its button, the three channels written out in full, once, and the map of the site, on three
  columns. On a phone it is one screen: the two lists wait folded, and the logo signs it. With
  no script they are open. The app's pages end the same way, with whose system it is, help on
  WhatsApp and the way back; a tool on a phone ends at its tabs, and keeps those in its menu.
- **A sticky bar hides whatever an in-page link jumps to.** Every anchor
  target carries `scroll-margin-top` and `html` uses `scroll-behavior: smooth`, off under
  reduced motion. Tests that measure scroll positions must pass
  `behavior:'instant'` or they race the animation and read mid-flight values.
- **المهلب is the company; النوخذة is النظام الموحد it built and runs.** Never let the product
  name stand in for the company's.
- **The النوخذة section is hidden on the company page** (owner's request,
  2026-12-22, «hide alnoketha»): no section, and no link into the
  portal. The portal stays at `nokhatha.html`, and the sitemap still lists it.
- **One loop follows the scroll** (`follow` in the company page's script): every part
  reads the boxes it needs, then every part writes. Four handlers used to read and
  write in turn, and each write made the next read lay the page out again.
- **Nothing animates off screen.** An IntersectionObserver marks
  off-screen hosts `.offscreen` and the stylesheet pauses them (applied *by*
  the script, so a blocked script leaves everything running, never frozen mid-drawing). The
  pause needs `!important`: every animation here is declared with the `animation` shorthand,
  which resets `animation-play-state` to running. The suite **measures computed play-state in
  the browser** rather than grepping for the rule: the first version sat behind a broken
  comment, and the source contained a perfect rule the page never had.
- **Every number on the page is real and checkable**, and said once: the suite's own
  check count, 100% offline, zero trackers, and written in Arabic from the first line. No
  invented "projects completed", "happy clients" or "years of experience", and no
  testimonials or client logos the company cannot show. If a counter's underlying
  fact changes, change the counter (the suite pins the settled values).
- **One numeral system across the whole site**, matching `+965`: Latin digits everywhere,
  messages included. Digits typed on an Arabic keyboard are taken as the same digits.
- **Every form control needs a name** (`label[for]`, a wrapping `<label>`, or
  `aria-label`) and **every interactive target clears 24px** (WCAG 2.2 AA).
- The public page carries no link to the admin console: it only opened a password box.
- **Framer Motion, Lottie and any CDN library are impossible here** — the CSP is
  `default-src 'none'` with no build step. Don't accept a request to "add Framer Motion"
  by adding a script tag; build the effect instead.
- **No line opens with a dash or a dot**, in Arabic or English. On the service pages the
  generator ties a dash to the word before it (a no-break space), and in a heading on a
  phone the line break takes the dash's place (`.dash`). In the tools a sentence goes through
  `tie()` on its way to the screen; what a copy button copies does not. In a footer the pieces are
  separate and wrap whole, with a gap and no dot between them. **No hint and no choice
  is cut off** in its field either; keep an example short («البنك الوطني», «السالمية، ق 2»).
- **The four service pages are generated** (`design/service_pages.py`):
  `/تصميم-مواقع/`, `/تطبيقات-الجوال/`, `/موظف-ذكاء-اصطناعي/`, `/تصميم-شعار/`. The words are
  the owner's, Arabic and English, in `design/service_pages.json`; every rule is
  taken from `index.html`, cut down to what the markup uses, so there is no second
  look to forget. Re-run it after changing the company page's CSS — the suite
  fails if they have drifted. Read in English, a page also writes its WhatsApp message in
  English. Each shows what can be seen for oneself: our own projects, or البحار to talk to.
- **`/en/` is the company page in English, and it is generated** (`design/en_page.py`): the
  same markup, look and script as `index.html`, with the words of `design/en_page.json` in place
  of the Arabic. An Arabic word with no English there stops the script, so a page half in each
  language is never written. Re-run it after **any** change to `index.html`, its own checks
  count included; what is written for the right-hand side is turned in `TURNED`. The language
  button stands in the bar beside the logo; on a phone it gives its place to the order button
  once the page has moved. What the visitor chose is kept in `alm-lang`, which the service pages
  read. The tools stay Arabic.
- **The eleven small pages are generated too** (`design/small_pages.py`): four old
  addresses, six clean ones and `404.html`. The palette, emoji and font checks read **whatever
  `.html` is there**. Their words wait half a second, so a visitor who is moved on at once sees
  nothing flash. The not-found page leads to `/`, never to a relative address: it is served in
  place of `/a/b`, where «index.html» sent it back to itself forever.

#### The tools

- **Look at a screen with records in it** (pinned by `ux_checks`). Empty screens hid all of
  these: a row of four figures in a five-track grid, a break-even stock printed «+0.000», a bar
  labelled «طلب» with no figure, chart words at 6.5px on a phone. A chart is drawn at the
  width it is shown (`plotW()`), never drawn wide and scaled down.
- **They are built around what goes wrong** (from using them as a new customer on a phone;
  pinned by `flow_checks` and `record_checks`). A form folds away (`details.adder`) once its
  list has records, so records come first. Every form is `noValidate` and says what is wrong
  itself, in Arabic, under each field: the browser's bubble speaks the phone's language and
  names one mistake at a time. What is missing is named by its own label («اكتب رمز السهم»), and
  a phone stops at it clear of the tabs (`scroll-padding`). Anything removed or moved on offers «تراجع» in the message, and
  undo puts back **that one record**, never a snapshot of the list.
- **A record can be put right**: a share bought again joins the one that is there at the average
  cost, and an order can be corrected or opened again. A price keeps the day it was typed, an
  order the time it came, and the button that moves it on says what it does («أرسله للتوصيل»).
- The filing is kept as a draft as it is typed (`nokhatha-xbrl-draft-v1`, read as untrusted).
  A backup downloads and restores from المركز المالي; restoring merges, so it can never erase.
  An order is known by the moment it came, not its number, since every phone starts at
  `ORD-0001`: a second one with the number takes the next. A share is known by its symbol and
  stays as it is here. What was left alone is said (`kept_checks`).
- **What using it found** («improve ux ui», pinned by `use_checks`): digits typed on an Arabic
  keyboard open an account or the console as the Latin ones do (an account made before opens as
  typed too); an account suspended while signed in is signed out and told why; with no year typed,
  orders of two years are not added into a filing; a draft in a copy that is not restored is said
  to be left out; a Latin courier name is read from the left; a console left open is put away
  after half an hour; and `sw.js` carries over from the old copy any file the new one could not
  fetch.
- **A day's work in it** («make full improve ux ui», pinned by `work_checks`): from six orders up
  the log can be searched, by name, phone or number, as a person types them (one alef, either
  keyboard's digits, a phone however spaced); a map link in an address is pressed, not read; a
  share needs its symbol and not its company's name; and Enter in the filing goes to the next
  line, never sends it. The desktop app averages a share bought again, takes an empty line in the
  filing as zero and a loss carried forward as one, as the site does.
- **A long list opens short, and what leads into it lands on its own record**: the log shows the
  open orders and the latest thirty, the console fifty rows, and the rest at a press.
- **The console says what it is about to do, and to whom**, then says it was done only after it was
  saved. Its days and hours are the owner's own, a restore is all of the copy or none of it, and
  it closes after thirty minutes without a press (`console_checks`).
- **On a signal that has died the page kept on the device opens after three seconds** (`sw.js`):
  the network was waited for without end, and the app stayed blank. The console is never kept.
  The app's `scope` is `./n`, or a link to the company's page opened inside it.
- **No tab is marked open in the markup**: the first one used to show for half a second on a
  slow phone before the tab asked for, and then jump. On a phone the header leaves with the
  page; on its side it leaves and the tabs stay. Zero is neither a gain nor a loss and takes no
  colour or sign. The portal's dashboard reads the same records and prints only numbers and
  fixed words. In a test, open the folded forms with `open_forms()`.
- **A figure has no direction of its own.** In RTL «-119.000» painted as «119.000-», in
  tables, then in every field of the annual filing, then in its sentences. A cell and a
  field take `unicode-bidi: plaintext`, a sentence takes `amount()`, and a date in one
  `dated()`. The filing's totals are computed in whole
  fils (`fils()`), or a year that breaks even reads «-0.000». Pinned.
- Numbers are formatted with an **explicit `"en-US"` locale**. A bare
  `toLocaleString()` follows the visitor's device and printed Arabic-Indic digits
  beside Latin ones in the same table.
- Charts are hand-built inline SVG — the strict CSP forbids any chart library.
  Colour follows the encoding job: ordinal one-hue ramps where order carries
  meaning, a diverging pair for profit/loss where the sign is *also* shown by
  bar direction and a signed label.
- Data lives in `localStorage` under `nokhatha-*` keys (the admin console's own
  four are `almuhallab-admin-*`). Treat it as untrusted input on read: escape all
  rendered strings, re-coerce and **clamp every index** — a stored `plan` from a
  retired tier once crashed the dashboard because `PLANS[plan]` was undefined.
- **`window.Nokhatha` is the documented way in and out of the records**
  (`almuhallab/docs/API.md`, 1.2.0) — reads, writes, export/import, change events.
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
- `favicon.svg` (the owner's «AC») is the tab icon for `index.html`; `icon.svg`
  (the ⚓ anchor) is النوخذة's. Don't cross them: the company and the product are marked
  differently on purpose.
- The units print: `nizam.html` carries an `@media print` block that strips the
  chrome, forms and row actions so a statement prints as a document.
- **`design/film/` builds the النوخذة film** — a page driven by one timeline,
  seeked frame by frame rather than recorded, with the Arabic voice recorded a
  line at a time and the picture re-timed to the measured speech (never the
  other way: the captions are burned in, so a line that overruns speaks one
  sentence under another's caption). Loudness is fixed by measuring, not by
  re-recording — the API offers no target and takes came back 4 LU apart.
  It wears the site's look («update the film to the new look», 2026-12-31): colours, icons, font
  and logo are read from the site when it is built, so re-run it after any change to them.
  Pinned by `film_checks()`, whose checks were each proved able to fail.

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
- Verify in a real browser (Playwright, with `design/_browser.py` to find the preinstalled
  Chromium: its build number changes with the container).
- `python3 design/test_suite.py` is the full system test — 945 checks (the last one fails if the page's figure differs) covering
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
  nothing is worse than no button. It says «اسأل بصوتك» first and its name second. It steps
  aside over the page's end, where every way in is written out — and, since a swept
  measurement found it sitting on eleven other
  things a phone visitor scrolls past, over **any heading or control** it would
  otherwise cover, list rows and project tiles included. On phones it is an
  icon-only disc in the **inline-end** corner (in RTL a disc there clips where
  a line ends rather than where it starts). Below 1520px the pill shows its first line
  alone: the page fills the column, and the two-line pill sat on it.
  Two traps, both hit and both pinned: the pill's own `<b>` matched
  the dodge's own selector and hid it on every pixel of the page; and `.away`
  translates the pill, so testing its live rect made the test undo its own
  result — measure where it **rests**. The suite sweeps for covered headings
  *and* asserts the pill is still on screen for ≥35% of the page, because a
  dodge that always fires is not a fix.
- `design/voice-agent/` is the Arabic ElevenLabs voice agent + n8n lead
  webhook: an importable n8n workflow (webhook → validate → `voice_leads`
  data table → Arabic JSON reply the agent speaks), and the full agent
  config whose prompt is locked to the company's real facts (real channels, the six
  projects, the durations on the page, النوخذة free, no invented prices/clients). The suite
  compares it with the page. **The live agent is another copy** and is changed only on the
  owner's word: asked on 2026-12-23 it knew none of the page's new facts, and it promised callers
  a call back from numbers nothing keeps (the README has what to put there). Do not embed
  the ElevenLabs widget in the site — the CSP stays `default-src 'none'`.
- **A brochure site nobody can find is not finished.** The site carries
  `robots.txt`, a `sitemap.xml` of the company page in both languages, النوخذة's two and the four
  Arabic service pages (they link to `/#work`, `/#services`, `/#process` and
  `/#contact`, so those ids must stay), canonical URLs on all eight, `hreflang` between the two languages, Open Graph + Twitter cards, and JSON-LD
  (Organization and WebSite on the company page, SoftwareApplication on the portal: a page declares
  what it shows). The share card `og.png` is **drawn from the
  owner's logo** by `design/og_image.py`, so it cannot drift from the mark
  — re-run it after any change to the logo. The structured data states only
  facts already on the page: the real channels, النوخذة at 0 KWD, and
  **never an aggregateRating** — invented review markup earns a manual action.
  The six non-public pages carry `noindex`, and the suite fails if the sitemap
  ever lists one of them. `robots.txt` shuts nothing out: a page it shuts is never opened, so its
  `noindex` is never read. `robots.txt`, `sitemap.xml` (with real git `lastmod`
  dates) and `llms.txt` are **generated** by `design/seo_files.py` — run it
  after adding a page, and `--check` in the suite fails when the committed
  files have drifted. The company page also declares its **seven** services as an
  `OfferCatalog` (تطوير المواقع · تطبيقات الجوال · برمجيات مخصّصة · حلول الذكاء
  الاصطناعي · تصميم UI/UX · الحلول السحابية · **تطوير الألعاب**, added at the
  owner's request 2026-08-13), each asserted to appear verbatim on the page, and the two
  inner pages carry a `BreadcrumbList`.
- `design/instagram_covers.py` draws the whole Instagram set from the site's own icons
  (1080×1080, amber on black) — `design/instagram/`, and `almuhallab/brand/` where the tools
  offer them for download: twelve
  highlight covers **and the account's profile picture** (`profile-dp`). The DP
  is sized differently on purpose — a cover is one of twelve read at ~64px under
  a title Instagram prints, the DP carries the account alone at ~110px — but it
  is still kept well inside the crop, because **a square's corners sit 29%
  further from its centre than its edges**, so anything sized to the square gets
  shaved by the circle. No wordmark on it: at 110px the logo's name would be 7px tall,
  beside a handle Instagram already prints. The contact sheet shows the DP at
  150/110/44/32px — the four sizes Instagram really renders.
- **The desktop app is النوخذة, and its icon is the ⚓ anchor of `almuhallab/icon.svg`, on black.** `design/app_icons.py` draws every size of it, for the web app, Windows and macOS, from the one shape in `design/icons.py`. No anchor stands beside the name inside the app, the portal or the tools: the owner asked for it out of the screens (2026-12-23, «remove this logo»), and the icon was kept. `lib/ui/brand.dart` carries the site's colours, shapes and typeface. It can be compiled and tested here: Flutter for Linux, at the version `pubspec.yaml` pins, downloads from storage.googleapis.com, and `flutter analyze` and `flutter test` run on a copy laid out like the repository.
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
  the selector *list*, since a shape is written for many things at once;
  and `.btn.danger` lives in `admin.html`, not on the company page. Pinned by
  `--check` in the suite.
- `design/logo_pack.py` builds `design/logo-pack/` — what a printer or a partner asks for: the
  owner's logo untouched, the same as outlines (SVG and PDF, sharp at any size), the `>_` mark
  in amber, black and white, PNGs, a multi-size `.ico`, and a README in Arabic fixing the clear
  space, the smallest sizes and the CMYK figure for the amber (computed from sRGB — ask the
  printer for a proof). Re-run it after any change to the logo.
- `design/icon_pack.py` builds `design/icon-pack/` — 135 icons in the site's own line, as SVG, a
  sprite and a picture of them all; `--zip FILE` adds PNGs in black, amber and white. The
  site's own icons are in it, so `--check` in the suite fails when one of them changes.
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
- `design/capture.py` photographs the site with example records in it, `design/build_pdf.py` sets
  the pictures into the PDF sample, in words the naming check can read, and
  `design/admin_test.py` exercises the admin console. The pictures are not kept in the
  repository. Run the first two after a change of look: the sample shown to a customer once
  lagged two designs behind.
- **Everything generated goes under `design/out/`** — the screenshots, the PDF
  sample, the plate — never loose in `design/` beside the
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
  committed file.
- **Dates in generated filings must be computed in UTC** and anchored to the
  first of the opening month. Local-midnight parsing shifts the date east of
  Greenwich, and subtracting months from a 31st overflows into the wrong month.
- **The live site is Apache on the owner's own server, behind Traefik, and it reads
  `.htaccess`**: it answers with `nosniff`, `X-Frame-Options`, `Permissions-Policy` and HSTS
  (asked 2026-12-23; `SECURITY.md` has the table). **Publish only on the owner's word**, never
  through GitHub (`pages.yml` runs by hand only): the changed files alone go up, checked by hash, and the live addresses are asked
  afterwards. Reading `.htaccess` is not enough, because rules that are each right can be wrong
  together: `design/htaccess_check.py` asks a real Apache, and found three faults that were live.
  The app's icons are in `app-icons/`, never `icons/`: Debian's Apache keeps that address for its
  own pictures, and every one of ours answered 404 there. The domain left the shared hosting in
  December 2026: a publish goes straight to the VPS, by a helper that is deleted afterwards.
  `frame-ancestors` is ignored inside a `<meta>` CSP, so the three pages holding records also
  carry a **frame-buster** for a host that sends no header — hide first, navigate second,
  because a sandboxed frame can block the navigation.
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
