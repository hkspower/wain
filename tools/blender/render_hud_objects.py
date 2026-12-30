"""Things from the game as real objects in one dark studio: the nitrous bottle, the round minimap and the race
bar (drawn flat in src/app/(en)/race/RaceHud.tsx and MiniMap.tsx), and the cars' number plates. Key art only.

    python3 tools/blender/render_hud_objects.py --object nos|minimap|bar|plates|gauges --text <text.json> --out <file.png>
        [--map <map.json>] [--gauges <gauges.json>] [--preview] [--samples 128]

text.json holds every word as closed outlines, {name: {"c": [[[x, y], ...], ...], "box": [x0, y0, x1, y1]}}, y up,
drawn at 100 units: the Arabic is joined by a shaper before it gets here, so nothing is set in Blender.
map.json is tools/shots/export-minimap.mjs's: the real lap.
"""
import argparse, json, math, os, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import version  # noqa: E402

version.require()
ap = argparse.ArgumentParser()
ap.add_argument("--object", required=True, choices=("nos", "minimap", "bar", "plates", "gauges"))
ap.add_argument("--text", required=True); ap.add_argument("--map", default=""); ap.add_argument("--gauges", default=""); ap.add_argument("--out", required=True)
ap.add_argument("--width", type=int, default=2560); ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128); ap.add_argument("--preview", action="store_true")
a = ap.parse_args()
if a.preview:
    a.width, a.height, a.samples = 960, 540, 24
TEXT = json.load(open(a.text)); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rnd = np.random.default_rng(7)


def lin(h):
    return tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))


def mat(name, c, rough=.4, metal=0., emit=0., ec=None, trans=0., coat=0., ior=1.45, alpha=1.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = bsdf(m); I = b.inputs
    I["Base Color"].default_value = (*lin(c), 1); I["Roughness"].default_value = rough; I["Metallic"].default_value = metal; I["IOR"].default_value = ior
    I["Emission Color"].default_value = (*lin(ec or c), 1); I["Emission Strength"].default_value = emit; I["Transmission Weight"].default_value = trans
    I["Coat Weight"].default_value = coat; I["Coat Roughness"].default_value = .06; I["Alpha"].default_value = alpha
    return m


def bsdf(m):
    return next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")


def put(name, me, m, smooth=False, angle=35):
    for q in m if isinstance(m, (list, tuple)) else (m,):
        me.materials.append(q)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle))
    return o


def raw(name, v, f, m, **k):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(q) for q in v], [], f); me.update(); return put(name, me, m, **k)


def lathe(name, prof, m, n=128, axis="z", at=(0, 0, 0), caps=True):
    """A turned part: prof is (radius, height) from the bottom up."""
    v, f = [], []
    for r, h in prof:
        v += [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), h) for i in range(n)]
    for k in range(len(prof) - 1):
        f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    if caps and prof[0][0] > .05 and prof[-1][0] > .5 * prof[0][0] and name in ("ring", "trim", "lip"):      # a hoop: joined to itself, open in the middle
        k = len(prof) - 1; f += [(k * n + i, k * n + (i + 1) % n, (i + 1) % n, i) for i in range(n)]
    elif caps:      # a dome of glass has none: a flat one behind it mirrors the lamps right across the dial
        f += [tuple(range(n))[::-1], tuple(range((len(prof) - 1) * n, len(prof) * n))]
    if axis == "x":
        v = [(h, y, -x) for x, y, h in v]
    if axis == "y":
        v = [(x, -h, y) for x, y, h in v]
    return raw(name, [(x + at[0], y + at[1], z + at[2]) for x, y, z in v], f, m, smooth=True, angle=28)


def rounded(pts, k=5):
    """A turned profile with its corners eased: (r, h, ease) in, (r, h) out."""
    out = []
    for i, (r, h, e) in enumerate(pts):
        if e <= 0 or i in (0, len(pts) - 1):
            out.append((r, h)); continue
        p = np.array((r, h)); q0, q1 = np.array(pts[i - 1][:2]), np.array(pts[i + 1][:2]); d0, d1 = q0 - p, q1 - p
        s, t = p + d0 / np.linalg.norm(d0) * min(e, np.linalg.norm(d0) * .48), p + d1 / np.linalg.norm(d1) * min(e, np.linalg.norm(d1) * .48)
        out += [tuple(s * (1 - u) ** 2 + 2 * p * u * (1 - u) + t * u * u) for u in np.linspace(0, 1, k + 1)]
    return out


def plate(name, contours, depth, thick, m, bevel=0., wrap=0., at=(0, 0), scale=1., slices=60):
    """Closed outlines standing in the xz plane and facing -y: the back at `depth`, `thick` proud of it.
    With `wrap` they are laid round a cylinder of that radius, whose front is at x = 0."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"; cu.extrude = max(1e-5, thick / 2 - bevel); cu.bevel_depth = bevel; cu.bevel_resolution = 2; cu.offset = -bevel
    for c in contours:
        sp = cu.splines.new("POLY"); sp.points.add(len(c) - 1); sp.use_cyclic_u = True
        for q, (x, y) in zip(sp.points, c):
            q.co = (x * scale + at[0], y * scale + at[1], 0, 1)
    tmp = bpy.data.objects.new("tmp", cu); sc.collection.objects.link(tmp); me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(tmp); bpy.data.curves.remove(cu); me.materials.clear()
    if wrap:
        bm = bmesh.new(); bm.from_mesh(me); xs = [v.co.x for v in bm.verts]
        for x in np.linspace(min(xs), max(xs), slices)[1:-1]:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0))
        bm.to_mesh(me); bm.free()
    for v in me.vertices:
        x, z, y = v.co; d = depth + thick / 2 + y
        v.co = (math.sin(x / wrap) * (wrap + d), -math.cos(x / wrap) * (wrap + d), z) if wrap else (x, -d, z)
    me.update(); return put(name, me, m)


def word(name, key, h, at, m, depth, thick=.02, align="middle", bevel=0., wrap=0., cap=70., v="base"):
    t = TEXT[key]; s = h / cap; x0, y0, x1, y1 = t["box"]; dx = {"middle": -(x0 + x1) / 2, "start": -x0, "end": -x1}[align] * s
    return plate(name, t["c"], depth, thick, m, bevel, wrap, (at[0] + dx, at[1] - ((y0 + y1) / 2 * s if v == "mid" else 0)), s)


def rrect(cx, cy, w, h, r, k=10):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    return [(cx + sx * (w / 2 - r) + r * math.cos(math.radians(t + 90 * i / k)), cy + sy * (h / 2 - r) + r * math.sin(math.radians(t + 90 * i / k))) for sx, sy, t in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for i in range(k + 1)]


def ring(cx, cy, r, n=72):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def light(loc, to, watts, size, c, sy=None, glossy=True):
    d = bpy.data.lights.new("a", "AREA"); d.energy = watts; d.size = size; d.color = lin(c)
    if sy:
        d.shape = "RECTANGLE"; d.size_y = sy
    o = bpy.data.objects.new("a", d); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); o.visible_glossy = glossy; o.visible_camera = False; return o


def camera(loc, to, lens, focus=None, f=4.0):
    c = bpy.data.cameras.new("c"); c.lens = lens; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o; o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if focus:
        c.dof.use_dof = True; c.dof.focus_distance = (Vector(focus) - Vector(loc)).length; c.dof.aperture_fstop = f


def tubes(rows, y):
    """The studio's own signature: thin amber and cyan light lines far behind, out of focus."""
    for x, z, w, h, c, e in rows:
        o = raw("line", [(x - w / 2, y, z - h / 2), (x + w / 2, y, z - h / 2), (x + w / 2, y, z + h / 2), (x - w / 2, y, z + h / 2)], [(0, 1, 2, 3)], mat("line", c, .5, 0, e))
        o.visible_diffuse = False


