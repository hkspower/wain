"""The Night Racers sticker pack: every piece drawn here and written to pack/svg/<sheet>/<id>.svg, with stickers.json beside them."""
import json, os, sys, shutil, math
from kit import *

INK, WHITE, EMBER, RED, GREEN = "#14161a", "#f6f7f4", "#ff5a1f", "#c1121f", "#007a3d"
CARS = [("black-demon", "Black Demon", "الشيطان الأسود", 95, "#0b0a0d"), ("zeta-300-gtr", "Zeta 300 GTR", "زيتا ٣٠٠ جي تي آر", 84, "#3b2a5a"), ("efreet-rx-kai", "Efreet RX Kai", "عفريت آر إكس كاي", 72, "#6e5530"),
        ("sahara-v12", "Sahara V12", "صحارى في ١٢", 78, "#d8c9a0"), ("falcon-720", "Falcon 720", "الصقر ٧٢٠", 53, "#742d3a"), ("storm-s8", "Storm S8", "عاصفة إس ٨", 75, "#1f2933"),
        ("anniversary-30", "Bareed 30 Anniversary", "بريد ٣٠ الذكرى", 30, "#f2f2ee"), ("kaiju-r", "Kaiju R", "كايجو آر", 79, "#4a68a8"), ("efreet-rx", "Efreet RX", "عفريت آر إكس", 80, "#b06a52"),
        ("zeta-300", "Zeta 300", "زيتا ٣٠٠", 31, "#1f4a3f"), ("gulf-coupe-rs", "Gulf Coupe RS", "كوبيه الخليج آر إس", 28, "#3f6b72"), ("salmiya-turbo", "Salmiya Turbo GT", "تيربو السالمية جي تي", 19, "#96819e"),
        ("hawally-2t", "Hawally Sport 2T", "حولي سبورت ٢ تي", 51, "#a88c4a"), ("deera-sedan", "Deera Sedan", "سيدان الديرة", 45, "#34495e"), ("jahra-pickup", "Jahra Pickup", "ونيت الجهراء", 57, "#6e7f8d"),
        ("sharq-hatch", "Sharq Hatch", "شرق هاتش", 32, "#6f8a6a"), ("wain-special", "Wain Special", "وين سبيشال", 29, "#f2f4f7")]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pack"); ITEMS = []


def add(sheet, id_, en, w, h, body, cm, place, ground="any", arabic=""):
    """One sticker. `cm` is its printed width; `place` is where it goes; `ground` is the paint it is made for."""
    d = os.path.join(OUT, "svg", sheet); os.makedirs(d, exist_ok=True)
    import re
    for i in set(re.findall(r'id="([^"]+)"', body)):      # names of gradients and clips are the sticker's own
        body = body.replace(f'id="{i}"', f'id="{id_}-{i}"').replace(f"url(#{i})", f"url(#{id_}-{i})")
    open(os.path.join(d, id_ + ".svg"), "w").write(svg(w, h, body, en))
    ITEMS.append(dict(id=id_, sheet=sheet, name=en, ar=arabic, w=round(w), h=round(h), cm=[cm, round(cm * h / w, 1)], place=place, ground=ground))


# ---- 1. Numbers -----------------------------------------------------------------------------------
def roundel(num):
    c = 256; b = path(circle(c, c, 250), "#ffffff") + path(circle(c, c, 236), INK) + path(circle(c, c, 216), WHITE) + path(circle(c, c, 202), "none", INK, 4, 'opacity=".55"')
    if num is not None:
        b += letters(str(num), "barlow", 262, c, 312, INK) + letters(ar(num), "plex", 88, c, 420, INK)
    return b


def numbers():
    for cid, en, a, num, col in CARS:
        add("numbers", f"number-{num}", f"{num}, {en}", 512, 512, roundel(num), 34, "Door, both sides", arabic=ar(num))
    add("numbers", "number-blank", "Blank number disc", 512, 512, roundel(None), 34, "Door: add any digits from the kit")
    for i in range(10):
        for k, ch, f, size, y in (("latin", str(i), "barlow", 300, 262), ("arabic", ar(i), "plex", 270, 250)):
            d, x0, x1 = text(ch, f, size, 0, y); w = max(150, x1 - x0 + 60); d, *_ = text(ch, f, size, w / 2, y)
            add("digits", f"digit-{i}-{k}", f"Digit {ch}", w, 300, path(d, INK, INK, 30) + path(d, "#ffffff"), round(12 * w / 300, 1), "Build your own number", arabic=ch if k == "arabic" else "")


