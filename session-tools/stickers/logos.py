"""A logo for each car: its own lettering, colours and emblem, both languages, one white cut line round it all."""
from kit import *
from beasts import falcon_head, demon, HEAD, BONE
from kit import _g
W_, INK = "#ffffff", "#14161a"


def L(s, k, size, x, y, room=None, at="middle", track=0.0, skew=0.0):
    if room:
        z = fit(s, k, size, room, track); track *= z / size; size = z
    return union(text(s, k, size, x, y, at, track, skew)[0])


def blk(d, face, side, edge=INK, depth=(8, 10), ew=8, bevel=3.0, **kw):
    k = max(4, int(max(map(abs, depth)) / 2.2)); return block(d, face, side, edge, depth, 0, ew, bevel, **kw), union(*[aff(d, e=depth[0] * i / k, f=depth[1] * i / k) for i in range(k + 1)])


def put(part, x, y, s=1.0, r=0.0):
    body, sil = part; return f'<g transform="translate({n(x)} {n(y)}) rotate({n(r)}) scale({n(s)})">{body}</g>', move(sil, x, y, s, r)


def flat(d, fill, edge=None, ew=0):
    return path(d, edge, edge, 2 * ew) * bool(edge) + path(d, fill), d


def compose(parts, w=17):
    return path(cutline(w + 8, *[p[1] for p in parts]), W_) + "".join(p[0] for p in parts)


# ---- emblems, each about 400 high ------------------------------------------------------------------
def flame(cols=("#fff0a0", "#ff9a1f", "#d92a0f"), eyes=True, face="#3a0905"):
    """The efreet: a spirit made of fire, with eyes."""
    a = "M196 6C232 74 318 104 316 208C340 186 346 164 342 138C388 190 402 252 380 312C352 384 286 412 214 412C128 412 58 372 40 296C26 236 54 190 84 152C86 180 94 196 110 206C104 120 180 92 196 6Z"
    b = "M206 104C226 150 280 172 274 246C290 236 296 222 298 206C328 246 334 296 312 336C292 374 256 390 212 390C150 390 100 364 88 306C80 266 94 236 114 212C120 232 130 242 142 246C136 190 192 168 206 104Z"
    c_ = "M212 210C222 240 254 256 250 304C262 298 266 290 268 280C284 308 280 340 262 358C248 374 230 380 210 380C172 380 142 362 138 324C136 300 146 284 158 270C162 282 168 288 176 290C174 258 206 246 212 210Z"
    df, f = shade(cols[1], cols[2], 0, 1); out = path(a, INK, INK, 18) + df + path(a, f) + path(minus(a, aff(a, e=7, f=5)), "#ffd27a", extra='opacity=".7"'); df, g = shade("#ffd34a", "#ff7a14"); out += df + path(b, g); df, h = shade("#fffbe0", "#ffd34a"); out += df + path(c_, h)
    if eyes:
        out += path("M134 268L196 296C190 322 156 326 140 306C132 296 130 282 134 268ZM290 268L228 296C234 322 268 326 284 306C292 296 294 282 290 268Z", face) + path(circle(170, 300, 7) + circle(254, 300, 7), "#fff6c0") + path("M150 338Q212 386 274 338Q262 372 212 374Q162 372 150 338Z", face) + path("M176 352L186 366L196 356ZM228 356L238 366L248 352Z", "#fff6c0")
    return out, union(a)


def disc(x, y, r, body, edge=INK, ew=9):
    d = circle(x, y, r); _g[0] += 1; i = f"dc{_g[0]}"; return path(d, edge, edge, 2 * ew) + clip(i, d, body), d


def zeta(face, side):
    z = "M52 26L70 70C118 84 176 74 232 56C150 118 60 196 60 286C60 352 112 374 176 382C222 388 236 398 226 420C216 440 188 448 156 446L172 490C246 494 296 464 298 408C300 352 250 334 190 326C146 320 130 308 134 282C142 218 236 136 322 78L306 20C226 42 128 62 78 26Z"
    return blk(z, face, side, depth=(12, 14), bevel=4)


