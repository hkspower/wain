#!/usr/bin/env python3
"""Write the rules pages share into every page, from one place.

    python3 design/shared_css.py           # write them
    python3 design/shared_css.py --check   # exit 1 if a page says something else

There is no stylesheet file: each page carries its own <style>, so it works offline and
under a policy that loads nothing. The price was copies, and copies drift: a button
lifted under a pointer on one page only, the bar's links were two sizes, a hairline taken
out of the tools' tab line stayed in the console's, and the colours were kept by hand in
five places, each in an order of its own.

A page's <style> is always in this order, and only the last part is its own:

    1 · the scale     every colour, size, room and speed, in one :root
    2 · the ground    the page, its words, its icons, where the keyboard is
    3 · the shapes    a pill, a field, a card, a disc, and what stands on black
    4 · the parts     the button, the bar's links, what drops open, and (in the portal, the
                      tools and the console) the look of an app's screen
    5 · this page

Each page gets the rules its own markup can use and no others, without these notes: they
are for whoever edits this file. The service pages are cut from the whole of it and from
the company page's own part: run `service_pages.py` after this.

A page changes its layout at five widths and no others: 374, a small phone · 640, a phone ·
760, where a bar with two buttons gets tight · 1000, a tablet, or a window beside another ·
1519, where the voice button has room for its second line.
"""
import pathlib
import re
import sys

from css_tools import bare, cut, vocabulary

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
APPS = ("nokhatha.html", "nizam.html", "admin.html")
PAGES = ("index.html", "coming-soon.html") + APPS
OPEN = "    /* ═══════ shared by every page: written by design/shared_css.py, edit it there ═══════ */\n"
CLOSE = "    /* ═══════ this page's own ═══════ */\n"
# What a page has both halves of and never together (see css_tools.cut)
FIGURES = 'input:is([type="number"], [type="tel"], [type="email"], [inputmode], [readonly])'
NEVER = {
    "coming-soon.html": ["header .btn"],
    "nokhatha.html": [".check", ".brand h1", ".rows ul", ".rows small", ".btn.end .ic", "footer .btn.primary"],
    "nizam.html": ["header .btn", ".sum .btn.primary", "footer .btn.primary", ".brand b", "nav.site a[aria-current]", 'select[aria-invalid="true"]'],
    "admin.html": ["header .btn.primary", ".sum .btn.primary", "footer .btn.primary", ".brand b", "nav.site a[aria-current]", "nav.tabs .wide",
                   ".btn.sm.on", ".btn.end", ".sum :is(.pos, .neg)", 'input[aria-invalid="true"]', 'select[aria-invalid="true"]', FIGURES],
}

