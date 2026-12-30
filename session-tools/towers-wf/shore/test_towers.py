"""The Kuwait Towers at night, rendered in Blender, as a website background.

    python3.13 tools/blender/render_towers.py --glb <kuwait-towers.glb> [--out <dir>] [--preview]

The towers come from the game's own model (tools/shots/export-towers, the same
mesh the game shows). Lit by a warm sodium fill from the Gulf side and a cool
sky, on a dark sea and a faint horizon. One still at 3840x2160.
"""
import argparse, math, os, sys
import time as _tm0; _T0 = _tm0.perf_counter()
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--out", default="press/renders/towers")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--time", choices=("night", "morning", "afternoon"), default="night", help="the light: night (default), morning (low warm sun, soft haze) or afternoon (high sun, blue sky)")
ap.add_argument("--azimuth", type=float, default=55.0, help="camera angle round the towers, degrees")
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
os.makedirs(args.out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.exposure = 0.4

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))
towers = [o for o in bpy.data.objects if o not in before and o.parent is None]
pts = []
for o in towers:
    for c in [o] + list(o.children_recursive):
        if c.type == "MESH":
            pts += [c.matrix_world @ Vector(v) for v in c.bound_box]
if not pts:
    print("[towers] no meshes in", args.glb)
    sys.exit(2)
mn = Vector(min(p[i] for p in pts) for i in range(3))
mx = Vector(max(p[i] for p in pts) for i in range(3))
H = mx.z - mn.z
# Stand the towers on the ground at the origin.
for o in towers:
    o.location.x -= (mn.x + mx.x) / 2
    o.location.y -= (mn.y + mx.y) / 2
    o.location.z -= mn.z
top = H
# ------------------------------------------------------------------ water and shore
# Replaces the old "Dark sea" block. Everything is in metres through `m`, so a scale model frames alike.
import random, bmesh
from mathutils import Matrix, Euler
m = H / 115.0
night, morning = args.time == "night", args.time == "morning"
rng = random.Random(11)
HAZE_LEN = {"night": 4500.0, "morning": 3000.0, "afternoon": 4500.0}[args.time] * m   # aerial-perspective length

# --- node helpers -----------------------------------------------------------------
def nd(nt, idname, props=None, ins=None):
    n = nt.nodes.new(idname)
    for k_, v_ in (props or {}).items():
        setattr(n, k_, v_)
    for k_, v_ in (ins or {}).items():
        if isinstance(v_, bpy.types.NodeSocket):
            nt.links.new(v_, n.inputs[k_])
        else:
            n.inputs[k_].default_value = v_
    return n
def mth(nt, op, a, b=None, c=None):
    return nd(nt, "ShaderNodeMath", {"operation": op}, {i: v_ for i, v_ in enumerate((a, b, c)) if v_ is not None}).outputs[0]
def mixc(nt, fac, a, b):          # colour mix; the RGBA sockets of ShaderNodeMix are 6 and 7, the result is output 2
    return nd(nt, "ShaderNodeMix", {"data_type": "RGBA"}, {0: fac, 6: a, 7: b}).outputs[2]
def mixf(nt, fac, a, b):
    return nd(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: fac, 2: a, 3: b}).outputs[0]
def ramp01(nt, v_, lo, hi, a=0.0, b=1.0):   # smoothstep lo..hi -> a..b, clamped
    return nd(nt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: v_, 1: lo, 2: hi, 3: a, 4: b}).outputs[0]
def rgb(c):
    return (c[0], c[1], c[2], 1.0)
def new_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    return mat, nt, nt.nodes["Principled BSDF"], nt.nodes["Material Output"]
def hazed(mat, bsdf, out):
    # Aerial perspective without a volume: far surfaces dissolve into whatever sky is behind them.
    # Shadow rays treat the material as solid, so they never have to run the shader.
    nt = mat.node_tree
    mat.use_transparent_shadow = False
    dist = nd(nt, "ShaderNodeCameraData").outputs["View Distance"]
    fade = mth(nt, "SUBTRACT", 1.0, mth(nt, "EXPONENT", mth(nt, "MULTIPLY", dist, -1.0 / HAZE_LEN)))
    mix = nd(nt, "ShaderNodeMixShader", ins={0: fade, 1: bsdf.outputs["BSDF"], 2: nd(nt, "ShaderNodeBsdfTransparent").outputs["BSDF"]})
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