def sahara():
    sky = shade("#ffe9b0", "#f2873a"); b = sky[0] + path("M0 0H400V400H0Z", sky[1]) + path(circle(262, 132, 58), "#fff6dc") + path("M0 236Q90 176 190 226T400 190V400H0Z", "#d9843a") + path("M0 236Q90 176 190 226Q150 250 116 320T0 372Z", "#f0b060") + path("M0 316Q130 250 236 306T400 262V400H0Z", "#9c4f22") + path("M0 316Q130 250 236 306Q190 326 160 400H0Z", "#c8743a")
    cam = lambda x, y, s: xform("M0 0L4 -26Q6 -38 16 -36Q22 -52 32 -38Q40 -52 50 -38Q62 -38 64 -24Q74 -34 74 -50L86 -52L84 -44Q82 -18 64 -12L66 0H61L56 -14H18L10 0Z", x, y, s); b += path(cam(110, 262, .9) + cam(196, 270, .8) + cam(268, 262, .7), "#5a2a10")
    return disc(200, 200, 190, b)


def xform(d, x, y, s=1.0, r=0.0):
    return move(d, x, y, s, r)


def bolt(face=("#fff5a8", "#ffc400"), side="#a86a00"):
    cl = union(circle(120, 150, 78), circle(210, 112, 92), circle(300, 150, 76), rrect(70, 140, 300, 90, 44)); df, cf = shade("#7d92a8", "#2b3947"); body = path(cl, INK, INK, 18) + df + path(cl, cf) + path(minus(cl, aff(cl, e=9, f=12)), "#c9d6e2", extra='opacity=".75"') + path(meet(aff(cl, e=0, f=66), cl), "#1c2733", extra='opacity=".55"')
    z = "M238 150L122 306H196L150 432L316 262H232L286 150Z"; q = blk(z, face, side, depth=(9, 10), ew=9); return body + q[0], union(cl, q[1])


def stamp():
    w, h = 330, 390; hole = union(*[circle(x, y, 13) for x in range(0, 331, 33) for y in (0, h)], *[circle(x, y, 13) for y in range(33, 390, 36) for x in (0, w)]); s = minus(rrect(0, 0, w, h, 2), hole)
    df, g = shade("#ff8a4a", "#d93a0a"); b = path(s, INK, INK, 14) + path(s, "#fff8ec") + df + path(rrect(30, 30, w - 60, h - 60, 6), g) + path(meet("".join(poly([(30 + i * 60, 30), (62 + i * 60, 30), (62 + i * 60 - 150, h - 30), (30 + i * 60 - 150, h - 30)]) for i in range(0, 8)), rrect(30, 30, w - 60, h - 60, 6)), "#fff", extra='opacity=".10"')
    b += path(L("30", "exo", 200, 160, 226), INK) + path(L("30", "exo", 200, 154, 218), W_) + path(L("بريد", "lalezar", 92, 165, 316), W_) + path(rrect(30, 240, w - 60, 5, 0), W_, extra='opacity=".0"')
    pm = path(circle(292, 74, 62), "none", INK, 6) + path(circle(292, 74, 46), "none", INK, 4) + path("".join(f"M352 {y}q16 -10 32 0t32 0t32 0" for y in (44, 62, 80, 98)), "none", INK, 6) + path(L("KUWAIT", "barlow", 22, 292, 82), INK)
    return b + pm, union(s, circle(292, 74, 66), rrect(340, 34, 112, 76, 10))


