#!/usr/bin/env python3
"""Draw the owner's logo sharp at every size: almuhallab/almuhallab-code.svg.

    pip install numpy potracer          # what this script needs, and nothing else does
    python3 design/logo_trace.py

The logo is `banner.png`, a picture 1672px wide. It is the owner's and is never changed.
In the bar it was shown as a copy shrunk to a tenth, and its scan lines, 12px apart in the
picture, fell between the screen's pixels: some letters came out solid and some striped
(owner's request, 2026-12-22, «improve logo quality»).

So the same logo is taken from the picture as lines. Every edge of the ten large letters is
a straight one, and each is fitted through the picture's own edge pixels, to about a tenth
of a pixel. The small words are traced. The scan lines are laid at one even pitch: two of
them are half filled in the picture, and the rest wander by a pixel.

Ten units of the drawing are one scan line. A width of 128, 192 or 256px is therefore a
whole number of half pixels to a line, and the lines come out even. The suite draws this
file over banner.png and fails if they are not the same logo.
"""
import pathlib
import subprocess

import numpy as np
import potrace

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
AMBER, WHITE = "#f2b24a", "#ffffff"
TOP, FOOT = 269.85, 444.31                 # the large letters, in the picture's pixels
WIDE, HIGH = 1280, 360


def picture():
    raw = subprocess.run(["convert", str(SITE / "banner.png"), "-depth", "8", "ppm:-"], capture_output=True, check=True).stdout
    _, size, _, data = raw.split(b"\n", 3)
    w, h = map(int, size.split())
    a = np.frombuffer(data, "u1").reshape(h, w, 3).astype(float)
    white = np.clip((a[..., 2] - .30 * a[..., 0]) / (255 * .70), 0, 1)
    white[white < .12] = 0
    return np.clip(a[..., 0] / 244 - white, 0, 1), white


def runs(v):
    """Where a row of pixels is on, to a fraction of a pixel."""
    out, i, n = [], 0, len(v)
    while i < n:
        if v[i] < .5:
            i += 1
            continue
        j = i
        while j + 1 < n and v[j + 1] >= .5:
            j += 1
        out.append((i if i == 0 else i - .5 + (.5 - v[i - 1]) / (v[i] - v[i - 1]), n if j == n - 1 else j + .5 + (v[j] - .5) / (v[j] - v[j + 1])))
        i = j + 1
    return out


def larger(m, k):
    """A mask k times the size, so its edge can be followed inside a pixel."""
    h, w = m.shape
    y, x = (np.arange(h * k) + .5) / k - .5, (np.arange(w * k) + .5) / k - .5
    y0, x0 = np.clip(np.floor(y).astype(int), 0, h - 1), np.clip(np.floor(x).astype(int), 0, w - 1)
    y1, x1 = np.clip(y0 + 1, 0, h - 1), np.clip(x0 + 1, 0, w - 1)
    fy, fx = np.clip(y - y0, 0, 1)[:, None], np.clip(x - x0, 0, 1)[None, :]
    return (m[y0][:, x0] * (1 - fy) + m[y1][:, x0] * fy) * (1 - fx) + (m[y0][:, x1] * (1 - fy) + m[y1][:, x1] * fy) * fx


