#!/usr/bin/env python3
"""Build the icon pack: every icon the company draws, ready for any app, page or design.

    python3 design/icon_pack.py                 # design/icon-pack: SVG, sprite, sheet, notes
    python3 design/icon_pack.py --zip out.zip   # and one file to send, with the PNGs in it
    python3 design/icon_pack.py --check         # exit 1 if the folder has drifted

The owner's request, 2026-12-23 («create icons pack»). The site's own icons come out of
icons.py as they are; MORE are the ones a shop, a guide to places, a game and an app need
beside them, drawn by the same hand: a grid of 24, one line of 1.75, round ends and round
corners, and a ring where the thing has a middle. When a page needs one of these, it moves
to icons.py and is drawn there.

The PNGs are three hundred files that say nothing the SVGs do not, so they are made for
the zip and are not kept in the folder.
"""
import math
import pathlib
import sys
import zipfile

from icons import ICONS, LINE, box, bubble, corners, dot, path, ring

OUT = pathlib.Path(__file__).resolve().parent / "icon-pack"
BLACK, AMBER, WHITE = "#000000", "#f2b24a", "#ffffff"
PX = 256                                       # a PNG's side: enough for a phone's largest icon


def p(*d):
    return "".join(map(path, d))


def oval(x, y, rx, ry):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}"/>'


def polar(r, deg, x=12, y=12):
    a = math.radians(deg)
    return x + r * math.cos(a), y + r * math.sin(a)


def star():
    return path(corners([polar(9.6 if i % 2 == 0 else 4.5, -90 + 36 * i, 12, 12.6) for i in range(10)], .7))


def gear():
    pts = []
    for i in range(8):
        a = 45 * i
        pts += [polar(7, a - 13), polar(9.4, a - 9), polar(9.4, a + 9), polar(7, a + 13)]
    return path(corners(pts, .7)) + ring(12, 12, 2.9)


def rays(r1, r2, n=8):
    return p(*("M%.2f %.2fL%.2f %.2f" % (*polar(r1, 360 / n * i), *polar(r2, 360 / n * i)) for i in range(n)))


BIN = p("M4.5 6.5h15", "M9 6.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v1.5",
        "M6.5 6.5l.8 12.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12.2", "M10 11v5", "M14 11v5")
def waves(bar=False):
    """Three arcs over a dot. With `bar`, a line crosses them: they run into it and start again after a gap."""
    out = []
    for r in (12.9, 8.6, 4.3):
        run = []
        for a in range(-134, -44):
            x, y = polar(r, a, 12, 18.3)
            past = (x - y + .4) / 2 ** .5                # how far beyond the bar this point is
            if a < -45 and not (bar and 0 < past < 2.7):
                run.append((x, y))
            elif run:
                if len(run) > 5:
                    out.append("M%.2f %.2fA%s %s 0 0 1 %.2f %.2f" % (*run[0], r, r, *run[-1]))
                run = []
    return p(*out, *(["M3.6 4l17 17"] if bar else [])) + dot(12, 18.3, 1.3)


WIFI = waves()
OFFLINE = waves(bar=True)
BALL = path(corners([polar(3.5, -90 + 72 * i) for i in range(5)], .4)) + p(
    *("M%.2f %.2fL%.2f %.2f" % (*polar(3.5, -90 + 72 * i), *polar(8.8, -90 + 72 * i)) for i in range(5)))

