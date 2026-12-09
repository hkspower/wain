# almuhallab-code.com: the site repair's deploy zips

These two zips are fetched by the almuhallab server at a pinned commit and applied by its
deployer (`/srv/deploy` on the VPS). The deployer takes a snapshot of the whole site folder
first and then copies the zip's files over the site. It does not delete anything.

| file | contents | sha256 |
|---|---|---|
| `almuhallab-repair-a-3a0f7c8c.zip` | `fonts/cairo-600.woff2`, `fonts/cairo-OFL.txt`, six stylesheets, `index.html` | `3a0f7c8c6ce6b78c046abd0f9757f5ffa52c8a1b9f5087a74edb7c6b4af8a53b` |
| `almuhallab-repair-b-f0833488.zip` | `sw.js` | `f08334883466aadc27297829a5b04e56715cd86670879a18e5fb520e2155e3e1` |

Apply A first, then B. A puts the font in place before the new service worker can ask for it.
After B is live, delete `manifest.webmanifest` from the site folder. No page links it; only
the old service worker's list named it.

Nothing here changes the wain site. No file under `src/` or `public/` is touched.

## Espresso Ink theme (black, white, grey, brown)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-espresso-3d01f390.zip` | the eight recoloured stylesheets, `index.html`, the four service pages (at their Arabic folder names), `sw.js` (cache `almuhallab-v122-espresso1`) | `3d01f39034c703ace3d7be34c06734c2c59ab47846444e753804953c8d752cdf` |

One zip, one drop: it carries `sw.js` too, so no second apply is needed. Its files replace the
repair zips above. The deployer snapshots the site folder first, so a rollback is available.

## The rebuilt site (home and the four service pages)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-rebuild-b3b113c6.zip` | `index.html`, the four service pages at their Arabic folder names, `site-v200.css` (one stylesheet for all five pages), `site-v200.js` (the home form and header), `sw.js` (cache `almuhallab-v200-rebuild1`) | `b3b113c69088aa0fab89bf3dbbb98ce6f61b66a244c7a7fa3de37037237fbad4` |

New structure and copy, approved by the owner from a preview. The old stylesheets stay on the server,
so restoring the deployer's snapshot taken before this zip brings the previous site back whole.


## A week's browser cache for stylesheets and scripts (26 November)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-css-js-cache-24f1d36a.zip` | `.htaccess` (sha256 `f52e147d…c03b`, 232 lines) | `24f1d36a4b7656a67be12d55a84ca242967640a3f696b0f3ca7be2a3e40a4c60` |

The live `.htaccess` (sha256 `b3c8452c…4585`) with one rule added to its Caching block: every
`.css` and `.js` file gets `Cache-Control: public, max-age=604800`, the week fonts and images
already have. The admin scripts (`admin-*`, `mcp-admin-*`) are left out, and `sw.js` keeps
`no-cache`, because its own rule comes later in the file and wins. Every stylesheet and script
on the site carries a version in its name and the pages add a `?v=` token, so a change ships
under a new name or token. Checked on Apache 2.4.58 beside the live file: only `Cache-Control`
on the 32 public stylesheets and scripts changed; every status code and every other header
stayed the same.

## The JavaScript fixes from the 26 November scan

| file | contents | sha256 |
|---|---|---|
| `almuhallab-js-fixes-8320d33a.zip` | `index.html`, the four service pages, `404.html`, `site-v200.js`, `service-shared-v2.js`, `sw-update-v201.js` (new name), `sw.js` (cache `almuhallab-v201-js1`), `.htaccess` | `8320d33a0fc92e2bf2e8c0dba9479e98fb55b40a278c327db74d0dc57c217523` |

- **No reload on a first visit.** `sw-update-v201.js` replaces `sw-update-v87.js` on the five pages.
  A page the worker did not control when it loaded is already current, so it is not reloaded. A page
  with anything typed or chosen in a form is never reloaded. The new name matters: the previous
  worker served its cached copy of any listed script whatever its `?v=`, and it passes an unknown name
  to the network, so the last page it serves already carries the new code. `sw-update-v87.js` stays on
  the server, unused.
- **The quote form unlocks after a send.** Editing any field re-enables the button and removes the
  WhatsApp link that still held the old message. The message box stops at 2,000 characters.
