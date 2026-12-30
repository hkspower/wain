"""Every mod the shop sells, as a studio picture rendered in Blender.

    python3.13 tools/blender/render_mods.py --out <dir> [--only turbo,nos] [--group parts|car] [--preview]
        [--car-scene <gtr.blend>] [--art <folder with stickers.png and side.png>] [--big turbo,nos]

One picture per id in src/game/mods.ts, 640 x 400, for public/images/parts/<id>.webp: the shop's cards
ask for exactly that file and draw an icon or a swatch when it is not there, so nothing has to be wired.

`parts` are built here, from the shop's own descriptions: a big single turbo is bigger than a street one,
a welded spool is one solid piece, a clutch LSD is a stack of plates. Everything is assembled from a few
shared pieces (a lathe, a swept tube, a gear, a tyre), stands in one dark studio, and one category shares
one scale, so two turbos side by side can be compared. `car` pictures (paint, finish, underglow, trim,
carbon) are the Zeta 300 GTR as render_flagship.py dresses it (--keep-blend), one crop per category.

Lengths are in decimetres. Nothing here carries a real maker's name or mark.
"""
import argparse, json, math, os, re, sys, time
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("--only", default="")
ap.add_argument("--group", choices=("parts", "covers", "car", "pads-hero"), default="parts")
ap.add_argument("--set", choices=("shop", "more"), default="shop", help="with no --only: the first shop, or the items the bigger shop adds")
ap.add_argument("--preview", action="store_true")
ap.add_argument("--big", action="store_true", help="1200 x 750 PNG, 128 samples, no WebP")
ap.add_argument("--samples", type=int, default=28)
ap.add_argument("--car-scene", default="")
ap.add_argument("--art", default="")
ap.add_argument("--fonts", default="")
ap.add_argument("--force", action="store_true")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
W, H, SPP = (1200, 750, 128) if args.big else (320, 200, 24) if args.preview else (640, 400, args.samples)
os.makedirs(args.out, exist_ok=True)
TAU = math.tau


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexc(h):
    h = int(h, 16) if isinstance(h, str) else h
    return tuple(lin(((h >> s) & 255) / 255) for s in (16, 8, 0))


# ------------------------------------------------------------------ materials
MATS = {}


