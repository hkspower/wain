"""The drawn half of the pack: emblems, Kuwait, places, crews, sponsors, race marks, banners, sayings, icons, tyre rings."""
from kit import *
from gen import add, INK, WHITE, EMBER, RED, GREEN, palm, sadu, skyline
from beasts import falcon_head, speed_falcon, demon, BONE
from kit import cutline

W_, GOLD, NIGHT, SAND = "#ffffff", "#f0a030", "#17324a", "#ead6a6"


def t(s, k, size, x, y, fill, room=None, at="middle", track=0.0, edge=None, ew=0, skew=0.0):
    """A line of lettering, shrunk to its room if it has one."""
    if room:
        z = fit(s, k, size, room, track); track *= z / size; size = z
    return letters(s, k, size, x, y, fill, edge, ew, at, track, skew)


def xf(body, x=0, y=0, s=1, r=0, cx=0, cy=0):
    return f'<g transform="translate({n(x)} {n(y)}) scale({n(s)}) rotate({n(r)} {n(cx)} {n(cy)})">{body}</g>'


# ---- the falcon, the horned mark, the badge ---------------------------------------------------------
def falcon_paths(ox=0, oy=0, s=2.0):
    """The bonnet falcon from above, wings open: arm, eight feathers a side, body, fanned tail, hooked beak. 256 units wide."""
    P = lambda x, y, m=1: (ox + (128 + m * (x - 128)) * s, oy + y * s); q = lambda *a: " ".join(f"{n(v)}" for v in a); out = []
    for m in (1, -1):
        p = lambda x, y: q(*P(x, y, m))
        out.append(f"M{p(128, 72)}C{p(148, 58)} {p(184, 56)} {p(208, 70)}C{p(230, 82)} {p(246, 102)} {p(254, 128)}C{p(238, 112)} {p(220, 100)} {p(200, 96)}C{p(176, 92)} {p(156, 96)} {p(140, 106)}L{p(128, 104)}Z")
        for i in range(8):
            u = i / 7; bx, by = 146 + 92 * u, 101 - 9 * math.sin(math.pi * u) + 15 * u * u; a = math.radians(93 - 52 * u); L = 30 + 26 * math.sin(math.pi * (0.18 + 0.62 * u)); hw = 5.1 - 0.7 * u
            dx, dy = math.cos(a), math.sin(a); nx, ny = -dy, dx; ex, ey = bx + dx * L, by + dy * L
            out.append(f"M{p(bx - dx * 15 + nx * hw, by - dy * 15 + ny * hw)}L{p(ex + nx * hw * 0.85, ey + ny * hw * 0.85)}Q{p(ex + dx * 9, ey + dy * 9)} {p(ex - nx * hw * 0.85, ey - ny * hw * 0.85)}L{p(bx - dx * 15 - nx * hw, by - dy * 15 - ny * hw)}Z")
    p = lambda x, y: q(*P(x, y))
    out.append(f"M{p(114, 78)}Q{p(128, 62)} {p(142, 78)}L{p(147, 118)}Q{p(142, 142)} {p(128, 150)}Q{p(114, 142)} {p(109, 118)}Z")
    for i in range(5):
        a = math.radians(90 + (i - 2) * 13); dx, dy = math.cos(a), math.sin(a); nx, ny = -dy, dx; bx, by, L, hw = 128, 134, 50 - 3 * abs(i - 2), 5.2
        out.append(f"M{p(bx + nx * 2.5, by + ny * 2.5)}L{p(bx + dx * L + nx * hw, by + dy * L + ny * hw)}Q{p(bx + dx * (L + 7), by + dy * (L + 7))} {p(bx + dx * L - nx * hw, by + dy * L - ny * hw)}L{p(bx - nx * 2.5, by - ny * 2.5)}Z")
    out.append(circle(*P(127, 52), 13 * s) + f"M{p(115, 52)}L{p(112, 80)}H{p(142, 80)[:p(142, 80).index(' ')]}L{p(138, 54)}Z"); out.append(f"M{p(131, 40)}Q{p(150, 41)} {p(152, 56)}Q{p(144, 51)} {p(136, 60)}Z")
    return out, P(133, 48)


def falcon(ox, oy, s, fill, edge=None, ew=0, eye=RED):
    ds, e = falcon_paths(ox, oy, s); one = union(*ds)
    return (path(one, edge, edge, ew) if edge else "") + path(one, fill) + path(circle(*e, 3.3 * s), eye)


def horned(ox, oy, s, ink, ember, sw, white=0):
    P = lambda x, y: f"{n(ox + x * s)} {n(oy + y * s)}"
    horn = [f"M{P(128 + m * 46, 106)}Q{P(128 + m * 124, 88)} {P(128 + m * 116, 18)}Q{P(128 + m * 88, 60)} {P(128 + m * 60, 76)}Z" for m in (1, -1)]
    skull = f"M{P(128, 238)}L{P(72, 160)}L{P(56, 102)}Q{P(128, 58)} {P(200, 102)}L{P(184, 160)}Z"
    eyes = "".join(f"M{P(128 + m * 26, 114)}L{P(128 + m * 64, 127)}L{P(128 + m * 58, 149)}L{P(128 + m * 30, 134)}Z" for m in (1, -1))
    teeth = f"M{P(98, 176)}" + "".join(f"L{P(98 + (i + .5) * 10, 194)}L{P(98 + (i + 1) * 10, 176)}" for i in range(6)) + "Z"
    head = union(skull, *horn)
    return (path(head, W_, W_, (sw + 2 * white) * s) if white else "") + path(head, ember, ember, sw * s) + path(head, ink) + path(eyes + teeth, ember)


def head_at(x, y, s, white=0, pal=None):
    """The falcon's head with its box (84..470 by 72..494) moved to x, y."""
    return f'<g transform="translate({n(x - 74 * s)} {n(y - 62 * s)}) scale({n(s)})">{falcon_head(pal, white=white)[0]}</g>'


def emblems():
    from logos import blk, L, compose, put, box, stack
    def A(id_, en, a, parts, cm, place):
        b = box(union(*[p[1] for p in parts])); m = 30; w, h = b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m
        add("emblems", id_, en, round(w), round(h), f'<g transform="translate({n(m - b[0])} {n(m - b[1])})">{compose(parts)}</g>', cm, place, arabic=a)
    words = lambda x, w, mid: stack(x, w, [[("متسابقو الليل", "changa", 150, ("#ffffff", "#c9d3dc"), "#8a2305")], [("NIGHT RACERS", "exo", 104, ("#ffc04a", "#ff5a1f"), "#3a1206", dict(track=8, depth=(6, 8)))]], 14, mid)
    A("falcon-speed", "Falcon at full speed, with name", "متسابقو الليل", [put(speed_falcon(700, white=0), 0, 0)] + words(90, 960, 700), 95, "Bonnet, middle")
    A("falcon-head", "Falcon", "صقر", [put(falcon_head(white=0), 0, 0)], 24, "Front wing, roof or rear window")
    A("falcon-name", "Falcon with name", "متسابقو الليل", [put(falcon_head(white=0), -70, -40)] + words(440, 800, 235), 60, "Boot lid or rear window")
    A("demon-mask", "Demon mask", "الشيطان الأسود", [put(demon(white=0), 0, 20)], 26, "Rear wing, boot or roof")
    A("demon-mask-bone", "Demon mask, bone", "الشيطان الأسود", [put(demon(BONE, white=0), 0, 20)], 60, "Bonnet and flanks of Black Demon")
    c = 256; b = path(circle(c, c, 250), W_) + path(circle(c, c, 238), "#0d0d0f") + path(circle(c, c, 226), "none", "#ffbb33", 9) + f'<g transform="translate(4 0) scale(4.2)"><path d="M22 84L52 36L60 36L36 84Z" fill="#ffbb33"/><path d="M60 36L72 36L98 84L84 84Z" fill="#ffbb33" opacity=".85"/><path d="M30 96H90" stroke="#ffbb33" stroke-width="4" stroke-linecap="round" opacity=".5"/></g>'
    add("emblems", "night-racers-mark", "Night Racers mark", 512, 512, b, 12, "Wheel centre, fuel cap or steering wheel")
    b = path(circle(c, c, 252), W_) + path(circle(c, c, 240), INK) + path(ring_text("NIGHT RACERS", "barlow", 58, c, c, 181, -90, 9), W_) + path(ring_text("متسابقو الليل", "cairo", 60, c, c, 214, 90, inside=True), GOLD) + path(star(56, 262, 15) + star(456, 262, 15), EMBER)
    b += path(circle(c, c, 160), W_) + grad("s", "#0c2237", "#2f7f95") + clip("i", circle(c, c, 152), path("M90 90H420V420H90Z", "url(#s)") + path(circle(330, 180, 26), "#fbe7b0") + towers(222, 318, 1.42) + road(c, 318, 420))
    add("emblems", "club-badge", "Night Racers club badge", 512, 512, b, 14, "Rear quarter window or laptop", arabic="متسابقو الليل")
    b = path(rrect(4, 4, 1016, 292, 30), W_) + path(rrect(16, 16, 992, 268, 22), INK) + t("NIGHT RACERS", "dela", 124, 512, 146, W_, 900) + path(rrect(66, 178, 250, 9, 2) + rrect(708, 178, 250, 9, 2), EMBER) + t("متسابقو الليل", "cairo", 96, 512, 246, GOLD, 370)
    add("emblems", "wordmark-plate", "Name plate, both languages", 1024, 300, b, 60, "Boot lid or rear bumper", arabic="متسابقو الليل")