def kaiju():
    """A sea dragon of the Gulf: a horned snout, fins for ears, a sail of spines, one bright eye."""
    body = "M20 400C24 300 60 246 112 224C120 180 150 146 200 138C216 104 262 90 304 104C322 110 336 118 346 128L376 92C380 112 378 130 370 146C386 156 394 170 392 184L336 194L392 206C384 234 350 246 312 242C300 266 296 290 306 318C330 344 352 366 360 400Z"
    sail = union("M200 150C150 60 96 40 40 52C70 74 78 92 80 112C52 108 30 114 8 128C38 142 50 160 54 184C32 190 14 204 0 226C28 230 44 244 50 268C36 280 26 296 20 318L120 300Z", "M212 132C196 86 206 44 240 12C246 40 262 56 286 66C276 82 280 98 292 108Z")
    pl = union(sail, body); df, f = shade("#4f7fd6", "#142a5c"); b = path(pl, INK, INK, 18) + path(union(sail), "#ff7a4a") + path("M196 146C156 84 112 62 62 62M186 156C146 116 104 116 50 128M170 172C130 160 90 170 46 206M150 200C112 206 84 226 62 256M226 122C216 86 220 56 236 34M246 108C250 90 262 80 274 74", "none", "#8a2408", 7) + df + path(body, f)
    b += path("M200 138C216 104 262 90 304 104L298 116C262 104 228 116 214 144C168 158 136 188 130 230C84 260 50 314 46 400H20C24 300 60 246 112 224C120 180 150 146 200 138Z", "#9cc2ff", extra='opacity=".5"') + path("M346 128L376 92C380 112 378 130 370 146Z", "#ffe9c0") + path("M262 142L322 146C320 168 290 176 270 164Z", INK) + path("M274 148L314 151C310 164 292 167 282 160Z", "#fff04a") + path("M250 132L326 134L324 146L262 146Z", "#142a5c")
    b += path("M336 194L346 184L354 196L362 188L370 199L378 192L386 203L336 194Z", W_) + path(circle(376, 164, 5), INK) + path("M150 266q18 10 34 -4M140 306q22 12 42 -4M136 346q26 14 50 -4M210 256q18 8 32 -6M206 302q20 10 38 -4M212 344q22 10 44 -4", "none", "#0b1a3c", 8)
    sea = "M-10 372Q30 348 70 372T150 372T230 372T310 372T390 372V424H-10Z"; b += path(sea, INK, INK, 14) + path(sea, "#1fa0b8") + path("M-10 390Q30 366 70 390T150 390T230 390T310 390T390 390", "none", "#c8f4ff", 7)
    return b, union(pl, sea)


def gulf():
    sky = shade("#ffd27a", "#ff6a3a"); b = path("M0 0H400V400H0Z", "#12454f") + sky[0] + path(circle(200, 176, 118), sky[1]) + path("".join(rrect(60, y, 280, h, 0) for y, h in ((176, 7), (200, 10), (226, 13), (254, 17))), "#12454f")
    for y, c in ((250, "#1d7c8c"), (292, "#35b3bd"), (334, "#e9fbf8"), (366, "#12454f")):
        b += path(f"M-40 {y}Q10 {y - 46} 60 {y}T160 {y}T260 {y}T360 {y}T460 {y}V420H-40Z", c)
    return disc(200, 200, 190, b)


def sunset80():
    g = shade("#ffe36a", "#ff3f8e", mid=(.55, "#ff8a4a")); b = path("M0 0H400V400H0Z", "#2a1244") + g[0] + path(circle(200, 190, 132), g[1]) + path("".join(rrect(50, y, 300, h, 0) for y, h in ((196, 7), (220, 10), (246, 13), (276, 17), (308, 22))), "#2a1244") + path("M0 332H400V400H0Z", "#1a0a30") + path("".join(f"M{x} 332L{200 + (x - 200) * 3.4} 400" for x in range(40, 380, 40)) + "M0 344H400M0 360H400M0 382H400", "none", "#ff7ab8", 3)
    from gen import palm
    b += path(palm(108, 372, 232) + palm(306, 376, 196), "#12061f"); return disc(200, 200, 190, b, "#ff7ab8", 7)


def shield2t():
    s = "M30 40Q200 -10 370 40V214C370 318 294 382 200 416C106 382 30 318 30 214Z"; df, f = shade("#ffe9a0", "#b8860b", .6, 1); b = path(s, INK, INK, 18) + df + path(s, f); i = move(s, 26, 25, .87); b += path(i, "#17140c") + path(meet(i, poly([(0, 190), (400, 90), (400, 130), (0, 230)]) + poly([(0, 250), (400, 150), (400, 166), (0, 266)])), "#c1121f"); q = blk(L("2T", "exo", 232, 196, 282), ("#fff6d0", "#e0ae2e"), "#6b4a05", depth=(8, 9)); return b + q[0], union(s)