# ---- 2. Names -------------------------------------------------------------------------------------
def names():
    for cid, en, a, num, col in CARS:
        for tone, fill, edge in (("light", "#ffffff", INK), ("dark", INK, "#ffffff")):
            label = en.upper(); size = fit(label, "barlow", 118, 930, 13); tr = 13 * size / 118; asz = fit(a, "plex", 76, 930)
            _, x0, x1 = text(label, "barlow", size, 512, 0, track=tr); half = max(150, min(230, (x1 - x0) / 2 * 0.62))
            b = letters(label, "barlow", size, 512, 106, fill, edge, 15, track=tr) + path(rrect(512 - half - 4, 125, 2 * half + 8, 14, 3), edge) + path(rrect(512 - half, 128.5, 2 * half, 7, 1), EMBER) + letters(a, "plex", asz, 512, 205, fill, edge, 13)
            add("names", f"name-{cid}-{tone}", f"{en}, {'white' if tone == 'light' else 'black'}", 1024, 256, b, 86, "Lower door, under the number", "dark" if tone == "light" else "light", a)


# ---- 3. Stripes and side graphics -----------------------------------------------------------------
def swept(y, h, x0, x1, tip):
    return poly([(x0 + tip, y), (x1 - tip, y), (x1, y + h / 2), (x1 - tip, y + h), (x0 + tip, y + h), (x0, y + h / 2)])


def sadu(x0, x1, y0, h, step=64):
    """Al Sadu, the Bedouin weave of Kuwait: rows of triangles and stepped diamonds between plain bands."""
    b = path(rrect(x0, y0, x1 - x0, h, 0), "#8e1420"); m = y0 + h / 2; t = h * 0.13
    for yy in (y0, y0 + h - t):
        b += path(rrect(x0, yy, x1 - x0, t, 0), INK)
        teeth = "".join(poly([(x, yy + t if yy == y0 else yy), (x + step / 4, yy + t * 0.18 if yy == y0 else yy + t * 0.82), (x + step / 2, yy + t if yy == y0 else yy)]) for x in frange(x0, x1, step / 2)); b += path(teeth, "#ffffff")
    b += path(rrect(x0, y0 + t + 3, x1 - x0, 5, 0) + rrect(x0, y0 + h - t - 8, x1 - x0, 5, 0), "#f0a030")
    r = h * 0.27; white, black, core = "", "", ""
    for i, x in enumerate(frange(x0 + step, x1 - step + 1, 2 * step)):
        s = r / 4
        for k in range(4):      # a stepped diamond: four bars, each narrower
            wd = step * 0.92 * (1 - k / 4); white += rrect(x - wd, m - s * (k + 1), 2 * wd, 2 * s * (k + 1), 0) if k == 0 else ""
        white += "".join(rrect(x - step * 0.86 * (1 - k / 4.5), m - s * (k + 1), 2 * step * 0.86 * (1 - k / 4.5), 2 * s * (k + 1), 0) for k in range(1, 4))
        black += "".join(rrect(x - step * 0.52 * (1 - k / 3.4), m - s * (k + 0.9), 2 * step * 0.52 * (1 - k / 3.4), 2 * s * (k + 0.9), 0) for k in range(0, 3)); core += poly([(x - step * 0.2, m), (x, m - r * 0.3), (x + step * 0.2, m), (x, m + r * 0.3)])
    return b + path(white, "#ffffff") + path(black, INK) + path(core, "#f0a030")


def frange(a, b, s):
    v = []
    while a < b - 1e-6:
        v.append(a); a += s
    return v


