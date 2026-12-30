"""The game's minimap as an object on a table: the real lap (src/game/roadmap.ts), coast in cyan, ring road in amber.

    node --experimental-strip-types --import ./tools/parity/ts-resolve.mjs tools/shots/export-minimap.mjs <map.json>
    python3 tools/blender/render_minimap.py --map <map.json> --labels <transparent 4096 px png> --out <file.png> [--preview] [--view table|top]
"""
import argparse, json, math, os, sys, time
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import version  # noqa: E402

version.require()
ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--labels", default=""); ap.add_argument("--out", required=True); ap.add_argument("--view", default="table"); ap.add_argument("--width", type=int, default=2560); ap.add_argument("--height", type=int, default=1440); ap.add_argument("--samples", type=int, default=96); ap.add_argument("--preview", action="store_true"); ap.add_argument("--region", default="", help="render only x0,y0,x1,y1 (fractions, y down), the rest black"); a = ap.parse_args()
if a.preview:
    a.width, a.height, a.samples = 960, 540, 40
M = json.load(open(a.map)); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rnd = np.random.default_rng(3); S = 10.0      # the tile is 10 units across
lin = lambda h: tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
P = np.array([(p["x"] * S, (1 - p["y"]) * S) for p in M["path"]]); COAST = M["legs"][0]["to"]


def mat(name, c, rough=.5, metal=0., emit=0., ec=None, trans=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (*lin(c), 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Emission Color"].default_value = (*lin(ec or c), 1); b.inputs["Emission Strength"].default_value = emit; b.inputs["Transmission Weight"].default_value = trans; return m


def add(name, me, m):
    me.materials.append(m); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o


def slab(name, pts, z0, z1, m, bev=0.):
    n = len(pts); v = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]; f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]; me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); o = add(name, me, m)
    if bev:
        q = o.modifiers.new("b", "BEVEL"); q.width = bev; q.segments = 3; q.limit_method = "ANGLE"
    return o


def tube(name, pts, r, z, m, flat=1.0):
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = 5; sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
    for q, (x, y) in zip(sp.points, pts):
        q.co = (x, y, 0, 1)
    cu.use_fill_caps = True; cu.materials.append(m); o = bpy.data.objects.new(name, cu); o.location.z = z; o.scale.z = flat; sc.collection.objects.link(o); return o


R, pad = .55, .45; lo, hi = -pad, S + pad; cor = [(hi - R, hi - R, 0), (lo + R, hi - R, 90), (lo + R, lo + R, 180), (hi - R, lo + R, 270)]; rr = lambda g: [(cx + (R + g) * math.cos(math.radians(t + k * 7.5)), cy + (R + g) * math.sin(math.radians(t + k * 7.5))) for cx, cy, t in cor for k in range(13)]
slab("frame", rr(.16), -.55, -.02, mat("frame", "#1c1f26", .32, .85), .07); slab("rim", rr(.17), -.12, -.07, mat("rim", "#ffb020", .4, 0, 2.2))
sea = mat("sea", "#0e6488", .34); nt = sea.node_tree; b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"); tc = nt.nodes.new("ShaderNodeTexCoord"); nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.2; nz.inputs["Detail"].default_value = 5; bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .28; bp.inputs["Distance"].default_value = .05; nt.links.new(tc.outputs["Object"], nz.inputs[0]); nt.links.new(nz.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"]); slab("sea", rr(0), -.2, .0, sea)
# Land: everything on the city side of the coast road, its shore a little out from it.
co = P[:COAST + 1]; t = np.gradient(co, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; nrm = np.stack([-t[:, 1], t[:, 0]], 1); nrm *= np.where((nrm[:, :1] * -1) > 0, 1, 1)
side = np.sign(((co - np.array([5.0, 5.0])) * nrm).sum(1)); shore = co + nrm * side[:, None] * (.20 + .05 * np.sin(np.arange(len(co)) * .23))[:, None]
land = [(max(lo + .1, x), min(hi - .1, y)) for x, y in shore[::3]] + [(shore[-1][0] + .3, hi - .06), (hi - R, hi - .06), (hi - .06, hi - R), (hi - .06, lo + R), (hi - R, lo + .06), (shore[0][0] + .1, lo + .06)]
beach = [(x - .07 if i < len(shore[::3]) else x, y) for i, (x, y) in enumerate(land)]; slab("beach", beach, -.05, .045, mat("beach", "#c9a76a", .9)); slab("land", land, -.05, .10, mat("land", "#434c5c", .8), .02)
cyan, amber = mat("coast", "#0a9fe0", .4, 0, 1.55, "#12b4ff"), mat("ring", "#f08a0a", .4, 0, 1.35, "#ff9408"); road = mat("road", "#0c0e12", .5); loop = np.vstack([P, P[:1]]); tube("bed", loop, .125, .12, road, .35); tube("coast", P[:COAST + 1], .062, .165, cyan, .6); tube("ring", np.vstack([P[COAST:], P[:1]]), .062, .165, amber, .6)
# The city: low blocks everywhere, towers by the centre. Never on the road.
wall, lit = [mat(f"w{i}", c, .7) for i, c in enumerate(("#8e99ad", "#6d788c", "#a7b0bf"))], [mat("lw", "#ffc06a", .5, 0, 2.6), mat("lc", "#9fd0ff", .5, 0, 1.8)]
from mathutils.geometry import intersect_point_line  # noqa: E402
poly = np.array(land); inside = lambda x, y: sum(((poly[i, 1] > y) != (poly[i - 1, 1] > y)) and (x < (poly[i - 1, 0] - poly[i, 0]) * (y - poly[i, 1]) / (poly[i - 1, 1] - poly[i, 1]) + poly[i, 0]) for i in range(len(poly))) % 2 == 1
V, F, FI, LV, LF, LI = [], [], [], [], [], []
from PIL import Image, ImageFilter  # noqa: E402
CLEAR = np.asarray(Image.open(a.labels).getchannel("A").resize((512, 512)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MaxFilter(5))).copy() if a.labels else np.zeros((512, 512))      # no block stands on a name
for k in range(1, 27, 2):      # nor just in front of one, where it would hide the letters
    CLEAR[k:] = np.maximum(CLEAR[k:], CLEAR[:-k]) if k == 1 else np.maximum(CLEAR[k:], BASE[:-k])
    BASE = CLEAR.copy() if k == 1 else BASE

LOW = CLEAR.copy()      # and nothing tall stands further down in front of one either
for k in range(4, 84, 4):
    LOW[k:] = np.maximum(LOW[k:], CLEAR[:-k])


def cube(V_, F_, x, y, w, d, z0, h):
    k = len(V_); V_ += [(x + i * w / 2, y + j * d / 2, z0 + q * h) for i in (-1, 1) for j in (-1, 1) for q in (0, 1)]; F_ += [tuple(k + i for i in f) for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3))]; return 5


