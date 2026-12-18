"""A roadside aftermarket parts shop at night, built and rendered in Blender.

    python3.13 tools/blender/render_shop.py [--out <dir>] [--width 1920] [--height 1080] [--samples 96] [--preview]

A single-storey block on the kerb of the Gulf Road: a plain rendered front with
two roller doors, a lit display window with parts on shelves, a fascia sign in
English and Arabic, and a sodium lamp over the forecourt. Built from primitives
so it is cheap to render; it is an illustration of the shop, not a surveyed
building.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/shop")
ap.add_argument("--width", type=int, default=1920)
ap.add_argument("--height", type=int, default=1080)
ap.add_argument("--samples", type=int, default=96)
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
sc.view_settings.exposure = 0.0


def mat(name, rgb, rough=0.6, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


def box(name, loc, size, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.data.materials.append(m)
    return o


def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Walls, roof and kerb.
wall = mat("wall", (0.36, 0.34, 0.31), rough=0.85)
roofm = mat("roof", (0.18, 0.18, 0.2), rough=0.7)
door = mat("roller", (0.55, 0.56, 0.6), rough=0.4, metal=0.6)
asphalt = mat("road", (0.05, 0.05, 0.055), rough=0.9)
glowwin = mat("window", (0.5, 0.42, 0.3), rough=0.2, emit=(1.0, 0.75, 0.4), strength=1.2)
shelf = mat("shelf", (0.12, 0.12, 0.14), rough=0.5)
part = mat("part", (0.8, 0.2, 0.1), rough=0.35, metal=0.3)
sign = mat("sign", (0.06, 0.06, 0.07), rough=0.4)
signlit = mat("signlit", (0.9, 0.6, 0.2), rough=0.3, emit=(1.0, 0.7, 0.2), strength=1.5)
letters = mat("letters", (1.0, 0.85, 0.45), rough=0.3, emit=(1.0, 0.8, 0.4), strength=3.0)
# The front is glass: a clear, transmitting pane with a dark frame.
glass = mat("glass", (0.85, 0.9, 0.95), rough=0.02)
gb = glass.node_tree.nodes["Principled BSDF"]
gb.inputs["Transmission Weight"].default_value = 1.0
gb.inputs["IOR"].default_value = 1.45
frame = mat("frame", (0.05, 0.05, 0.06), rough=0.4, metal=0.5)

box("ground", (0, 0, -0.05), (40, 40, 0.1), asphalt)
# The walls: back, two sides and the roof. The front (-Y) face is all glass.
box("wall-back", (0, 2.9, 1.8), (9.0, 0.2, 3.6), wall)
box("wall-left", (-4.4, 0, 1.8), (0.2, 6.0, 3.6), wall)
box("wall-right", (4.4, 0, 1.8), (0.2, 6.0, 3.6), wall)
box("roof", (0, 0, 3.75), (9.3, 6.3, 0.3), roofm)
# One full-width glass pane from the kerb up to the fascia, with a dark frame.
box("glass-front", (0, -3.0, 1.85), (8.6, 0.03, 3.5), glass)
for i, x in enumerate((-3.0, -1.0, 1.0, 3.0)):
    box(f"mullion-{i}", (x, -3.02, 1.85), (0.08, 0.08, 3.5), frame)
box("sill", (0, -3.02, 0.12), (8.8, 0.14, 0.12), frame)
# Shelves of parts inside, against the back wall, seen through the glass.
for z in (0.9, 1.5, 2.1):
    box(f"shelf-{z}", (0, 2.5, z), (7.6, 0.6, 0.05), shelf)
    for i in range(6):
        box(f"part-{z}-{i}", (-3.0 + i * 1.2, 2.45, z + 0.12), (0.3, 0.12, 0.2), part)
# Fascia sign, English and Arabic on one board.
box("fascia", (0, -3.06, 3.2), (6.0, 0.12, 0.7), sign)
box("fascia-lit", (0, -3.12, 3.2), (5.6, 0.04, 0.4), signlit)
# The shop name, in raised letters on the fascia (Latin only: the stock font has no Arabic).
bpy.ops.object.text_add(location=(0, -3.2, 3.05))
t = bpy.context.active_object
t.name = "name"
t.data.body = "NIGHT RACERS PARTS"
t.data.size = 0.42
t.data.align_x = "CENTER"
t.data.extrude = 0.02
t.rotation_euler = (math.radians(90), 0, 0)
t.data.materials.append(letters)
# Kerb and the forecourt.
box("kerb", (0, -4.2, 0.08), (9.6, 0.4, 0.16), wall)
# A sodium lamp over the forecourt.
pole = mat("pole", (0.1, 0.1, 0.11), rough=0.5, metal=0.6)
box("pole", (4.6, -4.6, 2.2), (0.12, 0.12, 4.4), pole)
area("lamp", (4.6, -4.4, 4.6), (4.6, -4.4, 0.0), 900, 2.0, (1.0, 0.66, 0.22))
# The city: a soft fill and a cool sky light.
area("sky", (0, 0, 14), (0, 0, 0), 120, 20, (0.45, 0.55, 0.9))
area("window-glow", (0.0, -6.0, 1.5), (0.0, -3.0, 1.5), 120, 6.0, (1.0, 0.8, 0.5))
# The inside of the shop, lit from the ceiling, so the shelves read through the glass.
area("interior", (0.0, 0.5, 3.3), (0.0, 0.5, 0.0), 260, 4.0, (1.0, 0.8, 0.5))

world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.01, 0.013, 0.022, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0

cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 35
cam_d.sensor_width = 36
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
loc = Vector((-7.5, -13.0, 2.2))
aim = Vector((0.0, -2.0, 1.8))
cam.location = loc
cam.rotation_euler = (aim - loc).to_track_quat("-Z", "Y").to_euler()

path = os.path.abspath(os.path.join(args.out, "shop-front.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[shop] wrote", path)
