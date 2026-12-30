"""The game's night sky, or its afternoon sky, as one hero picture, rendered in Blender.

    python3.13 tools/blender/render_sky_night.py --towers <kuwait-towers.glb> [--time night|afternoon] [--out DIR] [--preview]

The dome is the game's (render_sky.py, which has its keyframes in linear light): the same zenith and
horizon colours and the same amber glow hugging the skyline. What is only for the picture:

  stars     three sizes of them, each a soft point with its own colour temperature and most of them
            faint, thinning into the haze. render_sky.py's are all one size, which reads as a pattern.
  moon      a real 0.9 degree disc with maria, and a halo that is gone in six degrees.
  below     the skyline as a thin silhouette over still water, for scale: the game's own towers, and
            plain blocks with a few lit windows.

The picture is of the sky, so the land is kept under a fifth of the frame.

--time afternoon is the game's half past four: its "gold" keyframe (the same colours again), the sun at the
game's 22 degrees with a small white core, high soft cloud, and the same shore seen through the dust that
hangs over Kuwait on such a day.
"""
import argparse, math, os, random, sys
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--towers", default="", help="kuwait-towers.glb (tools/shots/export-towers.mjs)")
ap.add_argument("--out", default="press/renders/sky")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--time", choices=("night", "afternoon"), default="night")
ap.add_argument("--exposure", type=float, default=None)
ap.add_argument("--preview", action="store_true", help="960x540 at 14 samples: the sky itself has no noise")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 14

TOP, HORIZON, GLOW, GLOW_H = (0.026, 0.030, 0.042), (0.056, 0.064, 0.085), (0.085, 0.046, 0.010), 0.16   # render_sky.py, night
YAW, LENS = 90.0, 25.0
MOON_AZ, MOON_EL = 67.0, 23.0
NIGHT = args.time == "night"
if not NIGHT:
    TOP, HORIZON, GLOW, GLOW_H = (0.13, 0.26, 0.60), (0.80, 0.70, 0.55), (0.58, 0.35, 0.13), 0.30
    MOON_AZ, MOON_EL = 109.0, 21.0        # the sun
if args.exposure is None:
    args.exposure = 0.95 if NIGHT else 0.22

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
nt = w.node_tree; nt.nodes.clear()

def node(kind, props=None, ins=None):
    n = nt.nodes.new(kind)
    for k, v in (props or {}).items():
        setattr(n, k, v)
    for k, v in (ins or {}).items():
        s = n.inputs[k]
        if hasattr(v, "is_output"): nt.links.new(v, s)
        else: s.default_value = v
    return n
def m(op, a, b=None, c=None):
    return node("ShaderNodeMath", {"operation": op}, {i: v for i, v in enumerate((a, b, c)) if v is not None}).outputs[0]
