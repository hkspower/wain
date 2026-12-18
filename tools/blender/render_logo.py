"""The Night Racers mark as a 3D badge, rendered in Blender on a transparent ground.

    python3.13 tools/blender/render_logo.py [--finish gold|black|blackout] [--out DIR] [--size 1600] [--samples 192] [--preview]

The shapes are the ones in public/images/brand/night-racers-mark.svg, in the
same 120-unit space: a dark disc, an amber rim, the two strokes of the peak and
the line under it. They are copied here as coordinates, not read from the file,
so when the mark changes this file has to be changed too.

Seen from straight above, on the badge's own axis, so it stays a true circle and
can sit centred on a page. The flat faces mirror one soft panel overhead, which
is what keeps them the brand's own colours, and the panel is brighter toward the
upper left, which is the sheen. The form comes from the bevels, and a low key
light throws a soft shadow down and to the right. The ground is a shadow
catcher, so the PNG is the badge and its shadow on transparency.

The badge's rim fills 1/MARGIN of the frame, to leave room for the shadow.

Three finishes:
  gold      the brand's colours: an ink disc with amber metal for the rim and strokes
  black     one colour, as a print would have it: a plain black disc and rim, with the
            strokes left white and the underline grey
  blackout  black throughout: the strokes and rim are gloss black on a matt black
            disc, and show only by what they reflect
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--finish", choices=("gold", "black", "blackout"), default="gold")
ap.add_argument("--out", default="press/renders/logo")
ap.add_argument("--size", type=int, default=1600, help="the square frame, in pixels")
ap.add_argument("--samples", type=int, default=192)
ap.add_argument("--preview", action="store_true", help="480 px at 32 samples")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.size, args.samples = 480, 32

U = 0.002  # metres per unit of the mark: a 240 mm badge
MARGIN = 1.4  # frame width over badge width

# sRGB, with each shape's opacity in the SVG already laid over the disc
INK = (0x0D, 0x0D, 0x0F)
AMBER = (0xFF, 0xBB, 0x33)  # the left stroke
AMBER_RIGHT = (0xDB, 0xA1, 0x2D)  # the right stroke, at .85
AMBER_RIM = (0xE7, 0xAA, 0x2F)  # the rim, at .9
AMBER_LINE = (0x86, 0x64, 0x21)  # the underline, at .5
# the one-colour finishes
BLACK = (0x05, 0x05, 0x06)
WHITE = (0xEA, 0xEA, 0xE8)
GREY = (0x8C, 0x8C, 0x8C)  # the underline, at about .5 of the white


def linear(rgb):
    def ch(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(ch(v) for v in rgb)


def P(x, y):
    """The mark's space (y down) to metres (y up), centred on the origin."""
    return ((x - 60.0) * U, (60.0 - y) * U)


def circle(r, n=512):
    return [(math.cos(2 * math.pi * i / n) * r * U, math.sin(2 * math.pi * i / n) * r * U) for i in range(n)]


def stadium(x0, x1, y, half, n=24):
    """A line with round ends, as the SVG strokes it."""
    pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        pts.append(P(x1 + math.cos(a) * half, y - math.sin(a) * half))
    for i in range(n + 1):
        a = math.pi / 2 + math.pi * i / n
        pts.append(P(x0 + math.cos(a) * half, y - math.sin(a) * half))
    return pts


