#!/usr/bin/env python3
"""Write the rules every page shares into every page, from one place.

    python3 design/shared_css.py           # write them
    python3 design/shared_css.py --check   # exit 1 if a page says something else

There is no stylesheet file: each page carries its own <style>, so it works offline
and under a policy that loads nothing. The price was four copies of the same button,
and they drifted: it lifted under a pointer on one page and not on the others, the
bar's links were two sizes, a small icon was drawn thinner in the tools than at home.
The rules for those parts are here, once. A page keeps its own rules after the block,
so what is different on purpose is easy to see. The service pages take theirs from
`index.html`, so run `service_pages.py` after this.
"""
import pathlib
import re
import sys

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
PAGES = ("index.html", "nokhatha.html", "nizam.html", "admin.html")
OPEN = "    /* ═══════ shared by every page: written by design/shared_css.py, edit it there ═══════ */\n"
CLOSE = "    /* ═══════ this page's own ═══════ */\n"
BLOCK = """    * { box-sizing: border-box; }
    /* Safari enlarges text when a phone is turned on its side, flashes a grey box over
       whatever is tapped, and zooms in on two quick taps: the text keeps its size, the
       flash is ours, and a pinch is what zooms */
    html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; touch-action: manipulation;
      -webkit-tap-highlight-color: color-mix(in srgb, var(--sand-vivid) 35%, transparent); }
    /* without this, words fall back on their font's own spacing: 1.87 for Cairo and 1.17
       for the code face, so a share's symbol sat five pixels above its numbers */
    body { line-height: 1.6; }
    h1, h2, h3 { line-height: var(--lh-head); }
    p { text-wrap: pretty; }
    ::selection { background: var(--sand-vivid); color: var(--tint-strong); }
    [hidden] { display: none !important; }
    /* a figure, a phone number or an address in a field reads left to right and starts at the
       right like the words: a year's loss read «1,000.000-», and a phone number ended in its «+» */
    input:is([type="number"], [type="tel"], [type="email"], [inputmode], [readonly]) { unicode-bidi: plaintext; text-align: right; }

    /* One drawn icon family instead of emoji: an emoji is a different typeface and a
       different colour on every platform. An icon takes the colour of the words it
       stands with, and its line is 1.6px whatever its size: 38.4 over the size. */
    .ic { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor;
      stroke-width: calc(38.4px / 20); stroke-linecap: square; vertical-align: -.22em; }

    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 8px 20px;
      --edge: var(--border-input); --fill: var(--bg); color: var(--text); font-family: var(--sans); font-size: 14px; font-weight: 700;
      line-height: var(--lh-head); text-decoration: none; cursor: pointer; transition: transform var(--fast) var(--ease), opacity var(--fast) var(--ease); }
    .btn.primary { --edge: var(--sand-vivid); --fill: var(--sand-vivid); color: var(--tint-strong); font-weight: 800; }
    @media (hover: hover) { .btn:hover { opacity: .88; transform: translateY(-1px); } }
    /* a finger has no hover: the press itself has to answer */
    .btn:active { transform: scale(.98); }

    /* a link in the black bar. Where you are is marked by the line's own station,
       small, under the name */
    nav.site a:where(:not(.btn)) { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 16px;
      --edge: transparent; --fill: transparent; --ring: var(--sand-vivid); color: var(--on-bar); font-size: 16px; font-weight: 600;
      line-height: var(--lh-head); text-decoration: none; white-space: nowrap; }
    nav.site a:where(:not(.btn))::after { content: ""; position: absolute; bottom: 2px; left: 50%; width: 8px; height: 8px; margin-left: -4px;
      border-radius: 50%; background: var(--sand-vivid); transform: scale(0); transition: transform var(--fast) var(--ease); }
    nav.site a[aria-current]::after { transform: scale(1); }
    @media (hover: hover) { nav.site a:where(:not(.btn)):hover { color: var(--sand-vivid); } }
    /* a button in the bar is an outline on black, unless it is the one call to action.
       The focus ring is amber there, and white round a button that is amber itself */
    header .btn { --edge: var(--on-bar-bd); --fill: transparent; --ring: var(--sand-vivid); color: var(--on-bar); white-space: nowrap; }
    header .btn.primary { --ring: var(--on-bar); }
    nav.site a:focus-visible, .btn:focus-visible { outline: 3px solid var(--ring); outline-offset: 2px; }
    .brand:focus-visible { outline: 2px solid var(--sand-vivid); outline-offset: 2px; }
"""


def main():
    stale = []
    for name in PAGES:
        f = SITE / name
        t = f.read_text(encoding="utf-8")
        assert t.count(OPEN) == 1 and t.count(CLOSE) == 1, f"{name}: the block's two markers are not there"
        a, b = t.index(OPEN) + len(OPEN), t.index(CLOSE)
        if re.sub(r"\s+$", "", t[a:b]) != BLOCK.rstrip():
            stale.append(name)
            if "--check" not in sys.argv:
                f.write_text(t[:a] + BLOCK + "\n" + t[b:], encoding="utf-8")
    if "--check" in sys.argv:
        print("the shared rules have drifted: " + ", ".join(stale) if stale else "the shared rules are current")
        return 1 if stale else 0
    print("shared rules written" + (": " + ", ".join(stale) if stale else " — nothing changed"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
