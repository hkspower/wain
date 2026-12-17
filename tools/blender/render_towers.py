"""The Kuwait Towers at night, rendered in Blender, as a website background.

    python3.13 tools/blender/render_towers.py --glb <kuwait-towers.glb> [--out <dir>] [--preview]

The towers come from the game's own model (tools/shots/export-towers, the same
mesh the game shows). Lit by a warm sodium fill from the Gulf side and a cool
sky, on a dark sea and a faint horizon. One still at 3840x2160.
"""
import argparse, math, os, sys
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
# Dark sea: a flat plane, slightly lit by the sky.
sea = bpy.data.materials.new("sea")
sea.use_nodes = True
sb = sea.node_tree.nodes["Principled BSDF"]
sb.inputs["Base Color"].default_value = (0.012, 0.03, 0.045, 1)
sb.inputs["Roughness"].default_value = 0.08
# Small waves, so the water breaks the reflection up instead of mirroring it.
nz = sea.node_tree.nodes.new("ShaderNodeTexNoise")
nz.inputs["Scale"].default_value = 0.35
nz.inputs["Detail"].default_value = 6.0
bp = sea.node_tree.nodes.new("ShaderNodeBump")
bp.inputs["Strength"].default_value = 0.25
sea.node_tree.links.new(nz.outputs["Fac"], bp.inputs["Height"])
sea.node_tree.links.new(bp.outputs["Normal"], sb.inputs["Normal"])
bpy.ops.mesh.primitive_plane_add(size=60 * H, location=(0, 0, -0.002 * H))
bpy.context.active_object.data.materials.append(sea)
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
    sb.inputs["Base Color"].default_value = (0.03, 0.12, 0.16, 1) if morning else (0.02, 0.16, 0.22, 1)
    sc.view_settings.exposure = -0.6 if morning else -0.9
# The camera: low across the water and off to one side, so the three towers stand apart.
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 35
cam_d.sensor_width = 36
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
az = math.radians(args.azimuth)
loc = Vector((math.sin(az) * 2.3 * H, -math.cos(az) * 2.3 * H, 0.12 * H))
aim = Vector((0.0, 0.0, 0.5 * H))
cam.location = loc
cam.rotation_euler = (aim - loc).to_track_quat("-Z", "Y").to_euler()
path = os.path.abspath(os.path.join(args.out, f"kuwait-towers-{args.time}.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path)
