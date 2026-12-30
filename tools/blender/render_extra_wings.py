"""The shop's eight carbon rear wings, rendered in Blender.

    python3.13 tools/blender/render_extra_wings.py --out <dir> [--preview]                     # all eight on a studio floor
    python3.13 tools/blender/render_extra_wings.py --out <dir> --car <gtr.blend> --fit <fit.json> [--wing swan] [--preview]   # one of them on a car
    python3.13 tools/blender/render_extra_wings.py --out <dir> --icons [--preview]             # one picture of each, for the shop's cards

The shapes are the game's own (wings_shape.py, the fine version), the cloth is 2x2 twill with 2.5 mm
tows (carbon_cloth.py). --fit is what the game worked out for that car (tools/shots/wing-fit.mjs), so
the picture shows the wing standing where the game stands it. --car is the scene render_flagship.py
leaves with --keep-blend.
"""
import argparse, json, math, os, sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import carbon_cloth as cloth
import wings_shape as shapes

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True); ap.add_argument("--car", default=""); ap.add_argument("--fit", default=""); ap.add_argument("--wing", default="swan"); ap.add_argument("--icons", action="store_true"); ap.add_argument("--only", default=""); ap.add_argument("--light", action="store_true", help="the game's own light shapes and 3 mm tows, to see what the game draws")
ap.add_argument("--width", type=int, default=2560); ap.add_argument("--height", type=int, default=1440); ap.add_argument("--samples", type=int, default=220); ap.add_argument("--preview", action="store_true"); ap.add_argument("--name", default=""); ap.add_argument("--crop", default="", help="x0,x1,y0,y1 of the frame, 0 to 1 from the bottom left: render only that part")
args = ap.parse_args(sys.argv[1:]); os.makedirs(args.out, exist_ok=True)
if args.preview:
    args.width, args.height, args.samples = 1280, 720, 28
if args.icons:
    args.width, args.height, args.samples = 960, 600, 32 if args.preview else 110
if args.car:
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.car))
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
TOW, TOWS, PX = (0.003, 16, 16) if args.light else (0.0025, 16, 40)      # a 2.5 mm tow, so the pattern repeats every centimetre, as the common cloth does


def log(*a):
    print("[wings]", *a, flush=True)


def plain(name, c, rough=.5, metal=0., emit=0., ec=None, coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .03
    if emit:
        b.inputs["Emission Color"].default_value = (*(ec or c), 1); b.inputs["Emission Strength"].default_value = emit
    return m


# ---- The cloth ------------------------------------------------------------------------------------------
def image(name, a, data):
    h, w = a.shape[:2]; rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = a[..., None] if a.ndim == 2 else a; im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False, is_data=data); im.pixels.foreach_set(rgba[::-1].ravel()); im.pack(); return im


