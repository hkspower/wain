"""The game's road signs on a night stretch of the Gulf Road, rendered in Blender.

    node tools/shots/sign-faces.mjs press/renders/signs/faces
    python3.13 tools/blender/render_signs.py [--faces press/renders/signs/faces]
        [--out press/renders/signs] [--views line,close] [--preview]

"line" is the road: the Sharq gantry over it (its board is 10 x 3.1 m, hung at 5.4 m), and past it and beside it the
kilometre marker, the 100 roundel, the Sharq Circle board and Love Street, each at the size and height the game builds
it (src/game/world.ts). "close" is the gantry's board on its own. The faces are the game's own painters' work. The game
stands its signs on plain cylinders; the truss, the clamps, the base plates and the bolts are this picture's.

Travel is +Y, the faces look to -Y, the road is z = 0 and 14 m wide.
"""
import argparse, math, os, random, sys
import bpy
import numpy as np
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", default="", help="not used any more: the signs are built here (kept so old command lines still run)")
ap.add_argument("--faces", default="press/renders/signs/faces")
ap.add_argument("--out", default="press/renders/signs")
ap.add_argument("--views", default="line,close")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--exposure", type=float, default=0.5)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rnd = random.Random(7)


# ------------------------------------------------------------------ materials
def mat(name, color, rough=0.5, metal=0.0, emit=0.0, emit_color=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*(emit_color or color), 1); b.inputs["Emission Strength"].default_value = emit
    return m


def noise(m, scale, lo, hi, socket="Roughness", detail=6.0, coord="Object"):
    """A soft variation on one input, so nothing is one flat number."""
    t = m.node_tree; b = t.nodes["Principled BSDF"]
    c = t.nodes.new("ShaderNodeTexCoord"); n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail
    r = t.nodes.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = 0.35; r.inputs["From Max"].default_value = 0.65; r.inputs["To Min"].default_value = lo; r.inputs["To Max"].default_value = hi
    t.links.new(c.outputs[coord], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], r.inputs["Value"]); t.links.new(r.outputs["Result"], b.inputs[socket])
    return n


GALV = mat("galvanised", (0.33, 0.35, 0.37), 0.42, 0.85); noise(GALV, 9.0, 0.30, 0.55)
STEEL = mat("bolts", (0.42, 0.43, 0.45), 0.3, 1.0)
BACK = mat("panel", (0.38, 0.40, 0.42), 0.38, 0.9)
CONCRETE = mat("concrete", (0.23, 0.22, 0.21), 0.85); noise(CONCRETE, 4.0, 0.7, 0.95)
WHITE = mat("road-white", (0.62, 0.63, 0.62), 0.55)
SAND = mat("verge", (0.16, 0.125, 0.085), 0.95)


