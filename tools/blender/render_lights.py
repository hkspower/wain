"""The game's street lights at night, rendered in Blender.

    node tools/shots/export-road.mjs --s 2275          # a straight stretch
    node tools/shots/export-lamp.mjs                   # the lamp
    python3 tools/blender/render_lights.py [--road ...] [--lamp ...] [--out press/renders/lights]
        [--views street,head] [--preview]

Street lamps every 30 m down the kerb with their arms over the road, a sodium
area light under each head, a thin haze so the light shows as a cone, and the
tarmac pooling under each lamp. "street" looks down the road from the driver's
seat; "head" looks up at one lamp's head from the footpath.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--road", default="press/renders/road/glb/road.glb")
ap.add_argument("--lamp", default="press/renders/lamps/glb/street-lamp.glb")
ap.add_argument("--out", default="press/renders/lights")
ap.add_argument("--views", default="street,head")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--yellow", action="store_true", help="push the lamps from sodium amber to a clean yellow")
ap.add_argument("--haze", type=float, default=0.0012, help="haze density (default 0.0012)")
ap.add_argument("--exposure", type=float, default=0.0)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32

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
    if o.type == "MESH" and o.name == "road":
        for m in o.data.materials:
            node = m.node_tree.nodes.get("Principled BSDF") if m and m.node_tree else None
            if node is not None:
                node.inputs["Roughness"].default_value = min(node.inputs["Roughness"].default_value, 0.42)

# One lamp imported for the measurements, then a fresh import at every position
# down the left kerb, the arm reaching over the road.
probe = import_glb(args.lamp)
lmn, lmx = bounds(probe)
for o in probe:
    bpy.data.objects.remove(o)
head_x = lmx.x if abs(lmx.x) >= abs(lmn.x) else lmn.x   # which way the arm points
arm_dir = 1.0 if head_x > 0 else -1.0
KERB_X = rmn.x - 1.2
Y0, Y1 = rmn.y + 8.0, rmx.y - 8.0
pos = []
y = Y0
while y <= Y1:
    pos.append(y)
    y += 30.0
for y in pos:
    objs = import_glb(args.lamp)
    for o in objs:
        if o.parent is None:
            o.location = Vector((KERB_X, y, rmx.z))
            if arm_dir < 0:
                o.rotation_euler[2] += math.pi

# The head's position (x towards the road, z at the lens) for the lights.
head_off = abs(head_x) - 0.5
head_z = lmx.z - 0.3
SODIUM = (1.0, 0.70, 0.08) if args.yellow else studio_def.SODIUM


def light(kind, name, loc, target, energy, size, color, size_y=None, spot=None):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    if kind == "AREA":
        d.size = size
        if size_y:
            d.shape = "RECTANGLE"; d.size_y = size_y
    else:
        d.spot_size = math.radians(spot or 90); d.spot_blend = 0.8; d.shadow_soft_size = 0.2
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


for k, y in enumerate(pos):
    hx = KERB_X + arm_dir * head_off
    light("SPOT", f"Lamp{k}", Vector((hx, y, rmx.z + head_z)), Vector((hx, y, rmx.z)), 52000, 0.0, SODIUM, spot=120)
light("AREA", "Fill", Vector((0, (Y0 + Y1) / 2, rmx.z + 40)), Vector((0, (Y0 + Y1) / 2, rmx.z)), 250, 60, (0.5, 0.6, 1.0))

# A little moonlight so the poles and kerb read against the haze.
sun = bpy.data.lights.new("Moon", "SUN"); sun.energy = 1.6; sun.color = (0.7, 0.8, 1.0)
so = bpy.data.objects.new("Moon", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(55), 0, math.radians(35))

# Sky and a thin haze, so the cones of light read.
w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
nt = w.node_tree
nt.nodes["Background"].inputs["Color"].default_value = (0.002, 0.003, 0.008, 1.0)
vol = nt.nodes.new("ShaderNodeVolumeScatter")
vol.inputs["Density"].default_value = args.haze
vol.inputs["Anisotropy"].default_value = 0.35
vol.inputs["Color"].default_value = (1.0, 0.8, 0.3, 1.0) if args.yellow else (1.0, 0.85, 0.65, 1.0)
nt.links.new(vol.outputs[0], nt.nodes["World Output"].inputs["Volume"])

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
cy.max_bounces = 6; cy.volume_bounces = 1; cy.volume_step_rate = 2.0
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = args.exposure
os.makedirs(args.out, exist_ok=True)

VIEWS = {
    "street": (Vector((-1.9, Y0 - 6.0, rmx.z + 1.3)), Vector((-1.0, Y1, rmx.z + 2.2)), 24.0),
    "head": (Vector((KERB_X + arm_dir * 5.0, pos[min(1, len(pos) - 1)] - 13.0, rmx.z + 1.2)),
             Vector((KERB_X + arm_dir * head_off * 0.7, pos[min(1, len(pos) - 1)], rmx.z + head_z - 1.8)), 40.0),
    # A full 360 x 180 degree equirectangular panorama from the middle of the road,
    # between two lamps, at head height. The centre of the frame looks down the road.
    "pano": (Vector((0.0, (Y0 + Y1) / 2 + 15.0 * 0, rmx.z + 1.6)), Vector((0.0, (Y0 + Y1) / 2 + 10.0, rmx.z + 1.6)), 24.0),
}
for name in [v for v in args.views.split(",") if v]:
    pos_, aim, lens = VIEWS[name]
    if "Cam" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Cam"])
    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = lens; cam_d.sensor_width = 36.0
    if name == "pano":
        cam_d.type = "PANO"; cam_d.panorama_type = "EQUIRECTANGULAR"
        cam_d.latitude_min, cam_d.latitude_max = -math.pi / 2, math.pi / 2
        cam_d.longitude_min, cam_d.longitude_max = -math.pi, math.pi
        sc.render.resolution_x, sc.render.resolution_y = args.width, args.width // 2
    else:
        sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
    cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = pos_
    cam.rotation_euler = (aim - pos_).to_track_quat("-Z", "Y").to_euler()
    path = os.path.abspath(os.path.join(args.out, f"lights-{name}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[lights] {name} -> {path}")