def skyline(x0, x1, base, k, fill):
    """The Gulf Road at night, left to right: low blocks, Liberation Tower, Al Hamra, the three Kuwait Towers, palms and a dhow."""
    d = ""; U = lambda x: x0 + x * k; Y = lambda y: base - y * k; W = (x1 - x0) / k
    box = lambda x, w, h: rrect(U(x), Y(h), w * k, h * k, 0)
    seed = 7; x = 0.0
    while x < W - 1:
        seed = (seed * 73 + 41) % 997; w = 9 + seed % 13; h = 6 + (seed * 7) % 17; d += box(x, min(w, W - x), h); x += w * 0.96
    # Liberation Tower: a shaft, two decks, a mast.
    t = W * 0.18; d += poly([(U(t - 3.2), Y(0)), (U(t - 1.9), Y(52)), (U(t + 1.9), Y(52)), (U(t + 3.2), Y(0))]) + poly([(U(t - 6), Y(50)), (U(t - 7.4), Y(56)), (U(t + 7.4), Y(56)), (U(t + 6), Y(50))]) + poly([(U(t - 3.4), Y(57)), (U(t - 4.2), Y(61)), (U(t + 4.2), Y(61)), (U(t + 3.4), Y(57))]) + poly([(U(t - 1.2), Y(61)), (U(t), Y(88)), (U(t + 1.2), Y(61))])
    # Al Hamra: the turned tower, one side cut away.
    t = W * 0.31; d += f"M{n(U(t - 8))} {n(Y(0))}L{n(U(t - 6.4))} {n(Y(66))}Q{n(U(t - 1))} {n(Y(76))} {n(U(t + 5.6))} {n(Y(72))}L{n(U(t + 8.4))} {n(Y(0))}Z"
    # The Kuwait Towers.
    t = W * 0.62
    for dx, hh, balls in ((0, 92, ((34, 9.0), (62, 5.0))), (17, 72, ((36, 8.6),)), (30, 56, ())):
        b = 3.0 if dx else 3.6; d += poly([(U(t + dx - b), Y(0)), (U(t + dx), Y(hh)), (U(t + dx + b), Y(0))])
        for y, r in balls:
            d += circle(U(t + dx), Y(y), r * k)
    for p in (0.42, 0.47, 0.80, 0.86, 0.95):
        d += palm(U(W * p), Y(0), 26 * k)
    t = W * 0.90; d += f"M{n(U(t - 11))} {n(Y(9))}Q{n(U(t))} {n(Y(1))} {n(U(t + 12))} {n(Y(11))}L{n(U(t + 9))} {n(Y(3))}Q{n(U(t))} {n(Y(-1))} {n(U(t - 8))} {n(Y(3))}Z" + poly([(U(t - 0.7), Y(6)), (U(t - 0.7), Y(33)), (U(t + 0.7), Y(33)), (U(t + 0.7), Y(6))]) + f"M{n(U(t + 1.4))} {n(Y(32))}Q{n(U(t + 15))} {n(Y(20))} {n(U(t + 11))} {n(Y(11))}L{n(U(t + 1.4))} {n(Y(10))}Z"
    return path(d, fill)


def palm(x, y, h):
    d = f"M{n(x - h * 0.035)} {n(y)}Q{n(x - h * 0.01)} {n(y - h * 0.5)} {n(x - h * 0.02)} {n(y - h * 0.82)}H{n(x + h * 0.02)}Q{n(x + h * 0.04)} {n(y - h * 0.5)} {n(x + h * 0.045)} {n(y)}Z"
    for a, l in ((-168, 0.36), (-142, 0.42), (-112, 0.40), (-90, 0.36), (-68, 0.40), (-38, 0.42), (-12, 0.36)):
        t = math.radians(a); ex, ey = x + math.cos(t) * l * h, y - h * 0.80 + math.sin(t) * l * h * 0.75 + (0.13 * h if abs(math.cos(t)) > 0.5 else 0); mx, my = x + math.cos(t) * l * h * 0.55, y - h * 0.80 + math.sin(t) * l * h * 0.95 - 0.04 * h; q = 0.055 * h
        d += f"M{n(x)} {n(y - h * 0.80)}Q{n(mx)} {n(my - q)} {n(ex)} {n(ey)}Q{n(mx)} {n(my + q)} {n(x)} {n(y - h * 0.78)}Z"
    return d