MORE = {
    # ── any app ──
    "home": p("M3.8 11.2L12 4l8.2 7.2", "M6 9.6V18.5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9.6", "M9.6 20.5v-3.9a2.4 2.4 0 0 1 4.8 0v3.9"),
    "user": ring(12, 7.3, 3.7) + p("M4.8 20.6a7.2 7.2 0 0 1 14.4 0"),
    "user-plus": ring(9.5, 7.3, 3.6) + p("M3 20.6a6.5 6.5 0 0 1 13 0", "M19 7.5v5.6", "M16.2 10.3h5.6"),
    "bell": p("M5 17.5c1-1.2 1.4-2.6 1.4-4.2V11a5.6 5.6 0 0 1 11.2 0v2.3c0 1.6.4 3 1.4 4.2Z", "M10 20.6a2.3 2.3 0 0 0 4 0", "M12 5.4V3.5"),
    "settings": gear(),
    "trash": BIN,
    "copy": box(8.5, 8.5, 12, 12, 2.5) + p("M5.5 15.5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2"),
    "link": p("M10 14.2a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.2 1.2", "M14 9.8a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1.2-1.2"),
    "share": ring(6, 12, 2.6) + ring(17.6, 5.9, 2.6) + ring(17.6, 18.1, 2.6) + p("M8.3 10.8l7-3.7", "M8.3 13.2l7 3.7"),
    "filter": path(corners([(3.4, 4.8), (20.6, 4.8), (14, 12.8), (14, 20.4), (10, 18.2), (10, 12.8)], 1)),
    "sort": p("M7 4.5v15", "M3.5 16L7 19.5l3.5-3.5", "M13.5 6h7", "M13.5 11h5", "M13.5 16h3"),
    "list": p("M9 6.5h11.5", "M9 12h11.5", "M9 17.5h11.5") + dot(4.6, 6.5, 1.3) + dot(4.6, 12, 1.3) + dot(4.6, 17.5, 1.3),
    "more": dot(5, 12, 1.7) + dot(12, 12, 1.7) + dot(19, 12, 1.7),
    "minus": p("M5 12h14"),
    "up": p("M12 20V4.5", "M5.5 11L12 4.5l6.5 6.5"),
    "down": p("M12 4v15.5", "M5.5 13l6.5 6.5 6.5-6.5"),
    "expand": p("M14.5 4H20v5.5", "M20 4l-6.3 6.3", "M9.5 20H4v-5.5", "M4 20l6.3-6.3"),
    "external": p("M14 4h6v6", "M20 4l-8.8 8.8", "M18 14v4.5a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2H10"),
    "info": ring(12, 12, 9) + p("M12 11.4v5.2") + dot(12, 7.9, 1.25),
    "help": ring(12, 12, 9) + p("M9.4 9.6a2.6 2.6 0 1 1 3.8 2.3c-.8.4-1.2 1-1.2 1.8") + dot(12, 16.9, 1.25),
    "success": ring(12, 12, 9) + p("M8 12.3l2.8 2.8 5.2-5.6"),
    "error": ring(12, 12, 9) + p("M9 9l6 6", "M15 9l-6 6"),
    "login": p("M14 4h3.5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H14", "M4 12h10.5", "M10.5 8l4 4-4 4"),
    "logout": p("M10 4H6.5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2H10", "M9.5 12H20", "M16 8l4 4-4 4"),
    "key": ring(7.6, 16.4, 4.2) + p("M10.6 13.4L20.2 3.8", "M17.4 6.6l3 3", "M13.7 10.3l2.4 2.4"),
    "wifi": WIFI,
    "offline": OFFLINE,
    "calendar": box(3.5, 5, 17, 15.5, 3) + p("M3.5 10h17", "M8 3v4", "M16 3v4"),
    "clock": ring(12, 12, 9) + p("M12 6.8V12l3.6 2.1"),
    "star": star(),
    "heart": p("M12 20.2C6.6 16.7 3.6 13.4 3.6 9.7A4.5 4.5 0 0 1 12 7.4a4.5 4.5 0 0 1 8.4 2.3c0 3.7-3 7-8.4 10.5Z"),
    "bookmark": p("M6.5 20.3V5.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v14.8L12 16.4Z"),
    "image": box(3.5, 4.5, 17, 15, 3) + ring(15.4, 9.4, 1.9) + p("M3.7 16.8l4-3.9a2 2 0 0 1 2.8 0l6.7 6.5"),
    "camera": p("M8.2 6.5l1-1.7a1.5 1.5 0 0 1 1.3-.8h3a1.5 1.5 0 0 1 1.3.8l1 1.7h2.2a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5h-12A2.5 2.5 0 0 1 3.5 17V9A2.5 2.5 0 0 1 6 6.5Z") + ring(12, 12.8, 3.6),
    "video": box(3, 6, 12.5, 12, 2.5) + path(corners([(15.5, 11), (21, 7.4), (21, 16.6), (15.5, 13)], .8)),
    "play": path(corners([(7.5, 3.8), (20, 12), (7.5, 20.2)], 1.8)),
    "pause": box(6, 4.5, 4.2, 15, 1.6) + box(13.8, 4.5, 4.2, 15, 1.6),
    "volume": path(corners([(3.8, 9.2), (7.4, 9.2), (12.6, 4.8), (12.6, 19.2), (7.4, 14.8), (3.8, 14.8)], .8)) + p("M16 9a4.3 4.3 0 0 1 0 6", "M18.6 6.4a8 8 0 0 1 0 11.2"),
    "folder": p("M3.5 17.5v-11a2 2 0 0 1 2-2h3.4a2 2 0 0 1 1.6.8l1.3 1.7h6.7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"),
    "save": p("M5.5 3.5h9.7a2 2 0 0 1 1.4.6l3.3 3.3a2 2 0 0 1 .6 1.4v9.7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z", "M8 3.5v4.5h6.5V3.5", "M7.5 20.5v-6h9v6"),
    "send": path(corners([(20.6, 3.4), (13.4, 20.4), (10.2, 13.8), (3.6, 10.6)], .9)) + p("M10.2 13.8l4-4"),
    "support": p("M5.1 12v-1a6.9 6.9 0 0 1 13.8 0v1", "M18.9 18.4c-.6 1.2-2 1.7-4 1.7h-1.4") + box(2.9, 12, 4.5, 6.4, 1.9) + box(16.6, 12, 4.5, 6.4, 1.9),
    "qr": box(3.5, 3.5, 6.8, 6.8, 1.6) + box(13.7, 3.5, 6.8, 6.8, 1.6) + box(3.5, 13.7, 6.8, 6.8, 1.6) + p("M13.9 13.9h3.2v3.2", "M20.4 13.9v3.4", "M20.4 20.4h-3.3", "M13.9 20.4v-.2"),
    "scan": p("M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2", "M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2", "M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2", "M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2", "M4 12h16"),
    "sun": ring(12, 12, 4) + rays(7.4, 9.4),
    "moon": p("M20 14.3A8.3 8.3 0 1 1 9.7 4a6.7 6.7 0 0 0 10.3 10.3Z"),
    # ── what a software company makes ──
    "terminal": box(3, 4.5, 18, 15, 3) + p("M7.2 9.4l2.6 2.6-2.6 2.6", "M12.4 14.8h4.4"),
    "desktop": box(3, 4.5, 18, 12.2, 2.5) + p("M12 16.7v3.6", "M8.4 20.3h7.2"),
    "dashboard": box(3.5, 3.5, 7, 9.2, 2) + box(13.5, 3.5, 7, 5.2, 2) + box(13.5, 11.3, 7, 9.2, 2) + box(3.5, 15.3, 7, 5.2, 2),
    "database": oval(12, 6.2, 7.5, 2.8) + p("M4.5 6.2v11.6c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V6.2", "M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8"),
    "server": box(3.5, 4, 17, 7, 2.2) + box(3.5, 13, 17, 7, 2.2) + dot(7.2, 7.5, 1.2) + dot(7.2, 16.5, 1.2) + p("M11.5 7.5h5.5", "M11.5 16.5h5.5"),
    "plug": p("M9 3v4.5", "M15 3v4.5", "M6.5 7.5h11v3.7a5.5 5.5 0 0 1-11 0Z", "M12 16.7V21"),
    "idea": p("M9.2 17.4c0-1.1-.5-2-1.3-2.8a6 6 0 1 1 8.2 0c-.8.8-1.3 1.7-1.3 2.8Z", "M10 20.6h4"),
    "rocket": p("M12 2.8c3 2.3 4.4 5.2 4.4 8.6L15 15.2H9l-1.4-3.8c0-3.4 1.4-6.3 4.4-8.6Z", "M7.7 11.4L5 14v3.6l3.6-2.4", "M16.3 11.4L19 14v3.6l-3.6-2.4", "M12 18.4V21") + dot(12, 9.4, 1.6),
    "target": ring(12, 12, 9) + ring(12, 12, 5) + dot(12, 12, 1.5),
    "growth": p("M3.5 17.5l5.6-5.6a1.4 1.4 0 0 1 2 0l2.3 2.3a1.4 1.4 0 0 0 2 0l5-6.3", "M15.6 7h5v5"),
    "megaphone": p("M5.5 8.4h2.9L18.4 4v15.4L8.4 15H5.5a2 2 0 0 1-2-2v-2.6a2 2 0 0 1 2-2Z", "M7.4 15v3.6a1.9 1.9 0 0 0 3.8 0v-2.4", "M21.4 10v3.4"),
    # ── a shop ──
    "cart": p("M2.8 4.2h1.6a1.6 1.6 0 0 1 1.6 1.2l2 8.8a2 2 0 0 0 2 1.6h7.4a2 2 0 0 0 1.9-1.5L21 8H6.6") + dot(10, 19.6, 1.6) + dot(17.4, 19.6, 1.6),
    "store": p("M4.8 11.4v7.1a2 2 0 0 0 2 2h10.4a2 2 0 0 0 2-2v-7.1", "M5.2 3.5h13.6l1.7 4.9a2.8 2.8 0 0 1-5.6 0 2.9 2.9 0 0 1-5.8 0 2.8 2.8 0 0 1-5.6 0Z", "M9.6 20.5v-3a2.4 2.4 0 0 1 4.8 0v3"),
    "tag": p("M3.5 5.5a2 2 0 0 1 2-2h5.2a2 2 0 0 1 1.4.6l7.8 7.8a2 2 0 0 1 0 2.8l-5.2 5.2a2 2 0 0 1-2.8 0L4.1 12a2 2 0 0 1-.6-1.4Z") + dot(8.1, 8.1, 1.4),
    "card": box(3, 5.5, 18, 13, 2.8) + p("M3 10h18", "M6.8 14.8h3.6"),
    "wallet": p("M4 6.4v11.1A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-6.7a2.5 2.5 0 0 0-2.5-2.5H6A2 2 0 0 1 6 4.3h10a1.5 1.5 0 0 1 1.5 1.5v2.5") + dot(16, 14.2, 1.35),
    "coins": oval(8.6, 7, 5.1, 2.6) + p("M3.5 7v4.6c0 1.4 2.3 2.6 5.1 2.6", "M3.5 11.6v4.6c0 1.4 2.3 2.6 5.1 2.6", "M13.7 7v2.2") + oval(15.4, 12.6, 5.1, 2.6) + p("M10.3 12.6v4.8c0 1.4 2.3 2.6 5.1 2.6s5.1-1.2 5.1-2.6v-4.8"),
    "receipt": p("M5.5 20.6V5.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v15.1l-2.2-1.5-2.1 1.5-2.2-1.5-2.2 1.5-2.1-1.5Z", "M9 8.4h6", "M9 12.4h6"),
    "percent": p("M18.6 5.4L5.4 18.6") + ring(7.4, 7.4, 2.7) + ring(16.6, 16.6, 2.7),
    "gift": box(3.8, 8.6, 16.4, 4.2, 1.4) + p("M5.4 12.8v5.7a2 2 0 0 0 2 2h9.2a2 2 0 0 0 2-2v-5.7", "M12 8.6v11.9", "M12 8.6c-3.8 0-6-.9-6-2.8 0-1.3 1-2.2 2.2-2.2 2 0 3.2 2 3.8 5Z", "M12 8.6c3.8 0 6-.9 6-2.8 0-1.3-1-2.2-2.2-2.2-2 0-3.2 2-3.8 5Z"),
    "package": p("M11 3.3a2 2 0 0 1 2 0l6 3.3a2 2 0 0 1 1 1.8v7.2a2 2 0 0 1-1 1.8l-6 3.3a2 2 0 0 1-2 0l-6-3.3a2 2 0 0 1-1-1.8V8.4a2 2 0 0 1 1-1.8Z", "M4.3 7.4L12 11.7l7.7-4.3", "M12 11.7v9.2", "M8 5l7.8 4.4"),
    "return": p("M4 9h10.6a5.6 5.6 0 0 1 0 11.2H8", "M8.2 4.8L4 9l4.2 4.2"),
    "shirt": p("M8.6 3.6L4.4 5.4a1.6 1.6 0 0 0-.9 1.9l1 3.4 2.7-.6v8.9a1.5 1.5 0 0 0 1.5 1.5h6.6a1.5 1.5 0 0 0 1.5-1.5v-8.9l2.7.6 1-3.4a1.6 1.6 0 0 0-.9-1.9l-4.2-1.8a3.4 3.4 0 0 1-6.8 0Z"),
    "ruler": box(2.8, 8, 18.4, 8, 2) + p("M7 8v3", "M11 8v4", "M15 8v3", "M18.2 8v4"),
    "shoe": p("M20.6 6.6v11a1.6 1.6 0 0 1-1.6 1.6H4.4a1.8 1.8 0 0 1-1.8-1.8c0-2.2 1.1-3.6 3.1-4.2l2.6-.8c1.9-.6 3.2-1.7 4.1-3.4l1.5-2.9c2 1.5 4.6 1.7 6.7.5Z", "M2.9 15.9h17.7", "M10.4 11.5l2.3 2.3"),
    "ball": ring(12, 12, 9) + BALL,
    "dumbbell": p("M7 6v12", "M17 6v12", "M3.4 9v6", "M20.6 9v6", "M7 12h10"),
    # ── places, and Kuwait ──
    "map": p("M9 4.4L4.3 6.3a1.3 1.3 0 0 0-.8 1.2v11.2a.7.7 0 0 0 1 .7L9 17.6l6 2 4.7-1.9a1.3 1.3 0 0 0 .8-1.2V5.3a.7.7 0 0 0-1-.7L15 6.4Z", "M9 4.4v13.2", "M15 6.4v13.2"),
    "compass": ring(12, 12, 9) + path(corners([(16, 8), (13.6, 13.6), (8, 16), (10.4, 10.4)], .6)),
    "towers": p("M8 2.4v2.2", "M8 8.2v1.5", "M8 15.5V21", "M15.4 6.8v2.4", "M15.4 13.8V21", "M20.6 10.6V21", "M3.4 21h18.8") + dot(8, 6.4, 1.8) + ring(8, 12.6, 2.9) + ring(15.4, 11.5, 2.3),
    "dhow": p("M3 14.6c5 1.6 12 1.6 18-1l-2.2 5a2 2 0 0 1-1.8 1.2H7.2a2 2 0 0 1-1.8-1.1Z", "M10.6 15.4V4", "M10.6 4.4c4.6 1.2 7.4 3.6 8.4 7l-8.4 1.4", "M10.6 6.6L6 12.6"),
    "palm": p("M12.4 21c-.8-3.8-.2-7 .9-9.8", "M13.3 11.2C11.4 8 8 7 4.6 8.8", "M13.3 11.2c-.5-3.8-2.9-6.2-6.3-6.4", "M13.3 11.2c.5-3.7 2.9-5.9 6.2-5.7", "M13.3 11.2c2.9-1.6 5.9-.6 7.3 2.4", "M9 21h7"),
    "mosque": p("M2.8 20.5h18.4", "M4.4 20.5v-7h9.6v7", "M4.4 13.5c0-3 2.2-4.4 4.8-6.4 2.6 2 4.8 3.4 4.8 6.4", "M9.2 7.1V4.6", "M9.2 20.5v-3", "M16.8 20.5V9.4l1.8-4.6 1.8 4.6v11.1"),
    "sea": p("M3 7c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0", "M3 12c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0", "M3 17c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0"),
    "beach": p("M3.4 12.4a8.7 8.7 0 0 1 17.2 0Z", "M8.5 12.4c0-3.7 1.3-6.7 3.5-8.5 2.2 1.8 3.5 4.8 3.5 8.5", "M12 12.4v8.2", "M7 20.6h10"),
    "coffee": p("M4.8 9h11.4v6a4.5 4.5 0 0 1-4.5 4.5H9.3A4.5 4.5 0 0 1 4.8 15Z", "M16.2 10.4h1.3a2.6 2.6 0 0 1 0 5.2h-1.3", "M8.4 3.4v2.4", "M12.6 3.4v2.4"),
    "food": p("M8 11v9.5", "M5.4 3.5v4.4a2.6 2.6 0 0 0 5.2 0V3.5", "M8 3.5v4", "M18.4 20.5v-6.7h-2.9V8.6c0-2.6 1-4.4 2.9-5.1Z"),
    "ticket": p("M3.5 9V7.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2V9a3 3 0 0 0 0 6v1.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V15a3 3 0 0 0 0-6Z", "M14 5.7v1.8", "M14 11v2", "M14 16.5v1.8"),
    "car": p("M4 16.4v-3.2a2 2 0 0 1 .2-.8l1.7-4.3A2.8 2.8 0 0 1 8.5 6.3h7a2.8 2.8 0 0 1 2.6 1.8l1.7 4.3a2 2 0 0 1 .2.8v3.2a.6.6 0 0 1-.6.6H4.6a.6.6 0 0 1-.6-.6Z", "M4.6 11.8h14.8", "M6.4 17v2", "M17.6 17v2") + dot(7.4, 14.4, 1.1) + dot(16.6, 14.4, 1.1),
    "parking": box(3.5, 3.5, 17, 17, 4.5) + p("M9.6 17V7.4h3.2a3.1 3.1 0 0 1 0 6.2H9.6"),
    # ── games ──
    "gamepad": p("M7.4 7.5h9.2a5 5 0 0 1 4.9 4.2l.6 3.6a2.4 2.4 0 0 1-4.2 2L15.6 15H8.4l-2.3 2.3a2.4 2.4 0 0 1-4.2-2l.6-3.6a5 5 0 0 1 4.9-4.2Z", "M8.2 9.6v3.2", "M6.6 11.2h3.2") + dot(14.9, 12.4, 1.15) + dot(17.3, 10.4, 1.15),
    "trophy": p("M7.2 4h9.6v5.6a4.8 4.8 0 0 1-9.6 0Z", "M7.2 5.8H4.2v.9a3.7 3.7 0 0 0 3 3.6", "M16.8 5.8h3v.9a3.7 3.7 0 0 1-3 3.6", "M12 14.4v3", "M8.2 20.5c0-1.9 1.5-3.1 3.8-3.1s3.8 1.2 3.8 3.1Z"),
    "crown": path(corners([(3.2, 6.4), (8, 10.2), (12, 4), (16, 10.2), (20.8, 6.4), (19.4, 16), (4.6, 16)], .8)) + p("M5 19.4h14"),
    "medal": ring(12, 8.9, 5.6) + p("M8.5 13.4L7.2 21l4.8-2.7 4.8 2.7-1.3-7.6"),
    "flag": p("M5.4 21V3.4", "M5.4 4.4h11.4a1 1 0 0 1 .9 1.5L15.4 9l2.3 3.1a1 1 0 0 1-.9 1.5H5.4"),
    "timer": ring(12, 13.4, 7.6) + p("M12 9.2v4.2", "M9.8 2.6h4.4", "M18.2 6.6l1.4-1.4"),
    "dice": box(3.8, 3.8, 16.4, 16.4, 4.2) + dot(8.4, 8.4, 1.35) + dot(15.6, 8.4, 1.35) + dot(12, 12, 1.35) + dot(8.4, 15.6, 1.35) + dot(15.6, 15.6, 1.35),
    "quiz": path(bubble(12.3, 11.7, 8.7, (3.6, 20.4), 158, 112)) + p("M10.1 9.8a2.2 2.2 0 1 1 3.3 1.9c-.8.4-1.1.9-1.1 1.6") + dot(12.3, 15.9, 1.2),
    "speed": p("M5.2 19.2a9 9 0 1 1 13.6 0", "M12 14.2l3.8-4.2") + dot(12, 14.2, 1.6),
    "road": p("M8 4L4.4 20.5", "M16 4l3.6 16.5", "M12 4.4v2.8", "M12 10.4v3.2", "M12 16.8v3.6"),
}

