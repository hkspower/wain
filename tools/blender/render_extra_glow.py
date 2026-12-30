"""The shop's neon underglow, rendered in Blender.

    python3.13 tools/blender/render_extra_glow.py --glb <zeta-300-gtr.glb> --out <dir> [--colour amber] [--sheet] [--preview]

One dark car on damp asphalt with real tubes under it, and behind it a tube of every colour the shop sells (src/game/paints.ts,
GLOWS). --sheet makes the second picture: the same car under each colour, by name. It renders the neon once in white and
the rest of the light once, and colours the neon afterwards, because light adds.
"""
import argparse, math, os, re, sys
import bpy
import numpy as np
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True); ap.add_argument("--out", required=True); ap.add_argument("--colour", default="glow-amber")
ap.add_argument("--width", type=int, default=2560); ap.add_argument("--height", type=int, default=1440); ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--sheet", action="store_true"); ap.add_argument("--preview", action="store_true"); ap.add_argument("--latin", default=""); ap.add_argument("--arabic", default="")
args = ap.parse_args(sys.argv[1:]); HERE = os.path.dirname(os.path.abspath(__file__)); GAME = os.path.join(HERE, "..", "..", "src", "game")
if args.preview: args.width, args.height, args.samples = 960, 540, 32
if args.sheet: args.width, args.height = (480, 270) if args.preview else (800, 450)
blk = open(os.path.join(GAME, "paints.ts")).read(); blk = blk[blk.index("export const GLOWS"):]; blk = blk[:blk.index("];")]
GLOWS = re.findall(r'id: "(glow-[a-z0-9-]+)", hex: 0x([0-9a-f]{6})', blk); NAMES = {a: (b, c) for a, b, c in re.findall(r'id: "(glow-[a-z0-9-]+)", cat: "glow", name: "([^"]+)", ar: "([^"]+)"', open(os.path.join(GAME, "mods.ts")).read())}
lin = lambda h: tuple((lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)); MAIN = lin(dict(GLOWS)[args.colour])

bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene


def mat(name, c, rough=.5, metal=0., emit=0., ec=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*(ec or c), 1); b.inputs["Emission Strength"].default_value = emit
    return m


# --- the road: damp and dark, wetter in patches
R = mat("road", (.018, .019, .022), .4); t = R.node_tree; b = t.nodes["Principled BSDF"]; co = t.nodes.new("ShaderNodeTexCoord")
def nz(scale, detail): n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail; t.links.new(co.outputs["Object"], n.inputs["Vector"]); return n.outputs["Fac"]
mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = .40; mr.inputs[2].default_value = .62; mr.inputs[3].default_value = .46; mr.inputs[4].default_value = .09; t.links.new(nz(.6, 6), mr.inputs[0]); t.links.new(mr.outputs[0], b.inputs["Roughness"])
bp = t.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .16; bp.inputs["Distance"].default_value = .004; t.links.new(nz(130, 3), bp.inputs["Height"]); t.links.new(bp.outputs["Normal"], b.inputs["Normal"])
bpy.ops.mesh.primitive_plane_add(size=120); bpy.context.active_object.data.materials.append(R)
P = mat("paint-line", (.5, .5, .48), .6)
for y in range(-6, 8): bpy.ops.mesh.primitive_plane_add(size=1, location=(-2.35, y * 4.5 + 1, .003)); o = bpy.context.active_object; o.scale = (.13, 2.4, 1); o.data.materials.append(P)

# --- the car: nose to -Y, dark, so the light on it is the neon's
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb), import_pack_images=True, merge_vertices=False, import_shading="NORMALS"); car = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in ("Plane",) and not o.name.startswith("Plane")]
piv = bpy.data.objects.new("car", None); sc.collection.objects.link(piv)
for o in [o for o in bpy.data.objects if o.parent is None and o is not piv and not o.name.startswith("Plane")]: o.parent = piv
bpy.context.view_layer.update(); pts = np.array([o.matrix_world @ Vector(c) for o in car for c in o.bound_box]); mn, mx = pts.min(0), pts.max(0); piv.location = (-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]); L, W = mx[1] - mn[1], mx[0] - mn[0]; print(f"[glow] car {L:.2f} x {W:.2f} m", flush=True)
for m in bpy.data.materials:
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.node_tree else None; k = m.name.split(".")[0]
    if not b: continue
    if k == "paint":
        for l in list(b.inputs["Base Color"].links): m.node_tree.links.remove(l)
        b.inputs["Base Color"].default_value = (.020, .021, .027, 1); b.inputs["Metallic"].default_value = .55; b.inputs["Roughness"].default_value = .26; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .045
    if k == "headlamp-lens": b.inputs["Emission Strength"].default_value = 1.2
    if k == "taillamp-lens": b.inputs["Emission Strength"].default_value = .8

