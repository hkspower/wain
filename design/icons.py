#!/usr/bin/env python3
"""Draw the company page's icons the way the logo's letters are drawn.

The owner's logo builds ALMUHALLAB from solid angular shapes cut into
horizontal stripes. Each icon here is the same: a flat shape with chamfered
corners, sliced into eight bars. The slicing is done to the geometry itself —
no mask, pattern or clip reference — so it renders identically wherever a
`<use>` lands.

    python3 design/icons.py           # write the icons into index.html
    python3 design/icons.py --check   # exit 1 if the page has drifted

Grid: 24 wide, 23 tall. Six bars of 3 units with a 1-unit gap, so at 24px
they fall on whole pixels. Icons printed at 14-16px use the `-s` form, the same
shape unsliced: bars that thin turn to grey.
"""
import pathlib
import re
import sys

PAGE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab" / "index.html"
BARS = [(y, y + 3) for y in range(0, 23, 4)]


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def oct_(x0, y0, x1, y1, c):
    """A rectangle with its corners cut, like the logo's C, O and D."""
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c),
            (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


# An icon is a list of layers. A layer is a list of rings: the first is the
# shape, any others are holes cut out of it. Layers paint over one another.
ICONS = {
    "globe": [[oct_(0, 0, 24, 23, 7), oct_(3.5, 3, 20.5, 20, 5)],
              [rect(10.5, 1, 13.5, 22)],
              [rect(1, 8, 23, 11)], [rect(1, 16, 23, 19)]],
    "phone": [[oct_(4, 0, 20, 23, 3), rect(7, 4, 17, 16), rect(10, 17, 14, 19)]],
    "cloud": [[[(3, 20), (0, 17), (0, 13), (3, 10), (6, 10), (6, 8), (9, 5), (10, 3),
                (15, 3), (18, 6), (19, 9), (21, 9), (24, 12), (24, 17), (21, 20)]]],
    "delivery": [[rect(0, 3, 14, 17)],
                 [[(15.5, 9), (20, 9), (24, 13), (24, 17), (15.5, 17)],
                  [(17, 12), (20, 12), (22, 14), (17, 14)]],
                 [oct_(2, 15, 9, 23, 2), rect(4.5, 18, 6.5, 20)],
                 [oct_(15, 15, 22, 23, 2), rect(17.5, 18, 19.5, 20)]],
    "chart": [[rect(0, 15, 6, 23)], [rect(9, 9, 15, 23)], [rect(18, 0, 24, 23)]],
    "report": [[[(3, 0), (15, 0), (21, 6), (21, 23), (3, 23)],
                [(13, 0), (15, 0), (15, 6), (21, 6), (21, 8), (13, 8)],
                rect(7, 15, 9, 20), rect(11, 12, 13, 20), rect(15, 11, 17, 20)]],
    "anchor": [[oct_(8.5, 0, 15.5, 8, 2), rect(11, 3, 13, 5)],
               [rect(10.5, 7, 13.5, 23)],
               [rect(5, 9, 19, 11)],
               [[(0, 12), (6, 12), (4, 14), (5.5, 17), (10.5, 19), (13.5, 19), (18.5, 17),
                 (20, 14), (18, 12), (24, 12), (23.5, 17), (20, 21), (14, 23), (10, 23),
                 (4, 21), (.5, 17)]]],
    "lock": [[[(6, 10), (6, 4), (10, 0), (14, 0), (18, 4), (18, 10), (15, 10), (15, 5),
               (13, 3), (11, 3), (9, 5), (9, 10)]],
             [oct_(2, 9, 22, 23, 2),
              [(10, 14), (14, 14), (14, 17), (13, 17), (13, 20), (11, 20), (11, 17), (10, 17)]]],
    "mail": [[oct_(0, 3, 24, 20, 2),
              [(2, 3), (5, 3), (12, 9), (19, 3), (22, 3), (12, 12)]]],
    "whatsapp": [[oct_(1, 0, 23, 21, 6),
                  [(7, 5), (10, 5), (11, 9), (9.5, 10.5), (13.5, 14.5), (15, 13),
                   (18, 14), (18, 17), (16, 17), (13, 16), (8, 11), (7, 8)]],
                 [[(3, 15), (8, 20), (0, 23)]]],
    "instagram": [[oct_(0, 0, 24, 23, 5), oct_(3, 3, 21, 20, 3)],
                  [oct_(7, 6, 17, 17, 3), oct_(10, 9, 14, 14, 1)],
                  [rect(16, 3, 19, 5)]],
    "shield": [[[(12, 0), (23, 3), (22, 13), (18, 19), (12, 23), (6, 19), (2, 13), (1, 3)],
                [(6, 11), (8, 9), (11, 12), (16, 6), (18, 8), (11, 16)]]],
    "bolt": [[[(12, 0), (2, 13), (10, 13), (8, 23), (22, 9), (14, 9), (18, 0)]]],
    "send": [[[(24, 0), (13, 23), (9, 13), (0, 9)],
              [(9, 12), (17, 5), (19, 7), (10.5, 14)]]],
    "mic": [[oct_(8, 0, 16, 14, 3)],
            [[(3, 9), (6, 9), (6, 13), (9, 16), (15, 16), (18, 13), (18, 9), (21, 9),
              (21, 14), (16, 19), (8, 19), (3, 14)]],
            [rect(10.5, 18, 13.5, 23)],
            [rect(6, 21, 18, 23)]],
    # the phone menu: three bars, the last one short like the logo's cursor
    "menu": [[rect(0, 3, 24, 6.5)], [rect(0, 10.25, 24, 13.75)], [rect(10, 17.5, 24, 21)]],
    "close": [[[(4, 2), (12, 10), (20, 2), (22, 4), (14, 12), (22, 20), (20, 22), (12, 14),
                (4, 22), (2, 20), (10, 12), (2, 4)]]],
    # ── the النوخذة screens ──
    "download": [[rect(10, 0, 14, 12)], [[(4, 8), (20, 8), (12, 16)]],
                 [rect(1, 16, 4, 23)], [rect(20, 16, 23, 23)], [rect(1, 20, 23, 23)]],
    "upload": [[[(12, 0), (20, 8), (4, 8)]], [rect(10, 7, 14, 16)],
               [rect(1, 16, 4, 23)], [rect(20, 16, 23, 23)], [rect(1, 20, 23, 23)]],
    "print": [[rect(6, 0, 18, 7)], [oct_(0, 8, 24, 19, 2), rect(18, 12, 21, 15), rect(5, 16, 19, 19)],
              [rect(6, 16, 18, 23)]],
    "refresh": [[[(13, 2), (8, 2), (2, 8), (2, 15), (8, 21), (16, 21), (22, 15), (22, 12), (18, 12),
                  (18, 14), (14, 17), (10, 17), (6, 13), (6, 10), (10, 6), (13, 6)]],
                [[(12, 0), (22, 4), (12, 9)]]],
    "search": [[oct_(1, 0, 17, 16, 5), oct_(4.5, 4, 13.5, 12, 2.5)],
               [[(12, 15), (16, 11), (23, 19), (20, 23)]]],
    "eye": [[[(0, 11.5), (7, 4), (17, 4), (24, 11.5), (17, 19), (7, 19)], oct_(8, 6, 16, 17, 3)],
            [rect(10, 8, 14, 15)]],
    "handset": [[[(2, 1), (8, 1), (10, 8), (7, 11), (13, 17), (16, 14), (23, 16), (23, 22), (19, 23),
                  (12, 21), (3, 12), (1, 5)]]],
    "pin": [[[(12, 23), (4, 12), (4, 6), (9, 0), (15, 0), (20, 6), (20, 12)], oct_(9, 4, 15, 12, 2)]],
    "box": [[rect(0, 4, 24, 8)], [rect(2, 8, 22, 23), rect(9, 12, 15, 15)]],
    "megaphone": [[[(2, 8), (7, 8), (17, 1), (21, 1), (21, 22), (17, 22), (7, 15), (2, 15)]],
                  [[(6, 15), (11, 15), (12, 23), (8, 23)]]],
    "warning": [[[(12, 0), (24, 23), (0, 23)], rect(10.5, 8, 13.5, 15), rect(10.5, 17, 13.5, 19)]],
    "check": [[[(1, 12), (5, 8), (9, 12), (19, 2), (23, 6), (9, 20)]]],
    "user": [[oct_(7, 0, 17, 11, 4)], [[(2, 23), (2, 17), (7, 12), (17, 12), (22, 17), (22, 23)]]],
    "gear": [[oct_(4, 3.5, 20, 19.5, 5), oct_(9, 8, 15, 15, 2)], [rect(10, 0, 14, 4)],
             [rect(10, 19, 14, 23)], [rect(0, 8, 4, 15)], [rect(20, 8, 24, 15)]],
}

# The company page's symbols, and which of them it also needs unsliced.
HOME = ("globe", "phone", "cloud", "delivery", "chart", "report", "anchor", "lock", "mail",
        "whatsapp", "instagram", "shield", "bolt", "send", "mic", "menu-s", "close-s")
SOLID = ("mail", "send", "whatsapp", "instagram")

# The app screens carry their own sprite (each page stands alone), written
# between the two markers. "-s" is the unsliced form, for 14-18px.
APP = {
    "nokhatha.html": ("anchor", "chart", "delivery", "report", "check-s", "warning-s", "download-s"),
    "nizam.html": ("anchor", "chart", "report", "delivery", "megaphone", "whatsapp", "instagram",
                   "mail", "download-s", "print-s", "refresh-s", "search-s", "eye-s", "check-s",
                   "warning-s", "handset-s", "pin-s", "box-s", "delivery-s"),
    "admin.html": ("anchor", "chart", "user", "delivery", "report", "gear", "refresh-s",
                   "download-s", "upload-s", "warning-s"),
}
START, END = "<!-- icons:start (design/icons.py) -->", "<!-- icons:end -->"

# The four service icons with a moving part are drawn inline in the page (a
# `<use>` clone cannot be animated part by part): a still body and one part
# carrying the class the stylesheet animates.
INLINE = {
    "software": ([[oct_(0, 0, 10.5, 11, 2)], [oct_(13.5, 0, 24, 11, 2)], [oct_(0, 12, 10.5, 23, 2)]],
                 # three squares of four: a loading mark, turned a quarter at a time
                 ("spin", [[rect(13.5, 12.5, 18, 17)], [rect(19.5, 12.5, 24, 17)],
                           [rect(13.5, 18.5, 18, 23)]], False)),
    "ai": ([[oct_(3, 3, 21, 20, 2), rect(6.5, 7, 17.5, 16)],
            [rect(7, 0, 10, 2)], [rect(14, 0, 17, 2)], [rect(7, 21, 10, 23)], [rect(14, 21, 17, 23)],
            [rect(0, 8, 2, 11)], [rect(0, 12, 2, 15)], [rect(22, 8, 24, 11)], [rect(22, 12, 24, 15)]],
           ("spark", [[[(12, 8), (15.5, 11.5), (12, 15), (8.5, 11.5)]]], True)),
    "design": ([[[(16, 0), (23, 7), (9, 21), (0, 23), (2, 14)],
                 [(4, 12), (11, 19), (10, 20), (3, 13)]]],
               ("draw", '<path class="draw" fill="none" stroke="currentColor" stroke-width="2"'
                        ' d="M13 22H23"/>', None)),
    "games": ([[[(5, 3), (19, 3), (24, 9), (24, 19), (21, 21), (17, 17), (7, 17), (3, 21),
                 (0, 19), (0, 9)],
                [(6, 4), (9, 4), (9, 8), (12, 8), (12, 11), (9, 11), (9, 15), (6, 15),
                 (6, 11), (3, 11), (3, 8), (6, 8)],
                rect(18, 8, 21, 11), rect(14, 12, 17, 15)]], None),
}


def clip(ring, y, keep_below):
    """The part of a polygon on one side of the line y (Sutherland-Hodgman)."""
    inside = (lambda p: p[1] >= y) if keep_below else (lambda p: p[1] <= y)
    out = []
    for i, cur in enumerate(ring):
        prev = ring[i - 1]
        if inside(cur) != inside(prev):
            t = (y - prev[1]) / (cur[1] - prev[1])
            out.append((prev[0] + t * (cur[0] - prev[0]), y))
        if inside(cur):
            out.append(cur)
    return out


def area(ring):
    return abs(sum(ring[i - 1][0] * p[1] - p[0] * ring[i - 1][1]
                   for i, p in enumerate(ring))) / 2


def num(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def d_of(rings):
    return "".join("M" + "L".join(f"{num(x)} {num(y)}" for x, y in r) + "Z" for r in rings)


def paths(layers, striped=True):
    out = []
    for layer in layers:
        if striped:
            rings = []
            for y0, y1 in BARS:
                for ring in layer:
                    part = clip(clip(ring, y0, True), y1, False)
                    if len(part) > 2 and area(part) > .01:
                        rings.append(part)
        else:
            rings = layer
        out.append(f'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="{d_of(rings)}"/>')
    return "".join(out)


def inline_body(name):
    body, extra = INLINE[name]
    s = paths(body)
    if extra:
        cls, shape, striped = extra
        s += shape if isinstance(shape, str) else f'<g class="{cls}">{paths(shape, striped)}</g>'
    return s


def symbol(sid):
    name, solid = (sid[:-2], True) if sid.endswith("-s") else (sid, False)
    return f'<symbol id="i-{sid}" viewBox="0 0 24 24">{paths(ICONS[name], not solid)}</symbol>'


def render(html):
    """The company page with every icon redrawn from the tables above."""
    for name in HOME:
        pat = re.compile(rf'<symbol id="i-{name}" viewBox="[^"]*">.*?</symbol>', re.S)
        assert len(pat.findall(html)) == 1, f"symbol i-{name}"
        new = symbol(name)
        if name in SOLID:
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