# --- geography: one signed distance to the sea wall, shared by Python and by the shaders ---------
# The towers' own island becomes the head of a promontory (Ras Ajuza); a neck joins it to a rounded
# cape (Kuwait City) that lies behind the towers and a little to the right of the camera's view.
azr = math.radians(args.azimuth)
fx, fy = -math.sin(azr), math.cos(azr)                      # the camera's view direction on the ground
tilt = math.radians(24.0)
Lx, Ly = fx * math.cos(tilt) + fy * math.sin(tilt), fy * math.cos(tilt) - fx * math.sin(tilt)   # towards the land
HEAD_A, HEAD_B = 55.0 * m, 81.0 * m      # head ellipse (x, y): the model's island is 40 x 66, so a 15 m ring of promenade
NECK_R, D0, CAPE_R = 36.0 * m, 190.0 * m, 900.0 * m
ZT = 2.7 * m                             # ground level: just over the model's island rim (2.6 m), under its plaza (3.2 m)
def smin(a, b, k_):                      # the same formula as the Math node's SMOOTH_MIN
    h = max(k_ - abs(a - b), 0.0) / k_
    return min(a, b) - h * h * h * k_ / 6.0
def shore(x, y):                         # > 0 over the sea, < 0 on land, 0 on the sea wall's top edge
    u, v = x * Lx + y * Ly, y * Lx - x * Ly
    head = (math.hypot(x / HEAD_A, y / HEAD_B) - 1.0) * HEAD_A
    neck = math.hypot(min(u, 0.0), v) - NECK_R
    cape = math.hypot(min(u - (D0 + CAPE_R), 0.0), v) - CAPE_R
    return smin(smin(head, neck, 40.0 * m), cape, 70.0 * m)
def shore_nodes(nt):
    s = nd(nt, "ShaderNodeSeparateXYZ", ins={0: nd(nt, "ShaderNodeNewGeometry").outputs["Position"]})
    x, y = s.outputs["X"], s.outputs["Y"]
    def hyp(a, b):
        return mth(nt, "SQRT", mth(nt, "ADD", mth(nt, "MULTIPLY", a, a), mth(nt, "MULTIPLY", b, b)))
    u = mth(nt, "ADD", mth(nt, "MULTIPLY", x, Lx), mth(nt, "MULTIPLY", y, Ly))
    v = mth(nt, "SUBTRACT", mth(nt, "MULTIPLY", y, Lx), mth(nt, "MULTIPLY", x, Ly))
    head = mth(nt, "MULTIPLY", mth(nt, "SUBTRACT", hyp(mth(nt, "DIVIDE", x, HEAD_A), mth(nt, "DIVIDE", y, HEAD_B)), 1.0), HEAD_A)
    neck = mth(nt, "SUBTRACT", hyp(mth(nt, "MINIMUM", u, 0.0), v), NECK_R)
    cape = mth(nt, "SUBTRACT", hyp(mth(nt, "MINIMUM", mth(nt, "SUBTRACT", u, D0 + CAPE_R), 0.0), v), CAPE_R)
    return mth(nt, "SMOOTH_MIN", mth(nt, "SMOOTH_MIN", head, neck, 40.0 * m), cape, 70.0 * m)
def grad(x, y, e=0.5):
    gx, gy = shore(x + e, y) - shore(x - e, y), shore(x, y + e) - shore(x, y - e)
    l = math.hypot(gx, gy) or 1.0
    return gx / l, gy / l
def project(x, y):
    for _ in range(10):
        d_ = shore(x, y)
        gx, gy = grad(x, y)
        x, y = x - d_ * gx, y - d_ * gy
    return x, y
# Walk the sea wall from far inland on one flank, round the cape and the promontory, to far inland on the other.
BACK = D0 + CAPE_R + 3000.0 * m
x, y = project(BACK * Lx + CAPE_R * Ly, BACK * Ly - CAPE_R * Lx)
wall = []                                # (x, y, outward normal x, y, distance along the wall)
run = 0.0
for _ in range(20000):
    gx, gy = grad(x, y)
    wall.append((x, y, gx, gy, run))
    ds = 2.5 * m if math.hypot(x, y) < 460.0 * m else 25.0 * m
    x, y = project(x + gy * ds, y - gx * ds)
    run += ds
    if x * Lx + y * Ly > BACK and y * Lx - x * Ly > 0.0:
        break
print(f"[towers] sea wall {len(wall)} points, {run:.0f} m")