def smooth(x, lo, hi, a=0.0, b=1.0):
    return node("ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: x, 1: lo, 2: hi, 3: a, 4: b}).outputs[0]
def mix(a, b, f, mode="MIX"):
    f4 = lambda c: (*c, 1.0) if isinstance(c, tuple) and len(c) == 3 else c
    return node("ShaderNodeMix", {"data_type": "RGBA", "blend_type": mode}, {0: f, 6: f4(a), 7: f4(b)}).outputs[2]
def add(a, b):
    return mix(a, b, 1.0, "ADD")
def tint(colour, value):
    return node("ShaderNodeVectorMath", {"operation": "SCALE"}, {0: colour, "Scale": value}).outputs[0]
def dot(a, b):
    return node("ShaderNodeVectorMath", {"operation": "DOT_PRODUCT"}, {0: a, 1: b}).outputs["Value"]

d = node("ShaderNodeVectorMath", {"operation": "NORMALIZE"}, {0: node("ShaderNodeNewGeometry").outputs["Position"]}).outputs[0]
up = node("ShaderNodeSeparateXYZ", ins={0: d}).outputs["Z"]
h = node("ShaderNodeMath", {"operation": "MULTIPLY", "use_clamp": True}, {0: up, 1: 1900.0 / 600.0}).outputs[0]
sky = mix(HORIZON, TOP, smooth(h, 0.0, 0.6))
if NIGHT:
    # A clear night over the Gulf is blue overhead; the game's grade puts that in, here it is in the light.
    sky = mix(sky, (0.50, 0.74, 1.55), smooth(up, 0.02, 0.6, 0.35, 0.85), "MULTIPLY")
    sky = add(sky, tint((*GLOW,), m("SUBTRACT", 1.0, smooth(h, 0.0, GLOW_H))))
    # The city's own light in the dust, broken up so the band is air and not a gradient.
    drift = node("ShaderNodeTexNoise", ins={"Vector": node("ShaderNodeVectorMath", {"operation": "MULTIPLY"}, {0: d, 1: (2.0, 2.0, 16.0)}).outputs[0], "Scale": 1.6, "Detail": 5.0}).outputs["Fac"]
    low = m("SUBTRACT", 1.0, smooth(up, 0.0, 0.17))
    sky = add(sky, tint((0.115, 0.052, 0.022), m("MULTIPLY", m("POWER", low, 2.0), smooth(drift, 0.25, 0.75, 0.55, 1.1))))
    thin = smooth(node("ShaderNodeTexNoise", ins={"Vector": node("ShaderNodeVectorMath", {"operation": "MULTIPLY"}, {0: d, 1: (1.4, 3.2, 7.0)}).outputs[0], "Scale": 1.9, "Detail": 6.0, "Roughness": 0.55}).outputs["Fac"], 0.52, 0.80)
    veil = m("MULTIPLY", thin, m("MULTIPLY", smooth(up, 0.05, 0.22), m("SUBTRACT", 1.0, smooth(up, 0.42, 0.75))))
    sky = add(sky, tint((0.030, 0.034, 0.048), veil))

    clear = m("MULTIPLY", smooth(up, 0.05, 0.42), m("SUBTRACT", 1.0, m("MULTIPLY", veil, 0.75)))
    def stars(scale, size, keep, gain, seed):
        """One size of star: a soft point in some of the cells of a cell pattern, its brightness and its warmth from the cell."""
        p = node("ShaderNodeVectorMath", {"operation": "ADD"}, {0: d, 1: (seed, seed * 0.37, -seed * 0.71)}).outputs[0]
        v = node("ShaderNodeTexVoronoi", {"voronoi_dimensions": "3D", "feature": "F1"}, {"Vector": p, "Scale": scale})
        c = node("ShaderNodeSeparateColor", ins={0: v.outputs["Color"]})
        core = m("POWER", smooth(v.outputs["Distance"], size, 0.0), 2.2)
        lit = m("GREATER_THAN", c.outputs[0], 1.0 - keep)
        # Most stars are faint: the fourth power of an even draw leaves a handful bright.
        power = m("ADD", 0.10, m("POWER", c.outputs[1], 4.0))
        colour = mix((1.0, 0.80, 0.60), (0.70, 0.83, 1.0), smooth(c.outputs[2], 0.12, 0.62))
        return tint(colour, m("MULTIPLY", m("MULTIPLY", m("MULTIPLY", core, lit), power), m("MULTIPLY", clear, gain)))
    sky = add(sky, stars(330.0, 0.30, 0.16, 0.75, 3.1))
    sky = add(sky, stars(150.0, 0.21, 0.13, 1.8, 11.7))
    sky = add(sky, stars(62.0, 0.125, 0.09, 4.5, 23.9))
    # The galaxy: a band, and a darker lane down it. Kuwait is a bright city: it is only just there.
    band = m("ABSOLUTE", dot(d, Vector((0.62, -0.30, 0.52)).normalized()))
    g = node("ShaderNodeTexNoise", ins={"Vector": d, "Scale": 4.2, "Detail": 8.0, "Roughness": 0.62}).outputs["Fac"]
    milk = m("MULTIPLY", m("POWER", m("SUBTRACT", 1.0, smooth(band, 0.0, 0.34)), 1.5), smooth(g, 0.34, 0.74, 0.12, 1.0))
    sky = add(sky, tint((0.026, 0.030, 0.044), m("MULTIPLY", milk, clear)))

    a, e = math.radians(MOON_AZ), math.radians(MOON_EL)
    moon = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    # Measured on the picture's own plane, not on the dome: off to the side of a wide lens a round moon
    # is drawn as an egg, and nobody has seen the moon as an egg.
    sep = node("ShaderNodeSeparateXYZ", ins={0: d})
    px = m("SUBTRACT", m("DIVIDE", sep.outputs["X"], m("MAXIMUM", sep.outputs["Y"], 0.05)), moon.x / moon.y)
    pz = m("SUBTRACT", m("DIVIDE", sep.outputs["Z"], m("MAXIMUM", sep.outputs["Y"], 0.05)), moon.z / moon.y)
    away = m("DIVIDE", m("SQRT", m("ADD", m("MULTIPLY", px, px), m("MULTIPLY", pz, pz))), math.tan(math.radians(1.0)))   # degrees from its middle
    disc = smooth(away, 1.03, 0.97)
    sea = node("ShaderNodeTexNoise", ins={"Vector": d, "Scale": 46.0, "Detail": 4.0}).outputs["Fac"]
    face = tint((1.0, 0.95, 0.86), smooth(sea, 0.36, 0.62, 0.50, 1.0))
    halo = m("MULTIPLY", m("DIVIDE", 1.0, m("ADD", 1.0, m("POWER", m("DIVIDE", away, 1.25), 2.0))), m("SUBTRACT", 1.0, smooth(away, 1.0, 7.0)))
    sky = add(sky, tint((0.36, 0.38, 0.42), m("MULTIPLY", halo, 0.50)))
    sky = mix(sky, tint(face, 1.55), disc)
else:
    a, e = math.radians(MOON_AZ), math.radians(MOON_EL)
    moon = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))      # the sun, in the afternoon
    # Dust: thickest at the horizon, pale gold on the sun's side and a cooler grey away from it.
    toward = m("MAXIMUM", dot(d, moon), 0.0)
    dust = m("SUBTRACT", 1.0, smooth(up, 0.0, 0.34))
    gold = mix((0.74, 0.60, 0.46), (1.12, 0.78, 0.42), smooth(toward, 0.40, 0.98))
    sky = mix(sky, (0.40, 0.52, 0.72), 0.30)              # the dust is overhead too: the blue is a pale one
    sky = mix(sky, gold, m("MULTIPLY", m("POWER", dust, 1.35), 0.88))
    sky = add(sky, tint((0.10, 0.060, 0.022), m("SUBTRACT", 1.0, smooth(h, 0.0, GLOW_H))))
    # High cloud in long soft sheets, lit through from the sun's side.
    flat = node("ShaderNodeCombineXYZ", ins={0: m("DIVIDE", node("ShaderNodeSeparateXYZ", ins={0: d}).outputs["X"], m("ADD", up, 0.10)), 1: m("DIVIDE", node("ShaderNodeSeparateXYZ", ins={0: d}).outputs["Y"], m("ADD", up, 0.10))}).outputs[0]
    turned = node("ShaderNodeMapping", ins={"Vector": flat, "Rotation": (0.0, 0.0, 0.42), "Scale": (0.42, 1.55, 1.0)}).outputs[0]
    n1 = node("ShaderNodeTexNoise", ins={"Vector": turned, "Scale": 1.5, "Detail": 7.0, "Roughness": 0.58, "Distortion": 0.35}).outputs["Fac"]
    n2 = node("ShaderNodeTexNoise", ins={"Vector": turned, "Scale": 0.45, "Detail": 2.0}).outputs["Fac"]
    cloud = m("MULTIPLY", m("MULTIPLY", smooth(n1, 0.44, 0.80), smooth(n2, 0.38, 0.62)), smooth(up, 0.05, 0.26))
    white = mix((0.86, 0.86, 0.90), (1.55, 1.30, 0.98), smooth(toward, 0.55, 1.0))
    sky = mix(sky, white, m("MULTIPLY", cloud, 0.62))
    sep = node("ShaderNodeSeparateXYZ", ins={0: d})
    px = m("SUBTRACT", m("DIVIDE", sep.outputs["X"], m("MAXIMUM", sep.outputs["Y"], 0.05)), moon.x / moon.y)
    pz = m("SUBTRACT", m("DIVIDE", sep.outputs["Z"], m("MAXIMUM", sep.outputs["Y"], 0.05)), moon.z / moon.y)
    away = m("DIVIDE", m("SQRT", m("ADD", m("MULTIPLY", px, px), m("MULTIPLY", pz, pz))), math.tan(math.radians(1.0)))
    glow = m("ADD", m("MULTIPLY", m("DIVIDE", 1.0, m("ADD", 1.0, m("POWER", m("DIVIDE", away, 1.5), 2.0))), 2.0), m("MULTIPLY", m("DIVIDE", 1.0, m("ADD", 1.0, m("POWER", m("DIVIDE", away, 9.0), 2.0))), 0.34))
    sky = add(sky, tint((1.0, 0.80, 0.52), glow))
    sky = add(sky, tint((1.0, 0.93, 0.80), m("MULTIPLY", smooth(away, 0.66, 0.44), 26.0)))
