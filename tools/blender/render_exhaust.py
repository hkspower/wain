"""The five exhausts the shop sells, together, rendered in Blender.

    python3.13 tools/blender/render_exhaust.py --fonts <folder> [--out DIR] [--preview]

Each is a whole rear section built from what its description in src/game/mods.ts says: a sport can with two
round tips, a can with two square ones, a straight pipe with no silencer at all, a split pair of tubes with
four tips two a side, and in front the titanium one with four burnt-blue tips. The tips, the cans and the
heat colours are render_mods.py's, so these and the shop's small pictures are the same parts; the bends,
flanges, hangers and weld beads are added here.
"""
import argparse, importlib, math, os, sys
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--fonts", default="")
ap.add_argument("--out", default="press/renders/exhaust")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=128)
ap.add_argument("--exposure", type=float, default=0.25)
ap.add_argument("--preview", action="store_true", help="960x540 at 40 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 960, 540, 40
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); os.makedirs(args.out, exist_ok=True)
sys.argv = [sys.argv[0], "--out", args.out, "--fonts", args.fonts]
K = importlib.import_module("render_mods")
bpy.ops.wm.read_factory_settings(use_empty=True); K.MATS.clear(); K.MADE.clear()
sc = K.sc = bpy.context.scene        # render_mods links what it builds into this

def brushed(name, color, rough, along=(1.0, 26.0, 1.0)):
    """Metal with a grain: long fine scratches in one direction, which is what stops steel looking like plastic."""
    if name in K.MATS: return K.MATS[name]
    m, nt, b = K.node_mat(name); b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Metallic"].default_value = 1.0
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = along
    no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 5.0; no.inputs["Detail"].default_value = 6.0
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value, mr.inputs[4].default_value = rough * 0.75, rough * 1.35
    bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.10; bp.inputs["Distance"].default_value = 0.01
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], no.inputs["Vector"]); nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"]); nt.links.new(no.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
    K.MATS[name] = m; return m