def add_mesh(name, verts, faces, mats, face_mat=None, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for mat in mats:
        me.materials.append(mat)
    if face_mat:
        me.polygons.foreach_set("material_index", face_mat)
    if uvs:
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", [c for p in uvs for c in p])
    me.update()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob

# --- the sea ----------------------------------------------------------------------
sea, nt, sb, out = new_mat("sea")
pos = nd(nt, "ShaderNodeNewGeometry").outputs["Position"]
dist = nd(nt, "ShaderNodeCameraData").outputs["View Distance"]
d = shore_nodes(nt)
# Two scales of wave in world metres: a long low swell and a short chop, each stretched along its crests.
wind = azr + math.radians(65.0)
def waves(size_along, size_across, turn, detail):
    mp = nd(nt, "ShaderNodeMapping", {"vector_type": "TEXTURE"}, {"Vector": pos, "Rotation": (0.0, 0.0, wind + turn), "Scale": (size_along, size_across, size_across)})
    return nd(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": mp.outputs["Vector"], "Scale": 1.0, "Detail": detail, "Roughness": 0.55, "Distortion": 0.3}).outputs["Fac"]
swell = waves(11.0 * m, 4.0 * m, 0.0, 2.0)
chop = waves(1.5 * m, 0.6 * m, math.radians(38.0), 3.0)
# Far away the waves are smaller than a pixel: fade the bump out and let roughness stand in for it,
# which keeps the sun's glitter path wide and smooth instead of noisy. A night photograph is a long
# exposure, which blurs the chop: less bump and more roughness, so the lamps draw soft streaks.
calm = 0.35 if night else 1.0
b1 = nd(nt, "ShaderNodeBump", ins={"Height": swell, "Distance": 0.40 * m, "Strength": ramp01(nt, dist, 500.0 * m, 5000.0 * m, 1.0, 0.0)})
b2 = nd(nt, "ShaderNodeBump", ins={"Height": chop, "Distance": 0.08 * m, "Strength": ramp01(nt, dist, 90.0 * m, 900.0 * m, calm, 0.0), "Normal": b1.outputs["Normal"]})
rough = ramp01(nt, dist, 90.0 * m, 1800.0 * m, 0.13 if night else 0.05, 0.28 if night else 0.24)
# Body colour: turquoise over the sandy shallows by the wall, deep blue-green offshore, in uneven patches.
patch = nd(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (55.0 * m), "Detail": 3.0}).outputs["Fac"]
shallow = mth(nt, "MULTIPLY", ramp01(nt, d, 3.0 * m, 170.0 * m, 1.0, 0.0), ramp01(nt, patch, 0.30, 0.70, 0.45, 1.0))
cr = nd(nt, "ShaderNodeValToRGB", ins={0: shallow})
dim = 0.10 if night else (0.75 if morning else 1.0)
stops = [(0.0, (0.006, 0.050, 0.080)), (0.45, (0.012, 0.120, 0.140)), (0.85, (0.045, 0.290, 0.260)), (1.0, (0.150, 0.340, 0.260))]
cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = stops[0][0], stops[-1][0]
for p_, c_ in stops[1:-1]:
    cr.color_ramp.elements.new(p_)
for el, (p_, c_) in zip(cr.color_ramp.elements, stops):
    el.color = rgb([ch * dim for ch in c_])
# A broken line of foam where the water meets the rocks.
fn = nd(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (1.6 * m), "Detail": 2.0}).outputs["Fac"]
foam = mth(nt, "MULTIPLY", ramp01(nt, d, 4.5 * m, 8.0 * m, 0.5, 0.0), ramp01(nt, fn, 0.40, 0.70))
nt.links.new(mixc(nt, foam, cr.outputs["Color"], rgb([0.60 * max(dim, 0.25)] * 3)), sb.inputs["Base Color"])
nt.links.new(mixf(nt, foam, rough, 0.5), sb.inputs["Roughness"])
nt.links.new(b2.outputs["Normal"], sb.inputs["Normal"])
sb.inputs["IOR"].default_value = 1.333
hazed(sea, sb, out)                       # the far sea melts into the sky: a soft horizon
bpy.ops.mesh.primitive_plane_add(size=1000.0 * H, location=(0, 0, 0))
bpy.context.active_object.data.materials.append(sea)

# --- land: ground, parapet, rock armour -----------------------------------------------------------
# Ground: zoned by distance from the wall. Promenade paving, then lawn, then the Gulf Road, then the city.
ground, nt, gb, out = new_mat("ground")
pos = nd(nt, "ShaderNodeNewGeometry").outputs["Position"]
w_in = mth(nt, "MULTIPLY", shore_nodes(nt), -1.0)
gn = nd(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (6.0 * m), "Detail": 4.0}).outputs["Fac"]
paving = nd(nt, "ShaderNodeTexBrick", ins={"Vector": pos, "Scale": 1.0 / (2.4 * m), "Color1": rgb((0.56, 0.50, 0.42)), "Color2": rgb((0.47, 0.42, 0.36)), "Mortar": rgb((0.30, 0.27, 0.24)), "Mortar Size": 0.012}).outputs["Color"]
lawn = mixc(nt, gn, rgb((0.045, 0.110, 0.022)), rgb((0.090, 0.170, 0.040)))
road = mixc(nt, gn, rgb((0.030, 0.030, 0.032)), rgb((0.050, 0.050, 0.052)))
city = mixc(nt, gn, rgb((0.300, 0.250, 0.190)), rgb((0.420, 0.370, 0.300)))
gcol = mixc(nt, ramp01(nt, w_in, 9.0 * m, 10.0 * m), paving, lawn)
gcol = mixc(nt, ramp01(nt, w_in, 30.0 * m, 30.6 * m), gcol, road)
gcol = mixc(nt, ramp01(nt, w_in, 52.0 * m, 52.6 * m), gcol, city)
nt.links.new(gcol, gb.inputs["Base Color"])
gb.inputs["Roughness"].default_value = 0.85
hazed(ground, gb, out)
# The ground is one polygon inside the wall's parapet.
INSET = 0.45 * m
rim = [(x - gx * INSET, y - gy * INSET, ZT) for x, y, gx, gy, _ in wall]
add_mesh("ground", rim, [list(range(len(rim) - 1, -1, -1))], [ground])

