"""Render the game's sky in Blender: night, dawn, golden hour and noon.

    python3 tools/blender/render_sky.py [--out press/renders/sky] [--only night,noon]
        [--width 3840 --height 2160] [--samples 96] [--pano] [--preview]

The sky is the game's own dome (the shader in src/game/world.ts, setTimeOfDay)
rebuilt as a Blender world: a vertical gradient from the horizon colour to the
zenith colour (smoothstep over h = clamp(y / 600) on the 1900 m dome), the
warm glow hugging the skyline, stars and a faint galaxy at night, the moon,
and by day the sun's aureole, thin cirrus and low puffs. The four palettes
below are the game's keyframes, in linear light, copied from setTimeOfDay;
the four presets are the four keyframes on their own (night, twilight, gold,
day). Seen through the same ACES view transform the car renders use.

--pano writes a 4096x2048 equirectangular panorama per preset as well (a sky
that can be used as a world map in other tools).
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import studio as studio_def  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="press/renders/sky")
ap.add_argument("--only", default="", help="comma-separated: night,dawn,golden,noon")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--pano", action="store_true", help="equirectangular 4096x2048 instead of the 16:9 view")
ap.add_argument("--preview", action="store_true", help="640x360 at 24 samples")
ap.add_argument("--exposure", type=float, default=None, help="stops (default: a per-time-of-day figure)")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 640, 360, 24
if args.pano:
    args.width, args.height = (1024, 512) if args.preview else (4096, 2048)

# The game's four keyframes (src/game/world.ts setTimeOfDay, linear light).
#            night                  twilight (dawn)        gold                  day
TOP =     [(0.026, 0.030, 0.042), (0.030, 0.048, 0.105), (0.13, 0.26, 0.60), (0.10, 0.33, 0.95)]
HORIZON = [(0.056, 0.064, 0.085), (0.42, 0.24, 0.16),    (0.80, 0.70, 0.55), (0.52, 0.73, 1.00)]
GLOW =    [(0.085, 0.046, 0.010), (0.55, 0.21, 0.07),    (0.58, 0.35, 0.13), (0.36, 0.30, 0.16)]
GLOW_H =  [0.16, 0.34, 0.30, 0.22]
# View exposure per preset, in stops: the game meters its exposure from the scene
# (grade.ts), so a night, a sunrise and a noon do not share one figure.
EXPOSURE = {"night": 0.7, "dawn": 0.2, "golden": -0.2, "noon": -0.9}
DOME_R, H_SCALE = 1900.0, 600.0
SKIP = set(filter(None, os.environ.get("SKY_SKIP", "").split(",")))  # debugging: stars,galaxy,moon,sun,cirrus

# name -> (keyframe index, sun/moon azimuth deg, elevation deg, camera yaw deg, pitch deg, label)
PRESETS = {
    "night":  (0, 300.0, 32.0, 300.0, 16.0),
    "dawn":   (1, 100.0, -2.0, 100.0, 10.0),
    "golden": (2, 255.0, 14.0, 255.0, 9.0),
    "noon":   (3, 200.0, 62.0, 200.0, 24.0),
}


def new_world(idx, az_deg, el_deg):
    w = bpy.data.worlds.new("Sky")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new

    def node(kind, **kw):
        n = N(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def out(n, name=0):
        # A node gives its named/first output; a socket is used as it is.
        if not hasattr(n, "outputs"):
            return n
        # A dot product answers on its Value output, not its Vector output.
        if n.bl_idname == "ShaderNodeVectorMath" and n.operation in ("DOT_PRODUCT", "LENGTH", "DISTANCE") and name == 0:
            return n.outputs["Value"]
        return n.outputs[name]

    def colout(n):
        """The colour output of a node: a Mix node's Result (RGBA), else its first output."""
        if not hasattr(n, "outputs"):
            return n
        return n.outputs[2] if n.bl_idname == "ShaderNodeMix" else n.outputs[0]

    def val(x):
        n = node("ShaderNodeValue")
        n.outputs[0].default_value = x
        return n

    def mth(op, a, b=None, clamp=False):
        n = node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(out(x), n.inputs[i])
        return n

    def mix_rgb(blend, a, b, fac):
        n = node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        if isinstance(fac, (int, float)):
            n.inputs[0].default_value = fac
        else:
            L(out(fac), n.inputs[0])
        for sock, c in ((6, a), (7, b)):
            if isinstance(c, (tuple, list)):
                n.inputs[sock].default_value = (*c, 1.0)
            else:
                L(colout(c), n.inputs[sock])
        return n

    def smooth(x, lo, hi):
        n = node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        L(out(x), n.inputs[0])
        n.inputs[1].default_value = lo
        n.inputs[2].default_value = hi
        return n

    dirn = node("ShaderNodeVectorMath", operation="NORMALIZE")
    # World direction: the Geometry node's Position in a world shader is the view direction.
    geo = node("ShaderNodeNewGeometry")
    L(geo.outputs["Position"], dirn.inputs[0])
    sep = node("ShaderNodeSeparateXYZ")
    L(dirn.outputs[0], sep.inputs[0])
    up = sep.outputs["Z"]  # Blender is Z-up: this is the game's n.y

    # h = clamp(y / 600) with y on the 1900 m dome
    h = node("ShaderNodeMath", operation="MULTIPLY", use_clamp=True)
    L(up, h.inputs[0]); h.inputs[1].default_value = DOME_R / H_SCALE

    base = mix_rgb("MIX", HORIZON[idx], TOP[idx], smooth(h, 0.0, 0.6))
    # glow hugging the skyline: glow * (1 - smoothstep(0, glowH, h))
    gs = smooth(h, 0.0, GLOW_H[idx])
    inv = mth("SUBTRACT", 1.0, gs)
    col = mix_rgb("ADD", base, GLOW[idx], inv)

    az, el = math.radians(az_deg), math.radians(el_deg)
    sun = (math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))

    if idx == 0:
        # Stars: a sparse field of points that dies into the haze like the game's.
        vor = node("ShaderNodeTexVoronoi", voronoi_dimensions="3D", feature="F1", distance="EUCLIDEAN")
        vor.inputs["Scale"].default_value = 420.0
        vor.inputs["Randomness"].default_value = 1.0
        L(dirn.outputs[0], vor.inputs["Vector"])
        dot = node("ShaderNodeMapRange", clamp=True)
        L(vor.outputs["Distance"], dot.inputs[0])
        dot.inputs[1].default_value = 0.2; dot.inputs[2].default_value = 0.0
        dot.inputs[3].default_value = 0.0; dot.inputs[4].default_value = 1.0
        vor2 = node("ShaderNodeTexVoronoi", voronoi_dimensions="3D", feature="F1")
        vor2.inputs["Scale"].default_value = 420.0
        L(dirn.outputs[0], vor2.inputs["Vector"])
        rnd = node("ShaderNodeSeparateColor")
        L(vor2.outputs["Color"], rnd.inputs[0])
        bright = node("ShaderNodeMapRange", clamp=True)
        L(rnd.outputs[0], bright.inputs[0])
        bright.inputs[3].default_value = 0.0; bright.inputs[4].default_value = 1.0
        keep = node("ShaderNodeMapRange", clamp=True)  # only ~the brighter third of cells are stars
        L(rnd.outputs[0], keep.inputs[0])
        keep.inputs[1].default_value = 0.93; keep.inputs[2].default_value = 0.95
        fade = smooth(up, 0.06, 0.32)
        s1 = mth("MULTIPLY", dot, bright)
        s2 = mth("MULTIPLY", s1, keep)
        s3 = mth("MULTIPLY", s2, fade)
        s4 = mth("MULTIPLY", s3, 14.0)
        star_col = node("ShaderNodeCombineColor")
        for i in range(3):
            L(out(s4), star_col.inputs[i])
        if "stars" not in SKIP:
            col = mix_rgb("ADD", col, star_col, 1.0)
        # A faint galaxy: broad noise in a band (the game bakes a map; this is its look).
        nz = node("ShaderNodeTexNoise", noise_dimensions="3D")
        nz.inputs["Scale"].default_value = 3.0; nz.inputs["Detail"].default_value = 6.0; nz.inputs["Roughness"].default_value = 0.6
        L(dirn.outputs[0], nz.inputs["Vector"])
        band = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        L(dirn.outputs[0], band.inputs[0]); band.inputs[1].default_value = (0.35, -0.25, 0.9)
        bw = mth("ABSOLUTE", band); bw2 = mth("SUBTRACT", 1.0, bw)
        bw3 = mth("POWER", bw2, 6.0)
        gm = mth("MULTIPLY", nz, bw3)
        gm2 = mth("MULTIPLY", gm, fade)
        gcol = node("ShaderNodeCombineColor")
        for i, c in enumerate((0.017, 0.019, 0.026)):
            m = mth("MULTIPLY", gm2, c * 1.6)
            L(out(m), gcol.inputs[i])
        if "galaxy" not in SKIP:
            col = mix_rgb("ADD", col, gcol, 1.0)
        # The moon: a disc about 3 degrees across, with a soft halo.
        d = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        L(dirn.outputs[0], d.inputs[0]); d.inputs[1].default_value = sun
        disc = smooth(d, math.cos(math.radians(1.6)), math.cos(math.radians(1.45)))
        halo = mth("POWER", mth("MAXIMUM", d, 0.0), 700.0)
        ds = mth("MULTIPLY", disc, 5.0)
        hs = mth("MULTIPLY", halo, 0.25)
        tot = mth("ADD", ds, hs)
        mc = node("ShaderNodeCombineColor")
        for i, c in enumerate((1.0, 0.95, 0.85)):
            m = mth("MULTIPLY", tot, c)
            L(out(m), mc.inputs[i])
        if "moon" not in SKIP:
            col = mix_rgb("ADD", col, mc, 1.0)
    elif idx in (2, 3):
        # The sun's side of the sky warms and brightens (forward scattering), with a tight aureole.
        d = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        L(dirn.outputs[0], d.inputs[0]); d.inputs[1].default_value = sun
        mu = mth("MAXIMUM", d, 0.0)
        wide = mth("MULTIPLY", mth("POWER", mu, 6.0), 0.05)
        aur = mth("MULTIPLY", mth("POWER", mu, 96.0), 0.14)
        lift = smooth(h, 0.02, 0.25)
        k = mth("ADD", mth("MULTIPLY", wide, lift), aur)
        tint = (1.0, 0.72, 0.42) if idx == 2 else (1.0, 0.96, 0.9)
        k2 = mth("MULTIPLY", k, 1.5 if idx == 2 else 1.0)
        tc2 = node("ShaderNodeCombineColor")
        for i, c in enumerate(tint):
            L(out(mth("MULTIPLY", k2, c)), tc2.inputs[i])
        col = mix_rgb("ADD", col, tc2, 1.0)
        # The disc itself, so the picture has a sun to point at.
        disc = smooth(d, math.cos(math.radians(0.9)), math.cos(math.radians(0.55)))
        sc_ = node("ShaderNodeCombineColor")
        for i, c in enumerate(tint):
            L(out(mth("MULTIPLY", disc, 60.0 * c)), sc_.inputs[i])
        col = mix_rgb("ADD", col, sc_, 1.0)
        # Cirrus: long, thin, high; and low puffs sitting in the haze band.
        cm = node("ShaderNodeMapping")
        cm.inputs["Scale"].default_value = (1.3, 4.2, 1.0)
        den = mth("ADD", up, 0.12)
        sx = node("ShaderNodeCombineXYZ")
        L(out(mth("DIVIDE", sep.outputs["X"], den)), sx.inputs[0]); L(out(mth("DIVIDE", sep.outputs["Y"], den)), sx.inputs[1])
        L(sx.outputs[0], cm.inputs["Vector"])
        ci = node("ShaderNodeTexNoise", noise_dimensions="3D")
        ci.inputs["Scale"].default_value = 2.2; ci.inputs["Detail"].default_value = 5.0
        L(cm.outputs[0], ci.inputs["Vector"])
        cir = smooth(ci, 0.56, 0.82)
        cirrus = mth("MULTIPLY", cir, smooth(up, 0.03, 0.22))
        pm = node("ShaderNodeMapping"); pm.inputs["Scale"].default_value = (3.2, 3.2, 1.0)
        L(sx.outputs[0], pm.inputs["Vector"])
        pn = node("ShaderNodeTexNoise", noise_dimensions="3D")
        pn.inputs["Scale"].default_value = 1.0; pn.inputs["Detail"].default_value = 6.0
        L(pm.outputs[0], pn.inputs["Vector"])
        pu = smooth(pn, 0.62, 0.78)
        puff = mth("MULTIPLY", pu, mth("MULTIPLY", smooth(up, 0.015, 0.05), mth("SUBTRACT", 1.0, smooth(up, 0.08, 0.2))))
        cloud_base = mix_rgb("MIX", HORIZON[idx], (0.95, 0.94, 0.92), 0.35)
        cl = mix_rgb("MIX", col, cloud_base, mth("MULTIPLY", cirrus, 0.42))
        col = mix_rgb("MIX", cl, cloud_base, mth("MULTIPLY", puff, 0.7))

    bg = node("ShaderNodeBackground")
    L(colout(col), bg.inputs["Color"])
    wo = node("ShaderNodeOutputWorld")
    L(bg.outputs[0], wo.inputs["Surface"])
    return w, sun


