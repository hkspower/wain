# ------------------------------------------------------------------ the bigger shop
def hose_ribbed(pts, r, m, n=46):
    P = smooth_path(pts, 30); return tube(P, r, m, smooth=False, radii=[1 if k % 2 else .84 for k in range(n * 2)])


def brake_lines():
    P = [((1.02 + .1 * math.sin(3 * a)) * math.cos(a), (1.02 + .1 * math.sin(3 * a)) * math.sin(a), .09 + .15 * a / TAU) for a in np.linspace(0, 3.2 * TAU, 260)]
    b = mat("braid", (.52, .53, .55), 1, .36, bump=1, scale=90); tube(P, .07, b, smooth=False)
    for e, q in ((P[0], P[3]), (P[-1], P[-4])):
        d = Vector(e) - Vector(q); d.normalize(); M_ = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        for o in (lathe([(0, 0), (.1, 0), (.1, .12), (.075, .14), (.075, .34), (.05, .36), (0, .36)], brass(), seg=40), lathe([(0, .12), (.14, .12), (.14, .22), (0, .22)], brass(), seg=6, sharp=20)): o.matrix_world = Matrix.Translation(e) @ M_


def brake_ducts():
    hose_ribbed([(-1.9, .5, .55), (-1.0, .1, .5), (.0, .2, .62), (.9, .5, 1.0), (1.6, .4, 1.5)], .34, black())
    o = lathe([(.34, 0), (.36, .1), (.5, .5), (.62, .8), (.66, .86), (.6, .84), (.46, .5), (.32, .1), (.32, 0)], mat("ductpl", (.02, .02, .022), 0, .42), seg=72); o.matrix_world = Matrix.Translation((-1.8, .5, .55)) @ Matrix.Rotation(-math.pi / 2 - .15, 4, "Y") @ Matrix.Rotation(.2, 4, "X") @ Matrix.Diagonal((.72, 1.4, 1, 1))
    def plate():
        ring(.55, 1.35, .05, alu(), (0, 0, 0), seg=96); bolt_circle(.7, 5, .03, size=.05); ring(.3, .4, .5, alu(), (.0, .95, -.2))
        for k in range(16): box(.4, .04, .05, dark_steel(), (.95 * math.cos(k * TAU / 16), .95 * math.sin(k * TAU / 16), .03), 0, (0, 0, k * TAU / 16))
    group(plate, at=(2.0, -.05, 1.37), rot=(math.pi / 2, 0, -.5))


def discs_pair():
    group(brake, 1.9, steel(), None, 0, True, 14, black(), at=(-.75, 0, 0), rot=(0, 0, .25)); group(brake, 1.9, steel(), None, 0, True, 14, black(), at=(1.0, .75, 0), rot=(0, .0, -.2))


def track_kit():
    brake(1.82, steel(), blue(), 4, False, 14, black())
    group(lambda: gear(.62, 48, .1, dark_steel(), (0, 0, .6), "z", .52, web=False), at=(0, 0, 1.84), rot=(math.pi / 2, 0, 0)); box(.16, .3, .22, black(), (.1, -.72, 2.56), .03); tube([(.1, -.78, 2.6), (.5, -1.0, 2.9), (1.2, -1.0, 2.6), (2.0, -.8, 1.2), (2.4, -.7, .2)], .035, black())


def bare_tyre(R, w, tread, side=.3, drops=False):
    def one():
        tyre(R, w, tread, side); r = R * (1 - side); lathe([(r, -w * .43), (r * 1.02, -w * .4), (r * 1.22, 0), (r * 1.02, w * .4), (r, w * .43)], rubber(), (0, 0, 0), "y", 120)
        for s in (-1, 1): ring(r - .02, r + .07, .06, rubber(), (0, s * w * .43, 0), "y", seg=120)
    group(one, at=(0, 0, R), rot=(0, 0, math.radians(-40)))
    if drops:
        g = mat("water", (1, 1, 1), 0, .0, trans=1, ior=1.33); rnd = np.random.default_rng(4)
        for k in range(46):
            a = rnd.uniform(-1.3, 1.5); u = rnd.uniform(-.8, .8); p = Matrix.Rotation(math.radians(-40), 4, "Z") @ Vector((R * math.sin(a), u * w / 2, R * math.cos(a))); q = rnd.uniform(.02, .06); o = lathe([(0, -q), (q * .7, -q * .7), (q, 0), (q * .7, q * .7), (0, q)], g, seg=18); o.location = p + Vector((0, 0, R))
        bpy.context.view_layer.update()


def t_touring(u, t):
    k = (t * 78 + (.5 if int((u + 1) * 5) % 2 else 0)) % 1
    return max(1.0 if min(abs(u - c) for c in (-.6, -.2, .2, .6)) < .035 else 0, .7 if k < .17 else 0)


def t_rain(u, t):
    k = (t * 34 - abs(u) * 1.7) % 1
    return max(1.0 if abs(u) < .07 or abs(abs(u) - .42) < .035 else 0, 1.0 if k < .27 and abs(u) > .07 else 0)


def t_wide(u, t):
    k = (t * 40 + abs(u) * .9) % 1
    return max(1.0 if min(abs(u - .2), abs(u + .2), abs(abs(u) - .55)) < .035 else 0, .9 if abs(u) > .2 and k < .16 else 0)


def t_semi(u, t):
    return max(1.0 if abs(abs(u) - .24) < .028 else 0, .7 if .42 < abs(u) < .86 and ((t * 17 + abs(u) * .7) % 1) < .055 else 0)