# Rock: grey armour stone, each boulder its own shade, dark and glossy where the sea wets it.
rock, nt, rb, out = new_mat("rock")
geo = nd(nt, "ShaderNodeNewGeometry")
rn = nd(nt, "ShaderNodeTexNoise", ins={"Vector": geo.outputs["Position"], "Scale": 1.0 / (0.5 * m), "Detail": 5.0}).outputs["Fac"]
shade = mixf(nt, 0.5, rn, geo.outputs["Random Per Island"])
rcol = mixc(nt, shade, rgb((0.105, 0.098, 0.090)), rgb((0.360, 0.330, 0.290)))
wet = ramp01(nt, nd(nt, "ShaderNodeSeparateXYZ", ins={0: geo.outputs["Position"]}).outputs["Z"], 0.25 * m, 0.9 * m, 1.0, 0.0)
nt.links.new(mixc(nt, wet, rcol, mixc(nt, 0.3, rgb((0.020, 0.024, 0.018)), rcol)), rb.inputs["Base Color"])
nt.links.new(mixf(nt, wet, 0.88, 0.38), rb.inputs["Roughness"])
nt.links.new(nd(nt, "ShaderNodeBump", ins={"Height": rn, "Distance": 0.06 * m, "Strength": 1.0}).outputs["Normal"], rb.inputs["Normal"])
hazed(rock, rb, out)
concrete, nt, cb, out = new_mat("concrete")
cb.inputs["Base Color"].default_value = (0.50, 0.48, 0.44, 1)
cb.inputs["Roughness"].default_value = 0.8
hazed(concrete, cb, out)
# The wall in section, lofted along the outline: parapet inside face, top, outside face, then the
# armour slope down under the water. (offset out from the wall, height, material)
SLOPE_OUT, SLOPE_TOP, SLOPE_FOOT = 8.5 * m, 2.1 * m, -1.5 * m
section = [(-INSET, ZT, 0), (-INSET, ZT + 0.85 * m, 0), (0.0, ZT + 0.85 * m, 0), (0.0, SLOPE_TOP, 1), (SLOPE_OUT, SLOPE_FOOT, 1)]
V, F, FM = [], [], []
for x, y, gx, gy, _ in wall:
    V += [(x + gx * o, y + gy * o, z) for o, z, _ in section]
ns = len(section)
for i in range(len(wall) - 1):
    for j in range(ns - 1):
        a = i * ns + j
        F.append((a, a + ns, a + ns + 1, a + 1))
        FM.append(section[j + 1][2])
add_mesh("seawall", V, F, [concrete, rock], FM)
# Boulders on the slope: four rows near the towers, big sparse low-poly ones along the far coast.
def ico(subdiv):                         # a unit icosphere's points and triangles, to stamp out as boulders
    b_ = bmesh.new()
    bmesh.ops.create_icosphere(b_, subdivisions=subdiv, radius=1.0)
    b_.verts.index_update()
    vs, fs = [v_.co.copy() for v_ in b_.verts], [tuple(v_.index for v_ in f.verts) for f in b_.faces]
    b_.free()
    return vs, fs
ICO = {True: ico(2), False: ico(1)}
V, F = [], []
nrock = 0
for i in range(len(wall) - 1):
    x0, y0, gx, gy, s0 = wall[i]
    x1, y1, _, _, s1 = wall[i + 1]
    near = math.hypot(x0, y0) < 320.0 * m
    if not near and math.hypot(x0, y0) > 1100.0 * m:
        continue
    step = 1.9 * m if near else 3.6 * m
    for k_ in range(int(s0 / step) + 1, int(s1 / step) + 1):          # every `step` metres of wall
        t = (k_ * step - s0) / (s1 - s0)
        for row in range(4 if near else 3):
            o = (0.8 + row * (2.1 if near else 2.9) + rng.uniform(-0.5, 0.5)) * m
            r = rng.uniform(0.75, 1.25) * (1.0 + 0.12 * row) * (1.0 if near else 1.5) * m
            px = x0 + (x1 - x0) * t + gx * o + rng.uniform(-0.5, 0.5) * m
            py = y0 + (y1 - y0) * t + gy * o + rng.uniform(-0.5, 0.5) * m
            pz = SLOPE_TOP + (SLOPE_FOOT - SLOPE_TOP) * o / SLOPE_OUT + rng.uniform(0.0, 0.35) * r
            mat4 = Matrix.Translation((px, py, pz)) @ Euler([rng.uniform(0.0, 6.283) for _ in range(3)]).to_matrix().to_4x4() @ Matrix.Diagonal((r, r * rng.uniform(0.65, 0.95), r * rng.uniform(0.5, 0.75), 1.0))
            vs, fs = ICO[near]
            base = len(V)
            V.extend(mat4 @ (v_ * rng.uniform(0.8, 1.2)) for v_ in vs)           # knock the corners about
            F.extend((a + base, b + base, c + base) for a, b, c in fs)
            nrock += 1