def carbon(name, forged=False):
    """Cloth under clear lacquer. The lacquer is smooth: the weave is all beneath it. Under it, each family
    of tows is brushed along its own fibres, so its highlight is a line across them, and the two swap."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; L = t.links.new; size = .24 if forged else TOW * TOWS
    if forged:
        col, nor = cloth.forged(2048, .24, tones=(26, 100)); mask = None
    else:
        col, nor, mask = cloth.twill(TOWS, PX, tones=(40, 80), slope=.32)
    uv = t.nodes.new("ShaderNodeUVMap"); uv.uv_map = "UVMap"; mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / size, 1 / size, 1); L(uv.outputs[0], mp.inputs[0])

    def tex(a, tag, data):
        n = t.nodes.new("ShaderNodeTexImage"); n.image = image(f"{name}-{tag}", a, data); L(mp.outputs[0], n.inputs[0]); return n
    c = tex(col / 255.0, "colour", False); nm = t.nodes.new("ShaderNodeNormalMap"); nm.uv_map = "UVMap"; nm.inputs["Strength"].default_value = 1.0; L(tex(nor / 255.0, "normal", True).outputs[0], nm.inputs["Color"])
    # A little life at the size of a hand: resin pools, no two hand's breadths alike.
    co = t.nodes.new("ShaderNodeTexCoord"); no = t.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 9; no.inputs["Detail"].default_value = 3; L(co.outputs["Object"], no.inputs["Vector"]); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = .3, .7, .82, 1.18; L(no.outputs[0], mr.inputs[0])
    mx = t.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs["Factor"].default_value = 1; L(c.outputs[0], mx.inputs["A"]); L(mr.outputs[0], mx.inputs["B"]); L(mx.outputs["Result"], b.inputs["Base Color"]); L(nm.outputs[0], b.inputs["Normal"])
    b.inputs["Metallic"].default_value = .72; b.inputs["Roughness"].default_value = .36; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .018; b.inputs["Coat IOR"].default_value = 1.52
    if mask is not None:
        b.inputs["Anisotropic"].default_value = .72; tg = t.nodes.new("ShaderNodeTangent"); tg.direction_type = "UV_MAP"; tg.uv_map = "UVMap"; L(tg.outputs[0], b.inputs["Tangent"])
        k = tex(mask.astype(np.float32), "over", True); k.interpolation = "Closest"; q = t.nodes.new("ShaderNodeMath"); q.operation = "MULTIPLY"; q.inputs[1].default_value = .25; L(k.outputs[0], q.inputs[0]); L(q.outputs[0], b.inputs["Anisotropic Rotation"])
    # The faintest peel in the lacquer, as anything sprayed has.
    pn = t.nodes.new("ShaderNodeTexNoise"); pn.inputs["Scale"].default_value = 60; pn.inputs["Detail"].default_value = 1; L(co.outputs["Object"], pn.inputs["Vector"]); bu = t.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = .006; bu.inputs["Distance"].default_value = .004; L(pn.outputs[0], bu.inputs["Height"]); L(bu.outputs[0], b.inputs["Coat Normal"])
    return m


def machined(name):
    """Cut aluminium: fine tool marks along the part, and no two faces quite as bright."""
    m = plain(name, (.72, .73, .75), .30, 1.0); t = m.node_tree; b = t.nodes["Principled BSDF"]; co = t.nodes.new("ShaderNodeTexCoord"); mp = t.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (30, 900, 30); t.links.new(co.outputs["Object"], mp.inputs[0]); n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 3; t.links.new(mp.outputs[0], n.inputs["Vector"])
    r = t.nodes.new("ShaderNodeMapRange"); r.inputs[3].default_value, r.inputs[4].default_value = .22, .38; t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Roughness"]); b.inputs["Anisotropic"].default_value = .4; return m


TWILL = carbon("twill"); MATS = {"wing-carbon": TWILL, "wing-alu": machined("alu"), "wing-dark": plain("dark", (.018, .019, .022), .36, .6), "wing-light": plain("light", (.30, .004, .004), .2, emit=5.5, ec=(1, .045, .02))}


# ---- Building one ------------------------------------------------------------------------------------------
def mesh(name, V, N, U, F, mat, parent):
    """From the game's frame (x, y up, z ahead) to Blender's (x, -z, y)."""
    V, N = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1), np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1)
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); me.polygons.foreach_set("use_smooth", [True] * len(F)); uv = me.uv_layers.new(name="UVMap"); idx = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", idx); uv.data.foreach_set("uv", U[idx].ravel().astype(np.float32)); me.normals_split_custom_set(N[idx].tolist()); me.materials.append(mat); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.parent = parent; return o


def wing(name, forged=None, fit=None):
    """A wing standing at its own feet's height, or as the game fitted it to a car."""
    info, parts = shapes.build(name, fine=not args.light); root = bpy.data.objects.new(name, None); sc.collection.objects.link(root); H0, lean = info.get("pivot", (0, 0)); hs, k = info["hs"], 1.0; fx, fy, fz, slope, shear, dh = info.get("legX", 0), 0.0, 0.0, 0.0, 0.0, 0.0
    if fit:
        hs, fx, fy, fz, slope, shear, dh = (fit[q] for q in ("hs", "x", "y", "z", "slope", "shear", "dh")); k = hs / info["hs"]
    p = math.atan(slope); cp, sp = math.cos(p), math.sin(p); by, bz = fy + shapes.BOLT * cp, fz - shapes.BOLT * sp; n = 0
    for (role, mat), (V, N, U, F) in parts.items():
        m = forged if forged and mat == "wing-carbon" else MATS[mat]
        for s in ((1,) if role in ("span", "cross", "lip") else (1, -1)):
            V2, N2, U2, F2 = V.copy(), N.copy(), U.copy(), F; x, y, z = V.T; up = np.clip(y / max(H0, 1e-6), 0, 1)
            if role == "leg":
                V2 = np.stack([fx + x, by + y + dh * up, bz + z + shear * up], 1)
            elif role == "cross":
                V2 = np.stack([x * fx, by + y * (1 + dh / H0), bz + z + shear * up], 1)
            elif role == "foot":
                V2 = np.stack([fx + x, by + y * cp + z * sp, bz + z * cp - y * sp], 1); N2 = np.stack([N[:, 0], N[:, 1] * cp + N[:, 2] * sp, N[:, 2] * cp - N[:, 1] * sp], 1)
            elif role != "lip":
                px = x * k if role == "span" else hs + x if role == "tip" else fx + x - (info["legX"] if x.min() + x.max() > .4 else 0); V2 = np.stack([px, by + H0 + dh + y, bz + lean + shear + z], 1)
                if role == "span":
                    U2[:, 0] *= k
            if s < 0:
                V2[:, 0] *= -1; N2[:, 0] *= -1; F2 = F[:, ::-1]
            mesh(f"{name}-{role}", V2, N2, U2, F2, m, root); n += len(F2)
    log(f"{name}: {n} triangles"); return root


