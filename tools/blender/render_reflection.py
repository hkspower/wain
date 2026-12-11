"""A car's paint reflecting a wet road at night, rendered in Blender.

    node tools/shots/export-road.mjs --s 2275         # the straight stretch, with its marks
    python3 tools/blender/render_reflection.py [--car black-demon] [--road ...]
        [--views side,close] [--out press/renders/reflection] [--preview]

The road is wet: a glossy surface, so the sodium street lamps and the sky
are seen in the tarmac and in the paint. The car stands in the middle lane
and is seen three-quarter from the kerb ("side"), and close on its flank
("close"), where the lamp reflections read best in the paint.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--car", default="black-demon")
ap.add_argument("--road", default="press/renders/road/glb/road.glb")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--views", default="side,close")
ap.add_argument("--out", default="press/renders/reflection")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--exposure", type=float, default=0.3)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 48

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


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


road = import_glb(args.road)
rmn, rmx = bounds(road)
for o in road:
    if o.type == "MESH":
        for m in o.data.materials:
            node = m.node_tree.nodes.get("Principled BSDF") if m and m.node_tree else None
            if node is not None:
                node.inputs["Roughness"].default_value = 0.06   # wet: a glossy skin over the tarmac
                if "Specular IOR Level" in node.inputs:
                    node.inputs["Specular IOR Level"].default_value = 0.9

# The car, in the middle lane, nose toward -Y (the render convention).
objs = import_glb(os.path.join(args.glb_dir, f"{args.car}.glb"))
roots = [o for o in objs if o.parent is None]
pivot = bpy.data.objects.new(f"car-{args.car}", None)
sc.collection.objects.link(pivot)
for o in roots:
    o.parent = pivot
bpy.context.view_layer.update()
pivot.rotation_euler = (0, 0, math.pi)
bpy.context.view_layer.update()
mn, mx = bounds(objs)
cx = (mn.x + mx.x) / 2
pivot.location = Vector((0.0 - cx, -mx.y, rmx.z - mn.z))
bpy.context.view_layer.update()
mn, mx = bounds(objs)
car_mid = (mn + mx) / 2

w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.010, 0.014, 0.026, 1.0)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0


def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = color
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Sodium lamps down both kerbs, high enough to be seen in the wet road and in the paint.
y0, y1 = rmn.y + 10, rmx.y - 10
for k in range(int((y1 - y0) // 30) + 1):
    y = y0 + k * 30
    for side in (-1, 1):
        area(f"Lamp{k}{side}", Vector((side * 8.5, y, 9.0)), Vector((side * 2.0, y, 0.0)), 4200, 1.8, studio_def.SODIUM)
# A cool sky fill from above, and a soft fill from the camera side so the flank is not black.
area("Sky", Vector((0, car_mid.y, 30)), Vector((0, car_mid.y, 0)), 600, 40, (0.55, 0.65, 1.0))
area("Flank", Vector((9.0, car_mid.y - 4, 2.2)), Vector((0, car_mid.y, 0.8)), 900, 3.0, (1.0, 0.96, 0.9))

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
cy.max_bounces = 8; cy.glossy_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"
sc.view_settings.exposure = args.exposure
os.makedirs(args.out, exist_ok=True)

VIEWS = {
    # three-quarter from the kerb, low, looking back at the car
    "side": (Vector((7.5, car_mid.y + 8.5, 1.1)), Vector((0.0, car_mid.y, 0.7)), 35.0),
    # close on the flank, level with the door, where the paint reflects the lamps
    "close": (Vector((5.0, car_mid.y - 2.2, 0.95)), Vector((0.0, car_mid.y + 0.5, 0.8)), 50.0),
}
for name in [v for v in args.views.split(",") if v]:
    pos, aim, lens = VIEWS[name]
    if "Cam" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Cam"])
    cd = bpy.data.cameras.new("Cam"); cd.lens = lens; cd.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = pos
    cam.rotation_euler = (aim - pos).to_track_quat("-Z", "Y").to_euler()
    path = os.path.abspath(os.path.join(args.out, f"reflection-{args.car}-{name}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[reflection] {name} -> {path}")
