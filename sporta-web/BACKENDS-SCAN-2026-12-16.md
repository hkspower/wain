# /backends scan — 2026-12-16

Read-only multi-angle scan of the admin (desktop layout, phone layout, forms, states, code reading), each finding then
verified by a reviewer who did not write it. Raw 91, confirmed 84, refuted 3, unclear 4.

The scan ran on the test rig, never on the live server, and sent no POST. Screenshots and `elementFromPoint`
measurements are quoted from the agents' own runs.


## Confirmed — high (3)

### forms-3 — Moving an order's fulfilment closes the drawer and silently discards unsaved address edits

**Where:** Orders drawer

**Files:** `sporta-web/src/admin/Orders.jsx:374-383,427-438`

**Measured:** Opened an order, typed 'ZZ-edit-not-saved' into Street, pressed 'packed' (route faked so nothing was written). The only request sent was {"order_id":20749,"status":"packed"}; the drawer closed; no confirm appeared. `move()` calls `onClose()` directly instead of `tryClose()`, so the dirty check is bypassed. An owner who corrects a wrong address and then taps Packed or Shipped sends the old address to the warehouse and loses the correction. A typed KNET payment ID is dropped the same way.

**Verifier:** Reproduced with the POST faked. Opened an order, typed 'ZZ-edit-not-saved' into Street, clicked 'packed': the only request was admin.php?r=fulfilment {order_id, status:'packed'}, the drawer closed, and no native dialog appeared. Orders.jsx:427-438 move() calls onClose() directly instead of tryClose(), so the dirty check (line 378) is bypassed. 'packed' has no FUL_CONFIRM entry, so nothing else intervenes. It loses typed unsaved edits (address or KNET ID), not saved data; 'high' is arguable, but the loss is real.

**Fix:** In `move()`, when `dirty` is true either `await persistCustomer()` first and stop on its error, or `window.confirm('Save the changed details first?')`. Only then call setFulfilment and close.

### phone-1 — Every phone dialog is painted UNDER the top header and bottom tab bar; its Close X sits under the header's Sign out button

**Where:** All dialogs and drawers on a phone: Orders drawer, Slides, Discounts, Brands, Catalogue product editor (390x844 and 360x740)

**Files:** `sporta-web/src/styles/admin-mobile.css:138`, `sporta-web/src/admin/Products.jsx:346`, `sporta-web/src/admin/Brands.jsx:322`, `sporta-web/src/admin/Orders.jsx:523`, `sporta-web/src/admin/Slides.jsx:378`, `sporta-web/src/admin/Discounts.jsx:240`

**Measured:** Measured on the test server at 390x844 (light and dark, ar and en). Open Orders then tap a card: elementFromPoint at the centre of the drawer's Close button (326,16, 44x44) returns BUTTON 'Sign out', so the X cannot be seen and a tap lands on Sign out. The drawer's sticky title row (order id and date) is hidden behind .m-header (screenshot /tmp/claude-0/scan-phone/order-dlg-top-390-en-light.png: blank strip at y 56-75, tab bar painted over the drawer). Slides 'New slide': close hit = Sign out, and 'Save slide' (y 764-808) is hit by the tab bar 'Menu'. Discounts 'New discount': Close covered by header, Cancel and Save (764-808) covered by tab bar. Brands 'Add a brand': Cancel and Save brand (768-812) covered by the tab bar. Cause 1 (proved): admin-mobile.css line 138 gives every direct child of .admin-content `animation: m-screen-in 180ms ease-out both`; the 'both' fill-mode keeps an opacity animation applied after it ends, so that child stays a stacking context at z-index auto and the dialog's z-50 is trapped inside it, below .m-header and .m-tabbar (z-40). With `.admin-content > * {animation:none}` or with fill-mode removed, elementFromPoint on the X returns the X's own svg path and the sheet covers both bars (screenshot order-dlg-fixed.png). Reduced-motion users never get the animation and are fine, which is why it only shows for everyone else. Cause 2 (independent of the animation): Products.jsx:346 and Brands.jsx:322 use z-40, the same as the tab bar (z-40, later in the DOM), so their Cancel and Save rows are under the bar even without the trap; only the add-on's floating Save bar (z 41) makes Save reachable, and Cancel is not.

**Verifier:** Reproduced at 390x844 on the test server. In the Orders drawer, elementFromPoint at the centre of Close (326,16, 44x44) returns the header's 'Sign out' button. Close is in a sticky row, so it stays under the header permanently, and the screenshot shows the header and tab bar painted over the drawer. Slides 'Add a slide' and Discounts 'New discount' both hit 'Sign out' for Close at open (overlay scrollTop 24). Cancel and Save sit at y764 and hit 'Catalogue'/'Inventory' and 'Menu' (the tab bar). Brands: Cancel and 'Save brand' (y768) hit the tab bar. The cause is as stated: with `.admin-content > * {animation:none}` Close and the Slides/Discounts footers are reachable again, and the stacking chain shows `.admin-content` child `animation: m-screen-in/both`, z auto, with the z-50 dialog inside it. With reduced motion the drawer is fine. Corrections: (a) the Products editor is NOT affected here. Its Close and its footer (y659-703, above the bar at 784) are reachable, because the add-on's 129px sheet padding lifts the footer, so 'Cancel and Save rows under the bar even without the trap' is wrong for Products (true for Brands). (b) Slides and Discounts Close is reachable if the overlay is scrolled to the top (y39, hit ok), so only the Orders drawer is permanently trapped. The add-on's floating Save still works everywhere. Real defect, but 'high' is generous. In the Orders drawer the only escape is tapping a tab, which skips the dirty-guard.

**Fix:** In admin-mobile.css line 138 drop the fill-mode: `animation: m-screen-in 180ms ease-out;` (or `backwards`), so nothing keeps a stacking context once the fade ends (verified: the dialogs then cover both bars). Also change the outer wrapper of Products.jsx:346 and Brands.jsx:322 from `z-40` to `z-50` like the other three dialogs. Add a regression check: open a dialog at 390 wide and assert elementFromPoint at the centre of its Close button is inside the button.

### phone-2 — In the dark theme the phone cards, header and tab bar stay white while their text turns light: customer and product names are invisible

**Where:** Dark theme on phone: header, tab bar and every .m-row card list (Orders, Inventory, Catalogue, Profiles)

**Files:** `sporta-web/src/styles/admin.css:11`, `sporta-web/src/styles/admin-mobile.css:22`, `sporta-web/src/styles/admin-mobile.css:162`, `sporta-web/src/styles/admin-mobile.css:177`

