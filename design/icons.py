#!/usr/bin/env python3
"""Draw the site's icons: one family, made the way the line is made.

The pages are pills, soft cards, round discs and Alexandria's round letters, so the icons are
drawn the same way (owner's request, 2026-12-22, «make full icons improve»): one even
line on a 24-unit grid, round ends, round corners, and a ring where the thing has a
middle. The set before this one had the logo's cut corners and a heavy stroke, and it
read as noise.

An icon carries no weight of its own. A page gives it a size (`--s`) and its line comes
out 1.75px on the screen whatever that size is, so the mark in a button and the mark in
a disc are drawn by the same hand. There is no small form to keep in step.

Which icons a page carries is found, not listed: whatever it uses and nothing else. The
company page used to ship seventeen that only other scripts read.

    python3 design/icons.py           # write the icons into the pages
    python3 design/icons.py --check   # exit 1 if a page has drifted

Other scripts take a shape from here with `symbol(name)` or `ICONS[name]`.
"""
import math
import pathlib
import re
import sys

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
PAGES = ("index.html", "nokhatha.html", "nizam.html", "admin.html")
# what an icon needs from the page it stands in (the .ic rule in shared_css.py says the
# same); a picture drawn outside the site sets these and a stroke-width itself
LINE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"'


def num(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def path(d):
    return f'<path d="{d}"/>'


def solid(d):
    return f'<path fill="currentColor" stroke="none" d="{d}"/>'


def ring(x, y, r):
    return f'<circle cx="{x}" cy="{y}" r="{r}"/>'


def dot(x, y, r):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="currentColor" stroke="none"/>'


def box(x, y, w, h, r):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>'


def receiver_line(x, y, k):
    """The same receiver as a line, in the family's stroke: the solid one stood out among the lines."""
    return receiver(x, y, k).replace('<path fill="currentColor" stroke-width="' + num(1.5 * k) + '" ',
                                     '<path fill="none" stroke="currentColor" stroke-linejoin="round" ')


def corners(points, r):
    """A closed shape whose corners are arcs of radius r."""
    out = []
    for i, p in enumerate(points):
        a, b = points[i - 1], points[(i + 1) % len(points)]
        u, v = (a[0] - p[0], a[1] - p[1]), (b[0] - p[0], b[1] - p[1])
        lu, lv = math.hypot(*u), math.hypot(*v)
        t = r / math.tan(math.acos((u[0] * v[0] + u[1] * v[1]) / (lu * lv)) / 2)
        s = (p[0] + u[0] / lu * t, p[1] + u[1] / lu * t)
        e = (p[0] + v[0] / lv * t, p[1] + v[1] / lv * t)
        out.append(f"{'L' if i else 'M'}{num(s[0])} {num(s[1])}A{r} {r} 0 0 {int(u[0] * v[1] < u[1] * v[0])} {num(e[0])} {num(e[1])}")
    return "".join(out) + "Z"


def receiver(x, y, k):
    """A telephone's receiver: a handle bowed to the lower left, its ends to the upper right."""
    c, s = math.cos(math.radians(225)), math.sin(math.radians(225))

    def q(a, b):
        return f"{num(x + k * (a * c - b * s))} {num(y + k * (a * s + b * c))}"
    return (f'<path fill="currentColor" stroke-width="{num(1.5 * k)}" d="M{q(-7.6, 3.2)}L{q(-7.6, .8)}C{q(-6.4, -3.4)} {q(6.4, -3.4)} {q(7.6, .8)}'
            f'L{q(7.6, 3.2)}L{q(3.6, 3.2)}L{q(3.4, 1)}C{q(1.6, .1)} {q(-1.6, .1)} {q(-3.4, 1)}L{q(-3.6, 3.2)}Z"/>')


def bubble(x, y, r, tip, start, end):
    """A round speech bubble: a circle opened between two angles, drawn out to a tip."""
    (ax, ay), (bx, by) = ((x + r * math.cos(math.radians(d)), y + r * math.sin(math.radians(d))) for d in (start, end))
    return f"M{num(ax)} {num(ay)}A{r} {r} 0 1 1 {num(bx)} {num(by)}L{tip[0]} {tip[1]}Z"


TRAY = path("M4 16.5v1.5a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-1.5")

ICONS = {
    # ── the company's own mark, from its logo: square ends, never rounded ──
    "prompt": '<path stroke-linecap="square" stroke-linejoin="miter" d="M4 6l6 6-6 6M13 18h7"/>',
    # ── where to reach us ──
    "whatsapp": path(bubble(12.3, 11.7, 9, (3.3, 20.7), 158, 112)) + receiver(12.3, 11.8, .68),
    "instagram": box(3, 3, 18, 18, 5.5) + ring(12, 12, 4) + dot(17, 7, 1.25),
    "mail": box(3, 5, 18, 14, 3) + path("M4 7.6l6.3 5a2.7 2.7 0 0 0 3.4 0l6.3-5"),
    "handset": receiver_line(11.6, 12.4, 1.12),
    # ── what we make ──
    "globe": ring(12, 12, 9) + path("M3 12h18") + path("M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9Z"),
    "phone": box(6, 2.5, 12, 19, 3) + path("M10.5 5.6h3") + path("M11 18.2h2"),
    "bot": box(4, 8, 16, 12, 4) + path("M12 8V5") + dot(12, 3.7, 1.5) + dot(9, 14, 1.3) + dot(15, 14, 1.3),
    "pen": path("M4.2 19.8l1-4.3L16 4.7a2.35 2.35 0 0 1 3.3 3.3L8.5 18.8Z") + path("M13.6 7.1l3.3 3.3"),
    "code": path("M7.5 7l-5 5 5 5") + path("M16.5 7l5 5-5 5") + path("M13.7 4.5l-3.4 15"),
    "cloud": path("M7.2 19a4.7 4.7 0 0 1-.7-9.3 6 6 0 0 1 11.4 1.6A3.9 3.9 0 0 1 17.6 19Z"),
    "blocks": box(3.5, 3.5, 7, 7, 2) + box(13.5, 3.5, 7, 7, 2) + box(3.5, 13.5, 7, 7, 2) + ring(17, 17, 3.5),
    # two points and the way between them
    "flow": ring(5, 6, 2.4) + ring(19, 18, 2.4) + path("M7.4 6h7.1a3 3 0 0 1 0 6h-5a3 3 0 0 0 0 6h7.1"),
    # ── moving about ──
    "menu": path("M4 6.5h16") + path("M4 12h16") + path("M12 17.5h8"),
    "close": path("M6 6l12 12") + path("M18 6L6 18"),
    "chev": path("M15 5l-7 7 7 7"),
    "arrow": path("M20 12H4.5") + path("M11 5.5L4.5 12l6.5 6.5"),       # forward, the way the page reads
    "mic": box(8.5, 2.5, 7, 12, 3.5) + path("M5 11.5a7 7 0 0 0 14 0") + path("M12 18.5v3"),
    # ── النوخذة ──
    "anchor": ring(12, 4.8, 2.3) + path("M12 7.1V21") + path("M7.4 11h9.2") + path("M3.9 13.6A8.3 8.3 0 0 0 12 21a8.3 8.3 0 0 0 8.1-7.4")
              + "".join(f'<path fill="currentColor" stroke-width="1.2" d="{d}"/>' for d in ("M3.7 11.2L2.2 14.7l3.6-.3Z", "M20.3 11.2l1.5 3.5-3.6-.3Z")),
    # the van drives to the left, the way an order moves along its stops
    "delivery": path("M9.5 17V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-.3") + path("M14.8 17H9.2")
                + path("M9.5 9H6.6a2 2 0 0 0-1.6.8l-2.1 2.8a2 2 0 0 0-.4 1.2v1.7A1.5 1.5 0 0 0 4 17h.8") + ring(7, 17.4, 2.2) + ring(17, 17.4, 2.2),
    "chat": path(bubble(12.3, 11.7, 8.7, (3.6, 20.4), 158, 112)) + path("M8.6 10h7.4") + path("M8.6 13.6h4.8"),
    "people": ring(9, 8, 3.3) + path("M3 19.6a6 6 0 0 1 12 0") + path("M15.4 4.9a3.3 3.3 0 0 1 0 6.2") + path("M17.6 14.2a6 6 0 0 1 3.4 5.4"),
    "sliders": path("M4 7.5h8.2") + ring(14.8, 7.5, 2.6) + path("M17.4 7.5H20") + path("M4 16.5h2.6") + ring(9.2, 16.5, 2.6) + path("M11.8 16.5H20"),
    "plus": path("M12 5v14") + path("M5 12h14"),
    "check": path("M4.5 12.8l5 5L19.5 7"),
    "clock": ring(12, 12, 9) + path("M12 6.8V12l3.6 2.1"),
    "download": path("M12 4v11.5") + path("M7 10.6l5 5 5-5") + TRAY,
    "upload": path("M12 15.5V4") + path("M7 9l5-5 5 5") + TRAY,
    "print": path("M7 8V5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 17 5v3")
             + path("M7 17H5.5a2 2 0 0 1-2-2v-4.5A2.5 2.5 0 0 1 6 8h12a2.5 2.5 0 0 1 2.5 2.5V15a2 2 0 0 1-2 2H17") + box(7, 13.5, 10, 7, 1.5),
    "refresh": path("M20 12a8 8 0 1 1-2.34-5.66L20.2 8.8") + path("M20.2 4v4.8h-4.8"),
    "search": ring(10.5, 10.5, 6.5) + path("M15.4 15.4l5.1 5.1"),
    "eye": path("M2.5 12C4.7 7.8 8 5.7 12 5.7s7.3 2.1 9.5 6.3c-2.2 4.2-5.5 6.3-9.5 6.3S4.7 16.2 2.5 12Z") + ring(12, 12, 2.8),
    "pin": path("M12 21.5c4.6-4.5 7-8.3 7-11.5a7 7 0 1 0-14 0c0 3.2 2.4 7 7 11.5Z") + ring(12, 10, 2.4),
    "bag": path("M6 8h12a1 1 0 0 1 1 .9l.9 10.4a2 2 0 0 1-2 2.2H6.1a2 2 0 0 1-2-2.2L5 8.9A1 1 0 0 1 6 8Z") + path("M8.5 11V7a3.5 3.5 0 0 1 7 0v4"),
    "warning": path(corners([(12, 2.6), (22.4, 20.4), (1.6, 20.4)], 2.2)) + path("M12 9.5v4") + dot(12, 17, 1.25),
    # ── read by the pictures and the films, not by a page ──
    "report": path("M13.5 2.5h-6A2.5 2.5 0 0 0 5 5v14a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 19V8Z") + path("M13.5 2.5V8H19") + path("M9 13h6") + path("M9 17h6"),
    "chart": path("M3.5 4v14a2.5 2.5 0 0 0 2.5 2.5h14.5") + path("M7.5 15l3.8-4.4 3.3 2.8 5.4-6.4") + path("M15.9 6.8H20v4.1"),
    "lock": box(4.5, 10.5, 15, 11, 3) + path("M8 10.5V7a4 4 0 0 1 8 0v3.5") + dot(12, 16, 1.5),
    "shield": path("M12 2.8l7.5 2.6v6c0 4.6-2.8 8-7.5 9.8-4.7-1.8-7.5-5.2-7.5-9.8v-6Z") + path("M8.6 12l2.5 2.5 4.4-4.7"),
    "bolt": path("M13 2.5L5 13.5h6L10 21.5l8.5-11.5h-6.5Z"),
}

# names a script puts together while the page runs, which no search of the text can see
BUILT = {"nizam.html": {"whatsapp", "instagram", "mail"}, "nokhatha.html": {"blocks", "chart", "delivery", "report"}}
START, END = "<!-- icons:start (design/icons.py) -->", "<!-- icons:end -->"


def symbol(name):
    return f'<symbol id="i-{name}" viewBox="0 0 24 24">{ICONS[name]}</symbol>'


def used(page, text):
    """The icons a page asks for: by <use>, and by the script's own ic("…")."""
    asked = set(re.findall(r'href="#i-([\w-]+)"', text)) | set(re.findall(r'\bic\((?:[^()"]*\?\s*)?"([\w-]+)"', text))
    asked |= set(re.findall(r'\bic\([^()"]*"[\w-]+"\s*:\s*"([\w-]+)"', text)) | BUILT.get(page, set())
    missing = asked - ICONS.keys()
    assert not missing, f"{page} asks for icons that are not drawn: {', '.join(sorted(missing))}"
    return [n for n in ICONS if n in asked]


def sprite(names, indent="    "):
    return "\n".join(indent + symbol(n) for n in names)


def render(page, text):
    """A page with its sprite rewritten between the two markers."""
    assert text.count(START) == 1 and text.count(END) == 1, f"{page}: the sprite's two markers"
    a, b = text.index(START) + len(START), text.index(END)
    body = sprite(used(page, text[:a] + text[b:]))
    return (text[:a] + '\n  <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">\n'
            + body + "\n  </svg>\n  " + text[b:])


if __name__ == "__main__":
    stale = []
    for page in PAGES:
        f = SITE / page
        now = f.read_text(encoding="utf-8")
        want = render(page, now)
        if now != want:
            stale.append(page)
            if "--check" not in sys.argv:
                f.write_text(want, encoding="utf-8")
    if "--check" in sys.argv:
        print("differs from design/icons.py: " + ", ".join(stale) if stale else "the icons are current")
        sys.exit(1 if stale else 0)
    print("icons written" + (f" to {', '.join(stale)}" if stale else " — nothing changed"))