# what each is called and where it stands on the sheet
NAMES = [
    ("المهلب كود والتواصل", "prompt علامة_الشعار whatsapp واتساب instagram انستغرام mail البريد handset هاتف chat محادثة support دعم send إرسال megaphone إعلان"),
    ("ما نصنعه", "globe موقع phone جوال bot ذكاء_اصطناعي pen تصميم code برمجة cloud سحابة blocks نظام flow أتمتة terminal طرفية desktop حاسوب dashboard لوحة database بيانات server خادم plug ربط idea فكرة rocket إطلاق target هدف growth نمو"),
    ("كل تطبيق", "home الرئيسية menu القائمة close إغلاق search بحث plus إضافة minus إنقاص check تم success نجح error خطأ warning تنبيه info معلومة help مساعدة chev التالي arrow تقدّم up أعلى down أسفل expand تكبير external فتح_خارجي "
                "user حساب user-plus حساب_جديد people أشخاص login دخول logout خروج lock قفل key مفتاح shield حماية bell إشعار settings إعدادات sliders ضبط filter تصفية sort ترتيب list قائمة more المزيد trash حذف copy نسخ link رابط share مشاركة "
                "download تنزيل upload رفع save حفظ print طباعة refresh تحديث folder مجلد report ملف chart رسم_بياني calendar تقويم clock وقت star نجمة heart مفضّل bookmark حفظ_لاحق eye عرض image صورة camera كاميرا video فيديو play تشغيل pause إيقاف volume صوت mic ميكروفون "
                "qr رمز_QR scan مسح wifi اتصال offline بلا_إنترنت bolt سرعة"),
    ("متجر", "cart سلة bag كيس store متجر tag سعر card بطاقة wallet محفظة coins نقود receipt فاتورة percent خصم gift هدية package طرد delivery توصيل return إرجاع shirt ملابس ruler مقاس shoe حذاء ball كرة dumbbell رياضة"),
    ("أماكن والكويت", "pin مكان map خريطة compass بوصلة towers أبراج_الكويت dhow بوم palm نخلة mosque مسجد sea بحر beach شاطئ sun نهار moon ليل coffee قهوة food طعام ticket تذكرة car سيارة road طريق parking موقف anchor مرساة"),
    ("ألعاب", "gamepad لعبة trophy كأس crown تاج medal ميدالية flag علم_السباق timer مؤقّت dice نرد quiz سؤال speed عدّاد"),
]
ALL = {**ICONS, **MORE}
SHEET = [(title, [(w[i], w[i + 1].replace("_", " ")) for i in range(0, len(w), 2)]) for title, w in ((t, s.split()) for t, s in NAMES)]