- **`sw.js` answers a script or stylesheet only from the same version.** It used to match its cache
  while ignoring the query, so a change shipped with only a new `?v=` reached a worker-controlled
  visitor as the old file, and with the week-long cache from the previous entry, an open tab kept it.
  Correction to that entry: a new `?v=` alone was not enough for those visitors until this fix. Each
  file now has one cache entry; Apache's lowercase and the links' uppercase escapes count as one
  address. Offline, an address the worker does not hold gets the browser's offline error instead of
  the home page.
- **`404.html`** showed a logo that is not on the server (`logo-main-clean-v94.svg`); it now shows the
  rebuilt pages' text wordmark, in the 404 page's own colours.
- **`.htaccess`** answers 410 for six scripts no public page loads (`home-v7.js`, `main-menu-v98.js`,
  `nizam-v4.js`, `nizam-route-init-v87.js`, `nokhatha-app-v6.js`, `redirect-v87.js`). The files stay
  on disk, as the retired apps' pages do.
- `service-shared-v2.js` loses a reveal-on-scroll observer that had nothing left to reveal.

Checked before deploying, on Apache 2.4.58 with this `.htaccess` over HTTPS: 65 checks of the fixes
(first visits, deploys with and without typed text, offline, redirects, a `?v=`-only change, the
form, language, the 404 page, the 410s), the 146 checks from the rebuild, and the hand-over from the
current worker.

## Spacing and alignment on the home and service pages (26 November)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-spacing-dfbba7c9.zip` | `index.html`, the four service pages, `site-v200.css` (one stylesheet, `?v=20261126-align1`), `sw.js` (cache `almuhallab-v202-align1`) | `dfbba7c9de443cfd192c72c07efa956ca9df811d7168005cda06367dd67b6d61` |

- Section gaps match: the dark band and the hero no longer double or cancel them.
- Text inside cards sits on one inset per kind of box, instead of 16 to 36px.
- Card links in the same row sit on one line on tablets.
- The phone header button fits at 360px; below 390px it reads «ابدأ».
- The form's name and email pair is spaced like the other fields, and the dropdown arrow sits inside the border.
- The bars and bodies of the dark screens (terminal, browser, chat) line up.

Checked on Apache 2.4.58 with the live `.htaccess` over HTTPS: 65 checks of the site, 146 checks of the pages, and a re-measure at 11 widths (no page overflows at any of them).


## The locked identity, a service worker that installs, and fonts that ship (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-locked-dea35dc4.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock1`), `sw.js` (cache `almuhallab-v203-lock1`), `favicon.svg`, `wain-logo.svg`, `apple-touch-icon.png`, `fonts/` (Cairo 400, 500, 700, 800 and its licence) | `dea35dc48229bc3c8fdb89f31e3a9153143e63415bb309b974763a8351f90431` |

- **The masthead is brown again** (`#6f3f1c`) with white ink, the boum mark and the المهلب lockup. Surfaces below are white, the footer a cool grey, and `theme-color` and `color-scheme` are the locked values. Nothing on the five pages is cream or dark.
- **The service worker's precache lists only files on the server.** The previous list named 17 files that are not in any deploy zip, and install fails on a single 404, so the worker could not activate. The new list holds 16 files, each checked on disk and in a browser.
- **Fonts.** `cairo-600` is served by the 500 file, as the locked rule says. The Cairo Latin file and the Chakra Petch and JetBrains Mono files are removed; none is in the repo or its history. Their text falls back to Cairo or the system monospace.
- **Icons.** The apple-touch icon is the locked square mark on brown. `icon-v2` links point to `favicon.svg`.
- **Still 404 until supplied:** `sporta-logo.png`, `sporta-og-image.png` and `wain-preview.jpg`. No copy exists in the repo or its history.

Checked before packing, in Chromium: no contrast failures, no warm surfaces, no horizontal scroll at 390px or 1440px, no small targets, no unnamed controls, no JavaScript errors. The worker activates with all 16 files cached.


## Corrections to the locked-identity entry above (2 December)

- **File modes.** `almuhallab-locked-dea35dc4.zip` carried no Unix file modes. The deployer wrote its
  16 files as `0600`, owned by root, and Apache runs as `www-data`, so the home page and the service
  pages returned 403 from 07:56 UTC until the modes were corrected on the server at 07:58 UTC.
  `almuhallab-locked-75e75aa0.zip` has the same 16 files, byte-identical, with mode `0644`, and
  supersedes `dea35dc4`. The server already has the `0644` modes, so it was not applied again.