bg = node("ShaderNodeBackground", ins={"Color": sky})
nt.links.new(bg.outputs[0], node("ShaderNodeOutputWorld").inputs["Surface"])

def material(name, base, rough, emit=None, strength=0.0):
    x = bpy.data.materials.new(name); x.use_nodes = True
    b = x.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return x
def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); me.materials.append(mat); sc.collection.objects.link(o); return o

# Still water to the horizon, just broken enough for the moon to lie down in it.
water = material("water", (0.004, 0.008, 0.013) if NIGHT else (0.020, 0.045, 0.055), 0.07 if NIGHT else 0.11)
wn = water.node_tree; tex = wn.nodes.new("ShaderNodeTexNoise"); mp = wn.nodes.new("ShaderNodeMapping"); co = wn.nodes.new("ShaderNodeNewGeometry"); bump = wn.nodes.new("ShaderNodeBump")
mp.inputs["Scale"].default_value = (0.10, 0.42, 1.0); tex.inputs["Scale"].default_value = 1.0; tex.inputs["Detail"].default_value = 4.0
bump.inputs["Strength"].default_value = 0.32; bump.inputs["Distance"].default_value = 0.35
wn.links.new(co.outputs["Position"], mp.inputs["Vector"]); wn.links.new(mp.outputs[0], tex.inputs["Vector"]); wn.links.new(tex.outputs["Fac"], bump.inputs["Height"]); wn.links.new(bump.outputs[0], wn.nodes["Principled BSDF"].inputs["Normal"])
R = 30000.0
mesh("water", [(-R, -200, 0), (R, -200, 0), (R, R, 0), (-R, R, 0)], [(0, 1, 2, 3)], water)