# --- the tubes: glass, in a channel under each sill and across both ends
TUBE_Z, XS, YE = .135, W / 2 - .30, L / 2 - .74; neon = []
def tube(a, b_, r, m): a, b_ = Vector(a), Vector(b_); bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r, depth=(b_ - a).length, location=(a + b_) / 2, rotation=(b_ - a).to_track_quat("Z", "Y").to_euler()); o = bpy.context.active_object; o.data.materials.append(m); return o
def neon_mat(name, c, k): core = tuple(.72 * x + .28 * max(c) for x in c); return mat(name, (0, 0, 0), .3, emit=k, ec=core)
NEON = mat("neon", (0, 0, 0), .3, emit=30, ec=(1, 1, 1)) if args.sheet else neon_mat("neon", MAIN, 34)
for a, b_ in (((-XS, -YE * .92, TUBE_Z), (-XS, YE * .92, TUBE_Z)), ((XS, -YE * .92, TUBE_Z), (XS, YE * .92, TUBE_Z)), ((-XS + .12, -YE, TUBE_Z), (XS - .12, -YE, TUBE_Z)), ((-XS + .12, YE, TUBE_Z), (XS - .12, YE, TUBE_Z))): neon.append(tube(a, b_, .011, NEON))
clip = mat("clip", (.03, .03, .032), .5)
if not args.sheet:       # every colour the shop sells, standing behind the car
    order = sorted(GLOWS, key=lambda g: __import__("colorsys").rgb_to_hsv(*(int(g[1][i:i + 2], 16) / 255 for i in (0, 2, 4)))[0] if __import__("colorsys").rgb_to_hsv(*(int(g[1][i:i + 2], 16) / 255 for i in (0, 2, 4)))[1] > .25 else 2)
    for i, (g, h) in enumerate(order):
        x = -8.6 + i * 1.02; y = 6.4 + .012 * (i - 9) ** 2; tube((x, y, .22), (x, y, 2.5), .017, neon_mat(g, lin(h), 13)); tube((x, y, 0), (x, y, .22), .03, clip); tube((x, y, 2.5), (x, y, 2.58), .026, clip)


def area(name, loc, to, e, size, c, glossy=True):
    d = bpy.data.lights.new(name, "AREA"); d.energy = e; d.color = c; d.shape = "RECTANGLE"; d.size, d.size_y = size; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); o.visible_glossy = glossy; o.visible_camera = False; return o


rest = [area("roofline", (0, 1.4, 4.4), (0, 0, .8), 46, (5.0, .5), (.62, .76, 1)), area("rim", (-4.6, 4.8, 2.6), (0, 0, .7), 60, (2.6, 1.2), (.50, .66, 1)), area("face", (3.6, -7.5, 2.6), (0, -1, .6), 16, (3.4, 1.4), (.8, .88, 1), False)]
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.0035, .005, .011, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .012; cy.sample_clamp_indirect = 5; cy.max_bounces = 6
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam; cd.lens = 44 if not args.sheet else 60
cam.location = (4.5, -6.6, .78) if not args.sheet else (4.6, -6.9, 1.0); cam.rotation_euler = (Vector((-.05, .15, .62)) - cam.location).to_track_quat("-Z", "Y").to_euler(); os.makedirs(args.out, exist_ok=True)
if not args.sheet:
    sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = .55; sc.render.filepath = os.path.abspath(os.path.join(args.out, "glow.png")); bpy.ops.render.render(write_still=True); print("[glow] done", flush=True); sys.exit()
# --- the sheet: light adds, so the neon alone in white, the rest alone, and a sum for each colour
from PIL import Image, ImageDraw, ImageFont
sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_depth = "32"
def shot(name):
    p = os.path.abspath(os.path.join(args.out, name + ".exr")); sc.render.filepath = p; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(p); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].copy()
for o in rest: o.hide_render = True
lamps = [m for m in bpy.data.materials if m.name.split(".")[0] in ("headlamp-lens", "taillamp-lens")]; keep = {m.name: next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value for m in lamps}
def lamp(on): [setattr(next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"], "default_value", keep[m.name] if on else 0) for m in lamps]
bg = w.node_tree.nodes["Background"].inputs[1]; bg.default_value = 0; lamp(False); A = shot("neon")
for o in rest: o.hide_render = False
for o in neon: o.hide_render = True
bg.default_value = 1; lamp(True); B = shot("rest")
def film(x): x = x * 1.45 * .6; y = np.clip(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0, 1); return np.where(y <= .0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - .055)
cols, tw, th = 4, args.width // 2 * 2 // 2 * 1, 0; tw, th = args.width // 2 * 1, args.height // 2 * 1; k = 2 if not args.preview else 1; tw, th = 400 * k // 1, 225 * k // 1; gap, cap = 14 * k, 54 * k; items = [("glow-none", "000000")] + GLOWS; rows = math.ceil(len(items) / cols)
S_ = Image.new("RGB", (cols * tw + (cols + 1) * gap, rows * (th + cap) + (rows + 1) * gap), (12, 13, 16)); d = ImageDraw.Draw(S_); fe, fa = ImageFont.truetype(args.latin, 24 * k), ImageFont.truetype(args.arabic, 23 * k, layout_engine=ImageFont.Layout.RAQM)
for i, (g, h) in enumerate(items):
    c = np.array(lin(h)); im = Image.fromarray((film(B + A * (.92 * c + .0 * c.max())) * 255).round().astype(np.uint8)).resize((tw, th), Image.LANCZOS); x, y = gap + (i % cols) * (tw + gap), gap + (i // cols) * (th + cap + gap); S_.paste(im, (x, y)); e, a = NAMES[g]
    d.text((x + 4 * k, y + th + cap / 2), e.replace(" Glow", ""), font=fe, fill=(238, 240, 244), anchor="lm"); d.text((x + tw - 4 * k, y + th + cap / 2), a, font=fa, fill=(190, 196, 206), anchor="rm", direction="rtl", language="ar")
S_.save(os.path.join(args.out, "glow-colours.png")); print("[glow] sheet done", S_.size, flush=True)
