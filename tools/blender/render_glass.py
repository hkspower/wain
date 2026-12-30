"""Car glass: clear, and the three films the shop sells, rendered in Blender.

    python3.13 tools/blender/render_glass.py --glb <zeta-300-gtr.glb> --fonts <folder> [--out DIR] [--preview]

Four door glasses stand in front of the car, one clear and one for each film in src/game/mods.ts (cat
"film"), and each does what its description says: the dyed one is flat, a bit warm and on its way to
purple; the carbon one is charcoal and hides what is behind it; the mirrored one shows the street behind
you and not the cabin. The panes are real glass: 4 mm thick, curved, refracting, green in the depth and so
green at the edge. The film is a sheet on the inside face. What they reflect is a street of lamps and lit
windows built behind the camera, out of the picture.
"""
import argparse, importlib, math, os, random, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--fonts", default="")
ap.add_argument("--out", default="press/renders/glass")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--exposure", type=float, default=0.3)
ap.add_argument("--preview", action="store_true", help="960x540 at 48 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 960, 540, 48
rnd = random.Random(5); os.makedirs(args.out, exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.argv = [sys.argv[0], "--out", args.out, "--fonts", args.fonts]
K = importlib.import_module("render_mods")          # the shop's own seat stands behind each pane: a piece of cabin to look at
bpy.ops.wm.read_factory_settings(use_empty=True); K.MATS.clear(); K.MADE.clear(); sc = K.sc = bpy.context.scene
def bsdf(m): return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.node_tree else None
def new_mat(name, color, metal=0.0, rough=0.4, emit=None, strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = bsdf(m); b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough; b.inputs["Coat Weight"].default_value = coat
    if emit: b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return m
def link(o): sc.collection.objects.link(o); return o
def mesh(name, v, f, mat, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], f); me.materials.append(mat); me.update()
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
    return link(bpy.data.objects.new(name, me))

# ---- the car, behind, side on ------------------------------------------------------------------
old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb)); new = [o for o in bpy.data.objects if o not in old]
root = link(bpy.data.objects.new("car", None))
for o in new:
    if o.parent is None: o.parent = root
root.rotation_euler = (0, 0, math.radians(90 - 8)); bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]; lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts))
root.location = (0.15 - (lo.x + hi.x) / 2, 1.75 - lo.y, -lo.z)
seen = set()
for o in new:
    if o.type != "MESH": continue
    for m in o.data.materials:
        b = bsdf(m); r = m.name.split(".")[0] if m else ""
        if b is None or m.name in seen: continue
        seen.add(m.name)
        if r == "paint": b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = 0.03; b.inputs["Roughness"].default_value = 0.28
        elif r in ("Screens", "glass"): b.inputs["Base Color"].default_value = (0.004, 0.005, 0.006, 1); b.inputs["Roughness"].default_value = 0.02; b.inputs["Coat Weight"].default_value = 1.0
        elif r == "headlamp-lens": b.inputs["Emission Strength"].default_value = 2.0
        elif r == "taillamp-lens": b.inputs["Emission Color"].default_value = (1, 0.012, 0.004, 1); b.inputs["Emission Strength"].default_value = 2.4

# ---- one door glass ----------------------------------------------------------------------------
W, H, T, BOW = 0.84, 0.54, 0.0042, 1.55        # metres; BOW is the radius it curves to, top to bottom
LEAN = math.radians(3.0)                       # and it leans in like a door glass, so what it mirrors is the street and not the floor
def outline(n=150):
    """The shape of a door glass: a straight sill, a raked front edge, a roofline that falls to the back, round corners."""
    C = [((-0.50, 0.0), 0.025), ((0.50, 0.0), 0.025), ((0.475, 0.34), 0.05), ((0.17, 1.0), 0.075), ((-0.33, 0.95), 0.06), ((-0.46, 0.55), 0.08)]
    P = [np.array([c[0][0] * W, c[0][1] * H]) for c in C]; out = []
    for i, p in enumerate(P):
        a, b = P[i - 1], P[(i + 1) % len(P)]; r = C[i][1]; u, v = p + (a - p) / np.linalg.norm(a - p) * r, p + (b - p) / np.linalg.norm(b - p) * r
        out += [(1 - t) ** 2 * u + 2 * t * (1 - t) * p + t * t * v for t in np.linspace(0, 1, 12)]
    return out