def road(cx, y0, y1):
    b = path(poly([(cx - 20, y0), (cx + 20, y0), (cx + 190, y1), (cx - 190, y1)]), "#1b1e24")
    h = y1 - y0
    for a, z in ((0.10, 0.24), (0.36, 0.60), (0.74, 1.0)):
        w = lambda u: 2 + 9 * u
        b += path(poly([(cx - w(a), y0 + h * a), (cx + w(a), y0 + h * a), (cx + w(z), y0 + h * z), (cx - w(z), y0 + h * z)]), "#fbd36b")
    return b


# ---- Kuwait ------------------------------------------------------------------------------------------
def ball(x, y, r):
    """A tower sphere: blue-green discs, lit from the left, shade on the right, a band of windows."""
    b = path(circle(x, y, r), "#1c7f97"); dots = ""; rows = 6
    for i in range(rows):
        v = -1 + (i + .5) * 2 / rows; half = math.sqrt(1 - v * v) * r
        k = max(2, round(half / r * 7))
        for j in range(k):
            u = -1 + (j + .5) * 2 / k; dots += circle(x + math.sin(u * 1.45) / math.sin(1.45) * half * .92, y + v * r * .94, r * .085)
    b += path(dots, "#8fe0e0") + path(f"M{n(x + r * .12)} {n(y - r * .99)}A{n(r)} {n(r)} 0 0 1 {n(x + r * .12)} {n(y + r * .99)}A{n(r * 1.25)} {n(r * 1.25)} 0 0 0 {n(x + r * .12)} {n(y - r * .99)}Z", "#0b3c52", extra='opacity=".62"')
    return b + path(rrect(x - r * .98, y - r * .07, r * 1.96, r * .15, r * .06), "#ffd27a")


def towers(x, base, k):
    """The Kuwait Towers to scale: 187 m with spheres at 82 and 123 m, 147 m with one, 113 m with none."""
    b = ""; m = k * 0.92
    for dx, h, w, balls in ((52, 113, 3.4, ()), (28, 147, 4.6, ((73, 12.5),)), (0, 187, 5.6, ((82, 15.0), (123, 7.6)))):
        X = x + dx * k; H = h * m; w *= 1.25 * k; balls = [(y, r * 1.1) for y, r in balls]
        b += path(poly([(X - w, base), (X - .6 * k, base - H), (X + .6 * k, base - H), (X + w, base)]), "#e9edf0") + path(poly([(X + w * .15, base), (X, base - H), (X + .6 * k, base - H), (X + w, base)]), "#8fa1ad")
        for y, r in balls:
            b += ball(X, base - y * m, r * k)
    return b


def round_badge(id_, en, ar_, art, sky, cm=12, sheet="kuwait", place="Rear quarter window, boot or laptop", ring=NIGHT, ribbon=RED):
    """A round picture badge: English round the top, Arabic on the ribbon."""
    c = 256; b = path(circle(c, c, 252), W_) + path(circle(c, c, 241), ring) + path(ring_text(en, "barlow", fit(en, "barlow", 46, 430, 7), c, c, 202, -90, 7), W_)
    b += path(circle(c, c, 195), W_) + grad("s", *sky) + clip("i", circle(c, c, 187), path("M60 60H452V452H60Z", "url(#s)") + xf(art, 256 - 256 * .87, 262 - 256 * .87, .87))
    band = f'M26 388Q256 350 486 388L462 474Q256 434 50 474Z'
    b += path(band, W_, W_, 16) + path(band, ribbon) + path(bend(text(ar_, "cairo", fit(ar_, "cairo", 58, 330), 256, 0)[0], lambda x, y: (x, y + 427 + ((x - 256) / 224) ** 2 * 37)), W_)
    add(sheet, id_, en.title(), 512, 512, b, cm, place, arabic=ar_)


def sea(y, a="#0f5a72", b="#1f86a0"):
    return path(f"M0 {y}H512V512H0Z", a) + "".join(path(f"M{x} {yy}q14 -9 28 0q14 9 28 0", "none", b, 5) for yy, xs in ((y + 18, (40, 150, 300, 400)), (y + 40, (90, 220, 350))) for x in xs)


def kuwait():
    third = 512 / 3; b = clip("k", rrect(0, 0, 1024, 512, 30), path("M0 0H1024V171H0Z", GREEN) + path("M0 170.7H1024V341.3H0Z", W_) + path("M0 341.3H1024V512H0Z", "#ce1126") + path(f"M0 0L256 {n(third)}V{n(2 * third)}L0 512Z", "#0a0a0a")) + path(rrect(4, 4, 1016, 504, 27), "none", INK, 8)
    add("kuwait", "flag", "Flag of Kuwait", 1024, 512, b, 35, "Front wing, both sides", arabic="الكويت")
    b = path("M250 20C396 20 494 118 494 190S396 360 256 360S18 262 18 190S116 20 256 20Z", W_, INK, 12) + t("KWT", "barlow", 196, 256, 232, INK, 330, track=6) + t("الكويت", "cairo", 74, 256, 316, INK, 190)
    add("kuwait", "kwt-oval", "KWT country oval", 512, 380, b, 18, "Boot lid, right side", arabic="الكويت")
    round_badge("kuwait-towers", "KUWAIT TOWERS", "أبراج الكويت", path(circle(370, 130, 34), "#fbe7b0") + sea(352) + towers(206, 372, 1.72), ("#0c2237", "#2f7f95"))
    x, y = 256, 372; b = path(poly([(x - 21, y), (x - 13, 200), (x + 13, 200), (x + 21, y)]), "#e9edf0") + path(poly([(x + 3, y), (x + 2, 200), (x + 13, 200), (x + 21, y)]), "#94a4b0") + path(poly([(x - 44, 226), (x - 58, 196), (x + 58, 196), (x + 44, 226)]), "#d5dce1") + path(rrect(x - 58, 178, 116, 19, 4), "#ffd27a") + path("".join(rrect(x - 52 + i * 15, 178, 3, 19, 0) for i in range(8)), "#7b5a1e") + path(poly([(x - 58, 178), (x - 40, 160), (x + 40, 160), (x + 58, 178)]), "#eef1f3") + path(poly([(x + 4, 226), (x + 4, 160), (x + 40, 160), (x + 58, 178), (x + 58, 196), (x + 44, 226)]), "#0b2033", extra='opacity=".28"') + path(rrect(x - 26, 140, 52, 20, 4), "#c4ced5") + path(poly([(x - 6, 140), (x - 1.5, 48), (x + 1.5, 48), (x + 6, 140)]), "#e9edf0") + path(circle(x, 46, 7), "#ff5a4a")
    round_badge("liberation-tower", "LIBERATION TOWER", "برج التحرير", path(circle(120, 130, 4) + circle(160, 84, 3) + circle(384, 110, 4) + circle(420, 170, 3) + circle(98, 210, 3) + circle(346, 66, 3), "#ffffff") + path("M0 340H70V306H112V340H150V318H196V346H316V312H352V336H404V300H440V340H512V512H0Z", "#0a1b2c") + b, ("#241c4a", "#a34a5e"))
    b = path("M196 384L204 92Q262 66 318 74L330 384Z", "#dfe5ea") + path("M318 74L330 384H262C300 300 306 180 268 77Q292 72 318 74Z", "#8b9aa8") + path("M268 77C306 180 300 300 262 384H236C286 292 292 180 250 81Z", "#4d5f70") + "".join(path(f"M{n(201 - (yy - 92) * .02)} {yy}H{n(244 + 34 * math.sin((yy - 92) / 300 * math.pi) * .9)}", "none", "#b4c0ca", 3) for yy in range(112, 372, 17))
    round_badge("al-hamra", "AL HAMRA TOWER", "برج الحمراء", path(circle(392, 140, 40), "#ffdf8e") + path("M0 344H64V312H104V344H140V326H176V350H352V318H392V342H430V308H470V344H512V512H0Z", "#3a1c2c") + b, ("#7a2a3a", "#f0a030"))
    hull = "M88 316Q250 372 418 306L452 246L468 250L440 322Q420 352 380 360H150Q108 352 74 288L90 282Z"
    b = path(circle(140, 128, 42), "#fbe7b0") + path("M250 338L262 74H272L266 338Z", "#5b3a1e") + path("M430 262L186 62Q140 170 116 280Q270 226 430 262Z", W_) + path("M430 262L186 62Q176 86 167 110Q300 220 430 262Z", "#dfe6ea") + path(hull, "#6b4220") + path("M88 316Q250 372 418 306L426 292Q250 352 84 302Z", "#c98a3d") + sea(350)
    round_badge("boom", "KUWAITI BOOM", "البوم الكويتي", b, ("#f2a65a", "#f7d9a0"))
    b = path(crescent(336, 156, 62), "#fbe7b0") + path("M0 366Q140 330 260 360T512 350V512H0Z", "#c98f4c") + path("M0 380Q180 420 512 372V512H0Z", "#a8713a") + f'<g fill="#0c1d18">{path(palm(176, 384, 290), "#0c1d18")}</g>' + path(palm(92, 392, 180), "#0c1d18")
    round_badge("desert-night", "DESERT NIGHT", "ليل البر", b, ("#241c4a", "#8a4a78"))