def letters(amber):
    """The ten large letters, as the straight-edged shapes they are."""
    rows = [y for y in range(270, 446) if np.percentile(amber[y, 262:290], 20) > .93]       # inside a scan line's amber
    edges = lambda a, b: [(y + .5, [(a + l, a + r) for l, r in runs(amber[y, a:b])]) for y in rows]
    first, last = (lambda r: r[0][0]), (lambda r: r[-1][1])

    def line(e, pick, y0, y1):
        p = np.array([(y, pick(r)) for y, r in e if y0 <= y <= y1 and r and pick(r) is not None])
        for _ in range(2):
            a, b = np.polyfit(p[:, 0], p[:, 1], 1)
            off = np.abs(p[:, 1] - a * p[:, 0] - b)
            p = p[off < max(.6, 2.5 * off.mean())]
        return lambda y: a * y + b

    def across(e, pick, y0=271, y1=443):
        return float(np.median([pick(r) for y, r in e if y0 <= y <= y1 and pick(r) is not None]))

    def meet(f, g):
        return (g(0) - f(0)) / ((f(1) - f(0)) - (g(1) - g(0)))

    two = lambda i, j: lambda r: r[i][j] if len(r) == 2 else None
    out = []

    def a_shape(e):
        outer, right = line(e, first, 271, 443), line(e, last, 271, 443)
        il, ir = line(e, two(0, 1), 322, 373), line(e, two(1, 0), 322, 373)
        ll, lr = line(e, two(0, 1), 411, 443), line(e, two(1, 0), 411, 443)
        top = meet(il, ir)
        out.append([(outer(TOP), TOP), (right(TOP), TOP), (right(FOOT), FOOT), (lr(FOOT), FOOT), (lr(405.84), 405.84), (ll(405.84), 405.84), (ll(FOOT), FOOT), (outer(FOOT), FOOT)])
        out.append([(il(top), top), (il(375.24), 375.24), (ir(375.24), 375.24)])

    def l_shape(e, end):
        l, s = across(e, first), across(e, lambda r: r[0][1], 271, 408)
        out.append([(l, TOP), (s, TOP), (s, 412.88), (end(412.88), 412.88), (end(FOOT), FOOT), (l, FOOT)])

    a_shape(edges(70, 252))
    e = edges(252, 378); r = across(e, last, 414); l_shape(e, lambda y: r)
    # M
    e = edges(378, 554)
    l, r = across(e, first), across(e, last)
    il, ir = across(e, lambda r: r[0][1] if len(r) > 2 else None, 380), across(e, lambda r: r[-1][0] if len(r) > 2 else None, 380)
    v1, v2 = line(e, two(0, 1), 271, 349), line(e, two(1, 0), 271, 349)
    w1, w2 = (line(e, lambda r, i=i, j=j: r[i][j] if len(r) > 2 else None, 352, 418) for i, j in ((1, 0), (-2, 1)))
    leg = lambda f, x: (x - f(0)) / (f(1) - f(0))
    out.append([(l, TOP), (v1(TOP), TOP), (v1(meet(v1, v2)), meet(v1, v2)), (v2(TOP), TOP), (r, TOP), (r, FOOT), (ir, FOOT), (ir, leg(w2, ir)),
                (w2(419.1), 419.1), (w1(419.1), 419.1), (il, leg(w1, il)), (il, FOOT), (l, FOOT)])
    # U: its inner corners are cut at 45 degrees, 11px each way
    e = edges(554, 714)
    l, r, il, ir = across(e, first, 271, 404), across(e, last, 271, 404), across(e, two(0, 1), 271, 395), across(e, two(1, 0), 271, 395)
    c1, c2, y, k = line(e, first, 424, 443), line(e, last, 424, 443), 412.93, 11
    out.append([(l, TOP), (il, TOP), (il, y - k), (il + k, y), (ir - k, y), (ir, y - k), (ir, TOP), (r, TOP), (r, leg(c2, r)), (c2(FOOT), FOOT), (c1(FOOT), FOOT), (l, leg(c1, l))])
    # H
    e = edges(714, 866)
    l, r, il, ir = across(e, first), across(e, last), across(e, two(0, 1)), across(e, two(1, 0))
    out.append([(l, TOP), (il, TOP), (il, 339.95), (ir, 339.95), (ir, TOP), (r, TOP), (r, FOOT), (ir, FOOT), (ir, 371.6), (il, 371.6), (il, FOOT), (l, FOOT)])
    a_shape(edges(866, 1034))
    e = edges(1034, 1160); r2 = across(e, last, 414); l_shape(e, lambda y: r2)
    # the third L ends in a slant, beside the A it stands against
    e = edges(1160, 1300)
    slant = line([(y, x[:1]) for y, x in e], last, 414, 443)
    l_shape(e, slant)
    a_shape([(y, [t for t in x if t[0] > slant(y) - 1]) for y, x in edges(1262, 1444)])
    # B: every corner is cut at 45 degrees
    l, n, r1, r2 = across(edges(1440, 1600), first), 1482.85, 1581.7, 1588.15
    out.append([(l, TOP), (1554.55, TOP), (r1, 297), (r1, 341.2), (1570.45, 352.45), (r2, 371), (r2, 416.35), (1560.2, FOOT), (l, FOOT)])
    out.append([(n, 301.06), (1537.6, 301.06), (1545.6, 309.06), (1545.6, 332.1), (1537.6, 340.12), (n, 340.12)])
    out.append([(n, 371.3), (1542.1, 371.3), (1552.3, 381.6), (1552.3, 403.6), (1542.1, 413.83), (n, 413.83)])
    return out