def face(name, strength):
    """A sheeted face: its own picture as colour, and as the light it sends back to the headlamps."""
    m = mat(f"face-{name}", (1, 1, 1), 0.62); t = m.node_tree; b = t.nodes["Principled BSDF"]
    i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(os.path.abspath(os.path.join(args.faces, f"{name}.png"))); i.extension = "EXTEND"
    t.links.new(i.outputs["Color"], b.inputs["Base Color"]); t.links.new(i.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = strength
    b.inputs["Specular IOR Level"].default_value = 0.25      # beaded sheeting: it sends light back, it does not mirror the street
    return m


# ------------------------------------------------------------------ geometry
def add(name, v, f, m, loc=(0, 0, 0), smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.location = loc
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return o


def box(name, c, s, m, bevel=0.0):
    x, y, z = (q / 2 for q in s)
    v = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    o = add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, c)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2
    return o


def tube(name, a, b, r0, m, r1=None, n=20, caps=True):
    a, b = Vector(a), Vector(b); d = (b - a); q = d.to_track_quat("Z", "Y"); r1 = r0 if r1 is None else r1
    v, f = [], []
    for k, (p, r) in enumerate(((a, r0), (b, r1))):
        v += [p + q @ Vector((math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, 0)) for i in range(n)]
    f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if caps: f += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    o = add(name, v, f, m)
    o.data.polygons.foreach_set("use_smooth", [i < n for i in range(len(o.data.polygons))])
    return o


def panel(name, x, y, z, w, h, m, thick=0.035):
    """The face on the front of an aluminium panel, and the panel's own edge showing round it."""
    box(f"{name}-panel", (x, y + thick / 2 + 0.002, z), (w + 0.03, thick, h + 0.03), BACK, 0.006)
    o = add(f"{name}-face", [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], m, (x, y - 0.001, z))
    uv = o.data.uv_layers.new(name="UVMap")
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[i].uv = c
    return o


def bolts(points, r=0.022, depth=0.02):
    for x, y, z in points: tube("bolt", (x, y, z), (x, y - depth, z), r, STEEL, n=6)


def base_plate(x, y, size=0.75):
    box("plinth", (x, y, 0.09), (size + 0.35, size + 0.35, 0.18), CONCRETE, 0.02); box("plate", (x, y, 0.2), (size, size, 0.035), GALV, 0.004)
    for sx in (-1, 1):
        for sy in (-1, 1): tube("anchor", (x + sx * size * 0.4, y + sy * size * 0.4, 0.2), (x + sx * size * 0.4, y + sy * size * 0.4, 0.29), 0.028, STEEL, n=6)


# --- the gantry at y = 0: posts at 8.2 m either side, beam at 7.3 m, board 10 x 3.1 at 5.4 (GANTRY, world.ts)
POST, BEAM_Z, HALF = 8.2, 7.3, 8.5
for s in (-1, 1):
    tube("gantry-post", (s * POST, 0.35, 0.2), (s * POST, 0.35, 8.0), 0.3, GALV, 0.25, n=36); base_plate(s * POST, 0.35, 1.0)
    tube("post-cap", (s * POST, 0.35, 8.0), (s * POST, 0.35, 8.06), 0.27, GALV, n=36)
    for z in (BEAM_Z - 0.42, BEAM_Z + 0.42): tube("collar", (s * POST, 0.35, z - 0.07), (s * POST, 0.35, z + 0.07), 0.315, GALV, n=36)
D, H2 = 0.42, 0.42          # the truss: half its depth and half its height
for dy in (-D, D):
    for dz in (-H2, H2): tube("chord", (-HALF, 0.35 + dy, BEAM_Z + dz), (HALF, 0.35 + dy, BEAM_Z + dz), 0.062, GALV)
bays = 16
for i in range(bays + 1):
    x = -HALF + i * 2 * HALF / bays
    for dy in (-D, D): tube("strut", (x, 0.35 + dy, BEAM_Z - H2), (x, 0.35 + dy, BEAM_Z + H2), 0.032, GALV, n=12)
    for dz in (-H2, H2): tube("tie", (x, 0.35 - D, BEAM_Z + dz), (x, 0.35 + D, BEAM_Z + dz), 0.028, GALV, n=12)
    if i < bays:
        x2 = x + 2 * HALF / bays; up = i % 2 == 0
        for dy in (-D, D): tube("lace", (x, 0.35 + dy, BEAM_Z + (-H2 if up else H2)), (x2, 0.35 + dy, BEAM_Z + (H2 if up else -H2)), 0.03, GALV, n=12)
        tube("plan-lace", (x, 0.35 - D, BEAM_Z - H2), (x2, 0.35 + D, BEAM_Z - H2), 0.024, GALV, n=12)
BY = -0.28                  # the board's face, in front of the truss
panel("gantry", 0, BY, 5.4, 10, 3.1, face("gantry", 0.62))
for x in (-4.2, -2.1, 0, 2.1, 4.2):          # the hangers behind it, from the bottom of the board up to the top chord
    box("hanger", (x, BY + 0.12, 5.95), (0.09, 0.14, 4.0), GALV, 0.004)
    for dz in (-H2, H2):
        box("clamp", (x, 0.35 - D - 0.03, BEAM_Z + dz), (0.17, 0.2, 0.18), GALV, 0.01); bolts([(x + o, 0.35 - D - 0.13, BEAM_Z + dz) for o in (-0.055, 0.055)], 0.016)
for z in (4.25, 5.4, 6.55): box("rail", (0, BY + 0.055, z), (9.9, 0.04, 0.07), GALV)
bolts([(x, BY - 0.001, z) for x in (-4.9, 4.9) for z in (3.95, 5.4, 6.85)], 0.014, 0.008)


def roadside(name, x, y, z, w, h, strength, post_r, top, round_=False, posts=(0.0,)):
    m = face(name, strength)
    for dx in posts:
        tube(f"{name}-post", (x + dx, y + 0.13, 0.05), (x + dx, y + 0.13, top), post_r, GALV, post_r * 0.9, n=24); base_plate(x + dx, y + 0.13, 0.42 if post_r < 0.1 else 0.55)
        tube(f"{name}-cap", (x + dx, y + 0.13, top), (x + dx, y + 0.13, top + 0.03), post_r * 0.95, GALV, n=24)
        for zz in ((z - h * 0.3, z + h * 0.3)):
            tube(f"{name}-band", (x + dx, y + 0.13, zz - 0.03), (x + dx, y + 0.13, zz + 0.03), post_r * 1.16, STEEL, n=24); box(f"{name}-rail", (x, y + 0.045, zz), (w * 0.86, 0.03, 0.05), GALV)
    if round_:
        n = 96; v = [(math.cos(i / n * math.tau) * w / 2, 0, math.sin(i / n * math.tau) * w / 2) for i in range(n)]
        o = add(f"{name}-face", v, [tuple(range(n))], m, (x, y - 0.001, z)); uv = o.data.uv_layers.new(name="UVMap")
        for i in range(n): uv.data[i].uv = (0.5 + math.cos(i / n * math.tau) / 2, 0.5 + math.sin(i / n * math.tau) / 2)
        tube(f"{name}-panel", (x, y + 0.003, z), (x, y + 0.03, z), w / 2 + 0.008, BACK, n=96)
    else: panel(name, x, y, z, w, h, m)


roadside("km", 8.62, -1.7, 2.2, 1.05, 1.3, 0.50, 0.08, 2.95)
roadside("speed", 8.75, 5.2, 2.35, 0.95, 0.95, 0.42, 0.055, 2.95, round_=True)
roadside("circle", -8.75, 6.5, 3.2, 1.9, 2.5, 0.60, 0.11, 4.6)
roadside("love", 10.9, 17.5, 4.2, 5.0, 1.56, 0.78, 0.12, 5.1, posts=(-1.5, 1.5))

# --- the road: damp asphalt, the game's four 3.5 m lanes
AS = mat("asphalt", (0.021, 0.022, 0.025), 0.4); t = AS.node_tree; b = t.nodes["Principled BSDF"]
noise(AS, 0.55, 0.13, 0.46, detail=8.0); c = t.nodes.new("ShaderNodeTexCoord"); n1 = t.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 110; n1.inputs["Detail"].default_value = 3
bp = t.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.16; bp.inputs["Distance"].default_value = 0.006
t.links.new(c.outputs["Object"], n1.inputs["Vector"]); t.links.new(n1.outputs["Fac"], bp.inputs["Height"]); t.links.new(bp.outputs["Normal"], b.inputs["Normal"])
add("road", [(-7.35, -30, 0), (7.35, -30, 0), (7.35, 420, 0), (-7.35, 420, 0)], [(0, 1, 2, 3)], AS)
add("ground", [(-600, -30, -0.03), (600, -30, -0.03), (600, 900, -0.03), (-600, 900, -0.03)], [(0, 1, 2, 3)], SAND)
for x in (-6.85, 6.85): add("edge-line", [(x - 0.075, -30, 0.004), (x + 0.075, -30, 0.004), (x + 0.075, 420, 0.004), (x - 0.075, 420, 0.004)], [(0, 1, 2, 3)], WHITE)
for x in (-3.5, 0, 3.5):
    for k in range(-3, 45): y = k * 9 - 1.5; add("dash", [(x - 0.075, y, 0.004), (x + 0.075, y, 0.004), (x + 0.075, y + 3, 0.004), (x - 0.075, y + 3, 0.004)], [(0, 1, 2, 3)], WHITE)
for s in (-1, 1):
    box("kerb", (s * 7.48, 195, 0.07), (0.26, 450, 0.16), CONCRETE, 0.03); box("footway", (s * 9.4, 195, 0.045), (3.5, 450, 0.12), CONCRETE)
    prof = [(0, 0.45), (0.05, 0.49), (0.05, 0.55), (0.0, 0.59), (0.0, 0.63), (0.05, 0.67), (0.05, 0.73), (0, 0.77)]      # the guard rail
    v = [(s * (7.86 - px), y, pz) for y in (-30, 420) for px, pz in prof]; k = len(prof); add("rail", v, [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)], GALV)
    for i in range(110): box("rail-post", (s * 7.95, -29 + i * 4, 0.36), (0.1, 0.12, 0.74), GALV)


