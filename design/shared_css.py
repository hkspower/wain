#!/usr/bin/env python3
"""Write the rules pages share into every page, from one place.

    python3 design/shared_css.py           # write them
    python3 design/shared_css.py --check   # exit 1 if a page says something else

There is no stylesheet file: each page carries its own <style>, so it works offline and
under a policy that loads nothing. The price was copies, and copies drift: a button
lifted under a pointer on one page only, the bar's links were two sizes, and a hairline
taken out of the tools' tab line stayed in the console's.

Two sources. BASE goes into the company page and the three app screens as it stands, and
the coming-soon page takes what it can use of it. APP is the look of the app screens
(portal, tools, console), and each gets the part its own markup can use. A page keeps its own rules after both, so what is different
on purpose is easy to see. The service pages take theirs from `index.html`: run
`service_pages.py` after this.
"""
import pathlib
import re
import sys

from css_tools import bare, cut, vocabulary

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
APPS = ("nokhatha.html", "nizam.html", "admin.html")
PAGES = ("index.html", "coming-soon.html") + APPS
OPEN = "    /* ═══════ shared by every page: written by design/shared_css.py, edit it there ═══════ */\n"
APP_OPEN = "    /* ═══════ shared by the app's screens: written by design/shared_css.py, edit it there ═══════ */\n"
CLOSE = "    /* ═══════ this page's own ═══════ */\n"

