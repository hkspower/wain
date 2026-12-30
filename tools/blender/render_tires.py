"""The four tyres the shop sells, side by side, rendered in Blender.

    python3.13 tools/blender/render_tires.py --fonts <folder with barlowx.ttf> [--out DIR] [--preview]

Sport, race, slick and drift (src/game/mods.ts, cat "tires"), each with its own tread and each wearing
one of the sidewall packages the shop sells: raised white letters, moulded letters, and amber ones. The
tyre and the letters are built by render_mods.py, so the shop's small pictures and this one are the same
tyres; the lettering is the game's own (src/game/cars.ts), no maker's name.
"""
import argparse, importlib, math, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--fonts", required=True)
ap.add_argument("--out", default="press/renders/tires")
ap.add_argument("--width", type=int, default=2560)
ap.add_argument("--height", type=int, default=1440)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--exposure", type=float, default=0.0)
ap.add_argument("--preview", action="store_true", help="960x540 at 40 samples")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
if args.preview:
    args.width, args.height, args.samples = 960, 540, 40
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); os.makedirs(args.out, exist_ok=True)
sys.argv = [sys.argv[0], "--out", args.out, "--fonts", args.fonts]      # render_mods reads its own options when it is loaded
K = importlib.import_module("render_mods")

bpy.ops.wm.read_factory_settings(use_empty=True); K.MATS.clear(); K.MADE.clear()
sc = K.sc = bpy.context.scene        # render_mods links what it builds into this

def rubber():
    """Dark grey, matt on the tread and a shade smoother on the side: never black, never white."""
    if "hero-rubber" in K.MATS: return K.MATS["hero-rubber"]
    m, nt, b = K.node_mat("hero-rubber")
    b.inputs["Base Color"].default_value = (*K.hexc(0x252527), 1); b.inputs["Specular IOR Level"].default_value = 0.42
    no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 34.0; no.inputs["Detail"].default_value = 6.0
    tc = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Object"], no.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value, mr.inputs[4].default_value = 0.46, 0.66; nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
    bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.10; bp.inputs["Distance"].default_value = 0.02; nt.links.new(no.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
    K.MATS["hero-rubber"] = m; return m

R, W = 3.2, 2.5
def side_rings(m):
    """What moulds a sidewall: a rim protector, a step under the shoulder and two fine lines round the lettering."""
    y = -W * .512
    K.ring(R * .735, R * .752, .10, m, (0, y * .985, 0), "y", .02, 200)
    for r in (.785, .912):
        K.ring(R * r, R * (r + .006), .05, m, (0, y * .998, 0), "y", .01, 200)

LETTERS = {
    "rwl": ("KHALEEJ", "GT-R1", K.mat("rwl", K.hexc(0xefeae0), 0, .5), .02),
    "moulded": ("KHALEEJ", "GT-R1", K.mat("moulded", K.hexc(0x3a3a3d), 0, .36, spec=.7), .035),
    "retro": ("RIMAL", "SPORT", K.mat("retro", K.hexc(0xe8a02e), 0, .45), .02),
}
def one(tread, side, face):
    m = rubber()
    K.tyre(R, W, tread, .3, m, 1500); side_rings(m)
    K.wheel(R * .7, W, face, 10)
    if side in LETTERS:
        a, b, ink, depth = LETTERS[side]; y = -W * .512
        for ang, word, size in ((-.12, a, .47), (math.pi - .12, a, .47), (math.pi / 2, b, .30), (-math.pi / 2 - .12, b, .30)):
            K.letters(R, R * .848, word, ang, size, ink, depth, y)
    else:                                       # the slick: a painted band and nothing else
        K.ring(R * .845, R * .866, .03, K.mat("band", K.hexc(0xffb020), 0, .42), (0, -W * .512, 0), "y", 0, 200)

GUN = K.mat("gun", (.10, .105, .115), 1, .26); WHITE = K.mat("white-rim", (.62, .63, .65), 0, .28, coat=.8); BRONZE = K.mat("bronze", (.36, .21, .09), 1, .27); SIL = K.mat("silver", (.50, .51, .53), 1, .22)
SET = ((K.t_sport, "rwl", GUN, -11.6, 1.1, 46), (K.t_race, "moulded", SIL, -4.0, 0.0, 40), (lambda u, t: 0.0, "slick", BRONZE, 3.6, 0.0, 34), (K.t_drift, "retro", WHITE, 11.2, 1.1, 27))
for tread, side, face, x, y, turn in SET:
    K.group(one, tread, side, face, at=(x, y, R + .01), rot=(0, 0, math.radians(turn)))

floor, nt, b = K.node_mat("hero-floor")
b.inputs["Base Color"].default_value = (.011, .012, .015, 1)
no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = .16; no.inputs["Detail"].default_value = 7.0; mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = .35, .65, .14, .27
tc = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Object"], no.inputs["Vector"]); nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Roughness"])
bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 60, 0)); bpy.context.active_object.data.materials.append(floor)
wall = K.mat("hero-wall", (.010, .013, .020), 0, .7)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 48, 30)); q = bpy.context.active_object; q.scale = (300, 120, 1); q.rotation_euler = (math.pi / 2, 0, 0); q.data.materials.append(wall); q.visible_glossy = False      # metal would mirror it as a black sky