# --- palms: one tree, stood many times
def palm():
    v, f, idx = [], [], []
    def quad(a, b_, c_, d_, k):
        i = len(v); v.extend((a, b_, c_, d_)); f.append((i, i + 1, i + 2, i + 3)); idx.append(k)
    H, seg = 7.6, 26
    ring = lambda z: [(math.cos(q / 12 * math.tau) * r_(z) + 0.25 * (z / H) ** 2, math.sin(q / 12 * math.tau) * r_(z), z) for q in range(12)]
    r_ = lambda z: 0.24 - 0.07 * z / H + (0.022 if int(z / H * seg * 2) % 2 else 0)
    for i in range(seg):
        a, b_ = ring(i * H / seg), ring((i + 1) * H / seg)
        for q in range(12): quad(a[q], a[(q + 1) % 12], b_[(q + 1) % 12], b_[q], 0)
    top = Vector((0.25, 0, H)); R = random.Random(3)
    for k in range(46):
        az = k * 2.39996; lift = 1.25 - 1.85 * (k / 46) + R.uniform(-.1, .1); L = R.uniform(2.9, 3.6); d = Vector((math.cos(az), math.sin(az), 0)); side = Vector((-d.y, d.x, 0)); p = top.copy(); pts = []
        for i in range(13):
            pts.append(p.copy()); ang = lift - 2.15 * (i / 12) ** 1.5; p = p + (d * math.cos(ang) + Vector((0, 0, math.sin(ang)))) * L / 12
        for i in range(12): quad(pts[i] - side * 0.025, pts[i] + side * 0.025, pts[i + 1] + side * 0.018, pts[i + 1] - side * 0.018, 1)
        for i in range(2, 12):
            fw = (pts[i + 1] - pts[i]).normalized()
            for sub in (0, .33, .66):
                o = pts[i].lerp(pts[i + 1], sub); ln = 0.62 * math.sin(min(1, (i + sub) / 11) * 2.6 + .35)
                for s in (-1, 1):
                    tip = o + side * s * ln * .8 + fw * ln * .55 + Vector((0, 0, -ln * .28 + R.uniform(-.04, .04))); quad(o - fw * 0.016, o + fw * 0.016, tip + fw * 0.003, tip - fw * 0.003, 1)
    o = add("palm", v, f, None); me = o.data; me.materials.append(mat("trunk", (0.13, 0.095, 0.065), 0.9)); me.materials.append(mat("frond", (0.055, 0.085, 0.035), 0.55)); me.polygons.foreach_set("material_index", idx); return o