add_mesh("rocks", V, F, [rock])
print(f"[towers] {nrock} boulders, {len(F)} faces")

# --- corniche furniture: date palms and lamp posts, each kind one merged mesh ---------------------
def along(offset_in, spacing, max_r, phase=0.0, min_r=0.0):
    """Points every `spacing` metres along the wall, `offset_in` metres inland of it."""
    pts = []
    for i in range(len(wall) - 1):
        x0, y0, gx, gy, s0 = wall[i]
        x1, y1, _, _, s1 = wall[i + 1]
        for k_ in range(int((s0 - phase) / spacing) + 1, int((s1 - phase) / spacing) + 1):
            t = (k_ * spacing + phase - s0) / (s1 - s0)
            px, py = x0 + (x1 - x0) * t - gx * offset_in, y0 + (y1 - y0) * t - gy * offset_in
            if min_r <= math.hypot(px, py) < max_r and shore(px, py) < -0.6 * offset_in:
                pts.append((px, py, gx, gy))
    return pts

bark, nt, kb, out = new_mat("bark")
kb.inputs["Base Color"].default_value = (0.11, 0.08, 0.055, 1)
kb.inputs["Roughness"].default_value = 0.95
hazed(bark, kb, out)
# Fronds: a strip with the leaflets cut out of it by alpha, so a 20-quad frond reads as a feather.
frond, nt, fb, out = new_mat("frond")
uv = nd(nt, "ShaderNodeSeparateXYZ", ins={0: nd(nt, "ShaderNodeUVMap").outputs["UV"]})
across = mth(nt, "ABSOLUTE", uv.outputs["Y"])
leaflet = mth(nt, "GREATER_THAN", mth(nt, "FRACT", mth(nt, "MULTIPLY", mth(nt, "ADD", uv.outputs["X"], mth(nt, "MULTIPLY", across, 0.45 * m)), 4.5 / m)), 0.45)
nt.links.new(mth(nt, "MAXIMUM", leaflet, mth(nt, "LESS_THAN", across, 0.10)), fb.inputs["Alpha"])
nt.links.new(mixc(nt, across, rgb((0.060, 0.105, 0.030)), rgb((0.035, 0.085, 0.022))), fb.inputs["Base Color"])
fb.inputs["Roughness"].default_value = 0.45
hazed(frond, fb, out)
V, F, FM, UV = [], [], [], []
def quad(a, b, c, d_, mat_i, uvs=((0, 0),) * 4):
    F.append((a, b, c, d_))
    FM.append(mat_i)
    UV.extend(uvs)
def palm(px, py, height):
    lean = rng.uniform(0.0, 6.283)
    bend = rng.uniform(0.0, 0.09) * height
    rings = []
    for k_ in range(6):                                  # trunk: five tapering six-sided segments
        t = k_ / 5.0
        cx, cy, r = px + math.cos(lean) * bend * t * t, py + math.sin(lean) * bend * t * t, (0.30 - 0.11 * t) * m
        rings.append(len(V))
        V.extend((cx + math.cos(a * 1.0472) * r, cy + math.sin(a * 1.0472) * r, ZT + height * t) for a in range(6))
    for k_ in range(5):
        for a in range(6):
            b = (a + 1) % 6
            quad(rings[k_] + a, rings[k_] + b, rings[k_ + 1] + b, rings[k_ + 1] + a, 0)
    top = Vector((px + math.cos(lean) * bend, py + math.sin(lean) * bend, ZT + height))
    nfr = 22
    for i in range(nfr):                                 # crown: young fronds upright, old ones hanging
        phi = i * 2.39996 + rng.uniform(-0.3, 0.3)
        elev = math.radians(78.0 - 110.0 * (i / (nfr - 1)) ** 0.9 + rng.uniform(-8.0, 8.0))
        droop = math.radians(rng.uniform(55.0, 95.0))
        length = rng.uniform(3.3, 4.6) * m
        side = Vector((-math.sin(phi), math.cos(phi), 0.0))
        p = top.copy()
        base = len(V)
        for k_ in range(6):
            t = k_ / 5.0
            e = elev - droop * t ** 1.5
            dirv = Vector((math.cos(phi) * math.cos(e), math.sin(phi) * math.cos(e), math.sin(e)))
            up = side.cross(dirv)
            wdt = 0.62 * m * math.sin(math.pi * (0.12 + 0.88 * t)) ** 0.7
            V.extend((tuple(p - side * wdt * 0.9 + up * wdt * 0.42), tuple(p), tuple(p + side * wdt * 0.9 + up * wdt * 0.42)))
            p += dirv * (length / 5.0)
        for k_ in range(5):
            a, u0, u1 = base + k_ * 3, k_ / 5.0 * length, (k_ + 1) / 5.0 * length
            quad(a, a + 1, a + 4, a + 3, 1, ((u0, -1), (u0, 0), (u1, 0), (u1, -1)))
            quad(a + 1, a + 2, a + 5, a + 4, 1, ((u0, 0), (u0, 1), (u1, 1), (u1, 0)))