def panel(name, at, target, sx, sy, radiance, color):
    d = bpy.data.lights.new(name, "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = sx, sy; d.energy = radiance * math.pi * sx * sy; d.color = color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
panel("key", (-30, -34, 30), (0, 0, 3), 28, 16, 15.0, (1.0, .95, .88))
panel("top", (0, 6, 34), (0, 0, 3), 64, 12, 13.0, (.90, .95, 1.0))                # rakes the treads: a groove shows by its edge
panel("treads", (34, -20, 9), (2, 0, 3), 7, 20, 16.0, (.80, .90, 1.0))
panel("rimL", (-38, 24, 13), (0, 0, 4), 5, 24, 48.0, (1.0, .60, .26))
panel("rimR", (38, 26, 13), (0, 0, 4), 5, 24, 40.0, (.34, .66, 1.0))
panel("low", (0, -40, 2.5), (0, 0, 3), 52, 5, 6.0, (.85, .92, 1.0))
panel("wash", (0, 38, 6), (0, 48, 14), 60, 3, 4.0, (.30, .45, .85))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.012, .016, .026, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .7

# What metal and rubber see where no softbox is: a dim room, lighter overhead. The camera still sees the dark.
nt = w.node_tree; bgd = nt.nodes["Background"]; rm = nt.nodes.new("ShaderNodeBackground"); lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader"); gm = nt.nodes.new("ShaderNodeNewGeometry"); sz = nt.nodes.new("ShaderNodeSeparateXYZ"); gr = nt.nodes.new("ShaderNodeMapRange")
gr.inputs[1].default_value, gr.inputs[2].default_value, gr.inputs[3].default_value, gr.inputs[4].default_value = -0.25, 0.9, 0.02, 0.42; rm.inputs[0].default_value = (0.86, 0.92, 1.0, 1)
nt.links.new(gm.outputs["Position"], sz.inputs[0]); nt.links.new(sz.outputs["Z"], gr.inputs[0]); nt.links.new(gr.outputs[0], rm.inputs[1]); nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(rm.outputs[0], mx.inputs[1]); nt.links.new(bgd.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["World Output"].inputs["Surface"])

cd = bpy.data.cameras.new("Cam"); cd.lens = 70.0; cd.sensor_width = 36.0; cd.clip_end = 2000; cam = bpy.data.objects.new("Cam", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -62, 10.5); cam.rotation_euler = (Vector((0, 0, 3.55)) - cam.location).to_track_quat("-Z", "Y").to_euler()

sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = args.samples; cy.use_denoising = True; cy.max_bounces = 7; cy.sample_clamp_indirect = 8.0; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.012
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = args.width, args.height, 100
sc.view_settings.view_transform = "ACES 1.3"; sc.view_settings.look = "None"; sc.view_settings.exposure = args.exposure
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "16"
path = os.path.abspath(os.path.join(args.out, "tires.png")); sc.render.filepath = path; bpy.ops.render.render(write_still=True); print("[tires] ->", path)