SCALE = """
    /* One family, Alexandria, for Arabic and English (the owner's choice from four, 2026-12-23).
       Every weight comes out of two files: the Arabic letters, and the English ones with the
       figures. A letter is drawn by the face whose range holds it. */
    @font-face { font-family: "Alexandria"; font-weight: 400 800; font-display: swap; src: url("fonts/alexandria-arabic.woff2") format("woff2");
      unicode-range: U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+102E0-102FB, U+10E60-10E7E, U+10EC2-10EC7, U+10EC9-10EEE, U+10EF0-10EFF, U+1EE00-1EE03, U+1EE05-1EE1F, U+1EE21-1EE22, U+1EE24, U+1EE27, U+1EE29-1EE32, U+1EE34-1EE37, U+1EE39, U+1EE3B, U+1EE42, U+1EE47, U+1EE49, U+1EE4B, U+1EE4D-1EE4F, U+1EE51-1EE52, U+1EE54, U+1EE57, U+1EE59, U+1EE5B, U+1EE5D, U+1EE5F, U+1EE61-1EE62, U+1EE64, U+1EE67-1EE6A, U+1EE6C-1EE72, U+1EE74-1EE77, U+1EE79-1EE7C, U+1EE7E, U+1EE80-1EE89, U+1EE8B-1EE9B, U+1EEA1-1EEA3, U+1EEA5-1EEA9, U+1EEAB-1EEBB, U+1EEF0-1EEF1; }
    @font-face { font-family: "Alexandria"; font-weight: 400 800; font-display: swap; src: url("fonts/alexandria-latin.woff2") format("woff2");
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
    :root {
      /* the site is white on every device, dark preference included. «only» is what stops a
         browser that darkens pages by itself: there the amber button got white words and the
         black line of a drawing was gone */
      color-scheme: light only;

      /* white, one grey for what is recessed, and the logo's black and amber: no brown and no
         beige. Amber is solid or it is not there: a wash of it is brown over black and cream
         over white */
      --bg: #ffffff; --grey: #f4f5f7; --black: #000000; --amber: #f2b24a;
      /* on white: words, and the lines from a hairline to the edge of a field */
      --text: #111317; --muted: #45494f; --hint: #5c6168;
      --rule: #dfe2e6; --border: #adb2b8; --border-input: #80858c;
      --over: rgba(17, 19, 23, .14);      /* a neutral grey for over a picture and the tap flash: the same ink as the text, so no blue in a line */
      /* on black: solid colours, never white at an alpha, so every contrast figure is a real one */
      --on-black: #ffffff; --on-black-soft: #b8bbc0; --ripple: rgba(255, 255, 255, .4); --scrim: rgba(0, 0, 0, .5);
      /* a gain and a loss, right and wrong, and nothing else */
      --good: #02783d; --danger: #ce1925;
      /* a ramp of greys, for what has an order: the stages of an order, the bars of a chart */
      --ord-1: #a0a4aa; --ord-2: #7b8087; --ord-3: #565b62; --ord-4: #33373c; --ord-5: #111317;
      --sans: "Alexandria", system-ui, -apple-system, "Segoe UI", Roboto, "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

      /* Six sizes of text, and one for the name of a section or a screen, the same on every
         page: a page's own first words are larger, a name in a card smaller. Alexandria's
         Arabic letters are a seventh taller than most faces' at the same size, so 16px here
         is what 18 was */
      --t-cap: 13px; --t-small: 14px; --t-body: 16px; --t-lead: 18px; --t-name: 20px; --t-head: 24px;
      --t-title: clamp(26px, calc(22px + 1vw), 32px);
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
      /* the ring round what the keyboard is on: amber wherever the ground is black */
      --ring: var(--text);
    }
    @media (max-width: 640px) { :root { --side: max(24px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); --in: 20px; } }
    @media (min-width: 641px) and (max-width: 1000px) { :root { --side: max(32px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); } }
    @media (max-width: 374px) { :root { --side: max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)); --in: 16px; } }
"""

GROUND = """
    * { box-sizing: border-box; }
    /* Safari enlarges text when a phone is turned on its side, flashes a dark box over
       whatever is tapped, and zooms in on two quick taps: the text keeps its size, and a
       pinch is what zooms. The flash is the hairline's own cool grey: in amber, laid thin, a
       row went cream at every press and a dark cover brown. On black there is none */
    html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; touch-action: manipulation; -webkit-tap-highlight-color: var(--over); }
    header, footer, .term, .sum, #toast { -webkit-tap-highlight-color: transparent; }
    /* without a spacing of its own a page's words fall back on their font's, and the code
       face's is another: a share's symbol sat five pixels above its numbers */
    body { margin: 0; min-height: 100vh; min-height: 100svh; background: var(--bg); color: var(--text);
      font-family: var(--sans); font-size: var(--t-body); line-height: 1.6; }
    /* 800 is for titles and figures. At the size of a sentence it closes the eyes of the
       letters, so a name in a list is 700, an h3's own, and a label 600 */
    h1, h2 { font-weight: 800; }
    b { font-weight: 700; }      /* in a line already bold a browser asks for 900, a weight the font does not have */
    h1, h2, h3 { text-wrap: balance; }
    h2, h3 { line-height: var(--lh-head); }      /* and 1.6 for an h1: at its size the dots of a final ي stood on the word under them */
    li { text-wrap: pretty; }      /* no single word left alone at a line's end (paragraphs have it already) */
    p { text-wrap: pretty; }
    ::selection { background: var(--amber); color: var(--black); }
    [hidden] { display: none !important; }
    summary { cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    /* a visitor who asks the device for less motion gets none of it */
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
    /* where the keyboard is: one ring for everything, and its colour is the ground's to say */
    :focus-visible { outline: 3px solid var(--ring); outline-offset: 2px; }
    header { --ring: var(--amber); }

    /* One drawn icon family (design/icons.py). An icon takes the colour of the words it
       stands with and is given a size, --s; its line is 1.75px whatever that is: 42 over
       the size, on a grid of 24 */
    .ic { --s: 20; width: calc(var(--s) * 1px); height: calc(var(--s) * 1px); flex: none; fill: none; stroke: currentColor;
      stroke-width: calc(42px / var(--s)); stroke-linecap: round; stroke-linejoin: round; vertical-align: -.22em; }
"""