def curved(x, z, off):
    """A point of the pane: bowed about a level axis, and `off` metres in from its outer face."""
    a = LEAN + z / BOW; r = BOW - off
    return (x, BOW * math.cos(LEAN) - r * math.cos(a), r * math.sin(a) - BOW * math.sin(LEAN))
def pane(off0, off1, mat, name, inset=0.0):
    """A slab between two depths. Rows of quads across the outline, so the curve is a curve."""
    E = outline(); zs = np.unique(np.concatenate([np.linspace(0.0006, 0.4994 * 1.0, 64)])); zs = np.linspace(0.0005, max(p[1] for p in E) - 0.0004, 72)
    cen = np.mean(E, axis=0); E = [cen + (p - cen) * (1 - inset) for p in E]; lo_, hi_ = min(p[1] for p in E) + 0.0003, max(p[1] for p in E) - 0.0003; zs = lo_ + (hi_ - lo_) * (0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 84)))
    def span(z):
        xs = []
        for p, q in zip(E, E[1:] + E[:1]):
            if (p[1] - z) * (q[1] - z) < 0: xs.append(p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]))
        return min(xs), max(xs)
    NX = 40; V, F = [], []
    for off in (off0, off1):
        for z in zs:
            a, b = span(z)
            for x in np.linspace(a, b, NX): V.append(curved(x, z, off))
    n = len(zs) * NX; idx = lambda s, i, j: s * n + i * NX + j
    for i in range(len(zs) - 1):
        for j in range(NX - 1):
            F.append((idx(0, i, j), idx(0, i, j + 1), idx(0, i + 1, j + 1), idx(0, i + 1, j)))
            if off1 is not None: F.append((idx(1, i, j), idx(1, i + 1, j), idx(1, i + 1, j + 1), idx(1, i, j + 1)))
    for i in range(len(zs) - 1):
        for j, w in ((0, 1), (NX - 1, 0)):
            q = (idx(0, i, j), idx(0, i + 1, j), idx(1, i + 1, j), idx(1, i, j)); F.append(q if w else q[::-1])
    for j in range(NX - 1):
        for i, w in ((0, 0), (len(zs) - 1, 1)):
            q = (idx(0, i, j), idx(0, i, j + 1), idx(1, i, j + 1), idx(1, i, j)); F.append(q if w else q[::-1])
    return mesh(name, V, F, mat)
