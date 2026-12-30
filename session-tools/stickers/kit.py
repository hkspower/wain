"""Drawing kit for the sticker pack: lettering as outlines (HarfBuzz shapes the Arabic), and a few shapes."""
import io, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import ControlBoundsPen

D = "/home/user/wain/src/app/fonts/files/"
FILES = {"barlow": ("barlow-condensed-latin-b3f56918", None), "barlowi": ("barlow-condensed-latin-d185da32", None), "barlow6": ("barlow-condensed-latin-28c6fc47", None), "barlowi6": ("barlow-condensed-latin-84398719", None),
         "plex": ("ibm-plex-sans-arabic-arabic-07d5e74e", None), "cairo": ("cairo-arabic-695c59aa", {"wght": 900}), "cairol": ("cairo-latin-b653a0c9", {"wght": 900}), "naskh": ("noto-naskh-arabic-arabic-9ade8141", {"wght": 700}),
         "kufi": ("reem-kufi-arabic-1240318a", {"wght": 700}), "alex": ("alexandria-arabic-313baf6f", {"wght": 850}), "alexl": ("alexandria-latin-446ea6b7", {"wght": 850}), "dela": ("dela-gothic-one-latin-0d554f41", None)}
_f = {}


def font(k):
    if k not in _f:
        extra = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts", k + ".ttf")
        if k not in FILES:
            _f[k] = hb.Font(hb.Face(open(extra, "rb").read())); return _f[k]
        name, var = FILES[k]; t = TTFont(D + name + ".woff2"); t.flavor = None; b = io.BytesIO(); t.save(b); f = hb.Font(hb.Face(b.getvalue()))
        if var:
            f.set_variations(var)
        _f[k] = f
    return _f[k]


def n(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def shape(s, k, size, track=0.0, digits=False):
    f = font(k); buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties()
    if digits:
        buf.direction = "ltr"
    hb.shape(f, buf, {"kern": True, "liga": True}); u = size / f.face.upem; w = 0.0; run = []; rtl = buf.direction == "rtl"
    for i, p in zip(buf.glyph_infos, buf.glyph_positions):
        if i.codepoint == 0:
            raise ValueError(f"{k} has no glyph for {s[i.cluster]!r} in {s!r}")
        run.append((i.codepoint, w + p.x_offset * u, p.y_offset * u)); w += p.x_advance * u + (0 if rtl else track)
    return run, w - (0 if rtl or not run else track), u


def text(s, k, size, x=0, y=0, at="middle", track=0.0, skew=0.0):
    """(path data, left, right) of a line set at (x, y). `track` is extra space a letter, in units. A
    number inside an Arabic line reads left to right, as it must. Refuses a glyph the font has not got."""
    import re
    f = font(k); parts = [s]
    if re.search("[\u0621-\u064a]", s):
        parts = re.findall("[0-9\u0660-\u0669]+|[^0-9\u0660-\u0669]+", s)[::-1]      # right to left on the page
    runs = [shape(p, k, size, track, bool(re.fullmatch("[0-9\u0660-\u0669]+", p))) for p in parts]; w = sum(r[1] for r in runs)
    x0 = x - (w / 2 if at == "middle" else w if at == "end" else 0); pen = SVGPathPen(None, ntos=n); at_x = x0
    for run, rw, u in runs:
        for g, dx, dy in run:
            f.draw_glyph_with_pen(g, TransformPen(pen, (u, 0, u * skew, -u, at_x + dx, y - dy)))
        at_x += rw
    return pen.getCommands(), x0, x0 + w


def fit(s, k, size, room, track=0.0):
    """The size at which a line fits a room."""
    _, a, b = text(s, k, size, track=track)
    return size if b - a <= room else size * room / (b - a)


def ink(s, k, size, **kw):
    """The box of the ink itself: (x0, y0, x1, y1)."""
    from fontTools.svgLib.path import parse_path
    d, *_ = text(s, k, size, **kw); p = ControlBoundsPen(None); parse_path(d, p); return p.bounds


def path(d, fill="none", stroke=None, sw=0, extra=""):
    return f'<path d="{d}" fill="{fill}"' + (f' stroke="{stroke}" stroke-width="{n(sw)}" stroke-linejoin="round" stroke-linecap="round"' if stroke else "") + (f" {extra}" if extra else "") + "/>"


def letters(s, k, size, x, y, fill, edge=None, ew=0, at="middle", track=0.0, skew=0.0):
    """A line of lettering with a dark (or light) edge under it, as cut vinyl has."""
    d, a, b = text(s, k, size, x, y, at, track, skew)
    return (path(d, edge, edge, ew) if edge else "") + path(d, fill)


def poly(pts, close=True):
    return "M" + "L".join(f"{n(x)} {n(y)}" for x, y in pts) + ("Z" if close else "")


def rrect(x, y, w, h, r):
    return f"M{n(x + r)} {n(y)}H{n(x + w - r)}A{n(r)} {n(r)} 0 0 1 {n(x + w)} {n(y + r)}V{n(y + h - r)}A{n(r)} {n(r)} 0 0 1 {n(x + w - r)} {n(y + h)}H{n(x + r)}A{n(r)} {n(r)} 0 0 1 {n(x)} {n(y + h - r)}V{n(y + r)}A{n(r)} {n(r)} 0 0 1 {n(x + r)} {n(y)}Z"


def circle(cx, cy, r):
    return f"M{n(cx - r)} {n(cy)}A{n(r)} {n(r)} 0 1 1 {n(cx + r)} {n(cy)}A{n(r)} {n(r)} 0 1 1 {n(cx - r)} {n(cy)}Z"


def ar(num):
    return "".join("٠١٢٣٤٥٦٧٨٩"[int(c)] if c.isdigit() else c for c in str(num))


def svg(w, h, body, title):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n(w)} {n(h)}" width="{n(w)}" height="{n(h)}" role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'