def gate():
    a = "M20 400V130H52V92H88V130H122V92H158V130H242V92H278V130H312V92H348V130H380V400Z"; df, f = shade("#f3d79a", "#b98a45"); b = path(a, INK, INK, 18) + df + path(a, f) + path("M20 150H380V164H20Z", "#8a5f28") + path("M20 400V164H60V400ZM340 400V164H380V400Z", "#d1a55c") + path("M96 400V286C96 220 142 186 200 180C258 186 304 220 304 286V400Z", "#6b4418") + path("M116 400V290C116 234 152 206 200 200C248 206 284 234 284 290V400Z", "#23405e") + path("M200 200V400M116 306H284", "none", "#12263a", 7)
    b += path("".join(circle(x, y, 6) for x in (140, 170, 230, 260) for y in (260, 336, 370)), "#e0b050") + path("".join(poly([(x, 172), (x + 11, 186), (x, 200), (x - 11, 186)]) for x in (40, 360)), "#8a5f28"); m = crescent(200, 50, 40, .4, -.2, .86); return path(m, INK, INK, 14) + path(m, "#ffd98a") + b, union(a, m)


def redfort():
    a = "M14 392V206H34V180H60V206H84V180H108V206H128V120H146V94H172V120H196V94H222V120H246V94H268V120H288V206H308V180H332V206H356V180H380V206H400V392Z"; df, f = shade("#d8552b", "#7a2412"); b = path("M-20 300L70 160L130 230L250 60L330 180L380 130L450 300Z", INK, INK, 18) + path("M-20 300L70 160L130 230L250 60L330 180L380 130L450 300Z", "#5a6b7a") + path("M250 60L330 180L300 200L262 150L236 176L214 130ZM70 160L112 210L82 222L58 196Z", "#c3d0da") + path(a, INK, INK, 18) + df + path(a, f) + path("M14 226H400V238H14Z", "#5a1a0c") + path("M168 392V318C168 288 184 272 207 272S246 288 246 318V392Z", "#2b0c06") + path(union(*[rrect(x, 268, 16, 44, 8) for x in (52, 92, 302, 346)]), "#2b0c06") + path("M128 120H146V392H128ZM14 206H30V392H14Z", "#f08a5a", extra='opacity=".6"')
    return b, union(a, "M-20 300L70 160L130 230L250 60L330 180L380 130L450 300Z")


def sunrise():
    b = path("M0 0H400V400H0Z", "#1f4a2e") + path("".join(poly([(200, 262), (200 + 420 * math.cos(math.radians(a - 5)), 262 + 420 * math.sin(math.radians(a - 5))), (200 + 420 * math.cos(math.radians(a + 5)), 262 + 420 * math.sin(math.radians(a + 5)))]) for a in range(-180, 1, 20)), "#ffc24a"); g = shade("#fff3b0", "#ff9a2e"); b += g[0] + path(circle(200, 262, 92), g[1]) + path("M0 262H400V400H0Z", "#12612f") + path("M0 262H400V276H0Z", "#0b3d1e") + path("".join(rrect(200 - w / 2, y, w, 9, 4) for y, w in ((290, 168), (312, 132), (334, 92), (356, 52))), "#ffc24a"); return disc(200, 200, 190, b)


def pin():
    p = "M200 416C130 306 62 246 62 152C62 70 124 10 200 10S338 70 338 152C338 246 270 306 200 416Z"; df, f = shade("#ff5a5f", "#a80f1c", .5, 1); b = path(p, INK, INK, 18) + df + path(p, f) + path(minus(p, aff(p, e=9, f=7)), "#ffb0b0", extra='opacity=".8"') + path(circle(200, 150, 92), W_) + path(L("؟", "lalezar", 210, 198, 214), "#1c4fa0"); return b, p


def box(d):
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.svgLib.path import parse_path
    p = BoundsPen(None); parse_path(d, p); return p.bounds