glass = bpy.data.materials.new("glass-4mm"); glass.use_nodes = True; nt = glass.node_tree; nt.nodes.clear()
g = nt.nodes.new("ShaderNodeBsdfGlass"); g.inputs["IOR"].default_value = 1.52; g.inputs["Roughness"].default_value = 0.0; g.inputs["Color"].default_value = (1, 1, 1, 1)
va = nt.nodes.new("ShaderNodeVolumeAbsorption"); va.inputs["Color"].default_value = (0.42, 0.90, 0.72, 1); va.inputs["Density"].default_value = 5.5
lp = nt.nodes.new("ShaderNodeLightPath"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); mx = nt.nodes.new("ShaderNodeMixShader"); ou = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(lp.outputs["Is Shadow Ray"], mx.inputs[0]); nt.links.new(g.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], ou.inputs["Surface"]); nt.links.new(va.outputs[0], ou.inputs["Volume"])
def film(name, through, mirror, rough=0.02, mirror_color=(0.92, 0.94, 0.97)):
    """A sheet that lets `through` pass and gives back `mirror` of what is in front of it."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new("ShaderNodeBsdfTransparent"); t.inputs[0].default_value = (*through, 1)
    gl = nt.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Color"].default_value = (*mirror_color, 1); gl.inputs["Roughness"].default_value = rough; x = nt.nodes.new("ShaderNodeMixShader"); x.inputs[0].default_value = mirror; o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(t.outputs[0], x.inputs[1]); nt.links.new(gl.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], o.inputs["Surface"]); return m
FILMS = [("clear", None, "CLEAR", "شفاف"), ("dyed", film("film-dyed", (0.34, 0.185, 0.31), 0.03, 0.10), "DYED", "ملوّن"),
         ("carbon", film("film-carbon", (0.030, 0.031, 0.034), 0.045, 0.16), "CARBON", "كاربون"), ("mirror", film("film-mirror", (0.10, 0.105, 0.115), 0.70, 0.012), "MIRROR", "عاكس")]

PZ = 0.275              # how high the panes stand
leather = new_mat("leather", (0.46, 0.27, 0.13), 0, 0.42, coat=0.15); K.MATS["carbon"] = leather; K.MATS["pad"] = new_mat("seat-pad", (0.66, 0.58, 0.47), 0, 0.6)
metal = new_mat("clamp", (0.10, 0.105, 0.115), 1.0, 0.28); pad = new_mat("pad", (0.010, 0.010, 0.011), 0, 0.6)
def cube(at, size, mat, parent, bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); o = bpy.context.active_object; o.scale = size; bpy.ops.object.transform_apply(scale=True); o.location = at; o.data.materials.append(mat); o.parent = parent
    b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3; return o
def label(text_en, text_ar, parent, z):
    """The film's name, drawn outside Blender so the Arabic joins, on a plate on the stand."""
    try:
        from PIL import Image, ImageDraw, ImageFont
        en = ImageFont.truetype(os.path.join(args.fonts, "barlowx.ttf"), 118); ar = ImageFont.truetype(os.path.join(args.fonts, "tajawal.ttf"), 118, layout_engine=ImageFont.Layout.RAQM)
        im = Image.new("L", (1200, 180), 0); d = ImageDraw.Draw(im); d.text((60, 88), text_en, font=en, fill=255, anchor="lm"); d.text((1140, 88), text_ar, font=ar, fill=255, anchor="rm", direction="rtl", language="ar")
        p = os.path.join(args.out, f".label-{text_en.lower()}.png"); im.save(p); img = bpy.data.images.load(os.path.abspath(p)); img.colorspace_settings.name = "Non-Color"
    except Exception as e:
        print("[glass] no label:", e); return
    m = new_mat("label-" + text_en, (0.02, 0.021, 0.024), 0.0, 0.4, (1.0, 0.86, 0.62), 0.0); nt = m.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; ml = nt.nodes.new("ShaderNodeMath"); ml.operation = "MULTIPLY"; ml.inputs[1].default_value = 0.95
    nt.links.new(t.outputs[0], ml.inputs[0]); nt.links.new(ml.outputs[0], bsdf(m).inputs["Emission Strength"])
    w, h = 0.46, 0.069; o = mesh("label", [(-w / 2, 0, z - h / 2), (w / 2, 0, z - h / 2), (w / 2, 0, z + h / 2), (-w / 2, 0, z + h / 2)], [(0, 1, 2, 3)], m, False); uv = o.data.uv_layers.new()
    for li, c in zip(o.data.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[li].uv = c
    o.location = (0, -0.0562, 0); o.parent = parent
for i, (kind, fm, en, ar) in enumerate(FILMS):
    x = (i - 1.5) * 0.96; stand = link(bpy.data.objects.new("stand-" + kind, None))
    o = pane(0.0, T, glass, "pane-" + kind); o.location = (0, 0, PZ); o.parent = stand
    if fm:
        f = pane(T + 0.0006, T + 0.0008, fm, "film-" + kind, 0.006); f.location = (0, 0, PZ); f.parent = stand
    cube((0, 0.0, 0.110), (0.80, 0.11, 0.18), metal, stand, 0.010); cube((0, 0.0, 0.010), (0.70, 0.20, 0.02), metal, stand, 0.006)
    for s in (-0.24, 0.24): cube((s, 0.006, 0.255), (0.09, 0.046, 0.12), pad, stand, 0.006)
    label(en, ar, stand, 0.112)
    n = len(K.MADE); K.group(K.bucket, at=(x, 0.62 + 0.13 * abs(i - 1.5), 0.10), rot=(0, 0, math.radians((14, 5, -5, -14)[i])), scale=0.172)
    stand.location = (x, -0.10 + 0.13 * abs(i - 1.5), 0); stand.rotation_euler = (0, 0, math.radians((-9, -3, 3, 9)[i]) * -1)

# ---- the floor, and the street behind the camera ------------------------------------------------
floor = new_mat("floor", (0.012, 0.013, 0.016), 0, 0.2); nt = floor.node_tree; n1 = nt.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 1.6; n1.inputs["Detail"].default_value = 7.0; mr = nt.nodes.new("ShaderNodeMapRange")
mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = 0.35, 0.65, 0.10, 0.30; tc = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Object"], n1.inputs["Vector"]); nt.links.new(n1.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], bsdf(floor).inputs["Roughness"])
bpy.ops.mesh.primitive_plane_add(size=300); bpy.context.active_object.data.materials.append(floor)
E = [new_mat(f"e{i}", (0, 0, 0), 0, 1, c, s) for i, (c, s) in enumerate((((1.0, 0.66, 0.34), 4.5), ((0.80, 0.90, 1.0), 4.0), ((1.0, 0.80, 0.55), 26.0), ((0.85, 0.93, 1.0), 34.0)))]
block = new_mat("block", (0.030, 0.032, 0.040), 0, 0.85); V, F = [[], [], []], [[], [], []]
def quad(k, x0, x1, y, z0, z1):
    n = len(V[k]); V[k] += [(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)]; F[k].append((n, n + 1, n + 2, n + 3))
x = -70.0
while x < 70:
    wd, tall, y = rnd.uniform(6, 12), rnd.uniform(10, 38), -rnd.uniform(34, 46); quad(0, x, x + wd, y, 0, tall); nx, nz = int(wd / 1.9), int(tall / 3.1)
    for a in range(nx):
        for b in range(nz):
            if rnd.random() < 0.34: k = 1 if rnd.random() < 0.7 else 2; quad(k, x + 0.5 + a * 1.9, x + 1.7 + a * 1.9, y + 0.05, 1.2 + b * 3.1, 2.9 + b * 3.1)
    x += wd + rnd.uniform(0.5, 5)
for k, m in ((0, block), (1, E[0]), (2, E[1])): mesh(f"street{k}", V[k], F[k], m, False)
for i in range(8):       # its lamps, and the pools they make are the light on the floor
    x = -28 + i * 8.0; bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -19 - 2 * (i % 2), 9.5)); o = bpy.context.active_object; o.scale = (0.9, 0.35, 0.06); o.data.materials.append(E[3])
