"""The game's street signs at night, rendered in Blender.

    node tools/shots/export-signs.mjs
    python3 tools/blender/render_signs.py [--glb press/renders/signs/glb/signs.glb]
        [--out press/renders/signs] [--views line,close] [--preview]

The 100 km/h speed sign, the overhead "Love Street" board and a lit bus-stop
panel, side by side on a strip of road, lit by a sodium street lamp and a
little moonlight. "line" shows all three; "close" is the street-name board.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--glb", default="press/renders/signs/glb/signs.glb")
ap.add_argument("--out", default="press/renders/signs")
ap.add_argument("--views", default="line,close")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--exposure", type=float, default=0.5)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 1280, 720, 32

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))

# Ground: dark tarmac with a faint sheen.
bpy.ops.mesh.primitive_plane_add(size=200.0, location=(0, 0, 0))
g = bpy.context.active_object
gm = bpy.data.materials.new("Ground"); gm.use_nodes = True
b = gm.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (0.02, 0.021, 0.025, 1); b.inputs["Roughness"].default_value = 0.4
g.data.materials.append(gm)

# The sign faces glow on their own; make sure nothing in the file is unlit black.
for m in bpy.data.materials:
    node = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if node is not None and m.name.startswith(("speed-sign-face", "shelter-sign")):
        node.inputs["Emission Strength"].default_value = max(node.inputs["Emission Strength"].default_value, 0.6)

w = bpy.data.worlds.new("Night"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.003, 0.005, 0.012, 1)


def light(kind, name, loc, target, energy, size, color, size_y=None):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    if kind == "AREA":
        d.size = size
        if size_y:
            d.shape = "RECTANGLE"; d.size_y = size_y
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# Signs face glTF +Z = Blender -Y. A sodium lamp high on the left and a softer fill.
light("AREA", "Lamp", Vector((-6, -9, 9)), Vector((-2, 0, 3)), 26000, 1.6, studio_def.SODIUM)
light("AREA", "Lamp2", Vector((8, -10, 8)), Vector((2, 0, 3)), 14000, 1.4, studio_def.SODIUM)
light("AREA", "Fill", Vector((0, -20, 12)), Vector((0, 0, 3)), 2500, 18, (0.6, 0.7, 1.0), 6)

sc.render.engine = "CYCLES"
cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True
cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
os.makedirs(args.out, exist_ok=True)

VIEWS = {
    "line": (Vector((-1.5, -19.0, 2.6)), Vector((-1.5, 0, 3.4)), 32.0),
    "close": (Vector((-9.0, -11.0, 3.2)), Vector((-9.0, 0, 4.0)), 42.0),
}
for name in [v for v in args.views.split(",") if v]:
    pos, aim, lens = VIEWS[name]
    if "Cam" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["Cam"])
    cd = bpy.data.cameras.new("Cam"); cd.lens = lens; cd.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = pos
    cam.rotation_euler = (aim - pos).to_track_quat("-Z", "Y").to_euler()
    path = os.path.abspath(os.path.join(args.out, f"signs-{name}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[signs] {name} -> {path}")