BASE = """    /* THE SCALE: text, room, edges and time. A page chooses from these and adds none */
    :root {
      /* Six sizes of text, and titles that grow with the screen. Each is a step up from
         the 12 to 24 it replaced: Arabic letters are small for their size, and a column's
         name at 12px was hard to read on a phone */
      --t-cap: 13px; --t-small: 15px; --t-body: 17px; --t-lead: 19px; --t-name: 21px; --t-head: 26px;
      /* three line spacings: 1.6 for everything (set on body), these two for what is not */
      --lh-head: 1.4;      /* a heading, a label, a button: a damma needs 1.35 at display sizes */
      --lh-text: 1.75;     /* a paragraph */
      /* The page is drawn edge to edge on an iPhone (viewport-fit=cover), so it keeps its
         own distance from the notch and the clock: --side is every page's side margin,
         --top the height of the status bar when there is one, --in the room inside a card */
      --side: max(24px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px));
      --top: env(safe-area-inset-top, 0px);
      --in: 24px;
      /* two speeds, one curve: a press answers at once, a thing that moves takes its time */
      --fast: .18s; --slow: .3s; --ease: cubic-bezier(.2, .7, .3, 1);
    }
    @media (max-width: 640px) { :root { --side: max(20px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); --in: 16px; } }
    @media (max-width: 374px) { :root { --side: max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); } }

    * { box-sizing: border-box; }
    /* Safari enlarges text when a phone is turned on its side, flashes a grey box over
       whatever is tapped, and zooms in on two quick taps: the text keeps its size, the
       flash is ours, and a pinch is what zooms */
    html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; touch-action: manipulation;
      -webkit-tap-highlight-color: color-mix(in srgb, var(--sand-vivid) 35%, transparent); }
    /* without a spacing of its own a page's words fall back on their font's: 1.87 for Cairo and
       1.17 for the code face, so a share's symbol sat five pixels above its numbers */
    body { font-size: var(--t-body); line-height: 1.6; }
    /* 800 is for titles and figures. At the size of a sentence it closes the eyes of the
       letters, so a name in a list is 700 and a label 600 */
    h1, h2 { font-weight: 800; }
    h3 { font-weight: 700; }
    h1, h2, h3 { line-height: var(--lh-head); text-wrap: balance; }
    p { text-wrap: pretty; }
    ::selection { background: var(--sand-vivid); color: var(--tint-strong); }
    [hidden] { display: none !important; }
    /* a figure, a phone number or an address in a field reads left to right and starts at the
       right like the words: a year's loss read «1,000.000-», and a phone number ended in its «+» */
    input:is([type="number"], [type="tel"], [type="email"], [inputmode], [readonly]) { unicode-bidi: plaintext; text-align: right; }

    /* One drawn icon family (design/icons.py). An icon takes the colour of the words it
       stands with and is given a size, --s; its line is 1.75px whatever that is: 42 over
       the size, on a grid of 24 */
    .ic { --s: 20; width: calc(var(--s) * 1px); height: calc(var(--s) * 1px); flex: none; fill: none; stroke: currentColor;
      stroke-width: calc(42px / var(--s)); stroke-linecap: round; stroke-linejoin: round; vertical-align: -.22em; }

    /* a button is a pill with a black edge; solid amber is the one
       thing to do. Under a pointer amber and black change places */
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; padding: 8px 24px;
      --edge: var(--text); --fill: var(--bg); color: var(--text); font-family: var(--sans); font-size: var(--t-small); font-weight: 700;
      line-height: var(--lh-head); text-decoration: none; cursor: pointer;
      transition: transform var(--fast) var(--ease), background-color var(--fast) var(--ease), border-color var(--fast) var(--ease), color var(--fast) var(--ease); }
    .btn.primary { --edge: var(--sand-vivid); --fill: var(--sand-vivid); color: var(--tint-strong); }
    @media (hover: hover) {
      .btn:hover { --fill: var(--panel-2); }
      .btn.primary:hover { --edge: var(--tint-strong); --fill: var(--tint-strong); color: var(--sand-vivid); }
    }
    /* a finger has no hover: the press itself has to answer */
    .btn:active { transform: scale(.97); }

    /* a link in the black bar. Where you are is marked by the line's own station,
       small, under the name */
    nav.site a:where(:not(.btn)) { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px;
      --edge: transparent; --fill: transparent; --ring: var(--sand-vivid); color: var(--on-bar); font-size: var(--t-body); font-weight: 600;
      line-height: var(--lh-head); text-decoration: none; white-space: nowrap; }
    nav.site a:where(:not(.btn))::after { content: ""; position: absolute; bottom: 2px; left: 50%; width: 8px; height: 8px; margin-left: -4px;
      border-radius: 50%; background: var(--sand-vivid); transform: scale(0); transition: transform var(--fast) var(--ease); }
    nav.site a[aria-current]::after { transform: scale(1); }
    @media (hover: hover) { nav.site a:where(:not(.btn)):hover { color: var(--sand-vivid); } }
    /* a button in the bar is an outline on black, unless it is the one call to action.
       The focus ring is amber there, and white round a button that is amber itself */
    header .btn { min-height: 44px; --edge: var(--on-bar-bd); --fill: transparent; --ring: var(--sand-vivid); color: var(--on-bar); white-space: nowrap; }
    header .btn.primary { --ring: var(--on-bar); }
    @media (hover: hover) {
      header .btn:hover { --edge: var(--on-bar); --fill: transparent; }
      header .btn.primary:hover { --edge: var(--on-bar); --fill: var(--on-bar); color: var(--tint-strong); }
    }
    nav.site a:focus-visible, .btn:focus-visible { outline: 3px solid var(--ring); outline-offset: 2px; }
    .brand:focus-visible { outline: 2px solid var(--sand-vivid); outline-offset: 2px; }
"""