def room(floor_z, rough=.16, back=14.):
    """A black glossy floor running into a deep blue-black wall with a soft glow behind the object."""
    fl = mat("floor", "#0b0c10", rough, 0., coat=.4); n = fl.node_tree; tx = n.nodes.new("ShaderNodeTexNoise"); tx.inputs["Scale"].default_value = 1.4; tx.inputs["Detail"].default_value = 6; mr = n.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough * .75; mr.inputs["To Max"].default_value = rough * 1.5; n.links.new(tx.outputs[0], mr.inputs[0]); n.links.new(mr.outputs[0], bsdf(fl).inputs["Roughness"])
    raw("floor", [(-60, -40, floor_z), (60, -40, floor_z), (60, back, floor_z), (-60, back, floor_z)], [(0, 1, 2, 3)], fl)
    wl = bpy.data.materials.new("wall"); wl.use_nodes = True; n = wl.node_tree; n.nodes.clear(); o = n.nodes.new("ShaderNodeOutputMaterial"); e = n.nodes.new("ShaderNodeEmission"); r = n.nodes.new("ShaderNodeValToRGB"); g = n.nodes.new("ShaderNodeTexGradient"); g.gradient_type = "SPHERICAL"; mp = n.nodes.new("ShaderNodeMapping"); tc = n.nodes.new("ShaderNodeTexCoord")
    mp.inputs["Scale"].default_value = (.075, 1, .105); n.links.new(tc.outputs["Object"], mp.inputs[0]); n.links.new(mp.outputs[0], g.inputs[0]); n.links.new(g.outputs[0], r.inputs[0]); n.links.new(r.outputs[0], e.inputs[0]); n.links.new(e.outputs[0], o.inputs[0]); r.color_ramp.elements[0].color = (*lin("#05070d"), 1); r.color_ramp.elements[1].color = (*lin("#1b2f57"), 1)
    w = raw("wall", [(-60, 0, -30), (60, 0, -30), (60, 0, 40), (-60, 0, 40)], [(0, 1, 2, 3)], wl); w.location = (0, back, floor_z + 3)


def mark(at, r, m_disc, m_gold, depth, wrap=0.):
    """The Night Racers mark (public/images/brand/night-racers-mark.svg), r across its own radius."""
    s = r / 56; q = lambda p: [((x - 60) * s + at[0], (60 - y) * s + at[1]) for x, y in p]
    plate("disc", [ring(at[0], at[1], r)], depth, .012, m_disc, 0, wrap); plate("rim", [ring(at[0], at[1], r), ring(at[0], at[1], r * .945)], depth, .022, m_gold, 0, wrap)
    for p in ([(22, 84), (52, 36), (60, 36), (36, 84)], [(60, 36), (72, 36), (98, 84), (84, 84)]):
        plate("leg", [q(p)], depth, .024, m_gold, 0, wrap)
    plate("bar", [rrect(at[0], at[1] - 36 * s, 60 * s, 4.4 * s, 2 * s)], depth, .02, m_gold, 0, wrap)


