"""The game's rims together, as one product picture, rendered in Blender.

    python3.13 tools/blender/render_rims_hero.py --glb-dir <dir> [--demon <black-demon.glb>] [--out DIR] [--preview]

Every wheel is the game's own, taken off the car as tools/shots/export-cars.mjs wrote it: the rim design,
its finish, the tyre and the disc. Demon Hunter's nose wheel stands in front with its red line, the other
eight in two tiers behind it. The caliper and the wheel nuts are added here, for the picture; the game's
wheel has the disc only.
"""
import argparse, math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb-dir", required=True)
ap.add_argument("--demon", required=True)
ap.add_argument("--out", default="press/renders/rims")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--exposure", type=float, default=0.0)
ap.add_argument("--preview", action="store_true", help="960x540 at 40 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 960, 540, 40

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def lin(h):
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))
def new_mat(name, color, metal=0.0, rough=0.4, coat=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = 0.04
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return m
def bsdf(m):
    return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.node_tree else None
def role(m):
    return (m.name if m else "").split(".")[0]
def box_of(objs):
    ps = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector(map(min, *ps)), Vector(map(max, *ps))

RUBBER = new_mat("tyre", lin("#232325"), 0.0, 0.60)
nt = RUBBER.node_tree; no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 260.0; bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.10; bp.inputs["Distance"].default_value = 0.0006
nt.links.new(no.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], bsdf(RUBBER).inputs["Normal"])
DISC = new_mat("disc", lin("#b9bbc0"), 0.75, 0.33)
BARREL = new_mat("barrel", lin("#2c2d31"), 0.65, 0.42)
RED, GOLD, SILVER = new_mat("cal-red", lin("#b01a12"), 0, 0.3, 0.7), new_mat("cal-gold", lin("#b8861e"), 0.4, 0.3, 0.7), new_mat("cal-black", lin("#1c1d20"), 0, 0.3, 0.8)
NUT = new_mat("nut", lin("#c8cacf"), 1.0, 0.22)
CALIPER = {"zeta-300-gtr": GOLD, "kaiju-r": GOLD, "sahara-v12": SILVER, "jahra-pickup": SILVER}

def caliper(c, R, out, mat):
    bm = bmesh.new(); rings = []; N = 18; mid = math.radians(38)
    for i in range(N + 1):
        a = mid + math.radians(-33 + 66 * i / N)
        rings.append([bm.verts.new((x, c.y + r * math.cos(a), c.z + r * math.sin(a))) for r, x in ((0.62 * R, c.x - 0.032 * out), (1.03 * R, c.x - 0.032 * out), (1.03 * R, c.x + 0.040 * out), (0.62 * R, c.x + 0.040 * out))])
    for i in range(N):
        for k in range(4):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("caliper"); bm.to_mesh(me); bm.free(); me.materials.append(mat); me.set_sharp_from_angle(angle=math.radians(40))
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new("caliper", me); sc.collection.objects.link(o)
    b = o.modifiers.new("edge", "BEVEL"); b.width = 0.007; b.segments = 3; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40)
    return o

