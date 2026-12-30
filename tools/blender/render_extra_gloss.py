"""The shop's four paint finishes on one shape, rendered in Blender.

    python3.13 tools/blender/render_extra_gloss.py --out <dir> --latin <font> --arabic <font> [--hex c1272d] [--preview]

Four sprayed "speed shapes", the curved forms a paint shop shows its colours on, in one colour under the same long softbox
and the same row of small lamps. The numbers are the game's own: src/game/mods.ts, FINISHES, over the basecoat's 0.24.
"""
import argparse, math, os, re, sys
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--latin", required=True); ap.add_argument("--arabic", required=True); ap.add_argument("--hex", default="c1272d")
ap.add_argument("--width", type=int, default=2560); ap.add_argument("--height", type=int, default=1440); ap.add_argument("--samples", type=int, default=160); ap.add_argument("--preview", action="store_true"); args = ap.parse_args(sys.argv[1:])
if args.preview: args.width, args.height, args.samples = 960, 540, 40
s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "game", "mods.ts")).read(); blk = s[s.index("export const FINISHES"):]; blk = blk[:blk.index("\n};")]
SPEC = {k: dict((a, float(v)) for a, v in re.findall(r"(\w+): (-?[\d.]+)", body)) for k, body in re.findall(r"^  (\w+): \{([^}]*)\}", blk, re.M)}; NAME = {a: (b, c) for a, b, c in re.findall(r'id: "finish-(\w+)", cat: "finish", name: "([^"]+)", ar: "([^"]+)"', s)}; print("[gloss]", SPEC, flush=True)
lin = lambda h: tuple((lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)); BASE = lin(args.hex); os.makedirs(args.out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene


def mat(name, c, rough=.5, metal=0.): m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; return m


def paint(kind):
    f = SPEC[kind]; metal = .92 * f["metalScale"]; m = mat(f"paint-{kind}", BASE, max(.05, .24 + f["roughnessAdd"]), metal); t = m.node_tree; b = t.nodes["Principled BSDF"]
    b.inputs["Coat Weight"].default_value = f["clearcoat"]; b.inputs["Coat Roughness"].default_value = max(.012, f["clearcoatRoughness"] - (.018 if kind == "highgloss" else .0)); b.inputs["Coat IOR"].default_value = 1.5
    co = t.nodes.new("ShaderNodeTexCoord"); fl = t.nodes.new("ShaderNodeTexVoronoi"); fl.inputs["Scale"].default_value = 900; t.links.new(co.outputs["Object"], fl.inputs["Vector"])
    if metal > .3:           # the flake: each cell of the basecoat tilted its own way, under a coat that is smooth
        mix = t.nodes.new("ShaderNodeMix"); mix.data_type = "VECTOR"; mix.inputs["Factor"].default_value = .055 if f["clearcoat"] >= 1 else .04; ge = t.nodes.new("ShaderNodeNewGeometry"); sb = t.nodes.new("ShaderNodeVectorMath"); sb.operation = "MULTIPLY_ADD"; sb.inputs[1].default_value = (2, 2, 2); sb.inputs[2].default_value = (-1, -1, -1)
        t.links.new(fl.outputs["Color"], sb.inputs[0]); t.links.new(ge.outputs["Normal"], mix.inputs["A"]); t.links.new(sb.outputs[0], mix.inputs["B"]); no = t.nodes.new("ShaderNodeVectorMath"); no.operation = "NORMALIZE"; t.links.new(mix.outputs["Result"], no.inputs[0]); t.links.new(no.outputs[0], b.inputs["Normal"])
    if f["clearcoat"] > .3:  # a trace of peel in the lacquer, as anything sprayed has
        n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 85; n.inputs["Detail"].default_value = 1; t.links.new(co.outputs["Object"], n.inputs["Vector"]); bu = t.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = .006 if kind == "highgloss" else .016; bu.inputs["Distance"].default_value = .0015; t.links.new(n.outputs["Fac"], bu.inputs["Height"]); t.links.new(bu.outputs["Normal"], b.inputs["Coat Normal"])
    return m


def shape(name, x, m):
    """A speed shape: a long drop with a shoulder line down each side, nose to the camera."""
    nu, nv = 160, 120; v = []
    for i in range(nu + 1):
        u = i / nu; y = -.62 + 1.24 * u; q = math.sin(math.pi * u ** .72) if 0 < u < 1 else 0; w = .235 * max(0, q) ** .62; h = .235 * max(0, math.sin(math.pi * u ** .60) if 0 < u < 1 else 0) ** .72
        for j in range(nv + 1):
            a = math.pi * j / nv; c_, s_ = math.cos(a), math.sin(a); px = w * math.copysign(abs(c_) ** .72, c_); pz = h * s_ ** .80; k = math.exp(-((a - .62) / .10) ** 2) + math.exp(-((math.pi - a - .62) / .10) ** 2); fold = .014 * k * math.sin(math.pi * u); px += math.copysign(fold, px); pz += fold * .35; v.append((px, y, pz))
    f = [(i * (nv + 1) + j, i * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j) for i in range(nu) for j in range(nv)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); me.polygons.foreach_set("use_smooth", [True] * len(f)); me.materials.append(m); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.location = (x, .05, .17); o.rotation_euler = (math.radians(24), 0, 0); return o


FL = mat("floor", (.012, .0125, .015), .22); bpy.ops.mesh.primitive_plane_add(size=30); bpy.context.active_object.data.materials.append(FL); STAND = mat("stand", (.02, .021, .024), .35, .6)
fe, fa = ImageFont.truetype(args.latin, 92), ImageFont.truetype(args.arabic, 84, layout_engine=ImageFont.Layout.RAQM)
for i, k in enumerate(("highgloss", "gloss", "satin", "matte")):
    x = (i - 1.5) * .66; shape(k, x, paint(k)); bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.03, depth=.2, location=(x, .06, .1)); bpy.context.active_object.data.materials.append(STAND); bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.17, depth=.016, location=(x, .02, .008)); bpy.context.active_object.data.materials.append(STAND)
    im = Image.new("RGB", (1024, 256), (14, 15, 18)); d = ImageDraw.Draw(im); e, a = NAME[k]; d.text((512, 82), e, font=fe, fill=(236, 238, 242), anchor="mm"); d.text((512, 186), a, font=fa, fill=(255, 176, 32), anchor="mm", direction="rtl", language="ar"); p = os.path.join(args.out, f"label-{k}.png"); im.save(p)
    L = mat(f"label-{k}", (1, 1, 1), .5); t = L.node_tree; b = t.nodes["Principled BSDF"]; n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(os.path.abspath(p)); t.links.new(n.outputs[0], b.inputs["Base Color"]); t.links.new(n.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .55
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, -.94, .062), rotation=(math.radians(48), 0, 0)); o = bpy.context.active_object; o.scale = (.52, .13, 1); o.data.materials.append(L)


