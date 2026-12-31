# Almuhallab Code — المهلب كود

The website of **Almuhallab Code**, a software company in Kuwait, plus the
systems it runs. An **HTML5 Progressive Web App** with no build step and no
dependencies: open it in a browser, or install النوخذة to a phone's home screen
and run it offline.

The root of the site is the **company**. **النوخذة** is a product
inside it, entered at `/nokhatha` — not the front door.

## Site map

| File | Page |
|------|------|
| `index.html` | **Almuhallab Code** — the company site: the seven services, the company's own four businesses, how we work, contact |
| `تصميم-مواقع/`, `تطبيقات-الجوال/`, `موظف-ذكاء-اصطناعي/`, `تصميم-شعار/` | a page for each of four services, in Arabic and English (`design/service_pages.py`) |
| `nokhatha.html` | **النوخذة portal** — landing, registration, login, dashboard, what it includes |
| `nizam.html` | **النظام الموحد** — one page, five tabs: المركز المالي · صافي · التوصيل · الميزانية · التواصل |
| `safi.html`, `xbrl.html`, `delivery.html` | redirects to the matching tab (keeps old links working) |
| `admin.html` | **Admin console** — customers, operations, finance, settings |
| `404.html` | not-found page that leads to the company page |
| `manifest.webmanifest`, `sw.js`, `icon.svg`, `logo.svg`, `favicon.svg` | PWA app manifest, offline service worker, ⚓ النوخذة icon, the Almuhallab Code company mark (the `>_` prompt from the owner's logo), and its tab icon (the owner's «AC») |
| `SECURITY.md` | security measures and their limits |

## النوخذة — the portal (`/nokhatha`)

Arabic-first (RTL) and presented as **one system**:

- **Registration & login** — PBKDF2-hashed passwords (Web Crypto), login
  throttling, 24-hour sessions (see `SECURITY.md`)
- **Dashboard** with stats and one-click access to every service unit
- **Free** — one plan, every unit open to every registered account. No price, no
  payment, nothing to upgrade to

## One system, not three

The three service units used to be three separate pages with three separate
data stores and nothing flowing between them — the revenue you typed into XBRL
had no relationship to the orders you had actually delivered. They are now tabs of
`nizam.html` over **one shared data core**, so the numbers are derived rather
than retyped:

| Source | Feeds |
|--------|-------|
| صافي — portfolio market value | XBRL **non-current assets** |
| التوصيل — the delivered orders of the filing's own year | XBRL **revenue** |

The **المركز المالي** tab states that linkage on screen and shows the combined
position (portfolio value, portfolio P/L, delivery revenue, orders in progress,
total resources). In the XBRL tab, **املأ من سجلاتي** pulls both figures in and
marks the fields as derived; editing a field clears the marker, so the
derivation is a starting point and never a cage, and «تراجع» takes back those
two lines alone.

Storage keys are unchanged (`nokhatha-safi-v1`, `nokhatha-delivery-orders-v1`,
`nokhatha-delivery-couriers-v1`, `nokhatha-xbrl-reports-v1`), so existing data
and the admin console keep working.

## The service units

- **صافي — SAFI**: add holdings (ticker, quantity, average cost and current
  price in fils), see market value and profit/loss per stock and for the whole
  portfolio in KWD, export the statement as CSV or print it.
- **XBRL — الميزانية السنوية**: the annual balance-sheet filing for companies in
  Kuwait, aligned with the Ministry of Commerce and Industry's electronic
  filing framework (IFRS). Line items go in (cash, receivables, inventory,
  PP&E, borrowings, end-of-service provision, capital, reserves…); every
  subtotal is computed, never typed. An audit pass then reports **errors**
  (unbalanced sheet, zero capital, negative equity — these block filing),
  **legal warnings** (accumulated losses at half the capital, quarterly period
  for an annual filing, liquidity), and **suggestions with the amount worked
  out** (statutory-reserve transfer, end-of-service provision, zakat for closed
  shareholding companies, labour-support tax + KFAS for listed ones). A clean
  sheet generates an IFRS-tagged XBRL instance identified by the commercial
  registration number. Final submission goes through the Ministry's portal.
  **Not yet tried there:** the file passes a validator's XBRL 2.1 rules (Arelle)
  and names the 2024 IFRS taxonomy, whose own schema could not be fetched where
  this was checked. Put one file through the portal before a real filing
  depends on it.
- **التوصيل — Delivery**: create orders with auto IDs (`ORD-0001`), advance
  them through جديد → قيد التحضير → في الطريق → تم التسليم (or cancel),
  manage couriers, filter by status, and track delivered revenue.

## Admin console

`admin.html` is the operator view, behind its own PBKDF2 passphrase (separate
from customer accounts, closed after 30 minutes without a press, 5-try lockout):

- **Overview** — six KPIs and the charts: signups over eight weeks, the order
  pipeline, and portfolio profit/loss
- **Customers** — search, filter by status, sort any column, suspend or
  activate, delete, and bulk actions. A suspended account is
  refused at the portal login, so the action has real effect