def area(name, at, target, radiance, sx, sy, color, glossy=True):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = sx, sy; d.energy = radiance * math.pi * sx * sy; d.color = color; o = link(bpy.data.objects.new(name, d)); o.location = at
    o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; o.visible_glossy = glossy
area("over", (0, 2.2, 4.4), (0, 2.6, 0.6), 7.0, 6.0, 1.0, (0.88, 0.94, 1.0))
area("carside", (-3.4, -2.6, 3.4), (0, 2.2, 0.8), 16.0, 2.2, 1.4, (1.0, 0.95, 0.88), False)
area("edgeL", (-3.6, 0.55, 0.9), (0, 0, 0.45), 16.0, 0.30, 1.5, (1.0, 0.62, 0.28), False)
area("edgeR", (3.6, 0.55, 0.9), (0, 0, 0.45), 16.0, 0.30, 1.5, (0.36, 0.68, 1.0), False)
area("seats", (0, -2.0, 3.0), (0, 0.6, 0.5), 11.0, 3.8, 0.7, (1.0, 0.95, 0.88), False)
far = [new_mat(f"far{i}", (0, 0, 0), 0, 1, c, k) for i, (c, k) in enumerate((((1.0, 0.66, 0.34), 9.0), ((0.80, 0.90, 1.0), 9.0), ((1.0, 0.12, 0.06), 6.0)))]
for i in range(130):     # the city beyond the car, out of focus
    y = rnd.uniform(40, 110); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.075 * y / 60, location=(rnd.uniform(-0.36, 0.36) * y, y, 0.6 + abs(rnd.gauss(0, 0.034)) * y)); bpy.context.active_object.data.materials.append(rnd.choices(far, (6, 4, 1))[0])
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.018, 0.036, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
# The last of the dusk behind the camera: what the skyline stands against in a pane that reflects it.
nt = w.node_tree; bgd = nt.nodes["Background"]; dusk = nt.nodes.new("ShaderNodeBackground"); lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); gm = nt.nodes.new("ShaderNodeNewGeometry"); sz = nt.nodes.new("ShaderNodeSeparateXYZ"); rp = nt.nodes.new("ShaderNodeValToRGB")
e = rp.color_ramp.elements; e[0].position, e[0].color = 0.0, (0.02, 0.02, 0.03, 1); e[1].position, e[1].color = 1.0, (0.03, 0.05, 0.13, 1)
for q, c in ((0.02, (0.62, 0.30, 0.14)), (0.16, (0.36, 0.20, 0.22)), (0.40, (0.10, 0.12, 0.26))): x = e.new(q); x.color = (*c, 1)
nt.links.new(gm.outputs["Position"], sz.inputs[0]); nt.links.new(sz.outputs["Z"], rp.inputs[0]); nt.links.new(rp.outputs[0], dusk.inputs[0]); back = nt.nodes.new("ShaderNodeMapRange"); back.inputs[1].default_value, back.inputs[2].default_value, back.inputs[3].default_value, back.inputs[4].default_value = 0.1, -0.3, 0.0, 1.0; both = nt.nodes.new("ShaderNodeMath"); both.operation = "MULTIPLY"      # only behind the camera
nt.links.new(sz.outputs["Y"], back.inputs[0]); nt.links.new(back.outputs[0], both.inputs[0]); nt.links.new(lp.outputs["Is Glossy Ray"], both.inputs[1]); nt.links.new(both.outputs[0], mx.inputs[0]); nt.links.new(bgd.outputs[0], mx.inputs[1]); nt.links.new(dusk.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["World Output"].inputs["Surface"])

