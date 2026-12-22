#!/usr/bin/env python3
"""Draw the site's icons with the logo's own lettering.

The owner's logo is built from bold, even strokes whose corners are cut at 45
degrees: the U of ALMUHALLAB, the C, O and D of CODE. Every icon here is made
the same way — one stroke, three units of a 24-unit grid, cut corners, square
ends — with at most a bar or two of detail, the logo's stripe used once.

The set before this one sliced every shape into six bars. The logo's letters
carry fifteen stripes over 180px; at 28px six of them met the cut-outs and the
shape was lost, so the cloud read as a burger and the chip as noise.

    python3 design/icons.py           # write the icons into the pages
    python3 design/icons.py --check   # exit 1 if a page has drifted

Strokes sit on half units, so at 24px both of their edges land on a pixel.
Icons printed at 14-18px use the `-s` form, which leaves the detail out.
"""
import pathlib
import re
import sys

PAGE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab" / "index.html"
W = 3            # the stroke
D = 2            # a detail bar


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def oct_(x0, y0, x1, y1, c):
    """A rectangle with its corners cut, like the logo's C, O and D."""
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c),
            (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


# The three things an icon is made of. `ring` is a closed stroke, `line` an open
# one, `solid` a filled shape (any further rings are holes in it). `fine` marks
# the detail that the small form leaves out.
def ring(pts, w=W, fine=False):
    return ("ring", [pts], w, fine)


def line(*pts, w=W, fine=False):
    return ("line", [list(pts)], w, fine)


def solid(*rings, fine=False):
    return ("solid", list(rings), 0, fine)


TRAY = line((2.5, 15), (2.5, 21.5), (21.5, 21.5), (21.5, 15))
HANDSET = [(3, 1.5), (8.5, 1.5), (10.5, 7.5), (8, 10), (14, 16), (16.5, 13.5), (22.5, 15.5), (22.5, 21),
           (20.5, 22.5), (16.5, 22.5), (1.5, 7.5), (1.5, 3)]

ICONS = {
    "globe": [ring(oct_(2.5, 2.5, 21.5, 21.5, 5.5)), ring(oct_(8, 2.5, 16, 21.5, 3.5), D),
              solid(rect(3, 11, 21, 13))],
    "phone": [ring(oct_(5.5, 2.5, 18.5, 21.5, 2.5)), solid(rect(10, 16, 14, 18))],
    "cloud": [ring([(6, 19.5), (2.5, 16), (2.5, 13.5), (5.5, 10.5), (7, 10.5), (7, 8), (10.5, 4.5),
                    (14, 4.5), (17.5, 8), (17.5, 10.5), (18.5, 10.5), (21.5, 13.5), (21.5, 16), (18, 19.5)]),
              solid(rect(8, 14, 16, 16), fine=True)],
    "delivery": [line((3.5, 17.5), (2.5, 17.5), (2.5, 4.5), (14.5, 4.5), (14.5, 17.5), (11, 17.5)),
                 line((14.5, 9.5), (18.5, 9.5), (21.5, 12.5), (21.5, 17.5), (21, 17.5)),
                 ring(oct_(5, 16.5, 9, 20.5, 1.2), 2.5), ring(oct_(15.5, 16.5, 19.5, 20.5, 1.2), 2.5),
                 solid(rect(6, 8, 11, 10), fine=True)],
    # three columns, each with its cap lifted off: the logo's stripe, once
    "chart": [solid(rect(2, 17, 7, 23)), solid(rect(2, 13, 7, 15)),
              solid(rect(9.5, 12, 14.5, 23)), solid(rect(9.5, 8, 14.5, 10)),
              solid(rect(17, 6, 22, 23)), solid(rect(17, 2, 22, 4))],
    "report": [ring([(4.5, 2.5), (13.5, 2.5), (19.5, 8.5), (19.5, 21.5), (4.5, 21.5)]),
               solid(rect(8, 10, 13, 12)), solid(rect(8, 15, 16, 17))],
    "anchor": [ring(oct_(9.5, 2.5, 14.5, 7, 1.5), 2.5), solid(rect(10.5, 7, 13.5, 22)),
               solid(rect(6.5, 9.5, 17.5, 12)),
               line((2.5, 13), (2.5, 16), (8, 21.5), (16, 21.5), (21.5, 16), (21.5, 13))],
    "lock": [ring(oct_(3.5, 10.5, 20.5, 21.5, 2)), line((7.5, 10.5), (7.5, 5.5), (10.5, 2.5), (13.5, 2.5),
                                                        (16.5, 5.5), (16.5, 10.5)),
             solid(rect(11, 14, 13, 18))],
    "mail": [ring(oct_(2.5, 4.5, 21.5, 19.5, 2)), line((4, 6.5), (12, 13.5), (20, 6.5), w=2.5)],
    "whatsapp": [ring([(8, 2.5), (16.5, 2.5), (21.5, 7.5), (21.5, 14.5), (16.5, 19.5), (8.5, 19.5),
                       (2.5, 21.5), (4.5, 15.5), (3.5, 13.5), (3.5, 7)]),
                 solid([(8.2, 6.6), (10.4, 6.6), (11.2, 9.1), (10.2, 10.3), (13, 13.1), (14.2, 12.1),
                        (16.7, 12.9), (16.7, 15.1), (15.4, 15.9), (12.6, 14.9), (8.6, 10.9), (7.5, 8)])],
    "instagram": [ring(oct_(2.5, 2.5, 21.5, 21.5, 4.5)), ring(oct_(8.25, 8.25, 15.75, 15.75, 2.2), 2.5),
                  solid(rect(16, 6, 18, 8))],
    "shield": [ring([(12, 2.5), (20.5, 5.5), (20.5, 13), (17, 18), (12, 21.5), (7, 18), (3.5, 13), (3.5, 5.5)]),
               line((7.8, 11.6), (10.9, 14.7), (16.2, 9.4), w=2.5)],
    "bolt": [solid([(14.5, 1), (3, 13.5), (10, 13.5), (8.5, 23), (21, 9.5), (13.5, 9.5)])],
    "send": [ring([(21, 3), (13.8, 20.5), (10.4, 13.6), (3.5, 10.2)]), line((10.4, 13.6), (20, 4), w=D)],
    # the grille is the logo's stripe
    "mic": [solid([(10.5, 1), (13.5, 1), (16, 3.5), (16, 4), (8, 4), (8, 3.5)]), solid(rect(8, 5.5, 16, 8.5)),
            solid([(8, 10), (16, 10), (16, 11.5), (13.5, 14), (10.5, 14), (8, 11.5)]),
            line((3.5, 9.5), (3.5, 13), (8, 17.5), (16, 17.5), (20.5, 13), (20.5, 9.5), w=2.5),
            solid(rect(10.75, 18, 13.25, 23)), solid(rect(7, 20.75, 17, 23))],
    # the phone menu: three bars, the last one short like the logo's cursor
    "menu": [solid(rect(1, 4, 23, 7)), solid(rect(1, 10.5, 23, 13.5)), solid(rect(10, 17, 23, 20))],
    "close": [line((4, 4), (20, 20)), line((20, 4), (4, 20))],
    "plus": [line((12, 2), (12, 22)), line((2, 12), (22, 12))],
    "chev": [line((15.5, 4.5), (8, 12), (15.5, 19.5))],
    # ── the النوخذة screens ──
    "download": [line((12, 1.5), (12, 15)), line((5.5, 9), (12, 15.5), (18.5, 9)), TRAY],
    "upload": [line((12, 16.5), (12, 3)), line((5.5, 9), (12, 2.5), (18.5, 9)), TRAY],
    "print": [line((6.5, 8), (6.5, 2.5), (17.5, 2.5), (17.5, 8)),
              line((5.5, 17.5), (2.5, 17.5), (2.5, 8.5), (21.5, 8.5), (21.5, 17.5), (18.5, 17.5)),
              ring(rect(6.5, 14, 17.5, 21.5))],
    "refresh": [line((20.5, 13), (20.5, 15.5), (15.5, 20.5), (8.5, 20.5), (3.5, 15.5), (3.5, 8.5), (8.5, 3.5),
                     (15, 3.5), (19.5, 8)), line((20.5, 1.5), (20.5, 8.5), (13.5, 8.5))],
    "search": [ring(oct_(2.5, 2.5, 16.5, 16.5, 4.5)), line((14.5, 14.5), (22, 22), w=3.5)],
    "eye": [ring([(2.2, 12), (7.5, 5.5), (16.5, 5.5), (21.8, 12), (16.5, 18.5), (7.5, 18.5)]),
            solid(oct_(9, 9, 15, 15, 1.8))],
    "handset": [solid(HANDSET)],
    "pin": [ring([(12, 21.5), (4.5, 13), (4.5, 7), (9, 2.5), (15, 2.5), (19.5, 7), (19.5, 13)]),
            solid(oct_(9.5, 7, 14.5, 12, 1.4))],
    "box": [ring(rect(2.5, 3.5, 21.5, 8.5)), line((4.5, 8.5), (4.5, 20.5), (19.5, 20.5), (19.5, 8.5)),
            solid(rect(9, 12.5, 15, 14.5))],
    "megaphone": [ring([(3.5, 8.5), (8, 8.5), (17.5, 3.5), (17.5, 19.5), (8, 14.5), (3.5, 14.5)]),
                  line((7.5, 15), (9.5, 21.5), (13.5, 21.5)), solid(rect(20.5, 9, 22.5, 14))],
    "warning": [ring([(12, 3.5), (21.5, 20.5), (2.5, 20.5)]), solid(rect(10.8, 9.5, 13.2, 14)),
                solid(rect(10.8, 15.5, 13.2, 17.5))],
    "check": [line((3, 12), (9.5, 18.5), (21, 6), w=3.5)],
    "user": [ring(oct_(7.5, 2.5, 16.5, 11, 2.7)), line((2.5, 22.5), (2.5, 19), (6, 15.5), (18, 15.5), (21.5, 19),
                                                       (21.5, 22.5))],
    "gear": [ring(oct_(6.5, 6.5, 17.5, 17.5, 3.2)), solid(rect(10, 1, 14, 5.5)), solid(rect(10, 18.5, 14, 23)),
             solid(rect(1, 10, 5.5, 14)), solid(rect(18.5, 10, 23, 14)),
             line((3.7, 3.7), (7.5, 7.5), w=3.5), line((20.3, 3.7), (16.5, 7.5), w=3.5),
             line((3.7, 20.3), (7.5, 16.5), w=3.5), line((20.3, 20.3), (16.5, 16.5), w=3.5)],
    # the cup, its two handles and its foot: the sports platform's mark
    "trophy": [ring([(5, 3), (19, 3), (19, 8.5), (16, 13), (8, 13), (5, 8.5)]),
               line((5, 5), (2.5, 5), (2.5, 8.5), (5, 8.5)), line((19, 5), (21.5, 5), (21.5, 8.5), (19, 8.5)),
               solid(rect(10.5, 13, 13.5, 17.5)), solid(rect(6.5, 17.5, 17.5, 21.5))],
    # a checkered flag on its pole: the finish line of the racing game
    "flag": [line((4, 2), (4, 22)), ring(rect(6, 3.5, 21.5, 14.5), 2.5),
             solid(rect(9, 5.5, 12, 8.5)), solid(rect(15, 5.5, 18, 8.5)), solid(rect(12, 8.5, 15, 11.5))],
}

# The company page's symbols, and which of them it also needs small.
HOME = ("globe", "phone", "cloud", "delivery", "chart", "report", "anchor", "lock", "mail",
        "whatsapp", "instagram", "shield", "bolt", "send", "mic", "menu-s", "close-s", "chev",
        "trophy", "flag")
SMALL = ("mail", "send", "whatsapp", "instagram")

# The app screens carry their own sprite (each page stands alone), written
# between the two markers. "-s" is the small form, for 14-18px.
APP = {
    "nokhatha.html": ("anchor", "chart", "delivery", "report", "check-s", "warning-s", "download-s", "chev"),
    "nizam.html": ("anchor", "chart", "report", "delivery", "megaphone", "whatsapp", "instagram",
                   "mail", "download-s", "print-s", "refresh-s", "search-s", "eye-s", "check-s",
                   "warning-s", "handset-s", "pin-s", "box-s", "delivery-s", "upload-s", "plus", "chev"),
    "admin.html": ("anchor", "chart", "user", "delivery", "report", "gear", "refresh-s",
                   "download-s", "upload-s", "warning-s"),
}
START, END = "<!-- icons:start (design/icons.py) -->", "<!-- icons:end -->"

# The four service icons with a moving part are drawn inline in the page (a
# `<use>` clone cannot be animated part by part): a still body and one part
# carrying the class the stylesheet animates.
INLINE = {
    # a terminal with the logo's own prompt; the cursor blinks
    "software": ([ring(oct_(2.5, 3.5, 21.5, 20.5, 2.5)), line((6.5, 8.5), (10, 12), (6.5, 15.5), w=2.5)],
                 ("cursor", [solid(rect(12, 14, 17, 16.5))])),
    "ai": ([ring(oct_(5.5, 5.5, 18.5, 18.5, 2))]
           + [solid(rect(x, y, x + D, y + 3)) for x in (8, 14) for y in (1, 20)]
           + [solid(rect(x, y, x + 3, y + D)) for y in (8, 14) for x in (1, 20)],
           ("spark", [solid([(12, 8.5), (15.5, 12), (12, 15.5), (8.5, 12)])])),
    "design": ([ring([(16.5, 2.8), (21.2, 7.5), (9, 19.7), (3.2, 20.8), (4.3, 15)], 2.5),
                line((13, 6.3), (17.7, 11), w=2.5)],
               ("draw", '<path class="draw" fill="none" stroke="currentColor" stroke-width="2.5"'
                        ' d="M13 21.5H23"/>')),
    "games": ([ring([(6.5, 5.5), (17.5, 5.5), (21.5, 9.5), (21.5, 18), (19.5, 19.5), (15.5, 15.5), (8.5, 15.5),
                     (4.5, 19.5), (2.5, 18), (2.5, 9.5)]),
               solid(rect(6, 9.5, 11, 11.5)), solid(rect(7.5, 8, 9.5, 13)),
               solid(rect(13, 10.5, 15, 12.5)), solid(rect(16, 8.5, 18, 10.5))], None),
}


def num(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def d_of(rings, closed=True):
    return "".join("M" + "L".join(f"{num(x)} {num(y)}" for x, y in r) + ("Z" if closed else "") for r in rings)


def paths(parts, small=False):
    out = []
    for kind, rings, w, fine in parts:
        if small and fine:
            continue
        if kind == "solid":
            out.append(f'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="{d_of(rings)}"/>')
        else:
            # a sharp point is cut off square, as the logo's letters are
            out.append(f'<path fill="none" stroke="currentColor" stroke-width="{num(w)}" stroke-linecap="butt" '
                       f'stroke-linejoin="miter" stroke-miterlimit="2" d="{d_of(rings, kind == "ring")}"/>')
    return "".join(out)


def inline_body(name):
    body, extra = INLINE[name]
    s = paths(body)
    if extra:
        cls, shape = extra
        s += shape if isinstance(shape, str) else f'<g class="{cls}">{paths(shape)}</g>'
    return s


def symbol(sid):
    name, small = (sid[:-2], True) if sid.endswith("-s") else (sid, False)
    return f'<symbol id="i-{sid}" viewBox="0 0 24 24">{paths(ICONS[name], small)}</symbol>'


def render(html):
    """The company page with every icon redrawn from the tables above."""
    for name in HOME:
        pat = re.compile(rf'<symbol id="i-{name}" viewBox="[^"]*">.*?</symbol>', re.S)
        assert len(pat.findall(html)) == 1, f"symbol i-{name}"
        new = symbol(name)
        if name in SMALL:
            html = re.sub(rf'\s*<symbol id="i-{name}-s" viewBox="[^"]*">.*?</symbol>', "", html, flags=re.S)
            new += "\n    " + symbol(name + "-s")
        html = pat.sub(lambda _: new, html)
    for name in INLINE:
        pat = re.compile(rf'(<svg class="ic" data-icon="{name}"[^>]*>).*?(</svg>)', re.S)
        assert len(pat.findall(html)) == 1, f"inline icon {name}"
        html = pat.sub(lambda m: m.group(1) + inline_body(name) + m.group(2), html)
    return html


def render_app(html, ids):
    """An app page with its sprite rewritten between the markers."""
    assert html.count(START) == 1 and html.count(END) == 1, "sprite markers"
    sprite = ('\n  <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">\n    '
              + "\n    ".join(symbol(i) for i in ids) + "\n  </svg>\n  ")
    return html[:html.index(START) + len(START)] + sprite + html[html.index(END):]


if __name__ == "__main__":
    pages = {PAGE: render}
    pages.update({PAGE.parent / f: (lambda h, i=ids: render_app(h, i)) for f, ids in APP.items()})
    stale = []
    for path, draw in pages.items():
        now = path.read_text(encoding="utf-8")
        want = draw(now)
        if now != want:
            stale.append(path.name)
            if "--check" not in sys.argv:
                path.write_text(want, encoding="utf-8")
    if "--check" in sys.argv:
        print("differs from design/icons.py: " + ", ".join(stale) if stale else "the icons are current")
        sys.exit(1 if stale else 0)
    print("icons written" + (f" to {', '.join(stale)}" if stale else " — nothing changed"))
