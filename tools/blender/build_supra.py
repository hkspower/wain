"""A wide-body orange sports coupe, built in Blender from primitives, as a GLB.

    python3.13 tools/blender/build_supra.py --out DIR

Modelled to the proportions of the reference photo: a low nose with a deep
front splitter, round headlamps, a long bonnet, a glasshouse set well back,
a short tail, flared wheel arches on a wide track, five-spoke wheels, and a
tall rear wing on two uprights. It is an approximation built from one
photograph, not a surveyed model.

Conventions match the game's cars: the nose is at -Y, the rear at +Y, Z is up,
metres. The body's material is named "paint" so render_cars.py --paint-id
recolours it with a game paint, the same way it recolours the game cars.
"""
import argparse
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/supra")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, rough=0.4, metal=0.0, emit=None, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Specular IOR Level"].default_value = spec
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit[0], 1.0)
        b.inputs["Emission Strength"].default_value = emit[1]
    return m


def prism(name, profile, half_w, material):
    """A closed shape: the (y, z) profile swept across x from -half_w to +half_w."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    left = [bm.verts.new((-half_w, y, z)) for y, z in profile]
    right = [bm.verts.new((half_w, y, z)) for y, z in profile]
    n = len(profile)
    bm.faces.new(left)
    bm.faces.new(list(reversed(right)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([left[i], left[j], right[j], right[i]])
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(material)
    return ob


def smooth(ob, bevel=0.06, levels=2):
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bev = ob.modifiers.new("bevel", "BEVEL")
    bev.width = bevel
    bev.segments = 3
    bev.limit_method = "ANGLE"
    sub = ob.modifiers.new("subsurf", "SUBSURF")
    sub.levels = levels
    sub.render_levels = levels
    bpy.ops.object.shade_smooth()
    ob.select_set(False)


def box(name, loc, size, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    ob.data.materials.append(material)
    return ob


def cyl(name, loc, radius, depth, material, rot=(0, 0, 0), verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(material)
    return ob


paint = mat("paint", (0.8, 0.42, 0.17), rough=0.22, metal=0.0, spec=0.6)
glass = mat("glass", (0.02, 0.03, 0.04), rough=0.05, metal=0.0, spec=0.9)
trim = mat("trim", (0.02, 0.02, 0.025), rough=0.6)
rubber = mat("tyre", (0.015, 0.015, 0.017), rough=0.85)
rim = mat("rim", (0.75, 0.77, 0.8), rough=0.25, metal=1.0)
lamp = mat("lamp", (1.0, 1.0, 1.0), rough=0.1, emit=((1.0, 0.97, 0.9), 6.0))
tail = mat("taillamp", (0.9, 0.05, 0.03), rough=0.2, emit=((1.0, 0.05, 0.02), 4.0))
carbon = mat("carbon", (0.03, 0.03, 0.035), rough=0.35)

# Body: side profile (y nose -> tail, z up), swept across the car.
body_profile = [
    (-2.22, 0.16),   # nose, bottom
    (-2.24, 0.44),   # nose, top
    (-1.95, 0.60),   # bonnet front edge
    (-0.85, 0.80),   # bonnet rear, foot of the screen
    (-0.20, 1.00),   # windscreen base, under the glass
    (0.25, 1.05),    # roof front, under the glass
    (0.80, 1.05),    # roof rear, under the glass
    (1.30, 0.92),    # rear screen foot
    (1.90, 0.94),    # deck
    (2.22, 0.84),    # tail top
    (2.24, 0.36),    # tail, bottom
    (1.60, 0.20),    # diffuser
    (-1.30, 0.20),   # sill
    (-2.00, 0.18),   # front lip
]
body = prism("body", body_profile, 0.92, paint)
smooth(body, bevel=0.07, levels=2)

# Glasshouse, set into the body.
glass_profile = [(-0.85, 0.84), (-0.20, 1.12), (0.25, 1.18), (0.82, 1.18), (1.24, 0.94), (0.92, 0.90)]
gh = prism("glass", glass_profile, 0.95, glass)
smooth(gh, bevel=0.03, levels=1)

# Wheels: front on y -1.25, rear on y +1.25 (a 2.5 m wheelbase), 0.33 m radius.
WHEEL_R = 0.33
for y in (-1.25, 1.25):
    for x in (-0.84, 0.84):
        # Wide arch flare over each wheel.
        flare = box(f"flare-{y}-{x}", (x * 1.02, y, 0.62), (0.22, 0.95, 0.42), paint)
        smooth(flare, bevel=0.05, levels=1)
        sgn = 1 if x > 0 else -1
        # Tyre: a cylinder whose axis runs across the car (along X).
        tyre = cyl(f"tyre-{y}-{x}", (x, y, WHEEL_R), WHEEL_R, 0.28, rubber, rot=(0, math.pi / 2, 0))
        # Rim face: a shallow disc on the outboard side of the tyre.
        cyl(f"rim-face-{y}-{x}", (x + sgn * 0.13, y, WHEEL_R), 0.23, 0.03, rim, rot=(0, math.pi / 2, 0))
        # Five radial spokes on the outboard face, in the wheel plane (YZ).
        for k in range(5):
            a = 2 * math.pi * k / 5
            # Radial direction in the wheel plane for a rotation of a about X.
            cy_, cz_ = -math.sin(a), math.cos(a)
            spoke = box(f"spoke-{y}-{x}-{k}", (x + sgn * 0.16, y + 0.12 * cy_, WHEEL_R + 0.12 * cz_),
                        (0.03, 0.05, 0.2), rim, rot=(a, 0, 0))
        # Hub cap at the centre of the outboard face.
        cyl(f"hub-{y}-{x}", (x + sgn * 0.17, y, WHEEL_R), 0.05, 0.03, rim, rot=(0, math.pi / 2, 0))

# Front splitter and rear diffuser.
box("splitter", (0.0, -2.28, 0.12), (1.95, 0.12, 0.04), carbon)
box("diffuser", (0.0, 2.22, 0.2), (1.6, 0.2, 0.06), carbon)

# Headlamps, round, set into the nose at the top corners.
for x in (-0.58, 0.58):
    cyl(f"headlamp-{x}", (x, -2.12, 0.86), 0.12, 0.05, lamp, rot=(math.pi / 2, 0, 0), verts=24)
# Tail lamps across the back.
box("taillamp", (0.0, 2.245, 0.7), (1.5, 0.03, 0.09), tail)

# Rear wing: two uprights on the deck and a plate across them.
for x in (-0.55, 0.55):
    box(f"wing-upright-{x}", (x, 1.95, 1.12), (0.06, 0.12, 0.42), carbon)
box("wing-plate", (0.0, 1.95, 1.36), (1.75, 0.42, 0.05), carbon)
box("wing-endplate-l", (-0.9, 1.95, 1.28), (0.02, 0.44, 0.26), carbon)
box("wing-endplate-r", (0.9, 1.95, 1.28), (0.02, 0.44, 0.26), carbon)

# Mirrors and the front grille strip.
for x in (-0.98, 0.98):
    box(f"mirror-{x}", (x, -0.88, 0.95), (0.12, 0.2, 0.1), trim)
box("grille", (0.0, -2.2, 0.36), (0.86, 0.04, 0.14), trim)

os.makedirs(args.out, exist_ok=True)
glb = os.path.abspath(os.path.join(args.out, "supra-replica.glb"))
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=False,
                          export_apply=True, export_yup=True)
print(f"[supra] wrote {glb}")
