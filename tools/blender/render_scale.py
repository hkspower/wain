"""The game's cars at true size, beside a person of 1.75 m, from a side view.

    python3.13 tools/blender/render_scale.py [--cars black-demon,zeta-300-gtr] [--out DIR]

An orthographic camera has no perspective, so a car drawn in it is its real
proportion: nothing gets bigger for being nearer. Every car is rendered at one
fixed scale (the frame is --frame metres wide), so the frames compare directly.
A 1.75 m figure stands beside each car, behind its tail so the two never
overlap, as the reference for size.

The car is measured from its own GLB, not from the game's lengthM, so the
numbers printed are the model's real extent in metres. The car's nose is at
-Y in the model; the camera looks at the car from +X, so the nose is on the left.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--cars", default=None, help="comma-separated ids (default: every car in cars.json)")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--cars-json", default="press/renders/cars.json")
ap.add_argument("--out", default="press/renders/scale")
ap.add_argument("--frame", type=float, default=10.0, help="frame width in metres")
ap.add_argument("--width", type=int, default=1600)
ap.add_argument("--height", type=int, default=900)
ap.add_argument("--samples", type=int, default=64)
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 24

ids = [c["id"] for c in json.load(open(args.cars_json))]
if args.cars:
    ids = [c for c in args.cars.split(",") if c]
os.makedirs(args.out, exist_ok=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    return [o for o in bpy.data.objects if o not in before]


def bounds(objs):
    mn = Vector((1e9,) * 3)
    mx = Vector((-1e9,) * 3)
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p))
            mx = Vector(map(max, mx, p))
    return mn, mx


def mat(name, rgb, rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    return m


def person(loc_y, skin, cloth):
    """A 1.75 m figure standing on z = 0 at (x 0, y loc_y), built from primitives."""
    parts = []

    def add(kind, loc, scale, rot=(0, 0, 0), m=None, **kw):
        getattr(bpy.ops.mesh, f"primitive_{kind}_add")(location=loc, rotation=rot, **kw)
        o = bpy.context.active_object
        o.scale = scale
        if m is not None:
            o.data.materials.append(m)
        parts.append(o)
        return o

    y = loc_y
    add("uv_sphere", (0, y, 1.66), (0.11, 0.11, 0.12), m=skin, segments=24, ring_count=12)  # head
    add("cube", (0, y, 1.28), (0.2, 0.11, 0.3), m=cloth)  # torso
    for sx in (-0.11, 0.11):
        add("cylinder", (sx, y, 0.5), (0.085, 0.085, 0.5), m=cloth, vertices=12)  # legs, 0 to 1.0 m
    for sx in (-0.33, 0.33):
        add("cylinder", (sx, y, 1.22), (0.055, 0.055, 0.34), m=cloth, vertices=10)  # arms
    return parts


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = 0.3

w = bpy.data.worlds.new("Studio")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.57, 0.6, 1.0)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9

ground_mat = mat("ground", (0.36, 0.37, 0.39), rough=0.9)
car_gap = None
results = []

for cid in ids:
    # Fresh scene content per car, so only one car and one person are in each frame.
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)

    car = import_glb(os.path.join(args.glb_dir, f"{cid}.glb"))
    mn, mx = bounds(car)
    length = float(mx.y - mn.y)
    height = float(mx.z - mn.z)
    width = float(mx.x - mn.x)
    cx, cy_mid = float((mn.x + mx.x) / 2), float((mn.y + mx.y) / 2)
    # Stand the car on the ground, centred on the origin.
    pivot = bpy.data.objects.new(f"pivot-{cid}", None)
    sc.collection.objects.link(pivot)
    for o in car:
        if o.parent is None:
            o.parent = pivot
    pivot.location = Vector((-cx, -cy_mid, -mn.z))
    bpy.context.view_layer.update()

    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(ground_mat)

    # The figure stands behind the tail, so it never hides the car.
    person(loc_y=length / 2 + 1.2, skin=mat("skin", (0.42, 0.28, 0.2), 0.7), cloth=mat("cloth", (0.09, 0.1, 0.12), 0.8))

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 2.6
    sun_o = bpy.data.objects.new("Sun", sun)
    sc.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(55), 0, math.radians(35))

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = args.frame
    cam_d.clip_start = 0.1
    cam_d.clip_end = 200
    cam = bpy.data.objects.new("Cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    target = Vector((0, 0, 0.8))
    cam.location = Vector((40, 0, 0.8))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    path = os.path.abspath(os.path.join(args.out, f"scale-{cid}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    results.append({"id": cid, "length": round(length, 2), "height": round(height, 2), "width": round(width, 2), "png": path})
    print(f"[scale] {cid}: {length:.2f} m long, {height:.2f} m high, {width:.2f} m wide -> {path}")

with open(os.path.join(args.out, "measured.json"), "w") as f:
    json.dump(results, f, indent=1)