def scan_lines(amber):
    """The pitch of the scan lines, and where the first gap is, from seven upright strokes."""
    stems = [(262, 290), (388, 414), (570, 597), (727, 755), (1044, 1072), (1170, 1197), (1452, 1478)]
    seen = [[(p[1] + q[0]) / 2 + 262 for p, q in zip(r, r[1:])] for r in (runs(amber[262:452, a:b].mean(1)) for a, b in stems)]
    gaps = np.median([g for g in seen if len(g) == 14], 0)
    return np.polyfit(np.arange(14), gaps, 1)


def main():
    amber, white = picture()
    pitch, c = scan_lines(amber)
    gap, s = 3.2, 10 / pitch
    x0, y0 = (81.7 + 1588.2) / 2 - WIDE / 2 / s, c - gap / 2 - pitch
    num = lambda v: f"{v:.2f}".rstrip("0").rstrip(".")
    at = lambda x, y: f"{num((x - x0) * s)} {num((y - y0) * s)}"
    shape = lambda p: "M" + "L".join(at(*q) for q in p) + "Z"
    box = lambda x1, y1, x2, y2: shape([(x1, y1), (x2, y1), (x2, y2), (x1, y2)])

    def traced(m, x1, y1, x2, y2, round_):
        k, out = 6, ""
        put = lambda q: at(q.x / k - 2 + x1, q.y / k - 2 + y1)
        for curve in potrace.Bitmap(larger(np.pad(m[y1:y2, x1:x2], 2), k) <= .5).trace(turdsize=30, alphamax=round_, opticurve=True, opttolerance=.3):
            out += "M" + put(curve.start_point)
            for g in curve.segments:
                out += f"L{put(g.c)}L{put(g.end_point)}" if g.is_corner else f"C{put(g.c1)} {put(g.c2)} {put(g.end_point)}"
            out += "Z"
        return out

    lines = "".join(f"M0 {num(10 * i + 10 * gap / pitch)}H{WIDE}V{10 * i + 10}H0Z" for i in range(16))
    word = "".join(map(shape, letters(amber)))
    rest = box(171.96, 536, 597.36, 539.78) + box(1076.09, 536, 1501.84, 539.78) + traced(amber, 370, 622, 470, 690, .7) + box(1262.62, 630.79, 1288.21, 681.18)
    small = traced(white, 630, 495, 1045, 578, .8) + traced(white, 480, 622, 1250, 690, 1)
    out = SITE / "almuhallab-code.svg"
    out.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDE} {HIGH}" data-from="{num(x0)} {num(y0)} {num(WIDE / s)} {num(HIGH / s)}">'
                   f'<clipPath id="s"><path d="{lines}"/></clipPath><path fill="{AMBER}" fill-rule="evenodd" clip-path="url(#s)" d="{word}"/>'
                   f'<path fill="{AMBER}" d="{rest}"/><path fill="{WHITE}" d="{small}"/></svg>\n', encoding="utf-8")
    print(f"wrote {out.name}: {out.stat().st_size // 1024} KB, scan lines {pitch:.2f}px apart in the picture")


if __name__ == "__main__":
    main()
