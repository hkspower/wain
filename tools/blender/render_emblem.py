"""The horned demon mark as a 3D emblem, rendered in Blender.

    python3.13 tools/blender/render_emblem.py [--out DIR] [--preview]

The shapes are the ones demonMarkTexture() draws in src/game/cars.ts, in the
same 256-unit space: two horns, a skull, angled ember eyes and a row of teeth.
They are copied here as coordinates, not read from the game, so when a horn
changes in cars.ts this file has to be changed too (the header there says so).

Built as stacked layers, back to front:
  keyline   the ember outline: the whole mark, a touch bigger, glowing
  body      horns and skull: white enamel (default) or dark ink
  eyes      ember inlays, lit from inside
  teeth     ember inlays along the jaw
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/emblem")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--body", choices=("white", "ink"), default="white",
                help="white: the Demon Hunter cut, a white skull on an ember keyline; ink: the dark crew badge")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32

SIZE = 0.32  # metres across the 256-unit mark, as the 320 mm crew badge


def P(x, y):
    """256-space (canvas, y down) to metres (y up), centred on the origin."""
    return ((x - 128.0) / 256.0 * SIZE, (128.0 - y) / 256.0 * SIZE)


def quad(p0, c, p1, n=18):
    pts = []
    for i in range(n):
        t = i / n
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]
        pts.append((x, y))
    return pts


def horn(s):
    # moveTo(128+s*46,106) quad to (128+s*116,18) quad back to (128+s*60,76)
    a = quad((128 + s * 46, 106), (128 + s * 124, 88), (128 + s * 116, 18))
    b = quad((128 + s * 116, 18), (128 + s * 88, 60), (128 + s * 60, 76))
    return [P(x, y) for x, y in a + b]


def skull():
    pts = [(128, 238), (72, 160), (56, 102)]
    pts += quad((56, 102), (128, 58), (200, 102))
    pts += [(184, 160)]
    return [P(x, y) for x, y in pts]


def eye(s):
    return [P(x, y) for x, y in [
        (128 + s * 26, 114), (128 + s * 74, 130), (128 + s * 68, 152), (128 + s * 30, 134)]]


def teeth():
    pts = [(98, 176)]
    for i in range(6):
        pts.append((98 + (i + 0.5) * 10, 194))
        pts.append((98 + (i + 1) * 10, 176))
    return [P(x, y) for x, y in pts]


def scaled(pts, k):
    return [(x * k, y * k) for x, y in pts]


def flat(name, pts, z0, depth, material):
    """A filled 2D shape extruded from z0 to z0+depth, with a small bevel."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = depth
    cu.bevel_depth = 0.0025
    cu.bevel_resolution = 2
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts):
        p.co = (x, y, 0.0, 1.0)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.location.z = z0
    # Cycles shades a curve's filled caps unreliably; the mesh is what is seen.
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob.select_set(False)
    ob.data.materials.clear()
    ob.data.materials.append(material)
    return ob


def mat_metal(name, base, rough=0.32, metal=0.9, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Roughness"].default_value = rough
    return m


def mat_ember(name, strength=1.1):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.27, 0.04, 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

ember = mat_ember("ember")
ink = mat_metal("ink", (0.02, 0.019, 0.026), rough=0.42, metal=0.0, spec=0.12)
white = mat_metal("white", (0.86, 0.86, 0.88), rough=0.3, metal=0.0, spec=0.35)  # gloss white enamel
body = white if args.body == "white" else ink

# Back to front along Z. The keyline is the mark grown a few per cent behind it.
flat("keyline-horn-l", scaled(horn(-1), 1.045), -0.008, 0.006, ember)
flat("keyline-horn-r", scaled(horn(1), 1.045), -0.008, 0.006, ember)
flat("keyline-skull", scaled(skull(), 1.045), -0.008, 0.006, ember)
flat("horn-l", horn(-1), 0.000, 0.008, body)
flat("horn-r", horn(1), 0.000, 0.008, body)
flat("skull", skull(), 0.003, 0.010, body)
for s in (-1, 1):
    flat(f"eye-{s}", eye(s), 0.012, 0.004, ember)
flat("teeth", teeth(), 0.012, 0.004, ember)

# Stage: a dark floor, a sodium rim from above and behind, and a cool fill.
w = bpy.data.worlds.new("Stage")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.012, 0.02, 1.0)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0


def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy
    d.size = size
    d.color = color
    ob = bpy.data.objects.new(name, d)
    sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


area("Key", Vector((0.35, -0.5, 0.55)), (0, 0, 0), 6.0, 0.6, (1.0, 1.0, 1.0))
area("Rim", Vector((-0.45, 0.4, 0.35)), (0, 0, 0), 18.0, 0.35, (1.0, 0.62, 0.22))
area("Fill", Vector((0.5, 0.2, 0.1)), (0, 0, 0), 3.0, 0.8, (0.55, 0.65, 1.0))

sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
cy.max_bounces = 6
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = 0.0

cd = bpy.data.cameras.new("Cam")
cd.lens = 70.0
cd.clip_start = 0.05
cd.sensor_width = 36.0
cam = bpy.data.objects.new("Cam", cd)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = Vector((0.05, -0.24, 1.22))
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()

os.makedirs(args.out, exist_ok=True)
path = os.path.abspath(os.path.join(args.out, f"demon-emblem-{args.body}.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print(f"[emblem] -> {path}")