# ---- places: the game's road signs -------------------------------------------------------------------
PLACES = [("sharq", "SHARQ", "شرق"), ("bneid-al-gar", "BNEID AL-GAR", "بنيد القار"), ("salmiya", "SALMIYA", "السالمية"), ("ras-al-ard", "RAS AL-ARD", "رأس الأرض"), ("shuwaikh", "SHUWAIKH RESIDENTIAL", "الشويخ السكنية"), ("shamiya", "SHAMIYA", "الشامية"),
          ("mansuriya", "MANSURIYA", "المنصورية"), ("daiya", "DA'IYA", "الدعية"), ("dasma", "DASMA", "الدسمة"), ("city-centre", "CITY CENTRE", "وسط المدينة"), ("hawally", "HAWALLY", "حولي"), ("jahra", "JAHRA", "الجهراء"), ("fahaheel", "FAHAHEEL", "الفحيحيل"), ("bayan", "BAYAN", "بيان"), ("gulf-street", "ARABIAN GULF STREET", "شارع الخليج العربي")]


def places():
    for id_, en, a in PLACES:
        b = path(rrect(2, 2, 508, 172, 18), W_) + path(rrect(9, 9, 494, 158, 12), "#0a4da3") + path(rrect(16, 16, 480, 144, 8), "none", W_, 5) + t(a, "naskh", 66, 256, 78, W_, 430) + t(en, "barlow6", 46, 256, 136, W_, 430, track=1.5)
        add("places", f"sign-{id_}", en.title().replace("'I", "'i"), 512, 176, b, 25, "Rear window, bumper or toolbox", arabic=a)
    heart = "M432 128C396 100 378 82 378 62C378 44 392 34 406 34C418 34 427 41 432 51C437 41 446 34 458 34C472 34 486 44 486 62C486 82 468 100 432 128Z"
    b = path(rrect(2, 2, 508, 172, 18), W_) + path(rrect(9, 9, 494, 158, 12), "#0a4da3") + path(rrect(16, 16, 480, 144, 8), "none", W_, 5) + t("شارع الحب", "naskh", 64, 200, 74, W_, 300) + t("LOVE STREET", "barlow6", 44, 200, 124, W_, 300, track=1.5) + t("2ND RING RD", "barlow6", 22, 200, 151, W_, track=1.5) + path(heart, "#e4283c", W_, 6)
    add("places", "sign-love-street", "Love Street", 512, 176, b, 25, "Rear window, bumper or toolbox", arabic="شارع الحب")



# ---- crews: the seven rival crews' crests, their symbols drawn ---------------------------------------
def crest(shape):
    c, w = 256, 226
    return {"circle": circle(c, 236, w), "diamond": poly([(c, 6), (c + 244, 236), (c, 466), (c - 244, 236)]), "hex": poly([(c + w * math.sin(math.radians(60 * i)), 236 - w * math.cos(math.radians(60 * i))) for i in range(6)]),
            "shield": "M30 34H482V262C482 380 380 440 256 466C132 440 30 380 30 262Z"}[shape]


def crown(c, d):
    return path("M136 246L118 120L190 176L256 92L322 176L394 120L376 246Z", c, d, 10) + path(rrect(136, 258, 240, 34, 6), c, d, 10) + path(circle(118, 112, 17) + circle(256, 84, 19) + circle(394, 112, 17), c, d, 8) + path(poly([(256, 176), (276, 206), (256, 236), (236, 206)]) + circle(190, 214, 11) + circle(322, 214, 11), d) + path("".join(circle(166 + 36 * i, 275, 6) for i in range(6)), d)


def gazelle(c, d):
    horn = "".join(f"M{256 + m * 20} 176C{256 + m * 34} 140 {256 + m * 66} 128 {256 + m * 62} 96C{256 + m * 60} 78 {256 + m * 44} 66 {256 + m * 48} 38C{256 + m * 84} 66 {256 + m * 92} 88 {256 + m * 88} 108C{256 + m * 82} 144 {256 + m * 52} 160 {256 + m * 44} 186Z" for m in (1, -1))
    ear = "".join(f"M{256 + m * 48} 196C{256 + m * 90} 160 {256 + m * 140} 158 {256 + m * 156} 172C{256 + m * 142} 204 {256 + m * 96} 224 {256 + m * 52} 218Z" for m in (1, -1))
    face = "M256 168C290 168 314 186 312 222C310 262 290 296 280 330C274 350 266 358 256 358C246 358 238 350 232 330C222 296 202 262 200 222C198 186 222 168 256 168Z"
    marks = "".join(f"M{256 + m * 30} 226C{256 + m * 44} 220 {256 + m * 52} 226 {256 + m * 50} 236C{256 + m * 40} 246 {256 + m * 30} 240 {256 + m * 30} 226Z" + f"M{256 + m * 34} 250L{256 + m * 42} 246L{256 + m * 22} 318L{256 + m * 16} 316Z" for m in (1, -1)) + "M244 336Q256 330 268 336L262 348H250Z"
    return path(union(horn), c) + path(union(ear, face), c) + path(marks, d) + path("".join(f"M{256 + m * 72} 200C{256 + m * 100} 180 {256 + m * 126} 176 {256 + m * 140} 178C{256 + m * 124} 196 {256 + m * 98} 208 {256 + m * 74} 210Z" for m in (1, -1)), d)


def hawk(c, d):
    return head_at(146, 66, .60, 0, dict(pale="#ffe9a0", pale2="#e0b030"))


def phantom(c, d):
    return path(crescent(256, 178, 116, .46, -.10, .86), c) + path("M250 214C250 176 276 156 300 156C326 156 350 178 350 214V292L333 276L317 294L300 276L283 294L267 276L250 292Z", c, d, 10) + path("M276 206q10 -12 18 4q-10 8 -18 -4ZM306 210q8 -16 18 -4q-8 12 -18 4Z", d)


def flame(c, d):
    return path("M262 60C286 116 350 148 350 232C350 296 308 334 256 334C202 334 162 294 162 236C162 192 188 170 196 132C214 146 224 160 226 182C246 156 262 118 262 60Z", c) + path("M260 196C276 230 306 244 306 282C306 312 284 330 256 330C228 330 206 310 206 280C206 254 222 244 228 222C240 230 246 238 248 250C256 234 262 216 260 196Z", d)


def scorpion(c, d):
    b = "".join(path(circle(256, y, r), c) for y, r in ((232, 40), (268, 34), (298, 28), (324, 21)))
    tail = "M256 320C256 372 356 366 366 290C372 244 344 218 318 206"
    b = path(tail, "none", c, 26) + path("M330 226L288 178L336 176C352 190 348 212 330 226Z", c) + b
    for m in (1, -1):
        b += path(f"M{256 + m * 30} 214C{256 + m * 70} 206 {256 + m * 92} 176 {256 + m * 88} 138", "none", c, 17) + path(f"M{256 + m * 88} 150C{256 + m * 56} 128 {256 + m * 60} 92 {256 + m * 92} 76C{256 + m * 82} 98 {256 + m * 86} 108 {256 + m * 96} 112C{256 + m * 98} 98 {256 + m * 104} 88 {256 + m * 120} 84C{256 + m * 132} 116 {256 + m * 116} 144 {256 + m * 88} 150Z", c)
        for y0, y1, x1 in ((240, 226, 92), (262, 262, 96), (284, 298, 88)):
            b += path(f"M{256 + m * 34} {y0}Q{256 + m * 66} {y0 - 22} {256 + m * x1} {y1}L{256 + m * (x1 + 10)} {y1 + 26}", "none", c, 9)
    return b + path(circle(244, 212, 5) + circle(268, 212, 5), d) + path("M222 246H290M228 280H284M234 308H278", "none", d, 5)