APP = """
    body { margin: 0; min-height: 100vh; min-height: 100svh; display: flex; flex-direction: column;
      background: var(--bg); color: var(--text); font-family: var(--sans); }
    /* a link is black with the logo's amber under it: the page has no brown */
    a { color: var(--text); text-decoration: underline; text-decoration-color: var(--sand-vivid);
      text-decoration-thickness: 2px; text-underline-offset: 5px; }
    a:not(.btn):not(nav.site a):focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 8px; }
    button { font-family: var(--sans); cursor: pointer; }

    /* ── the bar and the page. --col is the width of the column, set by each screen ── */
    header { display: flex; align-items: center; gap: 8px; min-height: calc(64px + var(--top));
      padding: calc(8px + var(--top)) max(var(--side), calc((100% - var(--col)) / 2)) 8px; background: var(--tint-strong); }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; color: var(--on-bar); text-decoration: none; }
    .brand .logo { display: grid; place-items: center; flex: none; }
    .brand .logo .ic { --s: 34; stroke-width: 1.8px; }                  /* a mark, not an icon: it stands beside a title */
    .brand b, .brand h1 { display: block; margin: 0; font-size: var(--t-name); font-weight: 800; line-height: var(--lh-head); }
    .brand small { display: block; font-size: var(--t-cap); font-weight: 500; }
    nav.site { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; justify-content: flex-end; margin-inline-start: auto; }
    header .btn { padding-inline: 16px; }
    main { width: 100%; max-width: calc(var(--col) + 2 * var(--side)); margin: 0 auto; padding: 40px var(--side) 80px; flex: 1; }
    /* the bar gives up the small line first, then the room round each link */
    @media (max-width: 900px) { .brand small { display: none; } }
    @media (min-width: 641px) and (max-width: 760px) { nav.site a:where(:not(.btn)) { padding-inline: 8px; } }
    @media (max-width: 640px) {
      header { min-height: calc(60px + var(--top)); }
      header .btn { padding-inline: 12px; }
      nav.site a:where(:not(.btn)) { padding-inline: 12px; font-size: var(--t-small); }
      nav.site .wide { display: none; }          /* also in the footer */
      main { padding-top: 24px; padding-bottom: 56px; }
    }

    /* ── words ── */
    h2.title { font-size: clamp(34px, 5vw, 52px); margin: 0 0 20px; }
    /* a screen's name, in both languages */
    h2.title small { display: block; direction: ltr; text-align: right; unicode-bidi: isolate; color: var(--muted); font-size: var(--t-body); font-weight: 500; }
    h2 { font-size: var(--t-head); margin: 56px 0 16px; }
    /* a line of about seventy letters: across the whole page it was twice that */
    .note, .sub { max-width: 66ch; color: var(--muted); line-height: var(--lh-text); }
    .note { font-size: var(--t-small); margin: 8px 0 0; }
    .note + .sheet, .note + .table-wrap { margin-top: 20px; }
    .sub { font-size: var(--t-lead); margin: 0 0 24px; }
    .err, .error, .hint { color: var(--danger); font-size: var(--t-small); font-weight: 600; margin: 0; }
    @media (max-width: 640px) { h2 { margin-top: 40px; } }

    /* ── buttons that are not the main thing ── */
    .btn.danger { color: var(--danger); }
    .btn.sm { min-height: 40px; padding: 6px 16px; font-size: var(--t-cap); }
    .btn.sm:not(.primary, .on) { --edge: var(--border); }
    .btn.sm.on { --edge: var(--tint-strong); --fill: var(--tint-strong); color: var(--sand-vivid); }
    .btn .ic { --s: 18; }
    .btn:disabled { opacity: .45; cursor: not-allowed; }

    /* ── fields: white, held by a line. It turns black when you are in it, inside a ring
       of the line's own amber. The transparent outline is what forced-colours mode paints ── */
    label { display: flex; flex-direction: column; gap: 6px; font-size: var(--t-small); font-weight: 600; }
    input, select { height: 52px; padding: 8px 16px; color: var(--text); font-family: var(--sans); font-size: var(--t-body); text-overflow: ellipsis; }
    input:not([type="checkbox"]), select { --edge: var(--border-input); --fill: var(--bg);
      transition: border-color var(--fast) var(--ease), box-shadow var(--fast) var(--ease); }
    input:not([type="checkbox"]):focus, select:focus { --edge: var(--ring); box-shadow: 0 0 0 3px var(--sand-vivid); outline: 2px solid transparent; }
    input[aria-invalid="true"], select[aria-invalid="true"] { --edge: var(--danger); --ring: var(--danger); }
    ::placeholder { color: var(--code-dim); opacity: 1; }
    /* the system's own arrow sits on the field's rounded edge: this one keeps the
       field's padding */
    select { appearance: none; -webkit-appearance: none; padding-inline-end: 40px; cursor: pointer;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23111317' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 5.5l5 5 5-5'/%3E%3C/svg%3E");
      background-position: left 16px center; background-size: 15px; background-repeat: no-repeat; }
    /* two fields to a row on a phone: the words need the room more than the edges do */
    @media (max-width: 640px) {
      input, select { padding-inline: 12px; }
      select { padding-inline-end: 32px; background-position: left 12px center; }
    }
    input[type="checkbox"] { width: 20px; height: 20px; accent-color: var(--tint-strong); }
    input[type="checkbox"]:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 4px; }

    /* ═══════ a card: what belongs together, held by one clear line ═══════
       The form, a record, a table, the figures of a screen. The same corner, the same
       line and the same room inside, whatever it holds. */
    .tiles, .table-wrap, .adder, .order, .soc, .sheet, .start, .flow, .fig, .card.box { --round: 20px; }
    .order, .soc, .start, .fig, .card.box { padding: var(--in); }
    .sheet { padding: 0 var(--in); }
    .sheet > * + * { border-top: 1px solid var(--viz-grid); }

    /* figures: a cell each, the line between two of them the card's own colour */
    .tiles { display: grid; gap: 1px; --fill: var(--viz-grid); overflow: hidden; }
    .tile { min-width: 0; }
    .tiles .tile { padding: 16px var(--in); background: var(--bg); }
    /* A SIGNED FIGURE IS AN LTR RUN. Measured in the browser: «+0.000» in an
       RTL paragraph paints as «0.000+» — the leading + is a bidi-neutral
       character and jumps to the other end of the number. */
    .tile .n { font-size: clamp(24px, 6vw, 36px); font-weight: 800; line-height: var(--lh-head); font-variant-numeric: tabular-nums;
      white-space: nowrap; direction: ltr; text-align: right; }
    .tile .l { color: var(--muted); font-size: var(--t-small); font-weight: 500; }
    /* «-1.1%» painted as «1.1%-»: a line with no letters in it takes its own direction */
    .tile .sub { max-width: none; margin: 0; font-size: var(--t-cap); line-height: var(--lh-text); unicode-bidi: plaintext; text-align: right; }
    .pos { color: var(--good); } .neg { color: var(--danger); }

    /* tables: a header on grey, and the same room at both ends as any card */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: var(--t-small); min-width: 700px; }
    th, td { padding: 16px 12px; text-align: right; border-bottom: 1px solid var(--viz-grid); font-variant-numeric: tabular-nums; }
    th:first-child, td:first-child { padding-inline-start: var(--in); }
    th:last-child, td:last-child { padding-inline-end: var(--in); }
    /* a figure has no direction of its own: without this «-119.000» paints as «119.000-» */
    td { unicode-bidi: plaintext; }
    th { padding-block: 12px; background: var(--panel-2); color: var(--muted); font-size: var(--t-cap); font-weight: 600; white-space: nowrap; }
    tr:last-child td { border-bottom: 0; }
    .empty { padding: 32px var(--in); text-align: center; color: var(--muted); font-size: var(--t-small); }

    /* on a phone or a tablet a row is a card of its own, two to a line where they fit, and
       every column stays on screen: at 800px a share's own buttons were out of sight. The
       two variables keep the desktop's row from drawing a box round itself */
    .cards tr { --round: 20px; --line: 0px; --fill: transparent; }
    @media screen and (max-width: 900px) {
      .table-wrap.cards { --round: 0; --line: 0px; overflow: visible; }
      .cards table { display: block; min-width: 0; }
      .cards thead { display: none; }
      .cards tbody { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); gap: 12px; }
      .cards tr { --line: 1.5px; --fill: var(--bg); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: var(--in); }
      .cards td, .cards td:first-child, .cards td:last-child { display: block; border: 0; padding: 0; overflow-wrap: anywhere; }
      .cards td::before { content: attr(data-label); display: block; font-family: var(--sans); font-size: var(--t-cap); font-weight: 500; color: var(--muted); }
      .cards td:not([data-label])::before { content: none; }
      .cards .empty { border: 1.5px dashed var(--border); border-radius: 20px; }
    }

    /* ── what the page says back ── */
    .check, .banner, .demo-banner { --round: 14px; padding: 12px 16px; font-size: var(--t-small); line-height: var(--lh-text); }
    .check.ok { --edge: var(--good); color: var(--good); }
    .check.bad { --edge: var(--danger); color: var(--danger); }
    .banner, .demo-banner { display: flex; gap: 12px; align-items: flex-start; --line: 2px; --edge: var(--sand-vivid); }
    .banner .ic, .demo-banner .ic, .offline-banner .ic { --s: 18; margin-top: 4px; }
    .status, .pill, .plan-badge { --round: 999px; padding: 4px 12px; font-size: var(--t-cap); font-weight: 700; }
    #toast { position: fixed; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); left: 50%; z-index: 80; width: max-content; max-width: calc(100% - 2 * var(--side));
      transform: translateX(-50%) translateY(16px); --round: 24px; background: var(--tint-strong); color: var(--on-bar);
      padding: 12px 24px; font-size: var(--t-small); font-weight: 600; opacity: 0; pointer-events: none;
      transition: opacity var(--fast) var(--ease), transform var(--fast) var(--ease); }
    #toast.on { opacity: 1; transform: translateX(-50%) translateY(0); }

    footer { margin-top: auto; text-align: center; color: var(--muted); font-size: var(--t-small); line-height: var(--lh-text); background: var(--panel-2); }
    footer .foot { padding: 32px var(--side) calc(40px + env(safe-area-inset-bottom, 0px)); }
    /* WCAG 2.2 target size: a 12px-tall link is below the 24px floor */
    footer a { display: inline-block; padding: 6px 4px; }
    footer p { display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 0 20px; margin: 0; }   /* a piece wraps whole */

    /* ═══════ the tabs are the line itself ═══════
       Five stations in a row, the one you are at filled. The line is one piece, from
       the middle of the first tab to the middle of the last: drawn a piece to a tab,
       every joint showed on a screen that is not exactly 1x, 2x or 3x.
         --half  half a tab, as a share of the row: change it with the number of tabs */
    nav.tabs { --y: 24px; --half: .1; --pad: max(var(--side), calc((100% - var(--col)) / 2)); position: relative; display: flex; overflow-x: auto;
      padding: 0 var(--pad); background: var(--bg); border-bottom: 1px solid var(--viz-grid); }
    nav.tabs::before { content: ""; position: absolute; top: calc(var(--y) - 3px); height: 6px; background: var(--sand-vivid);
      inset-inline: calc(var(--pad) + (100% - 2 * var(--pad)) * var(--half)); }
    nav.tabs button { position: relative; flex: 1; min-width: 0; min-height: 76px; padding: 42px 4px 8px;
      background: transparent; border: 0; color: var(--muted); font-size: var(--t-small); font-weight: 500; line-height: var(--lh-head); white-space: nowrap; }
    nav.tabs button::before { content: ""; position: absolute; top: var(--y); left: 50%; box-sizing: border-box; width: 18px; height: 18px;
      transform: translate(-50%, -50%); border-radius: 50%; border: 4px solid var(--text); background: var(--bg); }
    nav.tabs button.on { color: var(--text); font-weight: 700; }
    nav.tabs button.on::before { width: 24px; height: 24px; background: var(--text); transition: all 0s var(--slow) var(--ease); }
    /* the black station rides the line to the tab that was pressed; that tab's own
       ring turns black only once it has arrived */
    nav.tabs:has(.on)::after { content: ""; position: absolute; top: var(--y); inset-inline-start: calc(var(--pad) + (100% - 2 * var(--pad)) * var(--at, var(--half))); width: 24px; height: 24px;
      margin: -12px; border-radius: 50%; background: var(--text); pointer-events: none; transition: inset-inline-start var(--slow) var(--ease); }
    nav.tabs button:focus-visible { outline: 3px solid var(--text); outline-offset: -4px; border-radius: 14px; }
    @media (hover: hover) { nav.tabs button:not(.on):hover::before { background: var(--sand-vivid); } }
    /* the line moves to the bottom of a phone, within thumb reach. Its names are 12px, a
       size of their own: five to a row, as in any app's bar */
    @media (max-width: 640px) {
      nav.tabs { --y: 20px; --pad: clamp(8px, 12.5vw - 32px, 16px); position: fixed; bottom: 0; inset-inline: 0; z-index: 30; overflow: visible;
        padding-bottom: env(safe-area-inset-bottom, 0px); border-bottom: 0; border-top: 1px solid var(--viz-grid); }
      nav.tabs button { min-height: 64px; padding: 36px 0 8px; font-size: 12px; }
      body:has(nav.tabs) main { padding-bottom: calc(112px + env(safe-area-inset-bottom, 0px)); }
      body:has(nav.tabs) footer { padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px)); }
      body:has(nav.tabs) #toast { bottom: calc(80px + env(safe-area-inset-bottom, 0px)); }
    }
    /* header and tabs travel together, so the tab strip needs no magic offset */
    .topbar { position: sticky; top: 0; z-index: 20; }
    /* on a phone only the bottom bar is fixed: the header leaves with the page and
       its height goes to the records */
    @media (max-width: 640px) { .topbar { position: static; } }
    /* a phone on its side is 390px tall: the header leaves and the tabs stay */
    @media (min-width: 641px) and (max-height: 500px) { .topbar { top: calc(-64px - var(--top)); } }
    .tab { display: none; } .tab.on { display: block; }

    /* ═══════ the route: the company page's line, on the product's screens ═══════
       A leg is a stretch of the line down one side of its section; a stop is a
       ring on it; the last leg runs into the button that finishes the job.
         --x     from the side of the column to the middle of the line
         --rail  from the side of the column to the words beside it */
    body { --x: 22px; --rail: 72px; }
    .leg { display: flow-root; position: relative; isolation: isolate; padding-inline-start: var(--rail); }
    .leg::before { content: ""; position: absolute; z-index: -1; top: 0; bottom: 0; width: 8px;
      inset-inline-start: calc(var(--x) - 4px); border-radius: 4px; background: var(--sand-vivid); }
    .leg.last::before { bottom: 30px; }
    .stop { position: relative; }
    .stop::before { content: ""; position: absolute; top: var(--at, 50%); inset-inline-start: calc(var(--x) - var(--rail) - 11px);
      box-sizing: border-box; width: 22px; height: 22px; margin-top: -11px; border-radius: 50%;
      border: 4px solid var(--text); background: var(--bg); transition: background var(--fast) var(--ease); }
    @media (hover: hover) { a.stop:hover::before { background: var(--sand-vivid); } }
    .btn.end { display: flex; min-height: 64px; font-size: var(--t-lead); margin-top: 24px; margin-inline-start: calc(-1 * var(--rail));
      width: calc(100% + var(--rail)); }
    .btn.end .ic { --s: 22; }
    @media (max-width: 640px) { body { --rail: 48px; } }

    /* a visitor who asks the device for less motion gets none of it */
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
    }
"""


def block(name, page):
    """What stands between the markers on this page."""
    own = page[:page.index(OPEN)] + page[page.index(CLOSE):]       # its markup and script, not this block
    if name == "coming-soon.html":
        return cut(bare(BASE), *vocabulary(own)) + "\n"
    if name not in APPS:
        return BASE
    return BASE + "\n" + APP_OPEN + cut(bare(APP), *vocabulary(own)) + "\n"


def main():
    stale = []
    for name in PAGES:
        f = SITE / name
        t = f.read_text(encoding="utf-8")
        assert t.count(OPEN) == 1 and t.count(CLOSE) == 1, f"{name}: the block's two markers are not there"
        want = block(name, t)
        a, b = t.index(OPEN) + len(OPEN), t.index(CLOSE)
        if re.sub(r"\s+$", "", t[a:b]) != want.rstrip():
            stale.append(name)
            if "--check" not in sys.argv:
                f.write_text(t[:a] + want + "\n" + t[b:], encoding="utf-8")
    if "--check" in sys.argv:
        print("differs from design/shared_css.py: " + ", ".join(stale) if stale else "the shared rules are current")
        return 1 if stale else 0
    print("shared rules written" + (f" to {', '.join(stale)}" if stale else " — nothing changed"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