# ---- Light and camera -----------------------------------------------------------------------------------------
def area(name, loc, to, e, size, c=(1, 1, 1), glossy=True, spread=None):
    d = bpy.data.lights.new(name, "AREA"); d.energy = e; d.color = c; d.shape = "RECTANGLE"; d.size, d.size_y = size; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); o.visible_glossy = glossy; o.visible_camera = False
    if spread:
        d.spread = math.radians(spread)
    return o


def shoot(name, at, to, lens, exposure=0.0, stop=None, focus=None):
    cy = sc.cycles; sc.render.engine = "CYCLES"; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .008 if not args.preview else .03; cy.max_bounces = 7; cy.sample_clamp_indirect = 6; cy.caustics_reflective = cy.caustics_refractive = False
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100; sc.render.filter_size = 1.2; sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = exposure
    if args.crop:
        r = sc.render; r.use_border = True; r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = (float(v) for v in args.crop.split(","))
    cd = bpy.data.cameras.new("c"); cd.lens = lens; cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam; cam.location = at; cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    if stop:
        cd.dof.use_dof = True; cd.dof.aperture_fstop = stop; cd.dof.focus_distance = (Vector(focus or to) - Vector(at)).length
    sc.render.filepath = os.path.abspath(os.path.join(args.out, name + ".png")); bpy.ops.render.render(write_still=True); log("done", sc.render.filepath)


def floor():
    m = plain("floor", (.012, .0125, .0145), .24); t = m.node_tree; b = t.nodes["Principled BSDF"]; co = t.nodes.new("ShaderNodeTexCoord"); n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 1.6; n.inputs["Detail"].default_value = 8; t.links.new(co.outputs["Object"], n.inputs["Vector"]); r = t.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = .3, .7, .27, .36; t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Roughness"])
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.active_object.data.materials.append(m)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.010, .012, .017, 1)


def studio_set():
    floor(); forged = carbon("forged", True)
    # Where each stands: across, away from the camera, turned. Nose of the wing toward us, so the top of
    # every blade and the arch of the swan necks are what is seen.
    spots = {"ducktail": (-.92, -.12, 12), "swan": (.94, .02, 12), "street": (-1.00, .74, 12), "gt": (.92, .92, 11), "active": (-1.04, 1.62, 11), "demon": (.98, 1.84, 10), "double": (-1.02, 2.62, 10), "attack": (1.02, 2.88, 9)}
    for n, _ in shapes.SET:
        if args.only and n not in args.only.split(","):
            continue
        x, y, a = spots[n]; r = wing(n, forged if n == "active" else None); r.location = (x, y, 0); r.rotation_euler = (0, 0, math.radians(a))
    # The long line: one strip the width of the room, up and behind, where the hollow top of a blade looks.
    # Over it a wide soft one, too dim to show in the lacquer but not too dim for the cloth under it.
    area("line", (0, 5.4, 5.0), (0, .9, .2), 420, (11.0, .16)); area("line-2", (0, 2.2, 6.0), (0, 1.2, .2), 90, (11.0, .07)); area("soft", (-2.0, 4.4, 7.6), (0, 1.0, .2), 330, (8.0, 3.2), (.90, .94, 1))
    area("left", (-5.0, .6, 1.5), (0, 1.1, .3), 150, (1.3, 3.8), (.58, .74, 1)); area("right", (5.2, 1.0, 1.4), (0, 1.3, .3), 140, (1.3, 3.8), (1, .74, .48))
    f = area("fill", (0, -5.5, 4.2), (0, .8, .2), 40, (6, 3), (.9, .94, 1)); f.visible_glossy = False
    W = plain("wall", (.034, .038, .050), .9); bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 8.6, 3), rotation=(math.radians(90), 0, 0)); o = bpy.context.active_object; o.scale = (40, 12, 1); o.data.materials.append(W); area("wash", (0, 7.9, .25), (0, 8.6, 1.6), 70, (14, .2), (.52, .66, 1), glossy=False)
    shoot(args.name or ("wings-test" if args.preview else "wings"), (-.22, -3.55, 2.46), (.0, .93, .13), 39.5, .5, 10.0, (.2, .4, .25))