def cooler(w, h, d, pipes=.0, tank=.14):
    c = w * (1 - 2 * tank); box(c, d * .9, h, mat("core", (.3, .31, .33), 1, .5), (0, 0, h / 2), .01); k = max(6, round(h * 6))
    for i in range(k): box(c * 1.01, d, .03, alu(), (0, 0, .04 + i * (h - .08) / (k - 1)), .008)
    n = round(c * 15)
    for i in range(n): box(.018, d * .95, h * .98, dark_steel(), (-c / 2 + (i + .5) * c / n, -.005, h / 2), 0)
    for s in (-1, 1):
        box(w * tank, d * 1.1, h * 1.02, alu(), (s * (c / 2 + w * tank / 2), 0, h / 2), .08, seg=5); x = s * (c / 2 + w * tank * .55)
        if pipes: tube([(x, 0, h * .8), (x + s * .15, -.1, h * 1.1), (x + s * .1, -.5, h * 1.1 + pipes * .3), (x - s * .3, -1.0, h * 1.1 + pipes * .4)], .27, bright(), res=14); ring(.27, .33, .14, blue(), (x + s * .12, -.22, h * 1.13), "y")
        else: ring(.2, .27, .3, alu(), (x, 0, h * 1.02 + .12)); cyl(.2, .02, mat("soot", (.006, .006, .006), 0, .9), (x, 0, h * 1.02 + .24))


def water_cooler():
    box(2.6, 1.5, 1.2, cast(), (0, 0, .68), .12, seg=5); box(2.75, 1.6, .1, alu(), (0, 0, 1.0), .03)
    for i in range(9): box(.08, 1.45, .12, alu(), (-1.05 + i * .26, 0, 1.32), .02)
    for x in (-1.25, 1.25):
        for y in (-.72, .72): bolt((x, y, 1.05), r=.06)
    for s in (-1, 1): ring(.3, .38, .3, alu(), (s * 1.42, .1, .72), "x"); cyl(.3, .02, mat("soot", (.006, .006, .006), 0, .9), (s * 1.56, .1, .72), "x")
    for x, q in ((-.6, -1), (.6, 1)): tube([(x, -.72, .55), (x, -1.0, .52), (x + q * .3, -1.35, .3), (x + q * 1.1, -1.5, .16)], .13, hose()); ring(.13, .17, .08, steel(), (x, -.86, .54), "y")


def fuel_pump():
    lathe([(0, 0), (.13, 0), (.13, .05), (.2, .08), (.2, .14), (.19, .16), (.19, 1.2), (.2, 1.22), (.2, 1.3), (.12, 1.34), (.08, 1.36), (.08, 1.5), (0, 1.5)], bright(), (-.75, 0, .22), "x", 72); ring(.19, .215, .12, amber(), (-.1, 0, .22), "x"); lathe([(0, 0), (.1, 0), (.14, .1), (.14, .3), (0, .3)], mat("sock", (.75, .73, .68), 0, .9), (-1.0, 0, .22), "x")
    for y, c in ((-.06, hexc(0xc1121f)), (.06, (.015, .015, .015))): tube([(.7, y, .3), (.9, y, .4), (1.05, y - .3, .25), (.7, y - .75, .05), (.1, y - .85, .05)], .025, mat("pw" + str(y), c, 0, .4))
    box(.26, .24, .14, black(), (0, -.85, .08), .03)


def flywheel():
    def f():
        lathe([(.2, .1), (.42, .1), (.44, .06), (.62, .05), (.66, .1), (1.16, .1), (1.2, .06), (1.24, .06), (1.24, -.06), (.2, -.06)], steel(), seg=140); gear(1.42, 118, .11, dark_steel(), (0, 0, 0), "z", 1.22, web=False, depth=.05); hole = mat("hole", (.004, .004, .004), 0, .9)
        for k in range(12): a = TAU * k / 12; cyl(.09, .02, hole, (.53 * math.cos(a), .53 * math.sin(a), .062), bev=0, seg=28)
        for k in range(6): a = TAU * k / 6 + .2; cyl(.05, .02, hole, (1.18 * math.cos(a), 1.18 * math.sin(a), .1), bev=0, seg=20)
        bolt_circle(.32, 8, .1, size=.045)
    group(f, at=(0, 0, 1.42), rot=(math.radians(78), 0, .35))


