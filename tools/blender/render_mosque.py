"""The Grand Mosque, Kuwait City, rendered in Blender as a night still for the website.

    python3.13 tools/blender/render_mosque.py [--out <dir>] [--width 1920] [--height 1080] [--samples 96] [--preview]

Built from simple shapes, to the building's broad layout as it is commonly
described: a white stone hall with a colonnade, one large central dome with
a gold finial, four slender minarets at the corners, four smaller domes at
the mid-sides, and a long reflecting pool across the forecourt. It is an
approximation for a background, not a survey: the proportions are the
building's in outline, and the detail is suggested.

Lit as a night scene: warm floodlights from the forecourt, a dark blue sky.
"""
import argparse, math, os, sys
import bpy
import bmesh
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/mosque")
ap.add_argument("--width", type=int, default=1920)
ap.add_argument("--height", type=int, default=1080)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--exposure", type=float, default=0.0, help="view exposure in stops")
ap.add_argument("--preview", action="store_true", help="640x360 at 32 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 640, 360, 32

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"
sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_depth = "8"


def material(name, rgb, rough=0.5, metal=0.0, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit, 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    return m


STONE = material("stone", (0.90, 0.88, 0.82), rough=0.35)
DOME = material("dome", (0.93, 0.92, 0.88), rough=0.25)
GOLD = material("gold", (1.0, 0.76, 0.32), rough=0.22, metal=1.0)
COLUMN = material("column", (0.86, 0.84, 0.79), rough=0.4)
PLAZA = material("plaza", (0.58, 0.53, 0.45), rough=0.85)
WATER = material("water", (0.015, 0.035, 0.05), rough=0.02)
DARK = material("recess", (0.03, 0.03, 0.035), rough=0.6)


def box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.data.materials.append(mat)
    return o


def cylinder(name, center, r0, r1, depth, mat, verts=32):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r0, radius2=r1, depth=depth, location=center)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


def dome(name, center, radius, mat, cut_below=True):
    """A hemisphere: a UV sphere with everything below its equator removed."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=radius, location=center)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    if cut_below:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        cutoff = [v for v in bm.verts if v.co.z < -1e-6]
        bmesh.ops.delete(bm, geom=cutoff, context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
    # Smooth shading, so the dome reads as one curved surface rather than facets.
    for poly in o.data.polygons:
        poly.use_smooth = True
    return o


def torus_ring(name, center, major, minor, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=center)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


# --- Forecourt: the plaza, and a long pool across it ----------------------
box("plaza", (0, -95, -0.5), (420, 260, 1.0), PLAZA)
box("pool", (0, -70, 0.02), (280, 40, 0.04), WATER)

# --- The hall: a white stone block with a colonnade on three sides --------
HALL_W, HALL_D, HALL_H = 110.0, 110.0, 16.0
box("hall", (0, 0, HALL_H / 2), (HALL_W, HALL_D, HALL_H), STONE)
COLS = 14
for side in range(4):
    for i in range(COLS):
        t = -HALL_W / 2 + 6.0 + i * (HALL_W - 12.0) / (COLS - 1)
        if side == 0:
            x, y = t, -HALL_D / 2 - 2.0
        elif side == 1:
            x, y = t, HALL_D / 2 + 2.0
        elif side == 2:
            x, y = -HALL_W / 2 - 2.0, t
        else:
            x, y = HALL_W / 2 + 2.0, t
        cylinder(f"column-{side}-{i}", (x, y, 6.5), 0.85, 0.7, 13.0, COLUMN)
# A dark band behind the columns, so the colonnade reads as openings
box("colonnade-shadow", (0, -HALL_D / 2 - 0.2, 6.0), (HALL_W - 4.0, 0.6, 9.0), DARK)

# --- The central dome: a drum, then the dome, then a gold finial ----------
DRUM_R, DRUM_H = 26.0, 8.0
cylinder("drum", (0, 0, HALL_H + DRUM_H / 2), DRUM_R, DRUM_R, DRUM_H, DOME, verts=64)
dome("dome", (0, 0, HALL_H + DRUM_H), 26.0, DOME)
cylinder("dome-neck", (0, 0, HALL_H + DRUM_H + 26.0 + 0.6), 1.2, 0.9, 1.4, GOLD, verts=24)
bpy.ops.mesh.primitive_uv_sphere_add(radius=2.2, location=(0, 0, HALL_H + DRUM_H + 26.0 + 2.6))
bpy.context.active_object.name = "finial"
bpy.context.active_object.data.materials.append(GOLD)

# --- Four small domes at the mid-sides, on short drums --------------------
for (x, y) in [(-44.0, 0.0), (44.0, 0.0), (0.0, -44.0), (0.0, 44.0)]:
    cylinder(f"small-drum-{x}-{y}", (x, y, HALL_H + 2.0), 7.5, 7.5, 4.0, DOME, verts=40)
    dome(f"small-dome-{x}-{y}", (x, y, HALL_H + 4.0), 7.5, DOME)

# --- Four minarets at the corners ----------------------------------------
MIN_H = 62.0
for (x, y) in [(-62.0, -62.0), (62.0, -62.0), (-62.0, 62.0), (62.0, 62.0)]:
    cylinder(f"minaret-{x}-{y}", (x, y, MIN_H / 2), 2.6, 1.5, MIN_H, STONE, verts=32)
    for h in (34.0, 50.0):
        torus_ring(f"balcony-{x}-{y}-{h}", (x, y, h), 2.4, 0.45, STONE)
    cylinder(f"minaret-cap-{x}-{y}", (x, y, MIN_H + 3.0), 1.6, 0.0, 6.0, DOME, verts=32)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.7, location=(x, y, MIN_H + 6.3))
    bpy.context.active_object.name = f"minaret-tip-{x}-{y}"
    bpy.context.active_object.data.materials.append(GOLD)

# --- Night light: the sky, a faint key from above, warm floodlights -------
world = bpy.data.worlds.new("Night")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.010, 0.014, 0.028, 1.0)
bg.inputs["Strength"].default_value = 1.0

bpy.ops.object.light_add(type="AREA", location=(-120, -180, 160))
key = bpy.context.active_object
key.data.energy = 900.0
key.data.size = 160.0
key.rotation_euler = (math.radians(55), 0, math.radians(-15))
key.data.color = (0.55, 0.65, 1.0)

FLOODS = [(-90, -110), (90, -110), (-120, 20), (120, 20), (0, -150), (-40, -150), (40, -150),
          (-70, -150), (70, -150), (-150, -60), (150, -60)]
for i, (x, y) in enumerate(FLOODS):
    bpy.ops.object.light_add(type="SPOT", location=(x, y, 2.0))
    spot = bpy.context.active_object
    spot.name = f"flood-{i}"
    target = Vector((x * 0.25, y * 0.25, 40.0))
    direction = (target - spot.location).normalized()
    spot.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    spot.data.energy = 140000.0
    spot.data.spot_size = math.radians(60)
    spot.data.spot_blend = 0.7
    spot.data.color = (1.0, 0.84, 0.6)

# --- Camera: a low three-quarter view from the forecourt ------------------
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 35.0
cam_d.sensor_width = 36.0
# Fit the width, whatever the frame's shape. The default fits the longer side, which in a
# portrait frame is the height, so the same lens would crop the building's sides. In a
# landscape frame the width is the longer side already, so the picture does not change.
cam_d.sensor_fit = "HORIZONTAL"
cam = bpy.data.objects.new("Cam", cam_d)
bpy.context.collection.objects.link(cam)
cam.location = Vector((-150.0, -230.0, 26.0))
aim = Vector((0.0, 0.0, 36.0))
cam.rotation_euler = (aim - cam.location).normalized().to_track_quat("-Z", "Y").to_euler()
sc.camera = cam

# --- Render ---------------------------------------------------------------
os.makedirs(args.out, exist_ok=True)
path = os.path.abspath(os.path.join(args.out, "grand-mosque-night.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print(f"[mosque] saved {path}")
