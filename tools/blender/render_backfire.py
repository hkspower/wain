"""The rear exhaust backfire, rendered in Blender.

    python3.13 tools/blender/render_backfire.py [--car black-demon] [--frames 4] [--preview]

The tips are the ones the game sends its flame from: `exhaustTips` in
src/game/cars.ts, read out of the running game (tools/shots/backfire-tips.mjs
writes them to <out>/tips.json). They are car-local in the game, where the nose
is +Z; the Blender model has its nose at -Y, so a game point (x, y, z) sits at
Blender (x, -z, y). The flame leaves each tip straight back, toward +Y, the way
the game throws it (back = -(2 + 5 random) along the road).

Each flame is a volume that glows (Cycles emission in a noisy cone) with a
pale core at the lip, and a warm light at each tip so the flame lights the
tail, the valance and the road behind the car. --frames renders a short run
with a different noise seed per frame, so the flame moves between frames.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--car", default="black-demon")
ap.add_argument("--glb-dir", default="press/renders/glb")
ap.add_argument("--tips", default=None, help="tips.json from backfire-tips.mjs (default: the Black Demon's, read in this file)")
ap.add_argument("--out", default="press/renders/backfire")
ap.add_argument("--frames", type=int, default=1)
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 48

# Game-local tips (x, y, z) with the nose at +Z. Black Demon, read from the
# running game; other cars need their own tips.json from backfire-tips.mjs.
GAME_TIPS = {
    "black-demon": [(-0.64, 0.26, -2.54), (-0.42, 0.26, -2.54), (0.42, 0.26, -2.54), (0.64, 0.26, -2.54)],
}
if args.tips:
    GAME_TIPS[args.car] = [tuple(t) for t in json.load(open(args.tips))["tips"]]
if args.car not in GAME_TIPS:
    sys.exit(f"no exhaust tips for {args.car}: run tools/shots/backfire-tips.mjs and pass --tips")
tips_blender = [Vector((x, -z, y)) for (x, y, z) in GAME_TIPS[args.car]]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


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


car = import_glb(os.path.join(args.glb_dir, f"{args.car}.glb"))
mn, mx = bounds(car)
ground = mn.z

# Night stage: a dark wet road and a dark backdrop.
w = bpy.data.worlds.new("Night")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.008, 0.010, 0.018, 1.0)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0

road_mat = bpy.data.materials.new("Road")
road_mat.use_nodes = True
rb = road_mat.node_tree.nodes["Principled BSDF"]
rb.inputs["Base Color"].default_value = (0.03, 0.03, 0.035, 1.0)
rb.inputs["Roughness"].default_value = 0.4
rb.inputs["Specular IOR Level"].default_value = 0.8
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, ground))
road = bpy.context.active_object
road.data.materials.append(road_mat)

# The flame: a glowing cone, hot at the lip and fading to nothing down its length.
# Emission runs white-yellow -> orange along the cone; the opacity follows it, and
# a noise pattern breaks the outline so it reads as flame, not a lamp shade.
def flame_material(name, seed_offset):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    along = nt.nodes.new("ShaderNodeMapRange")          # 0 at the lip, 1 at the far end
    along.inputs["From Min"].default_value = -0.15
    along.inputs["From Max"].default_value = 0.15
    along.inputs["To Min"].default_value = 0.0
    along.inputs["To Max"].default_value = 1.0
    heat = nt.nodes.new("ShaderNodeValToRGB")           # colour along the flame
    heat.color_ramp.elements[0].color = (1.0, 0.92, 0.7, 1.0)
    heat.color_ramp.elements[0].position = 0.0
    heat.color_ramp.elements[1].color = (1.0, 0.22, 0.02, 1.0)
    heat.color_ramp.elements[1].position = 0.55
    fade = nt.nodes.new("ShaderNodeValToRGB")           # opacity along the flame
    fade.color_ramp.elements[0].color = (1, 1, 1, 1)
    fade.color_ramp.elements[0].position = 0.0
    fade.color_ramp.elements[1].color = (0, 0, 0, 1)
    fade.color_ramp.elements[1].position = 0.85
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 7.0 + seed_offset * 0.3
    noise.inputs["Detail"].default_value = 4.0
    nramp = nt.nodes.new("ShaderNodeValToRGB")
    nramp.color_ramp.elements[0].position = 0.25
    nramp.color_ramp.elements[1].position = 0.75
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 9.0
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(coord.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], along.inputs["Value"])
    nt.links.new(along.outputs["Result"], heat.inputs["Fac"])
    nt.links.new(along.outputs["Result"], fade.inputs["Fac"])
    nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], nramp.inputs["Fac"])
    nt.links.new(fade.outputs["Color"], mul.inputs[0])
    nt.links.new(nramp.outputs["Color"], mul.inputs[1])
    nt.links.new(heat.outputs["Color"], em.inputs["Color"])
    nt.links.new(mul.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
    nt.links.new(em.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    m.blend_method = "BLEND" if hasattr(m, "blend_method") else m.blend_method
    return m


def emitter(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m


core_mat = emitter("core", (1.0, 0.7, 0.4), 6.0)
flame_mats = [flame_material(f"flame-{k}", k) for k in range(4)]


def build_flames(seed):
    """One flame per tip, lengths and widths drawn from the seed, so each frame differs."""
    import random
    rng = random.Random(seed)
    for k, tip in enumerate(tips_blender):
        length = 0.3 + rng.random() * 0.35
        base_r = 0.035 + rng.random() * 0.01
        top_r = 0.09 + rng.random() * 0.05
        bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=base_r, radius2=top_r, depth=length,
                                         location=(tip.x, tip.y + length / 2 + 0.02, tip.z))
        cone = bpy.context.active_object
        cone.rotation_euler = (-math.pi / 2, 0, 0)
        cone.data.materials.append(flame_mats[k % len(flame_mats)])
        cone.name = f"flame-cone-{k}"
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.022 + rng.random() * 0.008,
                                             location=(tip.x, tip.y + 0.04, tip.z))
        core = bpy.context.active_object
        core.data.materials.append(core_mat)
        core.name = f"flame-core-{k}"
        # A warm light at the lip, so the flame lights the tail and the road.
        ld = bpy.data.lights.new(f"flame-light-{k}", "POINT")
        ld.energy = 6.0 + rng.random() * 6.0
        ld.color = (1.0, 0.45, 0.12)
        ld.shadow_soft_size = 0.25
        lo = bpy.data.objects.new(f"flame-light-{k}", ld)
        sc.collection.objects.link(lo)
        lo.location = (tip.x, tip.y + 0.25, tip.z)


# A cool fill from behind and above, and a faint rim, so the car is not a silhouette.
def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy
    d.size = size
    d.color = color
    ob = bpy.data.objects.new(name, d)
    sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


area("Fill", Vector((0.0, mx.y + 4.0, mx.z + 3.0)), (0, 0, ground), 80.0, 2.0, (0.6, 0.7, 1.0))
area("Rim", Vector((-3.0, mx.y + 1.5, mx.z + 1.5)), (0, 0, ground + 0.7), 160.0, 0.8, (1.0, 0.7, 0.4))

sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = args.samples
cy.use_denoising = True
cy.volume_step_rate = 0.5
cy.max_bounces = 6
cy.volume_bounces = 2
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.look = "None"
sc.view_settings.exposure = 0.4

# The camera: low, a little to one side, behind the tail, looking at the tips.
aim = Vector((0.0, mx.y - 0.2, ground + 0.45))
cam_loc = Vector((1.9, mx.y + 6.4, ground + 0.8))
cd = bpy.data.cameras.new("Cam")
cd.lens = 70.0
cd.sensor_width = 36.0
cd.clip_end = 60.0
cam = bpy.data.objects.new("Cam", cd)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = cam_loc
cam.rotation_euler = (aim - cam_loc).to_track_quat("-Z", "Y").to_euler()

os.makedirs(args.out, exist_ok=True)
for f in range(args.frames):
    for o in list(bpy.data.objects):
        if o.name.startswith(("flame-", )):
            bpy.data.objects.remove(o, do_unlink=True)
    build_flames(seed=20261211 + f)
    path = os.path.abspath(os.path.join(args.out, f"backfire-{args.car}-{f:02d}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[backfire] frame {f} -> {path}")
