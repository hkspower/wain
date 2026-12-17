"""A car on the road with tyre smoke trailing from its rear wheels, rendered in Blender.

    python3 tools/blender/render_smoke.py --car zeta-300-gtr --road <road.glb> [--out <dir>] [--preview]

The car stands on the road (its nose toward -Y, as the game exports it) and a
smoke volume trails back from its rear axle: a noise-shaped density that thins
as it rises and drifts, lit by a warm sodium lamp from behind and a cool
fill. It is a volume, not a particle system, so it renders the same in every
frame it is shot in and needs no simulation cache.

A still: the drift smoke as it leaves the tyres. The density is set by hand
(this is not a fluid simulation): its plume follows the car's own axle.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--car", default="zeta-300-gtr")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--road", default="press/renders/road/glb/road.glb")
ap.add_argument("--out", default="press/renders/smoke")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--density", type=float, default=6.0, help="how thick the smoke is")
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if not os.path.exists(args.road):
    sys.exit(f"[smoke] road not found: {args.road} (export one with tools/shots/export-road.mjs and pass --road)")
if args.preview:
    args.width, args.height, args.samples = 960, 540, 24
os.makedirs(args.out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.cycles.denoiser = "OPENIMAGEDENOISE"
sc.cycles.volume_step_rate = 0.25
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.exposure = 0.3
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.image_settings.file_format = "PNG"


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    return [o for o in bpy.data.objects if o not in before and o.parent is None]


road = import_glb(args.road)
car = import_glb(os.path.join(args.glb_dir, f"{args.car}.glb"))
if not car:
    print("[smoke] no car objects imported"); sys.exit(2)

# The car's bounds, in world space, from its meshes.
pts = []
for root in car:
    for o in [root] + list(root.children_recursive):
        if o.type == "MESH":
            for c in o.bound_box:
                pts.append(o.matrix_world @ Vector(c))
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
# Stand the car on the road at the origin, nose toward -Y.
for root in car:
    root.location.z -= mn.z
    root.location.y -= (mn.y + mx.y) / 2
    root.location.x -= (mn.x + mx.x) / 2
mn.z, mx.z = 0.0, mx.z - mn.z
L = mx.y - mn.y
W = mx.x - mn.x
rear_y = (mx.y + mn.y) / 2 + L / 2  # the tail, +Y
rear_y -= (mn.y + mx.y) / 2 + 0  # already centred; tail sits at +L/2

# Smoke: a box trailing from the rear axle, back along the road. Two plumes
# (one per rear wheel) that widen and rise as they trail back.
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, rear_y + 0.25 + 2.6, 0.9))
box = bpy.context.active_object
box.scale = (W * 1.15, 5.2, 1.8)
smoke = bpy.data.materials.new("smoke")
smoke.use_nodes = True
nt = smoke.node_tree
nt.nodes.clear()
N = nt.nodes.new


def math(op, a=None, b=None, clamp=False):
    n = N("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


out = N("ShaderNodeOutputMaterial")
pv = N("ShaderNodeVolumePrincipled")
tex = N("ShaderNodeTexCoord")
sep = N("ShaderNodeSeparateXYZ")
nt.links.new(tex.outputs["Object"], sep.inputs[0])
x, y, z = sep.outputs[0], sep.outputs[1], sep.outputs[2]
# Box-local coordinates run -0.5..0.5; remap to 0..1.
along = math("ADD", y, 0.5, True)          # 0 at the tyres, 1 at the far end
height = math("ADD", z, 0.5, True)         # 0 on the road, 1 at the top
# The plume thins with distance and with height, and starts soft at the tyre.
fade_along = math("POWER", math("SUBTRACT", 1.0, along, True), 0.8)
fade_start = math("POWER", math("MINIMUM", math("MULTIPLY", along, 3.0), 1.0), 2.0)   # eases in over the first third
fade_up = math("POWER", math("SUBTRACT", 1.0, height, True), 1.4)
# Two plumes at the rear wheels, each widening with distance.
width = math("ADD", 0.09, math("MULTIPLY", along, 0.12))
def plume(cx):
    d = math("DIVIDE", math("SUBTRACT", x, cx), width)
    return math("EXPONENT", math("MULTIPLY", math("MULTIPLY", d, d), -1.0))
lateral = math("MAXIMUM", plume(0.3), plume(-0.3))
shape = math("MULTIPLY", math("MULTIPLY", fade_along, fade_start), math("MULTIPLY", fade_up, lateral))
# Wisps: noise in world-ish scale, hard-ramped so there are clear holes.
noise = N("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 11.0
noise.inputs["Detail"].default_value = 8.0
noise.inputs["Roughness"].default_value = 0.6
nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
ramp = N("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.38
ramp.color_ramp.elements[1].position = 0.58
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
# Convert the ramp colour to a scalar.
rgb = N("ShaderNodeSeparateColor")
nt.links.new(ramp.outputs["Color"], rgb.inputs[0])
wisps = math("ADD", 0.04, math("MULTIPLY", rgb.outputs[0], 0.96))
density = math("MULTIPLY", math("MULTIPLY", shape, wisps), args.density)
nt.links.new(density, pv.inputs["Density"])
pv.inputs["Color"].default_value = (0.86, 0.84, 0.82, 1.0)
pv.inputs["Anisotropy"].default_value = 0.3
nt.links.new(pv.outputs["Volume"], out.inputs["Volume"])
box.data.materials.append(smoke)

# Lights. A warm sodium lamp behind the car lights the smoke from the back;
# a cool rim from the front left and a key on the body keep the car
# readable; the two tail lights glow red into the plume.
def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def area(loc, energy, color, size, target):
    bpy.ops.object.light_add(type="AREA", location=loc)
    o = bpy.context.active_object
    o.data.energy, o.data.color, o.data.size = energy, color, size
    aim(o, target)
    return o


area((2.5, rear_y + 6.5, 5.0), 2600, (1.0, 0.66, 0.22), 3.0, (0, rear_y + 1.5, 0.8))
area((-5.0, -4.5, 3.5), 1500, (0.75, 0.82, 1.0), 4.0, (0, 0, 0.6))      # key on the body
area((5.5, -2.0, 2.5), 700, (0.6, 0.7, 1.0), 3.0, (0, rear_y, 0.8))     # cool rim
for sx in (-1, 1):
    t = area((sx * W * 0.33, rear_y + 0.15, 0.8), 120, (1.0, 0.06, 0.04), 0.35, (sx * W * 0.33, rear_y + 3.0, 0.8))
world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.014, 0.022, 1)

# Camera: from the kerb side and behind, looking back at the tail and the plume.
cam_loc = Vector((-W * 1.8 - 4.2, rear_y + 1.0, 1.5))
cam_look = Vector((0, rear_y + 0.6, 0.8))
bpy.ops.object.camera_add(location=cam_loc)
cam = bpy.context.active_object
cam.rotation_euler = (cam_look - cam_loc).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 38
sc.camera = cam
sc.render.filepath = os.path.join(os.path.abspath(args.out), f"smoke-{args.car}.png")
bpy.ops.render.render(write_still=True)
print("[smoke] wrote", sc.render.filepath)