palm_pts = along(6.5 * m, 15.0 * m, 175.0 * m) + along(13.0 * m, 19.0 * m, 950.0 * m, min_r=175.0 * m) + along(41.0 * m, 23.0 * m, 950.0 * m, phase=9.0 * m, min_r=230.0 * m)
for px, py, _, _ in palm_pts:
    palm(px + rng.uniform(-1.5, 1.5) * m, py + rng.uniform(-1.5, 1.5) * m, rng.uniform(7.0, 11.0) * m)
add_mesh("palms", V, F, [bark, frond], FM, UV)
print(f"[towers] {len(palm_pts)} palms, {len(F)} faces")

# Lamp posts: a 9 m pole with two arms along the promenade. The heads glow at night; the light they
# cast comes from point lamps that share one datablock, so the light tree samples them cheaply.
pole, nt, pb, out = new_mat("pole")
pb.inputs["Base Color"].default_value = (0.10, 0.11, 0.12, 1)
pb.inputs["Metallic"].default_value = 0.6
pb.inputs["Roughness"].default_value = 0.5
SODIUM = (1.0, 0.60, 0.24)
glow, nt, eb, out = new_mat("lamp-head")
eb.inputs["Base Color"].default_value = (0.75, 0.75, 0.72, 1)
eb.inputs["Emission Color"].default_value = rgb(SODIUM)
eb.inputs["Emission Strength"].default_value = 60.0 if night else 0.0
glow.cycles.emission_sampling = "NONE"
V, F, FM = [], [], []
def box(cx, cy, cz, hx, hy, hz, ax, ay, mat_i):          # a box with its x axis along the unit vector (ax, ay)
    b = len(V)
    for sx, sy, sz in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)):
        V.append((cx + ax * sx * hx - ay * sy * hy, cy + ay * sx * hx + ax * sy * hy, cz + sz * hz))
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        F.append(tuple(b + i for i in f))
        FM.append(mat_i)
LAMP_H = 9.0 * m
lamp_pts = along(3.5 * m, 30.0 * m, 175.0 * m, phase=7.0 * m) + along(4.0 * m, 34.0 * m, 950.0 * m, phase=5.0 * m, min_r=175.0 * m) + along(47.0 * m, 42.0 * m, 950.0 * m, phase=20.0 * m, min_r=230.0 * m)
for px, py, gx, gy in lamp_pts:
    tx, ty = -gy, gx                                     # along the wall
    box(px, py, ZT + LAMP_H / 2, 0.09 * m, 0.09 * m, LAMP_H / 2, tx, ty, 0)
    box(px, py, ZT + LAMP_H, 1.25 * m, 0.05 * m, 0.05 * m, tx, ty, 0)
    for sgn in (-1.0, 1.0):
        box(px + tx * sgn * 1.3 * m, py + ty * sgn * 1.3 * m, ZT + LAMP_H - 0.02 * m, 0.38 * m, 0.16 * m, 0.07 * m, tx, ty, 1)
add_mesh("lamps", V, F, [pole, glow], FM)
if night:
    lamp_light = bpy.data.lights.new("corniche", "POINT")
    lamp_light.energy, lamp_light.color, lamp_light.shadow_soft_size = 2600.0 * m * m, SODIUM, 0.25 * m
    for px, py, _, _ in lamp_pts:
        if math.hypot(px, py) < 520.0 * m:
            lo = bpy.data.objects.new("corniche", lamp_light)
            sc.collection.objects.link(lo)
            lo.location = (px, py, ZT + LAMP_H - 0.35 * m)
print(f"[towers] {len(lamp_pts)} lamp posts")