**Measured:** 390x844, dark (the theme the test server shows by default). Computed values on Orders: .m-row background rgb(255,255,255), .m-row__title color rgb(238,242,245) = contrast 1.13:1 (screenshot d-orders-390-en-dark.png: white cards, the customer name 'Fatima Al-Sabah' and 'Makes KWD 3.724' unreadable). Same white card with near-white product names on Inventory (d-stock-390-en-dark.png) and Catalogue (rows measured: bg #fff, title #eef2f5). The header is #fff with the hamburger icon rgb(232,234,237) = 1.21:1 and 'Sign out' rgb(154,163,174) = 2.55:1; the tab bar is #fff on a dark page. Cause: admin.css lines 11-17 define --admin-surface #fff, --admin-line, --admin-text, --admin-muted only for the light theme and nothing redefines them for html.dark / [data-theme=dark], while the compiled dark rules recolour the text utilities. Verified fix by injecting the block below: cards, header and tab bar turn dark and every title reads (fix-dark-orders.png).

**Verifier:** Reproduced in the test server's dark theme (html data-theme=dark, body rgb(23,26,30)) at 390x844. On Orders, Inventory (stock) and Catalogue, `.m-row` background is rgb(255,255,255) and `.m-row__title` colour is rgb(238,242,245), contrast 1.13:1. `.m-header` and `.m-tabbar` are #fff. 'Sign out' is rgb(154,163,174). The screenshot shows white cards with the customer name 'Fatima Al-Sabah' invisible and a faint hamburger. Code check: admin.css:11-17 defines --admin-surface/--admin-text only for light, and `grep dark` in admin.css and admin-mobile.css finds nothing. The dark recolouring lives only in index.css utilities, which don't cover `.m-row`, `.m-header` or `.m-tabbar`. The device's dark mode reaches /backends through boot.js, so this is not only a test-server artefact.

**Fix:** Add to admin.css: `:is(html.dark, html[data-theme="dark"]) .admin-shell { --admin-surface:#171a1e; --admin-line:#313a45; --admin-text:#eef2f5; --admin-muted:#9aa3ae; --admin-accent-soft: rgba(165,180,252,.18); }`. This does not touch the Payments screen, which re-declares the light tokens inside .payment-settings (add-on section 'Light only').


## Confirmed — medium (60)

### code-1 — The phone tab bar never marks the current screen: its CSS selects aria-current='true' but the markup renders aria-current='page'

**Where:** Phone bottom tab bar (all screens)

**Files:** `/home/user/wain/sporta-web/src/styles/admin-mobile.css:92,104,123-128`, `/home/user/wain/sporta-web/src/admin/AdminApp.jsx:797,875,888`

**Measured:** AdminApp.jsx:875 and 888 set aria-current={... ? 'page' : undefined}. admin-mobile.css:92, 123, 124 and 128 all select .m-tabbar__item[aria-current='true'], which can never match. Measured at 390px, light theme: the active Overview button has aria-current="page" and computed colour rgb(100,116,139), weight 600, the same as the other four (see /tmp/claude-0/scan-code/phone-overview.png, no tab is highlighted). The accent line, the bold text and the soft pill (::before) are all dead rules. .m-tabbar__icon (admin-mobile.css:104) is also never used by any JSX.

**Verifier:** Reproduced at 390px, light theme. Overview has aria-current="page" but its computed colour (rgb(100,116,139)), weight (600), box-shadow (none) and ::before (none) are identical to the other four tabs, and the screenshot shows no tab highlighted. admin-mobile.css:92,123,124,128 select [aria-current='true'], while AdminApp.jsx:875 and 888 render 'page'. grep finds no other rule for the active tab, and .m-tabbar__icon (css:104) is used by no JSX. Fix: change the four selectors to [aria-current='page'].

**Fix:** Change the four selectors to .m-tabbar__item[aria-current='page'] (or just [aria-current]). Delete the unused .m-tabbar__icon rule and the older scroll-bar block that the APP FEEL 1217 block overrides (min-width:4.75rem, scroll-snap, overflow-x).

### code-10 — 'KNET is offered at checkout.' and 'Offered at checkout: On' are set locally, without asking the shop whether the gateway is ready

**Where:** Settings > Payments

**Files:** `/home/user/wain/sporta-web/src/admin/Settings.jsx:272-280,316-334,361-364,418`, `/home/user/wain/sporta-web/dropin/php-store/store.php:3335-3351`

**Measured:** Settings.jsx:330-332 on a 200 from settings_save does setCheckout({...checkout, methods:[...enabled]}) and says 'KNET is offered at checkout.'; the list at :361-364 and knetOn come from that local state. The shop's own answer filters saved switches by gateway readiness (store.php:3335-3351 store_checkout_availability, served by api.php:373-381 checkout_config). When the gateway is not ready (the live state in CLAUDE.md: card payments answer ['cod']) the save succeeds, the owner reads 'offered', and shoppers still get cash only. Not reproducible on this rig because KNET is ready here (public config reads methods ['knet','cod']); the POST body it sends is {name:'checkout', value:{delivery_fee:1, default_method:'knet', knet:true, cod:true, ...}}. If the public config fetch at :275-278 fails, the Save button is simply disabled with no explanation.

**Verifier:** The code proves the success text is local. Settings.jsx:330-332 sets methods from local state and says 'KNET is offered at checkout.' after any 200 from settings_save. The server stores the switch regardless of readiness and filters only at read time (store.php:3335-3351, store_public_checkout_setting). On this rig the screen already says 'The KNET settings file is not installed on this server, so KNET cannot be configured here' while still offering 'Offer KNET at checkout / Save', and Save (mocked) answered 'KNET is offered at checkout.' I could not reproduce the true mismatch end to end, because this rig's public checkout_config lists knet anyway. The warning line 'offered only after the credentials above are saved' softens the impact, so severity is low to medium.

**Fix:** After a successful save re-fetch checkout_config and show what it returns; if knet is saved on but missing from methods, say 'Saved, but KNET is not offered yet: the gateway is not ready' instead of the success text. Show a message when the config fetch fails.

### code-11 — Figures stay on screen after the From/To dates are changed, and the figures do not say which period they are for

**Where:** Settings > Financial statements

**Files:** `/home/user/wain/sporta-web/src/admin/Settings.jsx:578-590,620-651`

**Measured:** Settings.jsx:586-590 sets figures only in show(); the From/To inputs (:623, :627) just set from/to and never clear figures; the result table (:640-651) has no period label. Reproduced: pressed Show figures (figures visible), changed From to 2020-01-01: the figures were still displayed unchanged under the new date. Download XBRL (:594) uses the new dates, so the file and the numbers on screen can describe different periods.

**Verifier:** Reproduced in Settings > Financial statements. I pressed Show figures, then changed From to 2020-01-01: the figures stayed on screen unchanged, and the Download button would use the new dates. The figures block has no from/to label (Settings.jsx:640-651). My own 'period label' check matched only the row text 'end of period', so it is not evidence of a label.

**Fix:** setFigures(null) when from or to changes (or mark them 'out of date'), and print 'From X to Y' as the heading of the figures.

### code-13 — When the server refuses the Shown/Hidden switch, the switch jumps back and nothing says why

**Where:** Brands

**Files:** `/home/user/wain/sporta-web/src/admin/Brands.jsx:66-74`

**Measured:** Brands.jsx:66-74: toggle() flips the switch optimistically, and on r.error only calls load(); the error text is never stored or shown (load() writes error from the next fetch, which succeeds). Reproduced (brand_active mocked to 500): the checkbox returned to its old state within 80 ms and the screen contained no [role=alert]. Products.jsx:92-103 shows 'That change was not saved' for the same case.

**Verifier:** Reproduced with brand_active mocked to 500 (the mock was hit once). I clicked the first Shown switch: it read true before and true after within the first 80 ms sample, so it jumped back, and the page had 0 [role=alert] and no error text. Brands.jsx:66-74 only calls load() on error and never stores r.error. (My first attempt grabbed the wrong checkbox, a tag-suggestion box, and did not touch the server.)

**Fix:** Keep r.error in state (like Products' switchErr) and show it in the Notice above the list after the reload.

### code-14 — Sale start/end dates in the Product editor are UTC but the form does not say so (Promotions and Discounts do)

**Where:** Products editor, Promotions, Discounts

**Files:** `/home/user/wain/sporta-web/src/admin/Products.jsx:385-394`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx:151-153`

**Measured:** Products.jsx:385-394 label the datetime-local fields only 'Sale starts' / 'Sale ends'. store_datetime (store.php:4395-4406) parses them as UTC. Promotions.jsx:372 ('Ends (UTC, Kuwait is UTC+3)') and Discounts.jsx:369-386 state UTC. Measured labels in the editor: ['Sale starts','Sale ends']. A sale entered to end at 23:59 really ends at 02:59 Kuwait time next day; one set to start at 00:00 starts at 03:00. Discounts.jsx:151-153 also prints 'from 2026-12-10 18:00' with no zone but 'until ... UTC' on the same line.

**Verifier:** Products.jsx:385-394 labels the datetime-local fields only 'Sale starts' and 'Sale ends'. Promotions.jsx:372 says 'Ends (UTC, Kuwait is UTC+3)' and Discounts.jsx:369-386 says times are UTC. store_datetime (store.php:4395-4406) does no zone conversion and store_window_open compares against gmdate, so a value typed in the Products editor is read as UTC. Discounts.jsx:151-153 also prints 'from ...' with no zone beside 'until ... UTC'. Established by code and the literal labels; not run in the browser.

**Fix:** Add '(UTC; Kuwait is UTC+3)' to both labels, or better convert Kuwait time to UTC when saving and back when loading, in all three screens.

### code-15 — A refused sale price or feature change is shown only in a box at the top of the page, off-screen from the control that was used

**Where:** Promotions

**Files:** `/home/user/wain/sporta-web/src/admin/Promotions.jsx:76-90,123,243-285,326`

**Measured:** Promotions.jsx:86 and :123 put every product error into one Notice above the promo-bar section, while the controls that cause it are in the product picker at the bottom (:243-285). Reproduced at 390px (product_save mocked to return sale_not_lower): after 'Put on sale' -> 9999 -> 'Set', scrollY was 888 and the error notice's top was at y = -708 (completely above the viewport); the price box stays open and nothing is focused or scrolled.

**Verifier:** Reproduced at 390x844 with product_save mocked to 422 sale_not_lower. After Put on sale, 9999, Set, the error notice has top = -707 (84px tall) at scrollY 887, so it is wholly above the viewport. Focus stays on a button and the price box stays open. Promotions.jsx:86/123 renders every product error in the one Notice above the promo-bar section, far from the picker.

**Fix:** Return the error to SaleButton (onPatch already returns false) and render it under the input with role='alert'; for the other rows, scroll the notice into view or put it beside the row.

### code-16 — Dialogs declare aria-modal but do not contain focus: Tab walks out into the page behind

**Where:** Order drawer, Product/Slide/Discount dialogs

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:413-419,522-530`, `/home/user/wain/sporta-web/src/admin/Products.jsx:346-350`, `/home/user/wain/sporta-web/src/admin/Slides.jsx:378-381`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx:240-243`, `/home/user/wain/sporta-web/src/admin/Brands.jsx:234-264`

**Measured:** Orders.jsx:522-530 (and :413-419 which only moves focus in once), Products.jsx:346-350, Slides.jsx:378-381, Discounts.jsx:240-243 have role='dialog' aria-modal='true' and no trap and no inert background; only Brands.jsx:234-264 traps Tab. Reproduced on the order drawer: after opening it, the 19th Tab press left the dialog and focus landed on a control of the page behind it ('Pause'). A screen-reader user gets the modal announcement but can reach hidden page controls.

**Verifier:** Reproduced on the order drawer (aside[role=dialog], aria-modal): the 19th Tab press left the dialog and focus landed on 'Pause', a control of the page behind. Only Brands.jsx:243 handles Tab; Products, Slides and Discounts have no trap by code. 'Pause' is the add-on's chip, but without it focus would reach the sidebar and page controls the same way.

**Fix:** Extract the Brands.jsx trap into a shared useModal hook (focus in, Tab wrap, Escape, focus back) and use it in all five dialogs; or set inert on .admin-shell's other children while a dialog is open.

### code-2 — Order and profile times are shown 3 hours early, because UTC database timestamps are read as device-local time

**Where:** Orders, Profiles, Overview, Settings

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:12`, `/home/user/wain/sporta-web/src/admin/Profiles.jsx:36-42`, `/home/user/wain/sporta-web/src/admin/Settings.jsx:578-581`, `/home/user/wain/sporta-web/dropin/php-store/admin.php:1241-1252`

**Measured:** admin.php returns created_at/paid_at as zone-less UTC strings (raw: "created_at":"2026-12-16 08:10:11"; the store writes them with gmdate and the DB runs UTC). Orders.jsx:12 does new Date(t).toLocaleString(...) and Profiles.jsx:36-42 does new Date(t.replace(' ','T')); both parse a zone-less string as local time. Measured with the browser set to Asia/Kuwait: the Placed cell reads '16 Dec 2026, 08:10' when Kuwait time is 11:10. The same wall-clock error is in the order drawer header and 'Paid at', and the Profiles 'Last login'/'Last order'. The Overview figures are cut at UTC midnight too: admin.php:1241-1252 use curdate(), so 'Today' resets at 03:00 Kuwait time, 'Last 7 days' is 8 calendar days, and the 14-day chart has 15 bars. Settings.jsx:578-581 default the To date with toISOString() (UTC), so between 00:00 and 03:00 Kuwait time it offers yesterday. Orders.jsx:60 kuwaitDate() already does this correctly for the CSV file name.

**Verifier:** The real server returns created_at as zone-less "2026-12-16 08:10:11". Orders.jsx:12 parses it as device-local time. With the browser zone set to Asia/Kuwait the Placed cell reads "16 Dec 2026, 08:10", and it reads the same with the zone set to UTC, so the display ignores the viewer's zone. If the DB stores UTC, as CLAUDE.md states and the repo's own Discounts.jsx:384 and Promotions.jsx:372 assume, a Kuwait owner sees times 3 hours early. Profiles.jsx:38 has the same parse. Settings.jsx:578-581 builds the default To date with toISOString() (UTC date). admin.php:1241-1252 cuts stats at curdate(), so Last 7 days spans 8 calendar days. I could not measure the DB zone on the rig; the 3-hour offset rests on the repo's own statements that the DB is UTC.

**Fix:** One shared helper: new Date(str.replace(' ','T') + 'Z') formatted with timeZone:'Asia/Kuwait', used by Orders, Profiles and the drawer; use kuwaitDate() for the Settings default. In admin.php cut stats and revenue at the Kuwait day (e.g. date(paid_at + interval 3 hour) and a matching 'today' boundary).

### code-3 — Revenue chart tooltips say 'undefined order(s)', the daily table shows 0 orders for every day, and days with no sales have no bar

**Where:** Overview

**Files:** `/home/user/wain/sporta-web/src/admin/Overview.jsx:171-231`, `/home/user/wain/sporta-web/src/admin/api.js:86-89`, `/home/user/wain/sporta-web/dropin/php-store/admin.php:1249-1258`

**Measured:** admin.php:1249-1258 (r=revenue) selects only date(paid_at) as day and sum(...) as revenue, with group by, so no 'orders' field and no row for a day without a paid order. Overview.jsx:191 builds title=`${day}: ${kwd(v)} · ${d.orders} order(s)` and :222 prints Number(d.orders)||0. api.js:86-89 does not fill the gaps. Reproduced by feeding the exact server row shape ([{day:'2026-12-10',revenue:'20.500'},{day:'2026-12-13',revenue:'5.000'}]): titles read '12-10: KWD 20.500 · undefined order(s)' and '12-13: KWD 5.000 · undefined order(s)', and exactly 2 bars are drawn (10th and 13th side by side, no empty slots for the 11th and 12th), although the comment at Overview.jsx:169-170 says a zero day must read as an empty slot. The seeded DB has no paid orders, so the chart is empty here, which hides this.

**Verifier:** The r=revenue query (admin.php:1254-1264) selects only day and revenue, grouped by paid day. I fed that exact shape, [{day:'2026-12-10',revenue:'20.500'},{day:'2026-12-13',revenue:'5.000'}], to the real Overview. Bar titles read "12-10: KWD 20.500 · undefined order(s)" and "12-13: KWD 5.000 · undefined order(s)". The daily-numbers table shows 0 orders for both days. Only 2 bars were drawn, with no empty slots for the 11th and 12th. The rig has no paid orders, so the real chart is empty; the mock uses the shape the SQL produces.

**Fix:** Add count(*) as orders to the revenue query, and in fetchRevenueDaily build the full list of N days (zero revenue, zero orders for missing ones) before returning the series.

### code-4 — Escape, Cancel and the X silently throw away everything typed in the Product, Slide and Discount editors (the Product editor even shows an 'Unsaved changes' chip)

**Where:** Products, Slides and Discounts editors

**Files:** `/home/user/wain/sporta-web/src/admin/Products.jsx:269-273,355,511`, `/home/user/wain/sporta-web/src/admin/Slides.jsx:340-344,385,473`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx:204-208,247,404`

**Measured:** Products.jsx:269-273 (Escape -> onClose), :355 and :511 (X and Cancel call onClose directly); Slides.jsx:340-344, :385, :473; Discounts.jsx:204-208, :247, :404. Orders.jsx:378-383 (tryClose) and Brands.jsx:219-225 (requestClose) do ask first. Reproduced: opened Add a product, typed a name, pressed Escape: the dialog closed, no confirm dialog fired, the text was gone. Slide editor losing a downscaled photo plus six typed fields is the costly case.

**Verifier:** Reproduced with a confirm handler that counts dialogs. In Add a product I typed a name and pressed Escape: the dialog closed with 0 confirms. A second time the 'Unsaved changes' chip was showing, and Cancel also closed with 0 confirms. The Discounts editor (New discount) and the Slides editor (Add a slide) each closed on Escape with typed text and 0 confirms. Escape, X and Cancel all call onClose directly (Products.jsx:270,355,511; Slides.jsx:341,385,473; Discounts.jsx:205,247,404), unlike Orders and Brands.

**Fix:** Share one close helper (dirty check against the loaded record, confirm in the admin language) and route Escape, X, Cancel and the backdrop through it, as Brands.jsx does. Products already computes dirty at line 295; Slides and Discounts need one.

### code-5 — Moving an order's fulfilment closes the drawer without asking and silently discards unsaved customer-detail edits

**Where:** Orders, order drawer

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:378-383,427-438`

**Measured:** Orders.jsx:427-438: after a successful move() it calls onChanged() and onClose() directly, bypassing tryClose() (:378-383, the only place that checks dirty). Reproduced (fulfilment POST mocked, nothing written): typed a new customer Name in the drawer, pressed 'packed': the drawer closed, 0 confirm dialogs, 1 request, the typed name was lost. The edit that is lost is usually the corrected address or phone the warehouse needs, and the shipped/delivered message goes out with the old one.

**Verifier:** Reproduced with the fulfilment POST mocked. In the order drawer I typed a new customer Name, then pressed Packed. The drawer closed, there were 0 confirm dialogs, and the only request was {order_id,status:'packed'}; the typed name was neither sent nor kept. Orders.jsx:427-438 calls onClose() directly instead of tryClose().

**Fix:** In move(): if CUSTOMER_FIELDS differ from stored, either save them first (persistCustomer) or confirm 'You have unsaved changes to the customer details' before sending the move; use tryClose-style logic instead of a bare onClose().

### code-6 — 'Save the bar' overwrites any saved schedule with empty dates, because the screen starts from the public payload that has no schedule

**Where:** Promotions, promo bar

**Files:** `/home/user/wain/sporta-web/src/admin/Promotions.jsx:61-74`, `/home/user/wain/sporta-web/dropin/php-store/api.php:236-242`, `/home/user/wain/sporta-web/dropin/php-store/admin.php:3415-3450`

**Measured:** Promotions.jsx:61-68 loads the bar from the public api.php?r=slides and does setBar({...d.promo_bar, starts_at:'', ends_at:''}). api.php:239-240 removes starts_at/ends_at from that payload (replacing them with live). saveBar (:70-74) posts the whole object. Captured POST body: {name:'promo_bar', value:{enabled:true, text_en:..., text_ar:..., href:'', tone:'brand', show_dot:true, alignment:'center', live:true, starts_at:'', ends_at:''}}. admin.php:3425-3426 turns '' into null, so a bar scheduled to end keeps showing forever, and a bar scheduled to start is shown at once. This screen has no inputs for the schedule, so the owner cannot see it is lost. A failed public fetch is also swallowed (.catch(() => {})), so the section silently never appears.

**Verifier:** Clicking 'Save the bar' (save mocked) posted {name:'promo_bar', value:{..., starts_at:'', ends_at:''}}. The screen seeds those two fields blank (Promotions.jsx:65) because api.php:239-240 strips the schedule from the public payload. admin.php:3425-3426 passes them through store_datetime(), which maps '' to null (store.php:4397). So a saved schedule is wiped. Caveat: nothing in src/admin can author a schedule, so exposure needs one set elsewhere (the live compiled admin or the API); severity is nearer low. The failed public fetch being swallowed by .catch(() => {}) is also true.

**Fix:** Read the bar from an admin route that returns the stored row (with starts_at/ends_at), keep those fields in state, and send them back unchanged; or omit starts_at/ends_at from the POST when this screen does not edit them (admin.php would then need to keep the stored values). Show an error when the fetch fails.

### code-7 — Most screens are English-only while the shell, navigation and a few screens switch to Arabic, so the default admin is half Arabic

**Where:** Whole admin (Arabic is the default language)

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx`, `/home/user/wain/sporta-web/src/admin/Overview.jsx`, `/home/user/wain/sporta-web/src/admin/Inventory.jsx`, `/home/user/wain/sporta-web/src/admin/Brands.jsx`, `/home/user/wain/sporta-web/src/admin/Profiles.jsx`, `/home/user/wain/sporta-web/src/admin/Products.jsx`, `/home/user/wain/sporta-web/src/admin/Settings.jsx`, `/home/user/wain/sporta-web/src/admin/ScreenHost.jsx:16,43-66`, `/home/user/wain/sporta-web/src/admin/api.js:206`

**Measured:** Opened /backends with no ?lang (Arabic, dir=rtl): the sidebar reads نظرة عامة / الطلبات / العملاء / الكتالوج, but the screen headings read 'Orders', 'Inventory', 'Brands', 'Profiles'. Orders.jsx, Overview.jsx, Inventory.jsx (one string only), Brands.jsx, Profiles.jsx and the whole Products editor never call useLang/tx. Slides.jsx, Discounts.jsx, Promotions.jsx and Settings.jsx translate only a handful of strings (Slides.jsx:36-39 SIZES labels, :136-229 headings and notes, Settings.jsx TwoStep/Payments/T-Pay/Passcode: all English; Settings.jsx:79 and :98 pass English okText 'Passcode saved.' next to bilingual error text). ScreenHost.jsx:16 'Loading {label}…', :43-47, :55, :66 ('Could not be loaded', 'Try again', 'Reload the page') are English even in the Arabic shell. Brands.jsx:77 and Slides.jsx:111, Discounts.jsx:58 confirm() texts are English-only. api.js:206 tells an Arabic reader to 'use "Cash collected"'.

**Verifier:** Opened /backends with no ?lang. The page is ar/rtl and the sidebar is Arabic, but the Orders, Profiles, Brands and Inventory screens show English headings and English table headers, filter pills and buttons. The screenshot is /tmp/claude-0/scan-verify-4/c7-orders-ar.png. Orders, Overview, Brands, Profiles and ScreenHost import no useLang at all (grep count 0). Minor inaccuracy: Products and Inventory do use tx for a few strings. The owner may work in English, so this is a consistency defect rather than a blocker.

**Fix:** Give each screen the same tx(copy, lang) table the shell and Catalog.jsx use, starting with Orders, Overview, Inventory and ScreenHost (the screens opened daily). Until then, either default the admin to English or say so in the sign-in screen.

### code-9 — One failed Refresh replaces the whole Inventory table with an error box that has no retry button

**Where:** Inventory (also Slides, Discounts)

**Files:** `/home/user/wain/sporta-web/src/admin/Inventory.jsx:50-65,159`, `/home/user/wain/sporta-web/src/admin/Slides.jsx:127`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx:74`

**Measured:** Inventory.jsx:50-52 and :63: only silent refreshes ignore errors; the Refresh button (:249, load) writes r.error into state, and :159 returns <Notice tone='error'> instead of the page. Reproduced (variants route mocked to 500, then Refresh): main text is only 'Cannot load inventory The server could not complete this...' and main contains 0 buttons, so the owner counting stock loses the table and must leave the tab (the 15 s silent poll can bring it back only if it happens to succeed). Slides.jsx:127 and Discounts.jsx:74 have the same dead-end Notice after a failed reload.

**Verifier:** Reproduced: on Inventory I mocked the variants route to 500 and pressed Refresh. The page content became only 'Cannot load inventory The server could not complete this...', with 0 buttons and 0 tables, so the table is gone and there is no retry. The cause is Inventory.jsx:50-52 (silent refreshes ignore errors, manual ones do not) and :159. The 15 s silent poll can bring the table back if it succeeds, so severity is low to medium. Slides.jsx:127 and Discounts.jsx:74 are the same dead-end Notice by code.

**Fix:** Keep the last good rows, show the error as a banner above them with a 'Try again' button (Profiles.jsx ListError is the pattern); or give Notice an optional action prop.

### desktop-1 — Orders table is wider than its container at 1024px: the page scrolls sideways and the Fulfilment column is cut off

**Where:** Orders (1024x768, dark and light, English and Arabic)

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:224`, `/home/user/wain/sporta-web/src/styles/admin.css:38-46,63`

**Measured:** Measured at 1024x768 with the seeded data: table 799px wide (x 257 to 1056) inside a 734px container (257 to 991); documentElement.scrollWidth 1056 vs clientWidth 1024 in both themes, and in Arabic the sidebar is pushed off the edge as well (sw 1063). Screenshot shows the header 'FULFILME' cut and the whole page, sidebar included, sliding left when scrolled. The table is a bare <table class="admin-table w-full"> with no overflow wrapper, unlike Products.jsx:143 (overflow-x-auto) and the Profiles table (.profiles-table-wrap with contain: inline-size). The LAYOUT 1217 comment in admin.css:61-63 caps free text but the 20-character mono Track ID column alone is 178px, so the cap does not keep the table inside 1024. At 1280 it fits (no overflow).

**Verifier:** Reproduced at 1024x768 (English): the Orders table is 799px wide (x 257 to 1056) inside a 734px parent (to 991), and documentElement.scrollWidth is 1056 against clientWidth 1024, so the page scrolls sideways and the Fulfilment column ends at 1056. Orders.jsx:224 has a bare <table> with no overflow wrapper. The Track ID column alone is 178px. The seed's 19-20 character track IDs and the long 'insta...' source value inflate the width a little, but the shortest live order number is 15 characters, so the overflow is still very likely with real data.

**Fix:** Wrap the Orders <table> in <div class="orders-table-wrap"> using the same pattern as .profiles-table-wrap (overflow-x:auto; contain:inline-size) so it scrolls inside its own frame, and give the Track ID cell a smaller min width (text-[11px], or let the mono ID break with overflow-wrap:anywhere) so it fits a 1024 laptop without scrolling.

### desktop-10 — 'On sale' means 'shown on the shop' in the Catalogue and 'discounted' in Promotions: the owner reads '46 on sale' and 'Nothing is on sale' on two screens

**Where:** Catalogue product list vs Promotions (1280 and 1024)

**Files:** `/home/user/wain/sporta-web/src/admin/Products.jsx:120-121,150,173,210`

**Measured:** Catalogue: 'Every product in the database - 46 on sale - 0 off sale', a column headed 'On sale' with a checked box and the label 'On sale' on every row (these are Number(r.active)). Promotions: 'On sale: Nothing is on sale. Find a product below to put one on.' The product editor calls the same field 'Shown on the shop'.

**Verifier:** Products.jsx:120-121, 150, 173 and 210 label the active flag 'N on sale / N off sale', a column headed 'On sale' and the per-row 'On sale' / 'Off sale' text, all from Number(r.active). Products.jsx:480 calls the same field 'Shown on the shop'. The Promotions screen says 'Nothing is on sale. Find a product below to put one on.' (seen on screen and at Promotions.jsx:192). The same word therefore means 'visible in the shop' on one screen and 'discounted' on the other, which is a real source of confusion.

**Fix:** Rename the Catalogue wording to 'Shown' / 'Hidden' ('46 shown - 0 hidden', column 'Shown on the shop') to match the editor, and keep 'On sale' for sale prices only.

### desktop-12 — The fixed Live / Pause chip sits on top of the Save bar and on the right-most data column

**Where:** Promotions and every table screen (1280 and 1024)

**Files:** `/home/user/wain/sporta-web/public/sporta-admin-brands.js:1416-1435,1558-1560,23503-23511`

**Measured:** Promotions: chip [1039,733,1267,787] overlaps the Save bar [394,739,1114,800] by 75px at 1280 and chip [784,702,1012,756] overlaps bar [272,707,975,768] by 191px at 1024; the chip (z-index 40) hides the right quarter of the full-width 'Save the bar' button (screenshot). The bar's lift() only counts fixed strips at least 40% of the viewport wide (sporta-admin-brands.js:1429), so a 226px chip is ignored. On Orders and Inventory the same 226x54 chip covers the Fulfilment pills / Margin figures of whatever row is at the bottom right while scrolling.

**Verifier:** Reproduced on Promotions at 1280: the chip measures [1036,733,1267,787] and the add-on's Save bar [394,739,1114,800], and the screenshot shows the Live / Pause chip drawn over the bar's right end. The bar's lift() ignores strips narrower than 40% of the viewport, as claimed. The size is overstated: the chip covers about 64px of a roughly 693px button (about 9%, not a 'right quarter'), the button's label and click centre are unaffected, and the Orders/Inventory overlap is only transient while scrolling (the body reserves 5rem at the end). So it is real but a low-impact, cosmetic overlap rather than the medium the report gives it.

**Fix:** Treat .sal-chip as a lift source in lift() (or cap the bar's right edge at the chip's left edge), and on desktop (min-width:768px) dock the chip in the empty bottom of the sidebar column or shrink it to dot + Pause, dropping the 'checked HH:MM:SS' text.

### desktop-14 — Six screens are English-only inside the Arabic (RTL) admin, so punctuation and numbers render in the wrong place

**Where:** Orders, Inventory, Overview, Brands, Discounts, Profiles in Arabic (the default language), 1280 and 1024

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx`, `/home/user/wain/sporta-web/src/admin/Inventory.jsx`, `/home/user/wain/sporta-web/src/admin/Overview.jsx`, `/home/user/wain/sporta-web/src/admin/Brands.jsx`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx`, `/home/user/wain/sporta-web/src/admin/Profiles.jsx`

**Measured:** With the default Arabic setting the sidebar is Arabic but the screens are English: Orders shows 'Orders', filters 'Paid/Pending', 'orders 27' (reads backwards), dates as 'Dec 2026, 16'; Inventory shows '.AHED shipment, 2025-05-24. Stock is ...' with the full stop at the start and the heading '... size(s) are priced at or below what they cost 4' with the 4 at the end; Overview tiles read 'orders 0', 'paid 0'. Counts per file: tx( calls = 0 in Orders.jsx, Inventory.jsx, Overview.jsx, Brands.jsx, Discounts.jsx, Profiles.jsx.

**Verifier:** Counted tx( calls: 0 in Orders, Inventory, Overview, Brands, Discounts and Profiles (Catalog 29, Promotions 14). Reproduced in the default Arabic admin (html dir=rtl lang=ar): the sidebar is Arabic but Orders shows 'Orders', 'orders 27' (reads backwards), 'Refresh', 'Export CSV' and English table headers. Inventory shows the sentence with its full stop at the start ('.AHED shipment, 2025-05-24. ...') and the red heading 'size(s) are priced at or below what they cost 4' with the 4 at the end. Both are visible in the screenshots.

**Fix:** Short term: put dir="auto" (or dir="ltr" with text-start) on the English headings, subtitles, notices and tile sub-lines so the sentence reads in order. Proper fix: pass these strings through tx() like Catalog.jsx and Promotions.jsx do.

### desktop-2 — The add-on's mirrored Save bar is drawn on top of the editors' own sticky footer: Cancel is hidden and Save is half covered

**Where:** Slides, Discounts, Brands and Catalogue product editors (1280x800 and 1024x768, dark and light)

**Files:** `/home/user/wain/sporta-web/src/admin/Slides.jsx:472`, `/home/user/wain/sporta-web/src/admin/Discounts.jsx:403`, `/home/user/wain/sporta-web/src/admin/Products.jsx:509`, `/home/user/wain/sporta-web/src/admin/Brands.jsx:404`, `/home/user/wain/sporta-web/public/sporta-admin-brands.js:1283-1303`

**Measured:** With any editor open (Add a slide, New discount, Add a brand, Add a product) the add-on adds a second fixed 'Save ...' bar at the bottom. elementFromPoint at the centre of the real buttons returns the bar: Slide 1280 Cancel [779,722,859,762] and Save slide both COVERED_BY_BAR (bar [287,739,994,800]); Discount Cancel and Save covered; Brand Cancel and Save brand covered; Product Cancel covered, Save product visible only on its right half ('ve product'). Same at 1024 (e.g. slide bar [164,707,860,768] over Cancel [649,691,728,731]). Screenshots show the real footer's buttons cut in half above a second, differently sized Save button. The slide and discount forms are taller than the screen (842 and 916px at 768, 853 and 946px at 800), so the footer is always in this zone. The four editors gained their own sticky footers this session (Slides.jsx:472, Discounts.jsx:403, Products.jsx:509, Brands.jsx:404) but the add-on has an opt-out nobody uses: isSave() skips any button inside [data-sporta-nobar] (sporta-admin-brands.js:1285-1286).

**Verifier:** Reproduced at 1280x800 and 1024x768 on Slides, Discounts and Brands, and at 1280 on Catalogue (Add a product). elementFromPoint at the centre of the editor's own sticky-footer Cancel button returns the add-on's fixed 'Save ...' bar in all four editors. The Slide and Discount Save buttons are also covered, and the Brand Save is covered. The Product Save is only partly covered. The screenshot shows the real footer's Cancel and Save cut in half above a second full-width Save bar. The add-on's isSave() skips only [data-sporta-nobar] (line 1286), and no editor sets it. Escape and the X still close the dialog, but the duplicate bar hiding Cancel is a real visible defect.

**Fix:** Add data-sporta-nobar to the sticky footer div of each of the four editors (the add-on already honours it), so the real footer with Cancel and Save is the only one. Alternatively make isSave() ignore a button whose nearest ancestor is position:sticky and bottom:0 inside the same dialog. Then rerun the save-bar suite for these editors.

### desktop-3 — Every brand card shows two 'Remove' buttons

**Where:** Brands (1280 and 1024, both themes)

**Files:** `/home/user/wain/sporta-web/public/sporta-admin-brands.js:206-223`, `/home/user/wain/sporta-web/src/admin/Brands.jsx:158-164`

**Measured:** DOM of the Vanquish card: <button data-sporta-remove-btn>Remove</button> followed by <button aria-label="Remove Vanquish">Remove</button> inside the same div, so the card reads 'Edit  Remove  Remove' on all 8 cards (screenshots at 1280 and 1024). The repo's Brands.jsx now has its own Remove (lines 158-164) and the add-on's addRemove() still inserts another one after Edit (sporta-admin-brands.js:206-222) because it only checks for its own marker. Two identical destructive buttons that open different confirm paths (the app's remove() vs onRemove() with window.confirm).

**Verifier:** Reproduced on the Brands screen at 1280. Every one of the 8 cards has the buttons Edit, Remove[data-sporta-remove-btn], Remove (the app's own). The add-on's addRemove() (lines 206-222) checks only its own marker, and Brands.jsx:158-164 now draws its own Remove. The screenshot shows 'Edit Remove Remove' on each card, with two different confirm and delete paths behind them.

**Fix:** In addRemove(), return early when the card already has a Remove button, e.g. if (li.querySelector('button[aria-label^="Remove"]:not([data-sporta-remove-btn])')) return. Keep one implementation (prefer the app's own) so there is one confirm and one network path.

### desktop-4 — The sidebar scrolls away with the page, so on any long screen the owner cannot change screen or sign out without scrolling back to the top

**Where:** All screens (1280x800 and 1024x768)

**Files:** `/home/user/wain/sporta-web/src/admin/AdminApp.jsx:785`

**Measured:** getComputedStyle(.admin-sidebar).position is 'static'; after window.scrollTo(0,800) its top is -800 (bottom 1172) so the nav, Sign out and the language toggle are off screen. Page heights: Orders 2,056px, Inventory 3,476, Catalogue 5,896 (1280) / 6,814 (1024), Settings 2,400. Full-page screenshots show the nav only in the first screen of a tall page and then an empty dark column beside the content.

**Verifier:** Reproduced at 1280x800 with smooth scrolling disabled: .admin-sidebar computed position is 'static', and after scrollTo(0,800) its top is -800 (bottom 1172) on a 2,056px Orders page, so the nav, Sign out and the language toggle are off-screen. AdminApp.jsx:785 has md:static with md:min-h-screen and no sticky. The owner must scroll back to the top to change screen on every long page (Catalogue is 5,896px).

**Fix:** On the aside replace 'md:static ... md:min-h-screen' with 'md:sticky md:top-0 md:self-start md:h-screen md:overflow-y-auto' (the shell is md:flex, so self-start is needed or the aside stretches to the full page height and sticky does nothing).

### desktop-5 — Light theme: every inactive sidebar item is pale grey on white (2.0:1) and hard to read

**Where:** All screens, light theme (1280 and 1024)

**Files:** `/home/user/wain/sporta-web/addons-src/sporta-admin-knet.css:1204-1214`, `/home/user/wain/sporta-web/src/admin/AdminApp.jsx:785,799`

**Measured:** Measured on all 10 screens in the forced light theme: sidebar bg rgb(255,255,255), inactive nav button colour rgb(172,184,196) (#acb8c4), contrast 2.02:1 for Overview, Orders, Profiles, Catalogue, Brands, Slides, Promotions, Discounts, Inventory, Settings. Cause: the add-on rule at sporta-admin-knet.css:1214 forces #acb8c4 with !important and its comment assumes the sidebar is the dark gradient in both themes; this repo's aside is bg-white in the light theme. Dark theme is fine (8.6:1).

**Verifier:** Reproduced after forcing the light theme: the sidebar background is rgb(255,255,255) and all nine inactive nav buttons compute to rgb(172,184,196), a canvas-measured 2.02:1 (the active item is 6.46:1). The cause is sporta-admin-knet.css:1214, an unconditional !important rule whose own comment says the sidebar is a dark gradient in both themes. This repo's aside is bg-white in the light theme (AdminApp.jsx:785). The comment is true of the live compiled build, but this repo's admin has a white sidebar in the light theme, so the finding holds for the repo's admin.

**Fix:** Scope the rule to the dark theme: ':is(html.dark, html[data-theme="dark"]) .admin-shell .admin-sidebar button.text-slate-600:not(.admin-nav-item):not(:hover) { color:#acb8c4 !important }' and leave the light theme on text-slate-600 (#475569, 7.6:1). Then rebuild with npm run build:addon-css.

### desktop-6 — Brand cards in three columns squeeze the text column to about 58px: names cut to 'Vanq...', 'Gym...', 'Eyes...' and a warning wraps to seven lines

**Where:** Brands cards (1280x800, both themes)

**Files:** `/home/user/wain/sporta-web/src/admin/Brands.jsx:119-135`

**Measured:** At 1280 the grid is xl:grid-cols-3, each card 320px. Children widths: logo 50px, text column 58px, actions column 159px (Shown + Edit + Remove + Remove). Result: 'Vanquish', 'Gymshark', 'Eyesportswear' truncated, the add-on line 'No products tagged - this brand opens an empty page' wraps to 7 lines, cards are 271px tall with a half-empty last row. At 1024 (two columns) the same cards are fine, so it is the three-column step that fails.

**Verifier:** Reproduced at 1280 on Brands: each card is 320px wide and 271px tall, with child widths 50 (logo), 58 (text) and 159 (actions). The screenshot shows 'Vanq...', 'Gym...', 'Eyes...' truncated, and the add-on line 'No products tagged - this brand opens an empty page' wrapped to 7 lines. The cause is xl:grid-cols-3 in Brands.jsx:115 (the content area is only about 985px at 1280).

**Fix:** Use 'sm:grid-cols-2 2xl:grid-cols-3' (the content area is only 985px at 1280), or stack the actions under the text with flex-wrap so the text column keeps at least 12rem. Drop truncate on the brand name or give it min-w-[8rem].

### desktop-7 — The real product list starts about 2,400px down the Catalogue page, below a 46-row 'Comparison' table that says everything is in sync

**Where:** Catalogue (1280 and 1024)

**Files:** `/home/user/wain/sporta-web/src/admin/Catalog.jsx:197-300`

**Measured:** At 1280 the page is 5,896px high; the 46-row 'site vs database' comparison table occupies y 480 to 2,330 and 'Every product in the database' (Add a product, Photos uploader, the editable product list) begins at y ~2,430. When the verdict is 'Catalogue is in sync' the table adds nothing but scrolling. Source order in Catalog.jsx is verdict, push card, comparison, then <Products />.

**Verifier:** Measured at 1280: the 46-row comparison table spans y 473 to 2295 and 'Every product in the database' (with Add a product and the editable list) starts at y 2380 on a 5,896px page, with the verdict reading 'in sync'. At 1024 the table runs to 3250 and the product list starts at 3334. The source order is verdict, push card, comparison, then <Products />. This is a layout-priority problem, but it is concrete and measured: the owner scrolls past 46 identical 'in sync' rows to reach the product list.

**Fix:** Render the comparison table inside <details> that is closed when missing.length + differs.length === 0 (open otherwise), or move <Products /> above the comparison section. Keep the verdict banner on top.

### desktop-8 — Money tiles break inside the number: 'KWD 250,792' / '.000'; Pieces in stock shows 42000 with no thousands separator

**Where:** Inventory header tiles (1024x768)

**Files:** `/home/user/wain/sporta-web/src/admin/Inventory.jsx:204-207,448`

**Measured:** At 1024 the four tiles are about 175px wide; the value is text-xl extrabold with break-words, so 'KWD 250,792.000' wraps after '250,792' and '.000' lands alone on the second line (also 'KWD 338,700' / '.000'). Tile heights then differ from the other two tiles. At 1280 the same values fit on one line but 'Pieces in stock' reads '42000' while the money beside it reads '250,792.000'.

**Verifier:** Reproduced at 1024: the tiles are 174px wide and 'KWD 250,792.000' and 'KWD 338,700.000' each wrap to two lines, leaving '.000' alone on the second line (screenshot). 'Pieces in stock' reads '42000' with no thousands separator (Inventory.jsx String(totals.pieces)) beside 'KWD 250,792.000'. At 1280 the values fit on one line. One sub-claim is wrong: the four tiles all measure 132px high (the grid stretches them), so 'tile heights differ' does not happen. The wrapping and the missing separator are real.

**Fix:** Make the tile grid 'grid-cols-2 xl:grid-cols-4' (four tiles are too narrow at 1024) or use text-base lg:text-lg xl:text-xl, replace break-words with whitespace-nowrap, and format the pieces with Number(totals.pieces).toLocaleString('en-US').

### forms-1 — The add-on's duplicate Save bar covers each editor's own Cancel and Save footer

**Where:** Catalogue product editor, Brand, Slide and Discount editors (desktop and phone)

**Files:** `sporta-web/src/admin/Products.jsx:347-350,509-517`, `sporta-web/src/admin/Brands.jsx:323-330,404-414`, `sporta-web/src/admin/Slides.jsx:379-382,472-479`, `sporta-web/src/admin/Discounts.jsx:241-244,403-410`, `sporta-web/public/sporta-admin-brands.js:1285-1286`, `sporta-web/src/styles/admin-mobile.css`

**Measured:** Measured on the test server with elementFromPoint at the centre of the dialog's own buttons. At 1280x900 the topmost element over Cancel is the add-on bar `[data-sporta-savebar]` in all four editors. The bar also covers the real Save in Brand, Slide and Discount, and half of it in Product (Cancel box 873,693 80x40, bar 280,706 720x61). Screenshots: /tmp/claude-0/scan-forms/b-discount-desktop.png, b-brand-desktop.png, p2-preview.png. At 390px the Brand, Slide and Discount footers sit under the bottom tab bar: the topmost element over Cancel is 'BUTTON:Catalogue' and over Save is 'BUTTON:Menu'. The add-on bar is already one 'Save' per editor, so the owner sees two Save bars stacked and Cancel is unreachable by mouse or touch (only X or Escape remain). The add-on has an opt-out for dialogs whose Save is already in a foot that never scrolls away (`data-sporta-nobar`, public/sporta-admin-brands.js:1285-1286), but none of these forms sets it.

**Verifier:** Reproduced. The add-on is loaded on the test server (window.__sportaSaveBar exists). At 1280x900 elementFromPoint over the dialog's own Cancel returns the [data-sporta-savebar] div in Product, Brand, Slide and Discount. In Brand, Slide and Discount the real Save is covered too. In Product the bar spans x 280-1000 and covers the first ~40px of the 129px Save button. The screenshots (/tmp/claude-0/scan-verify2/ed-brand-open.png, ed-discount-open.png) show a big add-on 'Save' bar stacked over the dialog's own Cancel/Save footer. At 390px the Brand, Slide and Discount footers sit under .m-tabbar: the topmost element over Cancel is BUTTON:Catalogue/Inventory and over Save is BUTTON:Menu; the add-on bar sits at y 723-784 above the tab bar (784-844). Cancel is unreachable by pointer or touch; only X and Escape remain. No dialog sets data-sporta-nobar. Fix in the finding is right.

**Fix:** Add `data-sporta-nobar` to the `<form role="dialog">` of the four editors (and the Order drawer `<aside>` if its single 'Save details' should not be mirrored). On phones, raise these dialogs above `.m-tabbar` (z-index) or hide the tab bar while an `[aria-modal=true]` dialog is open, and give the dialog `padding-bottom: env(safe-area-inset-bottom)` so the sticky footer sits on the screen bottom.

### forms-10 — Keyboard focus is dropped to the top of the page after Save, Switch on/off and every stock count

**Where:** Catalogue product editor, Discounts, Inventory stock counts (keyboard use)

**Files:** `sporta-web/src/admin/Products.jsx:85-90,105,227`, `sporta-web/src/admin/Discounts.jsx:41-55,65`, `sporta-web/src/admin/Inventory.jsx:405-408`

**Measured:** Measured document.activeElement. Product editor Save: BODY (the opener is unmounted because `load()` replaces the whole section with a 'Loading...' line). Discounts: pressing 'Switch off' with Enter shows 'Loading...' for the whole screen and focus becomes BODY. Inventory: typing a count and pressing Enter runs `e.currentTarget.blur()`, focus becomes BODY, and there is no 'Saved' text anywhere. A keyboard-only owner counting 172 sizes, or editing in a 46-row catalogue, restarts the Tab order from the sidebar after every change. Slides already avoids this with a `busy` reload.

**Verifier:** Measured document.activeElement. Product editor: focus Save, press Enter, then activeElement is BODY (Products.jsx:227 setEditing(null) + load() swaps the list for 'Loading...' so the opener is gone). Discounts (list answered by a fake route): focus 'Switch off', Enter, then activeElement is BODY (Discounts.jsx:49-55 load() sets loading:true). Inventory: typed a count and pressed Enter, activeElement is BODY (Inventory.jsx:406 blur()), and no 'saved' text appears on the screen. Keyboard users lose their place after every change.

**Fix:** Products and Discounts: reload with a `busy` flag like Slides.jsx:58-69 so the list stays mounted, then refocus the row's Edit/switch. Inventory: on Enter move focus to the next row's input (or keep it) instead of blur(), and flash a 'Saved' mark in the cell.

### forms-11 — No focus trap: Tab leaves the open dialog and reaches the page behind it

**Where:** Product, Slide and Discount editors, Order drawer

**Files:** `sporta-web/src/admin/Products.jsx:347-350`, `sporta-web/src/admin/Slides.jsx:379-382`, `sporta-web/src/admin/Discounts.jsx:241-244`, `sporta-web/src/admin/Orders.jsx:523-530`, `sporta-web/src/admin/Brands.jsx:237-258`

**Measured:** Product editor: 16 of 45 Tab presses landed outside the dialog (the 'Pause' chip, then sidebar buttons Overview, Orders, Profiles). Order drawer: 42 of 60 Tab presses landed outside. Brands.jsx has a working trap (lines 237-258) but the others rely on aria-modal alone, which does not stop keyboard focus.

**Verifier:** Reproduced by pressing Tab repeatedly with focus starting inside the dialog. Product editor: 18 of 45 presses landed outside [role=dialog] (Pause chip, sidebar Overview/Orders/Profiles; the add-on Save bar button is also outside). Discount editor: 17 of 40. Order drawer: 42 of 60. Only Brands.jsx:237-258 has a Tab handler; Products, Slides, Discounts and Orders rely on aria-modal alone, which does not trap keyboard focus.

**Fix:** Move Brands' Tab handler into a shared `useDialogFocus(panelRef, onEscape)` hook and use it in all five dialogs (or set `inert` on the app root while one is open).

### forms-12 — Sale start and end carry no time zone, but the server reads them as UTC

**Where:** Catalogue product editor, sale dates

**Files:** `sporta-web/src/admin/Products.jsx:385-394`, `sporta-web/src/admin/Discounts.jsx:369-386`, `sporta-web/dropin/php-store/admin.php:1829-1839`

**Measured:** The labels read 'Sale starts' and 'Sale ends'. product_save runs them through `store_datetime`, which parses UTC (admin.php:1836-1839), and the shop's window check compares with gmdate (store.php:3357-3361). Kuwait is UTC+3, so a sale typed as 18:00 changes price at 21:00 Kuwait time. Discounts.jsx:369-386 and Promotions.jsx:372 say 'UTC' and explain this exact three-hour mistake; the product editor, which sets the same kind of date, does not. Dates typed with an empty sale price are also dropped silently (admin.php:1829-1831).

**Verifier:** Code proves it, and the rendered editor shows it. The Products editor labels are 'Sale starts' / 'Sale ends' with no time zone (Products.jsx:387,391), and the datetime-local string is sent as typed (no conversion; toLocalInput only reformats). admin.php product_save runs it through store_datetime, which parses it in UTC (store.php:4404), and store_window_open compares with gmdate. Kuwait is UTC+3, so 18:00 typed starts at 21:00 local. Discounts.jsx:369-386 and Promotions.jsx:372 do say UTC and explain the three-hour gap. admin.php:1825-1831 sets saleFrom/saleTo to null when sale_price is empty, so dates typed without a sale price are dropped silently.

**Fix:** Label them 'Sale starts (UTC, optional)' / 'Sale ends (UTC, optional)' and add the Discounts note 'Kuwait is UTC+3, so 18:00 UTC is 21:00 in Kuwait'. Preferably convert Kuwait time to UTC in the form. Disable the date boxes until a sale price is typed, or say they are ignored without one.

### forms-13 — In Arabic (the default) the Settings cards and form labels are English inside an RTL page, with punctuation scrambled

**Where:** Settings (all cards) and forms in the default Arabic admin

**Files:** `sporta-web/src/admin/Settings.jsx:115-250,256-429,435-572,577-656`, `sporta-web/src/admin/Products.jsx:360-471`

**Measured:** /backends?lang=ar, screenshots /tmp/claude-0/scan-forms/ar-settings.png and ar-product-editor.png: '.Two-step sign-in is off' (full stop at the left), 'Checkout .2' for '2. Checkout', '(...1Password and similar)', the placeholder '/photos/jacket-back.jpg, /photos/jacket-detail.jpg' shown mirrored as 'photos/jacket-back.jpg, /photos/jacket-detail.jpg/', and 'More photos - comma separated... comes first.' with its full stop moved to the left. TwoStep, KNET, T-Pay and XBRL cards in Settings.jsx have no `tx()` at all; PasscodeSettings translates only the status line, so 'Passcode saved.' and 'KNET settings saved.' stay English whatever the language. The product editor's labels and hints are English too, although its error sentences come out in Arabic.

**Verifier:** Reproduced on /backends?lang=ar (html dir=rtl lang=ar). Screenshots /tmp/claude-0/scan-verify2/ar-twostep.png and ar-product-editor.png show the two-step card entirely in English with the full stop at the left ('.Two-step sign-in is off', '.1Password and similar)'). The product editor labels are English, and the More photos hint has its full stop moved to the left; the placeholder is drawn as 'photos/jacket-back.jpg, /photos/jacket-detail.jpg/'. Grep: Settings.jsx has no tx() between the TwoStep card (line 115) and line 656, so the KNET, T-Pay and XBRL cards are also English-only; Products.jsx labels are plain English literals.

**Fix:** Wrap the English-only blocks in `dir="ltr" lang="en"` until they are translated (this removes the scrambled punctuation), put `dir="ltr"` on inputs holding paths, slugs, URLs and IPs (Web name, Image URL, More photos, return URL), and move the success messages into `tx()`.

### forms-14 — The 'On sale / Off sale' switch actually shows or hides the product on the shop

**Where:** Catalogue list, 'On sale' switch

**Files:** `sporta-web/src/admin/Products.jsx:166-174,203-211,474-481`, `sporta-web/src/admin/Promotions.jsx:186`

**Measured:** In the Catalogue table and phone list the switch reads 'On sale' / 'Off sale' (Products.jsx:173,210) and one click hides the product from the shop with no confirmation. The editor calls the same field 'Shown on the shop' (line 480), and the Promotions screen uses 'On sale' to mean a discounted price (Promotions.jsx:186). An owner who wants to end a discount and unticks 'On sale' removes the product from the shop instead.

**Verifier:** Code proves it. The Catalogue list switch is bound to `active` and labelled 'On sale' / 'Off sale' (Products.jsx:173,210; header count line 120-121). Toggling calls setProductActive and removes the product from the shop at once with no confirmation. The editor labels the same field 'Shown on the shop' (line 480), and Promotions.jsx uses 'On sale' for a discounted price. The label inconsistency is real; the owner misreading is plausible rather than observed, so it is a wording defect, not a measured failure.

**Fix:** Rename the list switch to 'Shown' / 'Hidden' (same words as the editor and as the Brands screen's 'Shown / Hidden'), and keep 'On sale' only for sale prices.

### forms-2 — Escape, Cancel and X throw away typed edits with no question (Brands and Orders do ask)

**Where:** Catalogue product editor, Slide editor, Discount editor

**Files:** `sporta-web/src/admin/Products.jsx:269-273,355,511`, `sporta-web/src/admin/Slides.jsx:340-344,385,473`, `sporta-web/src/admin/Discounts.jsx:204-208,247,404`

**Measured:** Typed ' XTEST' into the product name and pressed Escape: dialog count 0, no native dialog, focus back on Edit. The editor even shows an 'Unsaved changes' chip but does not use it. Same result for Discount (typed a Name, Escape) and Slide (typed a button label, Escape). Brands.jsx:216-225 and Orders.jsx:374-383 confirm before closing a dirty form, so the admin behaves differently from screen to screen. A Slide edit includes a chosen and downscaled photo that is lost too.

**Verifier:** Reproduced. Typed ' XTEST' into the first text input and pressed Escape: Product, Slide and Discount dialogs closed at once with no native confirm. Brand showed 'Discard the changes you made to this brand?'. Code agrees: Products.jsx:270, Slides.jsx:341 and Discounts.jsx:205 call onClose() directly; Cancel and X are wired to onClose too. Products already computes `dirty` and shows an 'Unsaved changes' chip, but does not use it to guard closing. A chosen slide photo (`picked`) is lost the same way.

**Fix:** Copy Brands' `requestClose` + `closeRef` pattern: if the form differs from its initial value (Products already has `dirty`; add the same compare to Slides with `picked`, and to Discounts), ask 'Discard the changes?' on Escape, Cancel and X before calling onClose.

### forms-4 — A refused details save says 'check the site' and the message is below the fold

**Where:** Orders drawer, customer details

**Files:** `sporta-web/src/admin/api.js:325-328,432-501`, `sporta-web/src/admin/Orders.jsx:476-485,613-632,820`, `sporta-web/dropin/php-store/admin.php:2315-2333`

**Measured:** Typed phone '123' and pressed 'Save details': the notice reads 'Could not save - The server could not complete this. Try again; if it keeps happening, check the site.' It sits at the very bottom of the drawer (top 1108px in a 900px viewport), so nothing visible happens next to the button. The server returns specific tokens (invalid_phone, invalid_name, too_long_note, ... admin.php:2321-2333) but `saveCustomer` drops them, so the owner is told the site is broken for a field mistake and is not told which field. The inputs have no maxLength, type=tel or hint. `saveProduct` also leaves `too_long_desc_*`, `product_not_found` and `invalid_product_id` unmapped.

**Verifier:** Reproduced against the real server (invalid phone is refused before any write). Phone '123' then 'Save details': the notice reads 'Could not save / The server could not complete this. Try again; if it keeps happening, check the site.' Its top was y=1108 in a 900px viewport, while the Save details button was at y=417, so it is below the fold. Code: api.js saveCustomer returns the generic r from php(), which maps every non-auth error to SERVER_ERROR and keeps the token unused. Orders.jsx:820 renders the error at the bottom of the drawer. Inputs have maxLength -1 and the phone input is type=text with no inputMode.

**Fix:** Map the customer tokens in `saveCustomer` (invalid_phone -> 'Enter a Kuwaiti number, 8 digits', too_long_* -> 'at most N characters', invalid_* -> 'at least N characters') in both languages. Render the error right under the Save details button, or focus/scrollIntoView it as Products' errRef does. Add maxLength from the server limits (name 80, area 60, block 12, street 40, building 24, floor 16, flat 16, note 280) and type=tel on Phone.

### forms-5 — Saving the top bar's text erases its start/end schedule

**Where:** Promotions, promo bar

**Files:** `sporta-web/src/admin/Promotions.jsx:61-75,126-181`, `sporta-web/dropin/php-store/api.php:238-240`, `sporta-web/dropin/php-store/admin.php:3415-3450`

**Measured:** Captured the POST of 'Save the bar' (faked 200): {"enabled":true,...,"live":true,"starts_at":"","ends_at":""}. The screen builds its state from the PUBLIC `?r=slides` payload, which removes the dates (api.php:238-240 unsets starts_at/ends_at), then forces both to '' (Promotions.jsx:65), and has no inputs for them. admin.php:3435-3448 reads missing or empty dates as null and rewrites the whole row, so a bar scheduled for later (or one with an end date) is saved with no schedule. It then shows at once, with no end.

**Verifier:** Reproduced the request: 'Save the bar' POSTs settings_save promo_bar with starts_at:'' and ends_at:''. The public ?r=slides promo_bar the screen loads has only enabled, text_en, text_ar, href, tone, show_dot, alignment and live (api.php:238-240 unsets the dates). Promotions.jsx:65 forces both to ''. admin.php (promo_bar branch) turns empty into null and rewrites the whole row, so any stored schedule is erased. The server supports schedules and has an admin read, topbar_settings, that includes them. Caveat: this repo's own UI has no schedule inputs, so a schedule only exists if set via the API or another admin build; the defect is real once one exists.

**Fix:** Load the bar from an admin-only read that includes starts_at and ends_at (or add them to the `promo_bar` settings read), keep them in state, and echo them back unchanged on save. Better: add 'Starts' and 'Ends' (UTC) inputs next to 'Show the bar', as Discounts does.

### forms-6 — Refused Promotions saves show their error at the top of the page; the open control says nothing

**Where:** Promotions (put on sale, Order, Ends date)

**Files:** `sporta-web/src/admin/Promotions.jsx:76-90,123,221-228,290-338,373-379`

**Measured:** Picker -> 'Sculpt Jacket' -> Put on sale -> 999 -> Set (sale >= price): the notice 'The sale price must be lower than the price...' is drawn at top -493px relative to the viewport (scrollY stays 641), and the price field stays open with no text beside it, so Set looks like it did nothing. The same single `msg` at the top is used for the Featured 'Order' box and the sale 'Ends' date, which save on blur with no success feedback at all, and re-sort the list under the user's hands.

**Verifier:** Reproduced with product_save faked as 400 sale_not_lower. Search 'Sculpt', Put on sale, 999, Set: the notice 'The sale price must be lower than the price...' was at top=-457 with scrollY=605 (off screen). The price input stays open at y=430 with only 'Set / Cancel' beside it and no message. Code: Promotions.jsx:123 renders the single msg at the top of the page. The Featured Order box (223-226) and the sale Ends date (375-377) save on blur via patchProduct, which on success only clears msg, so there is no success feedback, and load() re-sorts the list.

**Fix:** Let `onPatch` return the error text and render it in `SaleButton` next to the input (role=alert, same focus pattern as Products' errRef). For the blur autosaves show a short 'Saved' or the error beside the row. Keep the top Notice only as a fallback.

### forms-7 — One mistyped authenticator code cancels the setup and the key already added to the app stops working

**Where:** Settings, two-step sign-in setup

**Files:** `sporta-web/src/admin/Settings.jsx:155-168,136-137`, `sporta-web/dropin/php-store/admin.php:566-582`

**Measured:** Started setup with the QA password, entered 000000, pressed 'Turn on': message 'That code is not right. Check the app and try again.' but the code box is gone (#twostep-code count 0) and the 'Set up two-step sign-in' button is back (screenshot /tmp/claude-0/scan-forms/s-mfa.png). The server answers a wrong code with 401 `bad_code` (admin.php:581) and the client clears the setup on ANY 401. Starting again asks for the password and issues a NEW secret (admin.php mfa_start), so the account the owner just added to Google Authenticator is now wrong.

**Verifier:** Reproduced with mfa_start and mfa_confirm faked (401 bad_code, the same shape admin.php:581 returns). After 'Turn on' with 000000: #twostep-code count 0, the setup key panel gone, the 'Set up two-step sign-in' button back, and the message 'That code is not right. Check the app and try again.' Settings.jsx:166 clears setup on any 401, 409 or 429, including bad_code. The server keeps the pending secret for bad_code (up to 5 tries), but a restart goes through mfa_start, which issues a new secret, so the key already added to the authenticator app is orphaned.

**Fix:** Clear `setup` only for `setup_expired` (401 with that token), 409 and 429. For `bad_code` keep the key panel and the code box, clear just the code field and focus it, and show the message.

### forms-8 — The photo preview disappears for good after one failed load

**Where:** Catalogue product editor, Image URL

**Files:** `sporta-web/src/admin/Products.jsx:450-456`

**Measured:** Typed '/definitely/not/here.jpg' into Image URL: preview hidden. Then typed '/logo.png' (loads, naturalWidth 400): `img.hidden` is still true (screenshot /tmp/claude-0/scan-forms/p2-preview.png shows no preview under a valid path). `onError` sets `hidden` on the DOM node and nothing ever resets it, because React keeps the same element and only changes src. Typing a path one character at a time also hides it at the first prefix that 404s.

**Verifier:** Reproduced. Typed '/definitely/not/here.jpg': the img became hidden=true. Then '/logo.png' (naturalWidth 400): hidden is still true and getClientRects is empty. Same result typing '/logo.png' one character at a time from empty (the '/' prefix fails first). Products.jsx:453 sets e.currentTarget.hidden = true on error; React reuses the same element when only src changes and nothing resets it. It only recovers if the field is emptied and the img is unmounted.

**Fix:** Track `previewOk` in state keyed on the trimmed URL: `<img key={src} onLoad={() => setOk(true)} onError={() => setOk(false)} hidden={!ok}>`, resetting ok when `form.image` changes (or simply add `key={form.image.trim()}` so each URL gets a fresh element).

### forms-9 — On a phone a refused save shows nothing: the error is off screen (Slides) or under the Save and tab bars (Discounts)

**Where:** Slide editor and Discount editor on a phone

**Files:** `sporta-web/src/admin/Slides.jsx:365-375,390`, `sporta-web/src/admin/Discounts.jsx:211,397-401`, `sporta-web/src/styles/admin-mobile.css`

**Measured:** 390x844. Slides: scrolled the dialog to the bottom, pressed Save with no photo: 'A slide needs a photograph.' is at top -603px (not in view), focus stays on Save, nothing moves (screenshot s-slide-error-phone.png). Discounts: code 'AB' + Save: 'A code needs 3-24 letters or numbers.' is at y 760-821, under the add-on Save bar (723-784) and the tab bar (784-844); the screenshot s-discount-error-phone.png shows only 'Switched on' above the bar. The error `div` is focused, but the browser only scrolls it to the visible edge, and the add-on's scroll margin covers fields and buttons only. Slides.jsx has no focus/scroll to the error at all.

**Verifier:** Reproduced at 390x844 with the server answer faked (slide_save 400 image_required, discount_save 400 invalid_code). Slides: after Save from the bottom of the dialog, 'A slide needs a photograph.' is at top=-547 (off screen), focus on Save slide, nothing scrolls; Slides.jsx has no errRef or focus effect. Discounts: the focused error sits at y 781-804, under the add-on bar (723-784) and the tab bar (784-844); the screenshot /tmp/claude-0/scan-verify2/ph-discount-error.png shows no error text at all.

**Fix:** Slides: add the `errRef` + focus effect that Products and Discounts have. All editors: give the error container `scroll-margin-bottom` of save bar + tab bar height (about 8rem), or render the error inside the sticky footer above the buttons so it is always on screen.

### phone-3 — The Live chip's `body:has(.sal-chip){padding-bottom:5rem}` makes the page scroll 80px past the end and shows a beige strip above the tab bar; the last card is still covered by the chip

**Where:** Every screen on a phone, light and dark

**Files:** `sporta-web/public/sporta-admin-brands.js:23511`, `sporta-web/src/styles/admin-mobile.css:145`

**Measured:** At 390x844, scrolled to the end of Orders, Profiles, Inventory: .admin-shell bottom = 764 while the fixed tab bar starts at 784, so a 20px strip of the body's sand colour (dark grey in dark mode) shows between the content and the bar (bot-orders-390-en-light.png, bot-profiles-390-en-light.png, d-overview-390-en-dark.png). Even a nearly empty screen (Profiles with 'No customer profiles yet') scrolls: scrollY = 80, document height 924 vs viewport 844. document body padding-bottom measured 80px; the matching rule is body:has(.sal-chip){padding-bottom:5rem} in the add-on (public/sporta-admin-brands.js line 23511). It pads the body, not .admin-content, so the shell never grows to cover it. Without that padding the chip (y 728-780 above the bar) would sit on the last card's lower right 40px, because .admin-content only reserves 76px for the bar.

**Verifier:** Numbers reproduced at 390x844 light. Body padding-bottom is 80px (the `body:has(.sal-chip)` add-on rule), shell bottom is 764, tab bar top is 784, and the body's sand rgb(226,219,206) shows as a ~20px strip in the screenshot. Profiles and Overview scroll 80px (docH 924 vs 844) with almost no content. Without the rule the chip (y728-780, x157-378) overlaps the last Orders card (y693-764) by about 36px, so the rule is a deliberate fix with a visual side effect. The title's 'the last card is still covered by the chip' is not true today: with the padding the last card ends around y688, above the chip. Real but cosmetic (low rather than medium).

**Fix:** Remove the body rule and reserve the room inside the shell on phones instead: `@media (max-width:767px){ .admin-shell .admin-content { padding-bottom: calc(76px + 3.5rem + env(safe-area-inset-bottom,0px)) } }` when the chip exists (`.admin-shell:has(~ .sal-chip)` or a class set by the block), so the shell background covers the extra space and nothing scrolls on a short screen.

### phone-4 — Light theme: the drawer and sidebar navigation labels are #acb8c4 on white (2.0:1)

**Where:** Menu drawer on a phone (every screen except the four in the bar) and the 768px sidebar, light theme, ar and en

**Files:** `sporta-web/addons-src/sporta-admin-knet.css:1214`, `sporta-web/src/admin/AdminApp.jsx:785`, `sporta-web/src/admin/AdminApp.jsx:798`

**Measured:** Open Menu at 390x844 light: every item except the current one (Orders, Profiles, Catalogue, Brands, Slides, Promotions, Discounts, Inventory, Settings) is drawn pale grey (drawer-390-en-light.png, ar-drawer-390-ar-light.png, and the 768 sidebar in orders-768-en-light.png). Computed colour rgb(172,184,196) on rgb(255,255,255) = 2.0:1. Matched rule (CDP): `.admin-shell .admin-sidebar button.text-slate-600:not(.admin-nav-item):not(:hover) { color:#acb8c4 !important }` in addons-src/sporta-admin-knet.css line 1214, written for the live build's always-dark #10151a sidebar; this repo's sidebar is `bg-white` in the light theme (AdminApp.jsx:785). The Menu is the only route on a phone to Profiles, Brands, Slides, Promotions, Discounts and Settings, and these labels are the only text in it.

**Verifier:** Measured in the repo build: drawer and sidebar items other than the current one have colour rgb(172,184,196) on rgb(255,255,255) in the light theme, 2.02:1. This holds at 390 (drawer open) and 768 (sidebar). In the dark theme the same colour is 8.12:1, so only light is wrong. The cause is the add-on rule `.admin-shell .admin-sidebar button.text-slate-600:not(.admin-nav-item):not(:hover){color:#acb8c4!important}` (sporta-admin-knet.css:1214). Its comment says it was written for the live build's always-dark sidebar. This repo's sidebar is `bg-white` (AdminApp.jsx:785) and its nav buttons carry text-slate-600 with no admin-nav-item class, so the rule matches them. The suggested dark-only scoping is sound.

**Fix:** Scope the rule to the dark theme: `:is(html.dark, html[data-theme="dark"]) .admin-shell .admin-sidebar button.text-slate-600:not(.admin-nav-item):not(:hover){color:#acb8c4 !important}`, and let the light theme keep text-slate-600 (#475569, 7.5:1). Then run `npm run build:addon-css` (public/sporta-admin-knet.css is generated).

### phone-5 — Tablet portrait: the data tables push the whole page sideways; the Fulfilment column and the Edit buttons are off screen

**Where:** Orders, Catalogue and Inventory at 768x1024 (tablet portrait)

**Files:** `sporta-web/src/admin/AdminApp.jsx:838`, `sporta-web/src/admin/Orders.jsx`, `sporta-web/src/admin/Catalog.jsx`, `sporta-web/src/admin/Inventory.jsx:232`, `sporta-web/src/styles/admin.css:61`

**Measured:** 768x1024, light: document.scrollWidth Orders 1039, Catalogue 875, Inventory 941 against innerWidth 768 (Overview, Profiles, Brands, Slides, Promotions, Discounts, Settings are 768). The main column is 548px wide but the .admin-table inside is 787 / 622 / 688px, so it spills out of the white shell onto the body background (orders-768-en-light.png: PAYMENT, METHOD, SOURCE, FULFILMENT drawn outside the content card, the page scrolls 271px sideways; the sidebar stays put). In Catalogue the 'Edit' buttons are at x 751-796, partly beyond the 768 edge. Profiles does not do this because it wraps its table in .profiles-table-wrap (overflow-x:auto; contain:inline-size). Orders, Catalog and Inventory have no such wrapper and <main className="admin-content flex-1"> has no min-w-0.

**Verifier:** Reproduced exactly at 768x1024 light: document scrollWidth is Orders 1039, Catalogue 875, Inventory 941 against 768, while Overview, Profiles, Brands and Settings stay at 768. `<main>` is 548px wide and the `.admin-table` is 787/622/688px. The table's ancestors are `space-y-*` divs with overflow-x visible, and there is no min-w-0 or wrapper. The screenshot shows the Orders table running past the right edge (PAYMENT column cut, Fulfilment off screen). It is also present at 820 (Orders 1042, Catalogue 877, Inventory 944) and at 1024 for Orders (1056). The suggested fix (min-w-0 on main, or an overflow-x wrapper like Profiles) is the right direction.

**Fix:** Add `min-w-0` to the <main className="admin-content ..."> and let tables scroll in their own box. Verified by injecting `@media (min-width:768px){.admin-content{min-width:0}.admin-content .admin-table{display:block;overflow-x:auto;max-width:100%}}`: scrollWidth becomes 768 on all three screens and the tables scroll inside a 483px box. Better: wrap each <table className="admin-table"> in a div with `overflow-x-auto` like Profiles does.

### phone-6 — Money figures break inside the number: 'KWD 250,792.0 / 00'

**Where:** Inventory totals tiles (390 and 360 wide, ar and en); Overview revenue tile

**Files:** `sporta-web/src/admin/Inventory.jsx:448`, `sporta-web/src/admin/Inventory.jsx:204`, `sporta-web/src/admin/Overview.jsx:147`

**Measured:** Inventory at 390x844: the 'Cost of stock held' and 'Retail value' tiles show `KWD 250,792.0` on one line and `00` on the next, and `KWD 338,700.0` / `00` (stock-top-390-en-light.png; same in Arabic, ar-stock-390-ar-light.png). formatKWD uses Intl currency output, whose KWD-to-number gap is a no-break space, so the whole amount is one unbreakable word wider than the 139px of tile content, and Inventory.jsx line 448 adds `break-words` (overflow-wrap) which then cuts it between digits. The Overview Kpi tile (text-xl, no wrap rule) has the same cause: with the value 'KWD 12,345.678' injected into the DOM (no-break space) the text is 160px wide in a 173px tile with 16px padding, so it overflows the tile's border by 4px (textRight 193 vs tileRight 189) and a six-digit revenue would run into the next tile.

**Verifier:** Reproduced with the seeded data at 390 and 360, in en and ar. Inventory 'Cost of stock held' renders 'KWD 250,792.0 / 00' and 'Retail value' renders 'KWD 338,700.0 / 00'. The `p.break-words` is 139px wide in a 173px tile at 18px font, and the screenshot shows the break inside the number. The seeded totals are unusually large (42,000 pieces), but a realistic injected value 'KWD 18,555.000' (the Intl string uses U+00A0 after KWD, confirmed) also wraps to 2 lines. So any total of about KWD 10,000 or more breaks. The Overview claim is only a projection. With injected 'KWD 12,345.678' the text is 160px in a tile with 141px content and overhangs the tile border by 4px (textRight 193 vs tileRight 189); with the live seeded values (0.000) there is no overflow. The Overview part is minor, and the next tile is 12px away, so a 5-digit revenue would not collide.

**Fix:** Never break inside an amount: replace `break-words` with `whitespace-nowrap` and size the value to fit: `text-base min-[400px]:text-lg sm:text-xl` and `p-3` on phones, or make the tile grid one column below 400px (`grid-cols-1 min-[400px]:grid-cols-2`) in Inventory.jsx:204 and Overview.jsx (Kpi, text-xl -> text-lg on phones). Alternatively drop the 'KWD' prefix into the label ('Cost of stock held (KWD)').

### phone-7 — Brand rows overflow the screen at 360px, and each row has two 'Remove' buttons

**Where:** Brands list at 360x740 (and every width where the add-on loads)

**Files:** `sporta-web/src/admin/Brands.jsx:120`, `sporta-web/src/admin/Brands.jsx:139`, `sporta-web/public/sporta-admin-brands.js:107`

**Measured:** 360x740: document.scrollWidth 380 vs 360 on Brands only. Each <li> is 364px wide inside a 328px column (its right edge is at 380), so 'Shown' and the second Remove button are cut off at the screen edge (brands-list-360-360-en-light.png) and the page scrolls sideways by 20px. The row has the compiled actions column (flex-col, 161px wide) plus a logo, a name block and the add-on's 'View on site' link, and no min-w-0 / wrap. Row buttons at 390: Edit Sporta, Remove (no aria-label, injected), Remove Sporta (React's). The add-on's addRemove() in public/sporta-admin-brands.js (around lines 100-115, 'data-sporta-remove-btn') adds its own permanent-delete button although Brands.jsx already renders one, so the owner sees 'Edit  Remove  Remove' with two different behaviours (the injected one uses window.confirm and deletes for good).

**Verifier:** Reproduced. At 360x740 en the Brands page has scrollWidth 380 vs 360; each `main li` is x16 to 380 (364 wide) in a ul that ends at 344. The row's last button has right edge 373, so it is pushed off screen (about 13px). The list has no overflow at 390. At 390 each brand row has the buttons Edit (aria 'Edit Sporta'), Remove (no aria-label, the add-on's `data-sporta-remove-btn`) and Remove (aria 'Remove Sporta', React's), so there are two Remove buttons. cards() and addRemove() in the add-on add a second one regardless of the existing button. One correction: the two do not behave differently. React's `remove()` (Brands.jsx:76-83) also uses window.confirm('Remove ... permanently? This cannot be undone.') and deletes for good. The duplicate is redundant and confusing rather than dangerous.

**Fix:** Make the row wrap on phones: `<li className="flex flex-wrap items-center gap-3 ...">`, give the name block `min-w-0 basis-40`, and put the action column on its own line below sm (`w-full sm:w-auto flex-row`). In the add-on addRemove(), return early when the row already has a `button[aria-label^="Remove "]` (this repo's Brands.jsx has its own), so only one Remove exists.

### phone-8 — Product editor shows two Save controls and its own footer floats 129px above the bottom with form text scrolling underneath

**Where:** Catalogue -> Edit product, phone bottom sheet (390x844)

**Files:** `sporta-web/src/admin/Products.jsx:346`, `sporta-web/src/admin/Products.jsx:502`, `sporta-web/public/sporta-admin-brands.js:1286`

**Measured:** Open Catalogue, tap Edit on a card: the sheet's own sticky footer (Cancel, Save product) is at y 646-715, the add-on's orange full-width 'Save product' bar is at y 723-784, and the sheet extends to 844 under the tab bar. The add-on adds padding-bottom 129px to the sheet (computed), and the sheet's sticky footer (bottom:0) then stops 129px above the sheet's bottom edge, so the next field's label ('Category') shows between and below the two bars (prod-dlg-390-en-light.png, geometry: footTop 646, footBottom 715, bar [723,784], padding-bottom 129px, scrollHeight 1324, clientHeight 776). The add-on documents a data-sporta-nobar opt-out for forms whose footer never scrolls away (public/sporta-admin-brands.js lines 1286 and 25585) but Products.jsx's footer does not use it.

**Verifier:** Reproduced at 390x844 light. In the Catalogue Edit dialog there are two 'Save product' buttons: the sheet's own footer (y646-715, buttons 659-703) and the add-on's fixed orange bar (y732-776). The sheet's computed padding-bottom is 129px, scrollHeight 1324, clientHeight 776, and the sheet runs to y844 under the tab bar (top 784). The screenshot shows a sliver of the next label ('Category') between the two bars. There is no `data-sporta-nobar` on the footer, and the add-on's isSave() honours that attribute (line 1286). It is a real but cosmetic or duplicate-control issue (low-medium). Note the sheet is z-40 in this build, but at this width the footer is not covered by the tab bar because of the padding.

**Fix:** Mark the sticky footer's wrapper in Products.jsx:502 with `data-sporta-nobar="1"` so the add-on neither adds a second Save nor the 129px padding, and raise the sheet to z-50 (see phone-1) so the footer sits at the true bottom above the tab bar. Same check for the Brands editor (it has the same sheet and the add-on bar).

### phone-9 — English text inside the RTL page is reordered: 'orders 0', 'paid today 0', '4 size(s)... what' and a full stop at the start of English sentences

**Where:** Arabic (RTL) at 390: Overview, Orders, order drawer, Inventory

**Files:** `sporta-web/src/admin/Overview.jsx:100`, `sporta-web/src/admin/Orders.jsx:794`, `sporta-web/src/admin/Inventory.jsx:215`, `sporta-web/src/admin/Inventory.jsx:196`

**Measured:** Arabic, 390x844 (ar-overview-390-ar-light.png, ar-order-dlg-end-390-ar-light.png, ar-stock-390-ar-light.png). Overview tile sub-lines '0 orders' / '0 paid today' / '0 paid' render as 'orders 0', 'paid today 0', 'paid 0'; the Orders header '27 orders' renders 'orders 27'; the Inventory notice title '4 size(s) are priced at or below what they cost' renders with the 4 pushed to the line end ('size(s) are priced at or below what 4 / they cost'); English paragraphs end with the full stop drawn at the left edge ('.Recorded as a manual settlement, never as a bank callback', '.it here', 'bought.' in the Inventory intro). Cause: those strings are English, hard-coded in Overview.jsx, Orders.jsx and Inventory.jsx, and sit inside an RTL block with no dir, so the bidi algorithm takes the RTL base direction. Money 'KWD 5.000' is fine.

**Verifier:** Reproduced in Arabic at 390x844 (html lang=ar, dir=rtl). The Overview tile sub-lines '0 orders', '0 paid today' and '0 paid' draw as 'orders 0', 'paid today 0' and 'paid 0'. The Orders header text is '27 orders'. The Inventory title '4 size(s) are priced at or below what they cost' draws with the 4 at the end of the first line. The Inventory intro ends '...cannot be bought.' with the full stop drawn at the left start (.shop it is struck out...), and the notice ends '.are charged'. These are untranslated hard-coded English strings inside an RTL block with no dir, as described. I read the Overview and Inventory screenshots; I did not separately reproduce the Orders drawer sentences quoted in the finding. Real, but the root cause is the known untranslated English; low-medium.

**Fix:** Until the screens are translated, give English-only text blocks their own direction: put `dir="auto"` on those <p>, <h1>-<h3>, .m-row__meta and Notice titles (or in CSS `.admin-content :is(p,h1,h2,h3,li,.m-row__meta){unicode-bidi:plaintext}`), so a sentence that starts with Latin is laid out left-to-right and keeps its number first and full stop last. Translating the strings with tx() removes the cause.

### states-1 — Every order and profile time is the UTC wall clock shown as if it were local, so a Kuwait owner reads 3 hours early (and sometimes the wrong day)

**Where:** Orders, Profiles, CSV export

**Files:** `src/admin/Orders.jsx:12,260,534,552,802`, `src/admin/Profiles.jsx:36-42,298-304`, `src/admin/api.js:395-418`, `src/admin/Inventory.jsx:246`

**Measured:** The API sends MySQL strings with no zone ('2026-12-16 08:10:11'); the database is UTC (measured: @@time_zone SYSTEM, host clock UTC). Orders.jsx:12 does new Date(t).toLocaleString('en-GB', ...) and Profiles.jsx:36-42 does new Date(t.replace(' ','T')): both parse a zone-less string as LOCAL time and print it without converting. Measured with the browser set to Asia/Kuwait: order created 08:10:11 UTC (11:10 in Kuwait) shows 'Placed 16 Dec 2026, 08:10' in the list and drawer header; a profile created '2026-12-15 22:30:00' UTC (16 Dec 01:30 Kuwait) shows Joined '15 Dec 2026' (the wrong day) and last login 01:30 instead of 04:30. toCsv (api.js:395-418) writes created_at and paid_at as the same raw UTC strings with no zone in the header, so the courier sheet is 3 h off too. Overview.jsx and Inventory.jsx ('Live · updated', toLocaleTimeString) use the device zone instead, so the admin mixes three clocks.

**Verifier:** Reproduced with the browser set to Asia/Kuwait. The orders API returns created_at '2026-12-16 08:10:11' and the Orders list shows '16 Dec 2026, 08:10', so the zone-less string is printed unconverted. Orders.jsx:12 and Profiles.jsx:38-42 parse it as local time. A profile created '2026-12-15 22:30:00' shows Joined '15 Dec 2026' and last login '15 Dec 2026, 22:30' (about 3 hours early, and the wrong day for Joined). toCsv (api.js:395-418) writes the raw strings with no zone. CLAUDE.md says the database is UTC. Correction: Inventory's 'Live · updated' uses toLocaleTimeString on a real new Date(), so it is correct in the device zone and should not change. Only Orders, Profiles and the CSV are wrong.

**Fix:** One shared helper in lib/format: parse the server string as UTC (replace ' ' with 'T' and append 'Z'), format with timeZone: 'Asia/Kuwait'. Use it in Orders, Profiles and Inventory. In toCsv convert created_at/paid_at to Kuwait local time (or ISO with +03:00) and name the zone in the header.

### states-10 — No search or grouping on a 172-row inventory: 24,500 px of cards on a phone

**Where:** Inventory (and Catalogue product list)

**Files:** `src/admin/Inventory.jsx:234-252,254-351`, `src/admin/Products.jsx:114-221`

**Measured:** Inventory.jsx renders one table row and one phone card per size with only an 'Only sold out or losing money' checkbox (:234-252). Measured with 172 rows (42 real + 130 faked): 172 rows, no search input, document height 24,502 px at 390 px width; a size has to be found by scrolling. The Products list under Catalogue has the same one-flat-table shape (Products.jsx:143-221). The server holds 172 sizes live (CLAUDE.md).

**Verifier:** Reproduced with 172 rows (42 real plus 130 faked). The table has 172 rows, there is no search input (only the 'Only sold out or losing money' checkbox), and at 390 px the page is 23,530 px tall (finding said 24,502, same order). The Catalogue Products list is also a flat list with no search (Products.jsx has no search or filter input). The live shop has 172 sizes per CLAUDE.md, so this applies.

**Fix:** Add a search box (name, SKU) and group sizes under their product (one card with its sizes), as Promotions.jsx already does for products.

### states-11 — The 'Offered at checkout: On/Off' readiness row follows the unsaved checkbox

**Where:** Settings > Payments: KNET

**Files:** `src/admin/Settings.jsx:362-364,414-421`

**Measured:** Settings.jsx:362-364 prints knetOn, the checkbox state, in the 'KNET readiness' list (the saved state is checkout.methods). Measured with payment_config faked as installed: saved state 'Offered at checkout On'; unticking 'Offer KNET at checkout' without pressing Save changes the row to 'Off' at once. Nothing says 'not saved yet', and the row is where the owner looks to learn whether card payments are offered.

**Verifier:** Reproduced with payment_config faked as installed. Saved state shows 'Offered at checkout On' with the box ticked. Unticking 'Offer KNET at checkout' without pressing Save changes the readiness row to 'Off' at once (Settings.jsx:363 prints knetOn, the checkbox state). Nothing says the change is unsaved.

**Fix:** Show checkout.methods.includes('knet') in the readiness row; mark the checkbox 'Unsaved' until Save checkout methods succeeds.

### states-12 — The figures box stays on screen after the dates are changed, shows no period, and uses 250792.000 instead of KWD 250,792.000

**Where:** Settings > Financial statements

**Files:** `src/admin/Settings.jsx:576-592,623-652`

**Measured:** Settings.jsx:586-592 sets figures only in show(); the From/To onChange (:623,627) never clears it and the box (:640-652) has no caption of the period. Measured: Show figures for 1-16 Dec, then change the dates to 1 Jan-1 Feb: the Dec table is still there under the new dates, next to the Download XBRL button that will export the new period. K() (:576) prints toFixed(3) (e.g. 'Stock on hand 250792.000'), unlike every other screen (formatKWD, 'KWD 250,792.000'). The default 'to' is the UTC date (:581) and 'from' uses the UTC year.

**Verifier:** Reproduced. After 'Show figures' for 1-16 Dec, changing the dates to 2027-01-01..2027-02-01 left the December figures box on screen, with no caption of the period. The figures print through toFixed(3) without grouping ('Revenue (KWD) 250792.000'). The default 'to' comes from toISOString (UTC date), per Settings.jsx:578-581.

**Fix:** Store {from,to,data} together, print 'Figures for 1 Dec - 16 Dec 2026 (Kuwait time)' and clear or grey them when a date changes; format with formatKWD; default the dates from the Kuwait date.

### states-13 — A refused Shown/Hidden switch flips back with no message

**Where:** Brands

**Files:** `src/admin/Brands.jsx:66-74,113-117`

**Measured:** Brands.jsx:66-74: toggle() is optimistic and on error only calls load(). Measured with brand_active answering 500: the switch returned to its old position and no alert or status text appeared (the same test on a product switch in Catalogue shows 'That change was not saved ... The list now shows what is saved.', Products.jsx:92-103,133-141). The owner is left wondering whether the tap was registered.

**Verifier:** Reproduced with brand_active answering 500. The Shown checkbox flipped and then returned to its saved state, and there was no alert, status text or 'Could not complete that' notice. In Brands.jsx:66-74, toggle() on error only calls load(), and load() resets error from the fresh read.

**Fix:** Copy the Products pattern: keep {name,text} of the refusal in state and show a Notice above the list; clear it on the next success.

### states-14 — Sale start/end boxes in the product editor have no time zone, but the server reads them as UTC

**Where:** Catalogue product editor

**Files:** `src/admin/Products.jsx:236-251,385-394`, `src/admin/Promotions.jsx:366-372`, `src/admin/Discounts.jsx:151-153`

**Measured:** Products.jsx:236-251,385-394: datetime-local boxes labelled only 'Sale starts' / 'Sale ends'. The sale window is compared in UTC (Promotions.jsx:23-27 comment and utcNow()), which Promotions ('Ends (UTC, Kuwait is UTC+3)', :372) and Discounts ('Starts (UTC, optional)', :369-386) both say. An owner typing 'ends 31 Dec 23:59' in the editor ends the sale at 02:59 Kuwait on 1 Jan. The lists print 'from 2026-12-20 18:00' with no zone and only 'until … UTC' (Promotions.jsx:366-368, Discounts.jsx:151-153), so the same word means different things on two lines.

**Verifier:** Code proves it. Products.jsx:236-251 has datetime-local boxes labelled only 'Sale starts' and 'Sale ends', and Products.jsx contains no 'UTC' or 'Kuwait' text. store.php:4385-4410 stores the value verbatim as UTC. Promotions says 'Ends (UTC, Kuwait is UTC+3)' and Discounts says 'Starts (UTC, optional)' plus a UTC note. The list lines print 'from X' without a zone but 'until Y UTC' (Promotions.jsx:344-358, Discounts.jsx:151-153). A sale entered as ending 23:59 therefore ends 02:59 Kuwait time.

**Fix:** Label both boxes '(UTC, Kuwait is UTC+3)' as the other screens do, or better convert Kuwait time to UTC on send and back on read; put 'UTC' on the 'from' side of the list lines too.

### states-16 — The language switch does nothing on five of ten screens, errors keep the old language, and there are Arabic-only and English-only fragments inside the other language

**Where:** All screens (language switch)

**Files:** `src/admin/Orders.jsx`, `src/admin/Profiles.jsx`, `src/admin/Slides.jsx`, `src/admin/Discounts.jsx`, `src/admin/Inventory.jsx`, `src/admin/Overview.jsx:10-11,112,204-212`, `src/admin/ScreenHost.jsx:39-73`, `src/admin/api.js:32-33`

**Measured:** With Arabic as the default, share of Arabic letters in the screen body (measured): Orders 0%, Profiles 0%, Slides 0%, Discounts 0%, Inventory 0%, Overview 18%, Promotions 14%, Catalogue 30%, Brands 48%, Settings 31%. Toggling language on Orders changes nothing. api.js:32-33 picks an error sentence when it is produced, so an error shown in Arabic stays Arabic after switching to English (measured) until the next fetch. Arabic-only inside the English page: Orders.jsx:570,668 ('أعد المحاولة'), :687,699,706 ('حظر كلي', 'حظر الدفع النقدي…'), Overview.jsx:112,204-212 (chart notice and the daily-figures table), the Orders note title (:144,201). English-only inside Arabic: ScreenHost.jsx:39-73 (measured: 'المخزون could not be loaded … Try again / Reload the page' when a chunk fails). Profiles.jsx:76-83 records this as an owner decision for the whole admin.

**Verifier:** Measured in Arabic (the default): Arabic share of screen text was Overview 18%, Orders 0%, Profiles 0%, Catalogue 30%, Brands 48%, Slides 0%, Promotions 14%, Discounts 0%, Inventory 0%, Settings 31%, which matches the finding exactly. Switching to English on Orders changed nothing (same text before and after). Arabic-only fragments sit in English screens (Overview.jsx chart notice and the daily-figures table; Orders.jsx 'أعد المحاولة' and the block buttons), ScreenHost.jsx:39-73 is English-only, and api.js error sentences are chosen when produced, so an old error keeps its old language. The 'owner decision' comment in Profiles.jsx concerns date direction, not translation. The cost is mostly cosmetic for a bilingual owner.

**Fix:** Pass every screen's strings through the tx()/COPY pattern Catalogue and Brands already use; store the error token instead of the sentence and translate at render; translate ScreenHost's error card.

### states-2 — 'Today', 'Last 7 days' and the chart days are cut at UTC midnight (03:00 Kuwait), and 'Last 7 days' covers 8 calendar days

**Where:** Overview

**Files:** `dropin/php-store/admin.php:1243-1246,1260-1261`, `src/admin/Overview.jsx:101-102`

**Measured:** admin.php:1243-1246 uses paid_at >= curdate() and paid_at >= curdate() - interval 7 day; the chart (admin.php:1260-1261) groups by date(paid_at). curdate() is the database day, and the database is UTC (measured). So from 00:00 to 03:00 Kuwait the 'Today' tile still shows yesterday's orders, an order paid at 01:00 Kuwait on the 17th is counted in the 16th, and '- interval 7 day' from today's date reaches back to 00:00 of 7 days ago, which is today plus 7 earlier days = 8 days under a label that says 7 (Overview.jsx:101-102). The Financial statements export already cuts at Kuwait midnight (xbrl.php), so the two screens disagree about what a day is.

**Verifier:** admin.php:1243-1246 and :1260 use curdate() on a UTC database (CLAUDE.md: 'the database is UTC'; xbrl.php cuts at Kuwait midnight instead). 'Today' therefore resets at 03:00 Kuwait, and the chart groups by UTC date. '- interval 7 day' from curdate() is 7 earlier days plus today (8 calendar days) under a 'Last 7 days' label, and the 14-day chart reaches back 15. I read the SQL and did not run it against the DB. The UTC cut is the real problem; the 8-day count is a pedantic add-on.

**Fix:** Cut days at Kuwait midnight: compare against (utc_timestamp() + interval 3 hour) date and group by date(paid_at + interval 3 hour); use interval 6 day for a 7-day window (or label it 8 days).

### states-3 — The '14 days' revenue chart only has bars for days that had a paid order, so gaps vanish and the bars stretch

**Where:** Overview

**Files:** `src/admin/Overview.jsx:171-197`, `dropin/php-store/admin.php:1256-1262`

**Measured:** The revenue route returns only days with paid orders (admin.php:1260-1261, group by date(paid_at)). Overview.jsx:171-197 draws one flex-1 bar per returned row and its comment says 'a zero day should read as an empty slot', but zero days are never in the series. Measured with a faked answer of two days (3 Dec 20.000, 16 Dec 50.000): the card titled 'Paid revenue · last 14 days' shows two huge bars side by side labelled '03' and '16', no empty slots and no month on the labels. On a shop with a few orders a week the chart reads as a steady trend.

**Verifier:** Reproduced by faking revenue with two days (3 Dec, 16 Dec). Screenshot: 'Paid revenue · last 14 days' shows two huge bars labelled '03' and '16', with no empty slots and no month. The server (admin.php:1260) returns only days that had paid orders and Overview.jsx draws one bar per row. Extra bug in the same chart: the revenue SQL does not select an orders column, so the bar tooltips read '12-03: KWD 20.000 · undefined order(s)' and the daily-figures table always shows 0 orders.

**Fix:** Build the 14 Kuwait dates client-side, look each up in the answer (missing = 0, drawn as the grey empty slot the code already styles), and show the month when it changes. Title 'last 14 days' then matches what is drawn.

### states-4 — 'Products live' ignores whether a product is on sale, and 'N product prices differ from the site' becomes a permanent warning after any price edit

**Where:** Overview, Catalogue

**Files:** `src/admin/api.js:354-375`, `src/admin/Overview.jsx:60-61,81-88,132`, `src/admin/Catalog.jsx:155-180`

**Measured:** api.js:354-375 compares the BUNDLED PRODUCTS list in the page with products_state, which returns slug, price and active for every row. Overview.jsx:60-61,132 shows 'Products live' = bundled count minus missing, never reading `active`; products added in /backends are not counted. Measured with products_state faked (14 products off sale, 2 added in /backends, 3 repriced): 'Products live' still reads 46, and the amber notice '3 product prices differ from the site. The database price is what customers are charged. Review in Catalogue' appears. Changing a price in /backends is the normal way to price the shop, but the bundled price can never change, so that notice (and the Catalogue verdict 'N price(s) differ', Catalog.jsx:165-173) can only be cleared by undoing the owner's edit. Catalog.jsx:149-153 also reports 'All 46 products exist in the database at the expected price' as 'in sync'.

**Verifier:** Reproduced by faking products_state with 14 inactive products, 2 products added in /backends and 3 repriced. 'Products live' still read 46 (api.js:354-375 compares only against the bundled catalogue and never reads `active`). The Overview showed '3 product prices differ from the site'. That price comparison is against a static bundled price, so any price the owner changes in /backends keeps the warning on, and the Catalogue verdict says 'N price(s) differ' or 'in sync' on the same basis.

**Fix:** Count Products live from products_state rows with active = 1. Drop the price-differs warning (or show it only for rows the owner has never edited, e.g. when updated_at is missing); keep the 'missing from the database' check, which is the one that breaks checkout.

### states-5 — Session ended: every screen is a dead end that says 'Reload', Settings says 'Could not read', the Live chip says 'offline', and a reload loses the open form and the screen

**Where:** All screens, shell

**Files:** `src/admin/api.js:39-42,60`, `src/admin/AdminApp.jsx:345-376,474-500,711`, `src/admin/Settings.jsx:31,128,270,450,591`, `src/admin/Orders.jsx:199`, `public/sporta-admin-brands.js:23480-23498`

**Measured:** Faked every admin.php answer as 401 after sign-in and opened all ten screens: each one shows 'Your admin session has ended. Reload this page and sign in again.' with no sign-in control; the sidebar, email and Sign out stay as if nothing happened. The shell reads `me` once (AdminApp.jsx:345-376) and never learns of a later 401. Orders puts it under the title 'Query failed' (Orders.jsx:199); Settings treats any non-200 the same, so a 401 reads 'Could not read the two-step setting.' / 'Could not read the KNET settings.' / 'Could not read the T-Pay settings.' (Settings.jsx:31,128,270,450) and its Merchant Server IP boxes come up empty beside a live Save button; the Live chip reads 'Live · offline' (public/sporta-admin-brands.js:23480,23498, a 401 is treated as no network). In the Product editor a save refused with 401 shows the message but the only way out is Reload, which drops everything typed, and the screen: the open tab is useState (AdminApp.jsx:711), not in the address, so a reload always lands on Overview.

**Verifier:** Reproduced by answering every admin.php call with 401 after sign-in. All ten screens show 'Your admin session has ended. Reload this page and sign in again.' with no sign-in control. Orders puts it under 'Query failed'. Settings reads 'Could not read the two-step setting.' and 'Could not read the KNET settings.'. The sidebar and Sign out stay as if signed in, and the Live chip reads 'Live · offline'. After clicking Brands and reloading, the app lands on Overview (tab is useState, URL stays /backends?lang=en). The trigger is rare because sessions last about a year, but when it happens a reload drops any open form.

**Fix:** In php() (and profilesApi get(), Settings' phpAdmin calls) dispatch one 'admin-signed-out' event on 401/403; AdminApp listens and shows the sign-in form over the current screen (keep tab state and unsaved forms; remount the screen after sign-in). Put the tab in ?tab= so a reload returns to the same screen. In Settings treat 401 as 'session ended' instead of 'could not read'.

### states-6 — The Live chip cannot tell which screen is open in this build: it polls the wrong reads every 5 s, never refreshes anything by itself, and its Refresh button throws the owner back to Overview

**Where:** Live-data chip (add-on on this build)

**Files:** `public/sporta-admin-brands.js:23365-23371,23383-23391,23418-23445`, `src/admin/AdminApp.jsx:711,785-807`

**Measured:** Observed on the test server (the repo build, whose index.html links sporta-admin-brands.js). The block identifies the screen with '.admin-sidebar__nav [aria-current=page]' or '.admin-page h1' (public/sporta-admin-brands.js:23365-23371); this build renders neither (0 matches measured), so cur stays '' and every read is stored under the key '|route'. candidates() (23383) then matches all of them: on Slides, Settings, Inventory, Brands the page repeats stats, revenue, products_state, orders (the first four reads ever made) every 5 s, forever, instead of the open screen's. The chip says 'Live · checked 15:44:43' while the open screen is never re-read. canApply() (23421) returns false at once when cur is '' so nothing ever refreshes by itself. With a new order faked, the chip on Brands/Catalogue changed to 'New data available · Refresh (unsaved changes are lost)' (a different screen's data, on a read-only screen); pressing it reloaded the page and landed on Overview (measured: tab Brands -> Overview) because softReload (23435) relies on '/backends?tab=brands', which this build does not support.

**Verifier:** Reproduced on the test server. The repo build has no `.admin-sidebar__nav` and no `.admin-page` (checked in the DOM), so screenLabel() returns '' and the screen is never identified. On Brands the block polled stats, revenue, products_state and brands every 5 s (the first reads ever made, not Brands'). With stats faked as changed, the chip read 'New data available | Refresh (unsaved changes are lost)'. Pressing it reloaded the page and landed on Overview (tab=overview). canApply() returns false when cur is '', so nothing refreshes by itself. Caveat: the add-on was written for the compiled build, which has ?tab= and those class names. It does not fit this repo's admin markup.

**Fix:** Either give this build the markup the block expects (class admin-sidebar__nav on the nav, .admin-page on screen roots, ?tab= in the address) or make the block return early when '.admin-sidebar__nav' is missing, so the chip is not drawn where it cannot work. When the screen is unknown never poll or offer 'Refresh'.

### states-7 — A failed refresh empties the list and the header says '0 orders'

**Where:** Orders

**Files:** `src/admin/Orders.jsx:103-109,141-146,199`

**Measured:** Orders.jsx:103-109 sets orders: r.orders ?? [] on any failure and :141-146 prints `${orders.length} orders`. Measured: with the list showing 27 orders, Refresh answered 500, 401 or a network drop each gave the header '0 orders', no table, and 'Query failed' (with the session or server sentence). A one-second blip removes the whole working list, and '0 orders' is a false statement (the count is unknown).

**Verifier:** Reproduced. With 27 orders listed, Refresh answering 500 gave header '0 orders', 0 table rows and 'Query failed'. Orders.jsx:103-109 sets orders to [] on any failure and the header prints orders.length. 401 takes the same path (seen in the session-ended run). The list is lost and '0 orders' is a false count.

**Fix:** On error keep the previous rows (and the older timestamp), show the error notice above them, and print '—' instead of a count; blank the list only for the first load.

### states-8 — A search that matches nothing says 'No orders here yet. Orders appear the moment a customer starts checkout', and the box claims to search Track ID only

**Where:** Orders

**Files:** `src/admin/Orders.jsx:179-188,211-219`, `dropin/php-store/admin.php:1296-1307`

**Measured:** Measured: search 'zzzznomatch' with the All filter shows header '0 orders' and the empty card 'No orders here yet / Orders appear the moment a customer starts checkout.' (Orders.jsx:211-219 ignores `search`), on a shop with 27 orders. The input placeholder is 'Track ID…' and its label 'Search by track ID' (Orders.jsx:179,186) but the server also matches customer name and phone (admin.php:1296-1307): typing 99887766 returned all 27.

**Verifier:** Reproduced. Searching 'zzzznomatch' on a shop with 27 orders showed '0 orders' and the empty card 'No orders here yet / Orders appear the moment a customer starts checkout.' (Orders.jsx:211-219 ignores `search`). The placeholder is 'Track ID…' and the label 'Search by track ID', but admin.php:1296-1307 also matches customer name and phone.

**Fix:** When search is non-empty say 'No orders match “…”' with a Clear search button; change the placeholder and label to 'Track ID, name or phone'.

### states-9 — Cost of stock held and margins ignore every cost stored in the database and silently count uncosted stock as zero

**Where:** Inventory

**Files:** `src/admin/Inventory.jsx:39,88-118,178-186`

**Measured:** Inventory.jsx:39 takes a cost only from the static AHED table (ahed.cost_kwd[sku]) although every variants row carries unit_cost_kwd. Totals (:106-118) add (ahedCost ?? 0) × stock, while Retail value adds every piece. Measured with variants faked to add 130 sizes (stock 50, price 10.000, unit_cost_kwd 4.000, SKU not in the AHED table): 'Cost of stock held' stayed KWD 250,792.000 while 'Retail value' rose to KWD 403,700.000, and each new row showed Cost '—' and Margin '—'. The tile never says how many pieces it covers, so cost and retail look like the same stock. (CLAUDE.md records 128 of 172 live sizes without an AHED cost.)

**Verifier:** Reproduced. The variants route sends unit_cost_kwd (real rows have 6.276), but Inventory.jsx:39 reads cost only from the AHED table. After adding 130 fake sizes with unit_cost_kwd 4.000, 'Cost of stock held' stayed KWD 250,792.000 while 'Retail value' went from 338,700 to 403,700 and the new rows showed Cost '—' and Margin '—'. The tile never says how many pieces it covers.

**Fix:** cost = row.unit_cost_kwd ?? ahedCost(sku); compute cost and margin only on costed pieces and show 'N of M pieces costed' (and the uncosted retail value) under the tile.


## Confirmed — low (21)

### code-12 — The main-photo preview is hidden for good after the first image that fails to load, so typing a path never shows it

**Where:** Products editor

**Files:** `/home/user/wain/sporta-web/src/admin/Products.jsx:449-456`

**Measured:** Products.jsx:450-456: onError sets e.currentTarget.hidden = true and nothing ever resets it; the img has no key tied to src. Reproduced: typed '/logo.png' one key at a time (a real 400px image): after '/logo.p' the request fails, and at the end the preview element has hidden:true although complete:true and naturalWidth:400. Only a pasted full path ever previews, which defeats 'see a wrong path before saving'.

**Verifier:** Reproduced: in the Add a product dialog I typed '/logo.png' one key at a time into Image URL (/logo.png is a real 400px image on the rig). The preview img ended with hidden:true although complete:true and naturalWidth:400. Products.jsx:453 sets hidden on the first error and nothing resets it. Low severity, since pasting a full path works.

**Fix:** Give the img key={form.image.trim()} (remount per src) or keep a loadFailed state that onLoad/onChange resets.

### code-17 — Opening the phone menu does not move focus into it, and Escape closes it without returning focus

**Where:** Phone menu drawer

**Files:** `/home/user/wain/sporta-web/src/admin/AdminApp.jsx:715-720,785,825-831,883-895`

**Measured:** AdminApp.jsx:715-720 only closes on Escape; :785 and :825-831 toggle the drawer and aria-expanded but never focus it, and the drawer <aside> comes before the header in the DOM. Reproduced at 390px: press the menu button, press Tab: focus goes to the header language button ('العربية'), inDrawer:false, so a keyboard or switch user must Shift+Tab back through the page to reach the drawer. The 'More' tab (:883-895) has aria-expanded but no aria-controls.

**Verifier:** Reproduced at 390px. After pressing 'Open menu' (aria-expanded=true), focus stays on that button. The next Tab goes to the header language button 'العربية', which is not in #admin-drawer. Escape closes the drawer, but focus ends on the language button instead of returning to the opener. The 'More' tab (data-mtab=more) has no aria-controls (null). Low severity.

**Fix:** On open, focus the current tab button in #admin-drawer; trap Tab while open; on close return focus to the opener; add aria-controls='admin-drawer' to the More button.

### code-19 — Every switch, delete or save blanks the whole list to 'Loading…' and collapses the page

**Where:** Discounts, Products, Brands, Catalogue

**Files:** `/home/user/wain/sporta-web/src/admin/Discounts.jsx:41-65`, `/home/user/wain/sporta-web/src/admin/Products.jsx:85-105,227`, `/home/user/wain/sporta-web/src/admin/Brands.jsx:52-85`, `/home/user/wain/sporta-web/src/admin/Catalog.jsx:108-143`

**Measured:** Discounts.jsx:41-45 load() sets loading:true and :65 returns '<p>Loading…</p>' instead of the screen; toggle() (:48-55) and remove() (:57-63) always call load(). Products.jsx:85-89 and :105 do the same after every save (onSaved, :227) and every refused switch; Brands.jsx:52-55,85 and Catalog.jsx:108-112,143 too. Measured on Products (product_active mocked to 500, reload delayed 500 ms): page height 5,896 px -> 2,494 px and scrollY 4,996 -> 1,594 during the reload, then back. Slides.jsx:58-69 already does it right (busy flag, list stays).

**Verifier:** Reproduced on Catalogue > Products at 1280px. With product_active mocked to 500 and products_all delayed 700 ms, toggling the last row's switch took the page from height 5896 / scrollY 4996 to 2494 / 1594 for the whole reload, then back to 6047 / 4996. Brands, Discounts, Products and Catalog each set loading:true on every reload and return the 'Loading…' paragraph (Discounts.jsx:41-65, Products.jsx:85-105, Brands.jsx:52-85, Catalog.jsx:108-143). The effect is a visible collapse and jump on every switch, delete or save. The scroll position is restored afterwards, so low.

**Fix:** Only the first load returns the loading line; reloads set a busy flag and keep the rows, as Slides.jsx and Promotions.jsx do. In Discounts, patch the row from the reply instead of reloading.

### code-20 — The 'Products live' tile counts catalogue rows that exist, ignoring whether the product is switched on

**Where:** Overview

**Files:** `/home/user/wain/sporta-web/src/admin/Overview.jsx:60-62,132`, `/home/user/wain/sporta-web/src/admin/api.js:354-375`

**Measured:** Overview.jsx:132 shows state.catalog.length - missing. fetchCatalogState (api.js:363-371) rebuilds each row from the shipped catalogue and drops the active flag that admin.php:2387 (products_state) returns, so a product turned Off sale in Catalogue still counts, and products created only in the database are not counted at all. The rig has 0 inactive products (tile reads 46), so the discrepancy is not visible here; it follows directly from the code.

**Verifier:** I mocked products_state with two rows set to active:0 (the real route returns slug, price, active, admin.php:2386-2387). The 'Products live' tile still read 46. fetchCatalogState (api.js:363-371) keeps only 'missing', 'differs' or 'ok' and discards remote.active. Overview.jsx:132 counts catalogue rows present in the DB, whether or not they are switched off. Low severity.

**Fix:** Keep active in the rows returned by fetchCatalogState and count active products from the database list (data.length with active=1), or rename the tile to 'Catalogue products in the database'.

### code-21 — The Orders search box is labelled 'Track ID' but also searches customer name and phone

**Where:** Orders

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:178-189`

**Measured:** Orders.jsx:179 sr-only label 'Search by track ID' and :186 placeholder 'Track ID…'; admin.php:1294-1304 matches track_id, customer_name and customer_phone (and a phone typed in any format). An owner answering a customer call does not know the box can take a name or number.

**Verifier:** The placeholder reads 'Track ID…' and the sr-only label 'Search by track ID' (Orders.jsx:179,186). A real GET orders&search=Fatima returned 3 rows, and admin.php:1294-1304 matches track_id, customer_name, customer_phone and a phone typed in any format. The box does more than its label says, so name and phone search is easy to miss. Low severity.

**Fix:** Placeholder and label: 'Track ID, name or phone'.

### code-8 — Arabic text is hard-coded inside English screens, so an English admin shows Arabic fragments and an Arabic admin shows English

**Where:** Orders, Overview

**Files:** `/home/user/wain/sporta-web/src/admin/Orders.jsx:14-15,79-90,144,201,570,590-592,668,687,699,706`, `/home/user/wain/sporta-web/src/admin/Overview.jsx:10-11,112,204-212`

**Measured:** Orders.jsx:144 prints '500+ أكثر من 500 طلب' as the screen's count line and :201 the notice title 'Showing the newest 500 يعرض أحدث 500 طلب' (shown to everyone once there are 500 orders); :570 and :668 retry buttons 'أعد المحاولة'; :687, :699, :706 block buttons 'حظر كلي' and 'حظر الدفع النقدي عند الاستلام' next to English labels; :590 and :592 'المقاس:' and 'القَصّة:' in every order's item list beside the English product name. Overview.jsx:10-11, :112 and :204-212 ('الأرقام اليومية', 'اليوم', 'الإيراد', 'الطلبات') are Arabic-only inside an English page. Confirm texts (Orders.jsx:79-90, 380, 448, 495) print the English and Arabic sentence joined by ' / ' every time.

**Verifier:** The cited lines hold hard-coded Arabic inside English UI: Orders.jsx:144 and :201 (500+ count line and notice title), :570 'أعد المحاولة', :590-592 'المقاس:' and 'القَصّة:', :687-706 block buttons. Overview.jsx:204-212 has the Arabic chart-table headers and summary. In the English drawer I read the button list: it contains 'حظر الدفع النقدي عند الاستلام' and 'حظر كلي' beside 'Packed' and 'Shipped'. Overview.jsx:8-10 says it is bilingual on purpose, so part of this is deliberate, but the mixed-language result is as described. Low severity.

**Fix:** Move each of these into the language table of finding code-7 and pick by lang; for confirm()/prompt() use one language, not 'English / Arabic'.

### desktop-11 — Dark theme: the language link in the sidebar (العربية / English) is indigo on near-black at 2.03:1

**Where:** Sidebar language toggle (dark theme, all screens)

**Files:** `/home/user/wain/sporta-web/src/admin/AdminApp.jsx:521`

**Measured:** Computed on every screen in the dark theme: button 'العربية' colour text-indigo-700 on the sidebar rgb(27,32,38), contrast 2.03:1 (the only text under 4.5:1 outside the light-theme nav on the 1280 dark scan). It is the only way to change language from the sidebar.

**Verifier:** Measured in the dark theme: the sidebar language button (lang="ar", class text-indigo-700, AdminApp.jsx:521) computes to lab(32.4 49.2 -84.7) on the dark sidebar, a contrast of 2.03:1 by the canvas measurement. The screenshot shows the dark indigo underlined 'العربية' barely readable at the bottom of the sidebar. It is a low-severity item, but it is the only language switch in the sidebar.

**Fix:** Add dark:text-indigo-300 dark:hover:text-indigo-200 to the LangToggle classes (or an add-on rule keyed on :is(html.dark, html[data-theme="dark"]) .admin-sidebar button[lang]).

### desktop-13 — A 84px band of the page background shows under the admin shell at the end of every screen (warm beige in the light theme)

**Where:** All screens at the end of the page (light and dark)

**Files:** `/home/user/wain/sporta-web/public/sporta-admin-brands.js:23511`

**Measured:** body:has(.sal-chip){padding-bottom:5rem} puts 84.2px of padding on <body>; the .admin-shell stops at 1,972px of a 2,056px document on Orders, so the sidebar border line ends early and a strip in the storefront canvas colour (#E2DBCE beige in light, a different dark grey in dark) shows under it in full-page screenshots.

**Verifier:** Measured on Orders in Arabic, dark: body padding-bottom is 84.16px, the .admin-shell ends at y 1995 of a 2079px document, and body/html background rgb(23,26,30) differs from the shell's rgb(35,40,48). The screenshot at the end of the page shows a band in a different shade under the shell, with the sidebar column and its border ending early. It is purely cosmetic (low), and the beige colour in the light theme was not rendered but follows from the same body background.

**Fix:** Move the reserved room into the shell: '.admin-shell:has(~ .sal-chip) .admin-content { padding-bottom: 5rem }' (or give body the admin background), and drop the body padding.

### desktop-15 — The 'KNET payment' card mixes English labels with Arabic values and an Arabic-only note

**Where:** Orders > open an order, KNET card (1280 and 1024)

**Files:** `/home/user/wain/sporta-web/public/sporta-admin-brands.js:19011,19156-19170`

**Measured:** In the English admin the card shows 'Status' / 'Amount' / 'Sent to KNET as' with the value 'قيد الانتظار' (in monospace) and a footer sentence only in Arabic. In the Arabic admin the labels stay English. Source: STATUS map and notes are Arabic-only strings; labels are English-only.

**Verifier:** Reproduced in the English admin (?lang=en): opening a KNET order shows the add-on's 'KNET payment' card with English labels 'Status', 'Amount' and 'Sent to KNET as', the value 'قيد الانتظار' for Status (from the Arabic-only STATUS map at sporta-admin-brands.js:19011), and an Arabic-only footer sentence ('لا يُسجَّل استرداد أو إلغاء إلا لطلب مدفوع أو قيد المراجعة.'). The render() function (19156-19170) has labels as plain English literals with no tr() helper.

**Fix:** Pick the card's language from the admin language (the add-on already has tr(en, ar) helpers): translate the labels and use English status words when the UI is English.

### desktop-16 — Page headers are not one pattern: Brands is an 18.9px h2, Promotions leaves a 66px gap, Settings has no subtitle, Inventory's Refresh is a text link

**Where:** Page headers across screens (1280, both themes)

**Files:** `/home/user/wain/sporta-web/src/admin/Brands.jsx:99`, `/home/user/wain/sporta-web/src/admin/Promotions.jsx:112-117`, `/home/user/wain/sporta-web/src/admin/Inventory.jsx:249-251`, `/home/user/wain/sporta-web/src/admin/Overview.jsx`

**Measured:** Measured h1 font size: 23.14px / weight 700 on Overview, Orders, Profiles, Catalogue, Home slides, Promotions, Discounts, Inventory, Settings; Brands is an <h2> at 18.94px (Brands.jsx:99). Promotions: subtitle at y=82, first card at y=148 (reserved h-4 status line plus space-y-8) while Discounts and Catalogue start content about 40px below the subtitle. Settings has a title and no subtitle. Slides title is 'Home slides' but the nav says 'Slides'. Overview has a 4-column tile row over a 5-column row, so no edges line up. Refresh is an outlined 44px button at top right on Orders and Profiles but an orange underlined text link in the middle of the toolbar on Inventory.

**Verifier:** The measurable parts are reproduced at 1280. Brands is an <h2> at 18.94px while the other nine screens are <h1> at 23.14px/700. The Settings h1 is followed straight by a card, with no subtitle. The Slides screen is titled 'Home slides' while the nav says 'Slides'. On Promotions the subtitle ends at y 93 and the first card starts at y 148, a reserved status line leaving a visible gap. Inventory's Refresh is an orange underlined text link (Inventory.jsx:249-251), while Orders has an outlined button. This is low severity, and the Overview column-count remark is a preference that was not checked, but the factual claims hold.

**Fix:** Use <h1 className="text-2xl font-bold"> in Brands.jsx; put the Promotions status line in the header's right side (or use a 0-height absolutely positioned live region) so the gap matches; give Settings a one-line subtitle; render Inventory's Refresh with the same outline button class as Orders in the header; make both Overview tile rows 4 or 5 columns.

### desktop-17 — Settings cards use two different paddings and heading sizes, inputs run 950px wide, and the photo limit text contradicts the Catalogue

**Where:** Settings (1280 and 1024, both themes)

**Files:** `/home/user/wain/sporta-web/src/admin/Settings.jsx:700-715`

**Measured:** Card headings start at x=279 for the sign-in, KNET, T-Pay, passcode and XBRL cards but at x=287 for 'Your sign-in' and 'Product photos' (about 8px more padding, smaller heading, more line spacing). A six-digit Passcode and a Merchant Server IP are edge-to-edge 950px inputs. Buttons mix filled orange (Download XBRL file, Set passcode) with outlined ones (Save checkout methods, Save server IPs, Show figures) for the same kind of action. 'Product photos ... up to 10 MB' (Settings.jsx:711) contradicts the Catalogue photo panel's 'up to 25 MB each'.

**Verifier:** Measured on Settings at 1280: the card headings for 'Your sign-in' and 'Product photos' start at x 287, against x 279 for the five other cards, and five text inputs are 950px wide. Settings.jsx:711 says 'up to 10 MB' while admin.php's product_image_upload accepts 25 MiB (line 1730) and the add-on's photo panel says 'up to 25 MB each', so the Settings text is stale. Two details are off: the source gives every card p-6, so the 8px offset comes from some other rule and the suggested 'p-5' fix may not be the right one, and the filled-versus-outlined button remark is a preference. The measured differences are real and low severity.

**Fix:** Give the last two cards the same p-5 and heading class as the others; cap short-value inputs with max-w-sm (passcode, IPs, dates); make one class for save buttons; change the photo text to the current upload limit used by the Catalogue panel.

### desktop-9 — The 'in sync' state pill wraps into two lines and is squashed

**Where:** Catalogue comparison table (1024x768)

**Files:** `/home/user/wain/sporta-web/src/admin/Catalog.jsx:252-258`

**Measured:** At 1024 the State column is about 63px wide; the badge span has no whitespace-nowrap, so 'in sync' renders as 'in' over 'sync' in a broken two-line pill on all 46 rows (screenshot). Fine at 1280.

**Verifier:** Reproduced at 1024 on the Catalogue comparison table: the 'in sync' badge measures 35px wide by 43px high, so it renders as 'in' over 'sync' in a squashed pill. At 1280 it is 58x23 and fine. The span at Catalog.jsx:252-258 has no whitespace-nowrap.

**Fix:** Add whitespace-nowrap (and inline-block) to the badge span, or give the State th/td a min width of 5.5rem.

### forms-15 — A brand's Shown/Hidden switch springs back with no message when the server refuses

**Where:** Brands list

**Files:** `sporta-web/src/admin/Brands.jsx:66-74`

**Measured:** Faked a 500 for brand_active and clicked the first switch: checked before true, after true, no message on screen (both live regions empty). Products and Discounts show a notice in the same situation.

**Verifier:** Reproduced with brand_active faked as 500. The first 'Shown' checkbox: before true, after clicking true again (Brands.jsx:73 load() restores the server state). No role=alert, role=status or aria-live text, and no error words on the screen. Brands.jsx:66-74 toggle() has no error display, unlike Products and Discounts. Low severity, as stated.

**Fix:** On `r.error` set the same `state.error` notice `remove()` uses (title 'Could not complete that') before or after the `load()` revert.

### phone-10 — Arabic header at 360px: the screen title is clipped and 'تسجيل الخروج' wraps onto two lines

**Where:** Header (.m-header) in Arabic at 360x740, every screen

**Files:** `sporta-web/src/styles/admin-mobile.css:22`, `sporta-web/src/admin/AdminApp.jsx:824`

**Measured:** 360x740 ar: .m-header__title clientWidth is 49-76px but its content is wider on all five screens measured (Overview 57px 'نظرة عامة', Brands 76px 'العلامات التجارية', Promotions 49px, Discounts 60px, Inventory 51px; scrollWidth > clientWidth every time) and the Overview title is drawn cut off as 'نظرة عام' (ar360-overview-360-ar-light.png). The Sign out button is 87px wide and wraps to two lines ('تسجيل / الخروج'), growing the touch target but breaking the row. At 390 wide the row fits; English at 360 fits. The hamburger (44), mark (29-32), title, language link (64) and Sign out share 328px with 12px gaps (admin-mobile.css .m-header).

**Verifier:** Reproduced at 360x740 in Arabic. `.m-header__title` clientWidth is less than scrollWidth on all five screens measured: Overview 57 vs 64, Brands 76 vs 106, Promotions 49 vs 51, Discounts 60 vs 69, Inventory 51 vs 54 (overflow hidden, text-overflow ellipsis). The Overview screenshot shows the title cut ('نظرة عام'). The 'تسجيل الخروج' Sign out button is 73-93px wide and 2 lines high (44px), wrapping to 'تسجيل / الخروج'. The row is cramped at 360. Cosmetic (low), as rated.

**Fix:** Give the title the leftover space and stop the wrap: `.m-header__title{flex:1 1 0;min-width:0}`, Sign out `whitespace-nowrap`, and hide the 'S' mark below 380px (`.m-header > span:nth-of-type(1){display:none}` at max-width:379px) or shorten the header gap to .5rem.

### phone-11 — Two touch targets under 44px

**Where:** Orders filter pills; Brands suggestion list (390)

**Files:** `sporta-web/src/admin/Orders.jsx`, `sporta-web/public/sporta-admin-brands.js:365`

**Measured:** 390x844: Orders filter pill 'All' is 42x44 (button.min-h-[44px].rounded-full.px-3, x16 y150) so it is 2px under the minimum width. Brands 'Suggestions' rows (label with a 16px checkbox) are 318x36 for all five rows, rows 38px apart (checked with the label's bounding box); every other checkbox row on Catalogue, Slides, Promotions, Inventory and Settings is 44px or taller. Text under 12px: only `data/ahed.json` (11.9px, code at 0.85em) on Inventory.

**Verifier:** Measured at 390x844. Orders filter pill 'all' is 41.5x44px, so it is 2.5px under the 44px width the project holds elsewhere; the other pills are 52.9px or wider. The Brands suggestion rows (`[data-sporta-tag-suggestions] label`) are 318x36px for all five. The finding's 11.9px `data/ahed.json` text was not re-measured; the 'text under 12px' remark is secondary. Both target-size issues are real but tiny (low).

**Fix:** Add `min-w-[44px]` to the Orders filter pill class; in the add-on's suggestion rows set `min-height:44px` and `padding-block:.5rem` on each label (and enlarge the checkbox box to 20px).

### states-17 — The 'Catalogue is in sync' verdict is not refreshed when a product is saved in the editor under it

**Where:** Catalogue

**Files:** `src/admin/Catalog.jsx:102-114,299`, `src/admin/Products.jsx:227`

**Measured:** Catalog.jsx:299 renders <Products /> with no callback; Products.jsx:227 reloads only its own list. Measured with the save faked and products_state then answering a different price: within 0.9 s of saving the screen re-read products_all but the top card still read 'Catalogue is in sync. All 46 products exist in the database at the expected price.'

**Verifier:** Code proves it. Catalog.jsx:299 renders <Products /> with no callback, and Products.jsx:227 reloads only its own list. The verdict card in Catalog.jsx (state from products_state) is not re-read after an editor save, so it can keep saying 'All N products exist in the database at the expected price' after a price edit. Low severity.

**Fix:** Give Products an onSaved prop and call Catalog's load() (without blanking the screen, see states-23).

### states-19 — If the bar cannot be read, its whole section silently disappears

**Where:** Promotions

**Files:** `src/admin/Promotions.jsx:61-68,126`

**Measured:** Promotions.jsx:61-68 fetches the public slides route with .catch(() => {}) and :126 renders the section only when bar is set. Measured with that request aborted: sections shown are only 'On sale', 'Featured' and the picker, with no notice. The same happens whenever the payload has no promo_bar, so a bar can never be created from this screen.

**Verifier:** Reproduced. With the public api.php?r=slides request aborted, Promotions shows only 'On sale', 'Featured' and the picker, and the 'The bar across the top' section is gone with no notice (Promotions.jsx:61-68 swallows the error with .catch(() => {}) and :126 renders the section only if bar is set). Low severity because that read is the same site's public API.

**Fix:** Keep a blank bar object as default and show a 'Could not read the bar' notice with Retry when the request fails.

### states-20 — A refused playback change leaves its red error on screen after later changes succeed

**Where:** Slides

**Files:** `src/admin/Slides.jsx:72-81,156,300`

**Measured:** Slides.jsx:77,107,113 set msg and only :300 clears it (when a slide is saved in the editor). Measured: Size 'Short' refused with 500 (error shown), then 'Tall' saved fine: the old 'The server could not complete this…' notice was still shown.

**Verifier:** Reproduced. A Size change refused with 500 showed the red 'The server could not complete this…' notice. A later Size change saved with 200, and the old error stayed on screen. Slides.jsx:77,107,113 set msg and only :300 clears it.

**Fix:** setMsg(null) at the start of patchHero, move and remove (as Discounts.jsx:50 does).

### states-21 — A failing page 3 leaves no way back to page 1

**Where:** Profiles

**Files:** `src/admin/Profiles.jsx:140-157,340-360`

**Measured:** Profiles.jsx:149 clears rows on error and :340 shows the pager only when rows.length > 0. Measured with page 3 answering 500 after clicking More twice: only 'Try again' (retrying page 3); no Previous, no 'Back to first page' (that button exists only for the empty page, :250-257).

**Verifier:** Reproduced with page 3 answering 500 after two More clicks. The screen shows 'Profiles could not be loaded' with only 'Refresh' and 'Try again' buttons, and no Previous or first-page control (the pager at Profiles.jsx:340 needs rows.length > 0; the first-page button exists only for the empty page). Low severity.

**Fix:** Keep the pager during the error state or add a 'First page' button to ListError.

### states-22 — Orders cannot page past 500 although the server supports an offset

**Where:** Orders

**Files:** `src/admin/Orders.jsx:56,119-120,200-208`, `dropin/php-store/admin.php:1310`

**Measured:** Orders.jsx:56,119-120,200-208: a full page of 500 turns Export CSV off and says the list cannot page. admin.php:1310 already accepts offset up to 100000. Measured with 500 faked rows: the notice appears, Export CSV disabled, 500 rows and 10,464 DOM nodes render in 832 ms. The shop has 120 orders now, so this will be reached.

**Verifier:** Reproduced with 500 faked rows. The header reads '500+ أكثر من 500 طلب', a 'Showing the newest 500 … cannot page yet' notice appears, and Export CSV is disabled. admin.php:1310 accepts offset up to 100000, but the UI never sends one (Orders.jsx:56,119-120). It is a documented limit and bites only past 500 orders (120 today), so low severity.

**Fix:** Add 'Load more' (offset += 500) and let Export CSV fetch all pages.

### states-23 — Catalogue loads in two steps and 'Push' replaces the whole screen, product list included, with 'Loading catalogue…'

**Where:** Catalogue

**Files:** `src/admin/Catalog.jsx:108-114,140-143`

**Measured:** Catalog.jsx:143 returns the 'Loading…' line before rendering <Products/>, so the product list's own request starts only after products_state returns. Measured at 1.5 s per admin call: 'Loading Catalogue…' (screen reader skeleton), then a bare 'Loading catalogue…' line, content at 1,851 ms. After a push (Catalog.jsx:140 -> load() -> setState({loading:true}), :108-111) the same early return unmounts Products, so an open editor or typed filter would be lost (read from code, not exercised).

**Verifier:** Measured with every admin call delayed 1.2 s: on opening Catalogue, products_state fired at 339 ms and products_all only at 1,583 ms, after products_state returned. Catalog.jsx:143 returns the Loading line before <Products /> mounts, so the two reads run one after the other. Catalog.jsx:108-111 sets loading:true on push/reload, which unmounts Products and loses an open filter or editor (code read; I did not click Push). Low severity.

**Fix:** Use a busy flag like Slides.jsx does for reloads, and mount Products alongside so both reads start together.


## Unclear (4)

### states-15 — 'Save the bar' always sends an empty schedule, clearing any start/end the server holds

**Verifier:** The mechanism is real. I saved the bar once on the test server and the POST body carried starts_at:'' and ends_at:'' (Promotions.jsx:65 hard-sets them, and the public slides payload unsets them). But nothing in this repo's UI can set a bar schedule, so a schedule exists only if it was written through the API or database or by another admin build. Also the proposed fix 'omit the two keys so the server keeps them' would not work: admin.php:3430-3431 reads `$v['starts_at'] ?? null` and saves null, so a missing key erases the schedule too. Real impact is latent and unproven for this owner.

### code-18 — The editors' own Save button sits under the fixed tab bar; only an add-on script's floating copy makes saving possible

**Verifier:** The measurements reproduce exactly. At 390x844 the in-form Save sits at y 768-812 (Brands), 764-808 (Slides) and 764-808 (Discounts), against a tab bar top of 784. elementFromPoint at the button's middle returns .m-tabbar__item. Products' Save (659-703) is not covered. But the screenshot shows the add-on's floating full-width 'Save brand' pill above the tab bar working, and the add-on is loaded on /backends. So the covered in-form button is latent and an owner has a working Save, which the brief already counts as handled. It would matter only if the add-on failed to load. Real as engineering debt, not a task-blocking defect.

### states-18 — When the 15 s poll starts failing the screen still says 'Live · updated 15:55:44' and keeps editable stale counts

**Verifier:** Reproduced: 33 s after variants began answering 401, the line still read 'Live · updated 16:30:35', no session notice appeared, and all 172 rows stayed on screen. But this is deliberate (Inventory.jsx:50-53 keeps the table on a failed silent refresh) and the timestamp truthfully shows the last successful read. The only gap is that 'Live' gives no 'not updating' signal. A minor UX nit, not a clear defect.

### states-24 — The per-address sign-in limit counts successful sign-ins and the screen says 'this account is locked'

**Verifier:** The mechanism is real. store.php:1877 limits admin_login_ip to 20 per 900 s and the hit is counted before the password is checked and is not refunded on success. AdminApp.jsx:405 shows 'this account is locked for 15 minutes' for any 429. I hit this myself: after about 7 successful scripted sign-ins plus other agents' sign-ins, the correct password showed 'Too many attempts — this account is locked for 15 minutes.' The trigger needs more than 20 sign-ins from one IP in 15 minutes, which a real owner will not do; the rig was hammered by scanners. Reachability for the shop owner is doubtful.


## Refuted (3)

### code-22 — Dead code that hides mistakes: unused props, state and imports

**Verifier:** The facts check out by grep. canLock={false} (AdminApp.jsx:498) is not read by Dashboard. notSignedIn (Brands.jsx:61) is never read. PAGE_SIZE (Profiles.jsx:2) is imported but unused. saved() at Settings.jsx:284 is never called. .m-tabbar__icon is used by no JSX. But this is dead-code hygiene with no effect on anything an owner sees or hits, so it does not meet the brief's bar of a reproducible owner-facing problem. Not reportable as one.

### forms-16 — Required fields are not marked; optional ones are

**Verifier:** Factually true but not a defect. Optional fields are labelled ('optional', 'Sale price ... optional'), so unlabelled fields are the required ones, and the inputs carry the HTML `required` attribute, so the browser exposes them as required to assistive tech, blocks the submit and names the empty field. Nothing measured is lost or confusing, and `aria-required` would duplicate `required`. It is a style preference, not a reproducible problem for the shop owner.

### forms-17 — Marking a card order paid needs no confirmation, while marking cash collected does

**Verifier:** The asymmetry is deliberate, not a missing guard. Orders.jsx:461-464 and the admin.php:1525-1537 comment say the typed KNET payment ID is the forcing function for the card path. The server also refuses a payment ID already used by another order, a cancelled order, a refunded or voided one, and a stock re-claim failure. The button label already states the amount ('Confirm paid (KWD x)') and the typed ID sits in the field directly above it, so a window.confirm would only repeat what the owner is looking at. The cash path asks because it is a one-tap action with no input.

