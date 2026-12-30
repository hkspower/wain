"""Render one car's rim and tyre on their own, as a product shot, in Blender.

    python3.13 tools/blender/render_rims.py --glb <car.glb> --id <car-id> [--out DIR]
        [--width 1920] [--height 1080] [--samples 160] [--preview]

Takes the front-left wheel from a car model made by import_blend_cars.py (the
object named wheel-front-left, which holds the rim and the tyre), deletes the rest
of the car, and shoots the wheel alone on a dark studio ground with one soft key
light and a strip behind it. The wheel is seen from outside the car, a little
above its centre, so the spokes, the lip and the barrel all show.

The rim keeps the car's own materials (rim-dark, tire) from the model.
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--id", required=True, help="the car's id, used in the output name")
ap.add_argument("--out", default="press/renders/rims")
ap.add_argument("--width", type=int, default=1920)
ap.add_argument("--height", type=int, default=1080)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--preview", action="store_true", help="640x360 at 32 samples")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 640, 360, 32

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb), import_pack_images=True, merge_vertices=False)

wheel = bpy.data.objects.get("wheel-front-left")
if wheel is None:
    raise RuntimeError(f"{args.glb} has no wheel-front-left object: import it with import_blend_cars.py --whole")
for ob in list(bpy.data.objects):
    if ob is not wheel and ob.type in ("MESH", "EMPTY", "ARMATURE"):
        bpy.data.objects.remove(ob, do_unlink=True)
# Keep the wheel at the origin, standing on its tyre.
bpy.context.view_layer.update()
corners = [wheel.matrix_world @ Vector(c) for c in wheel.bound_box]
centre = sum(corners, Vector()) / 8.0
wheel.location -= Vector((centre.x, centre.y, centre.z))
bpy.context.view_layer.update()
corners = [wheel.matrix_world @ Vector(c) for c in wheel.bound_box]
mn = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
mx = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
size = mx - mn
radius = max(size.x, size.y, size.z) / 2.0

# The model's materials come in with their colours lost, so give the wheel its own:
# dark rubber for the tyre, polished silver metal for the rim.
for m in wheel.data.materials:
    if m is None or not m.node_tree:
        continue
    node = m.node_tree.nodes.get("Principled BSDF")
    if node is None:
        continue
    # The colour comes in through a mix with the model's vertex colours, which are white
    # here; unplug it so the value below is the colour that shows.
    for link in list(m.node_tree.links):
        if link.to_node is node and link.to_socket.name == "Base Color":
            m.node_tree.links.remove(link)
    if m.name.startswith("tire"):
        node.inputs["Base Color"].default_value = (0.035, 0.035, 0.038, 1.0)
        node.inputs["Roughness"].default_value = 0.7
        node.inputs["Metallic"].default_value = 0.0
    elif m.name.startswith("rim"):
        node.inputs["Base Color"].default_value = (0.72, 0.73, 0.75, 1.0)
        node.inputs["Roughness"].default_value = 0.22
        node.inputs["Metallic"].default_value = 1.0

# A dark studio ground, so the rim reads against it.
bpy.ops.mesh.primitive_plane_add(size=radius * 12, location=(0, 0, mn.z))
ground = bpy.context.active_object
gm = bpy.data.materials.new("Stage")
gb = gm.node_tree.nodes["Principled BSDF"]
gb.inputs["Base Color"].default_value = (0.02, 0.02, 0.022, 1.0)
gb.inputs["Roughness"].default_value = 0.45
ground.data.materials.append(gm)

# One soft key from upper front-outside, one thin strip behind for the rim's edge.
def area(name, loc, target, energy, size_m):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy
    d.size = size_m
    ob = bpy.data.objects.new(name, d)
    sc.collection.objects.link(ob)
    ob.location = loc
    direction = (Vector(target) - Vector(loc)).normalized()
    ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return ob

area("Key", (radius * 1.8, -radius * 2.2, radius * 1.6), (0, 0, 0), 900.0 * radius, radius * 1.2)
area("Strip", (-radius * 1.2, radius * 1.8, radius * 1.4), (0, 0, 0), 500.0 * radius, radius * 0.25)

w = bpy.data.worlds.new("Stage")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.012, 0.014, 1.0)

# Camera outside the car, a little above the hub, looking at the wheel's centre.
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 50.0
cam_d.sensor_fit = "HORIZONTAL"
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
direction = Vector((1.0, -0.55, 0.32)).normalized()  # outside (+X), nose side, above
dist = radius * 6.5
cam.location = direction * dist
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()

sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = 0.0
sc.render.image_settings.file_format = "PNG"

os.makedirs(args.out, exist_ok=True)
path = os.path.abspath(os.path.join(args.out, f"{args.id}-rim.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print(f"[rims] {args.id} wheel {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m -> {path}")