def wheel(path, cid, nose=False):
    """The car's own front wheel, alone, with its middle at the origin and its outer face toward +X."""
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(path)); bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in old]
    tyres = [o for o in new if o.type == "MESH" and any(role(m) == "tire" for m in o.data.materials)]
    round_ones = [o for o in tyres if abs((box_of([o])[1] - box_of([o])[0]).y - (box_of([o])[1] - box_of([o])[0]).z) < 0.03 and (box_of([o])[1] - box_of([o])[0]).z > 0.4]
    mid = lambda o: sum(box_of([o]), Vector()) / 2
    t = min(round_ones, key=lambda o: mid(o).y) if nose else min((o for o in round_ones if mid(o).x > 0.3), key=lambda o: mid(o).y)
    lo, hi = box_of([t]); c = (lo + hi) / 2; R = (hi.z - lo.z) / 2
    keep = []
    for o in new:
        if o.type != "MESH": continue
        a, b = box_of([o]); q = (a + b) / 2
        if (q - c).length < 0.30 and (b - a).z < 2.06 * R and (b - a).y < 2.06 * R and a.x > lo.x - 0.12 and b.x < hi.x + 0.12:
            keep.append(o)
    if nose:      # both faces of a nose wheel are the same: the one seen is enough, and the far one shows through
        keep = [o for o in keep if o is t or sum(box_of([o]), Vector()).x / 2 > c.x - 0.02]
    for o in keep:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in new:
        if o not in keep: bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    for o in [o for o in keep if any(role(m) == "disc" for m in o.data.materials)][:1]:
        a, b = box_of([o]); q = (a + b) / 2
        keep.append(caliper(q, (b.z - a.z) / 2, 1.0, CALIPER.get(cid, RED)))
    for o in keep:
        for i, m in enumerate(o.data.materials):
            r = role(m)
            if r == "tire": o.data.materials[i] = RUBBER
            elif r == "disc": o.data.materials[i] = DISC
            elif r == "rim-dark" and cid != "black-demon" and any(role(x).startswith("rim-") and role(x) != "rim-dark" for k in keep for x in k.data.materials): o.data.materials[i] = BARREL
            elif r.startswith("rim") and bsdf(m):
                b = bsdf(m); b.inputs["Roughness"].default_value = min(0.30, max(0.16, b.inputs["Roughness"].default_value)); b.inputs["Coat Weight"].default_value = 0.6; b.inputs["Coat Roughness"].default_value = 0.05
        if len(o.data.polygons) and o.name != "caliper":
            for p in o.data.polygons: p.use_smooth = True
            o.data.set_sharp_from_angle(angle=math.radians(32))
    root = bpy.data.objects.new(cid, None); sc.collection.objects.link(root)
    for o in keep:
        o.matrix_world = Matrix.Translation(-c) @ o.matrix_world; o.parent = root
    print(f"[rims] {cid}: R {R:.3f} m, {len(keep)} parts, {sorted({role(m) for o in keep for m in o.data.materials})}", flush=True)
    return root, R

STEP_Y, STEP_Z = 0.62, 0.56
# where each stands: across, back, on the step or not, and how far its face is turned from the camera (degrees)
SPOTS = {
    "zeta-300-gtr": (-1.22, 0.16, 0, 24), "kaiju-r": (1.22, 0.16, 0, -24), "sahara-v12": (-2.02, 0.34, 0, 34), "falcon-720": (2.02, 0.34, 0, -34),
    "zeta-300": (-0.74, 1.02, 1, 12), "hawally-2t": (0.74, 1.02, 1, -12), "sharq-hatch": (-1.60, 1.10, 1, 24), "jahra-pickup": (1.60, 1.10, 1, -24),
}
def stand(root, R, x, y, step, turn, lean=0.0):
    root.rotation_euler = (0.0, 0.0, math.radians(-90 + turn)); root.location = (x, y, R + 0.002 + (STEP_Z if step else 0.0))
for cid, (x, y, step, turn) in SPOTS.items():
    r, R = wheel(os.path.join(args.glb_dir, cid + ".glb"), cid); stand(r, R, x, y, step, turn)
r, R = wheel(args.demon, "black-demon", nose=True); stand(r, R, 0.0, -0.42, 0, 27)

floor = new_mat("floor", (0.010, 0.011, 0.014), 0.0, 0.17); fn = floor.node_tree; n1 = fn.nodes.new("ShaderNodeTexNoise"); n1.inputs["Scale"].default_value = 1.7; n1.inputs["Detail"].default_value = 7.0
mr = fn.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = 0.35, 0.65, 0.13, 0.26
tc = fn.nodes.new("ShaderNodeTexCoord"); fn.links.new(tc.outputs["Object"], n1.inputs["Vector"]); fn.links.new(n1.outputs[0], mr.inputs[0]); fn.links.new(mr.outputs[0], bsdf(floor).inputs["Roughness"])
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 6, 0)); bpy.context.active_object.data.materials.append(floor)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, STEP_Y + 1.5, STEP_Z / 2)); s = bpy.context.active_object; s.scale = (5.2, 1.9, STEP_Z); bpy.ops.object.transform_apply(scale=True)
s.data.materials.append(new_mat("step", (0.016, 0.017, 0.021), 0.0, 0.32)); bv = s.modifiers.new("b", "BEVEL"); bv.width = 0.012; bv.segments = 3
s.location.y = STEP_Y + 0.95
edge = new_mat("edge", (0, 0, 0), 0, 1, emit=(1.0, 0.44, 0.08), strength=5.0)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, STEP_Y - 0.004, STEP_Z - 0.030)); e = bpy.context.active_object; e.scale = (5.0, 0.004, 0.007); e.data.materials.append(edge)
wall = new_mat("wall", (0.010, 0.013, 0.020), 0.0, 0.7)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 5.6, 3)); q = bpy.context.active_object; q.scale = (24, 10, 1); q.rotation_euler = (math.pi / 2, 0, 0); q.data.materials.append(wall); q.visible_glossy = False      # metal would mirror it as a black sky

