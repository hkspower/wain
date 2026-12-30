"""The Kuwait Towers at night, rendered in Blender, as a website background.

    python3.13 tools/blender/render_towers.py --glb <kuwait-towers.glb> [--out <dir>] [--preview]

The towers come from the game's own model (tools/shots/export-towers, the same
mesh the game shows). Lit by a warm sodium fill from the Gulf side and a cool
sky, on a dark sea and a faint horizon. One still at 3840x2160.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--out", default="press/renders/towers")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--time", choices=("night", "morning", "afternoon"), default="night", help="the light: night (default), morning (low warm sun, soft haze) or afternoon (high sun, blue sky)")
ap.add_argument("--azimuth", type=float, default=55.0, help="camera angle round the towers, degrees")
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
os.makedirs(args.out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.view_settings.view_transform = "ACES 1.3"
sc.view_settings.exposure = 0.4

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))
towers = [o for o in bpy.data.objects if o not in before and o.parent is None]
pts = []
for o in towers:
    for c in [o] + list(o.children_recursive):
        if c.type == "MESH":
            pts += [c.matrix_world @ Vector(v) for v in c.bound_box]
if not pts:
    print("[towers] no meshes in", args.glb)
    sys.exit(2)
mn = Vector(min(p[i] for p in pts) for i in range(3))
mx = Vector(max(p[i] for p in pts) for i in range(3))
H = mx.z - mn.z
# Stand the towers on the ground at the origin.
for o in towers:
    o.location.x -= (mn.x + mx.x) / 2
    o.location.y -= (mn.y + mx.y) / 2
    o.location.z -= mn.z
top = H
# Dark sea: a flat plane, slightly lit by the sky.
sea = bpy.data.materials.new("sea")
sea.use_nodes = True
sb = sea.node_tree.nodes["Principled BSDF"]
sb.inputs["Base Color"].default_value = (0.012, 0.03, 0.045, 1)
sb.inputs["Roughness"].default_value = 0.08
# Small waves, so the water breaks the reflection up instead of mirroring it.
nz = sea.node_tree.nodes.new("ShaderNodeTexNoise")
nz.inputs["Scale"].default_value = 0.35
nz.inputs["Detail"].default_value = 6.0
bp = sea.node_tree.nodes.new("ShaderNodeBump")
bp.inputs["Strength"].default_value = 0.25
sea.node_tree.links.new(nz.outputs["Fac"], bp.inputs["Height"])
sea.node_tree.links.new(bp.outputs["Normal"], sb.inputs["Normal"])
bpy.ops.mesh.primitive_plane_add(size=60 * H, location=(0, 0, -0.002 * H))
bpy.context.active_object.data.materials.append(sea)
# Sodium fill from the land side, a cool sky light, and a little haze.
def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
print(f"[towers] model {mx.x - mn.x:.1f} x {mx.y - mn.y:.1f} x {H:.1f} m")
# Everything below is sized from the model's height, so a scale model and a full-size one frame alike.
import time as _time
_t0 = _time.time()
_env = os.environ.get
CLOUDS, HAZE, GLARE = _env("CLOUDS", "1") == "1", _env("HAZE", "1") == "1", _env("GLARE", "0") == "1"
AEROSOL = float(_env("AER", "0")); WB = float(_env("WB", "0")); EXPO = float(_env("EXPO")) if _env("EXPO") else None
k = H * H
# ---- Sun, sky and air --------------------------------------------------------------------------
# One compass for all three pictures: the default camera stands in Kuwait Bay north-north-west of
# the towers and looks south-south-east, with the open Gulf on its left and the city on its right.
LAT = 29.39            # the Kuwait Towers, degrees north
DAY = 172              # 21 June: the sun rises over the Gulf in the east-north-east and sets over the bay
CAM_BEARING = 330.0    # compass bearing of the default camera (--azimuth 55), seen from the towers
SKY_GAIN = 0.05        # brings the physical sky down to this scene's light units
def sun_position(lat, day, solar_hour):
    """Sun elevation and compass azimuth, in degrees, for a latitude, a day of the year and a local solar time."""
    dec = math.radians(23.44) * math.sin(2 * math.pi * (284 + day) / 365)
    ha = math.radians(15 * (solar_hour - 12))
    la = math.radians(lat)
    el = math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha))
    az = math.atan2(-math.cos(dec) * math.sin(ha), math.sin(dec) * math.cos(la) - math.cos(dec) * math.sin(la) * math.cos(ha))
    return math.degrees(el), math.degrees(az) % 360
def compass(bearing, elevation=0.0):
    """The scene direction of a compass bearing and an elevation, both in degrees."""
    a = math.radians(-35.0 - (bearing - CAM_BEARING))   # the default camera stands at -35 degrees from +X
    e = math.radians(elevation)
    return Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
def node(tree, kind, **props):
    n = tree.nodes.new(kind)
    for key, value in props.items():
        setattr(n, key, value)
    return n
def plug(tree, value, socket):
    """Link a socket, or set a number, a colour or a vector, on a node input."""
    if hasattr(value, "is_output"):
        tree.links.new(value, socket)
    elif isinstance(value, (int, float)):
        socket.default_value = value
    else:
        socket.default_value = (*value, 1.0) if socket.type == "RGBA" else tuple(value)
def calc(tree, op, a, b=None):
    n = node(tree, "ShaderNodeMath", operation=op)
    plug(tree, a, n.inputs[0])
    if b is not None:
        plug(tree, b, n.inputs[1])
    return n.outputs["Value"]
def vec(tree, op, a, b=None, scale=None):
    n = node(tree, "ShaderNodeVectorMath", operation=op)
    plug(tree, a, n.inputs[0])
    if b is not None:
        plug(tree, b, n.inputs[1])
    if scale is not None:
        plug(tree, scale, n.inputs["Scale"])
    return n.outputs["Value" if op in ("DOT_PRODUCT", "DISTANCE", "LENGTH") else "Vector"]
def smooth(tree, value, lo, hi, out_lo=0.0, out_hi=1.0):
    n = node(tree, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    plug(tree, value, n.inputs["Value"])
    n.inputs["From Min"].default_value, n.inputs["From Max"].default_value = lo, hi
    n.inputs["To Min"].default_value, n.inputs["To Max"].default_value = out_lo, out_hi
    return n.outputs["Result"]
def blend(tree, fac, a, b):
    n = node(tree, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
    plug(tree, fac, n.inputs["Factor"])
    plug(tree, a, n.inputs["A"])
    plug(tree, b, n.inputs["B"])
    return n.outputs["Result"]
def flatten(tree, direction, lift):
    """A direction laid down onto the horizon, then lifted a little: where the haze takes its colour from."""
    s = node(tree, "ShaderNodeSeparateXYZ")
    plug(tree, direction, s.inputs[0])
    c = node(tree, "ShaderNodeCombineXYZ")
    plug(tree, s.outputs["X"], c.inputs["X"])
    plug(tree, s.outputs["Y"], c.inputs["Y"])
    return vec(tree, "ADD", vec(tree, "NORMALIZE", c.outputs["Vector"]), (0.0, 0.0, lift))
world = bpy.data.worlds.new("Sky")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
ray = vec(wn, "NORMALIZE", node(wn, "ShaderNodeTexCoord").outputs["Generated"])
ray_xyz = node(wn, "ShaderNodeSeparateXYZ")
plug(wn, ray, ray_xyz.inputs[0])
ray_up = ray_xyz.outputs["Z"]
def cirrus(below, cloud_rgb, amount, keep_clear):
    """Thin high cloud: stretched noise on a flat layer far overhead, thinning out into the horizon haze."""
    lift = calc(wn, "MAXIMUM", calc(wn, "ADD", ray_up, 0.10), 0.02)
    layer = node(wn, "ShaderNodeCombineXYZ")
    plug(wn, calc(wn, "DIVIDE", ray_xyz.outputs["X"], lift), layer.inputs["X"])
    plug(wn, calc(wn, "DIVIDE", ray_xyz.outputs["Y"], lift), layer.inputs["Y"])
    streak = node(wn, "ShaderNodeMapping")
    streak.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(35))
    streak.inputs["Scale"].default_value = (0.42, 1.35, 1.0)
    plug(wn, layer.outputs["Vector"], streak.inputs["Vector"])
    wisp = node(wn, "ShaderNodeTexNoise")
    wisp.inputs["Scale"].default_value, wisp.inputs["Detail"].default_value = 1.3, 9.0
    wisp.inputs["Roughness"].default_value, wisp.inputs["Distortion"].default_value = 0.62, 2.2
    plug(wn, streak.outputs["Vector"], wisp.inputs["Vector"])
    patch = node(wn, "ShaderNodeTexNoise")
    patch.inputs["Scale"].default_value, patch.inputs["Detail"].default_value = 0.22, 3.0
    plug(wn, layer.outputs["Vector"], patch.inputs["Vector"])
    body = smooth(wn, calc(wn, "MULTIPLY", wisp.outputs["Fac"], patch.outputs["Fac"]), 0.27, 0.52)
    high = smooth(wn, ray_up, 0.02, 0.28)
    clear = smooth(wn, vec(wn, "DOT_PRODUCT", ray, keep_clear), 0.94, 0.995, 1.0, 0.0)
    fac = calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", body, high), calc(wn, "MULTIPLY", clear, amount))
    return blend(wn, fac, below, cloud_rgb)
if args.time == "night":
    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), 45.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("rim", (1.6 * H, 0.8 * H, 0.7 * H), (0, 0, 0.55 * H), 12.0 * k, 0.5 * H, (0.55, 0.7, 1.0))
    # Night over a lit city: a deep blue-grey sky, the city's glow low on the horizon and strongest over the
    # land, a few stars high up where the glow lets them through, and a low summer moon over the open Gulf.
    LAND = compass(215.0)
    MOON = compass(133.0, 20.0)
    MOON_LIGHT = 0.12
    def city_glow(tree, direction):
        """The night sky without moon or stars: dark overhead, the city's sodium glow towards the horizon."""
        s = node(tree, "ShaderNodeSeparateXYZ")
        plug(tree, direction, s.inputs[0])
        up = calc(tree, "MAXIMUM", s.outputs["Z"], 0.0)
        side = smooth(tree, vec(tree, "DOT_PRODUCT", flatten(tree, direction, 0.0), LAND), -1.0, 1.0, 0.30, 1.0)
        dome = calc(tree, "MULTIPLY", calc(tree, "EXPONENT", calc(tree, "MULTIPLY", up, -7.0)), 0.10)
        band = calc(tree, "MULTIPLY", calc(tree, "EXPONENT", calc(tree, "MULTIPLY", up, -28.0)), 0.10)
        warm = vec(tree, "SCALE", (1.0, 0.58, 0.28), scale=calc(tree, "MULTIPLY", calc(tree, "ADD", dome, band), side))
        return vec(tree, "ADD", warm, (0.006, 0.011, 0.030))
    horizon_colour = lambda tree, direction: city_glow(tree, flatten(tree, direction, 0.012))
    night = city_glow(wn, ray)
    # The moon: its disc for the camera only (a lamp does the lighting), and its halo in the humid air.
    lp = node(wn, "ShaderNodeLightPath")
    off = vec(wn, "DISTANCE", ray, MOON)
    r_moon = math.radians(0.26)
    disc = calc(wn, "MULTIPLY", smooth(wn, off, 0.92 * r_moon, 1.06 * r_moon, 40.0, 0.0), lp.outputs["Is Camera Ray"])
    halo = calc(wn, "ADD",
                calc(wn, "MULTIPLY", calc(wn, "EXPONENT", calc(wn, "MULTIPLY", off, -45.0)), 0.20),
                calc(wn, "MULTIPLY", calc(wn, "EXPONENT", calc(wn, "MULTIPLY", off, -7.0)), 0.035))
    night = vec(wn, "ADD", night, vec(wn, "SCALE", (1.0, 0.90, 0.72), scale=calc(wn, "ADD", disc, halo)))
    # Stars: one point per cell of a Voronoi field, most of them faint, none down in the glow.
    STAR_CELLS = 180.0
    cells = node(wn, "ShaderNodeTexVoronoi", feature="F1")
    cells.inputs["Scale"].default_value = STAR_CELLS
    plug(wn, ray, cells.inputs["Vector"])
    rnd = node(wn, "ShaderNodeSeparateXYZ")
    plug(wn, cells.outputs["Color"], rnd.inputs[0])
    point = smooth(wn, cells.outputs["Distance"], 0.0, math.radians(0.024) * STAR_CELLS, 1.0, 0.0)
    bright = calc(wn, "MULTIPLY", calc(wn, "POWER", rnd.outputs["X"], 16.0), 5.0)
    seen = calc(wn, "MULTIPLY", smooth(wn, ray_up, 0.10, 0.42), lp.outputs["Is Camera Ray"])
    star = calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", point, bright), seen)
    night = vec(wn, "ADD", night, vec(wn, "SCALE", blend(wn, rnd.outputs["Y"], (1.0, 0.86, 0.70), (0.78, 0.87, 1.0)), scale=star))
    if CLOUDS:
        night = cirrus(night, (0.075, 0.048, 0.030), 0.5, MOON)   # thin cloud catches the city's light from below
    plug(wn, night, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.0
    haze_gain = 1.0
    moon = bpy.data.lights.new("Moon", "SUN")
    moon.energy, moon.color, moon.angle = MOON_LIGHT, (1.0, 0.90, 0.72), math.radians(0.52)
    mo = bpy.data.objects.new("Moon", moon)
    sc.collection.objects.link(mo)
    mo.rotation_euler = (-MOON).to_track_quat("-Z", "Y").to_euler()
    exposure, white_balance, visibility = 0.4, 5200.0, 12000.0
else:
    # Daylight from one physical sky: the sun's disc, its colour and the sky's colour all come out of the same
    # atmosphere, so the low morning sun is dimmer and warmer and the horizon whitens with the dust.
    morning = args.time == "morning"
    sun_el, sun_az = sun_position(LAT, DAY, float(_env('HOUR', '6.1')) if morning else 15.0)
    sun_v = compass(sun_az, sun_el)
    print(f"[towers] sun {sun_el:.1f} degrees up at bearing {sun_az:.1f}")
    def physical_sky(tree, disc):
        s = node(tree, "ShaderNodeTexSky", sky_type="MULTIPLE_SCATTERING")
        s.sun_elevation = math.radians(sun_el)
        s.sun_rotation = math.atan2(sun_v.x, sun_v.y)   # the node turns the sun clockwise from +Y
        s.altitude = 10.0
        s.air_density, s.ozone_density = 1.0, 1.0
        s.aerosol_density = AEROSOL if AEROSOL else (3.0 if morning else 1.3)   # Gulf dust: 1.0 is a clear day
        s.sun_disc, s.sun_size, s.sun_intensity = disc, math.radians(0.545), 1.0
        return s
    def horizon_colour(tree, direction):
        """The sky's own colour just above the horizon in a given direction: what distance fades to."""
        s = physical_sky(tree, False)
        tree.links.new(flatten(tree, direction, 0.012), s.inputs["Vector"])
        return s.outputs["Color"]
    day = physical_sky(wn, True).outputs["Color"]   # its Vector stays unlinked, so Cycles samples the sun directly
    if CLOUDS:
        day = cirrus(day, (13.0, 10.0, 8.0) if morning else (17.0, 17.5, 18.0), 0.34 if morning else 0.26, sun_v)
    # Below the horizon the sky model goes black: carry the horizon's haze down instead.
    day = blend(wn, smooth(wn, ray_up, 0.0, 0.004, 1.0, 0.0), day, horizon_colour(wn, ray))
    plug(wn, day, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = SKY_GAIN
    haze_gain = SKY_GAIN
    sb.inputs["Base Color"].default_value = (0.03, 0.12, 0.16, 1) if morning else (0.02, 0.16, 0.22, 1)
    exposure, white_balance, visibility = (0.8, 6200.0, 7000.0) if morning else (-0.15, 6500.0, 14000.0)
sc.view_settings.exposure = EXPO if EXPO is not None else exposure
sc.view_settings.use_white_balance = True
sc.view_settings.white_balance_temperature = WB if WB else white_balance
sc.view_settings.white_balance_tint = 10.0
sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"
# The air: every surface fades with distance towards the colour the sky has at the horizon in that direction
# (Koschmieder's law). Done in the materials, for camera rays only: no volume, no noise, no change to the light.
# Run this after every material in the scene has been made.
sigma = 3.912 / visibility   # extinction per metre, from the distance at which contrast is lost
def aerial_perspective(mat):
    nt = mat.node_tree
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) if nt else None
    if out is None or not out.inputs["Surface"].is_linked:
        return
    if any(n.type == "BSDF_TRANSPARENT" for n in nt.nodes):
        return   # cut-outs would show the haze on their clear parts
    lit = any(n.type == "EMISSION" for n in nt.nodes) or any(
        n.type == "BSDF_PRINCIPLED" and (n.inputs["Emission Strength"].is_linked or n.inputs["Emission Strength"].default_value > 0) for n in nt.nodes)
    surface = out.inputs["Surface"].links[0].from_socket
    looking = vec(nt, "SCALE", node(nt, "ShaderNodeNewGeometry").outputs["Incoming"], scale=-1.0)
    airlight = node(nt, "ShaderNodeEmission")
    plug(nt, horizon_colour(nt, looking), airlight.inputs["Color"])
    airlight.inputs["Strength"].default_value = haze_gain
    thick = calc(nt, "MULTIPLY", node(nt, "ShaderNodeCameraData").outputs["View Distance"], -sigma)
    fog = calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", 1.0, calc(nt, "EXPONENT", thick)), node(nt, "ShaderNodeLightPath").outputs["Is Camera Ray"])
    veil = node(nt, "ShaderNodeMixShader")
    nt.links.new(fog, veil.inputs[0])
    nt.links.new(surface, veil.inputs[1])
    nt.links.new(airlight.outputs["Emission"], veil.inputs[2])
    nt.links.new(veil.outputs["Shader"], out.inputs["Surface"])
    if not lit:
        mat.cycles.emission_sampling = "NONE"   # the veil lights nothing: keep it out of the light tree
if HAZE:
    for mat in list(bpy.data.materials):
        aerial_perspective(mat)
if _env("MAXSTEPS"):
    sc.cycles.volume_max_steps = int(_env("MAXSTEPS")); sc.cycles.volume_step_rate = float(_env("STEPRATE", "4"))
if _env("BIASED"):
    sc.cycles.volume_biased = True
print("[towers] volume settings", sc.cycles.volume_step_rate, sc.cycles.volume_max_steps, sc.cycles.volume_biased)
if _env("SEA_BIG") == "1":
    for o in bpy.data.objects:
        if o.type == "MESH" and o.data.materials and o.data.materials[0] == sea:
            o.scale = (7, 7, 1)
if _env("BORDER"):
    y0, y1 = (float(v) for v in _env("BORDER").split(","))
    sc.render.use_border, sc.render.use_crop_to_border = True, True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = 0.0, 1.0, y0, y1
sc.render.threads_mode = "FIXED"
sc.render.threads = int(_env("THREADS", "3"))
# The camera: low across the water and off to one side, so the three towers stand apart.
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = float(_env('LENS', '35'))
cam_d.sensor_width = 36
if _env('CLIP', '1') == '1':
    cam_d.clip_end = 1000 * H
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
az = math.radians(args.azimuth)
loc = Vector((math.sin(az) * 2.3 * H, -math.cos(az) * 2.3 * H, 0.12 * H))
aim = Vector((0.0, 0.0, 0.5 * H))
if _env('AIM'):
    aim = loc + compass(*(float(v) for v in _env('AIM').split(','))) * H
cam.location = loc
cam.rotation_euler = (aim - loc).to_track_quat("-Z", "Y").to_euler()
path = os.path.abspath(os.path.join(args.out, f"kuwait-towers-{args.time}{_env('TAG', '')}.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path, f"in {_time.time() - _t0:.0f}s")