tree = palm(); spots = [(-12.6, 21), (-12.2, 34), (-11.6, 46), (-12, 64), (-12, 84), (-12, 108), (-12, 140), (14.5, 9), (15.5, 36), (13.4, 52), (13.4, 74), (13.4, 100), (13.4, 135)]
for i, (x, y) in enumerate(spots):
    o = tree if i == 0 else bpy.data.objects.new("palm", tree.data)
    if i: sc.collection.objects.link(o)
    o.location = (x, y, 0); o.rotation_euler = (0, 0, rnd.uniform(0, 6.28)); o.scale = [rnd.uniform(0.9, 1.12)] * 3

# --- the city behind, and the three towers of the game on the sea side
CITY = mat("city", (0.085, 0.082, 0.085), 0.8); t = CITY.node_tree; b = t.nodes["Principled BSDF"]
geo = t.nodes.new("ShaderNodeNewGeometry"); sep = t.nodes.new("ShaderNodeSeparateXYZ"); t.links.new(geo.outputs["Position"], sep.inputs[0])
def m_(op, a, b_=None, c_=None):
    q = t.nodes.new("ShaderNodeMath"); q.operation = op
    for i, x in enumerate((a, b_, c_)):
        if x is None: continue
        if isinstance(x, (int, float)): q.inputs[i].default_value = x
        else: t.links.new(x, q.inputs[i])
    return q.outputs[0]