SHAPES = """
    /* Design B, «اطلب» (chosen by the owner, 2026-12-22). What is pressed is a pill, what is
       filled in is a field with soft corners, what belongs together stands in a card, and a
       disc carries an icon, a letter or a number. The order, and the one figure a screen is
       for, stand on black, because the logo does. A field's corner is 14px and a card's 24,
       white or black alike, so two that stand together match («improve edges», 2026-12-23);
       the page's end, which reaches both sides of the screen, has 32.
       An edge says what its thing is for (the owner's request, 2026-12-23, «improve borders»;
       a card, the button on it and the field in it all wore one grey line, and none stood
       out). What only holds has a hairline, the same one that parts its rows. What is pressed
       or filled in has a line half as thick again, and darker. A photograph has none round it:
       the hairline is drawn over it, so a dark cover has no pale halo.
       A shape says all of what it is through these variables, once, and the last rule draws
       it: nothing declares a border, a background or a radius of its own, and nothing here is
       written only for a later line to undo */
    nav.site a, nav.tabs button, .btn, .chip, .callfab, .base .top, .pill, .status, .plan-badge { --round: 999px; --line: 1.5px; --fill: var(--bg); }
    input:not([type="checkbox"]), select, .check, .demo-banner, #chart-tip, pre { --round: 14px; --line: 1.5px; --fill: var(--bg); }
    .card, .table-wrap, .cards tr, .adder, .part, .order, .soc, .sheet, .rows, .start, .flow, .fig, .verdict, .quick a, .gate form { --round: 24px; --line: 1px; --edge: var(--rule); --fill: var(--bg); }
    .work, .pic { --line: 0px; --edge: var(--over); position: relative; }
    .work::after, .pic::after { content: ""; position: absolute; inset: 0; border: 1px solid var(--edge); border-radius: inherit; pointer-events: none; }
    .term, .sum { --round: 24px; --line: 1px; --edge: var(--black); --fill: var(--black); --ring: var(--amber); color: var(--on-black); }
    nav.site a, nav.tabs button, .btn, .chip, .callfab, .base .top, .pill, .status, .plan-badge,
    input:not([type="checkbox"]), select, .check, .demo-banner, #chart-tip, pre,
    .card, .table-wrap, .cards tr, .adder, .part, .order, .soc, .sheet, .rows, .start, .flow, .fig, .verdict, .quick a, .gate form,
    .term, .sum { border: min(var(--line), 1px) solid var(--edge); box-shadow: inset 0 0 0 max(0px, calc(var(--line) - 1px)) var(--edge); border-radius: var(--round); background: var(--fill); }
    .tile, .ico, .avatar, .covers img, .plus summary { border-radius: 50%; }
"""