- **Files the server already had.** The entry above said the service worker precaches 17 files that
  are not on the server, and that install fails on one 404. That was wrong. The server holds them:
  `icon-v2*`, `favicon-v2.svg`, `apple-touch-icon-v2.png`, Chakra Petch, JetBrains Mono, Cairo Latin,
  `cairo-600.woff2`, `wain-logo.svg`, `sporta-logo.png`, `sporta-og-image.png` and `wain-preview.jpg`.
  The repo does not carry them, which is why a check against the repo alone looked like a gap.
  The three images listed as still 404 return 200.
- **Fonts no longer used.** The stylesheet no longer references Chakra Petch, JetBrains Mono or Cairo
  Latin, and the server still has them. English text now falls back to the system face and the mono
  labels to the system monospace. Restoring the rules is a stylesheet change and needs its own deploy;
  the owner decides which fonts stay.
- **`wain-logo.svg` replaced.** The deploy replaced the server's previous `wain-logo.svg` (1,460 bytes,
  viewBox `0 0 128 128`) with `brand-source/wain-logo.svg` (viewBox `0 0 120 120`). The previous file is
  in the deployer snapshot `almuhallab-20261202-105637.tgz`.


## The astrolabe mark, the new home copy and the matrix effect (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-astrolabe-62907010.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock4`), `sw.js` (cache `almuhallab-v206-lock4`), `service-shared-v2.js` (`?v=20261202-js2`), `matrix-hero.js` (new), `favicon.svg`, `apple-touch-icon.png` | `62907010392aed9190ab3c375ad3f1addecd2512995799fc18e5f20fdd7905ec` |

- **The mark.** The astrolabe from `design/brand` (the Main artboard, which the canvas recommends) replaces the boum in the masthead, the footer lockup, the 404 page and the tab icon. The apple-touch icon is the astrolabe in white on the brand brown. The structured data's logo points at `apple-touch-icon.png`.
- **The home copy.** The company page's copy, mapped onto the current layout. The English versions are the author's translation and need a native read.
- **The matrix effect.** A canvas behind the home hero, in brand brown on white. It stops under reduced motion and while the hero is off screen or the tab is hidden.
- **The 404 page** is white, on the site stylesheet.
- **Files.** Every file is `0644`, so the deployer keeps the modes.
- **Not in this zip.** `almuhallab-social-card-v2-1200x630.png` still shows the old mark on the server, and `logo-amber-terminal.png` remains there, no longer referenced.


## The top bar with the full logo, and the compact bar on scroll (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-topbar-30043de5.zip` | `index.html`, the four service pages, `404.html` (its own script is now allowed by its policy), `site-v200.css` (`?v=20261202-lock6`), `sw.js` (cache `almuhallab-v208-lock6`), `service-shared-v2.js`, `matrix-hero.js`, `topbar.js` (new), `favicon.svg`, `apple-touch-icon.png`, `logo-masthead.png`, `logo-topbar.png` (new) | `30043de5d583506240477363f59d9b15e73ef6c728d16f65021d135983d75227` |

- **The top bar** shows the full logo, tagline included, at the top of the page: 128px tall on desktop, 112px on tablets and 96px on phones.
- **On scroll** the bar shrinks to 64px and the cropped wordmark replaces the full logo. The thresholds are 60px down and 24px up, so the bar cannot flicker at the edge.
- **Anchors** clear the tall bar at the top (136px scroll margin) and the compact bar once scrolled (80px).
- **Files** are `0644`, so the deployer keeps the modes.

## Icons, the home-screen manifest, and alignment fixes (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-icons-f16b00d9.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock9`), `sw.js` (cache `almuhallab-v211-lock9`), `favicon.svg` (new tile), `manifest.webmanifest` (new), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (new) | `f16b00d976f8ba686c5ece56543708079fc6c7e3956e39cd924209ebf9154d42` |

- **Favicon.** The astrolabe is white on the masthead brown, in a rounded tile, with its line weights 1.3× for 16px. It is visible on light and dark browser tabs; the old brown-on-transparent mark nearly disappeared on dark tabs.
- **Home screen.** Every page links the `apple-touch-icon.png` and a `manifest.webmanifest` with 192px, 512px and maskable 512px icons. The home page and 404 page allow `manifest-src 'self'` in their policy; the service pages already did.
- **Feature icons.** The «مُختبَر لا موصوف» icon is a clipboard with a tick; «يعمل بلا إنترنت» is Wi-Fi with a slash. The speech bubble for «عربي أولاً» is unchanged.
- **Stroke weight.** Line icons draw 1.75px lines at every size (`vector-effect: non-scaling-stroke`), where they varied from 1.5px to 2.1px.
- **Arrows.** Link arrows are drawn in the icons' own line (a mask, mirrored for English), not the text characters ← and →, which came from each device's system font.
- **Alignment.** The feature-card numbers on the service pages sit at the start of each card in Arabic too; the section strip's first link lines up with the page text on tablets; the compact bar's lettering is centred with the language switch.
- **Files** are `0644`, so the deployer keeps the modes. Nothing is deleted from the site.