along = m_("ADD", sep.outputs["X"], sep.outputs["Y"]); u_, w_ = m_("DIVIDE", along, 2.9), m_("DIVIDE", sep.outputs["Z"], 3.1)
cell = t.nodes.new("ShaderNodeCombineXYZ"); t.links.new(m_("FLOOR", u_), cell.inputs[0]); t.links.new(m_("FLOOR", w_), cell.inputs[1]); wn = t.nodes.new("ShaderNodeTexWhiteNoise"); wn.noise_dimensions = "2D"; t.links.new(cell.outputs[0], wn.inputs["Vector"])
inside = m_("MULTIPLY", m_("COMPARE", m_("FRACT", u_), 0.5, 0.24), m_("COMPARE", m_("FRACT", w_), 0.5, 0.25)); lit = m_("MULTIPLY", inside, m_("GREATER_THAN", wn.outputs["Value"], 0.74))
ramp = t.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].color = (1, .62, .26, 1); ramp.color_ramp.elements[1].color = (.55, .75, 1, 1); ramp.color_ramp.elements[0].position = .75; ramp.color_ramp.elements[1].position = .98
t.links.new(wn.outputs["Color"], ramp.inputs[0]); dusk = t.nodes.new("ShaderNodeMix"); dusk.data_type = "RGBA"; dusk.inputs["A"].default_value = (.0105, .0125, .021, 1); t.links.new(lit, dusk.inputs["Factor"])      # the air between: no wall in the distance is black
glow = t.nodes.new("ShaderNodeVectorMath"); glow.operation = "SCALE"; glow.inputs["Scale"].default_value = 0.42; t.links.new(ramp.outputs[0], glow.inputs[0]); t.links.new(glow.outputs[0], dusk.inputs["B"])
t.links.new(dusk.outputs["Result"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.0
for i in range(34):
    y = rnd.uniform(175, 460); x = rnd.uniform(30, 92) + (y - 175) * 0.36; h = rnd.uniform(22, 62) if y < 260 else rnd.uniform(40, 105); box("tower-block", (x, y, h / 2), (rnd.uniform(16, 28), rnd.uniform(16, 26), h), CITY)
for i in range(12): y = rnd.uniform(430, 700); box("far-block", (rnd.uniform(55, 200), y, 30), (30, 24, rnd.uniform(50, 130)), CITY)
PALE = mat("towers", (0.30, 0.31, 0.34), 0.6, emit=0.13, emit_color=(.75, .82, 1)); TEAL = mat("towers-sphere", (0.02, 0.16, 0.18), 0.35, emit=0.16, emit_color=(.10, .55, .60)); GOLD = mat("towers-band", (.8, .5, .15), .5, emit=0.8, emit_color=(1, .62, .22))
def sphere(c, r, m): bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=c); o = bpy.context.active_object; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
k = 0.62
for (x, y, h, balls) in ((-214, 400, 187 * k, ((82 * k, 16 * k), (123 * k, 9 * k))), (-196, 414, 147 * k, ((74 * k, 14 * k),)), (-233, 426, 113 * k, ())):
    tube("tower", (x, y, 0), (x, y, h), 5.2 * k, PALE, 0.5 * k, n=32)
    for z, r in balls: sphere((x, y, z), r, TEAL); tube("band", (x, y, z - r * .06), (x, y, z + r * .10), r * 1.012, GOLD, n=48)
sphere((-214, 400, 187 * k + .6), 0.55, mat("beacon", (1, .1, .05), emit=14, emit_color=(1, .08, .04)))


# ------------------------------------------------------------------ light
def light(kind, name, loc, target, energy, color, size=0.3, **kw):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    if kind == "AREA": d.size = size
    else: d.shadow_soft_size = size
    for a, v_ in kw.items(): setattr(d, a, v_)
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o


LENS = mat("lamp-lens", (1, 1, 1), emit=26, emit_color=(.86, .92, 1)); COOL = (0.83, 0.90, 1.0)
for i, y in enumerate((-22, 21, 63, 105, 147, 189, 231, 273)):          # the game's 12 m LED columns, 42 m apart on alternating sides
    s = 1 if i % 2 else -1; x = s * 8.9; tube("column", (x, y, 0), (x, y, 11.6), 0.13, GALV, 0.07, n=20); tube("arm", (x, y, 11.6), (x - s * 3.0, y, 12.05), 0.05, GALV, n=12); base_plate(x, y, .5)
    box("lantern", (x - s * 3.25, y, 12.1), (0.9, 0.34, 0.11), GALV, 0.03); box("lens", (x - s * 3.25, y, 12.035), (0.76, 0.26, 0.02), LENS)
    light("SPOT", "street", (x - s * 3.25, y, 11.98), (x - s * 4.45, y, 0), 26000 if y < 120 else 12000, COOL, 0.25, spot_size=2.35, spot_blend=0.75)
for x in (1.25, 2.6):          # the car the camera is in: dipped, warm white, cut off above the bonnet line
    light("SPOT", "dipped", (x, -17.4, 0.68), (x + .25, 14, 0.18), 7000, (1.0, .95, .86), 0.06, spot_size=0.95, spot_blend=0.9)
# what the steel mirrors and is lit by: the city's own light, behind the camera and to the right, never in the picture
for loc, to, en, size, col in (((-7, -20, 7.5), (-2, 0, 6.8), 900, 6.0, (.72, .82, 1.0)), ((13, -14, 6.0), (7, 2, 5.0), 520, 4.0, (1.0, .80, .55))):
    o = light("AREA", "city-light", loc, to, en, col, size); o.visible_camera = False
light("SUN", "moon", (0, 0, 50), (18, 30, 0), 0.02, (.62, .72, 1.0), 0.01)
w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes["Background"]
tc = t.nodes.new("ShaderNodeTexCoord"); sx = t.nodes.new("ShaderNodeSeparateXYZ"); rp = t.nodes.new("ShaderNodeValToRGB"); t.links.new(tc.outputs["Generated"], sx.inputs[0]); t.links.new(sx.outputs["Z"], rp.inputs[0])
e = rp.color_ramp.elements; e[0].position = 0.0; e[0].color = (.105, .062, .040, 1); e[1].position = 0.55; e[1].color = (.0040, .0075, .020, 1)
for pos, col in ((0.045, (.050, .040, .045, 1)), (0.13, (.0165, .022, .046, 1))): q = e.new(pos); q.color = col
vo = t.nodes.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 150; t.links.new(tc.outputs["Generated"], vo.inputs["Vector"]); st = t.nodes.new("ShaderNodeMapRange"); st.inputs["From Min"].default_value = 0.0; st.inputs["From Max"].default_value = 0.05; st.inputs["To Min"].default_value = 0.5; st.inputs["To Max"].default_value = 0.0; t.links.new(vo.outputs["Distance"], st.inputs["Value"])
gate = t.nodes.new("ShaderNodeMath"); gate.operation = "MULTIPLY"; pick = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(vo.outputs["Color"], pick.inputs[0]); th = t.nodes.new("ShaderNodeMath"); th.operation = "GREATER_THAN"; th.inputs[1].default_value = 0.8; t.links.new(pick.outputs[0], th.inputs[0]); t.links.new(st.outputs["Result"], gate.inputs[0]); t.links.new(th.outputs[0], gate.inputs[1])
mx = t.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "ADD"; mx.inputs["Factor"].default_value = 1; t.links.new(rp.outputs[0], mx.inputs["A"]); t.links.new(gate.outputs[0], mx.inputs["B"]); t.links.new(mx.outputs["Result"], bg.inputs["Color"])
lp = t.nodes.new("ShaderNodeLightPath"); am = t.nodes.new("ShaderNodeMapRange"); am.inputs["To Min"].default_value = 5.0; am.inputs["To Max"].default_value = 1.0; t.links.new(lp.outputs["Is Camera Ray"], am.inputs["Value"]); t.links.new(am.outputs["Result"], bg.inputs["Strength"])      # the sky lights more than it shows: a city glows

# ------------------------------------------------------------------ render
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012; cy.max_bounces = 6; cy.sample_clamp_indirect = 6.0
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
os.makedirs(args.out, exist_ok=True)
VIEWS = {"line": ((1.9, -16.8, 1.45), (1.36, 0.0, 4.15), 31.0), "close": ((2.6, -13.0, 2.4), (0.2, 0.0, 5.55), 42.0)}
for name in [v for v in args.views.split(",") if v]:
    pos, aim, lens = VIEWS[name]
    cd = bpy.data.cameras.new("Cam"); cd.lens = lens; cd.sensor_width = 36.0; cd.clip_end = 2000
    cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = pos; cam.rotation_euler = (Vector(aim) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    path = os.path.abspath(os.path.join(args.out, f"signs-{name}.png")); sc.render.filepath = path
    bpy.ops.render.render(write_still=True); print(f"[signs] {name} -> {path}")