def bolt(c, d):
    blade = lambda r: xf(path("M246 60L266 60L272 250H240Z", c, d, 8) + path("M256 74V244", "none", d, 4) + path(rrect(210, 252, 92, 16, 6), c, d, 6) + path(rrect(246, 270, 20, 56, 8), c, d, 6), 0, 0, 1, r, 256, 214)
    return blade(38) + blade(-38) + path("M286 96L204 222H250L226 330L312 196H264Z", d, d, 16) + path("M286 96L204 222H250L226 330L312 196H264Z", c)


CREWS = [("salmiya-street-kings", "SALMIYA STREET KINGS", "السالمية", "SSK", "shield", "#c8cdd6", "#16a34a", crown, "#0b6b30"), ("gulf-road-gazelles", "GULF ROAD GAZELLES", "شارع الخليج", "GRG", "diamond", "#b84dd6", "#ffffff", gazelle, "#ffffff"),
         ("hawally-night-hawks", "HAWALLY NIGHT HAWKS", "حولي", "HNH", "hex", "#f5c211", "#111111", hawk, "#111111"), ("fahaheel-phantoms", "FAHAHEEL PHANTOMS", "الفحيحيل", "FP", "circle", "#e8641b", "#ffffff", phantom, "#ffffff"),
         ("jahra-junoon", "JAHRA JUNOON", "الجهراء", "JJ", "diamond", "#c1121f", "#111111", flame, "#ffd27a"), ("doha-dust-devils", "DOHA DUST DEVILS", "الدوحة", "DDD", "shield", "#565f6b", "#d97706", scorpion, "#ffb84a"), ("bayan-blade-runners", "BAYAN BLADE RUNNERS", "بيان", "BBR", "hex", "#0f766e", "#e2e8f0", bolt, "#f2f6fa")]


def crews():
    for id_, en, a, tag, shape, bg, line, sym, ink in CREWS:
        d = crest(shape); low = shape == "diamond"
        b = path(d, W_, W_, 30) + path(d, line) + xf(path(d, bg), 256 * .085, 236 * .085, .915)
        k = .82 if low else .74 if sym is scorpion else .94; b += xf(sym(ink, bg), 256 * (1 - k), 200 * (1 - k) - (14 if sym is scorpion else 0), k) + t(tag, "barlow", 54 if low else 76, 256, 402 if low else 380, ink if low or line == "#d97706" else line, track=6)
        plate = rrect(16, 424, 480, 118, 20); b += path(plate, W_, W_, 18) + path(plate, INK) + t(en, "barlow", 54, 256, 478, W_, 436, track=2) + t(a, "cairo", 42, 256, 527, GOLD, 400)
        add("crews", f"crew-{id_}", en.title(), 512, 556, xf(b, 256 * .03, 278 * .04, .97), 20, "Front wing or roof", arabic=a)



# ---- sponsors: the game's own made-up brands, off its billboards and tyres ----------------------------
def plate_of(w, h, bg, line, r=26):
    return path(rrect(3, 3, w - 6, h - 6, r), W_) + path(rrect(13, 13, w - 26, h - 26, r - 8), line) + path(rrect(21, 21, w - 42, h - 42, r - 14), bg)


def steam(x, y, h, c, w=9):
    return "".join(path(f"M{x + dx} {y}q{-h * .22} {-h * .28} 0 {-h * .5}q{h * .22} {-h * .24} 0 {-h * .5}", "none", c, w) for dx in (-26, 0, 26))


def rice(x, y, s=1.0, plate="#ffe9d4", food="#e8641b"):
    b = path("M-92 0C-86 -50 -46 -76 0 -76S86 -50 92 0Z", "#f7c56b") + path("".join(f"M{a} {b_}l9 -5" for a, b_ in ((-60, -22), (-40, -44), (-14, -30), (8, -56), (30, -34), (52, -20), (-22, -60), (18, -14), (-44, -8), (58, -40), (-2, -10))), "none", "#fff3d6", 7) + path("M-34 -64C-40 -92 -10 -106 10 -96C34 -98 46 -78 36 -62C20 -52 -16 -50 -34 -64Z", food) + path("M30 -84L58 -104", "none", W_, 10) + path(circle(62, -108, 8) + circle(68, -98, 7), W_)
    return xf(b + path("M-128 0H128C122 24 92 38 60 40H-60C-92 38 -122 24 -128 0Z", plate), x, y, s)