# ---- shapes with curves in them -------------------------------------------------------------------
class Warp:
    """A pen that bends an outline: every point goes through `f(x, y)`, curves cut fine enough to follow."""
    def __init__(self, out, f, step=9.0):
        self.o, self.f, self.s = out, f, step

    def moveTo(self, p):
        self.p = p; self.o.moveTo(self.f(*p))

    def lineTo(self, p):
        a, b = self.p, p; k = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / self.s))
        for i in range(1, k + 1):
            self.o.lineTo(self.f(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k))
        self.p = p

    def qCurveTo(self, *ps):
        from fontTools.pens.basePen import decomposeQuadraticSegment
        for c, e in decomposeQuadraticSegment(ps):
            a = self.p; k = max(3, int((math.hypot(c[0] - a[0], c[1] - a[1]) + math.hypot(e[0] - c[0], e[1] - c[1])) / self.s))
            for i in range(1, k + 1):
                t = i / k; self.o.lineTo(self.f((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * e[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * e[1]))
            self.p = e

    def curveTo(self, c1, c2, e):
        a = self.p; k = max(4, int((math.hypot(c1[0] - a[0], c1[1] - a[1]) + math.hypot(c2[0] - c1[0], c2[1] - c1[1]) + math.hypot(e[0] - c2[0], e[1] - c2[1])) / self.s))
        for i in range(1, k + 1):
            t = i / k; u = 1 - t
            self.o.lineTo(self.f(*(u ** 3 * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t ** 3 * e[j] for j in (0, 1))))
        self.p = e

    def closePath(self):
        self.o.closePath()

    def endPath(self):
        self.o.endPath()


def bend(d, f, step=5.0):
    from fontTools.svgLib.path import parse_path
    pen = SVGPathPen(None, ntos=n); parse_path(d, Warp(pen, f, step)); return pen.getCommands()


def ring_text(s, k, size, cx, cy, r, mid=-90, track=0.0, inside=False):
    """A line set round a circle. `mid` is where its middle sits, in degrees; `inside`: read from below, along the bottom."""
    d, a, b = text(s, k, size, 0, 0, "middle", track); t0 = math.radians(mid)
    if inside:
        return bend(d, lambda x, y: (cx + (r + y) * math.cos(t0 - x / r), cy + (r + y) * math.sin(t0 - x / r)))
    return bend(d, lambda x, y: (cx + (r - y) * math.cos(t0 + x / r), cy + (r - y) * math.sin(t0 + x / r)))


def star(cx, cy, r, points=5, inner=0.42, turn=-90):
    return poly([(cx + (r if i % 2 == 0 else r * inner) * math.cos(math.radians(turn + i * 180 / points)), cy + (r if i % 2 == 0 else r * inner) * math.sin(math.radians(turn + i * 180 / points))) for i in range(2 * points)])


def die(paths, w=22, color="#ffffff"):
    """The white cut line round a drawing: the same outline, fattened, behind it."""
    return f'<g fill="{color}" stroke="{color}" stroke-width="{n(2 * w)}" stroke-linejoin="round" stroke-linecap="round">' + "".join(f'<path d="{p}"/>' for p in paths) + "</g>"


def grad(id_, a, b, x2=0, y2=1):
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'


def clip(id_, d, body):
    return f'<clipPath id="{id_}"><path d="{d}"/></clipPath><g clip-path="url(#{id_})">{body}</g>'


def union(*ds):
    """One clean outline round overlapping shapes, whichever way each was drawn: what a cutter needs."""
    import pathops
    from fontTools.svgLib.path import parse_path
    ops = pathops.Path()
    for d in ds:
        one = pathops.Path(); parse_path(d, one.getPen()); one.simplify(fix_winding=True, keep_starting_points=False)
        ops = pathops.op(ops, one, pathops.PathOp.UNION) if len(list(ops.segments)) else one
    pen = SVGPathPen(None, ntos=n); ops.draw(pen); return pen.getCommands()


def minus(a, b):
    import pathops
    from fontTools.svgLib.path import parse_path
    P = []
    for d in (a, b):
        one = pathops.Path(); parse_path(d, one.getPen()); P.append(one)
    pen = SVGPathPen(None, ntos=n); pathops.op(P[0], P[1], pathops.PathOp.DIFFERENCE).draw(pen); return pen.getCommands()


def crescent(cx, cy, r, dx=0.42, dy=-0.26, k=0.88):
    return minus(circle(cx, cy, r), circle(cx + dx * r, cy + dy * r, k * r))


# ---- second round: depth ----------------------------------------------------------------------------
def aff(d, a=1, b=0, c=0, dd=1, e=0, f=0):
    """An outline moved, turned or slanted: x' = a x + c y + e, y' = b x + dd y + f."""
    from fontTools.svgLib.path import parse_path
    pen = SVGPathPen(None, ntos=n); parse_path(d, TransformPen(pen, (a, b, c, dd, e, f))); return pen.getCommands()


def move(d, x, y, s=1.0, r=0.0):
    c, k = math.cos(math.radians(r)) * s, math.sin(math.radians(r)) * s; return aff(d, c, k, -k, c, x, y)


def flip(d, cx):
    return aff(d, -1, 0, 0, 1, 2 * cx, 0)


def meet(a, b):
    import pathops
    from fontTools.svgLib.path import parse_path
    P = []
    for d in (a, b):
        one = pathops.Path(); parse_path(d, one.getPen()); P.append(one)
    pen = SVGPathPen(None, ntos=n); pathops.op(P[0], P[1], pathops.PathOp.INTERSECTION).draw(pen); return pen.getCommands()


_g = [0]


def shade(a, b, x2=0, y2=1, mid=None):
    """A gradient, declared where it is used: (definition, fill)."""
    _g[0] += 1; i = f"q{_g[0]}"; m = f'<stop offset="{mid[0]}" stop-color="{mid[1]}"/>' if mid else ""
    return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/>{m}<stop offset="1" stop-color="{b}"/></linearGradient>', f"url(#{i})"


def block(d, face, side, edge="#14161a", depth=(9, 11), white=17, ew=9, bevel=3.0, hi="#ffffff", lo=None, mid=None, rim=None):
    """Lettering or a shape as a solid block: white cut line, dark edge, side walls, a shaded face, and a lit bevel."""
    d = union(d); k = max(4, int(max(map(abs, depth)) / 2.2)); ex = union(*[aff(d, e=depth[0] * i / k, f=depth[1] * i / k) for i in range(k + 1)])
    df, fill = shade(*face, mid=mid) if isinstance(face, tuple) else ("", face); b = path(ex, "#ffffff", "#ffffff", 2 * (white + ew / 2)) if white else ""
    b += path(ex, edge, edge, 2 * ew) + (path(ex, "none", rim, 3) if rim else "") + path(ex, side) + df + path(d, fill)
    if bevel:
        b += path(minus(d, aff(d, e=bevel * .7, f=bevel)), hi, extra='opacity=".62"') + path(minus(d, aff(d, e=-bevel * .7, f=-bevel)), lo or side, extra='opacity=".5"')
    return b


def dots(x0, y0, x1, y1, step, r0, r1, turn=0.0):
    """A halftone field: dots that shrink from left to right."""
    out = ""; row = 0; y = y0
    while y <= y1:
        x = x0 + (step / 2 if row % 2 else 0)
        while x <= x1:
            r = r0 + (r1 - r0) * (x - x0) / max(1, x1 - x0)
            if r > .6:
                out += circle(x, y, r)
            x += step
        y += step * .87; row += 1
    return out


def blade(x0, y0, x1, y1, w, bend_=0.0, tip=.02, w1=None):
    """A long tapered blade from a fat end to a point, bowed by `bend_`: a feather, a tear, a flame's tongue."""
    dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy); nx, ny = -dy / L, dx / L; mx, my = x0 + dx * .5 + nx * bend_, y0 + dy * .5 + ny * bend_; w1 = w1 or w * .72
    return f"M{n(x0 + nx * w / 2)} {n(y0 + ny * w / 2)}Q{n(mx + nx * w1 / 2)} {n(my + ny * w1 / 2)} {n(x1)} {n(y1)}Q{n(mx - nx * w1 / 2)} {n(my - ny * w1 / 2)} {n(x0 - nx * w / 2)} {n(y0 - ny * w / 2)}Z"


def cutline(w, *ds):
    """The line a cutter follows: the shapes grown by `w` and every gap inside filled."""
    import pathops
    from fontTools.svgLib.path import parse_path
    a = pathops.Path(); parse_path(union(*ds), a.getPen()); b = pathops.Path(a); b.stroke(2 * w, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4); b.convertConicsToQuads(.2)
    r = pathops.op(a, b, pathops.PathOp.UNION); r.simplify(fix_winding=True, keep_starting_points=False); cs = list(r.contours); big = max(cs, key=lambda c: abs(c.area)); out = pathops.Path()
    for c in cs:
        if (c.area > 0) == (big.area > 0):
            c.draw(out.getPen())
    pen = SVGPathPen(None, ntos=n); out.draw(pen); return pen.getCommands()