PARTS = """
    /* a button is a pill with a black edge; solid amber is the one
       thing to do. Under a pointer amber and black change places */
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; padding: 8px 24px;
      --edge: var(--text); color: var(--text); font-family: var(--sans); font-size: var(--t-small); font-weight: 700;
      line-height: var(--lh-head); text-decoration: none; cursor: pointer;
      transition: transform var(--fast) var(--ease), background-color var(--fast) var(--ease), border-color var(--fast) var(--ease), color var(--fast) var(--ease); }
    .btn.primary { --edge: var(--amber); --fill: var(--amber); color: var(--black); }
    @media (hover: hover) {
      .btn:hover { --fill: var(--grey); }
      .btn.primary:hover { --edge: var(--black); --fill: var(--black); color: var(--amber); }
    }
    /* a finger has no hover: the press itself has to answer */
    .btn:active { transform: scale(.97); }

    /* a link in the black bar. Where you are is marked by the underscore of the logo's
       prompt, under the name */
    nav.site a:where(:not(.btn)) { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px;
      --edge: transparent; --fill: transparent; color: var(--on-black); font-weight: 600;
      line-height: var(--lh-head); text-decoration: none; white-space: nowrap; }
    nav.site a:where(:not(.btn))::after { content: ""; position: absolute; bottom: 4px; left: calc(50% - 10px); width: 20px; height: 3px;
      background: var(--amber); transform: scaleX(0); transition: transform var(--fast) var(--ease); }
    nav.site a[aria-current]::after { transform: scaleX(1); }
    @media (hover: hover) { nav.site a:where(:not(.btn)):hover { color: var(--amber); } }
    /* a button in the bar is an outline on black, unless it is the one call to action. The
       ring round a button that is amber itself is white */
    header .btn { min-height: 44px; --edge: var(--on-black-soft); --fill: transparent; color: var(--on-black); white-space: nowrap; }
    header .btn.primary, .term .btn.primary, .sum .btn.primary { --ring: var(--on-black); }
    @media (hover: hover) {
      header .btn:hover { --edge: var(--on-black); --fill: transparent; }
      /* on black it turns white: black on black, it was gone from under the pointer */
      header .btn.primary:hover, .term .btn.primary:hover, .sum .btn.primary:hover, footer .btn.primary:hover { --edge: var(--on-black); --fill: var(--on-black); color: var(--black); }
    }
"""

DROP = """
    /* ═══════ what drops open ═══════
       The owner's request, 2026-12-22 («make layout drop page»): a page is short, and what is
       not needed at once waits folded under its own name. A native <details>: it opens by
       keyboard and with the script blocked. Each opens on its own: were another to close
       for it, the page would move under the finger. It opens at a pace the eye can follow,
       and at once in a browser that cannot animate to a natural height. What is inside is
       there from the first moment (only a part that closes keeps it for the way down): a
       field in a part the script had just opened was still hidden, and could not be led to */
    html { interpolate-size: allow-keywords; }
    .drop summary { display: flex; align-items: center; gap: 12px; }
    .drop summary:focus-visible { outline-offset: 0; border-radius: 14px; }
    .drop::details-content { height: 0; overflow: clip; transition: height var(--slow) var(--ease), content-visibility var(--slow) allow-discrete; }
    .drop[open]::details-content { height: auto; overflow-clip-margin: 6px; transition: height var(--slow) var(--ease); }     /* the margin is the keyboard's ring */
    .drop .chev { color: var(--muted); transform: rotate(-90deg); transition: transform var(--fast) var(--ease); }
    .drop[open] .chev { transform: rotate(90deg); }
    @media (prefers-reduced-motion: reduce) { .drop::details-content { transition: none !important; } }     /* alone: a browser that does not know it drops the rule it is in */
    /* a card of questions: a row each, the answer under it */
    .drops { padding: 0 var(--in); }
    .drops .drop + .drop { border-top: 1px solid var(--rule); }
    .drops summary { min-height: 68px; padding: 12px 0; }
    .drops h3 { flex: 1; margin: 0; font-size: var(--t-lead); }
    .drops .body { padding-bottom: 24px; }
    .drops .body > p { margin: 0; max-width: 56ch; color: var(--muted); line-height: var(--lh-text); }
    /* on a wide screen the section's name stands beside its rows, and stays */
    @media (min-width: 1001px) {
      .asked { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); column-gap: 12px; align-items: start; }
      .asked > .drops { grid-column: span 3; }
      .asked > :first-child { grid-column: span 2; position: sticky; top: calc(102px + var(--top)); padding-inline-end: 32px; }
    }
"""