def stack(x0, width, lines, gap=16, mid=235, align="centre"):
    """Lines of words set by their own ink: words follow each other, lines never touch. A word is (text, font, size, face, side, options)."""
    rows = []
    for words in lines:
        made, x = [], 0.0
        for t_, f, z, *rest in words:
            o = rest[2] if len(rest) > 2 else {}; d = union(text(t_, f, z, 0, 0, "start", o.get("track", 0), o.get("skew", 0))[0]); b = box(d); up = o.get("up", 0); made.append((aff(d, e=x - b[0], f=-up), rest, o)); x += b[2] - b[0] + z * o.get("space", .15)
        whole = box("".join(m[0] for m in made)); k = min(1, width / (whole[2] - whole[0])); rows.append((made, whole, k))
    H = sum((w[3] - w[1]) * k for _, w, k in rows) + gap * (len(rows) - 1) + 10 * len(rows); y = mid - H / 2; out = []
    for made, w, k in rows:
        lw = (w[2] - w[0]) * k; x = x0 + ((width - lw) / 2 if align == "centre" else 0)
        for d, rest, o in made:
            out.append(blk(aff(d, a=k, dd=k, e=x - w[0] * k, f=y - w[1] * k), rest[0], rest[1], depth=o.get("depth", (7, 10)), rim=o.get("rim")))
        y += (w[3] - w[1]) * k + gap + 10
    return out