def headers():
    m = burnt("hdr", 0, 2.4, -1.6); box(4.0, .12, .55, steel(), (0, 1.0, 1.7), .03)
    for i in range(4):
        x = -1.5 + i; tube([(x, .95, 1.7), (x, .35, 1.72), (x * .8 + .1, -.35, 1.45), (x * .45 + .5, -.75, .95), (1.3 + (i % 2 - .5) * .3, -.7 - (i // 2 - .5) * .3, .6), (1.9 + (i % 2 - .5) * .26, -.65 - (i // 2 - .5) * .26, .5)], .17, m, res=12)
        ring(.16, .24, .1, steel(), (x, .88, 1.7), "y")
        for s in (-1, 1): bolt((x + .34, .93, 1.7 + s * .18), "-y", .05, .05)
    lathe([(.34, 0), (.36, .1), (.3, .5), (.22, .8), (.22, 1.3), (.3, 1.32), (.3, 1.4), (.2, 1.4)], steel(), (1.75, -.65, .5), "x", rot=(0, .05, 0))


def injectors():
    tube([(-1.75, 0, 1.5), (1.75, 0, 1.5)], .16, bright(), smooth=False, res=14); box(3.4, .2, .16, bright(), (0, 0, 1.38), .03)
    for s in (-1, 1): lathe([(0, 0), (.13, 0), (.15, .03), (.15, .2), (.1, .24), (.1, .4), (0, .4)], blue(), (s * 1.74, 0, 1.5), "x" if s > 0 else "-x")
    for i in range(4):
        x = -1.2 + i * .8; lathe([(0, 0), (.05, 0), (.06, .08), (.09, .1), (.09, .3), (.12, .32), (.14, .4), (.14, .85), (.1, .88), (.09, 1.0), (.12, 1.02), (.12, 1.1), (0, 1.1)], mat("inj", (.03, .1, .08), 0, .35), (x, 0, .28), seg=40); ring(.09, .125, .06, amber(), (x, 0, .42)); lathe([(.05, 0), (.085, 0), (.085, .16), (.05, .16)], steel(), (x, 0, .24)); box(.2, .36, .2, black(), (x, -.24, 1.02), .03, (.5, 0, 0)); ring(.12, .15, .05, black(), (x, 0, 1.33))
    for x in (-1.6, 1.6): box(.3, .1, .5, steel(), (x, .1, 1.15), .02); bolt((x, .04, 1.0), "-y", .06, .05)


def bearing_kit():
    def sh():
        shaft(1.3, bright(), (0, 0, 0), [(0, .15, .05), (.15, .5, .07), (.5, .95, .075), (.95, 1.05, .12)]); lathe([(.3, 0), (.28, -.04), (.1, -.14), (.07, -.3), (0, -.3)], iron(), (1.08, 0, 0), "-x")
        for k in range(11):
            v, f = [], []
            for i in range(6):
                t = i / 5; a = TAU * k / 11 + .8 * t * t
                for q in (.07 + .05 * (1 - t), .3 - .05 * t): v.append((1.1 + .3 * t, q * math.cos(a), q * math.sin(a)))
            for i in range(5): f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
            mesh(v, f, iron(), 60)
    group(sh, at=(-1.05, -.35, .32), rot=(0, -.0, -.2)); group(comp_wheel, .3, bright(), at=(-.95, -.95, .3), rot=(0, 0, .5), scale=1) if False else None
    def cart():
        ring(.27, .34, .5, steel(), (0, 0, 0), "x"); ring(.12, .17, .54, bright(), (0, 0, 0), "x"); ring(.185, .255, .06, brass(), (-.22, 0, 0), "x")
        for k in range(11): a = TAU * k / 11; lathe([(0, -.055), (.039, -.039), (.055, 0), (.039, .039), (0, .055)], bright(), (-.23, .22 * math.cos(a), .22 * math.sin(a)), seg=20)
        for x in (-.1, .1): ring(.335, .35, .03, black(), (x, 0, 0), "x")
    group(cart, at=(.35, -.55, .35), rot=(0, 0, .75))


def head_port():
    box(4.5, 1.5, 2.0, cast(), (0, .2, 1.05), .08); box(4.5, .1, 2.02, alu(), (0, -.56, 1.05), .02); soot = mat("portin", (.05, .05, .052), 1, .3)
    for i in range(4):
        x = -1.62 + i * 1.08
        for r0, r1, z, m in ((.3, .4, -.62, bright()), (.0, .31, -.6, soot)): o = ring(r0, r1, .05, m, (0, 0, 0), "y", seg=64) if r0 else cyl(r1, .03, m, (0, 0, 0), "y"); o.matrix_world = Matrix.Translation((x, z, 1.05)) @ Matrix.Diagonal((1, 1, 1.35, 1)) @ o.matrix_world
        lathe([(.3, 0), (.2, .2), (.16, .42)], bright(), (x, -.6, 1.05), "y", scale=(1, 1.35, 1) if False else 1); 
        for s in (-1, 1): bolt((x + .5, -.62, 1.05 + s * .62), "-y", .06, .3)
    for i in range(9): box(.22, 1.2, .16, alu(), (-2 + i * .5, .3, 2.08), .03)
    for i in range(4): cyl(.13, .5, steel(), (-1.62 + i * 1.08, .3, 2.2)); 


def pistons():
    def one():
        gr = [(0, .06), (.3, .07), (.36, .02), (.42, .02), (.43, 0)]
        for z in (-.07, -.15, -.24): gr += [(.43, z + .02), (.395, z + .02), (.395, z - .02), (.43, z - .02)]
        lathe([*gr, (.425, -.55), (.4, -.56), (.38, -.5), (.38, -.2)], alu(), seg=96)
        for a in (.5, 2.6): cyl(.11, .012, mat("relief", (.3, .3, .31), 1, .5), (.2 * math.cos(a), .2 * math.sin(a), .072), bev=0, seg=30)
        cyl(.1, .82, bright(), (0, 0, -.36), "x"); ring(.1, .17, .2, steel(), (0, 0, -.36), "x")
        box(.09, .2, .95, dark_steel(), (0, 0, -.95), .03); box(.16, .06, .95, dark_steel(), (0, -.1, -.95), .02); box(.16, .06, .95, dark_steel(), (0, .1, -.95), .02); ring(.24, .33, .2, dark_steel(), (0, 0, -1.62), "x"); ring(.215, .245, .19, copper(), (0, 0, -1.62), "x"); box(.2, .74, .03, black(), (0, 0, -1.62), 0)
        for s in (-1, 1): bolt((0, s * .32, -1.76), "z", .05, .3)
    group(one, at=(-1.15, .5, 1.95)); group(one, at=(-.1, .75, 1.95), rot=(0, 0, .5)); group(one, at=(1.15, .5, .44), rot=(0, math.radians(96), .35)); group(one, at=(.55, -.65, .44), rot=(0, math.radians(84), -2.7))


def camshaft(lift, m, wheel_m, L=4.5):
    shaft(L, m, (-L / 2, 0, 0), [(0, L, .13)])
    for i in range(5): cyl(.19, .2, bright(), (-L / 2 + .35 + i * (L - .7) / 4, 0, 0), "x")
    for i in range(8):
        x = -L / 2 + .72 + (i // 2) * (L - .7) / 4 + (i % 2) * .38; ph = (0, 1.5, .5, 1)[i // 2] * math.pi; n = 60; v, f = [], []
        for e in (-.07, .07):
            for k in range(n):
                a = TAU * k / n; d = math.atan2(math.sin(a - ph), math.cos(a - ph)); r = .2 + lift * math.exp(-(d / (.62 if lift < .15 else .5)) ** 2); v.append((x + e, r * math.sin(a), r * math.cos(a)))
        for k in range(n): f.append((k, (k + 1) % n, n + (k + 1) % n, n + k))
        f += [tuple(range(n)), tuple(range(n, 2 * n))]; mesh(v, f, m, 40)
    gear(.52, 38, .22, wheel_m, (-L / 2 - .05, 0, 0), "x", .13, web=False); 
    for k in range(5): a = TAU * k / 5; cyl(.09, .24, mat("hole", (.004, .004, .004), 0, .9), (-L / 2 - .05, .3 * math.cos(a), .3 * math.sin(a)), "x", bev=0, seg=24)
    bolt((-L / 2 - .16, 0, 0), "-x", .08, .08)


def cams(race):
    a = (.24, dark_steel(), gold()) if race else (.12, steel(), dark_steel())
    for y, r in ((0, 0), (1.15, .6)): group(camshaft, *a, at=(0, y, .54), rot=(r, 0, 0))


def oval_exhaust():
    z = .85; group(muffler, 2.0, mat("can", (.5, .5, .52), 1, .24), 1.55, .74, at=(0, .3, z)); tube([(0, 2.2, z), (0, 3.2, z), (.6, 4.4, z)], .34, steel(), res=14); n = len(MADE); tip(.55, 1.3, bright())
    for o in MADE[n:]: o.matrix_world = Matrix.Translation((0, .35, z)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((1.35, .82, 1, 1)) @ o.matrix_world


def screamer():
    m = burnt("scream", 0, 1.7, -1.5); P = [(1.7, .5, .3), (1.0, .45, .32), (.2, .1, .5), (-.5, -.15, .95), (-1.2, -.3, 1.15), (-1.8, -.35, 1.15)]; tube(P, .27, m, res=16, caps=False); open_end(.27, P[-1], (-1, -.08, 0), burnt("scream2", 2, .1, -.2)); ring(.27, .46, .1, steel(), (1.7, .5, .3), "x"); bolt_circle(.38, 4, .06, "x", (1.7, .5, .3), .05); cyl(.24, .02, mat("soot", (.006, .006, .006), 0, .9), (1.76, .5, .3), "x")


def long_drive():
    def rg(): gear(1.05, 74, .26, steel(), (0, 0, 0), "y", .66, helix=.1, web=False); ring(.66, .92, .28, dark_steel(), (0, 0, 0), "y"); bolt_circle(.78, 10, .14, "-y", size=.05, m=bright())
    group(rg, at=(.3, .3, 1.07), rot=(0, 0, .5)); group(lambda: (gear(.2, 9, .42, steel(), (0, 0, 0), "x", .08, helix=.6, web=False), shaft(1.6, steel(), (-1.35, 0, 0), [(0, .3, .07), (.3, 1.05, .11), (1.05, 1.12, .19), (1.12, 1.6, .1)]), splines(.08, .28, (-1.4, 0, 0), steel()), ring(.11, .24, .14, bright(), (-.45, 0, 0), "x")), at=(-.25, -.62, .26), rot=(0, 0, .12))


def gear_case(seq):
    m = mat("seqcase", (.02, .021, .024), .4, .4, bump=.3, scale=16) if seq else cast(); w = 1.15 if seq else 1.5
    lathe([(1.0, 0), (1.42, 0), (1.46, .05), (1.46, .16), (1.4, .22), (.95 if not seq else .8, 1.1), (.75 if not seq else .62, 1.5), (.0, 1.5)] if not seq else [(.8, 0), (1.1, 0), (1.14, .05), (1.14, .14), (1.08, .2), (.72, .7), (.6, .9), (0, .9)], m, (-2.9, 0, 1.45), "x", 80)
    for k in range(10): a = TAU * k / 10; box(1.1 if not seq else .7, .05, .16, m, (-2.35, (1.05 if not seq else .85) * math.cos(a), 1.45 + (1.05 if not seq else .85) * math.sin(a)), .02, (a, .42, 0) if False else (a, 0, 0))
    x0 = -1.5 if not seq else -2.1; box(2.7 if not seq else 3.6, w, w * 1.05, m, (x0 + (1.35 if not seq else 1.8), 0, 1.4), .16, seg=5)
    for i in range(6 if not seq else 9): box(.07, w * 1.05, w * 1.1, m, (x0 + .3 + i * .42, 0, 1.4), .05)
    box(2.4 if not seq else 3.3, w * .8, .1, alu(), (x0 + (1.35 if not seq else 1.8), 0, 1.4 + w * .55), .03); lathe([(0, 0), (.5, 0), (.42, .8), (.3, 1.5), (.3, 1.75), (.2, 1.75), (0, 1.75)], m, (1.2 if not seq else 1.45, 0, 1.4), "x"); splines(.14, .4, (2.9 if not seq else 3.15, 0, 1.4), bright())
    z = 1.4 + w * .6; x = .55 if not seq else .2
    if seq: box(.5, .4, .34, alu(), (x, 0, z + .12), .05); tube([(x, 0, z + .2), (x, 0, z + 2.3)], .07, bright(), smooth=False); lathe([(0, 0), (.13, 0), (.15, .05), (.15, .5), (.12, .56), (0, .56)], black(), (x, 0, z + 2.2)); ring(.1, .155, .06, red(), (x, 0, z + 2.3))
    else: lathe([(.5, 0), (.46, .1), (.3, .22), (.2, .42), (.12, .5)], rubber(), (x, 0, z)); tube([(x, 0, z + .3), (x + .05, 0, z + .75), (x + .14, 0, z + 1.1)], .075, bright()); lathe([(0, -.2), (.14, -.14), (.2, 0), (.14, .14), (0, .2)], black(), (x + .17, 0, z + 1.25), seg=40)


def helical_diff():
    def b():
        for k in range(6): a = TAU * k / 6 + .3; gear(.27, 9, 1.15, gold(), (.62 * math.cos(a), 0, .62 * math.sin(a)), "y", .08, helix=1.7 * (1 if k % 2 else -1), web=False)
        gear(.36, 15, 1.2, bright(), (0, 0, 0), "y", .16, helix=-1.2, web=False)
        for y in (-.68, .68): lathe([(.18, 0), (.92, 0), (.95, .04), (.95, .1), (.5, .14), (.34, .4), (.18, .4)], cast(), (0, y, 0), "y" if y > 0 else "-y", 90)
        o = sector(.88, .98, math.radians(35), math.radians(205), 1.4, cast(), (0, 0, 0), .02, 40); o.matrix_world = Matrix.Rotation(math.pi / 2, 4, "X"); bolt_circle(.8, 8, .8, "-y", size=.05, m=bright())
    group(b, at=(0, 0, 1.0), rot=(0, 0, -.95))


def strut_brace():
    tube([(-4.6, 0, .55), (-3.6, 0, .95), (-1.5, .1, 1.1), (1.5, .1, 1.1), (3.6, 0, .95), (4.6, 0, .55)], .2, bright(), res=14)
    for s in (-1, 1):
        group(lambda: (ring(.52, .95, .1, alu(), seg=80), [bolt((.76 * math.cos(a), .76 * math.sin(a), .05), r=.09, h=.09) for a in (.5, .5 + TAU / 3, .5 + 2 * TAU / 3)]), at=(s * 4.6, 0, .3), rot=(0, s * .1, 0)); box(.5, .4, .4, alu(), (s * 4.45, 0, .5), .08); ring(.2, .26, .2, red(), (s * 3.3, 0, 1.0), "x")


def bushes():
    m = mat("poly", hexc(0xc1121f), 0, .38, coat=.25)
    def b(): lathe([(.09, -.2), (.2, -.2), (.225, -.18), (.225, -.13), (.18, -.12), (.18, .12), (.225, .13), (.225, .18), (.2, .2), (.09, .2)], m, seg=64); ring(.055, .095, .46, bright())
    for x, y, r in ((-.75, .3, None), (-.2, .42, None), (.36, .3, None), (-.5, -.25, .4), (.1, -.22, -.3), (.68, -.12, .9)):
        group(b, at=(x, y, .23 if r is None else .225), rot=(0, 0, 0) if r is None else (math.pi / 2, 0, r))


def small_wheel():
    def w():
        s = mat("suede", (.02, .02, .022), 0, .9, bump=.4, scale=70); tube([(1.45 * math.cos(a), 0, 1.45 * math.sin(a)) for a in np.linspace(0, TAU, 120, endpoint=False)], .165, s, smooth=False, cyclic=True, res=14)
        for a in (.08, math.pi - .08, -math.pi / 2):
            for q in (-.07, .07): tube([(.38 * math.cos(a + q * 2), .28, .38 * math.sin(a + q * 2)), (.9 * math.cos(a + q), .14, .9 * math.sin(a + q)), (1.36 * math.cos(a + q * .6), 0, 1.36 * math.sin(a + q * .6))], .055, black())
        ring(.2, .46, .08, black(), (0, .28, 0), "y"); bolt_circle(.36, 6, .05, "-y", (0, .28, 0), .045, steel()); lathe([(0, .1), (.2, .1), (.22, .06), (.22, 0)], gloss(), (0, .26, 0), "-y"); tube([(1.45 * math.cos(a), 0, 1.45 * math.sin(a)) for a in np.linspace(1.47, 1.67, 9)], .172, amber(), smooth=False, res=14)
    group(w, at=(0, 0, 1.62), rot=(math.radians(-12), 0, -.3))


def roll_bar(W_, r, m, arm, rise):
    x = W_ / 2; tube([(-x + .1, -arm, .75), (-x + .15, -arm * .55, .72), (-x + .35, -.2, .6), (-x + 1.0, .05, .5 + rise * .5), (-x + 2.2, .1, .5 + rise), (x - 2.2, .1, .5 + rise), (x - 1.0, .05, .5 + rise * .5), (x - .35, -.2, .6), (x - .15, -arm * .55, .72), (x - .1, -arm, .75)], r, m, res=14)
    for s in (-1, 1):
        cyl(r * 1.7, .1, m, (s * (x - .1), -arm, .75), "x"); q = (s * (x + .08), -arm, .75); tube([q, (q[0], q[1] + .06, 2.35)], .075, bright(), smooth=False)
        for z in (.75, 2.35): lathe([(0, -.17), (.15, -.1), (.19, 0), (.15, .1), (0, .17)], dark_steel(), (q[0], q[1] + (.06 if z > 1 else 0), z), "x", 36); bolt((q[0] + s * .12, q[1], z), "x" if s > 0 else "-x", .08, .12)
        box(.34, .5, .5, rubber(), (s * (x - 2.6), .1, .5 + rise), .1); box(.4, .56, .1, steel(), (s * (x - 2.6), .1, .22 + rise), .03)


def springs():
    m = mat("yspring", hexc(0xf2b80a), 0, .3, coat=.5)
    for x, y in ((-1.75, .2), (-.55, .75), (.65, .1), (1.85, .65)):
        spring(.5, .095, 4.6, 2.05, m, (x, y, .1))
        for z in (.1, 2.14): tube([(x + .5 * math.cos(a), y + .5 * math.sin(a), z) for a in np.linspace(0, TAU, 40, endpoint=False)], .095, m, smooth=False, cyclic=True)


def sheet(f, nu, nv, m, th=.05):
    v = [f(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]; q = [(i * (nv + 1) + j, i * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j) for i in range(nu) for j in range(nv)]
    o = mesh(v, q, m, 50); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = th; s.offset = 0; return o


def canards():
    for s in (-1, 1):
        for k, (L, z) in enumerate(((2.8, .15), (2.3, 1.15))):
            n = len(MADE); sheet(lambda u, v: (L * (u - .5), -(1.0 - .35 * u) * v * (1 - .25 * (2 * u - 1) ** 2), .35 * v * v + .28 * u * u), 24, 10, carbon(), .04); sheet(lambda u, v: (L * (.5 - .02) + .02 * v, -.9 * u * .66, .28 + .5 * v - .12 + .2 * u), 6, 4, carbon(), .04)
            for o in MADE[n:]: o.matrix_world = Matrix.Translation((s * 1.75, .5 - k * .2, z)) @ Matrix.Rotation(-s * .35, 4, "Z") @ Matrix.Diagonal((s, 1, 1, 1)) @ o.matrix_world
            box(.5, .1, .16, alu(), (s * 1.75, .55 - k * .2, z + .06), .02)


def skirts():
    for y, z in ((-.9, 0), (.9, .0)):
        n = len(MADE); sheet(lambda u, v: (17 * (u - .5), -1.35 * v * (.75 + .25 * u), .12 + .5 * (1 - v) ** 2), 40, 8, carbon(), .07); sheet(lambda u, v: (8.45, -1.35 * u, .1 + .95 * v * (.5 + .5 * u)), 6, 5, carbon(), .07)
        for i in range(7): bolt((-7.6 + i * 2.5, -.12, .58), r=.09, h=.05)
        for o in MADE[n:]: o.matrix_world = Matrix.Translation((0, y * 1.5, z)) @ o.matrix_world


def splitter():
    f = lambda u: 1 - (abs(2 * u - 1)) ** 3.2; sheet(lambda u, v: (17 * (u - .5), -(1.4 + 2.4 * f(u)) * v + 1.6, .32), 60, 8, carbon(), .14)
    for s in (-1, 1):
        sheet(lambda u, v: (s * 8.45, 1.6 - 1.5 * u, .32 + 1.0 * v * (1 - .5 * u)), 6, 4, carbon(), .1); tube([(s * 3.0, -1.3, .42), (s * 2.7, .9, 2.6)], .09, bright(), smooth=False)
        for p in ((s * 3.0, -1.3, .42), (s * 2.7, .9, 2.6)): lathe([(0, -.17), (.14, -.1), (.18, 0), (.14, .1), (0, .17)], blue(), p, seg=30)
        box(.4, .4, .06, steel(), (s * 3.0, -1.35, .42), .02)


def diffuser():
    g = lambda v: .3 + 2.0 * v ** 1.8; sheet(lambda u, v: (13 * (u - .5) * (1 - .06 * v), -3.6 * v + 1.8, g(v)), 30, 16, carbon(), .1)
    for i in range(5):
        x = -4.4 + i * 2.2; sheet(lambda u, v: (x * (1 - .06 * u), -3.7 * u + 1.8, g(u) - (.18 + 1.35 * u ** .8) * v), 14, 5, carbon(), .09)
    for s in (-1, 1): sheet(lambda u, v: (s * 6.4 * (1 - .06 * u), -3.6 * u + 1.8, g(u) - .9 * v * u), 12, 4, carbon(), .1)


def flat_floor():
    def f():
        sheet(lambda u, v: (26 * (u - .5), 13 * (v - .5), -.22 * (abs((v * 5) % 1 - .5) < .2)), 26, 90, carbon(), .16)
        for x in np.linspace(-12.2, 12.2, 9):
            for y in (-6.1, 6.1): bolt((x, y, .08), r=.2, h=.08)
        for y in (-6.4, 6.4): box(26, .3, .24, alu(), (0, y, 0), .05)
    group(f, at=(0, 1.5, 6.3), rot=(math.radians(68), 0, .0))


def battery():
    def b(w, d, h, m, t): box(w, d, h, m, (0, 0, h / 2), .06, seg=4); box(w * 1.01, d * 1.01, h * .12, m, (0, 0, h * .9), .04); [lathe([(0, 0), (.09, 0), (.08, .16), (0, .16)], t, (s * w * .34, -d * .22, h), seg=32) for s in (-1, 1)]
    group(b, 1.5, .9, 1.05, mat("batt", hexc(0xc1121f), 0, .4, coat=.3), brass(), at=(-1.25, -.5, 0), rot=(0, 0, .15)); ring(.095, .14, .05, black(), (-1.76, -.78, 1.08)) if False else None
    gh = mat("ghost", (.35, .5, .7), 0, .12, trans=.9, ior=1.05, alpha=.28); group(b, 2.75, 1.75, 1.9, gh, gh, at=(1.15, .45, 0), rot=(0, 0, -.12))
    for q in ((-1.35, -.86), (1.35, -.86), (-1.35, .86), (1.35, .86)): pass


def cloth_seat():
    n = len(MADE); bucket(); cl = mat("cloth", (.016, .016, .018), 0, .95, bump=.5, scale=36); al = MADE[n]; al.data.materials[0] = cl
    st = mat("stitch", hexc(0xc1121f), 0, .5)
    for s in (-1, 1): box(.42, .08, .16, alu(), (s * .48, 1.38, 3.95), .04, (.25, 0, 0)); tube([(s * .48, 1.3, 3.95), (s * .42, .85, 2.6), (s * .3, .55, 1.6), (s * .12, .1, 1.05)], .1, st)
    box(.3, .3, .1, bright(), (0, .02, 1.02), .04)


def thin_glass():
    P = [(-4.2, .3), (4.0, .3), (4.4, .9), (3.4, 3.6), (2.4, 4.2), (-.6, 4.3), (-2.6, 3.4), (-4.4, 1.0)]; Q = []
    for i in range(len(P)):
        a, b, d = np.array(P[i - 1]), np.array(P[i]), np.array(P[(i + 1) % len(P)])
        for t in np.linspace(0, 1, 6): u = b + (a - b) * min(.3, .5 / np.linalg.norm(a - b)); w = b + (d - b) * min(.3, .5 / np.linalg.norm(d - b)); Q.append((1 - t) ** 2 * u + 2 * t * (1 - t) * b + t * t * w)
    curve = lambda x, z: (x, .05 * x * x * .25 + .02 * (z - 2) ** 2 - .3 + .14 * z, z); n = len(Q); K = 8; v, f = [], []; c = np.array((0, 2.1))
    for k in range(K + 1):
        for q in Q: p = c + (q - c) * (k / K); v.append(curve(p[0], p[1]))
    for k in range(K):
        for i in range(n): f.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
    o = mesh(v, f, mat("glass9", (.8, .95, .92), 0, .01, trans=1, ior=1.4, spec=.8), 80); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .05
    tube([v[K * n + i] for i in range(n)], .035, glow("edge9", (.35, 1, .85), 1.6), smooth=False, cyclic=True); box(1.0, .6, .3, black(), (-2.4, -.05, .15), .06); box(1.0, .6, .3, black(), (2.4, -.05, .15), .06)


def cabin_pile():
    cp = mat("carpet", (.05, .05, .056), 0, 1, bump=1, scale=50); vin = mat("vinyl", (.075, .055, .04), 0, .55, bump=.2, scale=20)
    lathe([(0, 0), (.3, 0), (.9, 0), (.95, .05), (.95, 7.95), (.9, 8), (0, 8)], cp, (-4, -2.2, .96), "x", 60)
    box(10.5, 3.8, 1.5, vin, (0, 1.2, .8), .4, seg=6)
    for x in (-2.6, 2.6): box(4.6, 3.3, .3, vin, (x, 1.1, 1.62), .14, seg=5)
    group(lambda: (box(10.5, 1.2, 4.2, vin, (0, 0, 2.1), .4, seg=6), [box(4.6, .3, 3.4, vin, (x, -.68, 2.2), .14, seg=5) for x in (-2.6, 2.6)]), at=(0, 3.7, .1), rot=(math.radians(-16), 0, 0))
    for k, x in enumerate((-5.6, -5.0)):
        def card(): sheet(lambda u, v: (0, 7 * (u - .5), 4.6 * v * (1 - .25 * u)), 10, 8, vin, .16); box(.4, 3.2, .3, black(), (-.2, -.4, 2.2), .08); lathe([(0, .05), (.8, .05), (.85, 0)], black(), (-.1, -2.2, 1.2), "-x")
        group(card, at=(x + 11.6, .6 + k * .4, 0), rot=(0, .22 + .04 * k, .5))


def bare_wheel():
    def w(): wheel(2.42, 2.3, mat("machined", (.78, .79, .81), 1, .16), 10, bright())
    group(w, at=(0, 0, 2.44), rot=(0, 0, math.radians(-30)))


def nosb(h=5.0, r=.9, hose_=True, warm=False, label=True):
    an = mat("nosblue", (.006, .05, .5), 1, .2, coat=1); s = r / 1.02
    lathe([(0, .02), (.75 * s, .02), (.95 * s, .12), (r, .3), (r, h - 1.0), (.96 * r, h - .65), (.78 * r, h - .3), (.5 * r, h - .05), (.36 * s, h + .05), (.36 * s, h + .2), (0, h + .2)], an, seg=110); z = h + .3
    cyl(.36 * s, .22, brass(), (0, 0, z)); cyl(.24 * s, .55, brass(), (0, 0, z + .3)); cyl(.18 * s, 1.0 * s, brass(), (0, 0, z + .35), "x"); lathe([(0, .3), (.34, .3), (.38, .24), (.38, .06), (.34, 0), (0, 0)], red(), (0, 0, z + .55), wave=lambda a, i: 1 + .06 * math.cos(8 * a), scale=s)
    if hose_: tube([(.6 * s, 0, z + .35), (1.3, 0, z + .4), (1.8, -.1, h - .4), (1.9, -.3, h * .55), (2.1, -.6, 1.0), (2.8, -.7, .16), (3.5, -.4, .14)], .12, mat("braid", (.52, .53, .55), 1, .36, bump=1, scale=60))
    a0 = math.radians(-78)
    if warm:
        j = mat("jacket", (.018, .018, .02), 0, .85, bump=.6, scale=30); lathe([(r, .5), (r + .1, .52), (r + .12, .6), (r + .12, h - 1.3), (r + .1, h - 1.22), (r, h - 1.2)], j, seg=110)
        for q in (1.0, h / 2 - .2, h - 1.8): ring(r + .11, r + .15, .16, mat("strap", hexc(0xf28c0a), 0, .6), (0, 0, q)); box(.3, .12, .26, steel(), ((r + .16) * math.cos(a0 + .5), (r + .16) * math.sin(a0 + .5), q), .03, (0, 0, a0 + .5 + math.pi / 2))
        tube([(r + .1, -.2, 1.4), (r + .7, -.5, .8), (r + 1.2, -.9, .1), (r + 2.0, -1.0, .1)], .05, black()); p = Vector(((r + .13) * math.cos(a0 - .5), (r + .13) * math.sin(a0 - .5), h - 1.9))
    elif label:
        sector(r, r + .015, a0 - .4, a0 + .4, h * .36, mat("label", (.85, .86, .88), 0, .4), (0, 0, h * .45), .004, 24); sector(r + .012, r + .03, a0 - .4, a0 + .4, .12, blue(), (0, 0, h * .56), .003, 24); sector(r + .012, r + .03, a0 - .4, a0 + .4, .12, blue(), (0, 0, h * .34), .003, 24)
    o = lathe([(0, 0), (.36, 0), (.4, .05), (.4, .18), (.36, .22), (0, .22)], bright(), (-.55 * s, -.08, z + .35), "-y"); cyl(.32, .02, mat("dial", (.8, .8, .8), 0, .5), (-.55 * s, -.31, z + .35), "y"); box(.03, .02, .26, red(), (-.5 * s, -.33, z + .41), 0, (0, .6, 0))


def nos_shot():
    group(nosb, 3.4, .85, False, at=(-1.1, .5, 0))
    for i in range(4):
        x = .05 + i * .62; lathe([(.05, 0), (.13, 0), (.13, .16), (.09, .2), (.09, .34), (.05, .36), (.03, .36)], brass(), (x, -.7, 0), seg=40); lathe([(0, .0), (.17, 0), (.17, .1), (0, .1)], brass(), (x, -.7, .06), seg=6, sharp=20); lathe([(0, 0), (.1, 0), (.12, .05), (.12, .3), (.2, .32), (.2, .42), (.09, .46), (.07, .9), (.045, .95), (0, .95)], steel(), (x, .25, 0), seg=40); cyl(.03, .02, mat("hole", (.004, .004, .004), 0, .9), (x, -.7, .362), bev=0, seg=16)


def nos_twin():
    for x in (-1.05, 1.05): group(nosb, 6.0, .88, False, at=(x, 0, 0))
    for z in (1.1, 4.0): box(4.1, .3, .4, black(), (0, .85, z), .06); [ring(.88, .97, .3, black(), (x, 0, z)) for x in (-1.05, 1.05)]
    tube([(-.55, 0, 6.65), (0, -.1, 7.15), (.45, 0, 6.65)], .1, mat("braid", (.52, .53, .55), 1, .36, bump=1, scale=60)); box(4.3, 1.6, .12, black(), (0, .1, .06), .04)


def rims(kind):
    R, w = 3.2, 2.3; col = {"silver": alu(), "bronze": mat("rbronze", (.36, .19, .085), .9, .42), "black": mat("rblack", (.03, .03, .033), .5, .32, coat=.5), "white": mat("rwhite", (.82, .83, .85), 0, .3, coat=.8), "red": mat("rred", (.33, .008, .014), .5, .26, coat=1)}
    def one():
        tyre(R, w, t_sport, .3 if kind != "steel" else .36)
        if kind == "steel":
            q = R * .64; m = mat("steelwheel", (.33, .34, .36), .8, .42); lathe([(q * .93, w * .5), (q, w * .5), (q, w * .4), (q * .9, w * .1), (q * .9, -w * .34), (q, -w * .42), (q * 1.02, -w * .5), (q * .95, -w * .5), (q * .9, -w * .38), (q * .84, -w * .32), (q * .62, -w * .26), (q * .5, -w * .34), (q * .3, -w * .34), (q * .27, -w * .28), (q * .1, -w * .28), (q * .09, -w * .36), (0, -w * .37)], m, (0, 0, 0), "y", 130)
            for k in range(12): a = TAU * k / 12; box(.24, .06, .42, mat("hole", (.004, .004, .004), 0, .9), (q * .72 * math.sin(a), -w * .292, q * .72 * math.cos(a)), .02, (0, a, 0))
            for k in range(5): a = TAU * k / 5; bolt((q * .4 * math.sin(a), -w * .34, q * .4 * math.cos(a)), "-y", .09, .1)
        else: wheel(R * .7, w, col[kind], 5, None, "plain")
    group(one, at=(0, 0, R), rot=(0, 0, math.radians(-24)))


MORE = {
    "brake-lines": (brake_lines, 3.3, -16, 34, .2), "brake-ducts": (brake_ducts, 6.2, -10, 14, 1.1), "brake-discs": (discs_pair, 7.6, -22, 9, 1.9),
    "brakes-street": (lambda: brake(1.5, steel(), mat("greycal", (.3, .31, .33), .8, .45), 2, False, 0, dark_steel(), .72, True), 7.6, -30, 9, 1.95), "brakes-track": (track_kit, 7.6, -30, 9, 1.95),
    "tires-touring": (lambda: bare_tyre(3.2, 2.05, t_touring, .36), 11.4, 0, 9, 3.1), "tires-rain": (lambda: bare_tyre(3.2, 2.25, t_rain, .33, True), 11.4, 0, 9, 3.1), "tires-wide": (lambda: bare_tyre(3.3, 2.95, t_wide, .24), 11.4, 0, 9, 3.2), "tires-semi": (lambda: bare_tyre(3.25, 2.65, t_semi, .28), 11.4, 0, 9, 3.1),
    "cooler-side": (lambda: cooler(2.3, 2.0, .9, 0, .17), 5.4, -28, 14, 1.1), "cooler-front": (lambda: cooler(6.0, 3.0, .76, 1.0, .12), 9.0, -20, 14, 1.8), "cooler-water": (water_cooler, 5.4, -26, 22, .7),
    "fuel-pump": (fuel_pump, 2.7, -22, 26, .2), "flywheel": (flywheel, 5.2, -6, 12, 1.4), "headers": (headers, 5.8, -24, 20, 1.1), "injectors": (injectors, 4.8, -18, 12, .9), "turbo-bearing": (bearing_kit, 2.6, -8, 22, .3), "head-port": (head_port, 6.2, -26, 14, 1.2), "pistons": (pistons, 4.6, -8, 16, .9),
    "cam-street": (lambda: cams(False), 6.4, -34, 24, .5), "cam-race": (lambda: cams(True), 6.4, -34, 24, .5),
    "exhaust-oval": (oval_exhaust, 5.6, -26, 14, .85), "exhaust-screamer": (screamer, 4.8, 24, 16, .7),
    "gearbox-long": (long_drive, 4.2, -24, 16, 1.0), "gearbox-street": (lambda: gear_case(False), 8.4, -30, 16, 1.8), "gearbox-seq": (lambda: gear_case(True), 9.0, -30, 14, 2.1), "diff-helical": (helical_diff, 3.8, 0, 14, 1.0),
    "strut-brace": (strut_brace, 12.6, -12, 14, .7), "bushes": (bushes, 2.3, -10, 26, .2), "wheel-small": (small_wheel, 5.8, 0, 6, 1.6), "arb-front": (lambda: roll_bar(9.4, .15, blue(), 2.2, .3), 12.4, -16, 18, 1.1), "arb-rear": (lambda: roll_bar(8.9, .1, red(), 1.1, .0), 12.4, -16, 18, 1.1), "springs": (springs, 6.2, -8, 12, 1.1),
    "aero-canards": (canards, 7.4, -14, 18, .9), "aero-skirts": (skirts, 20, -20, 20, .5), "aero-splitter": (splitter, 20.5, -16, 22, 1.0), "aero-diffuser": (diffuser, 16, -18, 10, 1.0), "aero-floor": (flat_floor, 33, -14, 12, 6),
    "light-battery": (battery, 6.6, -10, 16, .9), "light-seats": (cloth_seat, 11, -34, 12, 2.6), "light-glass": (thin_glass, 11.4, -14, 10, 2.1), "light-strip": (cabin_pile, 20, -12, 18, 2.2), "light-wheels": (bare_wheel, 9.2, 0, 8, 2.4),
    "nos-long": (lambda: nosb(6.4, .9), 13.2, 6, 9, 3.4), "nos-shot": (nos_shot, 8.6, 6, 12, 1.9), "nos-twin": (nos_twin, 13.6, 10, 9, 3.6), "nos-heater": (lambda: nosb(5.0, .95, False, True), 11.2, 6, 9, 2.8),
    **{"rims-" + k: ((lambda k=k: rims(k)), 11.4, 0, 8, 3.1) for k in ("steel", "silver", "bronze", "black", "white", "red")},
}