CAN = lambda: brushed("can-steel", (.56, .56, .58), .25, (26.0, 1.0, 26.0))
PIPE = lambda: brushed("pipe-steel", (.60, .60, .62), .19, (1.0, 1.0, 1.0))
TI = lambda: brushed("titanium", (.50, .47, .44), .22, (26.0, 1.0, 26.0))
def ti_heat():
    """Titanium with its colours: straw, violet, blue in slow bands down its length."""
    if "ti-heat" in K.MATS: return K.MATS["ti-heat"]
    m, nt, b = K.node_mat("ti-heat"); tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 1.1
    a = nt.nodes.new("ShaderNodeMath"); a.operation = "MULTIPLY_ADD"; a.inputs[1].default_value = 0.42; cr = nt.nodes.new("ShaderNodeValToRGB")
    e = cr.color_ramp.elements; e[0].position, e[0].color = 0.0, (.16, .30, .74, 1); e[1].position, e[1].color = 1.0, (.56, .53, .49, 1)
    for p, c in ((.13, (.24, .16, .66)), (.27, (.60, .20, .42)), (.43, (.86, .50, .16)), (.66, (.80, .66, .42))):
        x = e.new(p); x.color = (*c, 1)
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value = -1.7, 3.0; ge = nt.nodes.new("ShaderNodeNewGeometry"); no.inputs["Scale"].default_value = 0.7
    nt.links.new(ge.outputs["Position"], sp.inputs[0]); nt.links.new(ge.outputs["Position"], no.inputs["Vector"]); nt.links.new(sp.outputs["Y"], mr.inputs[0]); nt.links.new(no.outputs[0], a.inputs[0]); nt.links.new(mr.outputs[0], a.inputs[2])
    su = nt.nodes.new("ShaderNodeMath"); su.operation = "SUBTRACT"; su.inputs[1].default_value = 0.21; nt.links.new(a.outputs[0], su.inputs[0]); nt.links.new(su.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value = 1.0; b.inputs["Roughness"].default_value = .18; K.MATS["ti-heat"] = m; return m

def tip_heat():
    """A tip that has been hot at its mouth: bare metal at the root, then straw, violet and blue."""
    if "tip-heat" in K.MATS: return K.MATS["tip-heat"]
    m, nt, b = K.node_mat("tip-heat"); tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value = .15, 1.75; cr = nt.nodes.new("ShaderNodeValToRGB")
    e = cr.color_ramp.elements; e[0].position, e[0].color = 0.0, (.60, .57, .52, 1); e[1].position, e[1].color = 1.0, (.22, .42, .84, 1)
    for p, c in ((.22, (.86, .62, .28)), (.40, (.84, .40, .20)), (.56, (.52, .16, .48)), (.76, (.15, .16, .70))):
        x = e.new(p); x.color = (*c, 1)
    nt.links.new(tc.outputs["Object"], sp.inputs[0]); nt.links.new(sp.outputs["Z"], mr.inputs[0]); nt.links.new(mr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs["Base Color"]); b.inputs["Metallic"].default_value = 1.0; b.inputs["Roughness"].default_value = .16; K.MATS["tip-heat"] = m; return m
def square_tip(r, h, m):
    """Folded from sheet: four walls you can see the thickness of, and dark inside."""
    w, t, g = r * 1.18, r * .90, .075; soot = K.mat("soot", (.010, .009, .009), .4, .7)
    for s in (-1, 1): K.box(g, 2 * t, h, m, (s * (w - g / 2), 0, h / 2), .03); K.box(2 * w, g, h, m, (0, s * (t - g / 2), h / 2), .03)
    for s in (-1, 1): K.box(.02, 2 * t - 2 * g, h - .12, soot, (s * (w - g - .01), 0, h / 2 - .06), 0); K.box(2 * w - 2 * g, .02, h - .12, soot, (0, s * (t - g - .01), h / 2 - .06), 0)
    K.box(2 * w - .06, 2 * t - .06, .06, soot, (0, 0, h * .18), 0)

Z = 1.35
def bend(points, n=9):
    """A path with round corners, as a mandrel bender leaves them: the inside of the bend is not crushed."""
    P = [Vector(p) for p in points]; out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        r = min((b - a).length, (c - b).length) * 0.46; u, v = b + (a - b).normalized() * r, b + (c - b).normalized() * r
        out += [(1 - t) ** 2 * u + 2 * t * (1 - t) * b + t * t * v for t in (i / n for i in range(n + 1))]
    return out + [P[-1]]
def pipe(points, r, m, cuts=False):
    path = bend(points); K.tube([tuple(p) for p in path], r, m, smooth=False, res=20)
    if cuts:                    # pie cuts: the bend is welded up from slices, a bead at each
        for i in range(1, len(path) - 1, 2):
            d = (path[i + 1] - path[i - 1]).normalized(); q = d.to_track_quat("Z", "Y").to_matrix().to_4x4(); o = K.ring(r * .995, r + .035, .055, K.burnt("bead", 0, -1, 1), (0, 0, 0), "z", .012, 48)
            o.matrix_world = Matrix.Translation(path[i]) @ q
    return path
def flange(at, axis="y", r=.62):
    K.ring(r * .55, r, .16, PIPE(), at, axis, .03, 72); K.bolt_circle(r * .78, 3, .1, axis, (at[0], at[1] - .08, at[2]), .085)
def hanger(at, up=.95):
    x, y, z = at; K.tube([(x, y, z), (x, y, z + up * .55), (x + .05, y + .12, z + up * .8), (x + .32, y + .16, z + up * .86)], .07, K.steel(), smooth=True)
    K.box(.5, .42, .74, K.mat("hanger-rubber", (.02, .02, .022), 0, .6), (x + .34, y + .16, z + up * 1.08), .14)
def bead(r, y, z=Z, x=0.0):
    K.ring(r * .98, r + .03, .06, K.burnt("bead", 0, -1, 1), (x, y, z), "y", .012, 72)
def tips(xs, r, h, m, square=False, y=-1.7, z=Z):
    for x in xs:
        K.group(*((square_tip, r, h, m) if square else (K.tip, r, h, m, False)), at=(x, y, z), rot=(math.pi / 2, 0, 0)); K.tube([(x, y + .9, z), (x, y - .2, z)], r * .74, PIPE(), smooth=False, res=16)
def can(L, m, a, b, at):
    K.group(K.muffler, L, m, a, b, at=at)
    for y in (.05, L - .05): K.ring(a * .985, a * 1.012, .06, K.steel(), (0, 0, 0), "y", .015, 90).matrix_world = Matrix.Translation((at[0], at[1] + y, at[2])) @ Matrix.Diagonal((1, 1, b / a, 1)) @ K.AX["y"]

def sport():
    can(2.5, CAN(), 1.5, .78, (0, -.6, Z)); tips((-.62, .62), .44, 1.35, K.bright())
    pipe([(0, 1.85, Z), (0, 3.0, Z), (.95, 3.9, Z + .15), (.95, 5.4, Z + .15)], .36, PIPE()); bead(.36, 1.94); flange((.95, 5.1, Z + .15)); hanger((-1.15, 1.6, Z + .45)); hanger((1.05, .1, Z + .6))
def square():
    can(2.5, brushed("can-dark", (.20, .20, .215), .27, (26.0, 1.0, 26.0)), 1.5, .8, (0, -.6, Z)); tips((-.78, .78), .5, 1.45, K.bright(), True)
    pipe([(0, 1.85, Z), (0, 3.0, Z), (-.95, 3.9, Z + .15), (-.95, 5.4, Z + .15)], .36, PIPE()); bead(.36, 1.94); flange((-.95, 5.1, Z + .15)); hanger((1.15, 1.6, Z + .45)); hanger((-1.0, .1, Z + .62))
def race():
    pipe([(0, -.6, Z), (0, 2.6, Z), (-.9, 3.9, Z + .2), (-.9, 5.6, Z + .2)], .50, PIPE(), True); tips((0,), .92, 2.2, K.burnt("racetip", 2, .2, 2.2), y=-.5)
    K.ring(.5, .66, .2, K.steel(), (0, 1.2, Z), "y"); K.box(.24, .3, .3, K.steel(), (0, 1.2, Z + .74), .04); flange((-.9, 5.3, Z + .2), r=.8); hanger((.3, 1.9, Z + .45))
def twin():
    for s in (-1, 1):
        can(2.0, CAN(), .82, .72, (s * 1.35, -.3, Z)); tips((s * 1.35 - .42, s * 1.35 + .42), .36, 1.35, K.bright(), y=-1.35)
        pipe([(s * 1.35, 1.65, Z), (s * 1.35, 2.5, Z), (s * .32, 3.7, Z + .1), (s * .06, 4.6, Z + .1)], .30, PIPE()); bead(.30, 1.76, Z, s * 1.35); hanger((s * 1.75, 1.2, Z + .4))
    K.lathe([(.30, 0), (.52, .15), (.5, .5), (.40, .9), (.40, 1.2)], PIPE(), (0, 4.4, Z + .1), "y", 64); flange((0, 5.6, Z + .1))
def ti():
    can(2.7, ti_heat(), 1.75, .86, (0, -.6, Z))
    for x in (-1.32, -.48, .48, 1.32): tips((x,), .40, 1.75, tip_heat(), y=-1.75)
    for y in (.5, 1.35): K.ring(1.74, 1.79, .22, TI(), (0, 0, 0), "y", .03, 110).matrix_world = Matrix.Translation((0, y - .1, Z)) @ Matrix.Diagonal((1, 1, .86 / 1.75, 1)) @ K.AX["y"]
    for s in (-1, 1):
        pipe([(s * .75, 2.05, Z), (s * .75, 3.1, Z), (s * .28, 4.1, Z + .1), (s * .28, 5.2, Z + .1)], .34, ti_heat(), True); bead(.34, 2.14, Z, s * .75)
    flange((-.28, 5.1, Z + .1), r=.55); flange((.28, 5.1, Z + .1), r=.55); hanger((-1.35, 1.75, Z + .5)); hanger((1.3, .15, Z + .66))

for fn, x, y, turn, size in ((sport, -7.4, 3.4, -24, 1.0), (race, -3.9, 6.9, -9, 1.0), (twin, 4.2, 6.9, 9, 1.0), (square, 7.6, 3.4, 24, 1.0), (ti, 0.0, -0.6, -7, 1.18)):
    K.group(fn, at=(x, y, 0), rot=(0, 0, math.radians(turn)), scale=size)
# low cradles, so nothing hovers
for x, y, t, w in ((-7.4, 3.4, -24, 2.3), (4.2, 6.9, 9, 3.9), (7.6, 3.4, 24, 2.3), (0, -.6, -7, 3.2), (-3.9, 6.9, -9, 1.0)):
    a = math.radians(t)
    for d in (.1, 1.5):
        h = .52 if w > 1.2 else .82
        K.box(w, .22, h, K.mat("cradle", (.018, .019, .022), 0, .35), (x - math.sin(a) * d, y + math.cos(a) * d, h / 2), .05, (0, 0, a))

floor, nt, b = K.node_mat("hero-floor"); b.inputs["Base Color"].default_value = (.011, .012, .015, 1)
no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = .16; no.inputs["Detail"].default_value = 7.0; mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = .35, .65, .14, .27
tc = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Object"], no.inputs["Vector"]); nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 60, 0)); bpy.context.active_object.data.materials.append(floor)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 52, 30)); q = bpy.context.active_object; q.scale = (320, 120, 1); q.rotation_euler = (math.pi / 2, 0, 0); q.data.materials.append(K.mat("hero-wall", (.010, .013, .020), 0, .7)); q.visible_glossy = False      # metal would mirror it as a black sky
def panel(name, at, target, sx, sy, radiance, color):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = sx, sy; d.energy = radiance * math.pi * sx * sy; d.color = color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
panel("key", (-26, -30, 26), (0, 2, 1), 26, 14, 13.0, (1.0, .95, .88))
panel("top", (0, 5, 26), (0, 4, 1), 54, 12, 8.0, (.90, .95, 1.0))
panel("fill", (30, -22, 10), (0, 3, 1), 9, 18, 7.0, (.70, .84, 1.0))
panel("rimL", (-32, 24, 9), (0, 5, 1), 5, 18, 34.0, (1.0, .60, .26))
panel("rimR", (32, 24, 9), (0, 5, 1), 5, 18, 28.0, (.34, .66, 1.0))
panel("low", (0, -34, 2), (0, 2, 1), 44, 4, 5.0, (.85, .92, 1.0))
panel("wash", (0, 42, 5), (0, 52, 13), 60, 3, 4.0, (.30, .45, .85))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.012, .016, .026, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .7

# What metal and rubber see where no softbox is: a dim room, lighter overhead. The camera still sees the dark.
nt = w.node_tree; bgd = nt.nodes["Background"]; rm = nt.nodes.new("ShaderNodeBackground"); lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); gm = nt.nodes.new("ShaderNodeNewGeometry"); sz = nt.nodes.new("ShaderNodeSeparateXYZ"); gr = nt.nodes.new("ShaderNodeMapRange")
gr.inputs[1].default_value, gr.inputs[2].default_value, gr.inputs[3].default_value, gr.inputs[4].default_value = -0.25, 0.9, 0.02, 0.42; rm.inputs[0].default_value = (0.86, 0.92, 1.0, 1)
nt.links.new(gm.outputs["Position"], sz.inputs[0]); nt.links.new(sz.outputs["Z"], gr.inputs[0]); nt.links.new(gr.outputs[0], rm.inputs[1]); nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(rm.outputs[0], mx.inputs[1]); nt.links.new(bgd.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["World Output"].inputs["Surface"])
cd = bpy.data.cameras.new("Cam"); cd.lens = 71.0; cd.sensor_width = 36.0; cd.clip_end = 2000; cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -37.0, 20.5); cam.rotation_euler = (Vector((0, 3.3, 1.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.max_bounces = 8; cy.sample_clamp_indirect = 8.0; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
path = os.path.abspath(os.path.join(args.out, "exhaust.png")); sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[exhaust] ->", path)
