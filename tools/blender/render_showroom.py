"""All the game's cars in a showroom, rendered in Blender.

    node tools/shots/export-cars.mjs                    # the cars as the game builds them
    python3 tools/blender/render_showroom.py [--out press/renders/showroom] [--preview]
        [--only id,id,...] [--width 3840 --height 2160] [--samples 96]

The cars (press/renders/glb/<id>.glb) stand in rows on a dark glossy floor,
the most expensive at the back, every nose turned toward the camera a little.
A ceiling of light panels above each car, a lit back wall, and a long window
of light along each side give the paint something to reflect.
"""
import argparse, json, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--cars", default="press/renders/cars.json")
ap.add_argument("--out", default="press/renders/showroom")
ap.add_argument("--only", default="")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--exposure", type=float, default=0.4)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 1280, 720, 24

recs = json.load(open(args.cars))
ids = [r["id"] for r in sorted(recs, key=lambda r: r["price"])]
if args.only:
    want = args.only.split(",")
    ids = [i for i in ids if i in want]
PER_ROW = 6
COL, ROW = 6.6, 9.0     # metres between cars across and between rows
rows = [ids[i:i + PER_ROW] for i in range(0, len(ids), PER_ROW)]


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    return [o for o in bpy.data.objects if o not in before]


def bounds(objs):
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
n_rows = len(rows)

# The cars: the cheapest in the front row, the most expensive at the back.
for r, row in enumerate(rows):
    for k, cid in enumerate(row):
        objs = import_glb(os.path.join(args.glb_dir, f"{cid}.glb"))
        roots = [o for o in objs if o.parent is None]
        pivot = bpy.data.objects.new(f"car-{cid}", None)
        sc.collection.objects.link(pivot)
        for o in roots:
            o.parent = pivot
        bpy.context.view_layer.update()
        mn, mx = bounds(objs)
        cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
        # Nose toward the camera (-Y), turned a little toward the middle of the room.
        x = (k - (len(row) - 1) / 2) * COL
        turn = math.radians(-14.0 * (x / (PER_ROW * COL / 2)))
        pivot.location = Vector((x - cx, r * ROW - cy, -mn.z))
        pivot.rotation_euler = (0, 0, turn)
        bpy.context.view_layer.update()

width = PER_ROW * COL + 10.0
depth = n_rows * ROW + 8.0
y_back = (n_rows - 1) * ROW + 6.0

# Floor: dark, polished.
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, (n_rows - 1) * ROW / 2, 0))
fl = bpy.context.active_object
fl.scale = (width + 24.0, depth + 40.0, 1.0)
fm = bpy.data.materials.new("Floor"); fm.use_nodes = True
b = fm.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (0.018, 0.019, 0.022, 1)
b.inputs["Roughness"].default_value = 0.24
b.inputs["Specular IOR Level"].default_value = 0.6
fl.data.materials.append(fm)

# Back wall: dark, with a band of light across it.
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, y_back, 6.0), rotation=(math.pi / 2, 0, 0))
wall = bpy.context.active_object
wall.scale = (width + 24.0, 12.0, 1.0)
wm = bpy.data.materials.new("Wall"); wm.use_nodes = True
wm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.02, 0.022, 0.028, 1)
wm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
wall.data.materials.append(wm)
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, y_back - 0.05, 4.2), rotation=(math.pi / 2, 0, 0))
band = bpy.context.active_object
band.scale = (width * 0.8, 0.5, 1.0)
bm = bpy.data.materials.new("Band"); bm.use_nodes = True
bn = bm.node_tree.nodes["Principled BSDF"]
bn.inputs["Base Color"].default_value = (0, 0, 0, 1)
bn.inputs["Emission Color"].default_value = (1.0, 0.62, 0.28, 1)
bn.inputs["Emission Strength"].default_value = 14.0
band.data.materials.append(bm)

# World: nearly black room.
w = bpy.data.worlds.new("Room"); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.004, 0.005, 0.008, 1.0)


def area(name, loc, target, energy, size, size_y=None, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size
    if size_y is not None:
        d.shape = "RECTANGLE"; d.size_y = size_y
    d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Ceiling light panels: one above every car, and long strips between the rows.
for r, row in enumerate(rows):
    for k in range(len(row)):
        x = (k - (len(row) - 1) / 2) * COL
        area(f"Panel{r}-{k}", Vector((x, r * ROW, 7.0)), Vector((x, r * ROW, 0)), 1900, 3.0, 2.2, (1.0, 0.96, 0.9))
    if r < n_rows - 1:
        area(f"Strip{r}", Vector((0, r * ROW + ROW / 2, 7.5)), Vector((0, r * ROW + ROW / 2, 0)), 3600, width * 0.7, 0.5, (1.0, 0.94, 0.85))
# Side windows of light, and a cool fill from behind the camera.
for side in (-1, 1):
    area(f"Window{side}", Vector((side * (width / 2 + 4), (n_rows - 1) * ROW / 2, 4.5)), Vector((0, (n_rows - 1) * ROW / 2, 0.5)), 9000, 9.0, 3.2, (0.75, 0.85, 1.0))
area("Front", Vector((0, -26.0, 8.0)), Vector((0, (n_rows - 1) * ROW / 2, 0.5)), 5200, 14.0, 4.0, (1.0, 0.98, 0.95))

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
cy.max_bounces = 8; cy.glossy_bounces = 5; cy.transmission_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = args.exposure

cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = 27.0; cam_d.sensor_width = 36.0
cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
mid_y = (n_rows - 1) * ROW / 2
cam.location = Vector((-9.0, -17.0 - 2.0 * n_rows, 6.0 + 1.6 * n_rows))
aim = Vector((0.0, mid_y + 3.0, 0.4))
cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()

os.makedirs(args.out, exist_ok=True)
path = os.path.abspath(os.path.join(args.out, "showroom.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print(f"[showroom] {len(ids)} cars -> {path}")
