#!/usr/bin/env python3
"""Write the rules pages share into every page, from one place.

    python3 design/shared_css.py           # write them
    python3 design/shared_css.py --check   # exit 1 if a page says something else

There is no stylesheet file: each page carries its own <style>, so it works offline and
under a policy that loads nothing. The price was copies, and copies drift: a button
lifted under a pointer on one page only, the bar's links were two sizes, and a hairline
taken out of the tools' tab line stayed in the console's.

Three sources. BASE goes into the company page and the three app screens as it stands, and
the coming-soon page takes what it can use of it. DROP is what folds, on the company page and
wherever an app screen has it. APP is the look of the app screens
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

BASE = """    /* One family, Alexandria, for Arabic and English (the owner's choice from four, 2026-12-23).
       Every weight comes out of two files: the Arabic letters, and the English ones with the
       figures. A letter is drawn by the face whose range holds it. */
    @font-face { font-family: "Alexandria"; font-weight: 400 800; font-display: swap; src: url("fonts/alexandria-arabic.woff2") format("woff2");
      unicode-range: U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+102E0-102FB, U+10E60-10E7E, U+10EC2-10EC7, U+10EC9-10EEE, U+10EF0-10EFF, U+1EE00-1EE03, U+1EE05-1EE1F, U+1EE21-1EE22, U+1EE24, U+1EE27, U+1EE29-1EE32, U+1EE34-1EE37, U+1EE39, U+1EE3B, U+1EE42, U+1EE47, U+1EE49, U+1EE4B, U+1EE4D-1EE4F, U+1EE51-1EE52, U+1EE54, U+1EE57, U+1EE59, U+1EE5B, U+1EE5D, U+1EE5F, U+1EE61-1EE62, U+1EE64, U+1EE67-1EE6A, U+1EE6C-1EE72, U+1EE74-1EE77, U+1EE79-1EE7C, U+1EE7E, U+1EE80-1EE89, U+1EE8B-1EE9B, U+1EEA1-1EEA3, U+1EEA5-1EEA9, U+1EEAB-1EEBB, U+1EEF0-1EEF1; }
    @font-face { font-family: "Alexandria"; font-weight: 400 800; font-display: swap; src: url("fonts/alexandria-latin.woff2") format("woff2");
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
    /* THE SCALE: text, room, edges and time. A page chooses from these and adds none */
    :root {
      /* Six sizes of text, and one for the name of a section or a screen, the same on every
         page: a page's own first words are larger, a name in a card smaller. Alexandria's
         Arabic letters are a seventh taller than most faces' at the same size, so 16px here
         is what 18 was */
      --t-cap: 13px; --t-small: 14px; --t-body: 16px; --t-lead: 18px; --t-name: 20px; --t-head: 24px;
      --t-title: clamp(30px, calc(25px + 1.2vw), 40px);
      /* three line spacings: 1.6 for everything (set on body), these two for what is not */
      --lh-head: 1.5;      /* a heading, a label, a button: the letters are tall, and a line's dots hang to the next */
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
    @media (max-width: 640px) { :root { --side: max(20px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); --in: 20px; } }
    @media (max-width: 374px) { :root { --side: max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); --in: 16px; } }

    * { box-sizing: border-box; }
    /* Safari enlarges text when a phone is turned on its side, flashes a grey box over
       whatever is tapped, and zooms in on two quick taps: the text keeps its size, the
       flash is ours, and a pinch is what zooms */
    html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; touch-action: manipulation;
      -webkit-tap-highlight-color: color-mix(in srgb, var(--sand-vivid) 35%, transparent); }
    /* without a spacing of its own a page's words fall back on their font's, and the code
       face's is another: a share's symbol sat five pixels above its numbers */
    body { font-size: var(--t-body); line-height: 1.6; }
    /* 800 is for titles and figures. At the size of a sentence it closes the eyes of the
       letters, so a name in a list is 700 and a label 600 */
    h1, h2 { font-weight: 800; }
    h3 { font-weight: 700; }
    h1, h2, h3 { text-wrap: balance; }
    h2, h3 { line-height: var(--lh-head); }      /* and 1.6 for an h1: at its size the dots of a final ي stood on the word under them */
    p { text-wrap: pretty; }
    ::selection { background: var(--sand-vivid); color: var(--tint-strong); }
    [hidden] { display: none !important; }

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

    /* a link in the black bar. Where you are is marked by the underscore of the logo's
       prompt, under the name */
    nav.site a:where(:not(.btn)) { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px;
      --edge: transparent; --fill: transparent; --ring: var(--sand-vivid); color: var(--on-bar); font-size: var(--t-body); font-weight: 600;
      line-height: var(--lh-head); text-decoration: none; white-space: nowrap; }
    nav.site a:where(:not(.btn))::after { content: ""; position: absolute; bottom: 4px; left: calc(50% - 10px); width: 20px; height: 3px;
      background: var(--sand-vivid); transform: scaleX(0); transition: transform var(--fast) var(--ease); }
    nav.site a[aria-current]::after { transform: scaleX(1); }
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