def build(name):
    idx, az, el, yaw, pitch = PRESETS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.world, sun = new_world(idx, az, el)

    # Ground: a dark plane at the horizon (asphalt and sea), so the sky has an edge.
    bpy.ops.mesh.primitive_plane_add(size=4000.0, location=(0, 0, 0))
    g = bpy.context.active_object
    gm = bpy.data.materials.new("Ground")
    gm.use_nodes = True
    b = gm.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.012, 0.013, 0.016, 1)
    b.inputs["Roughness"].default_value = 0.8
    g.data.materials.append(gm)

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (0, 0, 2.0)
    if args.pano:
        cam_d.type = "PANO"
        try:
            cam_d.panorama_type = "EQUIRECTANGULAR"
        except AttributeError:
            cam_d.cycles.panorama_type = "EQUIRECTANGULAR"
        cam.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    else:
        cam_d.lens = 20.0           # about 84 degrees across
        cam_d.sensor_width = 36.0
        # Blender cameras look down -Z; yaw measured from +X toward +Y as the sun's azimuth.
        cam.rotation_euler = (math.radians(90.0 - 0.0 + pitch), 0.0, math.radians(yaw - 90.0))

    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = args.samples
    cy.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = "ACES 1.3"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = EXPOSURE[name] if args.exposure is None else args.exposure
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "16"
    return sc


names = [n for n in (args.only.split(",") if args.only else PRESETS) if n]
os.makedirs(args.out, exist_ok=True)
for name in names:
    sc = build(name)
    path = os.path.abspath(os.path.join(args.out, f"sky-{name}{'-pano' if args.pano else ''}.png"))
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[sky] {name} -> {path}")