def logos(add):
    small = dict(depth=(5, 8))
    def A(id_, en, a, emblem, lines, x0=440, width=800, gap=16, extra=()):
        parts = [emblem] + stack(x0, width, lines, gap) + list(extra); b = box(union(*[p[1] for p in parts])); m = 30; w, h = b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m
        add("logos", f"logo-{id_}", en, round(w), round(h), f'<g transform="translate({n(m - b[0])} {n(m - b[1])})">{compose(parts)}</g>', 90, "Lower door, both sides", arabic=a)
    A("black-demon", "Black Demon", "الشيطان الأسود", put(demon(white=0), 0, 30, .82), [[("BLACK DEMON", "rocker", 190, ("#fff8ff", "#a99bb8"), "#3a1208", dict(depth=(7, 12), rim="#ff5a1f"))], [("الشيطان الأسود", "blaka", 150, ("#ffc04a", "#ff4a12"), "#4a1004", small)]], 445, 800)
    A("zeta-300-gtr", "Zeta 300 GTR", "زيتا ٣٠٠ جي تي آر", put(zeta(("#d9c4ff", "#6a3fc0"), "#24123f"), 60, 0, .92), [[("ZETA 300", "russo", 170, ("#ffffff", "#b9a9d9"), "#2a1748", dict(skew=.2)), ("GTR", "exo", 200, ("#ffd0f0", "#c23bff"), "#3d0a5c", dict(space=0))], [("زيتا ٣٠٠ جي تي آر", "changa", 128, ("#e9dcff", "#a07ae8"), "#24123f", small)]], 400, 900)
    kai = put((path(circle(0, 0, 76), INK, INK, 16) + path(circle(0, 0, 76), "#c1121f") + path(circle(0, 0, 64), "none", "#ffd98a", 5) + path(L("改", "kanji", 100, 0, 37), "#fff3d0"), circle(0, 0, 78)), 1282, 322)
    A("efreet-rx-kai", "Efreet RX Kai", "عفريت آر إكس كاي", put(flame(), 0, 18, 1.02), [[("EFREET RX", "racing", 200, ("#fff2b8", "#e09a1a"), "#5a2c05")], [("عفريت آر إكس كاي", "marhey", 100, ("#ffe08a", "#ff8a1f"), "#5a1c05", dict(depth=(5, 8))), ("  ", "marhey", 170, "#fff", "#fff")][:1]], 440, 760, extra=[kai])
    A("sahara-v12", "Sahara V12", "صحارى في ١٢", put(sahara(), 10, 32, 1.0), [[("SAHARA", "krona", 130, ("#fff8e6", "#d8b878"), "#6b4418"), ("V12", "exo", 178, ("#ffb27a", "#d93a0a"), "#5a1a05", dict(space=0))], [("صحارى في ١٢", "lemonada", 132, ("#ffe9b8", "#c98a3d"), "#5a2f0c", small)]], 450, 880)
    A("falcon-720", "Falcon 720", "الصقر ٧٢٠", put(falcon_head(white=0), -70, -40, 1.0), [[("FALCON", "exo", 180, ("#ffffff", "#c9b7bb"), "#4a1420"), ("720", "exo", 224, ("#ffe9a8", "#e0a020"), "#5a3a05", dict(space=0))], [("الصقر ٧٢٠", "lemonada", 134, ("#ffd9df", "#b8455a"), "#3a0a14", small)]], 450, 900)
    A("storm-s8", "Storm S8", "عاصفة إس ٨", put(bolt(), 0, 14, 1.0), [[("STORM", "blackops", 186, ("#ffffff", "#9fb4c8"), "#1c2a38", dict(skew=.2)), ("S8", "exo", 230, ("#fff5a8", "#ffc400"), "#6b4a00", dict(space=0))], [("عاصفة إس ٨", "changa", 130, ("#dbe8f4", "#6f8aa5"), "#14202c", small)]], 440, 900)
    A("anniversary-30", "Bareed 30 Anniversary", "بريد ٣٠ الذكرى", put(stamp(), 18, 36, .98, -4), [[("BAREED 30", "bungee", 150, ("#ffffff", "#ffd2b8"), "#8a2305")], [("ANNIVERSARY", "exo", 100, ("#ffb48a", "#f04b16"), "#5a1604", dict(track=6, depth=(5, 7)))], [("بريد ٣٠ الذكرى", "lalezar", 122, ("#ffffff", "#ffc9a8"), "#5a1604", dict(depth=(4, 7)))]], 500, 720, 14)
    jp = put((path(rrect(-34, -76, 68, 152, 10), INK, INK, 14) + path(rrect(-34, -76, 68, 152, 10), "#e4283c") + path(L("怪", "kanji", 58, 0, -14) + L("獣", "kanji", 58, 0, 54), W_), rrect(-36, -78, 72, 156, 10)), 1086, 366)
    A("kaiju-r", "Kaiju R", "كايجو آر", put(kaiju(), 24, 22, 1.0), [[("KAIJU", "bangers", 240, ("#ffffff", "#9fd8ff"), "#14306b"), ("R", "exo", 262, ("#ff8a8a", "#e4102a"), "#5a0510", dict(space=0))], [("كايجو آر", "marhey", 146, ("#d6f0ff", "#4f9be8"), "#0f2350", small)]], 420, 700, extra=[jp])
    A("efreet-rx", "Efreet RX", "عفريت آر إكس", put(flame(("#ffe0b0", "#ff8a4a", "#a8320f")), 0, 18, 1.02), [[("EFREET RX", "racing", 200, ("#ffe3cf", "#d06a3a"), "#4f1a08")], [("عفريت آر إكس", "marhey", 128, ("#ffd9b0", "#f08a3a"), "#4f1a08", small)]], 440, 800)
    A("zeta-300", "Zeta 300", "زيتا ٣٠٠", put(zeta(("#d0ffe6", "#1f9a6a"), "#0b3324"), 60, 0, .92), [[("ZETA 300", "russo", 200, ("#ffffff", "#a8d8c4"), "#0f3a2c", dict(skew=.2))], [("زيتا ٣٠٠", "changa", 148, ("#d8fff0", "#4fc49a"), "#0b3324", small)]], 400, 820)
    A("gulf-coupe-rs", "Gulf Coupe RS", "كوبيه الخليج آر إس", put(gulf(), 10, 32, 1.0), [[("Gulf Coupe", "kaushan", 190, ("#ffffff", "#bfeef0"), "#0f4a55", dict(depth=(6, 9))), ("RS", "exo", 190, ("#ffc39a", "#ff5a2a"), "#5a1c08", dict(space=0, up=6))], [("كوبيه الخليج آر إس", "lemonada", 104, ("#e6fffb", "#4fc0c8"), "#0c3640", small)]], 450, 880, 6)
    A("salmiya-turbo", "Salmiya Turbo GT", "تيربو السالمية جي تي", put(sunset80(), 10, 32, 1.0), [[("SALMIYA", "audiowide", 150, ("#ffffff", "#ffb0dc"), "#4a1a5c")], [("TURBO GT", "exo", 118, ("#ffe36a", "#ff6a5a"), "#5a1040", dict(track=10, depth=(6, 8)))], [("تيربو السالمية جي تي", "baloo", 96, ("#ffe0f4", "#ff7ab8"), "#3a1048", dict(depth=(4, 7)))]], 450, 760, 12)
    A("hawally-2t", "Hawally Sport 2T", "حولي سبورت ٢ تي", put(shield2t(), 6, 24, 1.0), [[("HAWALLY", "anton", 206, ("#fff8d8", "#e0b030"), "#5a3f05", dict(skew=.2, track=4))], [("SPORT", "exo", 92, ("#ff9a9a", "#c1121f"), "#4a0508", dict(track=10, depth=(5, 7))), ("حولي سبورت ٢ تي", "lalezar", 104, ("#fff0b8", "#d09a1a"), "#4a3204", dict(depth=(4, 7), up=-4))]], 440, 800, 14)
    A("deera-sedan", "Deera Sedan", "سيدان الديرة", put(gate(), 6, 24, 1.02), [[("DEERA", "rye", 176, ("#fff3d6", "#e0b868"), "#4a2f0c")], [("SEDAN", "krona", 70, ("#c9dcf0", "#5d86b0"), "#12263a", dict(track=20, depth=(4, 6)))], [("سيدان الديرة", "rakkas", 172, ("#ffe9b8", "#d9a441"), "#3f260a", small)]], 460, 660, 8)
    A("jahra-pickup", "Jahra Pickup", "ونيت الجهراء", put(redfort(), 26, 24, 1.0), [[("JAHRA", "blackops", 180, ("#ffe0cf", "#e0663a"), "#4f1808")], [("PICKUP", "exo", 98, ("#ffffff", "#a9bccb"), "#26323d", dict(track=14, depth=(5, 7)))], [("ونيت الجهراء", "changa", 118, ("#ffd6c0", "#d8552b"), "#3f1206", small)]], 510, 640, 10)
    A("sharq-hatch", "Sharq Hatch", "شرق هاتش", put(sunrise(), 10, 32, 1.0), [[("SHARQ", "bungee", 184, ("#fff6c8", "#ffb52e"), "#6b3f05")], [("HATCH", "exo", 104, ("#ffffff", "#a8d8a8"), "#123f22", dict(track=10, depth=(5, 7))), ("شرق هاتش", "baloo", 112, ("#d9ffd9", "#4fae5a"), "#0f3a1c", dict(depth=(5, 8), up=6))]], 450, 780, 14)
    A("wain-special", "Wain Special", "وين سبيشال", put(pin(), 0, 20, 1.0), [[("WAIN", "lilita", 236, ("#ffffff", "#c9dcff"), "#123a7a"), ("SPECIAL", "racing", 128, ("#ff8a8a", "#d3102a"), "#4a0510", dict(space=0, up=14))], [("وين سبيشال", "lalezar", 170, ("#d6e6ff", "#3f7be0"), "#0f2a5c", small)]], 400, 960, 8)