DROP = """
    /* ═══════ what drops open ═══════
       The owner's request, 2026-12-22 («make layout drop page»): a page is short, and what is
       not needed at once waits folded under its own name. A native <details>: it opens by
       keyboard and with the script blocked. Each opens on its own: were another to close
       for it, the page would move under the finger. It opens at a pace the eye can follow,
       and at once in a browser that cannot animate to a natural height */
    html { interpolate-size: allow-keywords; }
    .drop summary { display: flex; align-items: center; gap: 12px; cursor: pointer; list-style: none; }
    .drop summary::-webkit-details-marker { display: none; }
    .drop summary:focus-visible { outline: 3px solid var(--text); outline-offset: 0; border-radius: 8px; }
    .drop::details-content { height: 0; overflow: clip; transition: height var(--slow) var(--ease), content-visibility var(--slow) allow-discrete; }
    .drop[open]::details-content { height: auto; }
    .drop .chev { --s: 18; color: var(--muted); transform: rotate(-90deg); transition: transform var(--fast) var(--ease); }
    .drop[open] .chev { transform: rotate(90deg); }
    @media (prefers-reduced-motion: reduce) { .drop::details-content { transition: none; } }     /* alone: a browser that does not know it drops the rule it is in */
    /* a card of questions: a row each, the answer under it */
    .drops { padding: 0 var(--in); }
    .drops .drop + .drop { border-top: 1px solid var(--viz-grid); }
    .drops summary { min-height: 68px; padding: 12px 0; }
    .drops h3 { flex: 1; margin: 0; font-size: var(--t-lead); }
    .drops .body { padding-bottom: 24px; }
    .drops .body > p { margin: 0; max-width: 64ch; color: var(--muted); line-height: var(--lh-text); }
    /* on a wide screen the section's name stands beside its rows, and stays */
    @media (min-width: 900px) {
      .asked { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); column-gap: 12px; align-items: start; }
      .asked > .drops { grid-column: span 3; }
      .asked > :first-child { grid-column: span 2; position: sticky; top: calc(102px + var(--top)); padding-inline-end: 32px; }
    }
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
    h2.title { font-size: var(--t-title); margin: 0 0 20px; }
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

    /* ── fields: white, held by an edge. It turns black when you are in it, inside a ring
       of the logo's amber. The transparent outline is what forced-colours mode paints ── */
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
    /* a figure, a phone number or an address in a field reads left to right and starts at the
       right like the words: a year's loss read «1,000.000-», and a phone number ended in its «+» */
    input:is([type="number"], [type="tel"], [type="email"], [inputmode], [readonly]) { unicode-bidi: plaintext; text-align: right; }
    input[type="checkbox"] { width: 20px; height: 20px; accent-color: var(--tint-strong); }
    input[type="checkbox"]:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 4px; }

    /* ═══════ a card: what belongs together, held by one clear edge ═══════
       The form, a record, a table, the figures of a screen. The same corner, the same
       edge and the same room inside, whatever it holds. */
    .tiles, .table-wrap, .adder, .order, .soc, .sheet, .rows, .start, .flow, .fig, .card.box { --round: 20px; }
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
    .tile .n { font-size: clamp(24px, 6vw, 36px); font-weight: 800; line-height: var(--lh-head);
      white-space: nowrap; direction: ltr; text-align: right; }
    .tile .l { color: var(--muted); font-size: var(--t-small); font-weight: 500; }
    /* «-1.1%» painted as «1.1%-»: a line with no letters in it takes its own direction */
    .tile .sub { max-width: none; margin: 0; font-size: var(--t-cap); line-height: var(--lh-text); unicode-bidi: plaintext; text-align: right; }
    .pos { color: var(--good); } .neg { color: var(--danger); }

    /* tables: a header on grey, and the same room at both ends as any card */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: var(--t-small); min-width: 700px; }
    /* figures of one width stand in columns. Alexandria's are wide that way, so only here */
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
      .cards td { font-variant-numeric: normal; }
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

    /* whose system this is, and the way back, on the page's own two edges. A tool on a phone
       ends at its tabs like any app: the way back is in its menu */
    footer { margin-top: auto; color: var(--muted); font-size: var(--t-small); background: var(--panel-2); }
    footer .foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 24px; max-width: calc(var(--col) + 2 * var(--side)); margin: 0 auto;
      padding: 12px var(--side) calc(12px + env(safe-area-inset-bottom, 0px)); }
    footer p { flex: 1 1 auto; margin: 0; }
    footer nav { display: flex; flex-wrap: wrap; gap: 0 20px; }
    footer a { display: inline-flex; align-items: center; min-height: 44px; }

    /* ═══════ the tabs ═══════
       A pill each, the open one black with its icon in amber. On a phone they are the bar
       at the foot of the screen, an icon over a name, within thumb reach. The names are
       12px there, a size of their own: five to a row, as in any app's bar */
    nav.tabs { display: flex; gap: 4px; overflow-x: auto; padding: 8px max(var(--side), calc((100% - var(--col)) / 2)); background: var(--bg); border-bottom: 1px solid var(--viz-grid); }
    nav.tabs button { --round: 999px; --edge: transparent; --fill: transparent; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 8px 20px;
      color: var(--muted); font-size: var(--t-small); font-weight: 600; line-height: var(--lh-head); white-space: nowrap; }
    nav.tabs button.on { --edge: var(--tint-strong); --fill: var(--tint-strong); color: var(--on-bar); font-weight: 700; }
    nav.tabs button.on .ic { color: var(--sand-vivid); }
    nav.tabs button:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
    @media (hover: hover) { nav.tabs button:not(.on):hover { --fill: var(--panel-2); color: var(--text); } }
    @media (max-width: 760px) { nav.tabs button { padding-inline: 12px; } }
    /* the plus: from any screen, a new record in two presses. Only a phone has it */
    .plus { display: none; }
    @media (max-width: 640px) {
      nav.tabs { position: fixed; bottom: 0; inset-inline: 0; z-index: 30; gap: 0; overflow: visible; padding: 4px 4px calc(4px + env(safe-area-inset-bottom, 0px));
        border-bottom: 0; border-top: 1px solid var(--border); -webkit-tap-highlight-color: transparent; }
      nav.tabs button { --round: 14px; flex: 1 1 0; min-width: 0; flex-direction: column; gap: 2px; min-height: 56px; padding: 6px 0; font-size: 12px; }
      nav.tabs button.on { --edge: transparent; --fill: transparent; color: var(--text); font-weight: 800; }
      nav.tabs button.on .ic { color: inherit; }
      nav.tabs .ic { --s: 24; }
      nav.tabs .wide { display: none; }           /* a name's second word, and the tab the menu holds */
      .plus { display: block; flex: 1 1 0; min-width: 0; }
      .plus summary { position: relative; display: grid; place-items: center; width: 64px; height: 64px; margin: -24px auto 0; border: 4px solid var(--bg); --round: 50%;
        background: var(--sand-vivid); color: var(--tint-strong); cursor: pointer; list-style: none; }
      .plus summary::-webkit-details-marker { display: none; }
      .plus summary:focus-visible { outline: 3px solid var(--text); outline-offset: -1px; }
      .plus summary .ic { --s: 28; transition: transform var(--fast) var(--ease); }
      .plus[open] summary .ic { transform: rotate(45deg); }
      .plus[open]::before { content: ""; position: fixed; inset: 0; background: rgba(0, 0, 0, .5); }
      .plus .sheet { position: absolute; inset-inline: var(--side); bottom: calc(100% + 40px); }
      .plus .sheet a { display: flex; align-items: center; gap: 12px; min-height: 72px; font-size: var(--t-lead); font-weight: 700; text-decoration: none; }
      body:has(nav.tabs) main { padding-bottom: calc(112px + env(safe-area-inset-bottom, 0px)); }
      body:has(nav.tabs) footer { display: none; }
      body:has(nav.tabs) #toast { bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }
    }
    /* the rest of a phone's links, behind one button in the bar */
    .menu { display: none; }
    @media (max-width: 640px) {
      header:has(.menu) { position: relative; z-index: 40; -webkit-tap-highlight-color: transparent; }
      header:has(.menu) nav.site { display: none; }
      .menu { display: block; margin-inline-start: auto; }
      .menu summary { display: flex; align-items: center; justify-content: flex-end; width: 44px; height: 44px; color: var(--on-bar); cursor: pointer; list-style: none; border-radius: 8px; }
      .menu summary::-webkit-details-marker { display: none; }
      .menu summary .ic { --s: 28; stroke-width: 2px; margin-inline-end: -4px; }
      .menu .shut, .menu[open] .open { display: none; }
      .menu[open] .shut { display: block; }
      .menu nav { position: absolute; top: 100%; inset-inline: 0; padding: 0 var(--side) 12px; background: var(--tint-strong); }
      .menu a { display: flex; align-items: center; min-height: 60px; color: var(--on-bar); font-size: var(--t-name); font-weight: 700; text-decoration: none; border-top: 1px solid var(--ord-4); }
      .menu a:focus-visible, .menu summary:focus-visible { outline: 2px solid var(--sand-vivid); outline-offset: -2px; }
    }
    /* header and tabs travel together, so the tab strip needs no magic offset */
    .topbar { position: sticky; top: 0; z-index: 20; }
    /* on a phone only the bottom bar is fixed: the header leaves with the page and its
       height goes to the records */
    @media (max-width: 640px) { .topbar { position: static; } }
    /* a phone on its side is 390px tall: the header leaves and the tabs stay */
    @media (min-width: 641px) and (max-height: 500px) { .topbar { top: calc(-64px - var(--top)); } }
    .tab { display: none; } .tab.on { display: block; }

    /* ═══════ the black card: the one figure a screen is for ═══════
       Every tool opens on it, as the company page opens on the order. What the figure is
       made of stands under it, a line each; on a wide screen, beside it. A gain or a loss
       says so by its sign here: the green and the red are for white */
    .sum { --round: 28px; --edge: var(--tint-strong); --fill: var(--tint-strong); container-type: inline-size; padding: 20px var(--in) 8px; color: var(--on-bar); text-decoration: none; }
    .sum .l { margin: 0; color: var(--on-bar-bd); font-size: var(--t-small); font-weight: 500; }
    /* as large as its figures allow: --n is how many there are, so a million fits too */
    .sum .big { font-size: clamp(34px, 10vw, 52px); font-size: clamp(24px, calc(160cqi / var(--n, 9)), 60px); font-weight: 800; line-height: var(--lh-head); direction: ltr; text-align: right; white-space: nowrap; }
    .sum dl { margin: 8px 0 0; }
    .sum dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding: 12px 0; border-top: 1px solid var(--ord-4); }
    /* «−36.000» reads from its minus, and «1 من 5» from its first word: each its own way */
    .sum dd { margin: 0; font-weight: 700; unicode-bidi: plaintext; white-space: nowrap; }
    .sum :is(.pos, .neg) { color: inherit; }
    @media (min-width: 700px) {
      /* what it is made of stands beside it, or under it when the two are too long for a row */
      .sum.across { display: flex; flex-wrap: wrap; align-items: end; column-gap: 40px; padding: 24px var(--in); }
      .sum.across .l { width: 100%; }
      .sum.across .big { flex: 1 0 auto; }
      .sum.across dl { display: flex; margin: 0; }
      .sum.across dl > div { display: block; padding: 4px 24px; border-top: 0; border-inline-start: 1px solid var(--ord-4); }
      .sum.across dl > div:last-child { padding-inline-end: 0; }
      .sum.across dl > div:first-child { padding-inline-start: 0; border: 0; }
      .sum.across dt { color: var(--on-bar-bd); font-size: var(--t-small); }
      .sum.across dd { font-size: var(--t-name); text-align: right; }
    }

    /* the first things to do, a press each. What is pressed on white is an amber disc */
    .quick { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .quick a { --round: 20px; display: grid; justify-items: center; align-content: start; gap: 8px; padding: 16px 4px 12px; font-size: var(--t-small); font-weight: 700; line-height: var(--lh-head); text-align: center; text-decoration: none; }
    .ico.press { background: var(--sand-vivid); color: var(--tint-strong); }
    @media (hover: hover) { .quick a:hover { --edge: var(--text); } }

    /* a card of records: its name and what they come to, then a row for each */
    .rows { padding: 4px var(--in); margin: 0; list-style: none; }
    .rows ul { margin: 0; padding: 0; list-style: none; }
    .rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 16px; padding: 12px 0; line-height: var(--lh-head); }
    .rows li + li, .rows .count + ul { border-top: 1px solid var(--viz-grid); }
    .rows .v { font-weight: 700; }
    .rows small { color: var(--muted); font-size: var(--t-small); }
    .rows small:nth-of-type(2n) { text-align: left; font-weight: 700; }
    .rows small.pos { color: var(--good); } .rows small.neg { color: var(--danger); }
    /* how far an order has come: four parts, amber behind it and black where it is */
    .seg { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 6px; }
    .seg i { height: 8px; border-radius: 4px; background: var(--viz-grid); }
    .seg .past { background: var(--sand-vivid); } .seg .now { background: var(--tint-strong); }

    /* the button that finishes a form fills its row */
    .btn.end { display: flex; width: 100%; min-height: 60px; margin-top: 24px; font-size: var(--t-lead); }
    .btn.end .ic { --s: 22; }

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
        return BASE + DROP
    return BASE + "\n" + APP_OPEN + cut(bare(DROP + APP), *vocabulary(own)) + "\n"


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