# ------------------------------------------------------------------ the nitrous bottle
def nos():
    R = .92; room(0, .13)
    blue = mat("anodised", "#1560ff", .24, 1., coat=.7); n = blue.node_tree; b = bsdf(blue); tc = n.nodes.new("ShaderNodeTexCoord")
    # Frost climbs from the foot and hangs under the shoulder: height, broken up by two sizes of noise.
    sx = n.nodes.new("ShaderNodeSeparateXYZ"); n.links.new(tc.outputs["Object"], sx.inputs[0]); hi = n.nodes.new("ShaderNodeFloatCurve"); cv = hi.mapping.curves[0]; cv.points[0].location = (0, .86); cv.points[1].location = (1, .62)
    for p in ((.16, .66), (.34, .34), (.60, .10), (.84, .24)):
        cv.points.new(*p)
    hi.mapping.update(); dv = n.nodes.new("ShaderNodeMath"); dv.operation = "DIVIDE"; dv.inputs[1].default_value = 3.75; n.links.new(sx.outputs[2], dv.inputs[0]); n.links.new(dv.outputs[0], hi.inputs["Value"])
    nz = n.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.6; nz.inputs["Detail"].default_value = 12; nz.inputs["Roughness"].default_value = .68; n.links.new(tc.outputs["Object"], nz.inputs[0])
    ad = n.nodes.new("ShaderNodeMath"); ad.operation = "ADD"; n.links.new(hi.outputs[0], ad.inputs[0]); n.links.new(nz.outputs[0], ad.inputs[1]); mr = n.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = .82; mr.inputs["From Max"].default_value = 1.2; n.links.new(ad.outputs[0], mr.inputs[0]); fr = mr.outputs[0]
    mix = n.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.inputs["A"].default_value = (*lin("#1560ff"), 1); mix.inputs["B"].default_value = (*lin("#cfe6fb"), 1); n.links.new(fr, mix.inputs["Factor"]); n.links.new(mix.outputs["Result"], b.inputs["Base Color"])
    for nm, lo, up in (("Metallic", 1., .0), ("Roughness", .24, .72), ("Coat Weight", .7, .0)):
        q = n.nodes.new("ShaderNodeMapRange"); q.inputs["To Min"].default_value = lo; q.inputs["To Max"].default_value = up; n.links.new(fr, q.inputs[0]); n.links.new(q.outputs[0], b.inputs[nm])
    cr = n.nodes.new("ShaderNodeTexNoise"); cr.inputs["Scale"].default_value = 70; cr.inputs["Detail"].default_value = 6; n.links.new(tc.outputs["Object"], cr.inputs[0]); mu = n.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; n.links.new(cr.outputs[0], mu.inputs[0]); n.links.new(fr, mu.inputs[1]); bp = n.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .55; bp.inputs["Distance"].default_value = .03; n.links.new(mu.outputs[0], bp.inputs["Height"]); n.links.new(bp.outputs[0], b.inputs["Normal"])
    sh = [(R * math.cos(t), 3.0 + (R * .74) * math.sin(t)) for t in np.linspace(0, math.pi * .415, 18)]
    lathe("shell", [(.0, .1), (.62, .1), (.72, .02), (R - .1, .03)] + [(R - .1 + .1 * math.sin(t), .13 - .1 * math.cos(t)) for t in np.linspace(0, math.pi / 2, 8)] + sh + [(.25, 3.70), (.25, 3.76)], blue, 192)
    lathe("foot", rounded([(R - .03, -.0, 0), (R + .035, .0, .02), (R + .035, .16, .03), (R + .004, .19, 0)]), mat("rubber", "#0c0d10", .55), 160)
    brass, steel, dark, gold = mat("brass", "#d9a441", .2, 1.), mat("steel", "#cfd4db", .22, 1.), mat("dark", "#07080c", .35, .4), mat("goldprint", "#ffbb33", .32, .55, .25)
    # Neck, valve body, wheel, outlet.
    lathe("collar", rounded([(.0, 3.7, 0), (.33, 3.7, .02), (.33, 3.86, .03), (.27, 3.9, .02), (.27, 3.95, 0), (0, 3.95, 0)]), steel)
    hexa = lambda r, x0: [(r * math.cos(math.radians(60 * i + x0)), r * math.sin(math.radians(60 * i + x0))) for i in range(6)]
    def prism(p, z0, z1, m, bev=.02):
        k = len(p); o = raw("prism", [(x, y, z0) for x, y in p] + [(x, y, z1) for x, y in p], [tuple(range(k))[::-1], tuple(range(k, 2 * k))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], m); q = o.modifiers.new("b", "BEVEL"); q.width = bev; q.segments = 3; return o
    prism(hexa(.31, 12), 3.95, 4.14, brass, .025); lathe("stem", rounded([(.0, 4.12, 0), (.2, 4.12, 0), (.2, 4.52, .05), (.12, 4.56, .02), (.12, 4.72, 0), (0, 4.72, 0)]), brass)
    lathe("cross", rounded([(0, .1, 0), (.135, .1, 0), (.135, .3, .02), (.185, .32, .02), (.185, .46, .02), (.125, .48, .02), (.125, .56, .02), (.085, .6, 0), (.085, .67, 0), (.05, .67, 0), (.05, .5, 0)]), brass, 96, "x", (0, 0, 4.34))
    lathe("gaugeb", rounded([(0, .1, 0), (.1, .1, 0), (.1, .2, .01), (.2, .22, .02), (.2, .34, .025), (.172, .35, 0), (.172, .325, 0), (0, .325, 0)]), steel, 96, "y", (0, 0, 4.34)); plate("dial", [ring(0, 4.34, .165)], .327, .004, mat("dialw", "#eef4fb", .5, 0, .35)); plate("arc", [[(.13 * math.cos(t), 4.34 + .13 * math.sin(t)) for t in np.linspace(.2, 2.94, 24)] + [(.105 * math.cos(t), 4.34 + .105 * math.sin(t)) for t in np.linspace(2.94, .2, 24)]], .332, .004, mat("arc", "#0a6dff", .4, 0, 1.2)); plate("hand", [[(-.012, 4.32), (.012, 4.32), (.075, 4.44)]], .337, .006, mat("hand", "#d02018", .4, 0, .6))
    wheel = [((.40 + .028 * (i % 4 < 2)) * math.cos(2 * math.pi * i / 128), (.40 + .028 * (i % 4 < 2)) * math.sin(2 * math.pi * i / 128)) for i in range(128)]; o = prism(wheel, 4.70, 4.82, brass, .012); lathe("cap", rounded([(0, 4.8, 0), (.26, 4.8, .0), (.26, 4.86, .03), (.12, 4.88, .02), (.1, 4.93, .02), (0, 4.93, 0)]), brass)
    # The sight glass: a steel-rimmed slot, twelve lit segments, ten of them full.
    W, H, zc = .46, 1.72, 1.30; slot = lambda g: rrect(0, zc, W + g, H + g, (W + g) / 2); plate("bezel", [slot(.13), slot(0)], -.01, .05, steel, .012, R); plate("well", [slot(.01)], -.012, .016, mat("well", "#02040a", .4), 0, R)
    n_, seg = 12, H * .93 / 12; z0 = zc - H * .465
    for i in range(n_):
        t = i / (n_ - 1); c = "#%02x%02x%02x" % tuple(int(u + (v - u) * t) for u, v in zip((0, 70, 255), (40, 214, 255))); on = i < 10; z = z0 + seg * (i + .5); w = W * .8 * (math.sqrt(max(.12, 1 - max(0, abs(z - zc) - (H / 2 - W / 2)) ** 2 / (W / 2) ** 2)))
        plate("seg", [rrect(0, z, w, seg * .80, .035)], .004, .014, mat("seg", "#04121f", .3, 0, 1.75 if on else .05, c), .003, R)
    plate("glass", [slot(0)], .026, .012, mat("glass", "#ffffff", .02, 0, 0, None, 1., 0, 1.45), .003, R)
    white = mat("print", "#f3f8ff", .35, 0, .22); word("NOS", "NOS", .52, (0, 2.42), white, .001, .008, wrap=R)
    o0 = len(sc.objects)
    mark((0, 0), .175, dark, gold, -.012); t = math.radians(38); lean = math.atan2(math.sin(t) / .74, math.cos(t))      # lies on the shoulder's slope, facing out
    for q in list(sc.objects)[o0:]:
        q.rotation_euler = (-lean, 0, 0); q.location = (0, -R * math.cos(t), 3.0 + R * .74 * math.sin(t))
    # Condensation: beads on the clear half of the shell, small ones everywhere and a few that have run together.
    ico = bpy.data.meshes.new("i"); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); bm.to_mesh(ico); bm.free(); iv = np.array([v.co for v in ico.vertices]); iff = [tuple(p.vertices) for p in ico.polygons]; V, F = [], []
    for _ in range(1500):
        an, z = rnd.uniform(-2.0, 2.0), rnd.uniform(1.62, 2.95)
        if (abs(an * R) < .33 and abs(z - zc) < H / 2 + .1) or (abs(an * R) < .60 and 2.36 < z < 3.0):
            continue
        r = .0065 + .02 * rnd.random() ** 5; q = iv * np.array((r, r * .55, r * (1.0 + .5 * rnd.random()))); x, y = q[:, 0], q[:, 1] - R - r * .12; ca, sa = math.cos(an), math.sin(an); k = len(V); V += list(np.stack([x * ca - y * sa, x * sa + y * ca, q[:, 2] + z], 1)); F += [tuple(k + i for i in f) for f in iff]
    raw("beads", V, F, mat("water", "#ffffff", .03, 0, 0, None, 1., 0, 1.33), smooth=True, angle=180)
    jet((.68, 0, 4.34))
    tubes([(-4.3, 5.6, .12, 9, "#ff8a10", 2.4), (-3.3, 5.0, .06, 7, "#ff9a1e", 1.8), (9.3, 5.4, .12, 9, "#0ab4ff", 2.4), (10.2, 5.0, .06, 7, "#19c4ff", 1.8)], 12)
    light((-5.2, -2.2, 3.4), (0, 0, 2.1), 700, 1.5, "#ffb45c", 6.4); light((7.6, -1.6, 4.0), (0, 0, 2.2), 1500, 2.4, "#6fd2ff", 7.0); light((-2.6, -8.4, 3.4), (0, 0, 2.2), 620, 1.5, "#eaf2ff", 5.6); light((1.2, -7.5, 7.6), (0, 0, 2.9), 380, 4.0, "#eaf2ff", 1.4); light((0, 5.5, 6.5), (0, 0, 3.2), 480, 4.5, "#8fb4ff", .8, False)
    camera((-2.6, -20.5, 3.3), (.92, 0, 2.52), 72, (0, -.9, 2.3), 1.3)