def sponsors():
    A = lambda id_, en, a, w, h, b, cm, place: add("sponsors", f"brand-{id_}", en, w, h, b, cm, place, arabic=a)
    b = plate_of(1024, 320, "#7a2d08", "#e8641b") + rice(192, 214, 1.0) + steam(192, 98, 64, "#ffe9d4") + t("بو مجبوس", "cairo", 108, 650, 116, "#ffe9d4", 590) + t("BU MACHBOOS", "barlow", 84, 650, 222, "#ffb27a", 590, track=6) + t("BEST MACHBOOS ON THE GULF", "barlow6", 36, 650, 276, "#ffe9d4", 590, track=3)
    A("bu-machboos", "Bu Machboos", "بو مجبوس", 1024, 320, b, 40, "Rear quarter or tailgate")
    b = plate_of(1024, 320, "#1a0a0a", "#c1121f") + head_at(66, 26, .64) + t("صقر", "cairo", 128, 874, 142, "#e4283c", 170) + t("SAQER", "dela", 130, 584, 168, "#ffd2c2", 392) + path(rrect(384, 204, 578, 62, 8), "#c1121f") + t("ENERGY   HUNT THE NIGHT", "barlow", 44, 673, 250, W_, 540, track=5)
    A("saqer", "Saqer Energy", "صقر", 1024, 320, b, 40, "Front wing or bumper corner")
    pin = xf(path(rrect(-15, -112, 30, 192, 8), "#8d6b12") + path(circle(0, -112, 52), "#f5c211") + path("".join(poly([(math.cos(a) * 46, -112 + math.sin(a) * 46), (math.cos(a + .2) * 74, -112 + math.sin(a + .2) * 74), (math.cos(a + .4) * 46, -112 + math.sin(a + .4) * 46)]) for a in [i * math.pi / 4 - .2 for i in range(8)]), "#f5c211") + path(circle(-14, -126, 15), "#ffe9a3"), 172, 206, 1, 28)
    b = plate_of(1024, 320, "#1c1c10", "#f5c211") + pin + t("كراج الدبوس", "cairo", 100, 636, 110, "#ffe9a3", 600) + t("AL-DABOOS", "dela", 80, 636, 214, "#f5c211", 600) + t("TUNING & DYNO", "barlow", 48, 636, 272, "#ffe9a3", 600, track=10)
    A("al-daboos", "Al-Daboos Garage", "كراج الدبوس", 1024, 320, b, 40, "Rear bumper or door sill")
    gate = path("M92 258V146C92 96 130 66 172 66S252 96 252 146V258H222V150C222 116 200 98 172 98S122 116 122 150V258Z", "#dcebff") + path("M140 258V160C140 136 154 124 172 124S204 136 204 160V258Z", "#3b82d4") + path(rrect(80, 250, 184, 16, 4), "#dcebff")
    b = plate_of(1024, 320, "#0a2a52", "#3b82d4") + gate + t("بنك الديرة", "cairo", 108, 640, 118, "#dcebff", 600) + t("BANK AL-DEERA", "barlow", 82, 640, 222, "#8fbdf2", 600, track=5) + t("DRIVE NOW, PAY LATER", "barlow6", 38, 640, 274, "#dcebff", 600, track=4)
    A("bank-al-deera", "Bank Al-Deera", "بنك الديرة", 1024, 320, b, 40, "Boot lid or rear wing")
    b = plate_of(1024, 320, "#2a0a3a", "#b84dd6") + path(crescent(180, 160, 92), "#f3dcff") + path(star(232, 124, 22) + star(258, 196, 13) + star(206, 214, 9), "#b84dd6") + t("ليالي السالمية", "cairo", 94, 640, 108, "#f3dcff", 610) + t("SALMIYA NIGHTS", "barlow", 82, 640, 224, "#dda2ee", 600, track=5) + t("OPEN UNTIL FAJER", "barlow6", 40, 640, 274, "#f3dcff", 600, track=6)
    A("salmiya-nights", "Salmiya Nights", "ليالي السالمية", 1024, 320, b, 40, "Rear quarter or side window")
    b = plate_of(1024, 320, "#3a2510", "#c98a3d") + xf(dallah(), 38, 28, .52) + t("قهوة", "cairo", 134, 838, 150, "#ffeeda", 240) + t("GAHWA", "dela", 104, 520, 164, "#c98a3d", 360) + path(rrect(330, 208, 632, 60, 8), "#c98a3d") + t("FIRST CUP FREE FOR RACERS", "barlow", 44, 646, 253, "#3a2510", 600, track=3)
    A("gahwa", "Gahwa", "قهوة", 1024, 320, b, 40, "Rear window or tailgate")
    fort = path("M70 262V150H92V128H114V150H136V128H158V150H186V128H208V150H230V128H252V150H274V262H214V214C214 188 196 172 172 172S130 188 130 214V262Z", "#dcffe9") + path("M144 262V216C144 198 156 188 172 188S200 198 200 216V262Z", "#16a34a") + path(rrect(60, 262, 224, 12, 3), "#dcffe9") + path("M158 128V84H214L198 98L214 112H166V128Z", "#16a34a")
    b = plate_of(1024, 320, "#0d3a1e", "#16a34a") + fort + t("دروازة مول", "cairo", 108, 644, 116, "#dcffe9", 600) + t("DARWAZA MALL", "barlow", 82, 644, 222, "#5fd48b", 600, track=6) + t("200 SHOPS", "barlow6", 40, 644, 274, "#dcffe9", 600, track=8)
    A("darwaza-mall", "Darwaza Mall", "دروازة مول", 1024, 320, b, 40, "Door sill or rear bumper")
    gear = minus(union(circle(172, 160, 74), "".join(xf_poly([(-17, -98), (17, -98), (23, -66), (-23, -66)], 172, 160, i * 45) for i in range(8))), circle(172, 160, 40))
    b = plate_of(1024, 320, "#252525", "#8a8a8a") + path(gear, "#f2f2f2") + path(circle(172, 160, 26), "#8a8a8a") + t("حولي موترز", "cairo", 98, 640, 108, "#f2f2f2", 600) + t("HAWALLY MOTORS", "barlow", 80, 640, 222, "#bdbdbd", 600, track=5) + t("JDM IMPORTS", "barlow6", 42, 640, 274, "#f2f2f2", 600, track=9)
    A("hawally-motors", "Hawally Motors", "حولي موترز", 1024, 320, b, 40, "Front bumper or side skirt")
    drop = "M172 268C130 210 104 172 104 132C104 92 134 62 172 62S240 92 240 132C240 172 214 210 172 268Z"
    b = plate_of(1024, 320, "#0f4f4a", "#2e978e") + path(drop, "#eafff9") + t("؟", "cairo", 104, 170, 168, "#0f4f4a") + t("وين؟", "cairo", 146, 842, 158, "#eafff9", 260) + t("WAIN?", "dela", 116, 492, 176, "#6fd6cb", 370) + t("WAIN NROOH?  YALLA", "barlow", 48, 632, 264, "#eafff9", 600, track=6)
    A("wain", "Wain?", "وين؟", 1024, 320, b, 40, "Rear window")
    for id_, nm, sub, a, bg, ink in (("khaleej-tyres", "KHALEEJ", "GT-R1 TYRES", "إطارات الخليج", "#14161a", "#efeae0"), ("rimal-tyres", "RIMAL", "SPORT TYRES", "إطارات رمال", "#8e1420", "#e8b34a"), ("saqr-tyres", "SAQR", "RADIAL TYRES", "إطارات صقر", "#2f3338", "#ffffff")):
        ring = path(circle(160, 160, 112), INK) + path(circle(160, 160, 104), "none", ink, 5, 'stroke-dasharray="14 11"') + path(circle(160, 160, 68), ink) + path(circle(160, 160, 60), bg) + "".join(xf(path(rrect(-7, -58, 14, 116, 5), ink), 160, 160, 1, r) for r in (0, 36, 72, 108, 144)) + path(circle(160, 160, 15), bg)
        b = plate_of(1024, 320, bg, ink) + ring + t(nm, "dela", 128, 640, 156, ink, 640) + t(sub, "barlow", 54, 474, 254, ink, 300, track=5) + t(a, "cairo", 62, 806, 256, ink, 320)
        A(id_, f"{nm.title()} tyres", a, 1024, 320, b, 40, "Front wing, ahead of the wheel")