def flat(name, outlines, bottom, height, material, bevel):
    """Filled outlines (the second and later ones are holes) raised from `bottom` by
    `height`, with a rounded edge that stays inside the outline."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = max(height / 2 - bevel, 0.0)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 8
    cu.offset = -bevel
    for pts in outlines:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for p, (x, y) in zip(sp.points, pts):
            p.co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.location.z = bottom + height / 2
    # Cycles shades a curve's filled caps unreliably; the mesh is what is seen.
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob.select_set(False)
    ob.data.materials.clear()
    ob.data.materials.append(material)
    return ob


def material(name, srgb, metal, rough, spec=0.5, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*linear(srgb), 1.0)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.06
    return m


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

if args.finish == "gold":
    disc_m = material("ink", INK, metal=0.0, rough=0.3, spec=0.06)
    left_m = material("amber", AMBER, metal=1.0, rough=0.24)
    right_m = material("amber-right", AMBER_RIGHT, metal=1.0, rough=0.24)
    rim_m = material("amber-rim", AMBER_RIM, metal=1.0, rough=0.22)
    line_m = material("amber-line", AMBER_LINE, metal=1.0, rough=0.3)
elif args.finish == "black":
    # Matt black, so the disc stays black under the panel instead of mirroring it; the
    # rim is the same black with a gloss, which is all that marks the badge's edge.
    disc_m = material("black", BLACK, metal=0.0, rough=0.55, spec=0.04)
    rim_m = material("black-rim", BLACK, metal=0.0, rough=0.2, spec=0.5)
    left_m = right_m = material("white", WHITE, metal=0.0, rough=0.4, spec=0.4)
    line_m = material("grey", GREY, metal=0.0, rough=0.4, spec=0.4)
else:
    disc_m = material("black", BLACK, metal=0.0, rough=0.55, spec=0.04)
    left_m = right_m = rim_m = material("black-gloss", BLACK, metal=0.0, rough=0.16, spec=0.5, coat=1.0)
    line_m = material("black-satin", BLACK, metal=0.0, rough=0.3, spec=0.5)

LIFT = 7.0 * U  # the badge floats this far off the ground, so its shadow shows
FACE = LIFT + 6.0 * U  # the height of the disc's face
RIM_TOP = FACE + 1.6 * U
flat("disc", [circle(54.6)], LIFT, FACE - LIFT, disc_m, 0.8 * U)
# the rim wraps the disc's edge and stands a little proud of its face
flat("rim", [circle(56.25), circle(53.75)], LIFT, RIM_TOP - LIFT, rim_m, 1.1 * U)
flat("stroke-left", [[P(22, 84), P(52, 36), P(60, 36), P(36, 84)]], FACE - 0.3 * U, 3.3 * U, left_m, 1.1 * U)
flat("stroke-right", [[P(60, 36), P(72, 36), P(98, 84), P(84, 84)]], FACE - 0.3 * U, 3.3 * U, right_m, 1.1 * U)
flat("underline", [stadium(30, 90, 96, 2.0)], FACE - 0.3 * U, 1.9 * U, line_m, 0.8 * U)

# The ground only catches the shadow.
bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, 0))
ground = bpy.context.active_object
ground.is_shadow_catcher = True

# One soft panel overhead, unseen by the camera. A metal's flat face mirrors it, so near
# strength 1 the amber comes out as the amber. Each point of the badge mirrors the part
# of the panel just outside it, so a panel that brightens toward the upper left lays a
# sheen across the badge from that corner.
PANEL, PANEL_Z = 1.2, 0.8
bpy.ops.mesh.primitive_plane_add(size=PANEL, location=(0, 0, PANEL_Z))
panel = bpy.context.active_object
panel.visible_camera = False
panel.visible_shadow = False  # or the key would throw the panel's own shadow on the ground
pm = bpy.data.materials.new("panel")
pm.use_nodes = True
nt = pm.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
em = nt.nodes.new("ShaderNodeEmission")
co = nt.nodes.new("ShaderNodeTexCoord")
centre = nt.nodes.new("ShaderNodeVectorMath")
centre.operation = "SUBTRACT"
centre.inputs[1].default_value = (0.5, 0.5, 0.0)
along = nt.nodes.new("ShaderNodeVectorMath")
along.operation = "DOT_PRODUCT"
along.inputs[1].default_value = (-0.7071, 0.7071, 0.0)  # toward the upper left
level = nt.nodes.new("ShaderNodeMapRange")
level.interpolation_type = "SMOOTHSTEP"
level.inputs["From Min"].default_value = -0.16
level.inputs["From Max"].default_value = 0.2
level.inputs["To Min"].default_value = 0.86
level.inputs["To Max"].default_value = 1.24
nt.links.new(co.outputs["Generated"], centre.inputs[0])
nt.links.new(centre.outputs["Vector"], along.inputs[0])
nt.links.new(along.outputs["Value"], level.inputs["Value"])
nt.links.new(level.outputs["Result"], em.inputs["Strength"])
nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
panel.data.materials.append(pm)

# The key: low and from the upper left, for the bevel highlights and the cast shadow.
sun_d = bpy.data.lights.new("Key", "SUN")
sun_d.energy = 2.4
sun_d.angle = math.radians(24.0)
sun = bpy.data.objects.new("Key", sun_d)
sc.collection.objects.link(sun)
sun.rotation_euler = (Vector((0.55, -0.6, -1.0))).to_track_quat("-Z", "Y").to_euler()

w = bpy.data.worlds.new("Stage")
sc.world = w
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.09, 0.09, 0.1, 1.0)

sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
cy.max_bounces = 6
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = args.size
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
# Standard, not a film curve: the badge has to come out in the brand's own colours.
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.view_settings.exposure = 0.0

# On the axis and looking straight down: a long lens, framed on the top of the rim.
CAM_Z = 1.0
cd = bpy.data.cameras.new("Cam")
cd.sensor_width = 36.0
cd.lens = 36.0 * (CAM_Z - RIM_TOP) / (2 * 56.25 * U * MARGIN)
cam = bpy.data.objects.new("Cam", cd)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = Vector((0.0, 0.0, CAM_Z))

os.makedirs(args.out, exist_ok=True)
name = "night-racers-badge.png" if args.finish == "gold" else f"night-racers-badge-{args.finish}.png"
path = os.path.abspath(os.path.join(args.out, name))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print(f"[logo] -> {path}")
