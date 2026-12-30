"""Side graphics: nose to tail, nose at the right. Flip them for the other side; there are no letters in them."""
import random
from kit import *
from beasts import falcon_head, demon, speed_falcon, blade
from logos import box, put, blk, W_, INK
EM = "#ff5a1f"


def lay(add, id_, en, body, sil, cm=230, m=26, ground="any", place="Whole side, both sides: flip it for the other side"):
    b = box(sil); w, h = b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m
    add("sides", f"side-{id_}", en, round(w), round(h), f'<g transform="translate({n(m - b[0])} {n(m - b[1])})">{body}</g>', cm, place, ground)


def ragged(x0, y0, x1, y1, w, rnd, rag=.32, bow=0.0, k=34):
    """A tear in the paint: a blade with torn edges."""
    L = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / L, (y1 - y0) / L; up, dn = [], []
    for i in range(k + 1):
        t = i / k; wid = w * (math.sin(math.pi * min(1, .06 + t * .94)) ** .55) * (1 - .45 * t); b = bow * math.sin(math.pi * t); px, py = x0 + ux * L * t - uy * b, y0 + uy * L * t + ux * b; j = lambda: 1 + rnd.uniform(-rag, rag)
        up.append((px - uy * wid / 2 * j(), py + ux * wid / 2 * j())); dn.append((px + uy * wid / 2 * j(), py - ux * wid / 2 * j()))
    return poly([(x0, y0)] + up[1:-1] + [(x1, y1)] + dn[1:-1][::-1])


def tongue(x, y, L_, h, w):
    """One tongue of fire, blown back to the left."""
    return f"M{n(x)} {n(y - w)}C{n(x - .30 * L_)} {n(y - w - .55 * h)} {n(x - .58 * L_)} {n(y - w + .25 * h)} {n(x - L_)} {n(y - h)}C{n(x - .74 * L_)} {n(y + .10 * h)} {n(x - .50 * L_)} {n(y - .12 * h)} {n(x - .30 * L_)} {n(y + w * .7)}L{n(x)} {n(y + w)}Z"