def on_car():
    """The wing on a finished car, from behind: the car's own wing off, its studio lights off, and one long line over it."""
    fit = json.load(open(args.fit))["fits"][args.wing]; gone = [o for o in bpy.data.objects if o.name.lower().startswith("wing") or o.type in ("LIGHT", "CAMERA") or any(m and m.name.startswith(("strip", "card")) for m in getattr(o.data, "materials", []) or [])]
    log("off:", ", ".join(sorted(o.name for o in gone))); log("there:", ", ".join(sorted(f"{o.name}[{','.join((m.name if m else '-') for m in (getattr(o.data, 'materials', None) or []))}]" for o in bpy.data.objects if o not in gone))[:3000])
    for o in gone:
        bpy.data.objects.remove(o, do_unlink=True)
    wing(args.wing, fit=fit)
    for m in bpy.data.materials:      # its roof and boot lid are satin black, not rubber
        if m.name.startswith("hero-tyre"):
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (.010, .010, .012, 1); b.inputs["Roughness"].default_value = .42
    # Over the car and behind it for the bodywork; low on both sides for the wing, whose faces look that way from here.
    area("line", (0, 5.4, 4.6), (0, 1.6, .9), 420, (9.0, .16)); area("over", (0, .6, 5.0), (0, .8, .9), 150, (7.0, .4), (.92, .95, 1)); area("streak", (5.4, -.5, 2.0), (0, 1.9, 1.1), 62, (5.0, .16), (1, .92, .82)); area("plate", (-4.9, .1, .28), (-.8, 1.9, 1.1), 24, (2.4, .5), (.70, .82, 1))
    area("flank", (-6.4, 1.6, 2.2), (0, .8, .7), 230, (6.0, .4), (.66, .79, 1)); area("tail", (-1.0, 9.5, 2.6), (0, 2.2, .7), 210, (4.6, .9), (.92, .96, 1)); f = area("fill", (-3.5, 8.0, 4.2), (0, 1.8, .7), 110, (5, 3)); f.visible_glossy = False
    shoot(args.name or ("swan-gtr-test" if args.preview else "swan-gtr"), (-4.15, 4.35, 2.45), (-.02, 1.36, .84), 58, .5, 11, (-.55, 2.0, 1.1))


def icons():
    """The shop's cards, 320 by 200 (public/images/parts): each wing by its part id, and the two carbons close up."""
    from PIL import Image
    floor(); forged = carbon("forged", True); area("line", (0, 3.4, 3.4), (0, 0, .2), 150, (6.0, .15)); area("soft", (0, 2.4, 4.6), (0, 0, .2), 190, (5.0, 2.2), (.92, .95, 1)); area("left", (-3.4, -.2, 1.4), (0, 0, .2), 60, (1.0, 2.4), (.58, .74, 1)); area("right", (3.4, .2, 1.4), (0, 0, .2), 54, (1.0, 2.4), (1, .74, .48)); area("fill", (0, -4, 2.8), (0, 0, .2), 34, (4, 2), glossy=False)
    part = lambda n: "spoiler" if n == "gt" else f"wing-{n}"
    jobs = [(part(n), n, None, None) for n, _ in shapes.SET] + [("wingskin-twill", "gt", None, 1), ("wingskin-forged", "gt", forged, 1)]
    for pid, n, cloth_, close in jobs:
        if args.only and pid not in args.only.split(","):
            continue
        r = wing(n, cloth_); r.rotation_euler = (0, 0, math.radians(26)); info = shapes.build(n)[0]; tall = info.get("pivot", (0, 0))[0]
        if close:
            shoot(pid, (-.10, -.62, tall + .42), (-.02, .02, tall + .06), 62, .5)
        else:
            shoot(pid, (-.55, -2.75, 1.10 + tall * .5), (-.05, 0, .06 + tall * .72), 47 / info["hs"], .6)
        p = os.path.join(args.out, pid); Image.open(p + ".png").convert("RGB").resize((320, 200), Image.LANCZOS).save(p + ".webp", quality=88, method=6)
        for o in [*r.children, r]:
            bpy.data.objects.remove(o)


if args.icons:
    icons()
elif args.car:
    on_car()
else:
    studio_set()