# --- the city behind: boxes on a street grid, low by the shore and rising inland ------------------
# Windows come from the walls' UVs, which are in metres: a 3.1 x 3.4 m grid, each cell lit or dark by
# white noise. u also carries the building's number (x 256), so every building gets its own pattern.
city_m, nt, yb, out = new_mat("city")
uv = nd(nt, "ShaderNodeSeparateXYZ", ins={0: nd(nt, "ShaderNodeUVMap").outputs["UV"]})
u_, v_ = mth(nt, "DIVIDE", uv.outputs["X"], 3.1 * m), mth(nt, "DIVIDE", uv.outputs["Y"], 3.4 * m)
fu, fv = mth(nt, "FRACT", u_), mth(nt, "FRACT", v_)
win = mth(nt, "MULTIPLY", mth(nt, "MULTIPLY", mth(nt, "GREATER_THAN", fu, 0.2), mth(nt, "LESS_THAN", fu, 0.8)), mth(nt, "MULTIPLY", mth(nt, "GREATER_THAN", fv, 0.3), mth(nt, "LESS_THAN", fv, 0.82)))
win = mth(nt, "MULTIPLY", win, mth(nt, "GREATER_THAN", v_, 1.0))          # no windows on the roof (v < 0) or the ground floor
cell = nd(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "2D"}, {"Vector": nd(nt, "ShaderNodeCombineXYZ", ins={"X": mth(nt, "FLOOR", u_), "Y": mth(nt, "FLOOR", v_)}).outputs["Vector"]})
bld = nd(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "1D"}, {"W": mth(nt, "FLOOR", mth(nt, "DIVIDE", uv.outputs["X"], 256.0 * m))})
tone = nd(nt, "ShaderNodeSeparateXYZ", ins={0: bld.outputs["Color"]})
glass = mth(nt, "GREATER_THAN", tone.outputs["X"], 0.72)                  # about one building in four is curtain wall
wallc = mixc(nt, glass, mixc(nt, tone.outputs["Y"], rgb((0.40, 0.34, 0.27)), rgb((0.62, 0.60, 0.56))), rgb((0.36, 0.46, 0.54)))
nt.links.new(mixc(nt, mth(nt, "MULTIPLY", win, 0.8), wallc, rgb((0.07, 0.10, 0.13))), yb.inputs["Base Color"])
nt.links.new(mixf(nt, mth(nt, "MAXIMUM", win, glass), 0.85, 0.14), yb.inputs["Roughness"])
nt.links.new(mth(nt, "MULTIPLY", glass, 0.75), yb.inputs["Metallic"])     # curtain walls mirror the sky
if night:
    lit = mth(nt, "MULTIPLY", win, mth(nt, "GREATER_THAN", cell.outputs["Value"], 0.66))
    rnd = nd(nt, "ShaderNodeSeparateXYZ", ins={0: cell.outputs["Color"]})
    nt.links.new(mixc(nt, rnd.outputs["Y"], rgb((1.0, 0.62, 0.28)), rgb((0.80, 0.90, 1.0))), yb.inputs["Emission Color"])
    nt.links.new(mth(nt, "MULTIPLY", lit, mth(nt, "MULTIPLY_ADD", rnd.outputs["Z"], 2.6, 0.4)), yb.inputs["Emission Strength"])
    city_m.cycles.emission_sampling = "NONE"             # the windows are seen, not sampled as lights