def area(name, loc, to, e, size, c=(1, 1, 1), cam=False):
    d = bpy.data.lights.new(name, "AREA"); d.energy = e; d.color = c; d.shape = "RECTANGLE"; d.size, d.size_y = size; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = cam; return o


area("long", (0, .55, 2.3), (0, .1, .3), 58, (5.2, .20)); area("long-2", (0, -.75, 2.5), (0, 0, .3), 20, (5.2, .09))
area("left", (-3.4, -.2, 1.3), (0, 0, .3), 26, (.9, 2.2), (.60, .74, 1)); area("right", (3.4, .4, 1.2), (0, 0, .3), 20, (.7, 2.0), (1, .74, .46)); f = area("fill", (0, -4.5, 3.4), (0, 0, .2), 26, (6, 3)); f.visible_glossy = False
for i in range(17):          # the row of small lamps, for the sharpness of the mirror to be read in
    d = bpy.data.lights.new("lamp", "AREA"); d.shape = "DISK"; d.size = .04; d.energy = .9; o = bpy.data.objects.new("lamp", d); sc.collection.objects.link(o); o.location = (-2.0 + i * .25, -.15, 2.4); o.rotation_euler = (Vector((o.location.x * .7, 0, .25)) - o.location).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
W = mat("wall", (.05, .055, .07), .9); bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 3.4, 1.6), rotation=(math.radians(90), 0, 0)); o = bpy.context.active_object; o.scale = (16, 6, 1); o.data.materials.append(W); area("wall-wash", (0, 2.2, .06), (0, 3.4, 1.0), 34, (7, .3), (.42, .55, 1.0)).visible_glossy = False
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.022, .025, .034, 1)
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .01; cy.max_bounces = 6; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = .4
cd = bpy.data.cameras.new("c"); cd.lens = 50; cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam; cam.location = (0, -3.35, 2.15); cam.rotation_euler = (Vector((0, -.06, .20)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.filepath = os.path.abspath(os.path.join(args.out, "gloss.png")); bpy.ops.render.render(write_still=True); print("[gloss] done", flush=True)