## Logo palette, a tag that clears the heading, and swatches on phones (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-layout-fdf11729.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock11`), `sw.js` (cache `almuhallab-v214-lock11`) | `fdf11729aa11c2ffe33b27871a33ceef18d5d68e12208d51ff48851d0c1fd07a` |

- **The logo page's sample palette** swaps the sand (#F6F0EA) and tan (#C9A27E) swatches for neutral greys (#E4E4E4 and #9E9E9E). The brand brown and the surfaces are unchanged.
- **The "مثال" tag** no longer covers the heading of the logo mock. Both top cells start 56px lower at every width; it overlapped from about 900px to 1040px as well as on phones.
- **Swatches** go two by two below 520px. Four labels were wider than a phone's drawing, and in the right-to-left row the overflow ran off the left edge.
- **Files** are `0644`, so the deployer keeps the modes. Nothing is deleted from the site.

## The .htaccess: the retired shorthand removed, and the HTTP/3 header kept (2 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-htaccess-21e936a0.zip` | `.htaccess` only | `21e936a0082de829ede7245abc5408a8285d329ce04a751793e8f7845a008b12` |

- **The shorthand** leaves the extensionless rewrite rule and its comment. Its stub file `nokha1.html` is the only reference left, as the project rules allow.
- **Visible change:** `/nokha1` with no extension now shows the 404 page, which links back to the portal. `/nokha1.html` still redirects.
- **HTTP/3 header kept** (`Alt-Svc: h3=":443"`) at the owner's choice. It only helps if the host serves HTTP/3. Check with `design/check-http3.sh` from your own machine; if it reports no h3, delete the block.
- **This is the first zip with a dotfile.** The deployer copies by rsync, which includes it, but the apply log is the check: it should read `applied 1 files`.
- **File** is `0644`, so the deployer keeps the mode.

## The UX audit fixes: link and label sizes, one start button on the home page, the 404 measure (3 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-ux-142e08f3.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock13`), `sw.js` (cache `almuhallab-v216-lock13`) | `142e08f391e1e428e2f60d78975738085300e6c414370ec2c0e900bc975e9c27` |

- **Inline arrow links** are at least 44px tall. They were 26 to 36px.
- **Text** is 14px or larger everywhere. The 12px labels (proof-card tags, the footer lockup, the phone toast, the swatch hex labels, the chat confirmation) and the terminal body at phone width are raised to 14px.
- **Breadcrumb links** are 44px tall, up from 32px.
- **The EN button** has a 16px label, up from the browser default of 13px.
- **The home page's header start button** is hidden while the bar is full height, where the hero button is right there. It shows once the bar compacts. At the top, one start-project tab stop is left.
- **The 404 lead** is capped at 34em, about 664px on desktop.
- **Files** are `0644`, so the deployer keeps the modes. Nothing is deleted from the site.

## The logo mock centred in its cells (3 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-centring-a380ece9.zip` | `index.html`, the four service pages, `404.html`, `site-v200.css` (`?v=20261202-lock14`), `sw.js` (cache `almuhallab-v217-lock14`) | `a380ece9be07f8e8b2e621dcd361b0a0dcb5b7a66422ad82e5f8a45edbe78cd4` |

- **The logo mock's mark and heading** sit at the middle of their cells. They were 18px low, because the space the tag needs was added only above them. The same room now sits above and below, and the tag still clears the heading at every width.
- **Files** are `0644`, so the deployer keeps the modes. Nothing is deleted from the site.

## The footer on the service pages (3 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-footer-37d087d0.zip` | the four service pages, `sw.js` (cache `almuhallab-v218-lock14`) | `37d087d0576fdae5da09c294f318f9d75e42098dc46a9d9ba6b1ed8a47d242db` |

- **The copyright row** on the service pages now matches the home page in both languages, including "All rights reserved" and "Almuhallab Code".
- **Files** are `0644`, so the deployer keeps the modes. Nothing is deleted from the site.