def sides(add):
    # 1 the falcon, feathers the length of the car
    b, s = speed_falcon(1720, spread=1.05); lay(add, "falcon", "Falcon at full speed", b, s, 260)
    # 2 claws torn through the paint
    rnd = random.Random(7); T = [ragged(1560, 70, 120, 10, 84, rnd, bow=-34), ragged(1610, 170, 0, 130, 104, rnd, bow=-22), ragged(1590, 282, 60, 262, 100, rnd, bow=0), ragged(1530, 384, 230, 392, 78, rnd, bow=20)]; m = put(demon(white=0), 1500, -40, .98)
    a = union(*T); d = cutline(13, a, m[1]); b = path(d, W_) + path(a, EM, EM, 13) + path(a, "#08070a") + path(minus(a, aff(a, e=0, f=9)), "#4a1206") + "".join(path(meet(aff(t, e=10, f=16), t), "#1c1822") for t in T) + m[0]; lay(add, "claws", "Demon claws", b, d, 250)
    # 3 fire
    TG = [(96, 830, 150, 40), (128, 1160, 120, 46), (170, 980, 60, 46), (206, 1560, 96, 50), (250, 1280, 20, 50), (292, 1720, 10, 52), (334, 1330, -40, 48), (374, 1050, -70, 44), (408, 760, -90, 38)]
    def fl(k, dx):
        ds = [f"M{1700 + dx} {y - w}C{n(1700 - .30 * L * k)} {n(y - w - .30 * h)} {n(1700 - .52 * L * k)} {n(y - w * .2 + .30 * h)} {n(1700 - .70 * L * k)} {n(y - .10 * h)}C{n(1700 - .82 * L * k)} {n(y - .38 * h)} {n(1700 - .90 * L * k)} {n(y - .85 * h)} {n(1700 - L * k)} {n(y - h)}C{n(1700 - .86 * L * k)} {n(y - .20 * h + w * .5)} {n(1700 - .55 * L * k)} {n(y + w * .9)} {1700 + dx} {y + w}Z" for y, L, h, w in TG]
        return union(*[aff(d, 1, 0, 0, k ** .35, 0, 252 * (1 - k ** .35)) for d in ds], circle(1690 + dx * .4, 252, 196 * k ** .5))
    f0, f1, f2 = fl(1, 0), fl(.74, 8), fl(.46, 12); d = cutline(10, f0); g0, g1, g2 = shade("#a80f18", "#ff4a12", 1, 0), shade("#ff5a18", "#ffa42e", 1, 0), shade("#ffb92e", "#fff4ae", 1, 0)
    b = path(d, W_) + path(f0, INK, INK, 9) + g0[0] + path(f0, g0[1]) + g1[0] + path(meet(f1, f0), g1[1]) + g2[0] + path(meet(f2, f0), g2[1]) + path(f0, "none", "#ffd27a", 3); lay(add, "fire", "Fire from the front wheel", b, d, 240)
    # 4 shards that break up into dots
    sk = -.55; P = lambda x, y, w, h: poly([(x + sk * -h / 2, y), (x + w + sk * -h / 2, y), (x + w + sk * h / 2, y + h), (x + sk * h / 2, y + h)]); big = [(P(1180, 0, 560, 360), INK), (P(1010, 40, 150, 320), EM), (P(820, 0, 170, 250), INK), (P(760, 250, 210, 110), W_), (P(640, 90, 120, 270), EM), (P(560, 0, 70, 210), W_), (P(430, 150, 150, 210), INK), (P(330, 40, 74, 190), EM), (P(230, 200, 90, 120), W_), (P(170, 90, 34, 130), INK)]
    top = [(P(1230, 0, 34, 360), "#3a3f4a"), (P(1300, 0, 14, 360), W_), (P(1340, 0, 96, 360), EM), (P(1462, 0, 20, 360), W_), (P(1510, 0, 60, 360), "#3a3f4a")]; a = union(*[x[0] for x in big]); d = union(*[cutline(9, x[0]) for x in big]); dt = dots(-230, 30, 260, 340, 27, 1.5, 8.5)
    b = path(d, W_) + path(dt, EM) + "".join(path(x, c) for x, c in big + top) + path(meet(dots(1200, 10, 1740, 350, 21, .5, 7.5), big[0][0]), "#30343e") + path(meet(big[0][0], P(1690, 0, 60, 360)), EM); lay(add, "shards", "Shards", b, union(d, dt), 240)
    # 5 the Gulf: three swells, the front one curling over
    def swell(y, amp, wl, ph, x0=0, x1=1760, base=440):
        pts = f"M{x0} {n(y + amp * math.sin(ph))}"; x = x0; k = 0
        while x < x1:
            pts += f"C{n(x + wl * .28)} {n(y - amp * 1.25)} {n(x + wl * .50)} {n(y - amp * 1.35)} {n(x + wl * .62)} {n(y - amp * .55)}C{n(x + wl * .70)} {n(y + amp * .15)} {n(x + wl * .84)} {n(y + amp * .55)} {n(x + wl)} {n(y + amp * .10)}"; x += wl
        return pts + f"V{base}H{x0}Z"
    env = "M0 440C260 420 420 250 720 170C1020 90 1360 40 1760 20V440Z"; cr = []
    for i, (x, y, z) in enumerate(((1330, 60, 1.35), (930, 150, 1.1), (590, 246, .85), (330, 326, .62))):
        cr.append((aff("M-250 210C-120 200 -70 60 60 10C190 -36 320 22 330 122C334 190 280 228 232 214C274 196 282 150 254 122C216 86 150 104 132 160C120 200 140 226 170 240H-250Z", z, 0, 0, z, x, y), i))
    shape = union(env, *[c for c, _ in cr]); shape = meet(shape, "M0 -40H1760V440H0Z"); d = cutline(10, shape); g = shade("#1d8a98", "#0c3b45"); g2 = shade("#8ff0ee", "#1d8a98"); b = path(d, W_) + g[0] + path(shape, g[1])
    for c, i in cr:
        b += g2[0] * (i == 0) + path(meet(c, shape), g2[1]) + path(meet(minus(c, aff(c, e=14, f=20)), shape), W_) + path("".join(circle(1330 - 400 * i + dx * 1.2, 60 + 92 * i + dy, r) for dx, dy, r in ((300, 40, 11), (336, 74, 8), (326, 10, 7), (356, 40, 5))) if i < 2 else "", W_)
    for y, c, h in ((352, "#ffffff", 9), (380, "#8ff0ee", 14), (410, "#ff6a3a", 30)):
        b += path(meet(bend(rrect(0, y, 1760, h, 0), lambda X, Y: (X, Y + 9 * math.sin(X / 70)), 9), shape), c)
    lay(add, "gulf", "The Gulf in waves", b, d, 220)
    # 6 lightning: one long strike, splitting toward the back
    main = poly([(1760, 30), (1300, 128), (1390, 150), (900, 236), (1000, 262), (430, 338), (520, 358), (0, 430), (560, 400), (470, 380), (1060, 300), (960, 276), (1460, 186), (1370, 164), (1760, 74)]); br = [poly([(1180, 196), (860, 128), (900, 112), (560, 40), (930, 82), (890, 98), (1240, 168)]), poly([(820, 296), (560, 250), (596, 236), (300, 176), (620, 208), (590, 222), (880, 272)]), poly([(1010, 292), (760, 430), (800, 436), (600, 520), (850, 446), (815, 438), (1080, 300)])]
    a = union(main, *br); d = cutline(26, a); gl = shade("#ff9d00", "#fff8c0", 1, 0); b = path(d, W_) + path(cutline(16, a), "#101a26") + path(cutline(8, a), "#3f6fa8") + gl[0] + path(a, gl[1]) + path(minus(a, aff(a, e=-2, f=-6)), "#d97f00", extra='opacity=".7"'); lay(add, "storm", "Lightning", b, d, 230)
    # 7 the desert at sunset
    from gen import palm
    cam = lambda x, y, s: move("M0 0L4 -26Q6 -38 16 -36Q22 -52 32 -38Q40 -52 50 -38Q62 -38 64 -24Q74 -34 74 -50L86 -52L84 -44Q82 -18 64 -12L66 0H61L56 -14H18L10 0Z", x, y, s)
    hill = "M0 330C240 250 420 190 640 214C860 238 980 140 1200 132C1420 124 1560 196 1760 170V400H0Z"; sun = circle(1330, 126, 104); far = union(hill, sun, *[cam(560 + i * 104, 210 + (0, 2, 5, 6, 2)[i], 1.0) for i in range(5)], palm(330, 250, 170), palm(258, 274, 126), "M1010 176L1072 104L1140 158Z"); d = cutline(10, far); gs = shade("#ffe08a", "#ff6a2e"); gh = shade("#f0a04a", "#b8511c")
    b = path(d, W_) + gs[0] + path(sun, gs[1]) + path(union("M1010 176L1072 104L1140 158Z"), "#3a1a0c") + path("M1072 104L1052 170H1088Z", "#7a3a14") + path(union(*[cam(560 + i * 104, 210 + (0, 2, 5, 6, 2)[i], 1.0) for i in range(5)], palm(330, 250, 170), palm(258, 274, 126)), "#3a1a0c") + gh[0] + path(hill, gh[1]) + path("M0 330C240 250 420 190 640 214C560 262 430 300 330 400H0Z", "#ffc27a", extra='opacity=".55"') + path("M700 400C860 300 1060 250 1260 262C1440 274 1600 250 1760 236V400Z", "#8a3412") + path("M700 400C860 300 1060 250 1260 262C1160 300 1080 340 1040 400Z", "#c8622a"); lay(add, "desert", "Desert at sunset", b, d, 220)
    # 8 the weave, breaking up as it goes
    from gen import sadu
    pcs = []; x = 0
    for i, wd in enumerate((36, 52, 70, 96, 126, 170, 230, 900)):
        gap = 40 - i * 4.4; pcs.append(poly([(x + 60, 0), (x + wd + 60, 0), (x + wd, 256), (x, 256)])); x += wd + gap
    a = union(*pcs); d = "".join(cutline(9, p) for p in pcs); b = path(d, W_) + path(a, INK, INK, 6) + clip("w", a, sadu(-20, x + 120, 0, 256)); lay(add, "sadu", "Sadu weave, breaking up", b, d, 220)
    # 9 the flag, flying
    wave = lambda x, y: (x, y + 34 * math.sin(x / 150) * (1.15 - x / 2400) + x * -.02); R = lambda x0, y0, x1, y1: bend(rrect(x0, y0, x1 - x0, y1 - y0, 0), wave, 8); W = 1700; tail = bend(poly([(0, 0), (W, 0), (W - 120, 150), (W, 300), (0, 300)]), wave, 8); hoist = bend(poly([(W - 0, 0), (W - 0, 300)]) if False else poly([(0, 0), (300, 100), (300, 200), (0, 300)]), wave, 8); d = cutline(11, tail)
    sh = "".join(bend(rrect(x, 0, 90, 300, 0), wave, 8) for x in (180, 640, 1110, 1570)); li = "".join(bend(rrect(x, 0, 70, 300, 0), wave, 8) for x in (420, 890, 1360)); FOLDS = '<linearGradient id="fold" x1="0" y1="0" x2="1" y2="0">' + ''.join(f'<stop offset="{k / 14:.3f}" stop-color="{"#fff" if k % 4 == 1 else "#000"}" stop-opacity="{.26 if k % 4 == 1 else .30 if k % 4 == 3 else 0}"/>' for k in range(15)) + '</linearGradient>'; FOLD = FOLDS + path(tail, 'url(#fold)'); f = path(d, W_) + path(cutline(4, tail), INK) + clip("f", tail, path(R(-5, 0, W, 101), GREEN_) + path(R(-5, 100, W, 201), "#f7f7f5") + path(R(-5, 200, W, 301), "#ce1126") + path(hoist, "#0a0a0a") + FOLD)
    f = f'<g transform="translate({W} 0) scale(-1 1)">{f}</g>'; lay(add, "kuwait", "Kuwait flag, flying", f, flip(d, W / 2), 220)


GREEN_ = "#007a3d"