hazed(city_m, yb, out)
V, F, FM, UV = [], [], [], []
nb = 0
def building(cx, cy, hw, hd, height, yaw):
    global nb
    b, ca, sa = len(V), math.cos(yaw), math.sin(yaw)
    foot = [(cx + ca * sx * hw - sa * sy * hd, cy + sa * sx * hw + ca * sy * hd) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V.extend([(x, y, ZT) for x, y in foot] + [(x, y, ZT + height) for x, y in foot])
    for k_ in range(4):
        j = (k_ + 1) % 4
        u0 = (nb * 256.0 + k_ * 64.0) * m
        u1 = u0 + 2.0 * (hw if k_ % 2 == 0 else hd)
        quad(b + k_, b + j, b + 4 + j, b + 4 + k_, 0, ((u0, 0), (u1, 0), (u1, height), (u0, height)))
    quad(b + 4, b + 5, b + 6, b + 7, 0, ((nb * 256.0 * m, -9.0 * m),) * 4)
    nb += 1
CELL = 62.0 * m
yaw0 = math.atan2(Ly, Lx)
for iu in range(int((D0 + 200.0 * m) / CELL), int((D0 + CAPE_R + 2600.0 * m) / CELL)):
    for iv in range(-int(CAPE_R / CELL), int(CAPE_R / CELL) + 1):
        uu, vv = (iu + rng.uniform(-0.25, 0.25)) * CELL, (iv + rng.uniform(-0.25, 0.25)) * CELL
        cx, cy = uu * Lx - vv * Ly, uu * Ly + vv * Lx
        inland = -shore(cx, cy)
        if inland < 230.0 * m or rng.random() < 0.42:
            continue
        tall = min(1.0, (inland - 230.0 * m) / (1300.0 * m))
        height = rng.uniform(8.0, 17.0) + rng.random() ** 2.5 * 95.0 * tall
        if inland > 700.0 * m and vv < 0.0 and rng.random() < 0.06:      # a few glass towers, the Sharq side
            height = rng.uniform(140.0, 300.0)
        hw = rng.uniform(9.0, 22.0) * (0.75 if height > 80.0 else 1.0)
        building(cx, cy, hw * m, rng.uniform(9.0, 22.0) * m, height * m, yaw0 + rng.uniform(-0.12, 0.12))
add_mesh("city", V, F, [city_m], FM, UV)
print(f"[towers] {nb} buildings")

# The model's own island: its rim is now inside the ground, and its plaza takes the promenade's paving colour.
for o in towers:
    for c in [o] + list(o.children_recursive):
        if c.type != "MESH":
            continue
        bb = [c.matrix_world @ Vector(p_) for p_ in c.bound_box]
        ext = [max(p_[i] for p_ in bb) - min(p_[i] for p_ in bb) for i in range(3)]
        if ext[2] < 4.0 * m and max(ext[0], ext[1]) > 60.0 * m:
            for slot in c.material_slots:
                pbsdf = slot.material.node_tree.nodes["Principled BSDF"]
                pbsdf.inputs["Base Color"].default_value = (0.42, 0.38, 0.32, 1)
                pbsdf.inputs["Roughness"].default_value = 0.8
                print("[towers] plaza paving on", c.name, slot.material.name)
print(f"[towers] shore built: {nrock} boulders, {len(palm_pts)} palms, {len(lamp_pts)} lamp posts, {nb} buildings")
# Sodium fill from the land side, a cool sky light, and a little haze.
def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
print(f"[towers] model {mx.x - mn.x:.1f} x {mx.y - mn.y:.1f} x {H:.1f} m")
# Everything below is sized from the model's height, so a scale model and a full-size one frame alike.
k = H * H
world = bpy.data.worlds.new("Sky")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
if args.time == "night":
    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), 45.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("rim", (1.6 * H, 0.8 * H, 0.7 * H), (0, 0, 0.55 * H), 12.0 * k, 0.5 * H, (0.55, 0.7, 1.0))
    area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
    # Night sky: near black overhead, a warm city glow low on the horizon.
    tc = wn.nodes.new("ShaderNodeTexCoord")
    sp = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.16, 0.07, 0.02, 1)
    ramp.color_ramp.elements[1].position = 0.22
    ramp.color_ramp.elements[1].color = (0.004, 0.008, 0.02, 1)
    wn.links.new(tc.outputs["Generated"], sp.inputs[0])
    wn.links.new(sp.outputs[2], ramp.inputs["Fac"])
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
else:
    # Daylight: a gradient sky and a sun. Morning is a low warm sun from the sea side with a pale
    # hazy horizon; afternoon is a high sun and a deeper blue.
    morning = args.time == "morning"
    tc = wn.nodes.new("ShaderNodeTexCoord")
    sp = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (1.0, 0.72, 0.5, 1) if morning else (0.72, 0.84, 0.95, 1)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (0.30, 0.52, 0.85, 1) if morning else (0.10, 0.32, 0.78, 1)
    wn.links.new(tc.outputs["Generated"], sp.inputs[0])
    wn.links.new(sp.outputs[2], ramp.inputs["Fac"])
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.9 if morning else 1.2
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 3.0 if morning else 5.0
    sun.color = (1.0, 0.82, 0.62) if morning else (1.0, 0.97, 0.92)
    sun.angle = math.radians(2.0)
    so = bpy.data.objects.new("Sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(74 if morning else 38), 0, math.radians(120 if morning else -40))
    sc.view_settings.exposure = -0.6 if morning else -0.9
# The camera: low across the water and off to one side, so the three towers stand apart.
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 35
cam_d.sensor_width = 36
cam_d.clip_end = 2000.0 * H
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
az = math.radians(args.azimuth)
loc = Vector((math.sin(az) * 2.3 * H, -math.cos(az) * 2.3 * H, 0.12 * H))
aim = Vector((0.0, 0.0, 0.5 * H))
cam.location = loc
cam.rotation_euler = (aim - loc).to_track_quat("-Z", "Y").to_euler()
# test-only hooks (not part of the main block)
if os.environ.get("ZOOM"):
    x0, y0, x1, y1 = [float(v) for v in os.environ["ZOOM"].split(",")]
    sc.render.resolution_x, sc.render.resolution_y = 3840, 2160
    sc.render.use_border, sc.render.use_crop_to_border = True, True
    sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = x0, y0, x1, y1
if os.environ.get("GLITTER") and morning:
    # OPTIONAL CHANGE under test: a low sun ahead of the camera and to its left, over the open sea
    sa, se = azr + math.radians(20.0), math.radians(9.0)
    so.rotation_euler = Vector((-math.sin(sa) * math.cos(se), math.cos(sa) * math.cos(se), math.sin(se))).to_track_quat("Z", "Y").to_euler()
import time as _tm
print("[towers] python wall-clock so far", round(_tm.perf_counter() - _T0, 1), "s")
path = os.path.abspath(os.path.join(args.out, f"kuwait-towers-{args.time}.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path)