def panel(name, at, target, sx, sy, radiance, color):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = sx, sy; d.energy = radiance * math.pi * sx * sy; d.color = color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; return o
panel("key", (-3.4, -4.4, 3.6), (0, 0.4, 0.5), 3.0, 1.9, 11.0, (1.0, 0.95, 0.88))
panel("fill", (4.4, -3.6, 1.7), (0, 0.4, 0.5), 1.6, 2.6, 4.5, (0.72, 0.84, 1.0))
panel("top", (0.0, 0.2, 4.2), (0, 0.5, 0.4), 6.8, 1.4, 7.0, (0.90, 0.95, 1.0))
panel("rimL", (-4.6, 3.4, 1.9), (0, 0.4, 0.7), 0.6, 2.8, 30.0, (1.0, 0.60, 0.26))
panel("rimR", (4.6, 3.4, 1.9), (0, 0.4, 0.7), 0.6, 2.8, 25.0, (0.34, 0.66, 1.0))
panel("low", (0.0, -4.4, 0.25), (0, 0.2, 0.45), 5.2, 0.6, 4.0, (0.85, 0.92, 1.0))
panel("wash", (0.0, 4.4, 0.8), (0, 5.6, 1.8), 6.0, 0.4, 3.5, (0.30, 0.45, 0.85))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.016, 0.026, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.6

# What metal and rubber see where no softbox is: a dim room, lighter overhead. The camera still sees the dark.
nt = w.node_tree; bgd = nt.nodes["Background"]; rm = nt.nodes.new("ShaderNodeBackground"); lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); gm = nt.nodes.new("ShaderNodeNewGeometry"); sz = nt.nodes.new("ShaderNodeSeparateXYZ"); gr = nt.nodes.new("ShaderNodeMapRange")
gr.inputs[1].default_value, gr.inputs[2].default_value, gr.inputs[3].default_value, gr.inputs[4].default_value = -0.25, 0.9, 0.02, 0.42; rm.inputs[0].default_value = (0.86, 0.92, 1.0, 1)
nt.links.new(gm.outputs["Position"], sz.inputs[0]); nt.links.new(sz.outputs["Z"], gr.inputs[0]); nt.links.new(gr.outputs[0], rm.inputs[1]); nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(rm.outputs[0], mx.inputs[1]); nt.links.new(bgd.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["World Output"].inputs["Surface"])

cd = bpy.data.cameras.new("Cam"); cd.lens = 70.0; cd.sensor_width = 36.0; cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0.0, -9.35, 1.32); aim = Vector((0.0, 0.2, 0.66)); cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
cd.dof.use_dof = True; cd.dof.focus_distance = (Vector((0, -0.45, 0.6)) - cam.location).length + 0.25; cd.dof.aperture_fstop = 9.0

post = bpy.data.node_groups.new("Lens", "CompositorNodeTree"); rl = post.nodes.new("CompositorNodeRLayers"); gl = post.nodes.new("CompositorNodeGlare"); go = post.nodes.new("NodeGroupOutput")
gl.inputs["Type"].default_value = "Bloom"; gl.inputs["Threshold"].default_value = 2.2; gl.inputs["Strength"].default_value = 0.16; gl.inputs["Size"].default_value = 0.35
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor"); post.links.new(rl.outputs["Image"], gl.inputs["Image"]); post.links.new(gl.outputs["Image"], go.inputs["Image"])
sc.compositing_node_group = post; sc.render.use_compositing = True; sc.render.compositor_device = "CPU"

sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.max_bounces = 8; cy.sample_clamp_indirect = 8.0; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
os.makedirs(args.out, exist_ok=True); path = os.path.abspath(os.path.join(args.out, "rims.png")); sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[rims] ->", path)