def xf_poly(pts, x, y, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return poly([(x + a * c - b * s, y + a * s + b * c) for a, b in pts])


# ---- race marks --------------------------------------------------------------------------------------
def race():
    A = lambda id_, en, a, w, h, b, cm, place: add("race", f"race-{id_}", en, w, h, b, cm, place, arabic=a)
    for id_, m, side in (("tow-left", 1, "left"), ("tow-right", -1, "right")):
        arrow = poly([(256 - m * 236, 128), (256 - m * 118, 22), (256 - m * 118, 72), (256 + m * 236, 72), (256 + m * 236, 184), (256 - m * 118, 184), (256 - m * 118, 234)])
        b = path(arrow, W_, W_, 34) + path(arrow, RED, RED, 8) + t("TOW", "barlow", 92, 256 + m * 12, 160, W_, track=6) + t("سحب", "cairo", 62, 256 + m * 160, 152, W_, 116)
        A(id_, f"Tow point, arrow {side}", "سحب", 512, 256, b, 12, "Beside the tow hook, front and rear")
    b = path("M256 26L494 446H18Z", W_, W_, 30) + path("M256 40L478 436H34Z", "#0a4da3", "#0a4da3", 12) + path("M286 130L176 300H244L214 412L346 236H274Z", "#e4283c", W_, 10)
    A("cut-off", "Battery cut-off", "قاطع البطارية", 512, 470, b, 10, "Below the windscreen, by the switch")
    b = path(circle(256, 256, 250), W_) + path(circle(256, 256, 238), RED) + path(circle(256, 256, 196), W_) + t("E", "barlow", 330, 256, 372, RED)
    A("extinguisher", "Fire extinguisher", "طفاية حريق", 512, 512, b, 10, "Below the windscreen, by the handle")
    for num, en, a, col in (("95", "SUPER", "خصوصي ٩٥", "#c1121f"), ("98", "ULTRA", "ألترا ٩٨", "#0a4da3")):
        b = path(rrect(4, 4, 504, 504, 66), W_) + path(rrect(18, 18, 476, 476, 54), col) + path(rrect(40, 236, 432, 236, 36), W_) + t(en, "barlow", 92, 256, 122, W_, 420, track=12) + t(a, "cairo", 62, 256, 198, W_, 400) + t(num, "barlow", 250, 256, 444, col, track=4)
        A(f"fuel-{num}", f"Fuel, {en.title()} {num}", a, 512, 512, b, 7, "Inside the fuel flap")
    b = path(rrect(4, 4, 504, 236, 30), W_) + path(rrect(14, 14, 484, 216, 22), INK) + path(circle(118, 122, 74), "none", GOLD, 12, 'stroke-dasharray="330 140" transform="rotate(130 118 122)"') + path("M108 134L166 74L128 142Z", RED, RED, 4) + path(circle(118, 138, 12), W_) + t("32", "barlow", 148, 304, 144, W_) + t("PSI", "barlow", 58, 428, 144, GOLD) + t("COLD", "barlow", 42, 292, 204, W_, track=3) + t("بارد", "cairo", 44, 412, 204, W_)
    A("pressure", "Tyre pressure, cold", "بارد", 512, 244, b, 8, "On the wheel arch, above each tyre")
    for id_, en, a, col, art in (("open", "OPEN", "افتح", "#007a3d", "M96 62L156 128L96 194V152H40V104H96Z"), ("push", "PUSH", "ادفع", "#0a4da3", "M52 76H84V180H52ZM168 128L104 72V108H92V148H104V184Z"), ("no-step", "NO STEP", "لا تدوس", RED, None), ("hot", "HOT", "حار", "#e8641b", None), ("jack", "JACK", "جك", INK, "M104 196H56V176H94L60 128L104 72L148 128L114 176H152V196ZM104 100L84 128H124Z")):
        b = path(rrect(4, 4, 504, 248, 30), W_) + path(rrect(14, 14, 484, 228, 22), col)
        if id_ == "no-step":
            b += path("M104 74C124 74 130 94 127 114C125 130 118 138 104 138S83 130 81 114C78 94 84 74 104 74ZM86 148H122C122 168 116 180 104 180S86 168 86 148Z", W_) + path(circle(104, 128, 72), "none", W_, 14) + path("M54 78L154 178", "none", W_, 14)
        elif id_ == "hot":
            b += "".join(path(f"M{x} 196c-34 -32 26 -52 0 -84s8 -40 8 -52", "none", W_, 13) for x in (62, 104, 146))
        else:
            b += path(art, W_)
        b += t(en, "barlow", 98, 338, 122, W_, 290, track=4) + t(a, "cairo", 80, 338, 212, W_, 280)
        A(id_, en.capitalize(), a, 512, 256, b, 9, {"open": "Bonnet and boot pins", "push": "Where the marshals push", "no-step": "Front splitter and side skirts", "hot": "Beside the exhaust", "jack": "Sill, at the jacking point"}[id_])
    b = path(rrect(4, 4, 1016, 180, 24), W_) + path(rrect(12, 12, 1000, 164, 17), INK) + clip("f", rrect(30, 34, 236, 118, 8), path("M30 34H266V73.3H30Z", GREEN) + path("M30 73.3H266V112.7H30Z", W_) + path("M30 112.7H266V152H30Z", "#ce1126") + path("M30 34L89 73.3V112.7L30 152Z", "#0a0a0a")) + path(rrect(288, 62, 706, 96, 8), W_) + t("DRIVER", "barlow", 34, 292, 50, GOLD, at="start", track=4) + t("السائق", "cairo", 36, 990, 50, GOLD, at="end")
    A("driver", "Driver name strip, write your own", "السائق", 1024, 188, b, 30, "Roof edge above the door, both sides")
    b = path(rrect(4, 4, 504, 504, 40), W_) + path(rrect(16, 16, 480, 480, 30), "#f5c211") + path("M256 48L344 156H290V296H222V156H168Z", INK) + t("PIT", "barlow", 128, 256, 412, INK, track=10) + t("الصيانة", "cairo", 72, 256, 478, INK, 300)
    A("pit", "Pit lane", "الصيانة", 512, 512, b, 14, "Garage wall or toolbox")


# ---- windscreen banners ------------------------------------------------------------------------------
def strip(bg, body, line=None):
    d = "M18 40Q800 -8 1582 40L1552 236Q800 190 48 236Z"; k = clip("b", d, path("M0 0H1600V260H0Z", bg) + body)
    return k + path(d, "none", line or W_, 8)


def arch(d):
    return bend(d, lambda x, y: (x, y + ((x - 800) / 782) ** 2 * 47), 9)


def banners():
    L = lambda s, k, z, x, y, c, room, track=0: path(arch(text(s, k, fit(s, k, z, room, track), x, y, "middle", track)[0]), c)
    A = lambda id_, en, a, b: add("banners", f"banner-{id_}", en, 1600, 250, b, 125, "Top of the windscreen", arabic=a)
    A("night-racers-ar", "Windscreen banner, Arabic name", "متسابقو الليل", strip(INK, L("متسابقو الليل", "cairo", 170, 800, 142, W_, 900) + path(arch(rrect(120, 96, 220, 16, 3) + rrect(1260, 96, 220, 16, 3)), EMBER)))
    A("night-racers-en", "Windscreen banner, English name", "متسابقو الليل", strip(RED, L("NIGHT RACERS", "dela", 150, 800, 152, W_, 1240)))
    f = path("M0 0H1600V86H0Z", GREEN) + path("M0 86H1600V164H0Z", W_) + path("M0 164H1600V260H0Z", "#ce1126") + path("M0 0L230 86V164L0 260Z", "#0a0a0a")
    A("kuwait", "Windscreen banner, Kuwait", "الكويت", strip(W_, f + path(arch(rrect(470, 28, 660, 150, 18)), W_) + L("KUWAIT", "barlow", 128, 640, 152, INK, 290, 4) + L("الكويت", "cairo", 118, 960, 146, INK, 290), INK))
    A("gulf-road", "Windscreen banner, Gulf Road", "شارع الخليج", strip("#0a4da3", L("GULF ROAD", "barlow", 150, 470, 158, W_, 620, 8) + L("شارع الخليج", "cairo", 134, 1130, 146, W_, 640)))
    A("sadu", "Windscreen banner, Sadu weave", "يلا", strip("#8e1420", sadu(0, 1600, 0, 252, 60) + path(arch(rrect(560, 20, 480, 168, 14)), INK) + path(arch(rrect(572, 32, 456, 144, 8)), "none", GOLD, 5) + L("يلا", "cairo", 118, 910, 122, W_, 200) + L("YALLA", "dela", 74, 706, 130, W_, 220), INK))
    A("black-demon", "Windscreen banner, Black Demon", "الشيطان الأسود", strip("#0d0c10", xf(demon(BONE, white=0, edge=7)[0], 694, 20, .40) + L("BLACK DEMON", "barlow", 128, 400, 152, "#d9d3df", 520, 8) + L("الشيطان الأسود", "cairo", 118, 1190, 144, "#ff5a1f", 540), "#ff5a1f"))


# ---- sayings, most of them the rivals' own words in the game -------------------------------------------
def sayings():
    A = lambda id_, en, a, w, h, b, cm: add("sayings", f"say-{id_}", en, w, h, b, cm, "Rear window, bumper, helmet or laptop", arabic=a)
    d = poly([(70, 12), (1012, 12), (954, 308), (12, 308)]); b = path(d, W_, W_, 20) + path(d, RED) + path(poly([(92, 250), (962, 250), (954, 292), (84, 292)]), INK) + path("".join(poly([(130 + 96 * i, 262), (188 + 96 * i, 262), (184 + 96 * i, 280), (126 + 96 * i, 280)]) for i in range(9)), "#fbd36b") + t("شارع الخليج لي أنا", "cairo", 94, 526, 116, W_, 800) + t("GULF ROAD IS MINE", "barlowi", 82, 512, 228, W_, 780, track=5)
    A("gulf-road-is-mine", "Gulf Road is mine", "شارع الخليج لي أنا", 1024, 320, b, 20)
    d = rrect(10, 10, 1004, 300, 24); haz = lambda y: "".join(poly([(x, y + 34), (x + 34, y), (x + 74, y), (x + 40, y + 34)]) for x in range(-40, 1060, 80))
    b = path(d, W_, W_, 16) + clip("h", d, path("M0 0H1024V320H0Z", "#f5c211") + path("M0 0H1024V44H0ZM0 276H1024V320H0Z", INK) + path(haz(10) + haz(276), "#f5c211")) + t("محد يعدّيني في حولي", "cairo", 94, 512, 142, INK, 900) + t("NOBODY PASSES ME IN HAWALLY", "barlow", 66, 512, 244, INK, 900, track=2)
    A("hawally", "Nobody passes me in Hawally", "محد يعدّيني في حولي", 1024, 320, b, 20)
    b = path(rrect(8, 8, 1008, 304, 152), W_) + path(rrect(20, 20, 984, 280, 140), "#1a0a0a") + path(circle(160, 160, 122), "#c1121f") + path(crescent(112, 118, 62, .4, -.2, .9), "#ffd2c2") + head_at(62, 40, .56) + t("الصقر يصيد في الليل", "cairo", 98, 634, 146, "#ffd2c2", 620) + t("THE FALCON HUNTS AT NIGHT", "barlow", 66, 634, 230, W_, 620, track=3)
    A("falcon-hunts", "The falcon hunts at night", "الصقر يصيد في الليل", 1024, 320, b, 20)
    b = path(circle(256, 256, 250), W_) + path(circle(256, 256, 238), "#7a2d08") + path(circle(256, 256, 230), "none", "#ffb27a", 4) + rice(256, 330, 1.12) + steam(256, 196, 58, "#ffe9d4") + path(ring_text("LOSER BUYS THE MACHBOOS", "barlow", 47, 256, 256, 178, -90, 3), W_) + path(ring_text("اللي يخسر يعزم على المجبوس", "cairo", 40, 256, 256, 204, 90, inside=True), "#ffd9a8")
    A("machboos", "Loser buys the machboos", "اللي يخسر يعزم على المجبوس", 512, 512, b, 12)
    puff = lambda x, y, r: circle(x, y, r); cloud = union(*[puff(*c) for c in ((116, 222, 66), (196, 178, 84), (290, 214, 72), (74, 262, 44), (166, 258, 62), (256, 268, 50), (330, 262, 42))])
    d = rrect(20, 60, 984, 240, 30); b = path(union(d, cloud), W_, W_, 24) + path(d, "#565f6b") + path(cloud, SAND) + path("M96 236q34 -44 78 -14q-36 -4 -46 26M190 200q50 -40 92 4q-48 -14 -66 22M236 262q30 -26 62 0", "none", "#c9a75e", 11) + t("الغبار اللي وراك؟ هذا أنا", "cairo", 84, 680, 166, W_, 600) + t("THE DUST BEHIND YOU? THAT'S ME", "barlow", 58, 680, 244, "#ffd9a0", 600, track=2)
    A("dust", "The dust behind you? That's me", "الغبار اللي وراك؟ هذا أنا", 1024, 346, b, 20)
    sword = path("M250 92C420 40 700 34 936 96C700 74 450 86 262 128Z", "#e2e8f0") + path("M256 112C440 66 700 58 936 96C700 74 450 86 262 128Z", "#9fb1bd") + path("M262 78L286 146L262 154L236 88Z", GOLD) + path("M250 100L128 142C104 150 92 176 106 186C122 196 134 178 150 172L264 136Z", "#5b3a1e") + path(circle(104, 180, 17), GOLD)
    d = rrect(10, 40, 1004, 286, 40); b = path(d, W_, W_, 16) + path(d, "#0f766e") + sword + t("السيف قطع قبلك خمسة", "cairo", 92, 540, 212, W_, 780) + t("FIVE BEFORE YOU. YOU ARE THE SIXTH", "barlow", 58, 540, 284, "#bfeee6", 860, track=2)
    A("sword", "Five before you. You are the sixth", "السيف قطع قبلك خمسة... إنت السادس", 1024, 340, b, 20)
    ghost = "M256 92C336 92 384 150 384 226V398L350 366L318 398L286 366L256 398L226 366L194 398L162 366L128 398V226C128 150 176 92 256 92Z"
    b = path(circle(256, 256, 250), W_) + path(circle(256, 256, 238), "#0a0a0c") + path(circle(256, 256, 226), "none", "#38e8ff", 6) + xf(path(ghost, "#38e8ff", "#38e8ff", 16, 'opacity=".28"') + path(ghost, "#eafcff") + path("M182 214L236 236L230 270Q196 268 182 214ZM330 214L276 236L282 270Q316 268 330 214Z", "#0a0a0c") + path("M212 318Q256 296 300 318L284 330Q256 316 228 330Z", "#0a0a0c"), 58, 66, .77) + path(ring_text("NOBODY BEATS THE GHOST", "barlow", 47, 256, 256, 180, -90, 4), W_) + path(ring_text("الشبح ما ينغلب", "cairo", 46, 256, 256, 203, 90, inside=True), "#38e8ff")
    A("ghost", "Nobody beats the ghost", "الشبح ما ينغلب", 512, 512, b, 12)
    ar_l, en_l = text("يلا نتسابق", "cairo", 166, 512, 166)[0], text("LET'S RACE", "barlowi", 116, 512, 316, track=9)[0]
    b = path(ar_l + en_l, W_, W_, 62) + path(ar_l + en_l, INK, INK, 26) + path(ar_l, EMBER) + path(en_l, W_)
    A("lets-race", "Let's race", "يلا نتسابق", 1024, 360, b, 20)
    b = path(rrect(6, 6, 500, 500, 250), W_) + path(circle(256, 256, 238), GREEN) + path(circle(256, 256, 216), "none", W_, 6) + t("يلا يلا", "cairo", 158, 256, 252, W_, 380) + t("GO GO GO", "barlowi", 98, 256, 362, "#fbd36b", 330, track=4)
    A("go-go-go", "Go go go", "يلا يلا", 512, 512, b, 10)
    sky = clip("i", rrect(18, 18, 988, 304, 34), grad("s", "#141033", "#5a2f6e") + path("M0 0H1024V340H0Z", "url(#s)") + path(crescent(168, 118, 66), "#fbe7b0") + path("".join(circle(x, y, r) for x, y, r in ((300, 60, 4), (420, 44, 3), (560, 66, 4), (720, 42, 3), (860, 70, 4), (950, 40, 3), (70, 60, 3), (250, 130, 3))), W_) + skyline(0, 1024, 322, 1.05, "#0b0a1c"))
    b = path(rrect(4, 4, 1016, 332, 46), W_) + sky + t("بعد منتصف الليل", "cairo", 98, 610, 118, W_, 700) + t("AFTER MIDNIGHT", "barlow", 76, 610, 224, "#fbd36b", 700, track=9)
    A("after-midnight", "After midnight", "بعد منتصف الليل", 1024, 340, b, 20)


# ---- icons: things to cut out ------------------------------------------------------------------------
def dallah():
    """The Gulf coffee pot, brass."""
    body = "M176 440C146 356 206 312 220 262C226 240 224 218 214 200H300C290 218 288 240 296 262C310 312 368 356 338 440Z"; neck = "M210 200C206 182 190 168 180 152H334C324 168 308 182 304 200Z"; lid = "M186 152C196 112 230 96 257 94C284 96 318 112 328 152Z"
    spout = "M300 262C352 248 388 208 398 130L446 104C452 196 398 276 312 306Z"; foot = rrect(184, 440, 146, 20, 6); fin = circle(257, 82, 14) + circle(257, 58, 9) + "M253 54L257 18L261 54Z"; handle = "M196 190C116 172 84 262 122 340C134 364 158 376 178 372"
    one = union(body, neck, lid, spout, foot, circle(257, 82, 14), circle(257, 58, 9), "M253 54L257 18L261 54Z")
    b = path(handle, "none", W_, 60) + path(one, W_, W_, 38) + path(handle, "none", "#b8741f", 22) + path(handle, "none", "#e9b04c", 9) + grad("b", "#f6cf74", "#b8741f", 1, .4) + path(one, "url(#b)")
    b += path("M262 94C284 96 318 112 328 152H334C324 168 308 182 304 200H300C290 218 288 240 296 262C310 312 368 356 338 440H290C312 350 262 300 262 200Z", "#8a4f12", extra='opacity=".42"') + path("M180 152H334M212 200H302M184 440H330", "none", "#7a4510", 6) + path("M196 384Q257 408 320 384M200 404Q257 428 316 404", "none", "#7a4510", 5) + path("".join(poly([(206 + 17 * i, 172), (214.5 + 17 * i, 182), (223 + 17 * i, 172), (214.5 + 17 * i, 162)]) for i in range(6)), "#7a4510") + path("M214 330C224 300 238 290 240 262", "none", "#fff0c2", 9)
    return b


def icons():
    A = lambda id_, en, a, w, h, b, cm, place="Laptop, helmet, toolbox or rear window": add("icons", f"icon-{id_}", en, w, h, b, cm, place, arabic=a)
    A("dallah", "Coffee pot", "دلة", 500, 500, xf(dallah(), -4, 10), 9)
    glass = "M176 92C172 150 214 178 214 226C214 274 166 300 176 372C182 398 214 408 256 408S330 398 336 372C346 300 298 274 298 226C298 178 340 150 336 92Z"
    tea = "M186 150C196 184 224 200 224 228C224 278 178 304 188 368C196 390 222 396 256 396S316 390 324 368C334 304 288 278 288 228C288 200 316 184 326 150Z"
    sil = union(glass, "M92 412H420C410 446 340 462 256 462S102 446 92 412Z", rrect(226, 26, 60, 60, 20))
    b = path(sil, W_, W_, 40) + path("M92 412H420C410 446 340 462 256 462S102 446 92 412Z", "#f4f1ea") + path("M256 412H420C410 446 340 462 256 462Z", "#cfc7b8") + path("M106 418H406", "none", "#c1121f", 7) + path(glass, "#dfeef2") + grad("t", "#e0721c", "#8e1c0c") + path(tea, "url(#t)") + path("M286 150H326C316 184 288 200 288 228C288 278 334 304 324 368C316 390 290 396 270 396C312 330 262 288 264 228C264 196 280 178 286 150Z", "#5d0f06", extra='opacity=".45"') + path("M200 108C200 150 226 176 230 204M206 320C202 338 202 352 206 366", "none", W_, 9) + path("M178 94H334", "none", "#d9a441", 8) + "".join(path(f"M{x} 78q-11 -14 0 -26t0 -24", "none", "#9fb1bd", 7) for x in (238, 256, 274))
    A("istikana", "Tea in an istikana", "استكانة چاي", 512, 500, b, 8)
    c, d = 226, 280; body = union(circle(c, d, 176), poly([(c, d - 176), (468, d - 176), (468, d - 76), (c, d - 60)])); blades = "".join(f"M{n(c + 34 * math.cos(a))} {n(d + 34 * math.sin(a))}Q{n(c + 84 * math.cos(a + .1))} {n(d + 84 * math.sin(a + .1))} {n(c + 104 * math.cos(a + .62))} {n(d + 104 * math.sin(a + .62))}L{n(c + 104 * math.cos(a + .80))} {n(d + 104 * math.sin(a + .80))}Q{n(c + 76 * math.cos(a + .36))} {n(d + 76 * math.sin(a + .36))} {n(c + 34 * math.cos(a + .42))} {n(d + 34 * math.sin(a + .42))}Z" for a in [i * math.pi / 4.5 for i in range(9)])
    flange = rrect(456, d - 192, 34, 132, 8); b = path(union(body, flange), W_, W_, 40) + grad("m", "#eef2f5", "#8d9aa5", 1, .8) + path(union(body, flange), "url(#m)") + path(f"M{c} {d + 176}A176 176 0 0 0 {c + 176} {d}L{c + 140} {d}A140 140 0 0 1 {c} {d + 140}Z", "#5d6b77", extra='opacity=".55"') + path(f"M{c - 150} {d - 20}A152 152 0 0 1 {c - 20} {d - 150}", "none", W_, 11) + path("".join(circle(c + 153 * math.cos(math.radians(q)), d + 153 * math.sin(math.radians(q)), 9) for q in (25, 70, 115, 160, 205)), "#46525d") + path(circle(c, d, 122), "#46525d") + path(circle(c, d, 110), INK) + path(blades, "#cfd8df") + path(circle(c, d, 36), "#8d9aa5") + path(poly([(c + 17 * math.cos(math.radians(60 * i)), d + 17 * math.sin(math.radians(60 * i))) for i in range(6)]), INK)
    A("turbo", "Turbo", "تيربو", 512, 480, xf(b, 2, -14, .95), 10)
    def piston():
        rod = "M240 230H272L282 392H230Z"; big = circle(256, 430, 50); crown_ = rrect(168, 60, 176, 74, 14); skirt = "M172 128H340V226C340 240 330 248 318 248H296C290 222 276 214 256 214S222 222 216 248H194C182 248 172 240 172 226Z"
        one = union(rod, big, crown_, skirt); return one, path(one, "#dfe5ea") + path("M256 60H330C338 60 344 66 344 74V226C340 240 330 248 318 248H296C290 222 276 214 256 214Z", "#a9b6c0") + path("M168 88H344M168 106H344M168 124H344", "none", INK, 7) + path("M256 230H272L282 392H256Z", "#a9b6c0") + path(circle(256, 430, 29), INK) + path(circle(256, 184, 15), INK) + path("M206 442H222M290 442H306", "none", INK, 9)
    one, face = piston(); rot = lambda r, w: f'<g transform="rotate({r} 256 262)">{w}</g>'
    b = "".join(rot(r, path(one, W_, W_, 38)) for r in (-42, 42)) + rot(-42, face) + rot(42, path(one, W_, W_, 14) + face)
    A("pistons", "Crossed pistons", "بساتم", 512, 512, xf(b, 26, 20, .9), 10)
    plug = union(rrect(236, 24, 40, 46, 8), "M226 66H286L296 200H216Z", rrect(196, 196, 120, 62, 8), rrect(218, 254, 76, 120, 4), "M294 340H322V404H262V386H302V360H294Z", rrect(246, 370, 20, 18, 3))
    face = path(plug, "#cfd8df") + path("M226 66H286L296 200H216Z", W_) + path("M256 66H286L296 200H256Z", "#d5dde3") + path("M223 96H289M221 122H291M219 148H293M217 174H295", "none", "#9fb1bd", 6) + path(rrect(236, 24, 40, 46, 8), "#8d9aa5") + path(rrect(196, 196, 120, 62, 8), "#8d9aa5") + path("M236 196V258M276 196V258", "none", "#46525d", 6) + path("".join(f"M218 {y}L294 {y - 10}" for y in range(276, 376, 17)), "none", "#46525d", 6)
    spark = star(232, 424, 62, 8, .4, 10); b = f'<g transform="rotate(34 256 240)">' + path(plug, W_, W_, 40) + path(spark, W_, W_, 34) + face + path(spark, EMBER) + path(star(232, 424, 34, 8, .45, 10), "#fbd36b") + "</g>"
    A("spark-plug", "Spark plug", "بوجي", 512, 512, xf(b, 30, 10, .92), 9)
    for id_, dg, en in (("gear-gate", "123456R", "Gear pattern"), ("gear-gate-arabic", "١٢٣٤٥٦R", "Gear pattern, Arabic numbers")):
        xs = (128, 212, 296, 380); g = "M128 176V344M212 176V344M296 176V344M128 260H380V344" ; b = path(circle(256, 256, 250), W_) + path(circle(256, 256, 238), INK) + path(circle(256, 256, 222), "none", "#4a515c", 5) + path(g, "none", W_, 15)
        for i, (x, y) in enumerate(((128, 150), (128, 408), (212, 150), (212, 408), (296, 150), (296, 408), (380, 408))):
            b += t(dg[i], "barlow" if dg[i].isascii() else "plex", 66, x, y, RED if i == 6 else W_)
        A(id_, en, "ناقل الحركة", 512, 512, b, 5, "Top of the gear knob")
    fl = "M330 96C250 60 210 96 160 84C176 104 180 112 176 128C130 108 92 132 24 116C62 146 84 158 88 182C60 178 40 190 6 188C44 210 66 226 66 256C44 252 34 262 14 268C52 282 74 300 88 326C72 328 62 338 46 346C92 346 122 366 150 392C146 402 138 410 134 420C190 404 240 430 330 416Z"
    fl2 = "M330 146C262 116 232 142 186 136C196 152 196 162 188 176C148 166 118 178 78 178C108 196 126 214 126 240C112 240 104 246 90 252C126 262 140 288 146 312C136 316 132 324 124 332C164 328 192 350 206 376C250 360 290 376 330 366Z"
    b = path(fl, W_, W_, 36) + path(circle(330, 256, 172), W_, W_, 36) + path(fl, "#ff5a1f") + path(fl2, "#fbb03b") + path(circle(330, 256, 172), INK) + path(circle(330, 256, 156), "none", "#4a515c", 6, 'stroke-dasharray="22 12"') + path(circle(330, 256, 112), "#dfe5ea") + path(circle(330, 256, 98), "#2b3038") + "".join(f'<g transform="rotate({r} 330 256)">' + path("M318 160H342L350 246H310Z", "#dfe5ea") + path("M330 160H342L350 246H330Z", "#a9b6c0") + "</g>" for r in range(0, 360, 72)) + path(circle(330, 256, 26), "#dfe5ea") + path(circle(330, 256, 11), INK)
    A("flaming-tyre", "Flaming tyre", "تاير ناري", 560, 470, xf(b, 26, -10, .95), 14)


# ---- tyre lettering ----------------------------------------------------------------------------------
def tyres():
    for id_, en, a, col, parts in (("khaleej", "Khaleej GT-R1, raised white", "الخليج", "#efeae0", (("KHALEEJ", "dela", 98, -90, 10), ("GT-R1", "barlow", 100, 0, 14))), ("rimal", "Rimal Sport, amber", "رمال", "#e8b34a", (("RIMAL", "dela", 98, -90, 18), ("SPORT", "barlow", 100, 0, 14))), ("saqr", "Saqr Radial, white", "صقر", "#ffffff", (("SAQR", "dela", 98, -90, 20), ("RADIAL", "barlow", 100, 0, 12))),
                                   ("night-racers", "Night Racers, both languages", "متسابقو الليل", "#ffffff", (("NIGHT RACERS", "barlow", 96, -90, 10), ("متسابقو الليل", "cairo", 80, 0, 0)))):
        b = "".join(path(ring_text(s, k, z, 512, 512, 412, m + h, tr), col) for s, k, z, m, tr in parts for h in (0, 180))
        if id_ == "night-racers":
            b += path("".join(circle(512 + 447 * math.cos(math.radians(m)), 512 + 447 * math.sin(math.radians(m)), 13) for m in (-48, 48, 132, 228)), EMBER)
        else:
            b += path("".join(bend(rrect(-52, -42, 104, 16, 4), lambda x, y, m=m: (512 + (412 - y) * math.cos(math.radians(m) + x / 412), 512 + (412 - y) * math.sin(math.radians(m) + x / 412))) for m in (-39, 39, 141, 219)), col)
        add("tyres", f"tyre-{id_}", en, 1024, 1024, b, 60, "Tyre wall, outer face, all four wheels", "dark", a)


SHEETS = [emblems, kuwait, places, crews, sponsors, race, banners, sayings, icons, tyres]
