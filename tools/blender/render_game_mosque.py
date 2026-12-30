"""The game's own mosque at night (world.ts, mosque()): hall, dome and minaret at the game's sizes and colours.

    python3 tools/blender/render_game_mosque.py --scene <export-scene folder> --out <file.png> [--preview] [--check]

From the game, unchanged: the hall 26 x 22 x 9 m in 0xd9cba8, the dome of radius 8 m on its roof in 0x2e8f96, the
eight-sided minaret 27 m tall (1.7 m to 1.3 m) standing 17 m to the side with its 4 m teal cone, and the date palms.
The game draws no windows, door, balcony or finial. Those, the paving and the lighting are this picture's own. The
screens are a plain star lattice; there is no writing anywhere, and no real mosque is copied.

render_mosque.py is another picture: the Grand Mosque still for the website.
"""
import argparse, json, math, os, struct, sys, tempfile, time
import bpy
import bmesh  # noqa: I001  bpy has to come first: it is what makes bmesh importable
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import version  # noqa: E402

version.require()
ap = argparse.ArgumentParser()
ap.add_argument("--scene", required=True, help="export-scene.mjs folder: the game's palms are taken from its scene.glb")
ap.add_argument("--out", required=True)
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--exposure", type=float, default=0.0)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--check", action="store_true", help="build the scene, report it, render nothing")
args = ap.parse_args()
if args.preview:
    args.width, args.height, args.samples = 960, 540, 40

# --- The game's numbers (src/game/world.ts, mosque()); game (x, y up, z) is (x, -z, y) here ---------------------
HALL_X, HALL_Y, HALL_H = 13.0, 11.0, 9.0
DOME_R = 8.0
MIN_AT, MIN_LOW, MIN_TOP, MIN_H, CONE_R, CONE_H = (17.0, -8.0), 1.7, 1.3, 27.0, 1.8, 4.0
WALL_HEX, DOME_HEX = "#d9cba8", "#2e8f96"

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rnd = np.random.default_rng(5)


def hexl(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c)