for gx in np.arange(.3, S + .2, .235):
    for gy in np.arange(-.1, S + .2, .235):
        x, y = gx + rnd.uniform(-.03, .03), gy + rnd.uniform(-.03, .03)
        if not inside(x, y) or not inside(x - .1, y) or np.hypot(P[:, 0] - x, P[:, 1] - y).min() < .23 or rnd.random() < .10 or CLEAR[min(511, max(0, int((1 - y / S) * 512))), min(511, max(0, int(x / S * 512)))] > 40:
            continue
        c = math.hypot(x - 3.6, y - 1.5); w, d = rnd.uniform(.10, .17, 2); h = rnd.uniform(.05, .17) + (rnd.random() < .42) * max(0, 1.05 - c * .32) * rnd.uniform(.3, 1.0); h = min(h, .15) if LOW[min(511, max(0, int((1 - y / S) * 512))), min(511, max(0, int(x / S * 512)))] > 40 else h; m = int(rnd.integers(0, 3)); FI += [m] * cube(V, F, x, y, w, d, .10, h)
        for q in range(int(h / .055)):
            if rnd.random() < .5:
                LI += [int(rnd.random() < .22)] * cube(LV, LF, x, y, w * 1.012, d * rnd.uniform(.2, .75), .125 + q * .055, .014)
for nm, v, f, idx, ms in (("city", V, F, FI, wall), ("windows", LV, LF, LI, lit)):
    me = bpy.data.meshes.new(nm); me.from_pydata(v, [], f); [me.materials.append(m) for m in ms]; me.polygons.foreach_set("material_index", idx); me.update(); o = bpy.data.objects.new(nm, me); sc.collection.objects.link(o)


def pin(x, y, m, h=.42, r=.085):
    bpy.ops.mesh.primitive_cylinder_add(radius=.012, depth=h, location=(x, y, .16 + h / 2)); bpy.context.object.data.materials.append(stem); bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, .16 + h), segments=32, ring_count=16); o = bpy.context.object; o.data.materials.append(m); [setattr(p, "use_smooth", True) for p in o.data.polygons]


stem = mat("stem", "#d8dde4", .3, .8); KIND = {"station": mat("station", "#2fe07a", .35, 0, 2.6), "painter": mat("painter", "#ff4fa0", .35, 0, 2.4), "plaza": mat("plaza", "#a06bff", .35, 0, 2.6), "landmark": mat("landmark", "#8fd8ff", .35, 0, 1.6), "start": mat("start", "#ffffff", .4, 0, 1.6)}
for k in M["markers"]:
    if k["kind"] in KIND:
        pin(k["x"] * S, (1 - k["y"]) * S, KIND[k["kind"]], .34 if k["kind"] == "start" else .46)
    elif k["kind"] == "district":
        bpy.ops.mesh.primitive_cylinder_add(radius=.05, depth=.03, location=(k["x"] * S, (1 - k["y"]) * S, .215), vertices=32); bpy.context.object.data.materials.append(KIND["start"])