def svg(name, colour="currentColor", px=None):
    size = f' width="{px}" height="{px}"' if px else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"{size} {LINE.replace("currentColor", colour)} stroke-width="1.75">'
            f'{ALL[name].replace("currentColor", colour)}</svg>\n')


def sprite():
    return ('<svg xmlns="http://www.w3.org/2000/svg">\n' + "\n".join(f'  <symbol id="{n}" viewBox="0 0 24 24">{ALL[n]}</symbol>' for n in sorted(ALL)) + "\n</svg>\n")


def readme():
    return f"""# حزمة أيقونات المهلب كود

{len(ALL)} أيقونة بخط واحد وشبكة واحدة، للمواقع والتطبيقات والألعاب والتصاميم. رُسمت كلها للمهلب كود،
فاستعملها في أي مشروع لك بلا إذن ولا ذكر مصدر.

| المجلد | ما فيه | متى تستعمله |
|---|---|---|
| `svg/` | ملف لكل أيقونة، حادّ بأي حجم | المواقع والتطبيقات، وFigma وIllustrator |
| `sprite.svg` | كلها في ملف واحد | موقع يعرض أيقونات كثيرة |
| `png/black` `png/amber` `png/white` | صور {PX}×{PX} بخلفية شفافة (في الملف المضغوط) | Canva والعروض والصور |
| `preview.png` | كل أيقونة واسمها | لتختار |

## الاستعمال

في صفحة، تأخذ الأيقونة لون الكلام الذي تقف معه:

```html
<svg width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  <use href="sprite.svg#cart"/>
</svg>
```

- **الحجم**: من 16 بكسل فأكثر. وليبقَ الخط بسماكة واحدة على الشاشة اجعل `stroke-width` يساوي `42 ÷ الحجم`: ‏1.75 عند 24، و2.1 عند 20، و1.3 عند 32.
- **اللون**: أسود أو عنبري `{AMBER}` أو أبيض. العنبري على الأبيض لا يُقرأ: ضعه على أسود.
- **القرص**: قرص أسود، والأيقونة عنبرية بنصف قطره تقريباً: 40 للقرص و22 للأيقونة.
- **الاتجاه**: `arrow` و`chev` يشيران إلى اليسار لأن العربية تمضي يساراً. في صفحة إنجليزية اقلبهما.

`whatsapp` و`instagram` علامتان لأصحابهما: استعملهما للدلالة على حسابك هناك فقط.

الأيقونات مرسومة في `design/icons.py` و`design/icon_pack.py`، وهذا المجلد يُكتب منهما.
"""


