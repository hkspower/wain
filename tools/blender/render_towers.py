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
area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), 45.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
area("rim", (1.6 * H, 0.8 * H, 0.7 * H), (0, 0, 0.55 * H), 12.0 * k, 0.5 * H, (0.55, 0.7, 1.0))
area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
# Night sky: near black overhead, a warm city glow low on the horizon.
world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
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
path = os.path.abspath(os.path.join(args.out, "kuwait-towers-night.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path)