- **Operations** — every order with filters, plus per-courier performance
- **Finance** — portfolio aggregate with charts, and the XBRL filing history
- **Settings** — full JSON backup export and import (النوخذة's own backup too), a
  guarded wipe, passphrase change, and an audit log of every admin action

Charts are inline SVG with a hover layer — no chart library, so the strict CSP
holds. Colour follows the encoding: ordinal ramps where order carries meaning
(pipeline stages) and a diverging pair for profit/loss, where the
sign is shown by bar direction and a signed label as well as hue.

## Install as an app

The site is a full PWA: an app manifest, an ⚓ icon, home-screen shortcuts
straight to صافي / XBRL / التوصيل, and a service worker that precaches every
page so the whole system **works with no internet**. A page is asked of the
network first, so what was just published is what is seen; if nothing answers
for three seconds, or there is no connection, the copy on the device is shown.
A **تثبيت التطبيق** button appears on the dashboard when the browser offers
installation, and a banner shows when you go offline. The app's own pages are
النوخذة's two (`"scope": "./n"`): a link to the company site opens outside it.

On a phone: open the site → **Add to Home Screen**.

## Run it locally

Service workers require HTTP(S), so serve the folder:

```bash
npx serve almuhallab
```

Opening files directly (`file://`) works for everything except offline install.

## Publish it live

The live site is this folder on the owner's own Apache server. It is published only on the
owner's word: the files that changed go up, each is checked by its hash, and the live
addresses are asked afterwards. Any static host can serve the folder as it is; one that does
not read `.htaccess` loses the headers and the short addresses (`SECURITY.md`).

## Typography

Everything is set in **Alexandria** (SIL OFL), bundled in `fonts/` rather
than fetched from a CDN — the strict CSP forbids external origins, and a
self-hosted face renders identically everywhere instead of depending on what the
visitor's OS happens to have installed.

- Two variable files, one of Arabic letters and one of English letters and figures, every
  weight from 400 to 800 in each: 45 KB in all.
- `font-display: swap`, both preloaded, and both precached by the service worker.
- The CSP carries `font-src 'self'`; without it the browser silently refuses to
  paint a self-hosted font.

## Found and shared

- `robots.txt`, `sitemap.xml` and `llms.txt` are generated by
  `design/seo_files.py` from one source of truth — the indexable list is
  asserted against the `noindex` tags actually in the files, and `<lastmod>`
  is each page's real last-commit date. Re-run it after adding a page;
  `--check` (which the suite runs) fails if the committed files are stale.
- Canonical URLs, Open Graph and Twitter cards on all seven public pages, so a
  link pasted into واتساب — the company's main channel — renders a real card
  instead of a bare URL.
- `og.png` (1200×630) is generated by `design/og_image.py` as a centre crop of
  `banner.png`, the owner's logo. Re-run it if that file is ever replaced.
- JSON-LD: Organization and WebSite on the company page, and the النوخذة
  SoftwareApplication at 0 KWD on its own page. Only facts stated on the page
  each is on — no founding date, no head count, no invented ratings.

## Tests

```bash
python3 design/test_suite.py     # exits non-zero on failure
```

Covers the **pinned Almuhallab identity** (the owner's logo file byte for byte,
the `>_` mark, the amber ink values, white surfaces, the black bar, and the real contact
channels — these are final and the suite fails on any drift), the company/product
split (the root is the company site and carries no
account UI), token consistency and contrast, SAFI/XBRL/delivery
arithmetic against hand-computed expectations, the cross-module derivation
(portfolio value → non-current assets, delivered orders → revenue), XBRL well-formedness and fact
values, authentication (hashing, lockout, suspension, session expiry), XSS and
CSV/XML injection, resilience to tampered `localStorage`, service-worker
precaching and genuine offline loading, layout overflow at three widths, and the mobile shell: the system's bottom
tab bar, iOS-safe 16px inputs, and 44px touch targets.

## HTTP/3

HTTP/3 (QUIC over UDP/443) is negotiated by the **server** — the pages
themselves are protocol-agnostic and need no change to be served over it. What
this repo provides:

- `.htaccess` sets `Alt-Svc: h3=":443"` so clients that arrive over HTTP/1.1 or
  HTTP/2 learn the origin is also reachable over HTTP/3. **Only keep it if the
  host really speaks h3** — advertising it otherwise makes browsers wait on a
  QUIC handshake that has to time out first.
- `design/check-http3.sh` reports what your domain actually negotiates, whether
  h3 is advertised, and whether UDP/443 is reachable at all. Run it from your
  own machine: `bash design/check-http3.sh`
- `design/http3/Caddyfile` and `design/http3/nginx-http3.conf` are complete
  server configs for a machine you control.

Turning it on, easiest first:

| Host | How |
|------|-----|
| **Cloudflare** (free, in front of any host) | Speed → Optimization → enable HTTP/3 (with QUIC) |
| **Hostinger** (LiteSpeed) | hPanel → Advanced → enable QUIC / HTTP/3 |
| **Own server** | use the Caddy or nginx config in `design/http3/` |

The site already meets HTTP/3's prerequisites: HTTPS is forced, HSTS is set, and
the service worker precaches every page, so after the first visit the transport
matters little anyway.

## ⚠️ Status — what's real and what isn't

Everything above works today, entirely in the browser. Accounts, portfolios,
reports, and orders are stored in each visitor's own browser: there is **no shared
database**, and النوخذة is free, so there is no payment either. Records kept in one browser are
not in another, which is why the tools offer a backup to download and restore. Records shared
between devices or people would need a server with its own accounts; `docs/API.md` lists the
calls (`window.Nokhatha`) such a server would stand behind.