cd = bpy.data.cameras.new("Cam"); cd.lens = 62.0; cd.sensor_width = 36.0; cam = link(bpy.data.objects.new("Cam", cd)); sc.camera = cam
cam.location = (0.0, -6.75, 1.10); cam.rotation_euler = (Vector((0.0, 0.4, 0.70)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cd.dof.use_dof = True; cd.dof.focus_distance = 6.8; cd.dof.aperture_fstop = 2.8
post = bpy.data.node_groups.new("Lens", "CompositorNodeTree"); rl = post.nodes.new("CompositorNodeRLayers"); gl = post.nodes.new("CompositorNodeGlare"); go = post.nodes.new("NodeGroupOutput")
gl.inputs["Type"].default_value = "Bloom"; gl.inputs["Threshold"].default_value = 2.0; gl.inputs["Strength"].default_value = 0.14; gl.inputs["Size"].default_value = 0.35
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor"); post.links.new(rl.outputs["Image"], gl.inputs["Image"]); post.links.new(gl.outputs["Image"], go.inputs["Image"])
sc.compositing_node_group = post; sc.render.use_compositing = True; sc.render.compositor_device = "CPU"
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.max_bounces = 14; cy.transmission_bounces = 12; cy.transparent_max_bounces = 16; cy.caustics_refractive = False; cy.caustics_reflective = False; cy.sample_clamp_indirect = 6.0; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
path = os.path.abspath(os.path.join(args.out, "glass.png")); sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[glass] ->", path)