def jet(at):
    """The gas leaving the outlet: light only, so it needs no smoke to be simulated and stays clean."""
    L, W = 4.6, 1.25; m = bpy.data.materials.new("gas"); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); N = n.nodes.new; K = n.links.new; out = N("ShaderNodeOutputMaterial"); tc = N("ShaderNodeTexCoord"); sp = N("ShaderNodeSeparateXYZ"); K(tc.outputs["Object"], sp.inputs[0])
    def op(o, a_, b_=None, c=None):
        q = N("ShaderNodeMath"); q.operation = o
        for i, v in enumerate((a_, b_, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                q.inputs[i].default_value = v
            else:
                K(v, q.inputs[i])
        return q.outputs[0]
    u = op("DIVIDE", sp.outputs[0], L); mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (.85, 2.3, 2.3); K(tc.outputs["Object"], mp.inputs[0]); nz = N("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.9; nz.inputs["Detail"].default_value = 9; nz.inputs["Roughness"].default_value = .62; nz.inputs["Distortion"].default_value = .9; K(mp.outputs[0], nz.inputs[0])
    lift = op("MULTIPLY", op("POWER", u, 2.0), .55); zz = op("SUBTRACT", sp.outputs[2], lift); r = op("SQRT", op("ADD", op("POWER", op("ABSOLUTE", sp.outputs[1]), 2.0), op("POWER", op("ABSOLUTE", zz), 2.0)))
    r2 = op("ADD", r, op("MULTIPLY", op("SUBTRACT", nz.outputs[0], .5), op("MULTIPLY", u, 1.5)))
    wid = op("ADD", .055, op("MULTIPLY", op("POWER", u, .8), .78)); body = op("MAXIMUM", op("SUBTRACT", 1.0, op("DIVIDE", op("ABSOLUTE", r2), wid)), 0.0)
    fade = op("POWER", op("MAXIMUM", op("SUBTRACT", 1.0, u), 0.0), 1.7); wisp = op("MULTIPLY", op("MULTIPLY", op("POWER", body, 1.7), fade), op("ADD", .25, op("MULTIPLY", nz.outputs[0], 1.5)))
    cw = op("ADD", .04, op("MULTIPLY", u, .16)); core = op("MULTIPLY", op("POWER", op("MAXIMUM", op("SUBTRACT", 1.0, op("DIVIDE", r, cw)), 0.0), 1.5), op("POWER", op("MAXIMUM", op("SUBTRACT", 1.0, op("DIVIDE", u, .42)), 0.0), 1.3))
    e1, e2, add_ = N("ShaderNodeEmission"), N("ShaderNodeEmission"), N("ShaderNodeAddShader"); e1.inputs[0].default_value = (*lin("#3f9bff"), 1); e2.inputs[0].default_value = (*lin("#c9f4ff"), 1); K(op("MULTIPLY", wisp, 2.7), e1.inputs[1]); K(op("MULTIPLY", core, 17.0), e2.inputs[1]); K(e1.outputs[0], add_.inputs[0]); K(e2.outputs[0], add_.inputs[1]); K(add_.outputs[0], out.inputs["Volume"])
    o = raw("gas", [(x, y, z) for x in (0, L) for y in (-W, W) for z in (-W, W + .5)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m); o.location = at; o.rotation_euler = (0, math.radians(-9), 0)


# ------------------------------------------------------------------ the round minimap
def weave():
    """Carbon: a two-by-two weave, each tow catching the light its own way."""
    carbon = mat("carbon", "#14161a", .3, .55, 0, None, 0, 1.); n = carbon.node_tree; b = bsdf(carbon); tc = n.nodes.new("ShaderNodeTexCoord"); ck = n.nodes.new("ShaderNodeTexChecker"); ck.inputs["Scale"].default_value = 13; mp = n.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, math.radians(45), 0); n.links.new(tc.outputs["Object"], mp.inputs[0]); n.links.new(mp.outputs[0], ck.inputs[0]); ck.inputs["Color1"].default_value = (.012, .013, .016, 1); ck.inputs["Color2"].default_value = (.13, .14, .16, 1); n.links.new(ck.outputs[0], b.inputs["Base Color"]); mr = n.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = .22; mr.inputs["To Max"].default_value = .46; n.links.new(ck.outputs[1], mr.inputs[0]); n.links.new(mr.outputs[0], b.inputs["Roughness"]); return carbon


def lens_glass(name, r, amount=.045):
    """The glass over a dial of radius r: clear, with one soft sheen from the upper left fading out before the middle, as
    the game draws it (tach-glass). A true mirror this faint is hit by one ray in two hundred and never comes clean."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); N = n.nodes.new; K = n.links.new; out, add_, tr, em, tc, vm, mr = (N("ShaderNode" + k) for k in ("OutputMaterial", "AddShader", "BsdfTransparent", "Emission", "TexCoord", "VectorMath", "MapRange"))
    vm.operation = "DOT_PRODUCT"; vm.inputs[1].default_value = (-.52, 0, .854); K(tc.outputs["Object"], vm.inputs[0]); mr.interpolation_type = "SMOOTHERSTEP"; mr.inputs["From Min"].default_value = .12 * r; mr.inputs["From Max"].default_value = 1.02 * r; mr.inputs["To Max"].default_value = amount
    K(vm.outputs["Value"], mr.inputs["Value"]); K(mr.outputs[0], em.inputs[1]); em.inputs[0].default_value = (.80, .88, 1, 1); K(tr.outputs[0], add_.inputs[0]); K(em.outputs[0], add_.inputs[1]); K(add_.outputs[0], out.inputs[0]); return m


def ribbon(pts, half):
    """The outline of a line of a given half width: one closed contour."""
    p = np.array(pts); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; q = np.stack([-t[:, 1], t[:, 0]], 1) * half; return [tuple(v) for v in p + q] + [tuple(v) for v in (p - q)[::-1]]


def minimap():
    M = json.load(open(a.map)); R = 2.0; UP = M["unitsPerMetre"]; L = M["lapLength"]; path = np.array([(p["x"], -p["y"]) for p in M["path"]]); ps = np.array(M["pathS"]); room(0, .12, 13)
    you, rival = 2925., 3068.; xy = lambda s: np.array([np.interp(s, ps, path[:, 0]), np.interp(s, ps, path[:, 1])]); at = xy(you); d = xy(you + 12) - xy(you - 12); turn = math.pi / 2 - math.atan2(d[1], d[0])
    inner = R * .845; K = inner * 1.3 / (330 * UP); c, s = math.cos(turn), math.sin(turn); oy = -inner * .36; place = lambda q: (lambda v: np.stack([v[..., 0] * c - v[..., 1] * s, v[..., 0] * s + v[..., 1] * c + oy], -1))((np.asarray(q) - at) * K)
    amber, white, green, red = mat("amber", "#b87208", .4, 0, 1.7, "#ff9208"), mat("white", "#f5f5f5", .4, 0, 1.5, "#f2f6ff"), mat("pump", "#0f7a48", .35, 0, 1.5, "#0ee07c"), mat("rival", "#e0140c", .3, 0, 1.5, "#ff1208"); LEG = (amber, white)
    metal, black, face, bright = mat("case", "#5a616e", .40, 1.), mat("black", "#07090d", .75), mat("face", "#0c131f", .8), mat("polish", "#e6eaf0", .34, 1.)
    for q in (black, face):      # the dial is matt, so the only thing that shines on it is the glass over it
        bsdf(q).inputs["Specular IOR Level"].default_value = .12
    # The case: turned, a polished chamfer, a fluted edge.
    lathe("case", rounded([(0, -.62, 0), (R + .10, -.62, .05), (R + .20, -.50, .05), (R + .20, .02, .03), (R + .13, .12, .02), (R + .045, .16, .02), (R + .02, .10, 0), (R + .02, .0, 0), (0, .0, 0)]), metal, 220, "y")
    lathe("ring", rounded([(R + .125, .10, 0), (R + .19, .055, .012), (R + .205, .02, .0), (R + .205, -.02, 0), (R + .12, .0, 0)]), bright, 220, "y")
    V, F = [], []
    for i in range(150):      # flutes round the edge
        t = 2 * math.pi * i / 150; k = len(V)
        V += [((R + r) * math.cos(t + e * .0125), y, (R + r) * math.sin(t + e * .0125)) for y in (.06, .46) for e, r in ((-1, .19), (1, .19), (1, .232), (-1, .232))]; F += [tuple(k + j for j in f) for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7))]
    raw("flutes", V, F, metal)
    plate("face", [ring(0, 0, R + .01, 160)], .0, .02, face)
    # A faint grid of the city under the road, so the dial is a place and not a hole.
    grid = mat("grid", "#24344c", .6, 0, .16, "#3b7ec8")
    for i in range(-6, 7):
        for v in (0, 1):
            w = inner * .97; g = i * .29; h = math.sqrt(max(0, w * w - g * g)); 
            if h > .1:
                plate("grid", [rrect(g, 0, .012, 2 * h, .004) if v else rrect(0, g, 2 * h, .012, .004)], .021, .003, grid)
    fine = np.arange(you - 420, you + 640, 4.0); pt = place(np.stack([np.interp(fine, ps, path[:, 0]), np.interp(fine, ps, path[:, 1])], 1)); keep = np.hypot(pt[:, 0], pt[:, 1]) < inner + .03; edge = ps[M["legs"][0]["to"]]
    # Round the corners of the 18 m samples.
    for _ in range(3):
        pt[2:-2] = (pt[:-4] + pt[1:-3] * 2 + pt[2:-2] * 3 + pt[3:-1] * 2 + pt[4:]) / 9
    plate("bed", [ribbon(pt[keep], .165)], .02, .05, black, .012)
    for i, sel in enumerate((fine <= edge + 2, fine >= edge - 2)):
        q = pt[keep & sel]
        if len(q) > 4:
            plate("road", [ribbon(q, .112)], .05, .075, LEG[i], .012)
    plate("tar", [ribbon(pt[keep], .070)], .06, .085, mat("tar", "#20252e", .55), .006)
    dd = np.arange(fine[0], fine[-1], 26.0)
    for v in dd:
        q = pt[(fine >= v) & (fine <= v + 13) & keep]
        if len(q) > 2:
            plate("dash", [ribbon(q, .011)], .145, .006, LEG[0 if v < edge else 1])
    def ball(x, y, r, m, z, flat=.62):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=48, ring_count=24, location=(x, -z, y)); o = bpy.context.object; o.scale = (1, flat, 1); o.data.materials.append(m); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); return o
    rv = place(xy(rival)); plate("rs", [ring(rv[0], rv[1], .150)], .145, .03, black, .008); ball(rv[0], rv[1], .118, red, .17)
    q = .27; plate("carb", [[(0, oy + q * 1.24), (q * .95, oy - q * 1.02), (0, oy - q * .62), (-q * .95, oy - q * 1.02)]], .145, .05, black, .012); plate("car", [[(0, oy + q), (q * .72, oy - q * .78), (0, oy - q * .4), (-q * .72, oy - q * .78)]], .19, .10, mat("you", "#ffffff", .3, 0, 2.6), .022)
    # The rim: the whole lap, once round, clockwise from the top.
    mid = R * .9335; ang = lambda v: math.pi / 2 - v / L * 2 * math.pi
    lathe("lip", rounded([(inner, .0, 0), (inner, .16, .015), (inner + .05, .18, .015), (inner + .055, .05, 0), (R + .02, .05, 0), (R + .02, .0, 0)]), black, 220, "y")
    arc = lambda s0, s1, h: [((mid + h) * math.cos(ang(v)), (mid + h) * math.sin(ang(v))) for v in np.linspace(s0, s1, max(8, int((s1 - s0) / 40)))] + [((mid - h) * math.cos(ang(v)), (mid - h) * math.sin(ang(v))) for v in np.linspace(s1, s0, max(8, int((s1 - s0) / 40)))]
    dim = (mat("amberdim", "#6a4309", .5, 0, .30, "#f59e0b"), mat("whitedim", "#7d838e", .5, 0, .26, "#eef3ff"))
    for i, (s0, s1) in enumerate(((0, edge), (edge, L))):
        if you > s0:
            plate("lap", [arc(s0 + 14, min(s1, you), .052)], .05, .05, LEG[i], .008)
        if you < s1:
            plate("lapd", [arc(max(s0, you), s1 - 14, .052)], .05, .04, dim[i], .008)
    on = lambda v: (mid * math.cos(ang(v)), mid * math.sin(ang(v)))
    for k in M["markers"]:
        if k["kind"] == "station":
            ball(*on(k["s"]), .092, green, .12)
    plate("start", [rrect(0, mid, .042, .24, .01)], .05, .10, white, .008); plate("rr", [ring(*on(rival + 60), .118, 40)], .08, .03, black, .006); ball(*on(rival + 60), .094, red, .13); plate("yr", [ring(*on(you), .142, 40)], .08, .04, black, .006); ball(*on(you), .112, mat("youb", "#ffffff", .3, 0, 2.8), .145)
    # The glass, a little domed, and the pump chip on its foot.
    lathe("dome", [(R + .02 - 1e-3, .20)] + [((R + .02) * math.cos(t), .20 + .20 * math.sin(t)) for t in np.linspace(.03, math.pi / 2 - .02, 26)] + [(.002, .40)], lens_glass("domeglass", R), 200, "y", caps=False)
    y0 = -R - .02; plate("chipedge", [rrect(0, y0, 1.50, .46, .23)], .16, .16, green, .02); plate("chip", [rrect(0, y0, 1.43, .39, .195)], .17, .17, mat("chip", "#070b10", .3, .2, 0, None, 0, .6), .015); word("pump", "pump", .20, (.17, y0), mat("chiptext", "#ffffff", .4, 0, 1.4), .34, .012, v="mid")
    px, py = -.45, y0 - .115
    ico = [rrect(px, py + .115, .125, .23, .02), rrect(px, py + .165, .08, .07, .008)]; plate("pumpicon", ico, .34, .012, green); plate("hose", [[(px + .075, py + .03), (px + .115, py + .03), (px + .115, py + .155), (px + .075, py + .20), (px + .062, py + .187), (px + .094, py + .147), (px + .094, py + .05), (px + .075, py + .05)]], .34, .012, green); plate("base", [rrect(px, py, .17, .022, .005)], .34, .012, green)
    # Stand it up, leaning back.
    e = bpy.data.objects.new("lean", None); sc.collection.objects.link(e)
    for o in list(sc.objects):
        if o is not e and o.type == "MESH" and o.name.split(".")[0] not in ("floor", "wall"):
            o.parent = e
    e.rotation_euler = (math.radians(-21), 0, math.radians(-13)); e.location = (0, .4, 2.12)
    tubes([(-7.4, 4.8, .12, 9, "#ff8a10", 2.4), (-6.4, 4.4, .06, 7, "#ff9a1e", 1.8), (5.6, 4.8, .12, 9, "#0ab4ff", 2.4), (6.5, 4.4, .06, 7, "#19c4ff", 1.8)], 11)
    light((-5.4, -2.2, 5.2), (0, 0, 2.2), 420, .7, "#ffb45c", 5.4); light((5.6, -1.4, 4.6), (0, 0, 2.2), 480, .8, "#58cbff", 5.4); light((-1.4, -4.4, 8.4), (0, 0, 2.2), 420, 4.0, "#eaf2ff", .8); light((0, -13.5, 7.0), (0, 0, 2.1), 420, 7, "#dfe9ff", 2.4, False); plate("rest", [[(-.9, .03), (.9, .03), (.62, 1.5), (-.62, 1.5)]], -1.02, .10, metal, .03); light((0, 5.5, 6.5), (0, 0, 2.6), 420, 4.5, "#8fb4ff", .8, False)
    camera((1.0, -17.2, 3.9), (.0, 0, 2.08), 71, (0, -.3, 2.1), 1.5)


# ------------------------------------------------------------------ the race bar
def bar():
    room(0, .11, 13); H0 = .34; z = lambda v: H0 + v
    metal, glassy, bright = mat("housing", "#4a505c", .42, 1.), mat("panel", "#05070b", .12, 0, 0, None, 0, .6), mat("polish", "#dfe4ec", .34, 1.)
    green, red, amber, white, off = mat("green", "#0c7a45", .3, 0, 1.15, "#06d56a"), mat("red", "#b00f08", .3, 0, 1.5, "#ff1208"), mat("amber", "#c97508", .3, 0, 1.35, "#ff9208"), mat("white", "#ffffff", .3, 0, 1.5), mat("off", "#10151d", .2, .2, 0, None, 0, .7)
    skew = lambda x0, x1, y0, y1, l=0., r=0.: [(x0 + l, y1), (x1 + r, y1), (x1, y0), (x0, y0)]
    X, T = 4.75, 1.98
    plate("house", [[(-X, z(0)), (X, z(0)), (X + .10, z(.16)), (X - .16, z(T)), (-X + .16, z(T)), (-X - .10, z(.16))]], -.30, .46, metal, .035); plate("lip", [[(-X + .07, z(.07)), (X - .07, z(.07)), (X + .01, z(.17)), (X - .23, z(T - .07)), (-X + .23, z(T - .07)), (-X - .01, z(.17))]], .155, .022, bright, .008); plate("panel", [[(-X + .10, z(.10)), (X - .10, z(.10)), (X - .02, z(.18)), (X - .255, z(T - .10)), (-X + .255, z(T - .10)), (-X + .02, z(.18))]], .160, .026, glassy, .006)
    for x in (-3.1, 3.1):
        plate("foot", [[(x - .55, 0), (x + .55, 0), (x + .34, z(.03)), (x - .34, z(.03))]], -.24, .36, metal, .03)
    F = .186; b0, b1 = 1.02, 1.42
    # Both SP bars, ten blocks each, full at the badge and empty from the outside in.
    x0, x1, sl = .66, 4.36, .20; step = (x1 - x0) / 10
    for sgn, share, lit in ((-1, .78, green), (1, .41, red)):
        for i in range(10):
            p, q = x0 + step * i + .022, x0 + step * (i + 1) - .022; part = min(1, max(0, share * 10 - i)); sl0, sl1 = -.03 * (i / 10), -.03 * (i / 10) if i < 9 else -sl
            shape_ = lambda u, v, k: [(sgn * u, z(b1)), (sgn * (v + k), z(b1)), (sgn * v, z(b0)), (sgn * u, z(b0))]
            plate("cell", [shape_(p, q, sl1)], F, .035, off, .006)
            if part > .04:
                plate("lit", [shape_(p + .006, p + (q - p) * part - .006, sl1 if part == 1 else 0)], F + .006, .06, lit, .012)
        word("SP", "SP", .125, (sgn * (x0 + step * .5), z((b0 + b1) / 2)), white, F + .064, .008, v="mid")
    word("you", "YOU", .20, (-4.22, z(1.55)), white, F, .02, "start"); word("anta", "anta", .20, (-3.60, z(1.55)), white, F, .02, "start", cap=74.)
    word("Abu", "Abu", .20, (4.22, z(1.55)), mat("ink", "#ffd9d4", .3, 0, 1.3), F, .02, "end"); word("abu", "abu", .20, (2.86, z(1.55)), mat("ink", "#ffd9d4", .3, 0, 1.3), F, .02, "end", cap=74.)
    # The place: an amber plate standing proud of the bar.
    tz = lambda g: [(-.60 + g + .13, z(1.86 - g)), (.60 - g - .13, z(1.86 - g)), (.62 - g, z(.92 + g)), (-.62 + g, z(.92 + g))]
    plate("placeb", [tz(-.045)], .16, .15, bright, .02); plate("place", [tz(0)], .20, .15, amber, .02); ink = mat("place-ink", "#160c00", .35); word("one", "1", .66, (-.13, z(1.07)), ink, .352, .02); word("st", "ST", .25, (.19, z(1.07)), ink, .352, .02)
    # The road: how far is done, both cars, the flag.
    r0, r1, zr = -2.55, 2.62, z(.52); done = .36; rail = lambda u, v, h, e=.0: [rrect((u + v) / 2, zr, v - u, h, h / 2)]
    plate("slot", rail(r0 - .05, r1 + .05, .17), F - .004, .02, off, .004); plate("rest", rail(r0, r1, .085), F + .006, .02, mat("rest", "#9aa3b2", .4, 0, .42, "#dfe8ff"), .004); plate("done", rail(r0, r0 + (r1 - r0) * done, .085), F + .010, .028, amber, .006)
    def chev(x, m, k=1.0):
        w, h = .30 * k, .26 * k; p = [(x - w / 2, zr - h / 2), (x + w * .12, zr - h / 2), (x + w / 2, zr), (x + w * .12, zr + h / 2), (x - w / 2, zr + h / 2), (x - w * .24, zr)]; g = [(x + (u - x) * 1.28, zr + (v - zr) * 1.32) for u, v in p]
        plate("chevb", [g], F + .02, .03, mat("chevback", "#05070b", .4), .004); plate("chev", [p], F + .04, .055, m, .012)
    chev(r0 + (r1 - r0) * done, white); chev(r0 + (r1 - r0) * (done - .085), red)
    c = .085
    for i in range(4):
        for j in range(4):
            plate("flag", [rrect(r1 + .10 + (i + .5) * c, zr + (j - 1.5) * c, c, c, .002)], F + .01, .035, white if (i + j) % 2 == 0 else off)
    word("gap", "gap", .205, (r0 - .22, zr), mat("gapink", "#2fbf7d", .3, 0, 1.4, "#2df293"), F, .02, "end", v="mid"); word("left", "left", .205, (r1 + .62, zr), white, F, .02, "start", v="mid")
    tubes([(-5.6, 4.8, .12, 6, "#ff8a10", 2.4), (-4.7, 4.6, .06, 5, "#ff9a1e", 1.8), (11.0, 4.8, .12, 6, "#0ab4ff", 2.4), (12.0, 4.6, .06, 5, "#19c4ff", 1.8)], 11)
    light((-6.6, -2.4, 4.6), (-1.5, 0, 1.2), 420, .6, "#ffb45c", 5.0); light((6.8, -1.6, 4.4), (1.5, 0, 1.2), 460, .7, "#58cbff", 5.0); light((0, -3.0, 6.8), (0, 0, 1.3), 620, 10, "#eaf2ff", .8); light((0, -10.5, 6.6), (0, 0, 1.2), 420, 12, "#dfe9ff", 2.2, False); light((-2.6, 2.2, 3.6), (-2.6, 12, 3.0), 260, 5, "#ff9a1e", .5, False); light((2.6, 2.2, 3.6), (2.6, 12, 3.0), 260, 5, "#19c4ff", .5, False); light((0, 5.0, 5.5), (0, 0, 1.6), 460, 9, "#8fb4ff", .7, False)
    camera((-3.4, -11.4, 2.35), (-.34, 0, 1.10), 39.5, (0, -.2, 1.3), 4.0)


# ------------------------------------------------------------------ the number plates
def plates():
    """The game's own plate (src/game/cars.ts, plateTexture: 512 x 128 px over 0.52 m) pressed in aluminium. One unit is 0.1 m."""
    room(0, .12, 16); U = 5.2 / 512; Q = lambda x, y: ((x - 256) * U, (64 - y) * U)
    alu, steel, inkm, blue, pale = mat("alu", "#c9ced6", .3, 1.), mat("steel", "#e8ebef", .42, 1.), mat("inkm", "#14171c", .28, 0, 0, None, 0, .5), mat("band", "#123a6b", .3, 0, 0, None, 0, .6), mat("pale", "#f4f6fa", .35, 0, .12)
    # Reflective sheeting: glass beads under a clear skin, so it sparkles as it turns to the light.
    sheet = mat("sheet", "#f3f4f1", .34, 0, .05, None, 0, .55); n = sheet.node_tree; b = bsdf(sheet); tc = n.nodes.new("ShaderNodeTexCoord"); vo = n.nodes.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 95; n.links.new(tc.outputs["Object"], vo.inputs["Vector"]); nm = n.nodes.new("ShaderNodeBump"); nm.inputs["Strength"].default_value = .16; nm.inputs["Distance"].default_value = .004; n.links.new(vo.outputs["Distance"], nm.inputs["Height"]); n.links.new(nm.outputs[0], b.inputs["Normal"]); b.inputs["Metallic"].default_value = .22
    carbon = weave()

    def one(reg, k, at, lean, yaw):
        o0 = set(sc.objects); w, h = 5.2, 1.3
        plate("frame", [rrect(0, 0, w + .22, h + .22, .10), rrect(0, 0, w - .02, h - .02, .05)], -.07, .15, carbon, .018); plate("back", [rrect(0, 0, w + .10, h + .10, .06)], -.07, .04, inkm)
        plate("alu", [rrect(0, 0, w, h, .06)], -.03, .045, alu, .008); plate("sheet", [rrect(0, 0, w - .05, h - .05, .045)], .015, .006, sheet)
        plate("rim", [rrect(0, 0, w - .035, h - .035, .05), rrect(0, 0, w - .13, h - .13, .035)], .018, .032, inkm, .010); plate("rim2", [rrect(0, 0, w - .145, h - .145, .03), rrect(0, 0, w - .185, h - .185, .02)], .018, .016, alu, .005)
        bw = round(512 * .24); x0, y0 = Q(9 + bw / 2, 64); plate("band", [rrect(x0 + .035, y0, bw * U - .07, h - .24, .03)], .020, .010, blue, .003)
        word("layl", "layl", 20.4 * U, Q(9 + bw / 2 + 2, 56), pale, .030, .014, cap=60.); word("night", "NIGHT", 20 * .7 * U, Q(9 + bw / 2 + 2, 88), pale, .030, .012)
        # The digits the game's size and place: 82 px, right-aligned 20 px in, a baseline 28 px under the middle.
        q = word("reg", "n:" + reg, 82 * .7 * U, Q(512 - 26, 64 + 28), inkm, .020, .052, "end").modifiers.new("b", "BEVEL"); q.width = .009; q.segments = 2; q.limit_method = "ANGLE"; q.angle_limit = math.radians(50)
        for sx in (-1, 1):
            x, z = (Q(9 + bw + 13, 24) if sx < 0 else Q(512 - 26, 24)); lathe("screw", rounded([(0, .02, 0), (.062, .02, 0), (.062, .046, .014), (.036, .052, 0), (.034, .036, 0), (0, .036, 0)]), steel, 40, "y", (x, 0, z))
        e = bpy.data.objects.new("e", None); sc.collection.objects.link(e)
        for o in set(sc.objects) - o0 - {e}:
            o.parent = e
        e.scale = (k, k, k); e.rotation_euler = (math.radians(-lean), 0, math.radians(yaw)); e.location = at

    regs = TEXT["plates"]; one(regs[0], 1.86, (.15, -3.8, 1.46), 12, -5)
    step = mat("step", "#0d0f14", .2, 0, 0, None, 0, .5); amb, cy_ = mat("la", "#ff9a1e", .4, 0, 3.2), mat("lc", "#19c4ff", .4, 0, 3.2); k = .80; gap = 4.58
    for r, (y, z) in enumerate(((.6, 2.20), (3.4, 3.85))):
        raw("step", [(x, yy, zz) for x in (-10.6, 10.6) for yy in (y - .55, y + 3.2) for zz in (0, z)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3)], step)
        raw("edge", [(x, y - .56, z - .07 + v) for x in (-10.6, 10.6) for v in (0, .025)], [(0, 2, 3, 1)], amb if r == 0 else cy_)
        for i in range(4):
            x = (i - 1.5) * gap + (.0 if r == 0 else .0); one(regs[1 + r * 4 + i], k, (x, y - .05 + abs(i - 1.5) * -.10, z + .62), 11, (i - 1.5) * -5.5)
    tubes([(-11.8, 8.2, .14, 7, "#ff8a10", 2.4), (-10.7, 7.9, .07, 6, "#ff9a1e", 1.8), (12.6, 8.2, .14, 7, "#0ab4ff", 2.4), (13.7, 7.9, .07, 6, "#19c4ff", 1.8)], 14)
    light((-10.5, -6.5, 7.5), (-1, 0, 3), 1500, 2.2, "#ffc27a", 7); light((10.5, -6.0, 7.5), (1, 0, 3), 1600, 2.2, "#8fdcff", 7); light((0, -9.0, 12.5), (0, 0, 2.8), 1700, 13, "#eef3ff", 1.8); light((0, -14, 2.2), (0, 0, 2.4), 260, 9, "#ffffff", 1.2, False); light((0, 9.0, 11), (0, 2, 4), 900, 12, "#8fb4ff", 1.0, False)
    camera((-1.3, -31.5, 6.6), (0, 0, 2.55), 60, (0, -3.0, 2.0), 4.0)


# ------------------------------------------------------------------ the gauges
def gauges():
    """The whole set on one carbon panel: the rev counter in the middle, thirteen round pods about it. The dials are drawn
    from the game's own (RaceClient.tsx, RevCounter); --gauges is every shape of them flattened, on a 100-unit dial centred on 0."""
    D = json.load(open(a.gauges)); items, col = D["items"], D["colors"]; room(-3.6, .12, 15); carbon = weave(); face = mat("dish", "#10161f", .6); case, bright, dark = mat("case", "#5a616e", .40, 1.), mat("polish", "#e6eaf0", .30, 1.), mat("dark", "#06080b", .5)
    glow = {"sweep": 1.9, "red": 1.5, "led_g": 2.4, "led_a": 2.4, "led_r": 2.6, "fuelfill": 1.9, "dot": 2.0, "needle": 1.5, "speed": 1.5, "gear": 1.6, "value": 1.2, "num": 1.05, "tick": .95, "tickred": 1.3, "numred": 1.3, "unit": .7, "label": 1.1, "ar": .95, "bigred": 1.9, "lapval": 1.4, "good": 1.7, "white2": 1.4, "youdot": 2.0, "trail": .8, "grid": .25}
    fix = {"needle": "#ff2a18", "red": "#ee1408", "led_r": "#ff1c10", "dot": "#ff2a18", "sweep": "#ff9d12", "fuelfill": "#18dd82"}; ms = {}
    def m_of(k):
        if k not in ms:
            c = fix.get(k, col[k] if col[k].startswith("#") else "#c4c9d2"); ms[k] = bright if k == "hub" else dark if k in ("hub2", "cap", "gearbox", "cut", "ringfuel") else mat(k, "#%02x%02x%02x" % tuple(int(int(c[i:i + 2], 16) * .5) for i in (1, 3, 5)) if k in glow else c, .4, 0, glow.get(k, 0.), c)
        return ms[k]
    # Height off the face and thickness, in dial units: the needle flies over the figures, the cap over the needle.
    H = {"ring": (.1, .5), "ringfuel": (3.2, .6), "fuelfill": (3.4, 1.1), "cut": (3.5, 1.3), "sweep": (.2, 1.0), "red": (.2, 1.0), "white2": (.2, 1.0), "tick": (.5, 1.0), "tickred": (.5, 1.0), "num": (.2, .9), "numred": (.2, .9), "needle": (3.6, 1.0), "hub": (3.2, 3.0), "hub2": (6.2, .3), "cap": (3.0, 2.6), "speed": (5.7, .5), "gearbox": (5.6, .3), "gear": (5.9, .4), "grid": (.1, .25), "trail": (.4, .5), "dot": (.8, 1.8), "youdot": (.8, 1.8)}
    def gauge(key, x, z, R):
        u = R / 47.0; o0 = set(sc.objects); by = {}
        for k, c in items[key]:
            by.setdefault(k, []).extend(c)
        lathe("body", [(r * u, h * u) for r, h in rounded([(0, -14, 0), (46, -14, 1), (47.4, -11, 1), (47.4, 4, 1.4), (45.6, 6.6, 1), (43.6, 6.2, .8), (43.0, .0, 0), (0, .0, 0)])], case, 160, "y")
        lathe("trim", [(r * u, h * u) for r, h in rounded([(47.3, 2.4, 0), (47.8, 2.6, .2), (47.8, 4.4, .6), (45.7, 7.0, .5), (44.6, 7.0, .3), (45.2, 5.6, 0)])], bright, 160, "y")
        plate("dish", [ring(0, 0, 43.4 * u, 120)], 0, .02 * u, face)
        for k, c in by.items():
            base = (5.7, .4) if key == "rpm" and k == "unit" and False else H.get(k, (.2, .7)); d, t = base; c2 = c
            if key == "rpm" and k == "unit":      # the two units on the cap ride higher than the one on the face
                up = [q for q in c if min(v[1] for v in q) > -20]; c2 = [q for q in c if min(v[1] for v in q) <= -20]; plate("unit", up, 5.7 * u, .4 * u, m_of(k), scale=u)
            if k.startswith("led_"):
                d, t = (3.4, 1.6) if key == "rpm" else (.4, 1.5)
            if c2:
                plate(k, c2, d * u, t * u, m_of(k), scale=u)
        lathe("glass", [(43.4 * math.cos(t) * u, (6.4 + 4.2 * math.sin(t)) * u) for t in np.linspace(.03, math.pi / 2 - .02, 20)], lens_glass("gaugeglass", 43.4 * u), 140, "y", caps=False)
        e = bpy.data.objects.new("e", None); sc.collection.objects.link(e)
        for o in set(sc.objects) - o0 - {e}:
            o.parent = e
        e.location = (x, -.30, z); e.parent = lean; return e
    lean = bpy.data.objects.new("lean", None); sc.collection.objects.link(lean); W, Hh = 11.5, 6.0
    p = [plate("panel", [rrect(0, 0, W, Hh, .55, 14)], -.12, .24, carbon, .03), plate("edge", [rrect(0, 0, W + .16, Hh + .16, .62, 14), rrect(0, 0, W, Hh, .55, 14)], -.14, .30, case, .02)]
    p += [plate("line", [rrect(0, -Hh / 2 - .10, W - 1.6, .035, .015)], .02, .05, mat("la", "#ff9a1e", .4, 0, 3.0)), plate("line", [rrect(0, Hh / 2 + .10, W - 1.6, .035, .015)], .02, .05, mat("lc", "#19c4ff", .4, 0, 3.0))]
    sm = mat("screw", "#cfd4db", .22, 1.); p += [lathe("screw", rounded([(0, .1, 0), (.10, .1, 0), (.10, .16, .02), (.055, .17, 0), (.05, .13, 0), (0, .13, 0)]), sm, 40, "y", (sx * (W / 2 - .3), 0, sz * (Hh / 2 - .3))) for sx in (-1, 1) for sz in (-1, 1)]
    for o in p:
        o.parent = lean
    gauge("rpm", 0, .62, 2.02); gauge("lap", 0, -2.12, .72)
    for k, (x, z) in zip(("speed", "boost", "water", "fuel", "nos", "oilp", "gear", "brakes", "battery", "gforce", "tyres", "oilt"), [(sx * c, z) for sx, cs in ((-1, (3.02, 4.72)), (1, (3.02, 4.72))) for c in cs for z in (1.92, .0, -1.92)]):
        gauge(k, x, z, .81)
    lean.rotation_euler = (math.radians(-9), 0, math.radians(-7)); lean.location = (0, 0, -.18)
    tubes([(-8.6, 3.2, .12, 8, "#ff8a10", 2.4), (-7.6, 3.0, .06, 7, "#ff9a1e", 1.8), (9.4, 3.2, .12, 8, "#0ab4ff", 2.4), (10.4, 3.0, .06, 7, "#19c4ff", 1.8)], 12)
    light((-7.5, -4.4, 5.2), (-1, 0, 0), 620, 1.0, "#ffc27a", 5.5); light((7.8, -4.0, 4.8), (1, 0, 0), 680, 1.0, "#8fdcff", 5.5); light((0, -5.0, 8.4), (0, 0, .3), 700, 10, "#eef3ff", .9); light((0, -15, 6.5), (0, 0, 0), 520, 11, "#dfe9ff", 2.4, False); light((0, 6.0, 7), (0, 1, 1), 600, 9, "#8fb4ff", .8, False)
    camera((-1.9, -19.5, 1.5), (.0, 0, -.10), 55, (0, -.5, .3), 2.4)


# ------------------------------------------------------------------ the shared finish
def shoot():
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == "BACKGROUND"); bg.inputs[0].default_value = (*lin("#0c1322"), 1); bg.inputs[1].default_value = .35
    r = sc.render; r.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = a.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; cy.adaptive_min_samples = 10; cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"
    cy.max_bounces = 6; cy.diffuse_bounces = 2; cy.glossy_bounces = 4; cy.transmission_bounces = 6; cy.transparent_max_bounces = 8; cy.volume_bounces = 0; cy.sample_clamp_indirect = 6; cy.volume_step_rate = 2.5; cy.volume_max_steps = 96; cy.caustics_refractive = False; cy.caustics_reflective = False
    sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.exposure = .25; r.resolution_x, r.resolution_y = a.width, a.height; r.image_settings.file_format = "PNG"
    raw_ = os.path.abspath(a.out) + ".raw.png"; r.filepath = raw_; t0 = time.time(); bpy.ops.render.render(write_still=True)
    # The lens: what is over white spills a little, by its own colour. Then a light vignette.
    from PIL import Image, ImageFilter
    im = Image.open(raw_).convert("RGB"); x = np.asarray(im).astype(np.float32) / 255; hot = np.clip(x.max(2, keepdims=True) - .72, 0, 1) / .28 * x; k = a.width / 2560; add_ = np.zeros_like(x)
    for rad, g in ((6, .30), (22, .22), (70, .16)):
        add_ += np.asarray(Image.fromarray((np.clip(hot, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad * k))).astype(np.float32) / 255 * g
    x = 1 - (1 - x) * (1 - np.clip(add_, 0, 1)); yy, xx = np.mgrid[0:a.height, 0:a.width]; d = np.hypot((xx / a.width - .5) * 1.1, (yy / a.height - .5)) / .74; x *= (1 - .22 * np.clip(d, 0, 1) ** 2.4)[..., None]; x += (rnd.random(x.shape[:2])[..., None] - .5) / 255 * 1.6
    Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)).save(a.out); os.remove(raw_)
    print(f"[hud] {a.object} {a.width}x{a.height} at {a.samples} in {time.time() - t0:.0f} s -> {a.out}", flush=True)


{"nos": nos, "minimap": minimap, "bar": bar, "plates": plates, "gauges": gauges}[a.object]()
shoot()