# The skyline, about 2.6 km off: dark, with a few windows lit and one red lamp on whatever is tall.
rnd = random.Random(7)
def hazed(name, base, rough, far):
    """A surface seen through `far` of the afternoon's dust (0 none, 1 gone)."""
    x = material(name, base, rough); t = x.node_tree; out = t.nodes["Material Output"]; b = t.nodes["Principled BSDF"]
    air = t.nodes.new("ShaderNodeEmission"); air.inputs[0].default_value = (0.84, 0.64, 0.42, 1); mixer = t.nodes.new("ShaderNodeMixShader"); mixer.inputs[0].default_value = far
    t.links.new(b.outputs[0], mixer.inputs[1]); t.links.new(air.outputs[0], mixer.inputs[2]); t.links.new(mixer.outputs[0], out.inputs["Surface"]); return x
dark = material("city", (0.010, 0.012, 0.017), 0.9) if NIGHT else hazed("city", (0.26, 0.22, 0.18), 0.9, 0.52)
farther = [dark] if NIGHT else [dark, hazed("city2", (0.26, 0.22, 0.18), 0.9, 0.66), hazed("city3", (0.26, 0.22, 0.18), 0.9, 0.79)]
warm, cool, red = material("warm", (0, 0, 0), 1, (1.0, 0.62, 0.28), 0.95), material("cool", (0, 0, 0), 1, (0.72, 0.86, 1.0), 0.7), material("red", (0, 0, 0), 1, (1.0, 0.05, 0.02), 14.0)
lampm = material("lamp", (0, 0, 0), 1, (1.0, 0.72, 0.40), 7.0)
V, F, WV, WF, CV, CF, RV, RF, LV, LF = [[] for _ in range(10)]
def box(V, F, x0, x1, y0, y1, z0, z1):
    n = len(V); V += [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    F += [(n, n + 1, n + 5, n + 4), (n + 1, n + 2, n + 6, n + 5), (n + 2, n + 3, n + 7, n + 6), (n + 3, n, n + 4, n + 7), (n + 4, n + 5, n + 6, n + 7)]
def quad(V, F, x0, x1, y, z0, z1):
    n = len(V); V += [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]; F.append((n, n + 1, n + 2, n + 3))
FAR = 2600.0
x = -2900.0
while x < 2900.0:
    wide = rnd.uniform(26, 62)
    core = math.exp(-((x - 560) / 520) ** 2) + 0.35 * math.exp(-((x + 1500) / 420) ** 2)
    tall = rnd.uniform(16, 40) + core * (rnd.random() ** 1.5) * 300
    if -900 < x < -260:
        tall = rnd.uniform(6, 12)   # the headland the towers stand on
    y = FAR + rnd.uniform(0, 500)
    box(V, F, x, x + wide, y, y + 30, 0, tall)
    if tall > 45 and rnd.random() < 0.45:
        box(V, F, x + wide * 0.25, x + wide * 0.7, y + 6, y + 24, tall, tall * rnd.uniform(1.06, 1.16))
    if tall > 120:
        quad(RV, RF, x + wide * 0.46, x + wide * 0.54, y - 1, tall * 1.02, tall * 1.02 + 5)
    for k in range(int(tall * wide / 210)):
        wx, wz = rnd.uniform(x + 2, x + wide - 5), rnd.uniform(4, max(5, tall - 5))
        A, B = (WV, WF) if rnd.random() < 0.72 else (CV, CF)
        quad(A, B, wx, wx + rnd.uniform(2.0, 4.2), y - 0.6, wz, wz + 2.0)
    x += wide + rnd.uniform(2, 26)
for i in range(150):                    # the corniche's lamps, along the water
    lx = -2900 + i * 39 + rnd.uniform(-6, 6); quad(LV, LF, lx, lx + 3.2, FAR - 40, 9, 12)
if not NIGHT:           # the further back a block stands, the more of the day's dust is in front of it
    for k in range(3):
        keep = [i for i in range(0, len(V), 8) if k == min(2, int((V[i][1] - FAR) / 170))]
        VV = [v for i in keep for v in V[i:i + 8]]; FF = [tuple(q - i + 8 * n for q in f) for n, i in enumerate(keep) for f in F[(i // 8) * 5:(i // 8) * 5 + 5]]
        if VV: mesh(f"city{k}", VV, FF, farther[k])
    V, F = [], []
for n, (a_, b_), mt in (("city", (V, F), dark),) if not NIGHT else (("city", (V, F), dark), ("warm", (WV, WF), warm), ("cool", (CV, CF), cool), ("red", (RV, RF), red), ("lamps", (LV, LF), lampm)):
    mesh(n, a_, b_, mt)
if args.towers:
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.towers))
    new = [o for o in bpy.data.objects if o not in old]; bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(q) for o in new if o.type == "MESH" for q in o.bound_box]
    lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts)); k = 187.0 / (hi.z - lo.z)
    root = bpy.data.objects.new("towers", None); sc.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent = root
    turn = math.radians(-62)         # so the three stand clear of one another, as they do from the bay
    mid = Matrix.Rotation(turn, 4, "Z") @ Vector((k * (lo.x + hi.x) / 2, k * (lo.y + hi.y) / 2, 0))
    root.scale = (k, k, k); root.rotation_euler = (0, 0, turn); root.location = (-330 - mid.x, FAR - 1050 - mid.y, 2 - k * lo.z)
    ball = material("ball", (0.020, 0.075, 0.105), 0.45, (0.05, 0.30, 0.42), 0.16) if NIGHT else hazed("ball", (0.05, 0.20, 0.27), 0.3, 0.34); shaft = material("shaft", (0.20, 0.20, 0.21), 0.8, (0.9, 0.80, 0.68), 0.085) if NIGHT else hazed("shaft", (0.55, 0.52, 0.47), 0.8, 0.34)
    for o in new:
        if o.type != "MESH": continue
        for s in o.material_slots:
            p = s.material.node_tree.nodes.get("Principled BSDF") if s.material and s.material.node_tree else None
            s.material = ball if p and p.inputs["Base Color"].is_linked else shaft
    top = 2 + 187.0; bpy.context.view_layer.update()
    tip = max((o.matrix_world @ v.co for o in new if o.type == "MESH" for v in o.data.vertices), key=lambda q: q.z)
    n = 4.5 if NIGHT else 0.01; mesh("beacon", [(tip.x - n / 2, tip.y - 2, tip.z - n), (tip.x + n / 2, tip.y - 2, tip.z - n), (tip.x + n / 2, tip.y - 2, tip.z), (tip.x - n / 2, tip.y - 2, tip.z)], [(0, 1, 2, 3)], red)

bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1, depth=4, location=(-330, FAR - 1050, 1)); isle = bpy.context.active_object; isle.scale = (230, 90, 1); isle.data.materials.append(dark if NIGHT else hazed("isle", (0.20, 0.16, 0.11), 0.95, 0.30))
if not NIGHT:
    sl = bpy.data.lights.new("Sun", "SUN"); sl.energy = 3.4; sl.color = (1.0, 0.80, 0.56); sl.angle = math.radians(1.5); so = bpy.data.objects.new("Sun", sl); sc.collection.objects.link(so); so.rotation_euler = (-moon).to_track_quat("-Z", "Y").to_euler()
cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = LENS; cam_d.sensor_width = 36.0; cam_d.clip_end = 60000.0
cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, 0, 9.0); cam.rotation_euler = (math.radians(90.0), 0.0, math.radians(YAW - 90.0))
cam_d.shift_y = (args.height / args.width) * 0.33     # level, and shifted up: the towers stay upright

sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.max_bounces = 4; cy.sample_clamp_indirect = 6.0
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
os.makedirs(args.out, exist_ok=True)
path = os.path.abspath(os.path.join(args.out, "sky-night-hero.png" if NIGHT else "afternoon.png"))
sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[sky] ->", path)