EMB = {"black-demon": lambda: put(demon(white=0), 0, 30, .82), "zeta-300-gtr": lambda: put(zeta(("#d9c4ff", "#6a3fc0"), "#24123f"), 40, 0, .86), "efreet-rx-kai": lambda: put(flame(), 0, 0, 1), "sahara-v12": lambda: put(sahara(), 0, 0, 1), "falcon-720": lambda: put(falcon_head(white=0), -70, -60, 1), "storm-s8": lambda: put(bolt(), 0, 0, .95), "anniversary-30": lambda: put(stamp(), 40, 10, .96, -4), "kaiju-r": lambda: put(kaiju(), 10, 0, .98),
       "efreet-rx": lambda: put(flame(("#ffe0b0", "#ff8a4a", "#a8320f")), 0, 0, 1), "zeta-300": lambda: put(zeta(("#d0ffe6", "#1f9a6a"), "#0b3324"), 40, 0, .86), "gulf-coupe-rs": lambda: put(gulf(), 0, 0, 1), "salmiya-turbo": lambda: put(sunset80(), 0, 0, 1), "hawally-2t": lambda: put(shield2t(), 0, 0, .98), "deera-sedan": lambda: put(gate(), 0, 0, 1), "jahra-pickup": lambda: put(redfort(), 0, 0, 1), "sharq-hatch": lambda: put(sunrise(), 0, 0, 1), "wain-special": lambda: put(pin(), 0, 0, 1)}