APP = """
    body { display: flex; flex-direction: column; }
    /* a link is black with the logo's amber under it: the page has no brown */
    a { color: var(--text); text-decoration: underline; text-decoration-color: var(--amber);
      text-decoration-thickness: 2px; text-underline-offset: 5px; }
    button { font-family: var(--sans); cursor: pointer; }

    /* ── the bar and the page. --col is the width of the column, set by each screen ── */
    header { display: flex; align-items: center; gap: 8px; min-height: calc(64px + var(--top));
      padding: calc(8px + var(--top)) max(var(--side), calc((100% - var(--col)) / 2)) 8px; background: var(--black); }
    .brand { display: flex; align-items: center; min-width: 0; min-height: 44px; color: var(--on-black); text-decoration: none; }
    .brand b, .brand h1 { display: block; margin: 0; font-size: var(--t-name); font-weight: 800; line-height: var(--lh-head); }
    .brand small { display: block; font-size: var(--t-cap); font-weight: 500; }
    nav.site { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; justify-content: flex-end; margin-inline-start: auto; }
    header .btn { padding-inline: 16px; }
    main { width: 100%; max-width: calc(var(--col) + 2 * var(--side)); margin: 0 auto; padding: 40px var(--side) 80px; flex: 1; }
    /* the bar is one row, always: the portal's stays over the page, and on two rows it took an
       eighth of a phone. It gives up the small line first, then the room round each link, then
       the links that are at the page's end too */
    @media (max-width: 1000px) { .brand small { display: none; } nav.site a:where(:not(.btn)) { padding-inline: 8px; } }
    @media (max-width: 760px) { nav.site .wide { display: none; } }
    @media (max-width: 640px) {
      header { min-height: calc(60px + var(--top)); }
      header .btn { padding-inline: 12px; }
      nav.site { gap: 0; }
      nav.site a:where(:not(.btn)) { font-size: var(--t-small); }
      main { padding-top: 24px; padding-bottom: 56px; }
    }

    /* ── words ── */
    .title { margin: 0 0 20px; font-size: var(--t-title); line-height: var(--lh-head); }
    /* a screen's name, in both languages */
    .title small { display: block; margin-top: 8px; direction: ltr; text-align: right; unicode-bidi: isolate; color: var(--muted); font-size: var(--t-body); font-weight: 500; }
    h2 { font-size: var(--t-head); margin: 56px 0 16px; }
    /* a sentence is 16px and 1.75, on every page; 14 is for a label, a date, a small figure.
       56ch is a line of about seventy letters: a digit is wider here than an Arabic letter */
    .note, .sub { max-width: 56ch; color: var(--muted); line-height: var(--lh-text); }
    .note { margin: 8px 0 0; }
    .note a { display: inline-flex; align-items: center; min-height: 44px; }
    .sub { font-size: var(--t-lead); margin: 0 0 24px; }
    .error, .hint { margin: 0; color: var(--danger); font-size: var(--t-small); font-weight: 600; }
    @media (max-width: 640px) { h2 { margin-top: 40px; } }

    /* ── buttons that are not the main thing ── */
    .btn.danger { color: var(--danger); }
    .btn.sm { min-height: 40px; padding: 6px 16px; font-size: var(--t-cap); }
    @media (pointer: coarse) { .btn.sm { min-height: 44px; } }      /* a finger's */
    .btn.sm:not(.primary, .on) { --edge: var(--border); }
    .btn.sm.on { --edge: var(--black); --fill: var(--black); color: var(--amber); }
    .btn .ic { --s: 16; }
    .btn:disabled { opacity: .45; cursor: not-allowed; }

    /* ── fields: white, held by an edge. It turns black when you are in it, inside a ring
       of the logo's amber. The transparent outline is what forced-colours mode paints ── */
    label { display: flex; flex-direction: column; gap: 6px; font-size: var(--t-small); font-weight: 600; }
    input, select { height: 52px; padding: 8px 16px; color: var(--text); font-family: var(--sans); font-size: var(--t-body); text-overflow: ellipsis; }
    input:not([type="checkbox"]), select { --edge: var(--border-input);
      transition: border-color var(--fast) var(--ease), box-shadow var(--fast) var(--ease); }
    input:not([type="checkbox"]):focus, select:focus { --edge: var(--ring); box-shadow: 0 0 0 3px var(--amber), inset 0 0 0 max(0px, calc(var(--line) - 1px)) var(--ring); outline: 2px solid transparent; }
    input[aria-invalid="true"], select[aria-invalid="true"] { --edge: var(--danger); --ring: var(--danger); }
    ::placeholder { color: var(--hint); opacity: 1; }
    /* a field the phone fills in by itself is painted by the browser, pale yellow on an
       iPhone: an inner shadow is the one thing that covers it */
    input:autofill { box-shadow: 0 0 0 40px var(--bg) inset; -webkit-text-fill-color: var(--text); }
    input:autofill:focus { box-shadow: 0 0 0 3px var(--amber), 0 0 0 40px var(--bg) inset; }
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
    /* a date is drawn in a part of its own. Two rules, for a browser that knows one of them */
    input[type="date"]::-webkit-datetime-edit { text-align: right; }
    input[type="date"]::-webkit-date-and-time-value { text-align: right; }
    input[type="checkbox"] { width: 24px; height: 24px; accent-color: var(--black); }      /* a target clears 24px */

    /* ═══════ a card: what belongs together, held by one clear edge ═══════
       The form, a record, a table, the figures of a screen. The same corner, the same
       edge and the same room inside, whatever it holds. */
    .order, .soc, .start, .fig, .card.box { padding: var(--in); }
    .sheet { padding: 0 var(--in); }
    .sheet > * + * { border-top: 1px solid var(--rule); }

    .pos { color: var(--good); } .neg { color: var(--danger); }

    /* tables: a header on grey, and the same room at both ends as any card */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: var(--t-small); min-width: 700px; }
    /* figures of one width stand in columns. Alexandria's are wide that way, so only here */
    th, td { padding: 16px 12px; text-align: right; border-bottom: 1px solid var(--rule); font-variant-numeric: tabular-nums; }
    th:first-child, td:first-child { padding-inline-start: var(--in); }
    th:last-child, td:last-child { padding-inline-end: var(--in); }
    /* a figure has no direction of its own: without this «-119.000» paints as «119.000-» */
    td { unicode-bidi: plaintext; }
    th { padding-block: 12px; background: var(--grey); color: var(--muted); font-size: var(--t-cap); font-weight: 600; white-space: nowrap; }
    tr:last-child td { border-bottom: 0; }
    .empty { padding: 32px var(--in); text-align: center; text-wrap: balance; color: var(--muted); font-size: var(--t-small); }

    /* on a phone or a tablet a row is a card of its own, two to a line where they fit, and
       every column stays on screen: at 800px a share's own buttons were out of sight. The
       two variables keep the desktop's row from drawing a box round itself */
    .cards tr { --line: 0px; --fill: transparent; }
    @media screen and (max-width: 1000px) {
      .table-wrap.cards { --round: 0; --line: 0px; overflow: visible; }
      .cards table { display: block; min-width: 0; }
      .cards thead { display: none; }
      .cards tbody { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); gap: 12px; }
      .cards td { font-variant-numeric: normal; }
      .cards tr { --line: 1px; --fill: var(--bg); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: var(--in); }
      .cards td, .cards td:first-child, .cards td:last-child { border: 0; padding: 0; overflow-wrap: anywhere; }
      .cards td::before { content: attr(data-label); display: block; font-size: var(--t-cap); font-weight: 500; color: var(--muted); }
      .cards td:not([data-label])::before { content: none; }
      .cards td:has(> .acts), .cards td:has(> .rowacts) { grid-column: 1 / -1; }      /* apart: a page has one of the two */
      .cards .empty { border: 1.5px dashed var(--border); border-radius: 24px; }
    }

    /* ── what the page says back ── */
    .check, pre, .status, .plan-badge { --edge: var(--border); }
    .check, .demo-banner { padding: 12px 16px; line-height: var(--lh-text); }
    .check.ok { --edge: var(--good); color: var(--good); }
    .check.bad { --edge: var(--danger); color: var(--danger); }
    .demo-banner { display: flex; gap: 12px; align-items: flex-start; --edge: var(--amber); }
    .demo-banner .ic, .offline-banner .ic { margin-top: 4px; }
    .status, .pill, .plan-badge { padding: 4px 12px; font-size: var(--t-cap); font-weight: 700; }
    /* its edge is for the page's end: black on black, «تراجع» read as one more link there */
    #toast { position: fixed; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); left: 50%; z-index: 80; width: max-content; max-width: calc(100% - 2 * var(--side));
      transform: translateX(-50%) translateY(16px); border-radius: 24px; background: var(--black); color: var(--on-black);
      padding: 12px 24px; font-size: var(--t-small); font-weight: 600; opacity: 0; pointer-events: none;
      box-shadow: 0 0 0 1.5px var(--ord-2);
      transition: opacity var(--fast) var(--ease), transform var(--fast) var(--ease); }
    #toast.on { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* whose system this is, help, and the way back, on the page's own two edges and on the
       company's own black, with its round shoulders. A tool on a phone ends at its tabs like
       any app: all three are in its menu */
    footer { --ring: var(--amber); margin-top: auto; border-radius: 32px 32px 0 0; background: var(--black); color: var(--on-black-soft); font-size: var(--t-small); }
    footer .foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 24px; max-width: calc(var(--col) + 2 * var(--side)); margin: 0 auto;
      padding: 20px var(--side) calc(20px + env(safe-area-inset-bottom, 0px)); }
    footer p { flex: 1 1 auto; margin: 0; max-width: 56ch; }      /* a line of a sentence is 56ch at most */
    footer nav { display: flex; flex-wrap: wrap; gap: 0 20px; }
    footer a { display: inline-flex; align-items: center; min-height: 44px; color: var(--on-black); }

    /* ═══════ the tabs ═══════
       A pill each, the open one black with its icon in amber. On a phone they are the bar
       at the foot of the screen, an icon over a name, within thumb reach. The names are
       12px there, a size of their own: five to a row, as in any app's bar */
    nav.tabs { display: flex; gap: 4px; overflow-x: auto; padding: 8px max(var(--side), calc((100% - var(--col)) / 2)); background: var(--bg); border-bottom: 1px solid var(--rule); }
    nav.tabs button { --edge: transparent; --fill: transparent; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 8px 20px;
      color: var(--muted); font-size: var(--t-small); font-weight: 600; line-height: var(--lh-head); white-space: nowrap; }
    nav.tabs button.on { --edge: var(--black); --fill: var(--black); color: var(--on-black); font-weight: 700; }
    nav.tabs button.on .ic { color: var(--amber); }
    @media (hover: hover) { nav.tabs button:not(.on):hover { --fill: var(--grey); color: var(--text); } }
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
      .plus summary { position: relative; display: grid; place-items: center; width: 64px; height: 64px; margin: -24px auto 0; border: 4px solid var(--bg);
        background: var(--amber); color: var(--black); }
      .plus summary:focus-visible { outline-offset: -1px; }
      .plus summary .ic { --s: 28; transition: transform var(--fast) var(--ease); }
      .plus[open] summary .ic { transform: rotate(45deg); }
      .plus[open]::before { content: ""; position: fixed; inset: 0; background: var(--scrim); }
      .plus .sheet { position: absolute; inset-inline: var(--side); bottom: calc(100% + 40px); }
      .plus .sheet a { display: flex; align-items: center; gap: 12px; min-height: 72px; font-size: var(--t-lead); font-weight: 700; text-decoration: none; }
      body:has(nav.tabs) main { padding-bottom: calc(112px + env(safe-area-inset-bottom, 0px)); }
      body:has(nav.tabs) footer { display: none; }
      body:has(nav.tabs) #toast { bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }
    }
    /* the rest of a phone's links, behind one button in the bar */
    .menu { display: none; }
    @media (max-width: 640px) {
      header:has(.menu) { position: relative; z-index: 40; }
      header:has(.menu) nav.site { display: none; }
      .menu { display: block; margin-inline-start: auto; }
      .menu summary { display: flex; align-items: center; justify-content: flex-end; width: 44px; height: 44px; color: var(--on-black); border-radius: 50%; }
      .menu summary .ic { --s: 28; margin-inline-end: -4px; }
      .menu .shut, .menu[open] .open { display: none; }
      .menu[open] .shut { display: block; }
      /* to the foot of the screen, as on the company page: as tall as its rows, it ran into the
         black card under it and that card's lines read as more of the menu */
      .menu nav { position: absolute; top: 100%; inset-inline: 0; height: calc(100vh - 100%); height: calc(100svh - 100%); overflow-y: auto; padding: 0 var(--side) 12px; background: var(--black); }
      html:has(.menu[open]) { overflow: hidden; }
      .menu a { display: flex; align-items: center; min-height: 60px; color: var(--on-black); font-size: var(--t-name); font-weight: 700; text-decoration: none; border-top: 1px solid var(--ord-4); }
      .menu a:focus-visible { outline-offset: -3px; }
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
    .sum { container-type: inline-size; padding: 20px var(--in) 8px; text-decoration: none; }
    .sum .l { margin: 0; color: var(--on-black-soft); font-size: var(--t-small); font-weight: 500; }
    /* as large as its figures allow: --n is how many there are, so a million fits too. Asked
       first, and not left to the cascade: a size with a var() in it is taken by a browser that
       does not know the unit and thrown away only later, and the figure was as small as the text */
    .sum .big { font-size: clamp(34px, 10vw, 52px); font-weight: 800; line-height: var(--lh-head); direction: ltr; text-align: right; white-space: nowrap; }
    @supports (width: 1cqi) { .sum .big { font-size: clamp(24px, calc(160cqi / var(--n, 9)), 60px); } }
    .sum dl { margin: 8px 0 0; }
    .sum dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding: 12px 0; border-top: 1px solid var(--ord-4); }
    /* «−36.000» reads from its minus, and «1 من 5» from its first word: each its own way */
    .sum dd { margin: 0; font-weight: 700; unicode-bidi: plaintext; white-space: nowrap; }
    .sum :is(.pos, .neg) { color: inherit; }
    @media (min-width: 641px) {
      /* what it is made of stands beside it, or under it when the two are too long for a row */
      .sum.across { display: flex; flex-wrap: wrap; align-items: end; column-gap: 40px; padding: 24px var(--in); }
      .sum.across .l { width: 100%; }
      .sum.across .big { flex: 1 0 auto; }
      .sum.across dl { display: flex; margin: 0; }
      .sum.across dl > div { display: block; padding: 4px 24px; border-top: 0; border-inline-start: 1px solid var(--ord-4); }
      .sum.across dl > div:last-child { padding-inline-end: 0; }
      .sum.across dl > div:first-child { padding-inline-start: 0; border: 0; }
      .sum.across dt { color: var(--on-black-soft); font-size: var(--t-small); }
      .sum.across dd { font-size: var(--t-name); text-align: right; }
    }

    /* the first things to do, a press each. What is pressed on white is an amber disc */
    .quick { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .quick a { display: grid; justify-items: center; align-content: start; gap: 8px; padding: 16px 4px 12px; font-size: var(--t-small); font-weight: 700; line-height: var(--lh-head); text-align: center; text-decoration: none; }
    .ico.press { background: var(--amber); color: var(--black); }
    @media (hover: hover) { .quick a:hover { --edge: var(--text); } }

    /* a card of records: its name and what they come to, then a row for each */
    .rows { padding: 4px var(--in); margin: 0; list-style: none; }
    .rows ul { margin: 0; padding: 0; list-style: none; }
    .rows li + li, .rows .count + ul { border-top: 1px solid var(--rule); }
    .rows .v { font-weight: 700; }
    .rows small { color: var(--muted); font-size: var(--t-small); }
    .rows small:nth-of-type(2n) { text-align: left; font-weight: 700; }
    .rows small.pos { color: var(--good); } .rows small.neg { color: var(--danger); }
    /* how far an order has come: four parts, amber behind it and black where it is */
    .seg { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 6px; }
    .seg i { height: 8px; border-radius: 4px; background: var(--rule); }
    .seg .past { background: var(--amber); } .seg .now { background: var(--black); }

    /* the button that finishes a form fills its row */
    .btn.end { display: flex; width: 100%; min-height: 60px; margin-top: 24px; font-size: var(--t-lead); }
    .btn.end .ic { --s: 20; }
"""


def whole():
    """Everything a page of the company's can use, for the pages that are cut from it."""
    return SCALE + GROUND + SHAPES + PARTS + DROP


def block(name, page):
    """What stands between the markers on this page."""
    own = page[:page.index(OPEN)] + page[page.index(CLOSE):]       # its markup and script, not this block
    seen = vocabulary(own)
    parts = [("the scale", SCALE), ("the ground", GROUND), ("the shapes", SHAPES), ("the parts", PARTS + DROP + (APP if name in APPS else ""))]
    return "".join(f"    /* {n} · {title} */\n{cut(bare(css), *seen, NEVER.get(name, ()))}\n" for n, (title, css) in enumerate(parts, 1))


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