def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def mat(name, color=(.5, .5, .5), metal=0.0, rough=.4, coat=0.0, emit=None, strength=0.0, bump=0.0, scale=30.0, alpha=1.0, trans=0.0, ior=1.45, spec=.5):
    """One material per name. `bump` is a fine cast or wrinkled surface, `scale` its grain to the decimetre."""
    if name in MATS:
        return MATS[name]
    m, nt, b = node_mat(name)
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = .04
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["IOR"].default_value = ior
    b.inputs["Alpha"].default_value = alpha
    b.inputs["Transmission Weight"].default_value = trans
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if bump:
        tc = nt.nodes.new("ShaderNodeTexCoord"); no = nt.nodes.new("ShaderNodeTexNoise"); bp = nt.nodes.new("ShaderNodeBump")
        no.inputs["Scale"].default_value = scale; no.inputs["Detail"].default_value = 4
        bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .03
        nt.links.new(tc.outputs["Object"], no.inputs["Vector"]); nt.links.new(no.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
    MATS[name] = m
    return m


def alu(): return mat("alu", (.62, .63, .65), 1, .3)
def cast(): return mat("cast", (.42, .43, .45), 1, .46, bump=.35, scale=14)
def steel(): return mat("steel", (.55, .56, .58), 1, .2)
def bright(): return mat("bright", (.8, .8, .82), 1, .07)
def dark_steel(): return mat("darksteel", (.12, .125, .135), 1, .34)
def iron(): return mat("iron", (.14, .105, .085), .85, .58, bump=.5, scale=12)
def black(): return mat("black", (.012, .012, .014), 0, .36)
def gloss(): return mat("gloss", (.006, .006, .007), 0, .1, coat=1)
def rubber(): return mat("rubber", (.018, .018, .02), 0, .62, spec=.35)
def brass(): return mat("brass", (.78, .5, .16), 1, .22)
def copper(): return mat("copper", (.75, .33, .17), 1, .26)
def gold(): return mat("gold", (.83, .52, .11), 1, .2)
def red(): return mat("red", hexc(0xc1121f), 0, .3, coat=1)
def amber(): return mat("amber", hexc(0xffa01e), 0, .32, coat=.6)
def blue(): return mat("blue", (.012, .09, .52), 1, .22, coat=.5)
def hose(): return mat("hose", (.01, .055, .3), 0, .42)
def crackle(name, c): return mat("crackle-" + name, c, 0, .48, bump=.95, scale=26, spec=.6)
def glow(name, c, s): return mat("glow-" + name, (0, 0, 0), 0, .5, emit=c, strength=s)


def carbon():
    if "carbon" in MATS:
        return MATS["carbon"]
    m, nt, b = node_mat("carbon")
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); ck = nt.nodes.new("ShaderNodeTexChecker")
    mp.inputs["Rotation"].default_value = (.62, .55, .785)
    ck.inputs["Scale"].default_value = 9; ck.inputs["Color1"].default_value = (.012, .013, .015, 1); ck.inputs["Color2"].default_value = (.055, .058, .064, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], ck.inputs["Vector"]); nt.links.new(ck.outputs[0], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value = .45; b.inputs["Roughness"].default_value = .38; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .03
    MATS["carbon"] = m
    return m


def burnt(name="burnt", axis=2, lo=0.0, hi=1.4):
    """Titanium that has been hot: straw, violet, blue, then bare metal, along one axis of the part."""
    if name in MATS:
        return MATS[name]
    m, nt, b = node_mat(name)
    tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange"); cr = nt.nodes.new("ShaderNodeValToRGB")
    mr.inputs[1].default_value = lo; mr.inputs[2].default_value = hi
    e = cr.color_ramp.elements; e[0].position = 0; e[0].color = (.5, .5, .52, 1); e[1].position = 1; e[1].color = (.05, .1, .62, 1)
    for p, c in ((.3, (.72, .5, .22, 1)), (.5, (.5, .16, .42, 1)), (.7, (.14, .08, .6, 1))):
        x = e.new(p); x.color = c
    nt.links.new(tc.outputs["Object"], sp.inputs[0]); nt.links.new(sp.outputs[axis], mr.inputs[0]); nt.links.new(mr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value = 1; b.inputs["Roughness"].default_value = .17
    MATS[name] = m
    return m


def picture(name, path, rough=.3, coat=.6):
    if name in MATS:
        return MATS[name]
    m, nt, b = node_mat(name)
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(path)
    nt.links.new(t.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = rough; b.inputs["Coat Weight"].default_value = coat
    MATS[name] = m
    return m


# ------------------------------------------------------------------ shapes
sc = None
MADE = []


def link(o):
    sc.collection.objects.link(o); MADE.append(o)
    return o


def mesh(verts, faces, m, sharp=32, name="m", uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    if uv is not None:
        l = me.uv_layers.new()
        for poly in me.polygons:
            for li in poly.loop_indices:
                l.data[li].uv = uv[me.loops[li].vertex_index]
    me.update(); me.validate()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(sharp))
    me.materials.append(m)
    return link(bpy.data.objects.new(name, me))


AX = {"z": Matrix(), "x": Matrix.Rotation(math.pi / 2, 4, "Y"), "y": Matrix.Rotation(-math.pi / 2, 4, "X"), "-x": Matrix.Rotation(-math.pi / 2, 4, "Y"), "-y": Matrix.Rotation(math.pi / 2, 4, "X")}


def put(o, at=(0, 0, 0), axis="z", rot=(0, 0, 0), scale=1.0):
    s = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    o.matrix_world = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4() @ AX[axis] @ Matrix.Diagonal((*s, 1))
    return o


def lathe(prof, m, at=(0, 0, 0), axis="z", seg=72, rot=(0, 0, 0), scale=1.0, sharp=32, wave=None):
    """Turns (radius, height) round the axis. `wave(angle, i)` multiplies the radius: pleats, grips."""
    v, f, n = [], [], len(prof)
    for k in range(seg):
        a = TAU * k / seg
        for i, (r, z) in enumerate(prof):
            r = r * (wave(a, i) if wave else 1)
            v.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(seg):
        for i in range(n - 1):
            a, b = k * n + i, ((k + 1) % seg) * n + i
            f.append((a, b, b + 1, a + 1))
    for end in (0, n - 1):
        if prof[end][0] > 1e-5:
            pass
    return put(mesh(v, f, m, sharp), at, axis, rot, scale)


def cyl(r, h, m, at=(0, 0, 0), axis="z", bev=.03, seg=56, rot=(0, 0, 0)):
    """Centred on `at`."""
    b = min(bev, r * .4, h * .4)
    return lathe([(0, -h / 2), (r - b, -h / 2), (r, -h / 2 + b), (r, h / 2 - b), (r - b, h / 2), (0, h / 2)], m, at, axis, seg, rot)


def ring(r0, r1, h, m, at=(0, 0, 0), axis="z", bev=.02, seg=72, rot=(0, 0, 0)):
    b = min(bev, (r1 - r0) * .3, h * .3)
    return lathe([(r0, -h / 2 + b), (r0 + b, -h / 2), (r1 - b, -h / 2), (r1, -h / 2 + b), (r1, h / 2 - b), (r1 - b, h / 2), (r0 + b, h / 2), (r0, h / 2 - b), (r0, -h / 2 + b)], m, at, axis, seg, rot)


def box(sx, sy, sz, m, at=(0, 0, 0), bev=.05, rot=(0, 0, 0), seg=3):
    x, y, z = sx / 2, sy / 2, sz / 2
    o = mesh([(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    if bev:
        d = o.modifiers.new("b", "BEVEL"); d.width = min(bev, .45 * min(sx, sy, sz)); d.segments = seg; d.limit_method = "NONE"
    return put(o, at, rot=rot)


def smooth_path(pts, n=14):
    P = [np.array(p, float) for p in pts]
    if len(P) < 3:
        return P
    P = [2 * P[0] - P[1], *P, 2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]


def tube(pts, r, m, smooth=True, cyclic=False, radii=None, flat=1.0, res=10, caps=True):
    P = smooth_path(pts) if smooth else [np.array(p, float) for p in pts]
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = caps
    s = c.splines.new("POLY"); s.points.add(len(P) - 1); s.use_cyclic_u = cyclic; s.use_smooth = True
    R = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(radii)), radii) if radii else [1.0] * len(P)
    for p, q, k in zip(s.points, P, R):
        p.co = (*q, 1); p.radius = float(k)
    c.materials.append(m)
    return link(bpy.data.objects.new("t", c))


def gear(r, teeth, w, m, at=(0, 0, 0), axis="z", bore=.25, helix=0.0, depth=None, taper=1.0, rot=(0, 0, 0), web=True):
    d = depth or max(.05, TAU * r / teeth * .36)
    shape = []
    for k in range(teeth):
        a = TAU * k / teeth; p = TAU / teeth
        for u, q in ((-.5, r - d), (-.27, r - d), (-.13, r), (.13, r), (.27, r - d)):
            shape.append((a + u * p, q))
    n, v, f, L = len(shape), [], [], 5
    for l in range(L):
        t = l / (L - 1)
        for a, q in shape:
            q = q * (1 + (taper - 1) * t); b = a + helix * (t - .5)
            v.append((q * math.cos(b), q * math.sin(b), (t - .5) * w))
    for l in range(L - 1):
        for i in range(n):
            j = (i + 1) % n; f.append((l * n + i, l * n + j, (l + 1) * n + j, (l + 1) * n + i))
    base = len(v)
    for z, k, t in ((-w / 2, 0, 1), (w / 2, L - 1, taper)):
        c = len(v)
        for a, q in shape:
            v.append((bore * math.cos(a), bore * math.sin(a), z))
        for i in range(n):
            j = (i + 1) % n; f.append((k * n + i, k * n + j, c + j, c + i))
    for i in range(n):
        j = (i + 1) % n; f.append((base + i, base + j, base + n + j, base + n + i))
    o = put(mesh(v, f, m, 28), at, axis, rot)
    if web and taper == 1 and r > .6:
        ring(bore + (r - bore) * .3, r - d * 2.2, w * 1.02, dark_steel(), at, axis, .02, rot=rot)
        ring(bore * .99, bore + (r - bore) * .3, w * 1.16, m, at, axis, .03, rot=rot)
    return o


def bolt(at, axis="z", r=.09, h=.09, m=None, rot=(0, 0, 0)):
    lathe([(r * 1.35, -.01), (r * 1.35, .02), (r, .02)], m or steel(), at, axis, 24, rot)
    return lathe([(r, .02), (r, h), (r * .8, h + .015), (r * .5, h + .015), (r * .45, h * .55), (0, h * .55)], m or steel(), at, axis, 6, rot, sharp=20)


def bolt_circle(r, n, z, axis="z", at=(0, 0, 0), size=.08, m=None):
    for k in range(n):
        a = TAU * (k + .5) / n; p = AX[axis] @ Vector((r * math.cos(a), r * math.sin(a), z))
        bolt(Vector(at) + p, axis, size, size, m)


def spring(r, wire, turns, h, m, at=(0, 0, 0)):
    n = int(turns * 28); P = []
    for i in range(n + 1):
        t = i / n; a = t * turns * TAU
        P.append((at[0] + r * math.cos(a), at[1] + r * math.sin(a), at[2] + h * min(1, max(0, (t - .04) / .92))))
    return tube(P, wire, m, smooth=False)


def group(fn, *a, at=(0, 0, 0), rot=(0, 0, 0), scale=1.0, **k):
    n = len(MADE); fn(*a, **k)
    M = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((scale, scale, scale, 1))
    for o in MADE[n:]:
        o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()


def text(s, m, size, at=(0, 0, 0), rot=(math.pi / 2, 0, 0), font="barlowx", depth=.01, align="CENTER"):
    c = bpy.data.curves.new("txt", "FONT"); c.body = s; c.size = size; c.extrude = depth; c.align_x = align; c.align_y = "CENTER"
    p = os.path.join(args.fonts, font + ".ttf")
    if os.path.exists(p):
        c.font = bpy.data.fonts.load(p, check_existing=True)
    c.materials.append(m)
    o = link(bpy.data.objects.new("txt", c)); o.location = at; o.rotation_euler = rot
    bpy.context.view_layer.update()
    return o


# ------------------------------------------------------------------ engines
def head(n, cover, coils=True, L=None, name=None):
    """A cylinder head lying along x with its cam cover up."""
    L = L or n * 1.02 + .5
    box(L, 1.7, .62, cast(), (0, 0, .31), .06)
    box(L * .985, 1.42, .16, alu(), (0, 0, .68), .04)
    box(L * .965, 1.3, .46, cover, (0, 0, .93), .17, seg=5)
    for s in (-1, 1):
        box(L * .86, .17, .07, cover, (0, s * .4, 1.18), .035)
        for i in range(n + 2):
            bolt((-L * .46 + i * L * .92 / (n + 1), s * .66, .74), r=.045, h=.05)
    for i in range(n):
        x = (i - (n - 1) / 2) * 1.02
        if coils:
            box(.44, .36, .1, black(), (x, 0, 1.2), .03); box(.24, .24, .2, black(), (x, 0, 1.3), .05); box(.2, .14, .12, mat("plug", (.2, .2, .22), 0, .4), (x, -.2, 1.28), .03)
    if coils:
        tube([(-L * .4, -.26, 1.36), (0, -.28, 1.4), (L * .42, -.26, 1.36)], .045, black())
    lathe([(0, .16), (.2, .16), (.23, .12), (.23, 0)], black(), (L * .36, .36, 1.16), wave=lambda a, i: 1 + .05 * math.cos(9 * a) if i in (1, 2, 3) else 1)


def front_drive(x, z0=1.0, spread=.62, top=2.4):
    """Crank, water pump and alternator pulleys with their belt, on the engine's front face."""
    P = [((x, 0, z0), .46), ((x, -spread, z0 + (top - z0) * .55), .28), ((x, spread, top), .24), ((x, spread * .9, z0 + .5), .2)]
    for (p, r) in P:
        lathe([(0, .1), (r * .3, .1), (r * .35, .04), (r * .8, .04), (r * .86, .1), (r, .1), (r, .06), (r * .95, .03), (r, 0), (r * .95, -.03), (r, -.06), (r, -.1), (0, -.1)], dark_steel(), p, "-x", 56)
        bolt((p[0] - .1, p[1], p[2]), "-x", .07, .06)
    pts = []
    C = [np.array((p[1], p[2])) for p, _ in P]; R = [r for _, r in P]
    for ang in np.linspace(0, TAU, 160, endpoint=False):
        d = np.array((math.cos(ang), math.sin(ang))); k = int(np.argmax([c @ d + r for c, r in zip(C, R)])); q = C[k] + d * (R[k] + .015)
        pts.append((x, q[0], q[1]))
    tube(pts, .055, rubber(), smooth=False, cyclic=True)


def inline(n, cover, turbos=0, L=None):
    L = n * 1.02 + .5
    box(L, 1.66, 1.62, cast(), (0, 0, 1.42), .07)
    for i in range(n + 1):
        box(.1, 1.8, 1.4, cast(), ((i - n / 2) * 1.02, 0, 1.42), .04)
    box(L * .96, 1.3, .56, dark_steel(), (0, 0, .36), .14); box(L * 1.0, 1.72, .1, alu(), (0, 0, .64), .03)
    group(head, n, cover, at=(0, 0, 2.23))
    box(.26, 1.74, 2.5, alu(), (-L / 2 - .1, 0, 1.85), .08); front_drive(-L / 2 - .38)
    lathe([(0, .0), (1.05, 0), (1.1, .06), (1.1, .2), (0, .2)], steel(), (L / 2 + .02, 0, 1.25), "x")
    y = -1
    if turbos:
        for i in range(n):
            x = (i - (n - 1) / 2) * 1.02
            c = (-.55 if turbos == 1 else (-L * .24 if i < n / 2 else L * .24))
            tube([(x, -.82, 2.5), (x, -1.2, 2.44), (x * .55 + c * .45, -1.42, 2.1), (c, -1.45, 1.86)], .15, iron())
        for k in range(turbos):
            c = -.55 if turbos == 1 else (-L * .24, L * .24)[k]
            group(turbo, .6 if turbos == 1 else .5, at=(c + .1, -1.72, 1.32), rot=(0, 0, 0))
        lathe([(0, .0), (.3, 0), (.34, .05), (.34, .5), (.3, .58), (0, .58)], mat("oil", hexc(0xf59e0b), 0, .35, coat=.4), (L * .36, -1.15, 1.0), "-y")
        for k in range(turbos):      # the charge pipe: out of the compressor, up and over the head to the intake behind
            c = -.55 if turbos == 1 else (-L * .24, L * .24)[k]; q = .6 if turbos == 1 else .5
            e, d = OUTLET[-turbos + k]; p0 = np.array((c + .1, -1.72, 1.32)) + e * q
            tube([p0, p0 + d * .35, (p0[0] - .1, -1.95, 2.9), (p0[0] - .1, -1.2, 3.75), (p0[0], -.1, 3.95), (p0[0] + .1, 1.0, 3.5), (p0[0] + .1, 1.4, 2.6)], .19, alu()); ring(.18, .25, .16, hose(), tuple(p0 + d * .12), "z")
    else:
        for i in range(n):
            x = (i - (n - 1) / 2) * 1.02
            tube([(x, -.8, 2.52), (x, -1.25, 2.62), (x, -1.72, 2.4), (x, -1.86, 2.0)], .19, alu())
        lathe([(0, 0), (.36, 0), (.44, .1), (.44, L * .9 - .1), (.36, L * .9), (0, L * .9)], alu(), (-L * .45, -1.86, 1.8), "x")
        ring(.26, .36, .3, alu(), (-L * .45 - .12, -1.86, 1.8), "x"); cyl(.27, .05, brass(), (-L * .45 - .1, -1.86, 1.8), "x")
        lathe([(0, .0), (.3, 0), (.34, .05), (.34, .5), (.3, .58), (0, .58)], mat("oil", hexc(0xf59e0b), 0, .35, coat=.4), (L * .3, -.84, 1.1), "-y")


def trumpet(m, h=.9):
    lathe([(.2, 0), (.2, h * .55), (.23, h * .78), (.31, h * .93), (.4, h), (.42, h - .02), (.33, h * .88), (.25, h * .74), (.225, h * .55), (.225, 0)], m, seg=48)


def vee(cover, top, n=4):
    L = n * 1.02 + .5
    box(L, 1.5, 1.5, cast(), (0, 0, 1.3), .08); box(L * .96, 1.25, .5, dark_steel(), (0, 0, .34), .14); box(L, 1.7, .1, alu(), (0, 0, .6), .03)
    for s in (-1, 1):
        def bank():
            box(L * .98, 1.5, 1.0, cast(), (0, 0, .4), .06); group(head, n, cover, at=(0, 0, .86))
        group(bank, at=(0, s * .5, 1.62), rot=(-s * math.radians(45), 0, 0))
        for i in range(n):
            x = (i - (n - 1) / 2) * 1.02
            tube([(x, s * 2.0, 2.0), (x, s * 2.45, 1.8), (x * .7 + .5, s * 2.5, 1.15), (.9 + x * .2, s * 2.2, .55)], .16, burnt("header", 0, -2, 2) if top == "stacks" else steel())
        cyl(.3, .9, steel(), (1.5, s * 2.15, .5), "x")
    box(.26, 2.3, 2.3, alu(), (-L / 2 - .1, 0, 1.7), .2); front_drive(-L / 2 - .38, 1.0, .85, 2.7)
    if top == "plenum":
        for i in range(n):
            for s in (-1, 1):
                x = (i - (n - 1) / 2) * 1.02
                tube([(x, s * .95, 2.75), (x, s * .72, 3.2), (x, s * .3, 3.35)], .2, alu())
        box(L * .86, 1.25, .62, cast(), (0, 0, 3.5), .2, seg=5)
        for i in range(7):
            box(L * .8, .05, .06, alu(), (0, -.42 + i * .14, 3.83), .02)
        lathe([(0, .0), (1.0, 0), (1.06, .06), (1.06, .4), (1.0, .46), (.25, .5), (.12, .56), (0, .56)], bright(), (0, 0, 3.95), seg=96); ring(1.0, 1.045, .26, mat("filter", hexc(0xc1121f), 0, .7), (0, 0, 4.17))
    else:
        for i in range(n):
            for s in (-1, 1):
                x = (i - (n - 1) / 2) * 1.02
                group(trumpet, carbon() if False else bright(), 1.15, at=(x, s * .42, 3.0), rot=(-s * .16, 0, 0))
        box(L * .84, 1.7, .22, alu(), (0, 0, 3.02), .06)
        tube([(-L * .4, 0, 3.32), (L * .4, 0, 3.32)], .07, blue(), smooth=False)


def flat6(cover):
    n, L = 3, 3 * 1.1 + .5
    box(L + .5, 1.5, 1.7, cast(), (0, 0, 1.5), .16)
    for s in (-1, 1):
        for i in range(n):
            x = (i - 1) * 1.1
            for k in range(7):
                ring(.3, .52, .06, alu(), (x, s * (.9 + k * .11), 1.5), "y")
        group(head, n, cover, at=(0, s * 1.7, 1.5), rot=(-s * math.pi / 2, 0, 0), coils=False, L=L)
        for i in range(n):
            x = (i - 1) * 1.1
            tube([(x, s * 1.95, 2.2), (x, s * 1.7, 2.9), (x * .9, s * 1.05, 3.05), (x * .8, s * .6, 2.95)], .19, alu())
            tube([(x, s * 2.0, .95), (x, s * 2.15, .5), (.6 + x * .4, s * 1.9, .35)], .15, steel())
        lathe([(0, 0), (.36, 0), (.42, .08), (.42, L * .72), (.36, L * .78), (0, L * .78)], cast(), (-L * .39, s * .55, 2.95), "x")
    ring(.88, 1.0, .5, black(), (-L / 2 - .45, 0, 2.15), "x"); cyl(.3, .5, alu(), (-L / 2 - .48, 0, 2.15), "x")
    for k in range(11):
        a = TAU * k / 11
        box(.05, .22, .62, alu(), (-L / 2 - .5, .59 * math.sin(a), 2.15 + .59 * math.cos(a)), .02, (-a, 0, 0)).rotation_euler
    cyl(.4, .2, dark_steel(), (-L / 2 - .5, 0, .95), "x")


# ------------------------------------------------------------------ air
def volute(R, r0, r1, m, turns=1.0, x=0.0, start=0.0, out=1.1):
    n = 72; P, Q = [], []
    for i in range(n + 1):
        t = i / n; a = start + t * turns * TAU; q = r0 + (r1 - r0) * t; k = R + q * .82
        P.append((x, k * math.cos(a), k * math.sin(a))); Q.append(q / r1)
    a = start + turns * TAU; d = np.array((0, -math.sin(a), math.cos(a))); e = np.array(P[-1])
    P += [tuple(e + d * out * .5), tuple(e + d * out)]; Q += [1.0, 1.0]
    tube(P, r1, m, smooth=False, radii=Q, res=14)
    return e + d * out, d


def open_end(r, e, d, m):
    """The mouth of a pipe that ends at `e`, looking along `d`: a flange, and dark inside it."""
    q = Vector(d).to_track_quat("Z", "Y").to_matrix().to_4x4()
    for o in (lathe([(r * .74, .02), (r * 1.12, .02), (r * 1.2, -.03), (r * 1.2, -.12), (r * 1.0, -.16)], m, seg=56), lathe([(0, .012), (r * .76, .012), (r * .76, .03)], mat("soot", (.006, .006, .006), 0, .9), seg=40)):
        o.matrix_world = Matrix.Translation(Vector(e)) @ q


def comp_wheel(r, m, x=0.0, blades=11, sx=-1):
    lathe([(r * .98, 0), (r * .9, .06), (r * .4, .3), (r * .24, .62), (r * .16, .78), (0, .8)], m, (x, 0, 0), "-x" if sx < 0 else "x", 48)
    for k in range(blades):
        v, f = [], []
        for i in range(7):
            t = i / 6; h = .06 + t * .62; a = TAU * k / blades + .75 * (1 - t) ** 1.4
            for q in (r * (.9 - .64 * t ** .6), r * (.97 - .24 * t)):
                v.append((x + sx * h, q * math.cos(a), q * math.sin(a)))
        for i in range(6):
            f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        mesh(v, f, m, 60)


OUTLET = []


def turbo(s=1.0, big=False):
    """Compressor toward -x, turbine toward +x, centred, axis along x."""
    def t():
        e, d = volute(.86, .13, .42, alu(), x=-.62, start=math.radians(-60), out=.7); OUTLET.append((np.array(e) * s, np.array(d)))
        lathe([(.98, .18), (.98, -.1), (.92, -.2), (.76, -.3), (.62, -.42), (.6, -.95 if big else -.72), (.66, -1.02 if big else -.8), (.7, -1.0 if big else -.78), (.7, -.9)], alu(), (-.62, 0, 0), "x", 80)
        lathe([(.53, .2), (.53, -.4), (.57, -.95 if big else -.72)], cast(), (-.62, 0, 0), "x", 64)
        group(comp_wheel, .5, bright(), at=(-.86 if big else -.74, 0, 0))
        cyl(.42, .62, cast(), (0, 0, 0), "x"); ring(.4, .56, .1, steel(), (-.3, 0, 0), "x"); ring(.4, .56, .1, steel(), (.3, 0, 0), "x"); bolt_circle(.5, 6, -.36, "x", size=.05)
        e2, d2 = volute(.7, .14, .36, iron(), x=.64, start=math.radians(120), out=.62); open_end(.36, e2, d2, iron()); open_end(.42, e, d, steel())
        lathe([(.84, -.14), (.84, .12), (.7, .26), (.52, .34), (.5, .7), (.62, .72), (.62, .82), (.44, .82), (.44, .3)], iron(), (.64, 0, 0), "x", 72)
        a = math.radians(120); q = (.64, 1.0 * math.cos(a) - math.sin(a) * .66, 1.0 * math.sin(a) - math.cos(a) * -.66)
        lathe([(0, 0), (.27, 0), (.3, .04), (.3, .3), (.27, .36), (.1, .38), (0, .38)], gold(), (-.1, -.92, -.62), "-x"); tube([(-.05, -.92, -.62), (.6, -.86, -.55)], .035, steel(), smooth=False)
        tube([(0, 0, .4), (0, .1, .8), (.1, .4, 1.1)], .06, bright()); cyl(.12, .1, brass(), (0, 0, .46))
        if big:
            ring(.56, .7, .1, gold(), (.36, 0, 0), "x")
    group(t, scale=s)


def intercooler(w=4.4, h=1.5):
    box(w * .72, .42, h, mat("core", (.3, .31, .33), 1, .5), (0, 0, h / 2), .02)
    for i in range(12):
        box(w * .73, .46, .035, alu(), (0, 0, .06 + i * (h - .12) / 11), .01)
    for i in range(46):
        box(.022, .44, h * .98, dark_steel(), (-w * .35 + i * w * .7 / 45, -.01, h / 2), 0)
    for s in (-1, 1):
        box(w * .15, .5, h * 1.02, alu(), (s * w * .43, 0, h / 2), .16, seg=5); tube([(s * w * .43, 0, h * .8), (s * w * .47, -.2, h * 1.12), (s * w * .47, -.3, h * 1.3)], .24, alu())


def turbo_kit():
    a, q = (-.75, -.75, 1.42), math.radians(38)
    group(turbo, 1.05, at=a, rot=(0, 0, q)); group(intercooler, 4.8, 1.9, at=(.85, 1.75, .25))
    R = np.array(Matrix.Rotation(q, 3, "Z")); e, d = OUTLET[-1]; p0, d = R @ e + a, R @ d; t = (.85 - 4.8 * .47, 1.45, .25 + 1.9 * 1.3)
    tube([p0 - d * .1, p0 + d * .4, (p0 + d * .8 + np.array((-.1, .5, .25))), (t[0] - .05, t[1] - .45, t[2] + .28), (t[0], t[1], t[2] - .05)], .27, hose(), res=14)
    for c in (p0 + d * .08, np.array(t) - (0, 0, .1)):
        ring(.26, .31, .1, steel(), tuple(c), "z")


def supercharger():
    box(3.0, 1.9, 1.25, cast(), (0, 0, 1.15), .3, seg=6)
    for i in range(13):
        box(.07, 1.94, .2, alu(), (-1.32 + i * .22, 0, 1.72), .02)
    box(3.2, 2.1, .16, alu(), (0, 0, .5), .05)
    for x in (-1.45, -.5, .5, 1.45):
        for s in (-1, 1):
            bolt((x, s * .95, .58), r=.07)
    lathe([(.0, 0), (.72, 0), (.72, .12), (.5, .2), (.42, .5), (.42, 1.05), (0, 1.05)], cast(), (-1.48, 0, 1.15), "-x")
    lathe([(0, .5), (.2, .5), (.24, .42), (.5, .42), (.56, .5), (.66, .5), (.66, .46), (.6, .42), (.66, .38), (.6, .34), (.66, .3), (.6, .26), (.66, .22), (.6, .18), (.66, .14), (.66, .08), (0, .08)], bright(), (-2.45, 0, 1.15), "-x"); bolt((-2.95, 0, 1.15), "-x", .12, .1)
    lathe([(.67, -.17), (.72, -.17), (.72, .17), (.67, .17), (.67, -.17)], rubber(), (-2.72, 0, 1.15), "x")
    lathe([(0, 0), (.62, 0), (.62, .3), (.56, .36), (.4, .4), (.38, .3), (0, .3)], alu(), (1.45, 0, 1.2), "x"); text("NR", red(), .62, (.1, -1.0, 1.12))


def cone_filter():
    pl = lambda a, i: 1 + (.045 * math.cos(44 * a) if 0 < i < 5 else 0)
    lathe([(.95, .06), (.94, .12), (.86, .8), (.74, 1.7), (.66, 2.2), (.6, 2.24)], mat("pleat", hexc(0xd01824), 0, .75), (-.4, 0, 1.15), "-x", 352, wave=pl, sharp=60)
    lathe([(0, .12), (.5, .12), (.68, .06), (.7, 0), (.7, -.14), (.62, -.16)], bright(), (-2.62, 0, 1.15), "-x"); lathe([(.4, -.3), (1.0, -.22), (1.03, -.1), (1.03, .1), (.92, .14)], rubber(), (-.4, 0, 1.15), "-x")
    ring(.48, .54, .18, steel(), (-.02, 0, 1.15), "x"); tube([(-.2, 0, 1.15), (.8, 0, 1.15), (1.7, .1, 1.2), (2.3, .35, 1.75), (2.45, .5, 2.4)], .46, bright(), res=16)
    ring(.47, .55, .2, hose(), (1.0, 0, 1.16), "x"); cyl(.1, .3, black(), (.55, 0, 1.7))


def panel_filter():
    v, f, n = [], [], 34
    for i in range(n + 1):
        x = -1.75 + 3.5 * i / n
        for y in (-1.05, 1.05):
            v.append((x, y, .16 if i % 2 else .48))
    for i in range(n):
        f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    mesh(v, f, mat("paper", (.62, .55, .4), 0, .85), 5)
    for y in (-1.2, 1.2):
        box(4.1, .3, .5, black(), (0, y, .3), .1)
    for x in (-1.92, 1.92):
        box(.3, 2.7, .5, black(), (x, 0, .3), .1)
    for i in range(9):
        box(.02, 2.1, .02, alu(), (-1.55 + i * .39, 0, .5), 0)


# ------------------------------------------------------------------ exhausts
def tip(r, h, m, square=False, inner=None):
    if square:
        box(r * 2.3, r * 1.75, h, m, (0, 0, h / 2), .16, seg=5); box(r * 2.0, r * 1.45, .06, black(), (0, 0, h), .1); box(r * 1.8, r * 1.25, .08, mat("soot", (.006, .006, .006), 0, .9), (0, 0, h + .005), .1)
        return
    lathe([(r * .72, 0), (r * .8, .1), (r * .98, h * .5), (r * .99, h - .06), (r, h - .02), (r * .97, h), (r * .88, h - .02), (r * .84, h - .1), (r * .82, h * .3)], m, seg=80)
    cyl(r * .83, .04, mat("soot", (.006, .006, .006), 0, .9), (0, 0, h * .28))


def muffler(L, m, a=.95, b=.6):
    o = lathe([(0, 0), (a * .9, 0), (a, .06), (a, .1), (a * .97, .14), (a * .97, L - .14), (a, L - .1), (a, L - .06), (a * .9, L), (0, L)], m, (0, 0, 0), "y", 90)
    o.matrix_world = Matrix.Diagonal((1, 1, b / a, 1)) @ o.matrix_world


def exhaust(kind):
    """Tips toward the camera (-y)."""
    z = .85
    def out(x, r, h, m, sq=False, y=-1.2, dz=0.0):
        group(tip, r, h, m, sq, at=(x, y, z + dz), rot=(math.pi / 2, 0, 0))
    if kind == "race":
        tube([(-.9, 5, z), (-.6, 3.4, z), (0, 2, z), (0, -.2, z)], .42, steel(), res=16); ring(.42, .56, .14, steel(), (0, 1.1, z), "y"); bolt_circle(.5, 3, .1, "y", (0, 1.0, z), .06)
        out(0, .78, 1.9, burnt("racetip", 2, .2, 1.9), y=.1)
        lathe([(0, 1.15), (.1, .9), (.3, .5), (.44, .1), (.4, -.3), (0, -.5)], glow("flame", (1, .3, .04), 4), (0, -1.5, z), "-y"); lathe([(0, .7), (.1, .5), (.22, .1), (.2, -.2), (0, -.4)], glow("flame2", (.35, .6, 1), 9), (0, -1.55, z), "-y")
        return
    ti = kind == "ti"
    group(muffler, 2.0, burnt("ticase", 0, -1.6, 1.6) if ti else mat("can", (.5, .5, .52), 1, .24), 1.55 if kind != "square" else 1.5, .74, at=(0, .3, z))
    tube([(0, 2.2, z), (0, 3.2, z), (.6, 4.4, z)], .34, steel(), res=14);
    if kind == "sport":
        for x in (-.55, .55):
            out(x, .36, 1.2, bright(), y=.35)
    if kind == "square":
        for x in (-.75, .75):
            out(x, .5, 1.3, bright(), True, y=.35)
    if kind == "twin":
        for x in (-1.12, -.5, .5, 1.12):
            out(x, .3, 1.35, bright(), y=.4)
    if ti:
        for x in (-1.14, -.48, .48, 1.14):
            out(x, .33, 1.5, burnt("titip", 2, .1, 1.5), y=.4)


# ------------------------------------------------------------------ stopping and rolling
def sector(r0, r1, a0, a1, h, m, at=(0, 0, 0), bev=.08, n=16):
    v, f = [], []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        for r, z in ((r0, -h / 2), (r1, -h / 2), (r1, h / 2), (r0, h / 2)):
            v.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(n):
        for k in range(4):
            f.append((4 * i + k, 4 * i + (k + 1) % 4, 4 * i + 4 + (k + 1) % 4, 4 * i + 4 + k))
    f += [(0, 1, 2, 3), (4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n)]
    o = mesh(v, f, m, 40); d = o.modifiers.new("b", "BEVEL"); d.width = bev; d.segments = 4; d.limit_method = "ANGLE"; d.angle_limit = math.radians(40)
    return put(o, at)


def brake(R, disc, cal, pots, drilled=True, slots=0, hat=None, big=1.0, plain=False):
    """Face toward -y, standing on the floor."""
    def d():
        hole = mat("hole", (.004, .004, .004), 0, .9)
        for z in (-.13, .13):
            ring(R * .56, R, .11, disc, (0, 0, z), bev=.02, seg=128)
        for k in range(48):
            a = TAU * k / 48; box(R * .4, .05, .2, dark_steel(), (R * .78 * math.cos(a), R * .78 * math.sin(a), 0), 0, (0, 0, a + .35))
        lathe([(R * .2, .5), (R * .5, .5), (R * .54, .44), (R * .55, .16), (R * .6, .14)], hat or black(), seg=96); ring(R * .18, R * .24, .1, steel(), (0, 0, .5)); bolt_circle(R * .57, 10, .2, size=.07); bolt_circle(R * .36, 5, .5, size=.1, m=dark_steel())
        if drilled:
            for k in range(28):
                for j in range(4):
                    a = TAU * (k + j * .27) / 28; r = R * (.64 + j * .09); cyl(R * .017, .02, hole, (r * math.cos(a), r * math.sin(a), .183), bev=0, seg=16)
        for k in range(slots):
            a = TAU * k / slots; box(R * .36, .05, .02, hole, (R * .78 * math.cos(a), R * .78 * math.sin(a), .183), 0, (0, 0, a + .5))
        if cal is None: return
        w = math.radians(27 * big)
        a = math.radians(158)
        for z in (-.38, .38):
            sector(R * .6, R * 1.1, a - w, a + w, .34 * big, cal, (0, 0, z), .1)
        for q in (-w * .78, 0, w * .78):
            sector(R * 1.04, R * 1.13, a + q - .07, a + q + .07, .9, cal, bev=.03)
        n = pots // 2
        for i in range(n):
            b = a + (i - (n - 1) / 2) * w * 1.5 / max(1, n - .2); r = R * .84; cyl(R * .092 * big, .05, dark_steel(), (r * math.cos(b), r * math.sin(b), .38 + .17 * big), bev=.02)
        for s in (-1, 1):
            b = a + s * w * .86; bolt((R * .7 * math.cos(b), R * .7 * math.sin(b), .38 + .17 * big), r=.07)
        plain or text("NR", mat("ink", (.85, .85, .86), 0, .4), R * .2, (R * 1.0 * math.cos(a), R * 1.0 * math.sin(a), .39 + .17 * big), (0, 0, a - math.pi / 2), depth=.006)
    group(d, at=(0, 0, R + .02), rot=(math.pi / 2, 0, 0))


def tyre(R, w, tread, sidewall=.3, m=None, n=900):
    """A tyre lying on its axis (y). `tread(u, t)`: groove depth 0..1 at u in -1..1 across and turn t round."""
    prof = []
    ri = R * (1 - sidewall)
    for t in np.linspace(0, 1, 15):
        prof.append((ri + (R * .955 - ri) * t, -w / 2 * (.86 + .16 * math.sin(math.pi * min(1, t * 1.05))), None))
    for u in np.linspace(-1, 1, 53):
        prof.append((R * (1 - .035 * abs(u) ** 5), u * w / 2 * .955, u))
    for t in np.linspace(1, 0, 15):
        prof.append((ri + (R * .955 - ri) * t, w / 2 * (.86 + .16 * math.sin(math.pi * min(1, t * 1.05))), None))
    k = len(prof); v = np.zeros((n * k, 3)); f = []
    for i in range(n):
        a = TAU * i / n; c, s = math.cos(a), math.sin(a)
        for j, (r, y, u) in enumerate(prof):
            if u is not None:
                r -= .085 * tread(u, i / n)
            v[i * k + j] = (r * c, y, r * s)
    for i in range(n):
        for j in range(k - 1):
            f.append((i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j))
    return mesh(v, f, m or rubber(), 24)


def wheel(R, w, m, spokes=10, lip=None, style="split", disc=True):
    """Face toward -y."""
    ring_p = [(R * .93, w * .5), (R, w * .5), (R, w * .44), (R * .95, w * .38), (R * .9, w * .1), (R * .9, -w * .34), (R * .97, -w * .42), (R * 1.0, -w * .46), (R * 1.0, -w * .5), (R * .955, -w * .5), (R * .93, -w * .44), (R * .87, -w * .3), (R * .86, w * .2)]
    lathe(ring_p, lip or m, (0, 0, 0), "y", 120)
    y = -w * .3
    for k in range(spokes):
        a = TAU * k / spokes
        for s in ((-1, 1) if style == "split" else (0,)):
            p0 = (R * .2 * math.sin(a + s * .1), y - .04, R * .2 * math.cos(a + s * .1)); q = a + s * TAU / spokes * .2
            p1 = (R * .9 * math.sin(q), y - .05, R * .9 * math.cos(q))
            d = Vector(p1) - Vector(p0); L = d.length; b = box(R * (.075 if style == "split" else .15), R * .1, L, m, bev=.04)
            b.matrix_world = Matrix.Translation((Vector(p0) + Vector(p1)) / 2) @ Matrix.Rotation(math.atan2(d.x, d.z), 4, "Y")
    lathe([(0, .16), (R * .11, .16), (R * .13, .1), (R * .26, .06), (R * .28, 0), (R * .28, -.3), (0, -.3)], m, (0, y, 0), "-y", 64); bolt_circle(R * .19, 5, .08, "-y", (0, y, 0), .07, dark_steel())
    if disc: ring(R * .3, R * .72, .16, steel(), (0, y + .5, 0), "y")


def t_sport(u, t):
    g = 1.0 if min(abs(u - .28), abs(u + .28), abs(u - .02), abs(u + .62)) < .045 else 0
    k = (t * 64 + abs(u) * 1.4) % 1
    return max(g, .75 if (u > .42 or u < -.72) and k < .16 else 0, .5 if -.55 < u < -.34 and (t * 64) % 1 < .12 else 0)


def t_race(u, t):
    return max(1.0 if min(abs(u - .2), abs(u + .2)) < .04 else 0, .8 if abs(u) > .5 and ((t * 30 + abs(u) * .8) % 1) < .09 else 0)


def t_drift(u, t):
    k = (t * 46 + abs(u) * 2.0) % 1
    return max(.55 if abs(u) < .05 else 0, .75 if k < .2 and abs(u) > .1 else 0)


def tyre_scene(kind):
    R, w = 3.2, 2.35
    tr = {"sport": t_sport, "race": t_race, "slick": lambda u, t: 0.0, "drift": t_drift}[kind]
    def one():
        tyre(R, w, tr); wheel(R * .7, w, dark_steel() if kind != "drift" else mat("whitewheel", (.72, .72, .74), 0, .35, coat=.8), 10)
        if kind == "slick":
            for s in (-1, 1):
                ring(R * .86, R * .885, .02, mat("band", hexc(0xffc21e), 0, .5), (0, s * w * .508, 0), "y", 0, 128)
    group(one, at=(0, 0, R), rot=(0, 0, math.radians(-38)))
    if kind == "drift":
        for i, (x, y, z, r) in enumerate(((2.9, 1.6, .7, 1.2), (4.0, 2.4, 1.2, 1.6), (2.2, 2.6, .5, 1.1))):
            SMOKE.append((x, y, z, r))


SMOKE = []


def letters(R, r, word, ang, size, m, depth=.012, y=0.0):
    """Letters round a tyre's side (face -y), centred on `ang` clockwise from the top."""
    adv = size * .56 / r; a = ang - adv * (len(word) - 1) / 2
    for ch in word:
        text(ch, m, size, (r * math.sin(a), y, r * math.cos(a)), (math.pi / 2, a, 0), depth=depth); a += adv


def sidewall(kind):
    R, w = 3.2, 2.3
    m = {"rwl": mat("rwl", hexc(0xefeae0), 0, .55), "retro": mat("retro", hexc(0xe8b34a), 0, .5), "moulded": mat("mould", (.045, .045, .048), 0, .42, spec=.7)}[kind]
    a, b = {"rwl": ("KHALEEJ", "GT-R1"), "retro": ("RIMAL", "SPORT"), "moulded": ("KHALEEJ", "GT-R1")}[kind]
    def one():
        tyre(R, w, t_sport); wheel(R * .7, w, alu(), 5, bright(), "plain"); y = -w * .512
        for q, wd, s in ((-.0, a, .5), (math.pi, a, .5), (math.pi / 2, b, .3), (-math.pi / 2, b, .3)):
            letters(R, R * .845, wd, q, s, m, .02 if kind == "moulded" else .012, y)
    group(one, at=(0, 0, R), rot=(0, 0, math.radians(-14)))


# ------------------------------------------------------------------ driveline
def shaft(L, m, at, steps):
    p = [(0, 0)]
    for x0, x1, r in steps:
        p += [(r - .03, x0), (r, x0 + .03), (r, x1 - .03), (r - .03, x1)]
    return lathe(p + [(0, steps[-1][1])], m, at, "x", 48)


def splines(r, L, at, m, axis="x", n=20):
    return lathe([(0, 0), (r, 0), (r, L), (0, L)], m, at, axis, n * 6, sharp=25, wave=lambda a, i: 1 + .05 * (1 if math.cos(n * a) > 0 else -1))


def gearbox_close():
    r1, r2 = [.72, .84, .94, 1.02, 1.09], [1.38, 1.26, 1.16, 1.08, 1.01]
    for y, z, R, s in ((-.0, 1.5, r2, 1), (0, 3.6, r1, -1)):
        shaft(6, steel(), (-3.1, y, z), [(0, .5, .2), (.5, 5.6, .27), (5.6, 6.3, .2)]); splines(.21, .7, (2.6, y, z), steel())
        for i, r in enumerate(R):
            gear(r, int(r * 24), .52, steel(), (-2.2 + i * 1.05, y, z), "x", .27, helix=.24 * s)
            if i < 4 and z < 2:
                gear(.74, 44, .2, brass(), (-1.68 + i * 1.05, y, z), "x", .3, web=False)
        for x in (-3.0, 2.72):
            ring(.24, .56, .26, bright(), (x, y, z), "x"); ring(.38, .44, .28, dark_steel(), (x, y, z), "x")


def final_drive():
    R = 2.35
    group(ring_gear, R, at=(.5, .4, R + .05), rot=(0, 0, math.radians(20)))
    def pin():
        gear(.62, 13, 1.0, steel(), (0, 0, 0), "x", .2, helix=.5, web=False); shaft(4, steel(), (-3.0, 0, 0), [(0, .7, .2), (.7, 2.4, .3), (2.4, 2.6, .5), (2.6, 3.9, .28)]); splines(.21, .7, (-3.1, 0, 0), steel()); ring(.3, .62, .34, bright(), (-1.2, 0, 0), "x"); ring(.3, .62, .34, bright(), (.85, 0, 0), "x")
    group(pin, at=(-1.55, -1.25, .75), rot=(0, 0, math.radians(8)))


def ring_gear(R, bore=None):
    gear(R, 62, .5, steel(), (0, 0, 0), "y", bore or R * .62, helix=.12, web=False)
    ring(bore or R * .62, R * .86, .54, dark_steel(), (0, 0, 0), "y"); bolt_circle(R * .72, 12, .27, "-y", size=.09, m=bright())


def bevel(r, teeth, m, at, axis, w=.4):
    gear(r, teeth, w, m, at, axis, r * .32, taper=.55, depth=r * .24, web=False)


def diff(kind):
    R, z = 1.75, 1.85
    turn = math.radians(-32 if kind == "spool" else -56)
    def body():
        group(ring_gear, R, at=(0, .9, 0))
        if kind == "spool":
            lathe([(0, -.7), (.36, -.7), (.4, -.66), (.4, .1), (.95, .3), (1.05, .4), (1.05, 1.2), (.98, 1.28), (.62, 1.34), (.5, 1.6), (.46, 2.2), (0, 2.2)], steel(), (0, 1.0, 0), "-y", 96)
            tube([(1.06 * math.cos(a), .68, 1.06 * math.sin(a)) for a in np.linspace(0, TAU, 60, endpoint=False)], .09, burnt("weld", 0, -1, 1), smooth=False, cyclic=True)
            tube([(.62 * math.cos(a), -.38, .62 * math.sin(a)) for a in np.linspace(0, TAU, 50, endpoint=False)], .075, burnt("weld", 0, -1, 1), smooth=False, cyclic=True)
            splines(.3, .5, (0, -1.15, 0), dark_steel(), "-y", 24); return
        flange = lambda y: lathe([(.34, 0), (1.12, 0), (1.16, .05), (1.16, .16), (1.06, .22), (.6, .3), (.5, .7), (.34, .7)], cast(), (0, y, 0), "-y", 80)
        if kind == "clutch":
            y = .5
            for i in range(9):
                lathe([(.5, 0), (1.12, 0), (1.12, .07), (.5, .07), (.5, 0)], steel() if i % 2 else mat("friction", (.16, .09, .055), 0, .8), (0, y, 0), "-y", 96, wave=(lambda a, k: 1 + (.045 if math.cos(8 * a) > .5 and k in (1, 2) else 0)) if i % 2 else None, sharp=30); y -= .2
            gear(.44, 24, 1.9, steel(), (0, -.3, 0), "y", .24, web=False); flange(-1.75); bolt_circle(1.0, 8, .3, "-y", (0, -1.75, 0), .08, bright()); return
        flange(-.95)
        for k in range(4 if kind == "open" else 6):
            a = TAU * (k + .5) / (4 if kind == "open" else 6); box(.22, 1.6, .26, cast(), (1.04 * math.cos(a), -.2, 1.04 * math.sin(a)), .07, (0, -a, 0))
        if kind == "open":
            cyl(.13, 2.1, bright(), (0, -.1, 0), "x"); bevel(.62, 12, bright(), (.6, -.1, 0), "-x"); bevel(.62, 12, bright(), (-.6, -.1, 0), "x"); bevel(.74, 16, steel(), (0, .52, 0), "-y"); bevel(.74, 16, steel(), (0, -.72, 0), "y")
        else:
            for k in range(6):
                a = TAU * k / 6; gear(.33, 11, 1.35, bright(), (.8 * math.cos(a), -.15, .8 * math.sin(a)), "y", .1, helix=1.5 * (1 if k % 2 else -1), web=False)
            gear(.5, 18, 1.35, gold(), (0, -.15, 0), "y", .24, helix=-1.0, web=False)
    group(body, at=(0, 0, z), rot=(0, 0, turn))


# ------------------------------------------------------------------ chassis
def coilover(m):
    lathe([(0, 0), (.3, 0), (.34, .05), (.34, .4), (.24, .5)], alu(), (0, 0, .35)); ring(.12, .32, .36, dark_steel(), (0, 0, .28), "y"); ring(.08, .14, .42, brass(), (0, 0, .28), "y")
    p = [(.3, .7)]
    for i in range(46):
        p += [(.33, .72 + i * .04), (.3, .74 + i * .04)]
    lathe([(.24, .5), *p, (.3, 2.6), (0, 2.6)], mat("thread", (.75, .5, .12), 1, .26), seg=56, sharp=60)
    for z in (1.5, 1.72):
        lathe([(.34, 0), (.56, 0), (.58, .04), (.58, .14), (.56, .18), (.34, .18)], blue(), (0, 0, z), seg=56, wave=lambda a, i: 1 + (.03 if math.cos(6 * a) > .75 and i in (1, 2, 3, 4) else 0))
    spring(.5, .085, 6.2, 2.7, m, (0, 0, 1.98)); cyl(.12, 3.2, bright(), (0, 0, 3.4)); lathe([(0, 0), (.62, 0), (.66, .05), (.66, .14), (.3, .2), (.26, .34), (0, .34)], blue(), (0, 0, 4.72))
    lathe([(0, 0), (.85, 0), (.88, .04), (.88, .16), (.4, .22), (0, .22)], alu(), (0, 0, 5.05)); bolt_circle(.68, 3, .18, "z", (0, 0, 5.05), .08); cyl(.14, .3, steel(), (0, 0, 5.4))


def cage():
    r, m = .13, mat("cagepaint", hexc(0xf0f1f3), 0, .3, coat=.8)
    T = lambda *p: tube(p, r, m)
    S = lambda *p: tube(p, r * .85, m, smooth=False)
    for s in (-1, 1):
        y = s * 1.75
        T((-3.4, y * 1.02, 0), (-3.3, y * 1.02, 1.1), (-2.6, y * .97, 1.9), (-1.2, y * .86, 3.05), (0, y * .82, 3.2), (.5, y * .82, 3.2))
        S((.5, y * .82, 3.2), (3.2, y * .75, .7)); S((-3.3, y * 1.02, .85), (.45, y, .5)); S((-3.3, y * 1.02, .3), (.45, y, 1.75)); S((.5, y, 1.4), (2.6, y * .6, 1.3))
        for x, yy in ((-3.4, y * 1.02), (.5, y), (3.2, y * .75)):
            box(.62, .5, .07, steel(), (x, yy, .035 if x < 3 else .66), .02)
    T((.5, -1.78, 0), (.5, -1.78, 1.6), (.5, -1.6, 2.75), (.5, -1.2, 3.18), (.5, 0, 3.24), (.5, 1.2, 3.18), (.5, 1.6, 2.75), (.5, 1.78, 1.6), (.5, 1.78, 0))
    S((-1.25, -1.5, 3.02), (-1.25, 1.5, 3.02)); S((.5, -1.45, 3.05), (3.2, 1.31, .7)); S((.5, 1.45, 3.05), (3.2, -1.31, .7)); S((.5, -1.7, 1.55), (.5, 1.7, 1.55)); S((-3.2, -1.78, 1.2), (-3.2, 1.78, 1.2)); S((-1.25, -1.5, 3.02), (.5, 1.4, 3.18)); S((.5, 1.78, .3), (.5, -1.55, 2.8))


def bellows(at, axis, m=None):
    p = [(.2, 0)]
    for i in range(9):
        p += [(.42 - i * .018, .05 + i * .14), (.29 - i * .012, .12 + i * .14)]
    lathe(p + [(.12, 1.4)], m or rubber(), at, axis, 56, sharp=60)


def rack():
    z = .75
    lathe([(0, 0), (.3, 0), (.33, .04), (.33, 3.96), (.3, 4), (0, 4)], alu(), (-2, 0, z), "x")
    for x in (-1.2, 1.35):
        ring(.33, .46, .3, cast(), (x, 0, z), "x"); box(.5, .5, .5, cast(), (x, .1, z - .4), .08)
    lathe([(0, 0), (.44, 0), (.48, .06), (.48, .7), (.4, .8), (.26, .9), (.24, 1.3), (0, 1.3)], cast(), (-.75, -.1, z - .35), rot=(-.55, 0, 0));
    d = Vector((0, math.sin(.55), math.cos(.55))); p = Vector((-.75, -.1, z - .35)) + d * 1.25; o = splines(.15, .5, (0, 0, 0), bright(), "z", 18); o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(-.55, 4, "X")
    for s in (-1, 1):
        bellows((s * 2.0, 0, z), "x" if s > 0 else "-x"); tube([(s * 3.2, 0, z), (s * 4.25, 0, z)], .1, steel(), smooth=False); cyl(.16, .35, brass(), (s * 4.05, 0, z), "x"); cyl(.26, .3, dark_steel(), (s * 4.45, 0, z)); cyl(.1, .5, bright(), (s * 4.45, 0, z + .35))
    def sw():
        tube([(1.32 * math.cos(a), 0, 1.32 * math.sin(a) if math.sin(a) > -.72 else -.95) for a in np.linspace(0, TAU, 90, endpoint=False)], .15, mat("suede", (.02, .02, .022), 0, .85), smooth=False, cyclic=True)
        for a in (0, math.pi, -math.pi / 2):
            tube([(.3 * math.cos(a), .02, .3 * math.sin(a)), (1.2 * math.cos(a), 0, (1.2 if a >= 0 else .9) * math.sin(a))], .1, dark_steel(), smooth=False)
        cyl(.42, .16, black(), (0, 0, 0), "y"); ring(.4, .44, .18, amber(), (0, 0, 0), "y"); tube([(1.3 * math.cos(a), -.02, 1.3 * math.sin(a)) for a in np.linspace(1.45, 1.69, 8)], .158, amber(), smooth=False)
    group(sw, at=(.9, 1.5, 2.05), rot=(math.radians(-16), 0, math.radians(-14)))


# ------------------------------------------------------------------ extras
def bucket():
    path = smooth_path([(0, -2.3, .75), (0, -1.6, .55), (0, -.4, .4), (0, .5, .5), (0, .95, 1.1), (0, 1.25, 2.4), (0, 1.55, 3.7), (0, 1.7, 4.4), (0, 1.82, 5.2)], 10)
    n, c = len(path), 25; v, f = [], []
    for i, p in enumerate(path):
        t = i / (n - 1); half = np.interp(t, (0, .15, .35, .5, .7, .8, .9, 1), (1.45, 1.5, 1.4, 1.55, 1.75, 1.35, .95, .75)); lift = np.interp(t, (0, .12, .3, .45, .6, .74, .84, 1), (.25, .75, 1.0, 1.15, 1.35, .95, .8, .55))
        q = path[min(n - 1, i + 1)] - path[max(0, i - 1)]; q /= np.linalg.norm(q); nrm = np.array((0, -q[2], q[1]))
        if nrm[2] < 0 and t < .4: nrm = -nrm
        if t >= .4 and nrm[1] > 0: nrm = -nrm
        for j in range(c):
            u = -1 + 2 * j / (c - 1); k = max(0, (abs(u) - .5) / .5) ** 1.7
            v.append(tuple(p + np.array((u * half * (1 - .12 * k), 0, 0)) + nrm * k * lift))
    for i in range(n - 1):
        for j in range(c - 1):
            f.append((i * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j))
    o = mesh(v, f, carbon(), 60); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .09; s.offset = 1
    pad = mat("pad", (.02, .02, .023), 0, .9, bump=.3, scale=40)
    for a, b, w, h in ((.08, .34, 1.7, .3), (.5, .72, 1.75, .26), (.86, .97, .95, .2)):
        P = [path[int(k * (n - 1))] for k in np.linspace(a, b, 8)]; v, f = [], []
        for i, p in enumerate(P):
            q = P[min(7, i + 1)] - P[max(0, i - 1)]; q /= np.linalg.norm(q); nr = np.array((0, -q[2], q[1])); nr = -nr if (nr[2] < 0 if a < .3 else nr[1] > 0) else nr
            for x in np.linspace(-w / 2, w / 2, 9):
                e = min(1, 4 * min(i, 7 - i) / 7 + .15) * min(1, 3.2 * (1 - abs(x) / (w / 2)) + .2); v.append(tuple(p + np.array((x, 0, 0)) + nr * h * e))
        for i in range(7):
            for j in range(8):
                f.append((i * 9 + j, i * 9 + j + 1, (i + 1) * 9 + j + 1, (i + 1) * 9 + j))
        mesh(v, f, pad, 60)
    for s in (-1, 1):
        box(.12, 3.0, .5, alu(), (s * 1.3, -.7, .2), .03)


def nos_bottle():
    an = mat("nosblue", (.006, .05, .5), 1, .2, coat=1)
    lathe([(0, .02), (.75, .02), (.95, .12), (1.02, .3), (1.02, 3.9), (.98, 4.25), (.8, 4.6), (.5, 4.85), (.36, 4.95), (.36, 5.1), (0, 5.1)], an, seg=110)
    cyl(.4, .22, brass(), (0, 0, 5.2)); cyl(.26, .6, brass(), (0, 0, 5.5)); cyl(.2, 1.1, brass(), (0, 0, 5.55), "x"); lathe([(0, .3), (.34, .3), (.38, .24), (.38, .06), (.34, 0), (0, 0)], red(), (0, 0, 5.8), wave=lambda a, i: 1 + .06 * math.cos(8 * a))
    ring(.2, .3, .24, brass(), (.62, 0, 5.55), "x", seg=6); tube([(.7, 0, 5.55), (1.5, 0, 5.6), (2.1, -.1, 4.9), (2.2, -.3, 3.0), (2.5, -.6, 1.0), (3.3, -.7, .16), (4.2, -.4, .14)], .14, mat("braid", (.5, .5, .52), 1, .4, bump=1, scale=60))
    lathe([(0, 0), (.4, 0), (.44, .05), (.44, .2), (.4, .26), (0, .26)], bright(), (-.62, -.08, 5.55), "-y"); cyl(.36, .02, mat("dial", (.8, .8, .8), 0, .5), (-.62, -.35, 5.55), "y"); box(.03, .02, .3, red(), (-.56, -.37, 5.62), 0, (0, .6, 0))
    for z in (.95, 3.55):
        ring(1.02, 1.1, .3, black(), (0, 0, z)); box(.34, .3, .34, steel(), (0, 1.15, z), .04)
    a0 = math.radians(-72)
    def label():
        sector(1.02, 1.035, a0 - .42, a0 + .42, 1.9, mat("label", (.85, .86, .88), 0, .4), (0, 0, 2.25), .004, 24)
        sector(1.03, 1.05, a0 + .52, a0 + .68, 2.2, black(), (0, 0, 2.25), .01, 8); sector(1.045, 1.06, a0 + .55, a0 + .65, 1.9, glow("level", (.15, .75, 1.0), 6), (0, 0, 2.2), .005, 8)
        for k in range(9):
            sector(1.055, 1.068, a0 + .54, a0 + .66, .03, black(), (0, 0, 1.35 + k * .21), 0, 6)
        for i, ch in enumerate("NOS"):
            a = a0 + (i - 1) * .27; text(ch, mat("nosink", (.004, .03, .3), 0, .4), .62, (1.045 * math.cos(a), 1.045 * math.sin(a), 2.55), (math.pi / 2, 0, a + math.pi / 2), "russo", .004)
        for i, ch in enumerate("NIGHT RACERS"):
            a = a0 + (i - 5.5) * .062; text(ch, black(), .15, (1.045 * math.cos(a), 1.045 * math.sin(a), 1.85), (math.pi / 2, 0, a + math.pi / 2), depth=.003)
    group(label)


def gt_wing():
    P = []
    for x in np.linspace(0, 1, 22):
        P.append((x, .1 * (1 - x) ** .5 * x ** .5 * 1.9 + .28 * x * x))
    for x in np.linspace(1, 0, 22)[1:]:
        P.append((x, -.11 * (1 - x) ** .5 * x ** .5 * 1.1 + .28 * x * x))
    n = len(P); v, f = [], []
    X = np.linspace(-3.7, 3.7, 15)
    for x in X:
        for a, b in P:
            v.append((x, 1.35 * a, 1.35 * b + 2.1))
    for i in range(len(X) - 1):
        for j in range(n):
            f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    f += [tuple(range(n)), tuple(range((len(X) - 1) * n, len(X) * n))]
    mesh(v, f, carbon(), 40)
    box(7.4, .04, .14, carbon(), (0, 1.36, 2.55), .01)
    for s in (-1, 1):
        o = mesh([(0, -.35, 1.55), (0, 1.75, 1.75), (0, 1.75, 2.95), (0, .3, 2.75), (0, -.35, 2.3)], [(0, 1, 2, 3, 4)], gloss(), 20); m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = .07; o.location.x = s * 3.72; bpy.context.view_layer.update()
        box(.09, .5, .06, amber(), (s * 3.77, .75, 2.86), .02)
        o = mesh([(0, -.35, 0), (0, .9, 0), (0, .55, .9), (0, .35, 1.9), (0, .62, 2.62), (0, 1.0, 2.62), (0, .95, 2.35), (0, .72, 2.3), (0, .1, 1.9), (0, -.05, .9)], [tuple(range(10))], alu(), 20); m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = .12; o.location.x = s * 1.7; bpy.context.view_layer.update()
        box(.7, 1.7, .08, alu(), (s * 1.7, .3, .04), .03)
        for y in (-.35, .3, .95):
            bolt((s * 1.7 + .24, y, .08)); bolt((s * 1.7 - .24, y, .08))


def ecu():
    box(3.4, 2.5, .7, mat("ecucase", (.05, .052, .058), .8, .42), (0, 0, .42), .1)
    for i in range(13):
        box(.1, 2.3, .22, mat("ecucase", (.05, .052, .058), .8, .42), (-1.45 + i * .242, .02, .84), .02)
    box(3.9, 1.0, .08, alu(), (0, .3, .08), .02)
    for x in (-1.78, 1.78):
        bolt((x, .3, .12), r=.1)
    box(2.0, .5, .06, mat("eculabel", hexc(0xffa01e), 0, .4), (0, -.55, 1.0), .01) if False else None
    for k, (x, c) in enumerate(((-.8, "a"), (.8, "b"))):
        box(1.25, .4, .5, black(), (x, -1.4, .42), .05); box(1.35, .5, .16, mat("lock", hexc(0xf59e0b), 0, .5), (x, -1.45, .7), .04)
        for j in range(9):
            col = (hexc(0xc1121f), hexc(0x1e7fd4), hexc(0xf7e21c), hexc(0x1fa552), (.6, .6, .6), (.02, .02, .02))[(j * 5 + k) % 6]
            q = x - .45 + j * .11; tube([(q, -1.6, .42), (q, -2.0, .45), (x * .75 + (j - 4) * .05, -2.6, .3), (x * .4 - 1.2 + (j - 4) * .05, -3.1, .16), (-2.8, -3.1 + (j - 4) * .045 + k * .35, .14 + .05 * (j % 2))], .042, mat(f"wire{(j * 5 + k) % 6}", col, 0, .45))
    cyl(.06, .03, glow("led", (.1, 1, .4), 12), (1.45, -1.25, .74)); text("NR", amber(), .55, (0, -1.262, .43), (math.pi / 2, 0, 0)) if False else text("NR · STAGE 1", mat("ecuink", (.75, .75, .78), 0, .4), .2, (0, -1.0, .775), (0, 0, 0), depth=.004)
    def scr():
        box(2.7, .14, 1.75, black(), (0, 0, .88), .06); box(2.5, .02, 1.55, mat("scr", (.004, .008, .014), 0, .15), (0, -.075, .88), .02)
        pts = lambda k: [(-1.1 + 2.2 * t, -.092, .3 + k * (1 - (1 - t) ** 2.2) * (1 - .22 * max(0, t - .75) * 4)) for t in np.linspace(0, 1, 40)]
        tube(pts(.72), .02, glow("l1", (.3, .4, .55), 1.4), smooth=False); tube(pts(1.05), .028, glow("l2", (1, .5, .06), 5), smooth=False)
        for i in range(5):
            box(2.3, .004, .008, glow("grid", (.1, .2, .3), .7), (0, -.088, .3 + i * .28), 0)
    group(scr, at=(.55, 1.95, .0), rot=(math.radians(-10), 0, math.radians(-10)))


def curl(path, name, w, h, lift=.5, at=(0, 0, 0), rot=(0, 0, 0), roll=False):
    """A printed sheet lying down, its far edge curling up; or a roll with its end pulled out."""
    n = 120; v, f, uv = [], [], []
    for i in range(n + 1):
        t = i / n
        if roll:
            L = h * t
            if L < h * .72: y, z = L, .02
            else:
                a = (L - h * .72) / .42; q = .42 + .02 * a; y, z = h * .72 + q * math.sin(a), .02 + q - q * math.cos(a)
        else:
            y = h * t * (1 - .06 * t ** 4); z = .02 + lift * t ** 4
        for j in range(9):
            s = j / 8; v.append((w * (s - .5), y - h * .4, z)); uv.append((s, t))
    for i in range(n):
        for j in range(8):
            f.append((i * 9 + j, i * 9 + j + 1, (i + 1) * 9 + j + 1, (i + 1) * 9 + j))
    m = mesh(v, f, picture(name, path), 60, uv=uv); s = m.modifiers.new("s", "SOLIDIFY"); s.thickness = .015
    put(m, at, rot=rot)


def stickers():
    curl(os.path.join(args.art, "stickers.png"), "sheet", 5.6, 4.2, .9, rot=(0, 0, math.radians(-12)))


def side_graphic():
    curl(os.path.join(args.art, "side.png"), "side", 1.9, 7.6, 0, at=(-1.0, 0, 0), rot=(0, 0, math.radians(-74)), roll=True)


# ------------------------------------------------------------------ light
def lens_unit(smoked=False, on=True, mesh_only=False):
    """One headlamp, about 4 x 1.5, facing -y."""
    box(4.2, 1.1, 1.5, black(), (0, .35, .85), .3, seg=6)
    box(3.9, .1, 1.24, mat("lampwell", (.02, .02, .022), .3, .3), (0, -.16, .85), .2, seg=5)
    if mesh_only:
        for i in range(34):
            box(.03, .04, 1.2, steel(), (-1.8 + i * .109, -.24, .85), 0, (0, .6, 0)); box(.03, .04, 1.2, steel(), (-1.8 + i * .109, -.26, .85), 0, (0, -.6, 0))
        ring_frame(3.95, 1.3, .1, bright(), (0, -.24, .85)); return
    for x in (-1.0, .75):
        lathe([(.5, .1), (.56, .1), (.58, .02), (.55, -.1), (.42, -.2), (.4, -.3)], bright(), (x, -.3, .87), "-y");
        lathe([(0, .26), (.2, .23), (.33, .13), (.4, 0)], mat("proj-s" if smoked else "proj", (.3, .16, .04) if smoked else (.8, .85, .9), 0, .03, emit=(1, .46, .12) if smoked else (.82, .92, 1), strength=1.1 if smoked else 9), (x, -.28, .87), "-y")
    tube([(-1.75, -.3, 1.3), (-.2, -.34, 1.36), (1.75, -.3, 1.3)], .05, glow("drl-s" if smoked else "drl", (1, .42, .1) if smoked else (.85, .93, 1), 1.6 if smoked else 12)); box(.5, .1, .3, mat("ind", hexc(0xff7a0a), 0, .25, coat=1), (1.6, -.26, .72), .06)
    g = mat("lens-s" if smoked else "lens", (.05, .045, .045) if smoked else (1, 1, 1), 0, .02, trans=1, ior=1.12)
    box(4.1, .12, 1.42, g, (0, -.62, .85), .28, seg=6)


def ring_frame(w, h, r, m, at):
    P = [(at[0] + s * w / 2, at[1], at[2] + t * h / 2) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; Q = []
    for i in range(4):
        a, b, c = np.array(P[i - 1]), np.array(P[i]), np.array(P[(i + 1) % 4]); k = .22
        for t in np.linspace(0, 1, 7):
            u = b + (a - b) / np.linalg.norm(a - b) * k; w2 = b + (c - b) / np.linalg.norm(c - b) * k
            Q.append((1 - t) ** 2 * u + 2 * t * (1 - t) * b + t * t * w2)
    tube(Q, r, m, smooth=False, cyclic=True)


def round_lamp():
    lathe([(0, .9), (.9, .8), (1.35, .2), (1.4, 0)], black(), (0, .1, 1.62), "y"); lathe([(1.3, -.1), (1.42, -.12), (1.56, -.04), (1.6, .08), (1.58, .2), (1.42, .28), (1.34, .22), (1.3, .1)], bright(), (0, 0, 1.62), "-y", 110)
    lathe([(0, -.55), (.5, -.5), (1.0, -.25), (1.34, .1)], bright(), (0, 0, 1.62), "-y", 90); cyl(.3, .16, bright(), (0, -.1, 1.62), "y"); lathe([(0, .2), (.18, .16), (.24, 0)], glow("h4", (1, .72, .38), 14), (0, .3, 1.62), "-y")
    lathe([(0, .42), (.6, .36), (1.05, .24), (1.36, .06)], mat("dome", (1, 1, 1), 0, .03, trans=1, ior=1.18), (0, 0, 1.62), "-y", 90)
    for i in range(-6, 7):
        q = math.sqrt(max(0, 1.3 ** 2 - (i * .19) ** 2)); box(.025, .03, 2 * q, mat("flute", (.9, .95, 1), 0, .1, trans=1, ior=1.3), (i * .19, -.33 + .02 * abs(i), 1.62), 0)


def light_bar():
    box(7.6, .7, .55, black(), (0, .2, .75), .2, seg=5); box(7.35, .12, .3, mat("barwell", (.01, .01, .012), .5, .2), (0, -.17, .75), .1); box(7.2, .06, .1, glow("bar", (.78, .9, 1), 16), (0, -.24, .75), .04)
    for i in range(13):
        box(.02, .1, .26, dark_steel(), (-3.3 + i * .55, -.23, .75), 0)
    box(7.5, .05, .42, mat("lens", (1, 1, 1), 0, .02, trans=1, ior=1.12), (0, -.34, .75), .12)
    for x in (-3, 3):
        box(.5, .5, .5, alu(), (x, .3, .28), .06)


def mesh_grille():
    w, h = 6.4, 2.3
    for s in (-1, 1):
        n = 46
        for i in range(n):
            x = -w * .75 + i * w * 1.5 / (n - 1); a = (x - s * h * .5, x + s * h * .5); t0, t1 = 0.0, 1.0
            for lim, sg in ((w / 2, 1), (-w / 2, -1)):
                d = a[1] - a[0]; k = (lim - a[0]) / d
                if sg * d > 0: t1 = min(t1, k)
                else: t0 = max(t0, k)
            if t1 - t0 > .02:
                tube([(a[0] + (a[1] - a[0]) * t0, s * .02, .4 + h * t0), (a[0] + (a[1] - a[0]) * t1, s * .02, .4 + h * t1)], .034, dark_steel(), smooth=False, res=3)
    ring_frame(w, h, .15, bright(), (0, 0, .4 + h / 2)); box(w, .1, h, mat("behind", (.003, .003, .004), 0, .9), (0, .35, .4 + h / 2), .1)
    for x in (-2, 2):
        box(.3, .7, .3, alu(), (x, .3, .15), .05)


def bulb(kind):
    z = 1.35
    if kind in ("halogen", "xenon"):
        warm = kind == "halogen"
        cyl(.62, .4, alu() if warm else mat("d2s", (.03, .03, .035), 0, .4), (0, 0, z), "x"); ring(.62, .95, .1, alu(), (.25, 0, z), "x"); box(.9, .9, .8, black(), (-.55, 0, z), .1)
        if warm:
            for y in (-.22, .22):
                box(.6, .06, .3, brass(), (-1.25, y, z), .02)
        lathe([(.34, 0), (.36, .2), (.36, 2.0), (.3, 2.25), (.16, 2.42), (0, 2.46)], mat("bglass" + kind, (1, 1, 1), 0, .01, trans=1, ior=1.35), (.4, 0, z), "x", 64)
        for y in (-.14, .14):
            tube([(.4, y, z), (1.0, y, z), (1.15, y * .4, z)], .025, steel())
        if warm:
            spring_x(1.1, 1.75, .09, glow("fil", (1, .5, .14), 60), z); lathe([(0, 2.5), (.2, 2.44), (.33, 2.2), (.33, 1.95)], mat("btip", (.25, .25, .27), 1, .3), (.4, 0, z), "x")
        else:
            lathe([(0, 0), (.1, .1), (.2, .34), (.2, .5), (.1, .74), (0, .84)], glow("arc", (.55, .62, 1), 40), (1.15, 0, z), "x"); tube([(.4, 0, z - .28), (2.4, 0, z - .28), (2.55, 0, z)], .03, mat("cer", (.8, .8, .78), 0, .5), smooth=False)
            group(lambda: (box(2.4, 1.6, .8, alu(), (0, 0, .4), .1), [box(.08, 1.5, .1, alu(), (-1 + i * .22, 0, .84), .02) for i in range(10)], tube([(-1.2, 0, .5), (-1.9, -.2, .5), (-2.2, -.9, .8), (-1.6, -1.6, 1.2)], .1, black())), at=(1.3, 1.9, 0), rot=(0, 0, .2))
    if kind == "led":
        cyl(.6, .3, alu(), (.1, 0, z), "x"); ring(.6, .95, .1, alu(), (.3, 0, z), "x"); box(2.2, .5, .22, alu(), (1.5, 0, z), .05)
        for s in (-1, 1):
            for i in range(4):
                box(.24, .02, .14, glow("chip", (.8, .92, 1), 30), (1.25 + i * .3, s * .26, z), .01)
        for i in range(12):
            a = TAU * i / 12; box(1.2, .06, .4, blue(), (-.7, .52 * math.cos(a), z + .52 * math.sin(a)), .02, (a - math.pi / 2, 0, 0))
        cyl(.36, 1.25, dark_steel(), (-.7, 0, z), "x"); lathe([(0, .02), (.45, .02), (.5, 0)], black(), (-1.33, 0, z), "-x"); tube([(-1.3, 0, z), (-2.0, .2, .8), (-2.6, .7, .2), (-3.2, .5, .1)], .1, black())
    if kind == "laser":
        box(2.2, 1.6, 1.5, mat("lasercase", (.03, .032, .037), .9, .35), (-.5, 0, z), .14)
        for i in range(8):
            box(.09, 1.7, 1.6, dark_steel(), (-1.45 + i * .2, 0, z), .02)
        lathe([(0, 0), (.62, 0), (.66, .06), (.66, .5), (.58, .56), (.5, .5)], alu(), (.6, 0, z), "x"); lathe([(0, .3), (.3, .26), (.5, .1), (.54, 0)], mat("llens", (.5, .7, 1), 0, .02, emit=(.35, .6, 1), strength=6), (.95, 0, z), "x")
        cyl(.16, .1, glow("phos", (1, .85, .3), 25), (.98, 0, z), "x"); b = lathe([(.14, 0), (.5, 4.4)], beam_mat(), (1.2, 0, z), "x", 48); ring(.67, .72, .1, glow("lring", (.2, .5, 1), 8), (1.0, 0, z), "x")
        for x in (-1.2, .2):
            box(.4, 1.0, .6, alu(), (x, 0, .3), .05)


def beam_mat():
    m = bpy.data.materials.get("beam")
    if m: return m
    m = bpy.data.materials.new("beam"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); mx = nt.nodes.new("ShaderNodeMixShader"); t = nt.nodes.new("ShaderNodeBsdfTransparent"); e = nt.nodes.new("ShaderNodeEmission"); tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange")
    e.inputs[0].default_value = (.4, .65, 1, 1); e.inputs[1].default_value = 1.6; mr.inputs[1].default_value = 0; mr.inputs[2].default_value = 4.4; mr.inputs[3].default_value = .34; mr.inputs[4].default_value = 0
    nt.links.new(tc.outputs["Object"], sp.inputs[0]); nt.links.new(sp.outputs[2], mr.inputs[0]); nt.links.new(mr.outputs[0], mx.inputs[0]); nt.links.new(t.outputs[0], mx.inputs[1]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    return m


def spring_x(x0, x1, r, m, z):
    n = 160; tube([(x0 + (x1 - x0) * i / n, r * math.cos(i / n * 12 * TAU), z + r * math.sin(i / n * 12 * TAU)) for i in range(n + 1)], .022, m, smooth=False, res=4)


def film(kind):
    """A side window with the film on, and the roll it came from."""
    c, metal, rough, tr = {"dyed": ((.2, .09, .16), 0, .05, .5), "carbon": ((.012, .013, .015), 0, .1, .12), "mirror": ((.82, .86, .92), 1, .02, 0)}[kind]
    P = [(-2.9, .35), (2.5, .35), (2.75, .7), (2.2, 2.3), (1.6, 2.72), (.2, 2.8), (-.9, 2.5), (-2.75, .9)]
    Q = []
    for i in range(len(P)):
        a, b, d = np.array(P[i - 1]), np.array(P[i]), np.array(P[(i + 1) % len(P)])
        for t in np.linspace(0, 1, 6):
            u = b + (a - b) * min(.3, .28 / np.linalg.norm(a - b)); w = b + (d - b) * min(.3, .28 / np.linalg.norm(d - b)); Q.append((1 - t) ** 2 * u + 2 * t * (1 - t) * b + t * t * w)
    n = len(Q); m = mat("film-" + kind, c, metal, rough, trans=0 if metal else tr, ior=1.3, coat=1, spec=.8)
    v = [(q[0], .16 * q[1] - .1, q[1]) for q in Q]; ctr = len(v); v.append((0, .16 * 1.6 - .1, 1.6))
    o = mesh(v, [(i, (i + 1) % n, ctr) for i in range(n)], m, 80); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .06
    tube([(x, y + .01, z) for x, y, z in v[:-1]], .085, gloss(), smooth=False, cyclic=True)
    rm = mat("roll-" + kind, tuple(k * .7 + .002 for k in c), metal, max(.12, rough), coat=1)
    lathe([(.2, 0), (.5, 0), (.52, .02), (.52, 3.2), (.5, 3.22), (.2, 3.22)], rm, (-.4, -1.35, .53), "x", 72, rot=(0, 0, math.radians(8))); cyl(.2, 3.4, mat("core2", (.45, .34, .2), 0, .8), (1.18, -1.13, .53), "x", rot=(0, 0, math.radians(8)))
    box(.16, .5, .9, black(), (-2.2, .1, .2), .05); box(.16, .5, .9, black(), (2.0, .1, .2), .05)


def cover_engine(cid, color):
    """The cam cover itself, off the engine's top, close."""
    wrinkle = cid in ("cover-red", "cover-black"); stock = cid == "cover-none"
    if stock: m = mat("cov-none", (.014, .014, .016), 0, .55, bump=.2, scale=50)
    elif cid == "cover-alloy": m = mat("cov-alloy", (.72, .73, .75), 1, .12)
    elif wrinkle: m = crackle(cid, color)
    else: m = mat("cov-" + cid, color, .3, .26, coat=1)
    n, L = 4, 4 * 1.25 + .7
    box(L * 1.04, 2.2, .7, cast(), (0, 0, .35), .08); box(L * 1.02, 2.05, .12, alu(), (0, 0, .76), .03)
    box(L, 1.95, .62, m, (0, 0, 1.12), .22, seg=6)
    if stock:
        box(L * .9, 1.6, .12, m, (0, 0, 1.46), .08); box(1.6, .5, .05, mat("plate", (.12, .12, .13), 0, .4), (0, -.3, 1.54), .03)
    else:
        for s in (-1, 1):
            box(L * .84, .3, .12, m, (0, s * .62, 1.45), .05)
            for i in range(9):
                box(.26, .24, .03, dark_steel() if cid != "cover-black" else alu(), (-L * .36 + i * L * .09, s * .62, 1.505), .01, (0, 0, .35))
        for i in range(n):
            x = (i - 1.5) * 1.25; box(.62, .5, .1, black(), (x, 0, 1.45), .04); box(.34, .34, .24, black(), (x, 0, 1.56), .06); box(.3, .2, .14, mat("plug", (.2, .2, .22), 0, .4), (x, -.3, 1.52), .03)
        tube([(-L * .42, -.42, 1.62), (0, -.46, 1.68), (L * .44, -.42, 1.62)], .055, black()); text("NIGHT RACERS", bright(), .26, (0, -.985, 1.12), (math.pi / 2, 0, 0), depth=.02)
    for s in (-1, 1):
        for i in range(6):
            bolt((-L * .46 + i * L * .184, s * .98, .84), r=.07, m=bright())
    lathe([(0, .2), (.28, .2), (.32, .14), (.32, 0)], black() if cid != "cover-black" else alu(), (L * .4, .1 if stock else 0, 1.43), wave=lambda a, i: 1 + .05 * math.cos(9 * a) if i else 1)


def friction(name, base, flecks=(), grain=60, rough=.85, bump=.5):
    """Brake pad compound: a coloured matrix with chopped fibres and metal flecks through it."""
    if name in MATS:
        return MATS[name]
    m, nt, b = node_mat(name); N, L = nt.nodes, nt.links; tc = N.new("ShaderNodeTexCoord"); b.inputs["Roughness"].default_value = rough
    no = N.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = grain; no.inputs["Detail"].default_value = 6; L.new(tc.outputs["Object"], no.inputs["Vector"])
    cr = N.new("ShaderNodeValToRGB"); cr.color_ramp.elements[0].position = .32; cr.color_ramp.elements[1].position = .7; cr.color_ramp.elements[0].color = (*(c * .55 for c in base), 1); cr.color_ramp.elements[1].color = (*(min(1, c * 1.5) for c in base), 1); L.new(no.outputs[0], cr.inputs[0]); col, met = cr.outputs[0], None
    for i, (c, scale, share, metal) in enumerate(flecks):
        v = N.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = scale; mp = N.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = (i * 3.1, 0, 0); mp.inputs["Scale"].default_value = (1, 2.2 if metal else 1, 1); mp.inputs["Rotation"].default_value = (0, 0, i * .8); L.new(tc.outputs["Object"], mp.inputs[0]); L.new(mp.outputs[0], v.inputs["Vector"])
        sp = N.new("ShaderNodeSeparateColor"); L.new(v.outputs["Color"], sp.inputs[0]); g = N.new("ShaderNodeMath"); g.operation = "LESS_THAN"; g.inputs[1].default_value = share; L.new(sp.outputs[0], g.inputs[0])
        mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"; L.new(g.outputs[0], mx.inputs[0]); L.new(col, mx.inputs[6]); mx.inputs[7].default_value = (*c, 1); col = mx.outputs[2]
        if metal:
            if met is None: met = g.outputs[0]
            else: a = N.new("ShaderNodeMath"); a.operation = "MAXIMUM"; L.new(met, a.inputs[0]); L.new(g.outputs[0], a.inputs[1]); met = a.outputs[0]
    L.new(col, b.inputs["Base Color"])
    if met is not None:
        L.new(met, b.inputs["Metallic"]); r = N.new("ShaderNodeMapRange"); r.inputs[3].default_value = rough; r.inputs[4].default_value = .28; L.new(met, r.inputs[0]); L.new(r.outputs[0], b.inputs["Roughness"])
    bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .008; L.new(no.outputs[0], bp.inputs["Height"]); L.new(bp.outputs[0], b.inputs["Normal"])
    MATS[name] = m
    return m


# compound: friction, plate, thickness, slots, chamfer, scale
PADS = {
    "street": (lambda: friction("f-street", (.13, .115, .095), [((.33, .29, .22), 46, .1, False), ((.05, .045, .04), 60, .12, False)], 34, .95), lambda: mat("p-street", (.012, .012, .013), 0, .5), .1, 1, .012, 1),
    "ceramic": (lambda: friction("f-ceramic", (.44, .44, .43), [((.62, .62, .6), 130, .16, False)], 150, .8, .25), lambda: mat("p-ceramic", (.66, .67, .69), 1, .34), .1, 1, .045, 1),
    "sport": (lambda: friction("f-sport", (.055, .055, .058), [((.86, .4, .2), 62, .075, True), ((.72, .73, .75), 74, .1, True)], 60), lambda: mat("p-sport", (.27, .008, .012), .1, .32, coat=.7), .11, 2, .02, 1),
    "drift": (lambda: friction("f-drift", (.026, .026, .028), [((.2, .19, .18), 34, .13, False), ((.5, .5, .52), 48, .04, True)], 30, .95, .9), lambda: mat("p-drift", hexc(0xf7c21c), 0, .34, coat=.7), .1, -2, .018, .78),
    "track": (lambda: friction("f-track", (.011, .011, .012), [((.42, .4, .38), 88, .12, True), ((.6, .3, .12), 95, .035, True)], 80, .8), lambda: mat("p-track", (.01, .07, .42), .7, .28, coat=.4), .15, 3, .07, 1),
    "endurance": (lambda: friction("f-endurance", (.008, .008, .009), [((.72, .42, .14), 105, .085, True)], 90, .6, .3), lambda: mat("p-endurance", (.6, .36, .15), 1, .3), .2, 1, .03, 1),
}


def pad(kind):
    """One pad, lying with its friction up, the middle of its plate at the origin. 130 x 55 mm."""
    fr, pl, thick, slots, cham, k = PADS[kind]; fr, pl = fr(), pl(); R0, R1, A = 1.44, 1.99, .372; up = math.pi / 2; n0 = len(MADE)
    P = lambda r0, r1, a0, a1, h, z, m, bev=.008, n=20: sector(r0, r1, a0, a1, h, m, (0, -1.72, z), bev, n)
    P(R0 - .02, R1 + .02, up - A - .015, up + A + .015, .055, .0275, pl, .01)
    for s in (-1, 1):
        a = up + s * (A + .05); box(.15, .2, .055, pl, (1.86 * math.cos(a), 1.86 * math.sin(a) - 1.72, .0275), .012, (0, 0, a - up)); cyl(.028, .062, mat("rivet", (.02, .02, .022), 0, .7), (1.72 * math.cos(a - s * .13), 1.72 * math.sin(a - s * .13) - 1.72, .0275), seg=24)
    P(R0 + .02, R1 - .015, up - A + .03, up + A - .03, .03, .07, fr, .004)      # the friction's own floor, under the slots
    gaps = max(1, abs(slots)); g = .1 if kind == "endurance" else .032; span = 2 * A - .06; w = (span - g * gaps) / (gaps + 1)
    if slots > 0:
        for i in range(gaps + 1):
            a0 = up - A + .03 + i * (w + g); P(R0 + .02, R1 - .015, a0, a0 + w, thick, .055 + thick / 2, fr, cham)
    else:
        P(R0 + .02, R1 - .015, up - A + .03, up + A - .03, thick, .055 + thick / 2, fr, cham)
        for i in range(gaps):
            box(.03, .57, .03, mat("slot", (.003, .003, .003), 0, .9), ((i - .5) * .42, 0, .055 + thick - .006), 0, (0, 0, -.55))
    if kind == "street": P(R0 + .03, R1 - .03, up - A + .04, up + A - .04, .012, -.006, mat("shim", (.2, .2, .21), 1, .42), .003)
    if kind == "track":
        for s in (-1, 1):
            a = up + s * (A - .02); b = burnt("tint" + ("a" if s > 0 else "b"), 0, -.5, .75) if s < 0 else burnt("tinta", 0, .5, -.75); P(R0 - .021, R1 + .021, min(a, a + s * .036), max(a, a + s * .036), .057, .0275, b, .01, 6)
    if kind == "endurance":
        for i in range(9):
            a = up - A + .08 + i * (2 * A - .16) / 8; box(.014, .44, .06, pl, (1.72 * math.cos(a), 1.72 * math.sin(a) - 1.72, -.028), .004, (0, 0, a - up))
    if k != 1:
        for o in MADE[n0:]: o.matrix_world = Matrix.Diagonal((k, k, 1, 1)) @ o.matrix_world


def lowest(n):
    bpy.context.view_layer.update(); return min((o.matrix_world @ v.co).z for o in MADE[n:] if o.type == "MESH" for v in o.data.vertices)


def pads(kind, at=(0, 0, 0), turn=0.0):
    """The pair: one down with its friction up, one leaning on it to show the plate."""
    def pair():
        thick = PADS[kind][2]; k = PADS[kind][5]; base = .062 if kind == "endurance" else .014
        n = len(MADE); group(lambda: group(pad, kind, rot=(0, 0, math.pi)), at=(.14, .33, 0), rot=(math.radians(-116), 0, 0)); z = lowest(n)
        for o in MADE[n:]: o.matrix_world = Matrix.Translation((0, 0, -z)) @ o.matrix_world
        group(pad, kind, at=(-.12, -.27 * k - .06, base), rot=(0, 0, math.radians(7)))
    group(pair, at=at, rot=(0, 0, turn))
    if kind == "drift" and at == (0, 0, 0): SMOKE.extend([(-.75, .9, .2, .5), (.7, 1.0, .22, .55), (0, 1.1, .25, .6)])


def pads_hero():
    for i, k in enumerate(PADS):
        x = (i - 2.5) * 1.62; pads(k, (x, .07 * abs(i - 2.5) ** 2 - .4 + 1e-6, 0), -.09 * (i - 2.5))
    group(brake, 1.95, steel(), mat("plaincal", (.09, .095, .105), .8, .4), 6, plain=True, at=(-.4, 3.0, 0), rot=(0, 0, .25))


COVER_HEX = {}


def catalogue():
    s = open(os.path.join(ROOT, "src/game/paints.ts")).read()
    out = {}
    for nm in ("PAINTS", "GLOWS", "COVERS"):
        i = s.index("export const " + nm); out[nm] = dict(re.findall(r'id: "([a-z0-9-]+)"[^}]*?hex: (0x[0-9a-f]+)', s[i:s.index("];", i)]))
    return out


# id: (builder, frame width in dm, camera azimuth, elevation, aim height, lens)
PARTS = {
    "engine-i4-16": (lambda: inline(4, crackle("sadu", hexc(0xb3121b))), 9, -34, 20, 1.75),
    "engine-i4-20t": (lambda: inline(4, crackle("bahri", hexc(0x1550a8)), 1), 9, -34, 20, 1.75),
    "engine-f6-25": (lambda: flat6(crackle("nejma", (.32, .33, .35))), 9, -34, 24, 1.65),
    "engine-i6-30tt": (lambda: inline(6, crackle("sahil", hexc(0x1a7a44)), 2), 9.4, -34, 20, 1.75),
    "engine-v8-57": (lambda: vee(crackle("ghazi", hexc(0xe0650a)), "plenum"), 10, -34, 20, 2.1),
    "engine-v8-40fp": (lambda: vee(crackle("saqr", hexc(0xb3121b)), "stacks"), 10, -34, 22, 2.0),
    "turbo-street": (lambda: group(turbo, .95, at=(0, 0, 1.3), rot=(0, 0, math.radians(38))), 8.6, 0, 14, 1.2),
    "turbo": (turbo_kit, 8.4, 0, 14, 1.3),
    "turbo-big": (lambda: group(turbo, 1.36, True, at=(0, 0, 1.86), rot=(0, 0, math.radians(38))), 8.6, 0, 14, 1.75),
    "supercharger": (supercharger, 6.2, -36, 20, 1.25),
    "twin-turbo": (lambda: (group(turbo, .86, at=(-1.35, -.5, 1.2), rot=(0, 0, math.radians(38))), group(turbo, .86, at=(1.35, .2, 1.2), rot=(0, 0, math.radians(38))), tube([(-1.1, .5, 1.9), (-.7, 1.4, 2.5), (.6, 1.9, 2.7), (1.6, 1.3, 2.5), (1.7, .9, 2.0)], .24, alu())), 7.6, 0, 14, 1.35),
    "ecu": (ecu, 8.4, -14, 30, .75),
    "exhaust": (lambda: exhaust("sport"), 5.6, -26, 14, .85), "exhaust-square": (lambda: exhaust("square"), 5.6, -26, 14, .85), "exhaust-race": (lambda: exhaust("race"), 5.6, -34, 14, .9), "exhaust-twin": (lambda: exhaust("twin"), 5.6, -26, 14, .85), "exhaust-ti": (lambda: exhaust("ti"), 5.6, -26, 14, .85),
    "intake-basic": (panel_filter, 5.6, -24, 34, .25), "intake": (cone_filter, 6.8, -30, 16, 1.35),
    "brakes-sport": (lambda: brake(1.75, steel(), red(), 4), 7.6, -30, 9, 1.95), "brakes-race": (lambda: brake(1.95, steel(), mat("ylw", hexc(0xf7c21c), 0, .3, coat=1), 6, False, 16, blue(), 1.15), 7.6, -30, 9, 1.95), "brakes-carbon": (lambda: brake(2.15, mat("ceramic", (.055, .055, .058), .35, .42, bump=.6, scale=9), gold(), 8, True, 0, mat("hatc", (.3, .3, .32), 1, .3), 1.3), 7.6, -30, 9, 1.95),
    **{"pads-" + k: ((lambda k=k: pads(k)), 2.7, -14, 30, .2) for k in PADS},
    "tires-sport": (lambda: tyre_scene("sport"), 11.4, 0, 9, 3.1), "tires-race": (lambda: tyre_scene("race"), 11.4, 0, 9, 3.1), "tires-slick": (lambda: tyre_scene("slick"), 11.4, 0, 9, 3.1), "tires-drift": (lambda: tyre_scene("drift"), 11.4, 0, 9, 3.1),
    "gearbox-close": (gearbox_close, 9.0, -28, 16, 2.4), "gearbox-tall": (final_drive, 9.2, -24, 14, 2.2),
    "diff-open": (lambda: diff("open"), 6.6, 0, 12, 1.75), "diff-spool": (lambda: diff("spool"), 6.6, 0, 12, 1.75), "lsd": (lambda: diff("lsd"), 6.6, 0, 12, 1.75), "diff-clutch": (lambda: diff("clutch"), 6.6, 0, 12, 1.75),
    "coilovers": (lambda: (group(coilover, amber(), at=(-1.0, 0, 0)), group(coilover, amber(), at=(1.0, .7, 0))), 10.4, -10, 9, 2.75), "cage": (cage, 9.4, -38, 16, 1.5), "rack": (rack, 10.2, -10, 14, 1.65),
    "weight": (bucket, 11, -34, 12, 2.6), "nos": (nos_bottle, 11.6, 6, 9, 2.95), "spoiler": (gt_wing, 9.0, -146, 24, 1.55), "gold-rims": (lambda: group(lambda: (tyre(3.2, 2.35, t_sport), wheel(3.2 * .72, 2.35, gold(), 10)), at=(0, 0, 3.2), rot=(0, 0, math.radians(-26))), 11.4, 0, 8, 3.1),
    "stickers": (stickers, 7.6, 0, 44, .3), "sticker-full": (side_graphic, 8.2, 0, 34, .4),
    "sidewall-rwl": (lambda: sidewall("rwl"), 7.2, 0, 6, 5.0, 1), "sidewall-retro": (lambda: sidewall("retro"), 7.2, 0, 6, 5.0, 1), "sidewall-moulded": (lambda: sidewall("moulded"), 7.2, 0, 6, 5.0, 1),
    "lamps-smoked": (lambda: (group(lens_unit, True, at=(-1.5, 0, 0), rot=(0, 0, -.18)), group(lens_unit, True, at=(2.4, 1.6, 0), rot=(0, 0, .1))), 9.0, -14, 12, .95), "lamps-single": (lambda: (group(lens_unit, at=(-1.5, 0, 0), rot=(0, 0, -.18)), group(lens_unit, mesh_only=True, at=(2.6, 1.0, 0), rot=(0, 0, .1))), 9.0, -14, 12, .95), "lamps-round": (lambda: (group(round_lamp, at=(-1.5, 0, 0), rot=(0, 0, -.2)), group(round_lamp, at=(1.9, 1.0, 0), rot=(0, 0, -.1))), 8.4, -14, 8, 1.6), "lamps-laser": (light_bar, 8.8, -22, 12, .8),
    "grille-mesh": (mesh_grille, 8.4, -24, 9, 1.5),
    "film-dyed": (lambda: film("dyed"), 7.2, -14, 12, 1.35), "film-carbon": (lambda: film("carbon"), 7.2, -14, 12, 1.35), "film-mirror": (lambda: film("mirror"), 7.2, -14, 12, 1.35),
    "bulb-halogen": (lambda: bulb("halogen"), 5.6, -24, 12, 1.3), "bulb-xenon": (lambda: bulb("xenon"), 5.6, -24, 14, 1.3), "bulb-led": (lambda: bulb("led"), 6.4, -24, 12, 1.2), "bulb-laser": (lambda: bulb("laser"), 7.6, -24, 12, 1.3),
}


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
    brake(1.82, steel(), blue(), 4, False, 14, black(), plain=True)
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
        if pipes: tube([(x, 0, h * .8), (x + s * .15, -.1, h * 1.1), (x + s * .1, -.5, h * 1.1 + pipes * .3), (x - s * .3, -1.0, h * 1.1 + pipes * .4)], .27, bright(), res=14); open_end(.27, (x - s * .3, -1.0, h * 1.1 + pipes * .4), (-s * .55, -.8, .1), bright()); ring(.27, .33, .14, blue(), (x + s * .12, -.22, h * 1.13), "y")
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
        for r0, r1, z, m in ((.3, .4, -.64, bright()), (.0, .31, -.628, soot)): o = ring(r0, r1, .05, m, (0, 0, 0), "y", seg=64) if r0 else cyl(r1, .03, m, (0, 0, 0), "y"); o.matrix_world = Matrix.Translation((x, z, 1.05)) @ Matrix.Diagonal((1, 1, 1.35, 1)) @ o.matrix_world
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
    def w(): wheel(2.42, 2.3, mat("machined", (.78, .79, .81), 1, .16), 10, bright(), disc=False)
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
    "brake-lines": (brake_lines, 3.7, -16, 34, .2), "brake-ducts": (brake_ducts, 7.4, -10, 14, 1.1), "brake-discs": (discs_pair, 7.6, -22, 9, 1.9),
    "brakes-street": (lambda: brake(1.5, steel(), mat("greycal", (.3, .31, .33), .8, .45), 2, False, 0, dark_steel(), .72, True), 7.6, -30, 9, 1.95), "brakes-track": (track_kit, 7.6, -30, 9, 1.95),
    "tires-touring": (lambda: bare_tyre(3.2, 2.05, t_touring, .36), 11.4, 0, 9, 3.1), "tires-rain": (lambda: bare_tyre(3.2, 2.25, t_rain, .33, True), 11.4, 0, 9, 3.1), "tires-wide": (lambda: bare_tyre(3.3, 2.95, t_wide, .24), 11.9, 0, 9, 3.2), "tires-semi": (lambda: bare_tyre(3.25, 2.65, t_semi, .28), 11.4, 0, 9, 3.1),
    "cooler-side": (lambda: cooler(2.3, 2.0, .9, 0, .17), 5.4, -28, 14, 1.1), "cooler-front": (lambda: cooler(6.0, 3.0, .76, 1.0, .12), 9.0, -20, 14, 1.8), "cooler-water": (water_cooler, 5.4, -26, 22, .7),
    "fuel-pump": (fuel_pump, 2.7, -22, 26, .2), "flywheel": (flywheel, 5.2, -6, 12, 1.4), "headers": (headers, 5.8, -24, 20, 1.1), "injectors": (injectors, 4.8, -18, 12, .9), "turbo-bearing": (bearing_kit, 2.6, -8, 22, .3), "head-port": (head_port, 6.2, -26, 14, 1.2), "pistons": (pistons, 4.6, -8, 16, .9),
    "cam-street": (lambda: cams(False), 6.4, -34, 24, .5), "cam-race": (lambda: cams(True), 6.4, -34, 24, .5),
    "exhaust-oval": (oval_exhaust, 5.6, -26, 14, .85), "exhaust-screamer": (screamer, 4.8, 24, 16, .7),
    "gearbox-long": (long_drive, 4.7, -24, 16, 1.0), "gearbox-street": (lambda: gear_case(False), 8.4, -30, 16, 1.8), "gearbox-seq": (lambda: gear_case(True), 9.0, -30, 14, 2.1), "diff-helical": (helical_diff, 3.8, 0, 14, 1.0),
    "strut-brace": (strut_brace, 12.6, -12, 24, .7), "bushes": (bushes, 2.3, -10, 26, .2), "wheel-small": (small_wheel, 6.2, 0, 6, 1.6), "arb-front": (lambda: roll_bar(9.4, .15, blue(), 2.2, .3), 12.4, -16, 18, 1.1), "arb-rear": (lambda: roll_bar(8.9, .1, red(), 1.1, .0), 12.4, -16, 18, 1.1), "springs": (springs, 6.2, -8, 12, 1.1),
    "aero-canards": (canards, 7.6, -14, 42, .9), "aero-skirts": (skirts, 20, -20, 34, .5), "aero-splitter": (splitter, 20.5, -16, 22, 1.0), "aero-diffuser": (diffuser, 16, -18, 10, 1.0), "aero-floor": (flat_floor, 33, -14, 12, 6),
    "light-battery": (battery, 6.6, -10, 16, .9), "light-seats": (cloth_seat, 11, -34, 12, 2.6), "light-glass": (thin_glass, 11.4, -14, 10, 2.1), "light-strip": (cabin_pile, 20, -12, 18, 2.2), "light-wheels": (bare_wheel, 9.2, 0, 8, 2.4),
    "nos-long": (lambda: nosb(6.4, .9), 14, 6, 9, 3.4), "nos-shot": (nos_shot, 8.6, 6, 12, 1.9), "nos-twin": (nos_twin, 13.6, 10, 9, 3.6), "nos-heater": (lambda: nosb(5.0, .95, False, True), 11.2, 6, 9, 2.8),
    **{"rims-" + k: ((lambda k=k: rims(k)), 11.4, 0, 8, 3.1) for k in ("steel", "silver", "bronze", "black", "white", "red")},
}


# ------------------------------------------------------------------ the studio
def area(name, at, to, sx, sy, power, color, glossy=True):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y, d.energy, d.color = sx, sy, power, color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_glossy = glossy
    return o


def settings(path):
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .04; cy.adaptive_min_samples = 12
    cy.max_bounces = 6; cy.diffuse_bounces = 1; cy.glossy_bounces = 3; cy.transmission_bounces = 5; cy.transparent_max_bounces = 10; cy.caustics_reflective = cy.caustics_refractive = False; cy.sample_clamp_indirect = 6
    cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"; cy.use_light_tree = True
    v = sc.view_settings; v.view_transform = "ACES 1.3"; v.look = "None"; v.exposure = .85; v.gamma = 1
    r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100; r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGB"; r.filepath = path


def studio(rig):
    """Everything here is for a 6.4 dm frame; `rig`, the frame's real width over that, scales the lot."""
    g = lambda *p: tuple(x * rig for x in p); P = rig * rig
    fl, nt, b = node_mat("floor"); b.inputs["Base Color"].default_value = (.007, .0085, .012, 1); b.inputs["Roughness"].default_value = .2; b.inputs["Specular IOR Level"].default_value = .55
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); gr = nt.nodes.new("ShaderNodeTexGradient"); cr = nt.nodes.new("ShaderNodeValToRGB"); gr.gradient_type = "SPHERICAL"
    mp.inputs["Location"].default_value = (0, -1.3 / 1.0, 0); mp.inputs["Scale"].default_value = (.075 / rig, .1 / rig, 1); cr.color_ramp.elements[0].color = (0, 0, 0, 1); cr.color_ramp.elements[1].color = (.012, .02, .04, 1); cr.color_ramp.interpolation = "EASE"
    nt.links.new(tc.outputs["Object"], mp.inputs[0]); nt.links.new(mp.outputs[0], gr.inputs[0]); nt.links.new(gr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1
    bpy.ops.mesh.primitive_plane_add(size=120 * rig, location=(0, 0, 0)); f = bpy.context.active_object; f.data.materials.append(fl); f.name = "Floor"
    wall = bpy.data.materials.new("wall"); wall.use_nodes = True; nt = wall.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission"); tc = nt.nodes.new("ShaderNodeTexCoord"); gr = nt.nodes.new("ShaderNodeTexGradient"); mp = nt.nodes.new("ShaderNodeMapping"); cr = nt.nodes.new("ShaderNodeValToRGB")
    gr.gradient_type = "SPHERICAL"; mp.inputs["Location"].default_value = (0, .28, 0); mp.inputs["Scale"].default_value = (2.4, 2.9, 1); cr.color_ramp.interpolation = "EASE"; cr.color_ramp.elements[0].color = (.0025, .0032, .005, 1); cr.color_ramp.elements[1].color = (.016, .027, .055, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs[0]); nt.links.new(mp.outputs[0], gr.inputs[0]); nt.links.new(gr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1); w = bpy.context.active_object; w.scale = g(34, 20, 1); w.data.materials.append(wall); w.name = "Wall"
    t = (0, 0, 1.2 * rig)
    lights = [area("Key", g(-4.6, -5.0, 7.2), t, 5 * rig, 3.2 * rig, 620 * P, (1, .97, .93)), area("Top", g(0, 1.2, 7.5), t, 8 * rig, 1.6 * rig, 330 * P, (.9, .95, 1)), area("Amber", g(6.2, 2.6, 2.6), t, 1.3 * rig, 5 * rig, 330 * P, (1, .5, .13)), area("Blue", g(-6.4, 3.4, 2.8), t, 1.3 * rig, 5 * rig, 300 * P, (.22, .5, 1)), area("Front", g(3.4, -8.5, 2.6), t, 6.5 * rig, 3.2 * rig, 300 * P, (.95, .97, 1))]
    w2 = bpy.data.worlds.new("w"); sc.world = w2; w2.use_nodes = True; bg = next(n for n in w2.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (.02, .025, .035, 1); bg.inputs[1].default_value = 1
    return w, lights


def shoot(cid, build, width, az, el, aim, path, exr=False, centre=True, focus=None):
    global sc
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; MATS.clear(); MADE.clear(); SMOKE.clear()
    settings(path); rig = width / 6.4; wall, lights = studio(rig); build()
    a, e = math.radians(az), math.radians(el); lens = 70.0; D = width * lens / 36
    bpy.context.view_layer.update(); P = np.array([tuple(q.matrix_world @ Vector(k)) for q in MADE for k in q.bound_box]); mid = (P.min(0) + P.max(0)) / 2
    c = bpy.data.cameras.new("c"); c.lens = lens; c.clip_end = 500; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); t = Vector((mid[0], mid[1], (aim + mid[2]) / 2)); D += max(0, float(((P - np.array(t)) @ np.array(d)).max()) - width * .25) * .5; o.location = t + d * D; o.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    back = Matrix.Rotation(a, 4, "Z")
    for l in lights:
        l.matrix_world = back @ l.matrix_world
    back = Matrix.Translation((mid[0], mid[1], 0)) @ back
    bpy.context.view_layer.update(); pts = []
    for q in MADE:
        if q.type == "MESH":
            v = np.empty(len(q.data.vertices) * 3, np.float32); q.data.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
        else: v = np.array([tuple(k) for k in q.bound_box])
        N = np.array(q.matrix_world); pts.append(v @ N[:3, :3].T + N[:3, 3])
    V = np.array(o.matrix_world.inverted()); Q = np.concatenate(pts) @ V[:3, :3].T + V[:3, 3]; Q = np.stack([Q[:, 0] / -Q[:, 2], Q[:, 1] / -Q[:, 2]], 1) * lens / 36      # in frame widths from the middle
    lo, hi = Q.min(0), Q.max(0); full = hi - lo; high = H / W
    if centre: c.shift_x, c.shift_y = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2 + .012
    print(f"[mods]   {cid} fills {full[0]:.2f} of the width, {full[1] / high:.2f} of the height" + ("  CUT" if centre and (full[0] > .95 or full[1] / high > .93) else "  SMALL" if centre and full[0] < .6 and full[1] / high < .6 else ""), flush=True)
    bpy.data.objects["Floor"].matrix_world = back
    wall.matrix_world = back @ Matrix.Translation((0, 13 * rig, 2.2 * rig)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((34 * rig, 20 * rig, 1, 1))
    for x, y, z, r in SMOKE:
        smoke(x, y, z, r)
    if focus: c.dof.use_dof = True; c.dof.focus_distance = (o.location - Vector(focus)).length; c.dof.aperture_fstop = .55
    if exr: raw(path)
    bpy.ops.render.render(write_still=True)


def smoke(x, y, z, r):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z)); o = bpy.context.active_object; m = bpy.data.materials.new("smoke"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); v = nt.nodes.new("ShaderNodeVolumePrincipled"); no = nt.nodes.new("ShaderNodeTexNoise"); mr = nt.nodes.new("ShaderNodeMapRange"); tc = nt.nodes.new("ShaderNodeTexCoord"); gr = nt.nodes.new("ShaderNodeTexGradient"); mu = nt.nodes.new("ShaderNodeMath"); sc2 = nt.nodes.new("ShaderNodeMapping")
    gr.gradient_type = "SPHERICAL"; sc2.inputs["Scale"].default_value = (1 / r,) * 3; no.inputs["Scale"].default_value = 1.5 / r; no.inputs["Detail"].default_value = 5; mr.inputs[1].default_value = .42; mr.inputs[2].default_value = .68; mr.inputs[4].default_value = 1.4 / r; mu.operation = "MULTIPLY"; v.inputs["Color"].default_value = (.9, .92, .95, 1)
    nt.links.new(tc.outputs["Object"], sc2.inputs[0]); nt.links.new(sc2.outputs[0], gr.inputs[0]); nt.links.new(tc.outputs["Object"], no.inputs[0]); nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], mu.inputs[0]); nt.links.new(gr.outputs[0], mu.inputs[1]); nt.links.new(mu.outputs[0], v.inputs["Density"]); nt.links.new(v.outputs[0], out.inputs["Volume"]); o.data.materials.append(m)


def finish(png, webp):
    """The picture's edges fade out, so on the shop's card it has no box round it."""
    from PIL import Image
    im = Image.open(png).convert("RGB"); w, h = im.size
    f = lambda n, k: np.clip(np.minimum(np.arange(n) + .5, n - np.arange(n) - .5) / (n * k), 0, 1)
    a = np.minimum.outer(f(h, .13), f(w, .12)); a = a * a * (3 - 2 * a); im.putalpha(Image.fromarray((a * 255).astype("uint8"))); im.save(webp, quality=80, method=6)


def main_parts():
    items = MORE if args.set == "more" else {**PARTS, **MORE} if args.only else PARTS
    only = [x for x in args.only.split(",") if x]
    for cid, (build, width, az, el, aim, *flag) in items.items():
        if only and cid not in only: continue
        png = os.path.join(args.out, cid + ".png")
        if os.path.exists(png) and not args.force: continue
        t = time.time()
        try:
            shoot(cid, build, width, az, el, aim, png, centre=not flag)
        except Exception as ex:
            import traceback; traceback.print_exc(); print(f"[mods] FAIL {cid}: {ex}", flush=True); continue
        if not args.big: finish(png, png[:-4] + ".webp")
        print(f"[mods] {cid} {time.time() - t:.0f} s", flush=True)


# ------------------------------------------------------------------ families that differ only in a colour
#
# A paint's answer to light is its clear coat plus its colour times what the base gives back, and an
# underglow is the dark street plus its colour times one lamp. Both are sums, so each family is two
# renders in linear light, one with the colour at 0 and one at 1, and every shade is mixed from them:
# 45 paints, 20 glows and 26 cam covers for the price of six pictures, and all from the same spot.
def raw(path):
    r = sc.render; r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_mode = "RGB"; r.image_settings.color_depth = "32"; r.filepath = path


def read(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"; a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], -1)[..., :3].copy(); bpy.data.images.remove(im)
    return a


def develop(a, png, exposure):
    h, w = a.shape[:2]; im = bpy.data.images.new("dev", w, h, float_buffer=True); im.colorspace_settings.name = "Linear Rec.709"; im.pixels.foreach_set(np.dstack([a, np.ones((h, w), np.float32)]).astype(np.float32).ravel()); im.update()
    v = bpy.context.scene.view_settings; v.view_transform = "ACES 1.3"; v.look = "None"; v.exposure = exposure; v.gamma = 1
    q = bpy.context.scene.render.image_settings; q.file_format = "PNG"; q.color_mode = "RGB"; q.color_depth = "8"; im.save_render(png, scene=bpy.context.scene); bpy.data.images.remove(im)


def mixed(name, exposure, shades):
    k, w = read(f"{args.out}/raw-{name}-0.exr"), read(f"{args.out}/raw-{name}-1.exr"); d = np.maximum(w - k, 0)
    for cid, c in shades:
        png = f"{args.out}/{cid}.png"; develop(k + d * np.array(c, np.float32), png, exposure)
        if not args.big: finish(png, png[:-4] + ".webp")
        print(f"[mods] {cid} mixed", flush=True)


def main_pads_hero():
    global W, H, SPP
    W, H, SPP = (960, 540, 24) if args.preview else (2560, 1440, 96); f = f"{args.out}/pads-hero.png"
    shoot("pads-hero", pads_hero, 10.6, 0, 17, .5, f, focus=(0, -.4, .2)); from PIL import Image; Image.open(f).convert("RGB").save(f[:-3] + "jpg", quality=94, subsampling=0); print("[mods] pads-hero", flush=True)


def main_covers():
    cov = catalogue()["COVERS"]; one = lambda c, k: (lambda: cover_engine(c, (k,) * 3))
    for name, c in (("cov", "cover-blue"), ("covw", "cover-red")):
        for k in (0, 1):
            f = f"{args.out}/raw-{name}-{k}.exr"
            if not os.path.exists(f) or args.force:
                shoot(c, one(c, float(k)), 7.4, -30, 30, .85, f, exr=True); print(f"[mods] raw {name} {k}", flush=True)
    for c in ("cover-none", "cover-alloy"):
        png = f"{args.out}/{c}.png"
        if not os.path.exists(png) or args.force:
            shoot(c, one(c, .1), 7.4, -30, 30, .85, png); finish(png, png[:-4] + ".webp"); print(f"[mods] {c}", flush=True)
    wr = ("cover-red", "cover-black")
    mixed("cov", .85, [(c, hexc(h)) for c, h in cov.items() if c not in (*wr, "cover-alloy")]); mixed("covw", .85, [(c, hexc(cov[c])) for c in wr])


# ------------------------------------------------------------------ the car
def main_car():
    """The Zeta 300 GTR as render_flagship.py leaves it, --keep-blend."""
    global sc
    only = [x for x in args.only.split(",") if x]; cat = catalogue()
    def load(w=W, h=H, spp=None):
        global sc
        bpy.ops.wm.open_mainfile(filepath=args.car_scene); sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100; sc.render.use_border = False; sc.cycles.samples = spp or SPP; sc.cycles.adaptive_threshold = .04
        return sc.view_settings.exposure
    def paint(c, rough=None, coat=None, coat_rough=None, metal=None):
        m = bpy.data.materials["hero-paint"]; nt = m.node_tree; mx = next(n for n in nt.nodes if n.type == "MIX"); b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); mean = sum(c) / 3
        mx.inputs[6].default_value = (*c, 1); mx.inputs[7].default_value = (*(max(0, (x + (x - mean) * .35) * .45) for x in c), 1)
        for k, v in (("Roughness", rough), ("Coat Weight", coat), ("Coat Roughness", coat_rough), ("Metallic", metal)):
            if v is not None:
                for l in list(b.inputs[k].links): nt.links.remove(l)
                b.inputs[k].default_value = v
        return m, nt, b
    def look(at, to, lens):
        c = sc.camera; c.location = at; c.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); c.data.lens = lens; c.data.dof.use_dof = False
    CAM = dict(paint=((5.4, -9.2, 1.75), (.28, -.95, .56), 118), full=((6.4, -9.0, 1.7), (0, -.05, .55), 72), high=((4.6, -8.2, 5.4), (.1, -.15, .62), 74), mirror=((4.2, -5.6, 1.6), (.72, -.62, .86), 150))
    def out(name, exp, exr=False):
        path = f"{args.out}/{name}." + ("exr" if exr else "png"); t = time.time()
        if exr: raw(path)
        else: sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGB"; sc.render.filepath = path
        bpy.ops.render.render(write_still=True); print(f"[mods] {name} {time.time() - t:.0f} s", flush=True)
        if not exr and not args.big: finish(path, path[:-4] + ".webp")
    want = lambda k: not only or k in only
    todo = lambda n: args.force or not os.path.exists(f"{args.out}/{n}")
    exp = load()
    if want("paint"):
        for k in (0, 1):
            if todo(f"raw-paint-{k}.exr"): load(); look(*CAM["paint"]); paint((float(k),) * 3); out(f"raw-paint-{k}", exp, True)
        fac = next(n for n in (load(), bpy.data.materials["hero-paint"])[1].node_tree.nodes if n.type == "MIX").inputs[6].default_value[:3]
        mixed("paint", exp + .15, [(c, tuple(fac) if c == "paint-white" else hexc(h)) for c, h in cat["PAINTS"].items()])
    if want("finish"):
        red = hexc(0xc1121f)
        for c, a in (("finish-gloss", {}), ("finish-highgloss", dict(rough=.16, coat=1, coat_rough=0, metal=.85)), ("finish-satin", dict(rough=.42, coat=.35, coat_rough=.4)), ("finish-matte", dict(rough=.85, coat=0, metal=.0))):
            if todo(c + ".png"): load(); look(*CAM["paint"]); paint(red, **a); out(c, exp)
    if want("trim"):
        for c in ("trim-gloss", "pack-gloss"):
            if todo(c + ".png"):
                load(); look(*CAM["mirror" if c == "trim-gloss" else "full"]); paint(hexc(0xd9dde2) if c == "trim-gloss" else hexc(0x1e7fd4), **({} if c == "trim-gloss" else dict(rough=.16, coat_rough=0)))
                for n in ("hero-trim", "hero-seal"):
                    b = next(x for x in bpy.data.materials[n].node_tree.nodes if x.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (.004, .004, .005, 1); b.inputs["Roughness"].default_value = .05; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = 0; b.inputs["Specular IOR Level"].default_value = .7
                out(c, exp)
    if want("carbon"):
        for c in ("carbon-none", "carbon-panels", "carbon-full"):
            if not todo(c + ".png"): continue
            load(); look(*CAM["high"]); m, nt, b = paint(hexc(0xb9bfc7))
            if c != "carbon-none": weave(nt, b, c == "carbon-full")
            for o in sc.objects:      # the roof is a part of its own: painted steel, or the full package's weave
                for slot in (o.material_slots if o.type == "MESH" else ()):
                    if slot.material and slot.material.name == "hero-tyre": slot.material = bpy.data.materials["hero-carbon"] if c == "carbon-full" else m
            out(c, exp)
    if want("glow"):
        for k in (0, 1):
            if todo(f"raw-glow-{k}.exr"):
                load(); look(*CAM["full"]); paint(hexc(0x1a1b1f))
                for o in sc.objects:
                    if o.type == "LIGHT" and o.name not in ("cabin-light",): o.data.energy *= .0 if k == 2 else .22
                if k:
                    for x, y, sx, sy in ((0, 0, 1.5, 3.9),):
                        d = bpy.data.lights.new("Under", "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y, d.energy = sx, sy, 260; o = bpy.data.objects.new("Under", d); sc.collection.objects.link(o); o.location = (x, y, .16)
                    for (a, b2) in (((-.93, -1.05, .13), (-.93, 1.0, .13)), ((.93, -1.05, .13), (.93, 1.0, .13)), ((-.6, -2.05, .13), (.6, -2.05, .13)), ((-.6, 2.0, .15), (.6, 2.0, .15))):
                        MATS.clear(); tube([a, b2], .012, glow("neon", (1, 1, 1), 26), smooth=False)
                out(f"raw-glow-{k}", exp, True)
        mixed("glow", exp + .1, [(c, hexc(h)) for c, h in cat["GLOWS"].items()]); k = read(f"{args.out}/raw-glow-0.exr"); develop(k, f"{args.out}/glow-none.png", exp + .1); finish(f"{args.out}/glow-none.png", f"{args.out}/glow-none.webp")


def weave(nt, b, full):
    """Carbon where the panels are, painted steel everywhere else: a mask in the body's own metres, so its edges are clean."""
    N = nt.nodes; L = nt.links
    def math_(op, a, c=None):
        n = N.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    g = N.new("ShaderNodeNewGeometry"); sp = N.new("ShaderNodeSeparateXYZ"); L.new(g.outputs["Position"], sp.inputs[0]); x, y, z = math_("ABSOLUTE", sp.outputs[0]), sp.outputs[1], sp.outputs[2]
    nz = N.new("ShaderNodeSeparateXYZ"); L.new(g.outputs["Normal"], nz.inputs[0]); up = math_("GREATER_THAN", nz.outputs[2], .35)
    def patch(x1, y0, y1, zmin, slope=0.0, need_up=True):
        m = math_("LESS_THAN", x, math_("ADD", math_("MULTIPLY", y, slope), x1)); m = math_("MULTIPLY", m, math_("GREATER_THAN", y, y0)); m = math_("MULTIPLY", m, math_("LESS_THAN", y, y1)); m = math_("MULTIPLY", m, math_("GREATER_THAN", z, zmin))
        return math_("MULTIPLY", m, up) if need_up else m
    masks = [patch(.78, -1.95, -.78, .6, .06), patch(.72, 1.55, 2.4, .7)]
    if full:
        masks += [patch(.62, -.3, .95, 1.12), math_("MULTIPLY", math_("LESS_THAN", z, .2), 1.0)]
    m = masks[0]
    for q in masks[1:]: m = math_("MAXIMUM", m, q)
    ck = N.new("ShaderNodeTexChecker"); mp = N.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (.4, .35, .785); ck.inputs["Scale"].default_value = 70; ck.inputs["Color1"].default_value = (.010, .011, .013, 1); ck.inputs["Color2"].default_value = (.06, .064, .07, 1); L.new(g.outputs["Position"], mp.inputs[0]); L.new(mp.outputs[0], ck.inputs["Vector"])
    c = N.new("ShaderNodeBsdfPrincipled"); L.new(ck.outputs[0], c.inputs["Base Color"]); c.inputs["Metallic"].default_value = .4; c.inputs["Roughness"].default_value = .36; c.inputs["Coat Weight"].default_value = 1; c.inputs["Coat Roughness"].default_value = .03
    link_ = b.outputs[0].links[0]; to = link_.to_socket; L.remove(link_); ms = N.new("ShaderNodeMixShader"); L.new(m, ms.inputs[0]); L.new(b.outputs[0], ms.inputs[1]); L.new(c.outputs[0], ms.inputs[2]); L.new(ms.outputs[0], to)


if __name__ == "__main__":
    {"pads-hero": main_pads_hero, "parts": main_parts, "covers": main_covers, "car": main_car}[args.group]()
    print("[mods] end", flush=True)