CARSETS = {"black-demon": ("#1b1522", "#ff5a1f"), "zeta-300-gtr": ("#3b2a5a", "#a86bff"), "efreet-rx-kai": ("#6b4a16", "#ffb02e"), "sahara-v12": ("#8a5a24", "#f2873a"), "falcon-720": ("#742d3a", "#e0a020"), "storm-s8": ("#1f2933", "#ffc400"), "anniversary-30": ("#a82d08", "#ff8a4a"), "kaiju-r": ("#1f3f86", "#3fb4e8"), "efreet-rx": ("#8a3a16", "#ff8a4a"), "zeta-300": ("#123f30", "#2fb07c"), "gulf-coupe-rs": ("#12454f", "#ff6a3a"), "salmiya-turbo": ("#4a1a5c", "#ff5aa8"), "hawally-2t": ("#4a3508", "#d9a41e"), "deera-sedan": ("#1c3a5a", "#d9a441"), "jahra-pickup": ("#7a2412", "#7f95a8"), "sharq-hatch": ("#14552c", "#ffb52e"), "wain-special": ("#123a7a", "#e4283c")}


def panels(add):
    """Door numbers: a slanted plate in the car's colours, its emblem breaking the corner, both numerals."""
    from gen import CARS, sadu
    sk = .19; S = lambda x, y, w, h, r=10: aff(rrect(x, y, w, h, r), c=-sk, e=sk * 480)
    for cid, en, a, num, _ in CARS:
        dark, acc = CARSETS[cid]; body = S(96, 70, 560, 400, 26); inner = S(108, 82, 536, 376, 18); f = shade("#ffffff", "#e6e3da"); b = path(body, INK, INK, 14) + path(body, INK) + f[0] + path(inner, f[1])
        b += path(meet(inner, S(96, 366, 600, 120, 0)), dark) + path(meet(inner, S(96, 358, 600, 10, 0)), acc) + path(meet(inner, S(552, 60, 120, 306, 0)), acc) + path(meet(inner, S(540, 60, 8, 306, 0)), dark)
        b += clip("w", meet(inner, S(556, 60, 100, 300, 0)), f'<g transform="matrix(1 0 {-sk} 1 {n(sk * 480)} 0) translate(658 60) rotate(90)">{sadu(-30, 340, 0, 106, 30)}</g>') + path(meet(inner, S(108, 82, 440, 120, 0)), "#ffffff", extra='opacity=".5"')
        q = blk(L(str(num), "exo", 292, 338, 336, 420, track=-4), ("#2a2d34", "#08090b"), acc, INK, (11, 12), 8, 3.5, hi="#8a90a0"); arr = path(L(ar(num), "changa", 98, 520, 448, 200, skew=sk), W_) + path(L("NIGHT RACERS", "exo", 34, 292, 432, 250), W_)
        em = EMB[cid](); eb = box(em[1]); k = 196 / max(eb[2] - eb[0], eb[3] - eb[1]); em = put(em, 8 - eb[0] * k, 4 - eb[1] * k, k); parts = [(b, body), q, em]
        d = cutline(24, *[p[1] for p in parts]); bb = box(d); w, h = bb[2] - bb[0] + 12, bb[3] - bb[1] + 12
        ring = path(cutline(15, em[1]), W_)
        add("numbers", f"panel-{num}", f"{num}, {en}", round(w), round(h), f'<g transform="translate({n(6 - bb[0])} {n(6 - bb[1])})">{path(d, W_)}{b}{q[0]}{arr}{ring}{em[0]}</g>', 48, "Door, both sides", arabic=ar(num))