def mat(name, color, rough=.6, metal=0.0, emit=None, power=0.0, spec=.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*hexl(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Specular IOR Level"].default_value = spec
    if emit:
        b.inputs["Emission Color"].default_value = (*hexl(emit), 1)
        b.inputs["Emission Strength"].default_value = power
    return m, b


def slabs(name, color, w, h, gap, rough, relief, axis_flip=False, spec=.4, wet=False):
    """Cut stone: courses w by h metres laid on any upright or flat face, each stone a little its own tone."""
    m, b = mat(name, color, rough, spec=spec)
    nt = m.node_tree
    new, link = nt.nodes.new, nt.links.new
    co = new("ShaderNodeTexCoord").outputs["Object"]
    geo = new("ShaderNodeNewGeometry").outputs["True Normal"]
    p, n = new("ShaderNodeSeparateXYZ"), new("ShaderNodeSeparateXYZ")
    link(co, p.inputs[0]); link(geo, n.inputs[0])

    def op(kind, a, c=None):
        q = new("ShaderNodeMath"); q.operation = kind
        for i, v in enumerate((a, c)):
            if v is None:
                continue
            if hasattr(v, "links"):
                link(v, q.inputs[i])
            else:
                q.inputs[i].default_value = v
        return q.outputs[0]

    def pick(k, a, c):      # k ? a : c
        return op("ADD", op("MULTIPLY", a, k), op("MULTIPLY", c, op("SUBTRACT", 1.0, k)))
    flat = op("GREATER_THAN", op("ABSOLUTE", n.outputs[2]), .7)
    side = op("GREATER_THAN", op("ABSOLUTE", n.outputs[0]), .7)
    u = pick(flat, p.outputs[0], pick(side, p.outputs[1], p.outputs[0]))
    v = pick(flat, p.outputs[1], p.outputs[2])
    uv = new("ShaderNodeCombineXYZ"); link(u, uv.inputs[0]); link(v, uv.inputs[1])
    br = new("ShaderNodeTexBrick"); br.offset = .5
    base = np.array(hexl(color))
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value = w, h
    br.inputs["Mortar Size"].default_value, br.inputs["Mortar Smooth"].default_value = gap, .4
    br.inputs["Color1"].default_value = (*(base * 1.05), 1); br.inputs["Color2"].default_value = (*(base * .9), 1)
    br.inputs["Mortar"].default_value = (*(base * .55), 1)
    link(uv.outputs[0], br.inputs["Vector"])
    nz = new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = .35; nz.inputs["Detail"].default_value = 6; link(co, nz.inputs["Vector"])
    tone = new("ShaderNodeMapRange"); link(nz.outputs[0], tone.inputs[0]); tone.inputs[3].default_value, tone.inputs[4].default_value = .86, 1.1
    mul = new("ShaderNodeVectorMath"); mul.operation = "SCALE"; link(br.outputs["Color"], mul.inputs[0]); link(tone.outputs[0], mul.inputs["Scale"])
    link(mul.outputs[0], b.inputs["Base Color"])
    fine = new("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 55; link(co, fine.inputs["Vector"])
    hgt = op("ADD", op("MULTIPLY", br.outputs["Fac"], -1.0), op("MULTIPLY", fine.outputs[0], .12))
    bp = new("ShaderNodeBump"); bp.inputs["Distance"].default_value = relief; link(hgt, bp.inputs["Height"]); link(bp.outputs[0], b.inputs["Normal"])
    if wet:      # a washed courtyard: broad damp patches, the joints dry
        wn = new("ShaderNodeTexNoise"); wn.inputs["Scale"].default_value = .16; wn.inputs["Detail"].default_value = 3; link(co, wn.inputs["Vector"])
        r = new("ShaderNodeMapRange"); link(wn.outputs[0], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = .42, .62
        r.inputs[3].default_value, r.inputs[4].default_value = .07, rough
        link(op("ADD", r.outputs[0], op("MULTIPLY", br.outputs["Fac"], .3)), b.inputs["Roughness"])
    return m


stone = slabs("wall", WALL_HEX, 1.3, .6, .012, .72, .006, spec=.3)
trim, _ = mat("trim", "#e6dcc2", .6, spec=.35)
plinth, _ = mat("plinth", "#a8977a", .5)
brass, _ = mat("brass", "#e3b050", .42, .6, "#c98a2c", .12)
wood, wb = mat("door", "#4a2a17", .42)
dark, _ = mat("dark", "#0a0b0d", .8)
soil, _ = mat("soil", "#2b2118", .95)
hedge, _ = mat("hedge", "#26381f", .85)
paving = slabs("paving", "#8f8674", 1.2, 1.2, .010, .30, .003, spec=.55, wet=True)
glow = {k: mat(f"glow-{k}", "#ffd9a0", .9, 0, c, p)[0] for k, c, p in (("window", "#ffb35c", 3.4), ("small", "#ffc27a", 2.8), ("portal", "#ffbf73", 2.2))}
bulb, _ = mat("bulb", "#ffe2b8", .4, 0, "#ffd9a6", 42)


def screen_material():
    """The window screens: eight-pointed stars and crosses, cut through a plate. A drawn mask, 0.62 m to the star."""
    n = 512
    a = (np.arange(n) + .5) / n - .5
    x, y = np.abs(np.meshgrid(a, a))
    r = .3536
    star = np.minimum(np.maximum(x, y) - r, (x + y) / math.sqrt(2) - r)
    inner = np.minimum(np.maximum(x, y) - r * .42, (x + y) / math.sqrt(2) - r * .42)
    bars = (np.abs(star) < .050) | (np.abs(inner) < .034) | ((np.minimum(x, y) < .026) & (np.maximum(x, y) > r * .5) & (np.maximum(x, y) < .5))
    px = np.ones((n, n, 4), np.float32); px[..., 0] = px[..., 1] = px[..., 2] = bars
    im = bpy.data.images.new("lattice", n, n); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(px.ravel()); im.pack()
    m, b = mat("screen", "#3a2c1c", .5, spec=.3)
    nt = m.node_tree
    co = nt.nodes.new("ShaderNodeUVMap"); t = nt.nodes.new("ShaderNodeTexImage"); t.image = im
    nt.links.new(co.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], b.inputs["Alpha"])
    return m


screen = screen_material()


def link_new(name, me, *mats):
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


def box(name, x0, x1, y0, y1, z0, z1, m, bev=0.0):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    o = link_new(name, me, m)
    if bev:
        q = o.modifiers.new("b", "BEVEL"); q.width = bev; q.segments = 2; q.limit_method = "ANGLE"
    return o


def turned(name, profile, m, sides=64, at=(0, 0, 0), smooth=True, turn=0.0):
    """A shape turned about the vertical from (radius, height) pairs."""
    v, f = [], []
    for r, z in profile:
        v += [(at[0] + r * math.cos(turn + math.tau * i / sides), at[1] + r * math.sin(turn + math.tau * i / sides), at[2] + z) for i in range(sides)]
    for k in range(len(profile) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            f.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    for p in me.polygons:
        p.use_smooth = smooth
    return link_new(name, me, m)


def arch(w, z0, zs, n=12, k=.80):
    """A pointed arch, w wide from z0, springing at zs: its outline as (x, z), anticlockwise from bottom left."""
    r = k * w
    rise = lambda x: zs + math.sqrt(max(0.0, r * r - (abs(x) + r - w / 2) ** 2))
    xs = [w / 2 * math.cos(math.pi * i / (2 * n)) for i in range(n + 1)]
    top = [(x, rise(x)) for x in xs]
    return [(-w / 2, z0), (w / 2, z0), *top, *[(-x, z) for x, z in reversed(top[:-1])]]


FACES = {      # a wall face: a point on it u metres along, d metres in from the surface, z up
    "front": lambda u, d, z: (u, -HALL_Y + d, z),
    "left": lambda u, d, z: (-HALL_X + d, -u, z),
    "right": lambda u, d, z: (HALL_X - d, u, z),
}


def prism(name, pts, put, d0, d1, m=None):
    n = len(pts)
    v = [put(u, d0, z) for u, z in pts] + [put(u, d1, z) for u, z in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return link_new(name, me, *([m] if m else []))


def plate(name, pts, put, d, m, star=.62):
    """A flat filled arch at depth d, with a UV in stars so the lattice is centred on the opening."""
    me = bpy.data.meshes.new(name); me.from_pydata([put(u, d, z) for u, z in pts], [], [tuple(range(len(pts)))])
    uv = me.uv_layers.new(name="UVMap"); zc = pts[0][1]
    for lp in me.loops:
        u, z = pts[lp.vertex_index]
        uv.data[lp.index].uv = (u / star + .5, (z - zc) / star)
    return link_new(name, me, m)


def moulding(name, w, z0, zs, put, wide, proud, m, foot=True):
    """A raised band following an arch."""
    a, b_ = arch(w, z0, zs)[1:], arch(w + 2 * wide, z0, zs)[1:]
    a, b_ = a + [(-w / 2, z0)], b_ + [(-w / 2 - wide, z0)]
    n = len(a); v = []
    for pts, d in ((a, .02), (b_, .02), (b_, -proud), (a, -proud)):
        v += [put(u, d, z) for u, z in pts]
    f = [(k * n + i, k * n + i + 1, ((k + 1) % 4) * n + i + 1, ((k + 1) % 4) * n + i) for k in range(4) for i in range(n - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return link_new(name, me, m)


# --- The hall: the game's block, with openings cut into it -------------------------------------------------------
hall = box("hall", -HALL_X, HALL_X, -HALL_Y, HALL_Y, 0, HALL_H, stone)
porch = box("porch", -3.7, 3.7, -HALL_Y - .8, -HALL_Y + .2, 0, HALL_H + .75, stone)
front, left, right = FACES["front"], FACES["left"], FACES["right"]
cutters = []
openings = [(front, u) for u in (-10.9, -8.15, -5.4, 5.4, 8.15, 10.9)] + [(f, u) for f in (left, right) for u in (-8.4, -4.2, 0.0, 4.2, 8.4)]
W, Z0, ZS = 1.6, 1.35, 4.2
for i, (put, u0) in enumerate(openings):
    at = lambda u, d, z, put=put, u0=u0: put(u + u0, d, z)
    pts = arch(W, Z0, ZS)
    cutters.append(prism("cut", pts, at, -.3, .62))
    plate("light", pts, at, .60, glow["window"]); plate("screen", pts, at, .30, screen, .53)
    moulding("arch", W, Z0, ZS, at, .16, .06, trim)
    c = [at(u, d, Z0) for u in (-W / 2 - .22, W / 2 + .22) for d in (-.13, .05)]
    box("sill", min(p[0] for p in c), max(p[0] for p in c), min(p[1] for p in c), max(p[1] for p in c), Z0 - .14, Z0, trim, .01)
    small = arch(.62, 6.55, 7.25)
    cutters.append(prism("cut", small, at, -.3, .5)); plate("light", small, at, .48, glow["small"]); plate("screen", small, at, .22, screen, .31)
porch_at = lambda u, d, z: (u, -HALL_Y - .8 + d, z)
PW, PZS = 4.3, 4.5
gate = prism("cut", arch(PW, -.05, PZS, 20), porch_at, -.3, 1.9)
for o, cut in ((hall, cutters + [gate]), (porch, [gate])):
    q = o.modifiers.new("cut", "BOOLEAN"); q.solver = "EXACT"; q.operand_type = "COLLECTION"; q.operation = "DIFFERENCE"
    col = bpy.data.collections.new("cut-" + o.name)
    for c in cut:
        col.objects.link(c)
    q.collection = col
for c in cutters + [gate]:
    c.hide_render = True; c.display_type = "WIRE"
moulding("gate-arch", PW, 0, PZS, porch_at, .30, .10, trim); moulding("gate-line", PW + .86, 0, PZS, porch_at, .07, .05, brass)
# In the porch: a pair of doors under a screened arch.
plate("light", arch(PW - .5, 3.05, PZS, 20), porch_at, 1.86, glow["portal"]); plate("screen", arch(PW - .5, 3.05, PZS, 20), porch_at, 1.72, screen, .62)
box("lintel", -PW / 2, PW / 2, -HALL_Y + .84, -HALL_Y + 1.1, 2.92, 3.08, trim, .01)
for s in (-1, 1):
    x0, x1 = sorted((s * .02, s * 1.55)); y = -HALL_Y + .98
    box("leaf", x0, x1, y, y + .08, 0, 2.92, wood, .006)
    for z0, z1 in ((.16, .95), (1.08, 1.86), (1.99, 2.76)):
        a, b_ = x0 + .16, x1 - .16
        box("panel", a, b_, y - .035, y, z0, z1, wood, .02)
        me = bpy.data.meshes.new("stud"); cx, cz, r = (a + b_) / 2, (z0 + z1) / 2, .22
        me.from_pydata([(cx + (r if k % 2 == 0 else r * .62) * math.cos(math.tau * k / 16), y - .05, cz + (r if k % 2 == 0 else r * .62) * math.sin(math.tau * k / 16)) for k in range(16)], [], [tuple(range(16))]); link_new("stud", me, brass)
    box("jamb", *sorted((s * 1.55, s * 2.15)), y - .02, y + .2, 0, 2.95, trim, .01); box("pull", *sorted((s * .10, s * .15)), y - .10, y - .06, 1.0, 1.7, brass, .01)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.17, location=(0, -HALL_Y - .1, 5.3), segments=24, ring_count=12); bpy.context.object.data.materials.append(bulb); bpy.context.object.scale.z = 1.5
box("chain", -.012, .012, -HALL_Y - .112, -HALL_Y - .088, 5.5, 7.2, brass)
turned("lantern-cap", [(.03, .52), (.20, .27), (.22, .22)], brass, 8, (0, -HALL_Y - .1, 5.3), False); turned("lantern-foot", [(.20, -.22), (.10, -.34), (.02, -.40)], brass, 8, (0, -HALL_Y - .1, 5.3), False)

# Bands, parapet and its stepped merlons.
E = .07
for z0, z1, e in ((0, .55, .10), (8.05, 8.2, .05), (8.62, 8.9, .13)):
    m = plinth if z0 == 0 else trim
    for x0, x1, y0, y1 in ((-HALL_X - e, -3.7, -HALL_Y - e, -HALL_Y + .1), (3.7, HALL_X + e, -HALL_Y - e, -HALL_Y + .1), (-HALL_X - e, -HALL_X + .1, -HALL_Y + .1, HALL_Y - .1), (HALL_X - .1, HALL_X + e, -HALL_Y + .1, HALL_Y - .1), (-HALL_X - e, HALL_X + e, HALL_Y - .1, HALL_Y + e)):
        box("band", x0, x1, y0, y1, z0, z1, m, .012)
# Faces that lie in one plane shade black against each other, so every piece stops where the next begins.
for x0, x1, y0, y1 in ((-HALL_X, HALL_X, -HALL_Y, -HALL_Y + .3), (-HALL_X, HALL_X, HALL_Y - .3, HALL_Y), (-HALL_X, -HALL_X + .3, -HALL_Y + .3, HALL_Y - .3), (HALL_X - .3, HALL_X, -HALL_Y + .3, HALL_Y - .3)):
    box("parapet", x0, x1, y0, y1, HALL_H, HALL_H + .22, stone)


def merlons(a, b_, put, z):
    n = round((b_ - a) / .78)
    for i in range(n):
        c = a + (i + .5) * (b_ - a) / n
        for hw, h0, h1 in ((.27, 0, .17), (.17, .17, .32), (.075, .32, .45)):
            p, q = put(c - hw, 0), put(c + hw, .24)
            box("merlon", *sorted((p[0], q[0])), *sorted((p[1], q[1])), z + h0, z + h1, trim)


merlons(-HALL_X, -3.7, lambda u, d: (u, -HALL_Y + d), HALL_H + .22); merlons(3.7, HALL_X, lambda u, d: (u, -HALL_Y + d), HALL_H + .22)
merlons(-HALL_Y + .3, HALL_Y, lambda u, d: (-HALL_X + d, u), HALL_H + .22); merlons(-HALL_Y + .3, HALL_Y, lambda u, d: (HALL_X - d, u), HALL_H + .22)
box("porch-cap", -3.82, 3.82, -HALL_Y - .92, -HALL_Y + .3, HALL_H + .75, HALL_H + .95, trim, .02); merlons(-3.7, 3.7, lambda u, d: (u, -HALL_Y - .8 + d), HALL_H + .95)

# --- The dome: the game's half sphere, glazed --------------------------------------------------------------------
tile, tb = mat("dome", DOME_HEX, .26, spec=.6)
nt = tile.node_tree; tb.inputs["Coat Weight"].default_value = .35; tb.inputs["Coat Roughness"].default_value = .12
uvn = nt.nodes.new("ShaderNodeUVMap"); br = nt.nodes.new("ShaderNodeTexBrick"); br.offset = .5; g = np.array(hexl(DOME_HEX))
br.inputs["Scale"].default_value = 1.0; br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value = .5, .5; br.inputs["Mortar Size"].default_value = .022
br.inputs["Color1"].default_value = (*(g * 1.12), 1); br.inputs["Color2"].default_value = (*(g * .84), 1); br.inputs["Mortar"].default_value = (*(g * .5), 1)
nt.links.new(uvn.outputs[0], br.inputs["Vector"]); nt.links.new(br.outputs["Color"], tb.inputs["Base Color"])
bp = nt.nodes.new("ShaderNodeBump"); bp.invert = True; bp.inputs["Distance"].default_value = .008; nt.links.new(br.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs[0], tb.inputs["Normal"])


def glazed(o, sides, rows, per_turn, per_row):
    me = o.data; uv = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        for lp in p.loop_indices:
            v = me.loops[lp].vertex_index; k, i = divmod(v, sides); i2 = sides if (i == 0 and max(me.loops[q].vertex_index % sides for q in p.loop_indices) == sides - 1) else i
            uv.data[lp].uv = (i2 / sides * per_turn, k / rows * per_row)


S, R = 128, 32
dome = turned("dome", [(max(.02, DOME_R * math.cos(math.pi / 2 * k / R)), DOME_R * math.sin(math.pi / 2 * k / R)) for k in range(R + 1)], tile, S, (0, 0, HALL_H)); glazed(dome, S, R, 72, 18)
turned("collar", [(8.5, 0), (8.5, .5), (8.32, .62), (8.02, .66)], trim, 96, (0, 0, HALL_H), False); turned("collar-line", [(8.06, .70), (8.10, .78), (8.0, .86)], brass, 96, (0, 0, HALL_H))


def finial(at, k):
    turned("finial", [(r * k, z * k) for r, z in ((.30, -.1), (.16, .10), (.07, .35), (.22, .62), (.30, .85), (.20, 1.08), (.06, 1.28), (.13, 1.45), (.16, 1.58), (.10, 1.72), (.035, 1.9), (.03, 2.3))], brass, 24, at)
    n = 28; o, r, sh = .42 * k, .34 * k, .13 * k; c = Vector(at) + Vector((0, 0, 2.3 * k + o))      # a crescent, open to the sky
    a0 = math.radians(58); out = [(o * math.sin(t), -o * math.cos(t)) for t in np.linspace(-math.pi + a0 * .62, math.pi - a0 * .62, n)]; inn = [(r * math.sin(t), sh - r * math.cos(t)) for t in np.linspace(-math.pi + a0 * .62, math.pi - a0 * .62, n)]
    v = [(c.x + x, c.y + y, c.z + z) for y in (-.035 * k, .035 * k) for ring in (out, inn) for x, z in ring]; f = []
    for i in range(n - 1):
        f += [(i, i + 1, n + i + 1, n + i), (2 * n + i, 3 * n + i, 3 * n + i + 1, 2 * n + i + 1), (i, 2 * n + i, 2 * n + i + 1, i + 1), (n + i, n + i + 1, 3 * n + i + 1, 3 * n + i)]
    me = bpy.data.meshes.new("crescent"); me.from_pydata(v, [], f); link_new("crescent", me, brass)


finial((0, 0, HALL_H + DOME_R), 1.15)

# --- The minaret: the game's eight-sided shaft and cone ----------------------------------------------------------
mx, my = MIN_AT
rad = lambda z: MIN_LOW + (MIN_TOP - MIN_LOW) * z / MIN_H
T8 = math.pi / 8
turned("shaft", [(rad(z), z) for z in (0, 9, 18, MIN_H)], stone, 8, (mx, my, 0), False, T8)
turned("foot", [(2.35, 0), (2.35, .5), (2.15, .62), (2.15, 2.5), (1.95, 2.75), (1.6, 2.8)], trim, 8, (mx, my, 0), False, T8)
for z in (9.0, 14.5):
    turned("ring", [(rad(z) - .02, z - .16), (rad(z) + .11, z - .10), (rad(z) + .11, z + .10), (rad(z) - .02, z + .16)], trim, 8, (mx, my, 0), False, T8)
B = 20.4      # the balcony: corbel, floor, pierced rail
turned("corbel", [(rad(19) - .02, 19.0), (1.75, 19.5), (1.95, 19.9), (2.35, 20.15), (2.42, B), (1.3, B)], trim, 8, (mx, my, 0), False, T8)
for k in range(8):
    a, b_ = T8 + math.tau * k / 8, T8 + math.tau * (k + 1) / 8; R2 = 2.32; p, q = Vector((mx + R2 * math.cos(a), my + R2 * math.sin(a), 0)), Vector((mx + R2 * math.cos(b_), my + R2 * math.sin(b_), 0))
    me = bpy.data.meshes.new("rail"); me.from_pydata([(p.x, p.y, B), (q.x, q.y, B), (q.x, q.y, B + .95), (p.x, p.y, B + .95)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(name="UVMap"); L = (q - p).length / .32
    for i, t in enumerate(((0, 0), (L, 0), (L, 2.97), (0, 2.97))):
        uv.data[i].uv = t
    link_new("rail", me, bpy.data.materials.get("rail") or screen.copy()).data.materials[0].name = "rail"
    turned("post", [(.07, 0), (.07, 1.08), (.02, 1.16)], trim, 8, (p.x, p.y, B))
    mid = a + T8; n_, t_ = Vector((math.cos(mid), math.sin(mid), 0)), Vector((-math.sin(mid), math.cos(mid), 0))      # lit niches above it
    zc = 23.2; face = rad(zc) * math.cos(T8); at = lambda u, d, z, n_=n_, t_=t_, face=face: tuple(Vector((mx, my, z)) + n_ * (face - d + .02) + t_ * u)
    pts = arch(.52, 21.9, 24.1); plate("niche", pts, at, -.012, glow["small"]); plate("screen", pts, at, -.045, screen, .27); moulding("niche-arch", .52, 21.9, 24.1, lambda u, d, z, at=at: at(u, d - .02, z), .08, .06, trim)
bpy.data.materials["rail"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*hexl("#d9cba8"), 1)
turned("eave", [(MIN_TOP - .05, MIN_H - .75), (1.62, MIN_H - .35), (1.95, MIN_H - .06), (1.95, MIN_H + .04), (1.2, MIN_H + .05)], trim, 8, (mx, my, 0), False, T8)
cone = turned("cone", [(CONE_R * (1 - k / 10) + .02, CONE_H * k / 10) for k in range(11)], tile, 48, (mx, my, MIN_H + .02)); glazed(cone, 48, 10, 18, 9)
finial((mx, my, MIN_H + CONE_H), .75)

# --- The courtyard ----------------------------------------------------------------------------------------------
box("paving", -260, 420, -90, 420, -.4, 0, paving)
box("step", -PW / 2 - 1.2, PW / 2 + 1.2, -HALL_Y - 2.6, -HALL_Y + 1, 0, .05, trim, .01)


# The palms are the game's: two trees lifted out of the exported street, crown and trunk together.
def palms():
    src = os.path.join(args.scene, "glb", "scene.glb"); f = open(src, "rb"); f.read(12); n, _ = struct.unpack("<II", f.read(8)); g = json.loads(f.read(n)); rest = f.read(); f.close()
    keep = [i for i, x in enumerate(g["nodes"]) if x.get("name") in ("palm-trunks", "palm-crowns-kept", "palm-crowns-full")]; g["scenes"] = [{"nodes": keep}]; g["scene"] = 0
    j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); tmp = os.path.join(tempfile.mkdtemp(), "palms.glb")
    with open(tmp, "wb") as o:
        o.write(struct.pack("<4sII", b"glTF", 2, 20 + len(j) + len(rest)) + struct.pack("<I4s", len(j), b"JSON") + j + rest)
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=tmp); os.remove(tmp); got = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    P = {}
    for o in got:
        a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", a); m = np.array(o.matrix_world); P[o.name.split(".")[0]] = (o, (a.reshape(-1, 3) @ m[:3, :3].T) + m[:3, 3])
    trunks = P["palm-trunks"][1]; feet = []
    for v in trunks[trunks[:, 2] < .35][:, :2]:
        if not any(math.hypot(v[0] - q[0], v[1] - q[1]) < 1.6 for q in feet):
            feet.append(v)
    trees = []
    for kind in ("palm-crowns-full", "palm-crowns-kept"):
        crown = P[kind][1]
        for ft in feet:
            t = trunks[np.hypot(trunks[:, 0] - ft[0], trunks[:, 1] - ft[1]) < 1.6]; top = t[t[:, 2] > t[:, 2].max() - .2].mean(0); near = np.hypot(crown[:, 0] - top[0], crown[:, 1] - top[1]) < 5.2
            if near.sum() < 1500 or min([99] + [math.hypot(q[0] - ft[0], q[1] - ft[1]) for q in feet if q is not ft]) < 10.8:
                continue
            made = []
            for (o, a), pick in ((P["palm-trunks"], np.hypot(trunks[:, 0] - ft[0], trunks[:, 1] - ft[1]) < 1.6), ((P[kind][0], crown), near)):
                me = o.data.copy(); me.transform(o.matrix_world); bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(~pick)[0]], context="VERTS"); bm.to_mesh(me); bm.free(); me.transform(Matrix.Translation((-ft[0], -ft[1], 0))); made.append(me)
            trees.append((made, float(top[2]), int(near.sum()))); break
    for o in got:
        bpy.data.objects.remove(o)
    return trees


trees = palms(); print("palms", [(t[1], t[2]) for t in trees])
PLACES = [(-19.5, -14.5, 0, 1.0, 0), (-25.5, -5.0, 1, 1.08, 2.0), (-18.2, 3.5, 0, .92, 4.1), (25.0, -15.5, 1, 1.05, 1.1), (30.5, -5.5, 0, 1.0, 3.3), (23.5, 4.5, 1, .95, 5.0), (-33.0, -17.0, 0, 1.02, 5.6), (38.0, -16.5, 0, 1.1, .6)]
for x, y, k, s, a in PLACES:
    for me in trees[k % len(trees)][0]:
        o = bpy.data.objects.new("palm", me); sc.collection.objects.link(o); o.location = (x, y, .1); o.scale = (s,) * 3; o.rotation_euler.z = a
    turned("planter", [(1.25, 0), (1.25, .42), (1.18, .46), (1.0, .46), (1.0, .30)], trim, 48, (x, y, 0), False); turned("soil", [(1.0, .34), (.01, .36)], soil, 32, (x, y, 0))

WARM, SOFT = hexl("#ffd4a0"), hexl("#ffe9cb")


def lamp(kind, name, at, to, energy, color, size=.2, angle=60, blend=.7, size_y=None, seen=False):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    if kind == "SPOT":
        d.spot_size = math.radians(angle); d.spot_blend = blend; d.shadow_soft_size = size
    else:
        d.size = size
        if size_y:
            d.shape = "RECTANGLE"; d.size_y = size_y
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = seen; o.visible_glossy = False; return o


# Small lights set into the paving along the way in, and the town far behind.
for y in np.arange(-15.5, -46, -3.4):
    for x in (-3.9, 3.9):
        turned("way-ring", [(.17, .0), (.17, .018), (.10, .020)], brass, 24, (x, y, 0), False); turned("way-light", [(.10, .016), (.001, .017)], bulb, 24, (x, y, 0), False)
        lamp("SPOT", "way", (x, y, .05), (x * .55, y, 3.0), 26, WARM, .05, 120, .9)
town, tb2 = mat("town", "#1a2236", .9); nt = town.node_tree; co = nt.nodes.new("ShaderNodeTexCoord"); br = nt.nodes.new("ShaderNodeTexBrick"); br.offset = 0; br.inputs["Scale"].default_value = 1; br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value = 3.6, 3.4; br.inputs["Mortar Size"].default_value = .95; br.inputs["Bias"].default_value = -.62
br.inputs["Color1"].default_value = br.inputs["Mortar"].default_value = (.012, .020, .046, 1); br.inputs["Color2"].default_value = (*hexl("#ffc37a"), 1); sx = nt.nodes.new("ShaderNodeSeparateXYZ"); cx = nt.nodes.new("ShaderNodeCombineXYZ"); ad = nt.nodes.new("ShaderNodeMath"); ad.operation = "ADD"
nt.links.new(co.outputs["Object"], sx.inputs[0]); nt.links.new(sx.outputs[0], ad.inputs[0]); nt.links.new(sx.outputs[1], ad.inputs[1]); nt.links.new(ad.outputs[0], cx.inputs[0]); nt.links.new(sx.outputs[2], cx.inputs[1]); nt.links.new(cx.outputs[0], br.inputs["Vector"]); nt.links.new(br.outputs["Color"], tb2.inputs["Emission Color"]); tb2.inputs["Emission Strength"].default_value = .55
for i in range(52):
    x = -200 + i * 11.0 + rnd.uniform(-3, 3); y = rnd.uniform(125, 210); w, h = rnd.uniform(9, 17), rnd.choice([11, 14, 17, 21, 24, 31]) * rnd.uniform(.9, 1.1); box("town", x, x + w, y, y + 14, -1, h, town)
box("wall-behind", -120, 160, 26, 26.4, 0, 2.6, stone)

# --- Light ------------------------------------------------------------------------------------------------------


for x in (-11.9, -9.5, -6.8, -4.3, 4.3, 6.8, 9.5, 11.9):      # between the windows, close to the wall: light climbing the stone
    lamp("SPOT", "uplight", (x, -HALL_Y - .85, .12), (x, -HALL_Y + .35, 7.5), 520, WARM, .05, 70, .9)
for u in (-10.2, -6.3, -2.1, 2.1, 6.3, 10.2):
    lamp("SPOT", "uplight", (-HALL_X - .85, u, .12), (-HALL_X + .35, u, 7.5), 460, WARM, .05, 70, .9)
for x in (-3.0, 3.0):
    lamp("SPOT", "uplight", (x, -HALL_Y - 1.7, .12), (x, -HALL_Y - .5, 8), 560, WARM, .05, 60, .9)
lamp("AREA", "even", (-4, -40, 9), (0, -HALL_Y, 6), 9500, WARM, 9); lamp("AREA", "even", (-42, -12, 8), (-HALL_X, 0, 6), 3600, WARM, 7)      # and an even wash over all of it
for x, y in ((-11, -9.4), (11, -9.4), (-11, 8), (11, 8)):
    lamp("SPOT", "dome", (x, y, HALL_H + .3), (x * .12, y * .12, HALL_H + 7.4), 3600, SOFT, .12, 78, .8)
lamp("SPOT", "dome-front", (-16, -44, 8), (0, -1, 14.5), 26000, SOFT, .4, 17, .6)
lamp("SPOT", "tower-front", (6, -46, 5), (mx, my, 22), 30000, SOFT, .4, 24, .5)
for at_, z in (((0, 0), HALL_H + DOME_R + 1.8), ((mx, my), MIN_H + CONE_H + 1.4)):      # the crescents, each from below the roof edge on the camera's side
    lamp("SPOT", "crescent", (at_[0] - 9, at_[1] - 26, z - 9), (*at_, z), 5200, SOFT, .3, 9, .6).visible_glossy = True
for a in (-2.3, -.7, 1.0, 2.5):
    lamp("SPOT", "minaret", (mx + 4.2 * math.cos(a), my + 4.2 * math.sin(a), .2), (mx + .4 * math.cos(a), my + .4 * math.sin(a), 19), 2600, WARM, .08, 26, .9)
for a in (-2.2, -.4, 1.4, 3.0):
    lamp("SPOT", "balcony", (mx + 2.05 * math.cos(a), my + 2.05 * math.sin(a), B + .15), (mx + 1.1 * math.cos(a), my + 1.1 * math.sin(a), MIN_H + 3), 340, SOFT, .05, 62, .8)
lamp("SPOT", "lantern", (0, -HALL_Y - .1, 4.95), (0, -HALL_Y - .1, 0), 160, WARM, .12, 130, .9); d = bpy.data.lights.new("lantern", "POINT"); d.energy = 90; d.color = WARM; d.shadow_soft_size = .16; o = bpy.data.objects.new("lantern", d); sc.collection.objects.link(o); o.location = (0, -HALL_Y - .35, 4.6); o.visible_camera = False; o.visible_glossy = False
for x, y, k, s, a in PLACES:
    for t in (-.6, 2.4):
        lamp("SPOT", "garden", (x + .8 * math.cos(t), y - .8, .5), (x, y, 8.2 * s), 2300, WARM, .05, 78, .8)
for x in (-24, 29):      # a soft fill on the crowns: their leaves take little of what comes from below
    lamp("AREA", "crowns", (x - 6, -46, 13), (x, -11, 8.5), 6500, SOFT, 3)
lamp("AREA", "moon", (-60, -50, 70), (0, 0, 5), 9000, hexl("#8fb2ff"), 30)

w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); rp = nt.nodes.new("ShaderNodeValToRGB"); nt.links.new(tc.outputs["Generated"], sp.inputs[0]); nt.links.new(sp.outputs[2], rp.inputs[0])
el = rp.color_ramp.elements; el[0].position, el[0].color = 0.0, (*hexl("#6a5a62"), 1); el[1].position, el[1].color = .8, (*hexl("#12204a"), 1); q = el.new(.10); q.color = (*hexl("#3a4672"), 1); q = el.new(.34); q.color = (*hexl("#1d2d60"), 1)
vo = nt.nodes.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 190; nt.links.new(tc.outputs["Generated"], vo.inputs["Vector"]); st = nt.nodes.new("ShaderNodeMapRange"); nt.links.new(vo.outputs["Distance"], st.inputs[0]); st.inputs[1].default_value, st.inputs[2].default_value, st.inputs[3].default_value, st.inputs[4].default_value = .0, .075, 1.6, 0.0
wn = nt.nodes.new("ShaderNodeTexWhiteNoise"); nt.links.new(vo.outputs["Position"], wn.inputs["Vector"]); pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; nt.links.new(wn.outputs[0], pw.inputs[0]); pw.inputs[1].default_value = 6
mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; nt.links.new(st.outputs[0], mu.inputs[0]); nt.links.new(pw.outputs[0], mu.inputs[1]); up = nt.nodes.new("ShaderNodeMapRange"); nt.links.new(sp.outputs[2], up.inputs[0]); up.inputs[1].default_value, up.inputs[2].default_value, up.inputs[4].default_value = .12, .4, .9
m2 = nt.nodes.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; nt.links.new(mu.outputs[0], m2.inputs[0]); nt.links.new(up.outputs[0], m2.inputs[1]); ad = nt.nodes.new("ShaderNodeVectorMath"); ad.operation = "ADD"; nt.links.new(rp.outputs[0], ad.inputs[0]); nt.links.new(m2.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.15

# --- Camera: level, so the minaret stands straight, raised in the frame by the lens instead ---------------------
c = bpy.data.cameras.new("cam"); c.lens = 27; o = bpy.data.objects.new("cam", c); sc.collection.objects.link(o); sc.camera = o
eye = Vector((-19.0, -52.0, 2.3)); to = Vector((2.6, -2.0, 2.3)); o.location = eye; o.rotation_euler = (to - eye).to_track_quat("-Z", "Y").to_euler(); c.shift_y = .175; c.clip_end = 900

r = sc.render; r.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .02; cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces = 7; cy.transparent_max_bounces = 24; cy.sample_clamp_indirect = 6; cy.caustics_reflective = cy.caustics_refractive = False
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.exposure = args.exposure; r.resolution_x, r.resolution_y = args.width, args.height; r.image_settings.file_format = "PNG"; r.dither_intensity = 1.5; r.filepath = os.path.abspath(args.out)
if args.check:
    from bpy_extras.object_utils import world_to_camera_view as wcv
    dg = bpy.context.evaluated_depsgraph_get(); h = hall.evaluated_get(dg).data; print("[mosque] hall faces after cutting", len(h.polygons), "| porch", len(porch.evaluated_get(dg).data.polygons), "| objects", len(sc.objects), "| lights", sum(x.type == "LIGHT" for x in sc.objects))
    for n, p in (("minaret tip", (mx, my, 33.5)), ("dome top", (0, 0, 17)), ("front left foot", (-13, -11, 0)), ("front right foot", (13, -11, 0)), ("minaret foot", (mx, my, 0))):
        q = wcv(sc, o, Vector(p)); print(f"  {n:16s} x {q.x:.2f}  y {q.y:.2f}")
    sys.exit()
os.makedirs(os.path.dirname(r.filepath), exist_ok=True); t0 = time.time(); bpy.ops.render.render(write_still=True); print(f"[mosque] {args.width}x{args.height} in {time.time() - t0:.0f} s -> {r.filepath}")