at = lambda s: (P[int(s / M["lapLength"] * (len(P) - 1))], P[int(s / M["lapLength"] * (len(P) - 1)) + 1])
for s, c, k in ((1650, "#3dff7e", 1.0), (1950, "#ff3b3b", .8)):      # you, and the rival ahead
    p, q = at(s); d = q - p; d /= np.linalg.norm(d); n_ = np.array([-d[1], d[0]]); pts = [p + d * .26 * k, p - d * .17 * k + n_ * .15 * k, p - d * .08 * k, p - d * .17 * k - n_ * .15 * k]; slab("car", [tuple(v) for v in (pts if (pts[1] - pts[0])[0] * (pts[2] - pts[0])[1] - (pts[1] - pts[0])[1] * (pts[2] - pts[0])[0] > 0 else pts[::-1])], .27, .34, mat("car", c, .35, 0, 3.2), .012)
tw = mat("concrete", "#e4e7ea", .5, 0, .15); ball = mat("ball", "#2f9fb5", .25, .3, .25)      # the towers on their headland
for dx, dy, h, bs in ((0, 0, .95, ((.42, .075), (.62, .04))), (.13, .05, .74, ((.37, .062),)), (.22, -.04, .56, ())):
    x, y = P[8][0] - .02 + dx * .7 - .10, P[8][1] + .22 + dy; bpy.ops.mesh.primitive_cone_add(radius1=.022, radius2=.003, depth=h, location=(x, y, .1 + h / 2)); bpy.context.object.data.materials.append(tw)
    for z, r in bs:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, .1 + z)); o = bpy.context.object; o.data.materials.append(ball); [setattr(p, "use_smooth", True) for p in o.data.polygons]
if a.labels:
    me = bpy.data.meshes.new("labels"); me.from_pydata([(0, 0, 0), (S, 0, 0), (S, S, 0), (0, S, 0)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(); [setattr(uv.data[i], "uv", q) for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; m = mat("labels", "#000000", .9); nt = m.node_tree; b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"); im = nt.nodes.new("ShaderNodeTexImage"); im.image = bpy.data.images.load(os.path.abspath(a.labels)); nt.links.new(im.outputs[0], b.inputs["Emission Color"]); nt.links.new(im.outputs[1], b.inputs["Alpha"]); b.inputs["Emission Strength"].default_value = 1.5; o = add("labels", me, m); o.location.z = .125; o.visible_shadow = False
bpy.ops.mesh.primitive_plane_add(size=120, location=(5, 5, -.56)); fl = mat("table", "#0c0d11", .22); bpy.context.object.data.materials.append(fl)


def area(loc, to, e, size, c, sy=None):
    d = bpy.data.lights.new("a", "AREA"); d.energy = e; d.size = size; d.color = lin(c)
    if sy:
        d.shape = "RECTANGLE"; d.size_y = sy
    o = bpy.data.objects.new("a", d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o


area((-7, 12, 10), (5, 5, 0), 1500, 4, "#a9c8ff").visible_glossy = False; area((16, 8, 8), (5, 5, 0), 900, 3, "#ffc98a").visible_glossy = False; area((5, -6, 12), (5, 5, 0), 700, 7, "#dfe8ff", 3).visible_glossy = False
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == "BACKGROUND"); bg.inputs[0].default_value = (*lin("#141a2a"), 1); bg.inputs[1].default_value = .9
e, t_, lens = ((4.75, -8.0, 11.6), (4.98, 4.62, 0), 53) if a.view == "table" else ((5, 5, 24), (5, 5.0001, 0), 60); c = bpy.data.cameras.new("c"); c.lens = lens; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o; o.location = e; o.rotation_euler = (Vector(t_) - Vector(e)).to_track_quat("-Z", "Y").to_euler()
r = sc.render; r.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = a.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .02; cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.max_bounces = 4; cy.sample_clamp_indirect = 5; sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.exposure = .3; r.resolution_x, r.resolution_y = a.width, a.height; r.image_settings.file_format = "PNG"
if a.region:
    x0, y0, x1, y1 = map(float, a.region.split(",")); r.use_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0
r.filepath = os.path.abspath(a.out); t0 = time.time(); bpy.ops.render.render(write_still=True); print(f"[minimap] {a.width}x{a.height} in {time.time() - t0:.0f} s -> {a.out}", flush=True)