def shoot(html, width, scale, cells=None):
    """Drawn by the browser the tests use: the whole page, or a picture of each 64px cell of it."""
    from playwright.sync_api import sync_playwright
    from _browser import find_chrome
    page = OUT.parent / ".sheet.html"                       # beside the fonts and the logo it names
    page.write_text(html, encoding="utf-8")
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=find_chrome())
            g = b.new_context(viewport={"width": width, "height": 800}, device_scale_factor=scale).new_page()
            g.goto(page.as_uri())
            g.evaluate("document.fonts.ready")
            if cells is None:
                return g.screenshot(full_page=True)
            across = width // 64
            return [g.screenshot(full_page=True, omit_background=True,
                                 clip={"x": i % across * 64, "y": i // across * 64, "width": 64, "height": 64}) for i in range(cells)]
    finally:
        page.unlink()


def sheet():
    groups = "".join(f"<h2>{t} <small>{len(l)}</small></h2><ul>" + "".join(
        f'<li><i>{svg(n, AMBER, 26)}</i><b>{ar}</b><small dir="ltr">{n}</small></li>' for n, ar in l) + "</ul>" for t, l in SHEET)
    return f"""<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>
@font-face {{ font-family: Alexandria; font-weight: 400 800; src: url("../almuhallab/fonts/alexandria-arabic.woff2"); unicode-range: U+0600-06FF; }}
@font-face {{ font-family: Alexandria; font-weight: 400 800; src: url("../almuhallab/fonts/alexandria-latin.woff2"); unicode-range: U+0000-00FF; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; padding: 40px; background: #fff; color: #111317; font: 400 14px/1.5 Alexandria; }}
header {{ display: flex; align-items: center; justify-content: space-between; padding: 24px 32px; border-radius: 28px; background: #000; color: #fff; }}
header img {{ width: 224px; }} header p {{ margin: 0; font-size: 24px; font-weight: 800; }}
h2 {{ margin: 32px 0 12px; font-size: 20px; }} h2 small {{ color: #45494f; font-size: 14px; font-weight: 400; }}
ul {{ display: grid; grid-template-columns: repeat(9, 1fr); gap: 12px; margin: 0; padding: 0; list-style: none; }}
li {{ display: grid; justify-items: center; gap: 2px; padding: 14px 4px 10px; border: 1.5px solid #dfe2e6; border-radius: 16px; text-align: center; }}
i {{ display: grid; place-items: center; width: 52px; height: 52px; margin-bottom: 6px; border-radius: 50%; background: #000; }}
b {{ font-size: 13px; }} li small {{ color: #45494f; font-size: 12px; }}
</style><header><p>{len(ALL)} أيقونة، بخط واحد</p><img src="../almuhallab/almuhallab-code.svg"></header>{groups}"""


def files():
    return {**{f"svg/{n}.svg": svg(n) for n in ALL}, "sprite.svg": sprite(), "README.md": readme()}


def pack(target):
    """One file to send: the folder, and every icon as a picture in three colours."""
    names = sorted(ALL)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        def put(name, body):
            entry = zipfile.ZipInfo(f"almuhallab-icons/{name}", (2026, 1, 1, 0, 0, 0))
            entry.external_attr, entry.compress_type = 0o644 << 16, zipfile.ZIP_DEFLATED
            z.writestr(entry, body)
        for name, body in files().items():
            put(name, body)
        put("preview.png", (OUT / "preview.png").read_bytes())
        for colour, ink in (("black", BLACK), ("amber", AMBER), ("white", WHITE)):
            grid = '<body style="margin:0;display:grid;grid-template-columns:repeat(12,64px)">' + "".join(svg(n, ink, 64) for n in names)
            for n, png in zip(names, shoot(grid, 768, PX / 64, len(names))):
                put(f"png/{colour}/{n}.png", png)
    print(f"{target}: {len(ALL)} icons, {pathlib.Path(target).stat().st_size // 1024} KB")


def main():
    listed = [n for _, l in SHEET for n, _ in l]
    assert sorted(listed) == sorted(ALL), f"on the sheet or drawn, not both: {sorted(set(listed) ^ set(ALL))}"
    want = files()
    if "--check" in sys.argv:
        have = {str(f.relative_to(OUT)): f.read_text(encoding="utf-8") for f in OUT.rglob("*") if f.is_file() and f.suffix != ".png"}
        stale = sorted(k for k in want.keys() | have.keys() if want.get(k) != have.get(k))
        print(f"differs from design/icon_pack.py: {', '.join(stale[:6])}" if stale else f"the icon pack is current: {len(ALL)} icons")
        return 1 if stale or not (OUT / "preview.png").exists() else 0
    for f in OUT.rglob("*.svg"):
        f.unlink()
    for name, body in want.items():
        (OUT / name).parent.mkdir(parents=True, exist_ok=True)
        (OUT / name).write_text(body, encoding="utf-8")
    (OUT / "preview.png").write_bytes(shoot(sheet(), 1200, 2))
    print(f"design/icon-pack: {len(ALL)} icons")
    if "--zip" in sys.argv:
        pack(sys.argv[sys.argv.index("--zip") + 1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