def stripes():
    W = 2048
    b = path(swept(32, 90, 10, W - 10, 96), INK) + path(swept(136, 72, 10, W - 10, 78), INK) + path(swept(42, 70, 34, W - 34, 78), "#ffffff") + path(swept(146, 52, 34, W - 34, 60), RED)
    add("stripes", "stripe-beltline", "Beltline stripe", W, 240, b, 120, "Along the door line, both sides")
    top = lambda t: 1 if t <= 0.5 else 0.14 + 0.86 * (1 - ((t - 0.5) / 0.5) ** 2 * (3 - 2 * (t - 0.5) / 0.5))
    wedge = lambda y0, y1: poly([(x, y1 - (y1 - y0) * top(x / W)) for x in range(0, W + 1, 32)] + [(W, y1), (0, y1)])
    b = path(wedge(22, 190), INK) + path(wedge(34, 178), "#ffffff") + path(wedge(84, 178), RED) + path(rrect(0, 178, W, 12, 0), "#ffffff") + path(rrect(0, 190, W, 12, 0), INK)
    add("stripes", "stripe-full-side", "Full-length side graphic", W, 224, b, 420, "Nose to tail, both sides")
    h = 72; b = path(rrect(0, 6, W, 3 * h + 12, 0), INK) + path(rrect(0, 12, W, h, 0), GREEN) + path(rrect(0, 12 + h, W, h, 0), "#ffffff") + path(rrect(0, 12 + 2 * h, W, h, 0), "#ce1126") + path(poly([(0, 12), (300, 12 + h), (300, 12 + 2 * h), (0, 12 + 3 * h)]), "#0a0a0a")
    b = f'<clipPath id="k"><path d="{poly([(0, 0), (W - 150, 0), (W, 240), (0, 240)])}"/></clipPath><g clip-path="url(#k)">{b}</g>'
    add("stripes", "stripe-kuwait", "Kuwait colours side band", W, 240, b, 200, "Sill to rear wheel, both sides")
    add("stripes", "stripe-sadu", "Sadu weave band", W, 256, sadu(0, W, 0, 256), 180, "Door to rear wheel, both sides")
    add("stripes", "stripe-sadu-slim", "Sadu weave, slim", W, 128, sadu(0, W, 0, 128, 32), 180, "Roof edge or sill")
    b = path(rrect(0, 196, W, 14, 0), EMBER) + path(rrect(0, 214, W, 10, 0), "#ffffff") + skyline(0, W, 196, 1.95, "#ffffff")
    add("stripes", "stripe-skyline-light", "Gulf Road skyline, white", W, 230, b, 220, "Along the sill, both sides", "dark")
    add("stripes", "stripe-skyline-dark", "Gulf Road skyline, black", W, 230, b.replace('"#ffffff"', f'"{INK}"'), 220, "Along the sill, both sides", "light")
    for id_, en, c in (("twin-orange", "Twin bonnet stripes, orange", "#ee5a24"), ("twin-white", "Twin bonnet stripes, white", "#ffffff"), ("twin-black", "Twin bonnet stripes, black", INK)):
        e = "#ffffff" if c == INK else INK; b = "".join(path(rrect(x, 0, 150, 1100, 0), e) + path(rrect(x + 10, 0, 130, 1100, 0), c) for x in (20, 262))
        add("stripes", f"stripe-{id_}", en, 432, 1100, b, 50, "Bonnet, nose to screen", "light" if c == INK else "dark" if c == "#ffffff" else "any")
    c = 64; b = "".join(path(rrect(x * c, y * c, c, c, 0), INK if (x + y) % 2 else "#ffffff") for x in range(32) for y in range(3)); g = '<linearGradient id="f"><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="m"><rect width="2048" height="192" fill="url(#f)"/></mask>'
    b = "".join(path(rrect(x * c + c * (1 - s) / 2, y * c + c * (1 - s) / 2, c * s, c * s, 0), INK if (x + y) % 2 else "#ffffff") for x in range(32) for y in range(3) for s in [1.0 if x < 12 else max(0.0, 1.0 - (x - 11) / 21)] if s > 0.04)
    add("stripes", "stripe-checker", "Checker that breaks up", W, 192, b, 140, "Front wing to door, both sides")


# ---- 4. Number plates -----------------------------------------------------------------------------
PLATES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "plates.json"))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "plates.json")) else {}


def plates():
    for cid, en, a, num, col in CARS:
        reg = PLATES.get(cid)
        if not reg:
            continue
        b = path(rrect(2, 2, 508, 124, 9), INK) + path(rrect(6, 6, 500, 116, 6), WHITE) + path(rrect(12, 12, 122, 104, 3), "#123a6b") + letters("الليل", "plex", 40, 73, 62, "#ffffff") + letters("NIGHT", "barlow", 25, 73, 96, "#ffffff", track=1) + letters(reg, "barlow", fit(reg, "barlow", 96, 340, 2), 492, 98, INK, at="end", track=2)
        add("plates", f"plate-{reg}", f"Plate {reg}, {en}", 512, 128, b, 52, "Front and rear plate")


SHEETS = [numbers, names, stripes, plates]
if __name__ == "__main__":
    sys.modules["gen"] = sys.modules["__main__"]; import art
    shutil.rmtree(os.path.join(OUT, "svg"), ignore_errors=True)
    import logos, sides
    for f in [lambda: logos.logos(add), lambda: logos.panels(add), lambda: sides.sides(add)] + SHEETS + art.SHEETS:
        f()
    json.dump(ITEMS, open(os.path.join(OUT, "stickers.json"), "w"), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(ITEMS), "stickers:", dict(Counter(i["sheet"] for i in ITEMS)))
