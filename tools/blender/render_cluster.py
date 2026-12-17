"""The rev dial and speed cluster, modelled and rendered in Blender.

    python3 tools/blender/render_cluster.py [--out <dir>] [--rpm 4200] [--preview]

A 3D interpretation of the game's instrument cluster, not a capture of the
HUD: a bezel, a dark face, ticks and numerals along a 270-degree sweep, a red
redline band, a needle at --rpm (thousands), a hub and an amber backlight
that matches the game's sodium cluster theme. Two images: a front view of the
dial, and a three-quarter view with the depth of the bezel showing.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/cluster")
ap.add_argument("--rpm", type=float, default=4.2, help="needle position, thousands of rpm (0-9)")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 640, 360, 32
os.makedirs(args.out, exist_ok=True)

# Sodium amber, as the game's cluster backlight (src/app/globals.css --cluster-lamp).
AMBER = (1.0, 0.647, 0.141, 1.0)
RED = (0.9, 0.08, 0.06, 1.0)
INK = (0.92, 0.86, 0.72, 1.0)
FACE = (0.012, 0.012, 0.014, 1.0)
STEEL = (0.25, 0.26, 0.28, 1.0)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.cycles.denoiser = "OPENIMAGEDENOISE"
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.exposure = 0.0
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_depth = "8"


def mat(name, color, emit=0.0, rough=0.4, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = color
        b.inputs["Emission Strength"].default_value = emit
    return m


M = {
    "face": mat("face", FACE, rough=0.7),
    "bezel": mat("bezel", STEEL, rough=0.25, metal=1.0),
    "ink": mat("ink", INK, emit=0.6, rough=0.5),
    "amber": mat("amber", AMBER, emit=6.0, rough=0.3),
    "red": mat("red", RED, emit=4.0, rough=0.3),
    "needle": mat("needle", RED, emit=5.0, rough=0.3),
    "hub": mat("hub", STEEL, rough=0.3, metal=1.0),
}


def obj_mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    return o


def cyl(r, depth, loc, rot=(0, 0, 0), m=None, verts=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    if m:
        obj_mat(o, m)
    return o


# The dial faces the camera along -Y. Its centre is the origin.
# Bezel: a torus ring round the face, then the face itself.
bpy.ops.mesh.primitive_torus_add(major_segments=256, minor_segments=48, major_radius=1.0, minor_radius=0.075, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
obj_mat(bpy.context.active_object, M["bezel"]).scale = (1, 1, 1)
cyl(0.98, 0.04, (0, 0.01, 0), rot=(math.pi / 2, 0, 0), m=M["face"], verts=128)

# The sweep: 270 degrees, from 7 o'clock (min) to 5 o'clock (max). 0 rpm at
# -135 degrees from straight up, 9000 rpm at +135.
def angle_for(rpm_k):
    return math.radians(-135 + 270 * (rpm_k / 9.0))


def polar(r, a):
    # In front of the face (the camera is on -Y): ticks, numerals and needle sit
    # just proud of it, or the face hides them.
    return Vector((r * math.sin(a), -0.035, r * math.cos(a)))


# Ticks: a short bar every 500 rpm, a long one every 1000, a longer one for the
# redline band. Each bar is a thin box laid radially.
for k in range(0, 19):
    rpm_k = k * 0.5
    a = angle_for(rpm_k)
    major = k % 2 == 0
    length = 0.11 if major else 0.06
    tick_mat = M["red"] if rpm_k >= 8.0 else M["ink"]
    bpy.ops.mesh.primitive_cube_add(size=1, location=polar(0.78 - length / 2, a))
    t = bpy.context.active_object
    t.scale = (0.012 if major else 0.007, 0.012, length)
    t.rotation_euler = (0, -a, 0)
    obj_mat(t, tick_mat)

# Numerals 0 to 9 along the arc, in the amber ink.
for k in range(0, 10):
    a = angle_for(float(k))
    bpy.ops.object.text_add(location=polar(0.6, a))
    tx = bpy.context.active_object
    tx.data.body = str(k)
    tx.data.align_x = "CENTER"
    tx.data.align_y = "CENTER"
    tx.data.size = 0.13
    tx.scale = (1, 1, 1)
    tx.rotation_euler = (math.pi / 2, 0, 0)
    tx.location = polar(0.6, a)
    obj_mat(tx, M["ink"] if k < 8 else M["red"])

# The redline band: a thin red arc on the outer edge from 8000 rpm on.
steps = 120
a0, a1 = angle_for(8.0), angle_for(9.0)
for i in range(steps):
    a = a0 + (a1 - a0) * (i + 0.5) / steps
    bpy.ops.mesh.primitive_cube_add(size=1, location=polar(0.9, a))
    s = bpy.context.active_object
    s.scale = (2 * math.pi * 0.9 * (270 / 360) / 9.0 / steps * 1.25, 0.012, 0.07)
    s.rotation_euler = (0, -a, 0)
    obj_mat(s, M["red"])

# The gear / speed window: a dark slot under the hub with an amber readout.
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.02, -0.38))
slot = bpy.context.active_object
slot.scale = (0.42, 0.012, 0.16)
obj_mat(slot, M["face"])
bpy.ops.object.text_add(location=(0, -0.01, -0.36))
g = bpy.context.active_object
g.data.body = "3"
g.data.align_x = "CENTER"
g.data.size = 0.26
g.rotation_euler = (math.pi / 2, 0, 0)
obj_mat(g, M["amber"])
bpy.ops.object.text_add(location=(0, -0.01, -0.1))
u = bpy.context.active_object
u.data.body = "x1000 r/min"
u.data.align_x = "CENTER"
u.data.size = 0.07
u.rotation_euler = (math.pi / 2, 0, 0)
obj_mat(u, M["ink"])

# The needle, from the hub out past the ticks, and the hub.
a = angle_for(args.rpm)
bpy.ops.mesh.primitive_cube_add(size=1, location=polar(0.46, a))
n = bpy.context.active_object
n.scale = (0.016, 0.012, 0.9)
n.rotation_euler = (0, -a, 0)
obj_mat(n, M["needle"])
cyl(0.07, 0.03, (0, 0.03, 0), rot=(math.pi / 2, 0, 0), m=M["hub"], verts=48)

# The backlight: an amber area light behind the face, so the ring and the
# numerals glow as the sodium clusters do, and a soft key from above.
bpy.ops.object.light_add(type="AREA", location=(0, 0.6, 0.0))
bl = bpy.context.active_object
bl.data.energy = 350
bl.data.color = (1.0, 0.647, 0.141)
bl.data.size = 2.4
bl.rotation_euler = (math.pi / 2, 0, 0)  # faces -Y: lights the face from behind it
bpy.ops.object.light_add(type="AREA", location=(0.8, -3.0, 2.4))
key = bpy.context.active_object
key.data.energy = 220
key.data.size = 2.0
key.rotation_euler = (math.radians(55), 0, math.radians(20))
world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.004, 0.006, 1)

# Two cameras: the dial straight on, and a three-quarter view showing the bezel.
views = {
    "front": ((0, -9.8, 0.0), (0, 0, 0)),
    "angle": ((3.4, -7.0, 1.8), (0, 0, 0)),
}
written = []
for name, (loc, look) in views.items():
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    direction = Vector(look) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 85 if name == "front" else 60
    sc.camera = cam
    sc.render.filepath = os.path.join(os.path.abspath(args.out), f"cluster-{name}.png")
    bpy.ops.render.render(write_still=True)
    written.append(sc.render.filepath)
    bpy.data.objects.remove(cam, do_unlink=True)
print("[cluster] wrote", *written, sep="\n  ")
