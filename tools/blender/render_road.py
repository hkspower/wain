"""Render a stretch of the game's road, painted lines included, at night.

    node tools/shots/export-road.mjs [--s 2400]
    python3 tools/blender/render_road.py [--glb press/renders/road/glb/road.glb]
        [--out press/renders/road/road.png] [--preview] [--view low|high]

Sodium street lamps every 30 m down the stretch (one area light each, the
colour studio.SODIUM), a thin cool fill, a dark sky. The camera stands in the
road looking down it ("low", the driver's view) or above it ("high").
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--glb", default="press/renders/road/glb/road.glb")
ap.add_argument("--out", default="press/renders/road/road.png")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=192)
ap.add_argument("--preview", action="store_true", help="640x360 at 32 samples")
ap.add_argument("--view", choices=("low", "high", "close"), default="low")
ap.add_argument("--exposure", type=float, default=0.0)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 640, 360, 32

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not objs:
    raise SystemExit("no road meshes in the file")
mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
for o in objs:
    for c in o.bound_box:
        p = o.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
# The road runs along the longer horizontal axis of the stretch.
along_y = (mx.y - mn.y) >= (mx.x - mn.x)
centre = (mn + mx) / 2
floor_z = mn.z

def axis(t):
    """A point t metres from the stretch's centre along the road."""
    # The exporter puts the road's centreline through the origin.
    return Vector((0.0, t, floor_z)) if along_y else Vector((t, 0.0, floor_z))

sc = bpy.context.scene
# Sky: nearly black, a little blue.
w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.0015, 0.0025, 0.006, 1.0); bg.inputs["Strength"].default_value = 1.0

# The paint is matte; the tarmac is dark and a little wet-glossy.
for m in bpy.data.materials:
    node = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if node is None:
        continue
    if m.name.startswith("road") or "asphalt" in m.name.lower():
        node.inputs["Roughness"].default_value = min(node.inputs["Roughness"].default_value, 0.55)

def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob

half = min(((mx.y - mn.y) if along_y else (mx.x - mn.x)) / 2, 90.0)
n = int(half // 30)
for k in range(-n, n + 1):
    base = axis(k * 30.0)
    for side in (-1, 1):
        loc = base + (Vector((side * 6.5, 0, 9.0)) if along_y else Vector((0, side * 6.5, 9.0)))
        area(f"Lamp{k}{side}", loc, base, 2500, 1.4, studio_def.SODIUM)
area("Fill", centre + Vector((0, 0, 40)), centre, 600, 60, (0.55, 0.65, 1.0))

cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = 24; cam_d.sensor_width = 36
cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
if args.view == "low":
    lane = Vector((-1.9, 0, 0)) if along_y else Vector((0, -1.9, 0))  # the middle of a lane
    cam.location = axis(-half * 0.92) + lane + Vector((0, 0, 1.25))
    target = axis(half) + lane + Vector((0, 0, 1.0))
elif args.view == "close":
    # A close look at the dashed lane line: 1.5 m over the asphalt, about a metre
    # off the line, looking along the road at the line itself.
    line = Vector((-3.8, 0, 0)) if along_y else Vector((0, -3.8, 0))   # the lane divider
    off = Vector((-2.9, 0, 0)) if along_y else Vector((0, -2.9, 0))    # over the lane beside it
    cam.location = axis(-half * 0.25) + off + Vector((0, 0, 1.5))
    target = axis(half * 0.5) + line
else:
    cam.location = axis(-half * 0.55) + Vector((0, 0, 9.0))
    target = axis(half * 0.2) + Vector((0, 0, 0.0))
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
sc.view_settings.exposure = args.exposure
sc.render.filepath = os.path.abspath(args.out)
os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
bpy.ops.render.render(write_still=True)
print(f"[road] {args.out}")
