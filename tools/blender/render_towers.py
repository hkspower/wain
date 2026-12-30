"""The Kuwait Towers from the sea, rendered in Blender, as a website background.

    python3.13 tools/blender/render_towers.py --glb <kuwait-towers.glb> [--out <dir>] [--time night|morning|afternoon] [--preview]

The towers come from the game's own model (tools/shots/export-towers, the same
mesh the game shows); only their materials are re-dressed. Around them the script
builds a sea, a rock-armoured headland with a planted corniche, a hazy city behind
with the Liberation Tower and Al Hamra on its skyline, and one sky per time of day:
a physical atmosphere for morning and afternoon, a moonlit city sky at night.
Everything is procedural, and the scenery is sized against the real 187 m of the
main tower. One still at 3840x2160.
"""
import argparse, math, os, random, sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--out", default="press/renders/towers")
ap.add_argument("--width", type=int, default=3840)
ap.add_argument("--height", type=int, default=2160)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--time", choices=("night", "morning", "afternoon"), default="night", help="the light: night (default), morning (low warm sun, soft haze) or afternoon (high sun, blue sky)")
ap.add_argument("--azimuth", type=float, default=55.0, help="camera angle round the towers, degrees; the land and the sun stay put, and the camera is over water from about -90 to 140")
ap.add_argument("--lens", type=float, default=50.0, help="focal length in mm on a 36 mm sensor")
ap.add_argument("--moon", default="141,12", help="the night moon's compass bearing and elevation in degrees: it stays put when the camera moves, so a longer lens may need it lower")
ap.add_argument("--preview", action="store_true")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
os.makedirs(args.out, exist_ok=True)
night, morning = args.time == "night", args.time == "morning"

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = args.width, args.height
sc.view_settings.view_transform = "ACES 1.3"

# ---- Node helpers ------------------------------------------------------------------------------
# Every shader below is built from these: a value is either a socket (linked) or a constant (set).
def plug(nt, value, socket):
    """Link a socket, or set a number, a colour or a vector, on a node input."""
    if isinstance(value, bpy.types.NodeSocket):
        nt.links.new(value, socket)
    elif isinstance(value, (int, float)):
        socket.default_value = value
    elif socket.type == "RGBA":
        socket.default_value = (*tuple(value)[:3], 1.0)
    else:
        socket.default_value = tuple(value)
def node(nt, kind, props=None, ins=None):
    """A new node with its properties set and its inputs linked or filled in."""
    n = nt.nodes.new(kind)
    for key, value in (props or {}).items():
        setattr(n, key, value)
    for key, value in (ins or {}).items():
        plug(nt, value, n.inputs[key])
    return n
def calc(nt, op, a, b=None, c=None):
    return node(nt, "ShaderNodeMath", {"operation": op}, {i: v for i, v in enumerate((a, b, c)) if v is not None}).outputs[0]
def vec(nt, op, a, b=None, scale=None):
    n = node(nt, "ShaderNodeVectorMath", {"operation": op}, {i: v for i, v in enumerate((a, b)) if v is not None})
    if scale is not None:
        plug(nt, scale, n.inputs["Scale"])
    return n.outputs["Value" if op in ("DOT_PRODUCT", "DISTANCE", "LENGTH") else "Vector"]
def smooth(nt, value, lo, hi, out_lo=0.0, out_hi=1.0):
    """Smoothstep from lo..hi to out_lo..out_hi, clamped."""
    return node(nt, "ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"}, {0: value, 1: lo, 2: hi, 3: out_lo, 4: out_hi}).outputs[0]
def blend(nt, fac, a, b, mode="MIX"):
    """A colour mix. The colour sockets of the Mix node are inputs 6 and 7, its colour result output 2."""
    return node(nt, "ShaderNodeMix", {"data_type": "RGBA", "blend_type": mode}, {0: fac, 6: a, 7: b}).outputs[2]
def lerp(nt, fac, a, b):
    return node(nt, "ShaderNodeMix", {"data_type": "FLOAT"}, {0: fac, 2: a, 3: b}).outputs[0]

# ---- Compass -----------------------------------------------------------------------------------
# One compass for all three pictures: the default camera stands in Kuwait Bay north-north-west of
# the towers and looks south-south-east, with the open Gulf on its left and the city behind the
# towers and to its right. The land, the sun and the moon are fixed to this compass, so --azimuth
# orbits the camera through a world that stays put (it is over water from about -90 to 140).
LAT = 29.39            # the Kuwait Towers, degrees north
DAY = 172              # 21 June: the sun rises over the Gulf in the east-north-east and sets over the bay
CAM_BEARING = 330.0    # compass bearing of the default camera (--azimuth 55), seen from the towers
LAND_BEARING = 174.0   # where the city lies, seen from the towers
WIND_BEARING = 175.0   # the wave crests run across this bearing
CLOUDS = True          # thin high cloud; False for a bare sky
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
print(f"[towers] model {mx.x - mn.x:.1f} x {mx.y - mn.y:.1f} x {H:.1f} m")
# Everything below is sized from the model's height, so a scale model and a full-size one frame alike.
m = H / 115.0   # one "model metre": what is measured off the game's mesh (the island, the discs, the concrete)
rm = H / 187.0  # one real metre: the main tower really stands 187 m, and everything built round the model
                # (palms, lamp posts, armour stone, buildings, waves) is sized against that, not against the mesh

# ---- The towers' materials ---------------------------------------------------------------------
# The game's mesh, re-dressed: real enamel discs on the spheres, weathered concrete shafts, a glazed
# gallery with mullions, and lamps that only burn at night. The roles are read off the materials the
# exporter wrote, never off their names, so a re-export with a different order still dresses right.
bpy.context.view_layer.update()
tower_meshes = [c for o in towers for c in [o] + list(o.children_recursive) if c.type == "MESH"]

def wbox(o):
    ps = [o.matrix_world @ Vector(v) for v in o.bound_box]
    lo = Vector(min(p[i] for p in ps) for i in range(3))
    hi = Vector(max(p[i] for p in ps) for i in range(3))
    return lo, hi

def pbsdf(mat):
    return next((n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None) if mat and mat.node_tree else None

def lin(hexcol, gain=1.0):
    c = [int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(gain * (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c) + (1.0,)

def role_of(mat):
    p = pbsdf(mat)
    if p is None:
        return None
    if any(l.from_node.bl_idname == "ShaderNodeTexImage" for l in p.inputs["Base Color"].links):
        return "mosaic"
    e, es = p.inputs["Emission Color"].default_value, p.inputs["Emission Strength"].default_value
    b = p.inputs["Base Color"].default_value
    if es > 0.0 and e[0] > 4 * max(e[1], e[2]):
        return "beacon"
    if es > 1.5:
        return "flood"
    if p.inputs["Metallic"].default_value > 0.4 and max(b[0], b[1], b[2]) < 0.05:
        return "glass"
    return None

roles = {}
for o in tower_meshes:
    for s in o.material_slots:
        r = role_of(s.material)
        if r:
            roles.setdefault(r, []).append(o)
# The shafts are whatever the tallest mesh is made of.
tallest = max(tower_meshes, key=lambda o: wbox(o)[1].z - wbox(o)[0].z)
shaft_mat = tallest.material_slots[0].material
roles["shaft"] = [o for o in tower_meshes if any(s.material == shaft_mat for s in o.material_slots)]
print("[towers] roles", {k: len(v) for k, v in roles.items()})

# Eight shades, dark to light, of the blues and sea greens the real discs are enamelled in. They are
# deeper than the game's swatches: enamel in full sun reads lighter than its swatch, and from the sea
# the spheres are plainly blue-green, never mint.
SHADES = ["#12395f", "#17507f", "#1f6b9c", "#2585ad", "#2f9db0", "#4fb3ad", "#86c5c0", "#b9cfd3"]
DISC_PITCH = 0.283 * m  # centre to centre, which puts the real count on the three spheres: about 41,000
# Under the sun the discs glitter; under a dozen flood lamps the same glitter is a rash of white
# specks, where a night exposure shows one broad sheen per lamp. So at night the discs lie truer and duller.
DISC_DOME = 0.08 if night else 0.18   # how far a disc's face bows out: the spread of the sun glints
DISC_TILT = 0.02 if night else 0.10   # each disc hangs a few degrees off true: the glitter
DISC_GLOSS = 0.32 if night else 0.06  # the enamel's roughness

def dress_mosaic(mat, radius, seed):
    """Enamelled steel discs, ring upon ring, drawn at their true density instead of the game's tile."""
    nt = mat.node_tree
    L = nt.links
    p = pbsdf(mat)
    for n in [n for n in nt.nodes if n.bl_idname in ("ShaderNodeTexImage", "ShaderNodeMapping", "ShaderNodeUVMap")]:
        nt.nodes.remove(n)
    # The discs sit hexagonally packed: rings DISC_PITCH * 0.866 apart, each ring holding as many
    # discs as fit round it, alternate rings half a disc out of step. A point belongs to the nearer of
    # the disc in its own ring and the disc in the ring beside it, which is what keeps them round.
    rows = max(8, round(math.pi * radius / (0.866 * DISC_PITCH)))
    uv = nt.nodes.new("ShaderNodeUVMap")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(uv.outputs["UV"], sep.inputs["Vector"])
    u, v = sep.outputs["X"], sep.outputs["Y"]
    vr = calc(nt, "MULTIPLY_ADD", v, rows, -0.5)   # ring r has its centre line at vr == r
    def ring_cell(r):
        lat = calc(nt, "SINE", calc(nt, "MULTIPLY", calc(nt, "ADD", r, 0.5), math.pi / rows))
        count = calc(nt, "MAXIMUM", calc(nt, "ROUND", calc(nt, "MULTIPLY", lat, 2 * rows * 0.866)), 6.0)
        uu = calc(nt, "MULTIPLY_ADD", u, count, calc(nt, "MULTIPLY", calc(nt, "FLOORED_MODULO", r, 2.0), 0.5))
        cx = calc(nt, "SUBTRACT", calc(nt, "FRACT", uu), 0.5)
        cy = calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", vr, r), 0.866)
        cd = calc(nt, "SQRT", calc(nt, "ADD", calc(nt, "MULTIPLY", cx, cx), calc(nt, "MULTIPLY", cy, cy)))
        return calc(nt, "FLOORED_MODULO", calc(nt, "FLOOR", uu), count), cx, cy, cd
    r_a = calc(nt, "MULTIPLY", calc(nt, "ROUND", calc(nt, "MULTIPLY", vr, 0.5)), 2.0)
    r_b = calc(nt, "MULTIPLY_ADD", calc(nt, "ROUND", calc(nt, "MULTIPLY_ADD", vr, 0.5, -0.5)), 2.0, 1.0)
    col_a, dx_a, dy_a, d_a = ring_cell(r_a)
    col_b, dx_b, dy_b, d_b = ring_cell(r_b)
    use_b = calc(nt, "LESS_THAN", d_b, d_a)
    def pick2(a_, b_):
        return calc(nt, "MULTIPLY_ADD", calc(nt, "SUBTRACT", b_, a_), use_b, a_)
    col, row, dx, dy = pick2(col_a, col_b), pick2(r_a, r_b), pick2(dx_a, dx_b), pick2(dy_a, dy_b)
    dist = calc(nt, "MINIMUM", d_a, d_b)
    cid = nt.nodes.new("ShaderNodeCombineXYZ")
    L.new(col, cid.inputs["X"])
    L.new(row, cid.inputs["Y"])
    cid.inputs["Z"].default_value = seed
    wn = nt.nodes.new("ShaderNodeTexWhiteNoise")
    wn.noise_dimensions = "3D"
    L.new(cid.outputs["Vector"], wn.inputs["Vector"])
    disc = smooth(nt, dist, 0.43, 0.49, 1.0, 0.0)
    # Colour: one of eight per disc, pulled along a slow spiral so the shades drift round the sphere
    # in bands the way the real cladding does, instead of television snow.
    drift = node(nt, "ShaderNodeTexNoise", ins={"Vector": node(nt, "ShaderNodeNewGeometry").outputs["Position"], "Scale": 0.12 / m, "Detail": 2.0}).outputs["Fac"]
    spiral = calc(nt, "SINE", calc(nt, "MULTIPLY", calc(nt, "ADD", calc(nt, "MULTIPLY_ADD", u, 9.0, calc(nt, "MULTIPLY", v, 4.0)), calc(nt, "MULTIPLY", drift, 0.6)), 2 * math.pi))
    pick = calc(nt, "MULTIPLY_ADD", spiral, 0.11, calc(nt, "MULTIPLY_ADD", wn.outputs["Value"], 0.44, calc(nt, "MULTIPLY_ADD", drift, 0.20, 0.19)))
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    while len(els) < len(SHADES):
        els.new(0.5)
    for i, hx in enumerate(SHADES):
        els[i].position = i / len(SHADES)
        els[i].color = lin(hx, 0.85)
    L.new(pick, ramp.inputs["Factor"])
    rgb = nt.nodes.new("ShaderNodeSeparateColor")
    L.new(wn.outputs["Color"], rgb.inputs["Color"])
    # Dust: this is Kuwait. The tops of the spheres carry a film of sand that dulls colour and gloss.
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    nsep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(geo.outputs["Normal"], nsep.inputs["Vector"])
    dust = calc(nt, "MULTIPLY", smooth(nt, nsep.outputs["Z"], 0.15, 1.0, 0.0, 1.0), 0.11)
    enamel = blend(nt, dust, ramp.outputs["Color"], (0.48, 0.455, 0.41, 1.0))
    base = blend(nt, disc, (0.030, 0.046, 0.058, 1.0), enamel)   # the mounting shows between the discs
    L.new(base, p.inputs["Base Color"])
    rough = calc(nt, "ADD", calc(nt, "MULTIPLY_ADD", rgb.outputs["Red"], 0.08, DISC_GLOSS), calc(nt, "MULTIPLY", dust, 0.5))
    L.new(calc(nt, "ADD", calc(nt, "MULTIPLY", disc, calc(nt, "SUBTRACT", rough, 0.85)), 0.85), p.inputs["Roughness"])
    p.inputs["Metallic"].default_value = 0.0        # vitreous enamel is glass over the steel: a dielectric
    p.inputs["IOR"].default_value = 1.52
    p.inputs["Emission Strength"].default_value = 0.0
    for l in list(p.inputs["Emission Color"].links):
        L.remove(l)
    # Normal: a shallow dome on each disc plus its own small tilt. No bump node: at three pixels a
    # disc a bump map only aliases, where this is exact at any distance.
    tan = vec(nt, "NORMALIZE", vec(nt, "CROSS_PRODUCT", (0.0, 0.0, 1.0), geo.outputs["Normal"]))
    bit = vec(nt, "CROSS_PRODUCT", geo.outputs["Normal"], tan)
    dome = vec(nt, "ADD", vec(nt, "SCALE", tan, scale=dx), vec(nt, "SCALE", bit, scale=dy))
    tilt = vec(nt, "SCALE", vec(nt, "SUBTRACT", wn.outputs["Color"], (0.5, 0.5, 0.5)), scale=DISC_TILT)
    bend = vec(nt, "ADD", vec(nt, "SCALE", dome, scale=DISC_DOME), tilt)
    nrm = vec(nt, "NORMALIZE", vec(nt, "ADD", geo.outputs["Normal"], vec(nt, "SCALE", bend, scale=disc)))
    L.new(nrm, p.inputs["Normal"])

def dress_concrete(mat):
    """White-painted slip-formed concrete: pour bands, rain streaks, grime where the spheres shelter it."""
    nt = mat.node_tree
    L = nt.links
    p = pbsdf(mat)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    blotch = nt.nodes.new("ShaderNodeTexNoise")
    blotch.inputs["Scale"].default_value = 0.09 / m
    blotch.inputs["Detail"].default_value = 5.0
    L.new(geo.outputs["Position"], blotch.inputs["Vector"])
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.6 / m, 1.6 / m, 0.035 / m)
    L.new(geo.outputs["Position"], mp.inputs["Vector"])
    streak = nt.nodes.new("ShaderNodeTexNoise")
    streak.inputs["Scale"].default_value = 1.0
    streak.inputs["Detail"].default_value = 4.0
    L.new(mp.outputs["Vector"], streak.inputs["Vector"])
    psep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(geo.outputs["Position"], psep.inputs["Vector"])
    lift = nt.nodes.new("ShaderNodeTexWhiteNoise")
    lift.noise_dimensions = "1D"
    L.new(calc(nt, "FLOOR", calc(nt, "DIVIDE", psep.outputs["Z"], 2.4 * m)), lift.inputs["W"])
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 4
    ao.inputs["Distance"].default_value = 9.0 * m
    shade = calc(nt, "MULTIPLY", calc(nt, "MULTIPLY_ADD", blotch.outputs["Factor"], 0.20, 0.84), calc(nt, "MULTIPLY_ADD", lift.outputs["Value"], 0.07, 0.94))
    shade = calc(nt, "MULTIPLY", shade, smooth(nt, streak.outputs["Factor"], 0.30, 0.62, 0.84, 1.0))
    paint = blend(nt, 1.0, (0.87, 0.855, 0.81), vec(nt, "SCALE", (1.0, 1.0, 1.0), scale=shade), "MULTIPLY")
    grime = smooth(nt, ao.outputs["AO"], 0.45, 0.95, 0.40, 0.0)
    L.new(blend(nt, grime, paint, (0.20, 0.17, 0.13, 1.0)), p.inputs["Base Color"])
    L.new(calc(nt, "MULTIPLY_ADD", blotch.outputs["Factor"], 0.20, 0.62), p.inputs["Roughness"])
    p.inputs["Emission Strength"].default_value = 0.0
    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 2.2 / m
    grain.inputs["Detail"].default_value = 6.0
    L.new(geo.outputs["Position"], grain.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.03 * m
    L.new(grain.outputs["Factor"], bump.inputs["Height"])
    L.new(bump.outputs["Normal"], p.inputs["Normal"])

def dress_glazing(mat, radius, glow):
    """The gallery: tinted panes between dark mullions, and at night the room behind them."""
    nt = mat.node_tree
    L = nt.links
    p = pbsdf(mat)
    panes = max(12, round(2 * math.pi * radius / (1.5 * rm)))
    uv = nt.nodes.new("ShaderNodeUVMap")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(uv.outputs["UV"], sep.inputs["Vector"])
    up = calc(nt, "MULTIPLY", sep.outputs["X"], panes)
    fu = calc(nt, "FRACT", up)
    across = calc(nt, "ABSOLUTE", calc(nt, "SUBTRACT", sep.outputs["Y"], 0.5))
    pane = calc(nt, "MULTIPLY", smooth(nt, calc(nt, "ABSOLUTE", calc(nt, "SUBTRACT", fu, 0.5)), 0.36, 0.40, 1.0, 0.0),
                 calc(nt, "MULTIPLY", smooth(nt, across, 0.38, 0.42, 1.0, 0.0), smooth(nt, across, 0.025, 0.05)))   # mullions, sill and head, a transom
    L.new(blend(nt, pane, (0.035, 0.035, 0.038, 1.0), (0.010, 0.030, 0.040, 1.0)), p.inputs["Base Color"])
    L.new(calc(nt, "MULTIPLY_ADD", pane, -0.36, 0.40), p.inputs["Roughness"])       # frames 0.40, glass 0.04
    p.inputs["Metallic"].default_value = 0.0
    p.inputs["IOR"].default_value = 1.85  # solar-control glass throws back about 9% head on, twice what clear glass does
    lit = nt.nodes.new("ShaderNodeTexWhiteNoise")
    lit.noise_dimensions = "1D"
    L.new(calc(nt, "FLOOR", up), lit.inputs["W"])
    # No two panes are glazed quite true, so each throws back its own piece of sky: a band of facets, not a hoop.
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    tan = vec(nt, "NORMALIZE", vec(nt, "CROSS_PRODUCT", (0.0, 0.0, 1.0), geo.outputs["Normal"]))
    skew = vec(nt, "SUBTRACT", lit.outputs["Color"], (0.5, 0.5, 0.5))
    off = vec(nt, "ADD", vec(nt, "SCALE", tan, scale=calc(nt, "MULTIPLY", node(nt, "ShaderNodeSeparateXYZ", ins={0: skew}).outputs["X"], 0.16)),
              vec(nt, "SCALE", (0.0, 0.0, 1.0), scale=calc(nt, "MULTIPLY", node(nt, "ShaderNodeSeparateXYZ", ins={0: skew}).outputs["Y"], 0.10)))
    L.new(vec(nt, "NORMALIZE", vec(nt, "ADD", geo.outputs["Normal"], vec(nt, "SCALE", off, scale=pane))), p.inputs["Normal"])
    room = calc(nt, "MULTIPLY", pane, calc(nt, "MULTIPLY_ADD", lit.outputs["Value"], 0.75, 0.25))
    room = calc(nt, "MULTIPLY", room, calc(nt, "MULTIPLY_ADD", sep.outputs["Y"], 0.7, 0.45))   # the ceiling lights sit high
    p.inputs["Emission Color"].default_value = (1.0, 0.62, 0.30, 1.0)
    L.new(calc(nt, "MULTIPLY", room, glow), p.inputs["Emission Strength"])

sphere_objs = sorted(roles.get("mosaic", []), key=lambda o: -o.dimensions.z)
for i, o in enumerate(sphere_objs):
    dress_mosaic(o.material_slots[0].material, 0.5 * o.dimensions.z, 7.0 * (i + 1))
dress_concrete(shaft_mat)
GLOW = 0.9 if night else 0.0
# The two galleries share one material in the game; each needs its own pane count, so each gets a copy.
for o, gmat in [(o, o.material_slots[0].material.copy()) for o in roles.get("glass", [])]:
    lo, hi = wbox(o)
    o.material_slots[0].material = gmat
    dress_glazing(gmat, 0.25 * ((hi.x - lo.x) + (hi.y - lo.y)), GLOW)
for o in roles.get("flood", [])[:1]:
    pbsdf(o.material_slots[0].material).inputs["Emission Strength"].default_value = 12.0 if night else 0.0
beacon_mat = roles["beacon"][0].material_slots[0].material if roles.get("beacon") else None
if beacon_mat:                           # red glass by day, when obstruction lights do not show; burning at night
    pbsdf(beacon_mat).inputs["Emission Strength"].default_value = 25.0 if night else 0.0
    pbsdf(beacon_mat).inputs["Base Color"].default_value = (0.12, 0.02, 0.02, 1.0)
    pbsdf(beacon_mat).inputs["Roughness"].default_value = 0.25
# Aircraft warning lights on the two lower spires as well: the model only carries the top one.
shafts = sorted(roles["shaft"], key=lambda o: -wbox(o)[1].z)
if beacon_mat:
    for o in shafts[1:]:
        lo, hi = wbox(o)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.0025 * H, location=((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z + 0.002 * H))
        bpy.context.active_object.data.materials.append(beacon_mat)

# ---- Water and shore ---------------------------------------------------------------------------
# The model's island becomes the head of a promontory with a sea wall, a corniche and a city behind.
rng = random.Random(11)
def rgb(c):
    return (c[0], c[1], c[2], 1.0)
def new_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    return mat, nt, nt.nodes["Principled BSDF"], nt.nodes["Material Output"]

# --- geography: one signed distance to the sea wall, shared by Python and by the shaders ---------
# The towers' own island becomes the head of a promontory (Ras Ajuza); a neck joins it to a rounded
# cape (Kuwait City) that lies behind the towers and a little to the right of the default view.
Lx, Ly = compass(LAND_BEARING).x, compass(LAND_BEARING).y     # towards the land
HEAD_A, HEAD_B = 55.0 * m, 81.0 * m      # head ellipse (x, y): the model's island is 40 x 66, so a 15 m ring of promenade
NECK_R, D0, CAPE_R = 36.0 * m, 190.0 * m, 900.0 * m
ZT = 2.7 * m                             # ground level: just over the model's island rim (2.6 m), under its plaza (3.2 m)
def smin(a, b, k_):                      # the same formula as the Math node's SMOOTH_MIN
    h = max(k_ - abs(a - b), 0.0) / k_
    return min(a, b) - h * h * h * k_ / 6.0
def shore(x, y):                         # > 0 over the sea, < 0 on land, 0 on the sea wall's top edge
    u, v = x * Lx + y * Ly, y * Lx - x * Ly
    head = (math.hypot(x / HEAD_A, y / HEAD_B) - 1.0) * HEAD_A
    neck = math.hypot(min(u, 0.0), v) - NECK_R
    cape = math.hypot(min(u - (D0 + CAPE_R), 0.0), v) - CAPE_R
    return smin(smin(head, neck, 40.0 * m), cape, 70.0 * m)
def shore_nodes(nt):
    s = node(nt, "ShaderNodeSeparateXYZ", ins={0: node(nt, "ShaderNodeNewGeometry").outputs["Position"]})
    x, y = s.outputs["X"], s.outputs["Y"]
    def hyp(a, b):
        return calc(nt, "SQRT", calc(nt, "ADD", calc(nt, "MULTIPLY", a, a), calc(nt, "MULTIPLY", b, b)))
    u = calc(nt, "ADD", calc(nt, "MULTIPLY", x, Lx), calc(nt, "MULTIPLY", y, Ly))
    v = calc(nt, "SUBTRACT", calc(nt, "MULTIPLY", y, Lx), calc(nt, "MULTIPLY", x, Ly))
    head = calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", hyp(calc(nt, "DIVIDE", x, HEAD_A), calc(nt, "DIVIDE", y, HEAD_B)), 1.0), HEAD_A)
    neck = calc(nt, "SUBTRACT", hyp(calc(nt, "MINIMUM", u, 0.0), v), NECK_R)
    cape = calc(nt, "SUBTRACT", hyp(calc(nt, "MINIMUM", calc(nt, "SUBTRACT", u, D0 + CAPE_R), 0.0), v), CAPE_R)
    return calc(nt, "SMOOTH_MIN", calc(nt, "SMOOTH_MIN", head, neck, 40.0 * m), cape, 70.0 * m)
def grad(x, y, e=0.5):
    gx, gy = shore(x + e, y) - shore(x - e, y), shore(x, y + e) - shore(x, y - e)
    l = math.hypot(gx, gy) or 1.0
    return gx / l, gy / l
def project(x, y):
    for _ in range(10):
        d_ = shore(x, y)
        gx, gy = grad(x, y)
        x, y = x - d_ * gx, y - d_ * gy
    return x, y
# Walk the sea wall from far inland on one flank, round the cape and the promontory, to far inland on the other.
BACK = D0 + CAPE_R + 3000.0 * m
x, y = project(BACK * Lx + CAPE_R * Ly, BACK * Ly - CAPE_R * Lx)
wall = []                                # (x, y, outward normal x, y, distance along the wall)
run = 0.0
WALK_LIMIT = 20000
walked = False
for _ in range(WALK_LIMIT):
    gx, gy = grad(x, y)
    wall.append((x, y, gx, gy, run))
    ds = 2.5 * m if math.hypot(x, y) < 460.0 * m else 25.0 * m
    x, y = project(x + gy * ds, y - gx * ds)
    run += ds
    if x * Lx + y * Ly > BACK and y * Lx - x * Ly > 0.0:
        walked = True
        break
if not walked:
    # The sea wall did not reach the far end inside the step limit: the coast is cut short.
    raise RuntimeError(f"[towers] sea wall walk stopped at {WALK_LIMIT} steps, {run:.0f} m, before the far end")
print(f"[towers] sea wall {len(wall)} points, {run:.0f} m")

def add_mesh(name, verts, faces, mats, face_mat=None, uvs=None, cols=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for mat in mats:
        me.materials.append(mat)
    if face_mat:
        me.polygons.foreach_set("material_index", face_mat)
    if uvs:
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", [c for p in uvs for c in p])
    if cols:                             # four numbers per face corner, for a shader to read
        me.color_attributes.new("tag", "FLOAT_COLOR", "CORNER").data.foreach_set("color", [c for p in cols for c in p])
    me.update()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob

# --- the sea ----------------------------------------------------------------------
sea, nt, sb, out = new_mat("sea")
pos = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
dist = node(nt, "ShaderNodeCameraData").outputs["View Distance"]
d = shore_nodes(nt)
# Three scales of wave in real metres: a long low swell, a short wind chop in two crossing trains with
# peaked crests, and capillary ripple right under the lens. Each is stretched along its crests.
wind = math.atan2(compass(WIND_BEARING).y, compass(WIND_BEARING).x)
def waves(size_along, size_across, turn, detail):
    mp = node(nt, "ShaderNodeMapping", {"vector_type": "TEXTURE"}, {"Vector": pos, "Rotation": (0.0, 0.0, wind + turn), "Scale": (size_along, size_across, size_across)})
    return node(nt, "ShaderNodeTexNoise", {"noise_dimensions": "3D"}, {"Vector": mp.outputs["Vector"], "Scale": 1.0, "Detail": detail, "Roughness": 0.55, "Distortion": 0.3}).outputs["Fac"]
def peaked(h):                           # round lumps into wavelets: a sharp crest wherever the noise crosses its middle
    return calc(nt, "SUBTRACT", 1.0, calc(nt, "ABSOLUTE", calc(nt, "MULTIPLY_ADD", h, 2.0, -1.0)))
swell = waves(11.0 * rm, 4.0 * rm, 0.0, 2.0)
swell = calc(nt, "MULTIPLY_ADD", peaked(swell), 0.4, swell)
chop = calc(nt, "MULTIPLY_ADD", peaked(waves(1.1 * rm, 0.45 * rm, math.radians(-50.0), 3.0)), 0.7, peaked(waves(1.5 * rm, 0.6 * rm, math.radians(55.0), 3.0)))
ripple = waves(0.40 * rm, 0.16 * rm, math.radians(15.0), 2.0)
# Far away the waves are smaller than a pixel: fade the bump out and let roughness stand in for it,
# which keeps the sun's glitter path wide and smooth instead of noisy. A night photograph is a long
# exposure, which blurs the chop: less bump and more roughness, so the lamps draw broken streaks.
calm = 0.6 if night else 1.0
# The wind does not blow evenly: long slicks of smoother water lie between ruffled patches, and it is
# those bands, far more than any single wave, that a sea shows at a distance.
slick_at = node(nt, "ShaderNodeMapping", {"vector_type": "TEXTURE"}, {"Vector": pos, "Rotation": (0.0, 0.0, wind + math.radians(65.0)), "Scale": (260.0 * rm, 55.0 * rm, 55.0 * rm)})
ruffle = smooth(nt, node(nt, "ShaderNodeTexNoise", ins={"Vector": slick_at.outputs["Vector"], "Scale": 1.0, "Detail": 4.0, "Roughness": 0.6, "Distortion": 0.8}).outputs["Fac"], 0.32, 0.68, 0.35, 1.0)
b1 = node(nt, "ShaderNodeBump", ins={"Height": swell, "Distance": 0.40 * rm, "Strength": smooth(nt, dist, 500.0 * m, 5000.0 * m, 1.0, 0.0)})
b2 = node(nt, "ShaderNodeBump", ins={"Height": chop, "Distance": 0.20 * rm, "Strength": calc(nt, "MULTIPLY", smooth(nt, dist, 200.0 * m, 3500.0 * m, calm, 0.0), ruffle), "Normal": b1.outputs["Normal"]})
b3 = node(nt, "ShaderNodeBump", ins={"Height": ripple, "Distance": 0.02 * rm, "Strength": calc(nt, "MULTIPLY", smooth(nt, dist, 30.0 * m, 350.0 * m, calm, 0.0), ruffle), "Normal": b2.outputs["Normal"]})
rough = calc(nt, "MULTIPLY", smooth(nt, dist, 90.0 * m, 4000.0 * m, 0.06 if night else 0.02, 0.18 if night else 0.15), calc(nt, "MULTIPLY_ADD", ruffle, 1.1, 0.20))
# Body colour: turquoise over the sandy shallows by the wall, deep blue-green offshore, in uneven patches.
patch = node(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (55.0 * m), "Detail": 3.0}).outputs["Fac"]
shallow = calc(nt, "MULTIPLY", smooth(nt, d, 3.0 * m, 320.0 * m, 1.0, 0.0), smooth(nt, patch, 0.30, 0.70, 0.45, 1.0))
cr = node(nt, "ShaderNodeValToRGB", ins={0: shallow})
dim = 0.10 if night else (0.75 if morning else 1.0)
stops = [(0.0, (0.006, 0.052, 0.078)), (0.45, (0.013, 0.130, 0.145)), (0.85, (0.048, 0.310, 0.275)), (1.0, (0.170, 0.380, 0.290))]
cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = stops[0][0], stops[-1][0]
for p_, c_ in stops[1:-1]:
    cr.color_ramp.elements.new(p_)
for el, (p_, c_) in zip(cr.color_ramp.elements, stops):
    el.color = rgb([ch * dim for ch in c_])
# A broken line of foam where the water meets the rocks.
fn = node(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (3.5 * rm), "Detail": 3.0}).outputs["Fac"]
foam = calc(nt, "MULTIPLY", smooth(nt, d, 4.0 * m, 9.5 * m, 0.7, 0.0), smooth(nt, fn, 0.22, 0.70))
nt.links.new(blend(nt, foam, cr.outputs["Color"], rgb([0.60 * max(dim, 0.25)] * 3)), sb.inputs["Base Color"])
nt.links.new(lerp(nt, foam, rough, 0.5), sb.inputs["Roughness"])
nt.links.new(b3.outputs["Normal"], sb.inputs["Normal"])
sb.inputs["IOR"].default_value = 1.333
bpy.ops.mesh.primitive_plane_add(size=1000.0 * H, location=(0, 0, 0))
bpy.context.active_object.data.materials.append(sea)

# --- land: ground, parapet, rock armour -----------------------------------------------------------
# Ground: zoned by distance from the wall. Promenade paving, then lawn, then the Gulf Road, then the city.
ground, nt, gb, out = new_mat("ground")
pos = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
w_in = calc(nt, "MULTIPLY", shore_nodes(nt), -1.0)
gn = node(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (6.0 * rm), "Detail": 4.0}).outputs["Fac"]
paving = node(nt, "ShaderNodeTexBrick", ins={"Vector": pos, "Scale": 1.0 / (2.4 * rm), "Color1": rgb((0.56, 0.50, 0.42)), "Color2": rgb((0.47, 0.42, 0.36)), "Mortar": rgb((0.30, 0.27, 0.24)), "Mortar Size": 0.012}).outputs["Color"]
lawn = blend(nt, gn, rgb((0.045, 0.110, 0.022)), rgb((0.090, 0.170, 0.040)))
road = blend(nt, gn, rgb((0.030, 0.030, 0.032)), rgb((0.050, 0.050, 0.052)))
city = blend(nt, gn, rgb((0.300, 0.250, 0.190)), rgb((0.420, 0.370, 0.300)))
gcol = blend(nt, smooth(nt, w_in, 9.0 * rm, 10.0 * rm), paving, lawn)
gcol = blend(nt, smooth(nt, w_in, 30.0 * rm, 30.6 * rm), gcol, road)
gcol = blend(nt, smooth(nt, w_in, 52.0 * rm, 52.6 * rm), gcol, city)
nt.links.new(gcol, gb.inputs["Base Color"])
gb.inputs["Roughness"].default_value = 0.85
# The ground is one polygon inside the wall's parapet.
INSET = 0.45 * rm
rim = [(x - gx * INSET, y - gy * INSET, ZT) for x, y, gx, gy, _ in wall]
add_mesh("ground", rim, [list(range(len(rim) - 1, -1, -1))], [ground])

# Rock: grey armour stone, each boulder its own shade, dark and glossy where the sea wets it.
rock, nt, rb, out = new_mat("rock")
geo = node(nt, "ShaderNodeNewGeometry")
rn = node(nt, "ShaderNodeTexNoise", ins={"Vector": geo.outputs["Position"], "Scale": 1.0 / (0.5 * rm), "Detail": 5.0}).outputs["Fac"]
shade = lerp(nt, 0.5, rn, geo.outputs["Random Per Island"])
rcol = blend(nt, shade, rgb((0.045, 0.042, 0.038)), rgb((0.210, 0.190, 0.165)))
# The gaps between the stones are dark holes: occlusion paints them in, which lighting alone is too soft to do.
crevice = node(nt, "ShaderNodeAmbientOcclusion", {"samples": 3}, {"Distance": 1.2 * rm}).outputs["AO"]
rcol = blend(nt, 1.0, rcol, vec(nt, "SCALE", (1.0, 1.0, 1.0), scale=smooth(nt, crevice, 0.30, 0.90, 0.25, 1.0)), "MULTIPLY")
# The tide's mark: wet and dark for the first metre and a half above the water, green with weed lower down.
rock_z = node(nt, "ShaderNodeSeparateXYZ", ins={0: geo.outputs["Position"]}).outputs["Z"]
wet = smooth(nt, rock_z, 0.3 * rm, 1.6 * rm, 1.0, 0.0)
weed = smooth(nt, rock_z, 0.15 * rm, 0.9 * rm, 0.7, 0.0)
nt.links.new(blend(nt, weed, blend(nt, wet, rcol, blend(nt, 0.3, rgb((0.020, 0.024, 0.018)), rcol)), rgb((0.018, 0.028, 0.012))), rb.inputs["Base Color"])
nt.links.new(lerp(nt, wet, 0.88, 0.38), rb.inputs["Roughness"])
nt.links.new(node(nt, "ShaderNodeBump", ins={"Height": rn, "Distance": 0.06 * rm, "Strength": 1.0}).outputs["Normal"], rb.inputs["Normal"])
concrete, nt, cb, out = new_mat("concrete")
cb.inputs["Base Color"].default_value = (0.50, 0.48, 0.44, 1)
cb.inputs["Roughness"].default_value = 0.8
# The wall in section, lofted along the outline: parapet inside face, top, outside face, then the
# armour slope down under the water. (offset out from the wall, height, material)
SLOPE_OUT, SLOPE_TOP, SLOPE_FOOT = 8.5 * m, ZT - 1.0 * rm, -1.5 * m
section = [(-INSET, ZT, 0), (-INSET, ZT + 0.85 * rm, 0), (0.0, ZT + 0.85 * rm, 0), (0.0, SLOPE_TOP, 1), (SLOPE_OUT, SLOPE_FOOT, 1)]
V, F, FM = [], [], []
for x, y, gx, gy, _ in wall:
    V += [(x + gx * o, y + gy * o, z) for o, z, _ in section]
ns = len(section)
for i in range(len(wall) - 1):
    for j in range(ns - 1):
        a = i * ns + j
        F.append((a, a + ns, a + ns + 1, a + 1))
        FM.append(section[j + 1][2])
add_mesh("seawall", V, F, [concrete, rock], FM)
# Boulders on the slope: quarried armour stone about 1.5 m across, six rows near the towers and
# bigger sparse low-poly ones along the far coast.
def ico(subdiv):                         # a unit icosphere's points and triangles, to stamp out as boulders
    b_ = bmesh.new()
    bmesh.ops.create_icosphere(b_, subdivisions=subdiv, radius=1.0)
    b_.verts.index_update()
    vs, fs = [v_.co.copy() for v_ in b_.verts], [tuple(v_.index for v_ in f.verts) for f in b_.faces]
    b_.free()
    return vs, fs
ICO = {True: ico(2), False: ico(1)}
V, F = [], []
nrock = 0
for i in range(len(wall) - 1):
    x0, y0, gx, gy, s0 = wall[i]
    x1, y1, _, _, s1 = wall[i + 1]
    near = math.hypot(x0, y0) < 320.0 * m
    if not near and math.hypot(x0, y0) > 1100.0 * m:
        continue
    step = 1.6 * rm if near else 3.6 * rm
    for k_ in range(int(s0 / step) + 1, int(s1 / step) + 1):          # every `step` metres of wall
        t = (k_ * step - s0) / (s1 - s0)
        for row in range(6 if near else 4):
            o = (0.8 + row * (1.75 if near else 2.6) + rng.uniform(-0.5, 0.5)) * rm
            r = rng.uniform(0.6, 1.0) * (1.0 + 0.10 * row) * (1.0 if near else 1.5) * rm
            px = x0 + (x1 - x0) * t + gx * o + rng.uniform(-0.5, 0.5) * rm
            py = y0 + (y1 - y0) * t + gy * o + rng.uniform(-0.5, 0.5) * rm
            pz = SLOPE_TOP + (SLOPE_FOOT - SLOPE_TOP) * o / SLOPE_OUT + rng.uniform(0.0, 0.35) * r
            mat4 = Matrix.Translation((px, py, pz)) @ Euler([rng.uniform(0.0, 6.283) for _ in range(3)]).to_matrix().to_4x4() @ Matrix.Diagonal((r, r * rng.uniform(0.65, 0.95), r * rng.uniform(0.5, 0.75), 1.0))
            vs, fs = ICO[near]
            base = len(V)
            V.extend(mat4 @ (v_ * rng.uniform(0.6, 1.3)) for v_ in vs)           # knock the corners about: quarried, not rolled
            F.extend((a + base, b + base, c + base) for a, b, c in fs)
            nrock += 1
add_mesh("rocks", V, F, [rock])
print(f"[towers] {nrock} boulders, {len(F)} faces")

# --- corniche furniture: date palms and lamp posts, each kind one merged mesh ---------------------
def along(offset_in, spacing, max_r, phase=0.0, min_r=0.0):
    """Points every `spacing` metres along the wall, `offset_in` metres inland of it."""
    pts = []
    for i in range(len(wall) - 1):
        x0, y0, gx, gy, s0 = wall[i]
        x1, y1, _, _, s1 = wall[i + 1]
        for k_ in range(int((s0 - phase) / spacing) + 1, int((s1 - phase) / spacing) + 1):
            t = (k_ * spacing + phase - s0) / (s1 - s0)
            px, py = x0 + (x1 - x0) * t - gx * offset_in, y0 + (y1 - y0) * t - gy * offset_in
            if min_r <= math.hypot(px, py) < max_r and shore(px, py) < -0.6 * offset_in:
                pts.append((px, py, gx, gy))
    return pts

bark, nt, kb, out = new_mat("bark")
kb.inputs["Base Color"].default_value = (0.11, 0.08, 0.055, 1)
kb.inputs["Roughness"].default_value = 0.95
# Fronds: a strip with the leaflets cut out of it by alpha, so a 20-quad frond reads as a feather.
frond, nt, fb, out = new_mat("frond")
uv = node(nt, "ShaderNodeSeparateXYZ", ins={0: node(nt, "ShaderNodeUVMap").outputs["UV"]})
across = calc(nt, "ABSOLUTE", uv.outputs["Y"])
leaflet = calc(nt, "GREATER_THAN", calc(nt, "FRACT", calc(nt, "MULTIPLY", calc(nt, "ADD", uv.outputs["X"], calc(nt, "MULTIPLY", across, 0.45 * rm)), 4.5 / rm)), 0.45)
nt.links.new(calc(nt, "MAXIMUM", leaflet, calc(nt, "LESS_THAN", across, 0.10)), fb.inputs["Alpha"])
nt.links.new(blend(nt, across, rgb((0.060, 0.105, 0.030)), rgb((0.035, 0.085, 0.022))), fb.inputs["Base Color"])
fb.inputs["Roughness"].default_value = 0.45
V, F, FM, UV = [], [], [], []
def quad(a, b, c, d_, mat_i, uvs=((0, 0),) * 4):
    F.append((a, b, c, d_))
    FM.append(mat_i)
    UV.extend(uvs)
def palm(px, py, height):
    lean = rng.uniform(0.0, 6.283)
    bend = rng.uniform(0.0, 0.09) * height
    rings = []
    for k_ in range(6):                                  # trunk: five tapering six-sided segments
        t = k_ / 5.0
        cx, cy, r = px + math.cos(lean) * bend * t * t, py + math.sin(lean) * bend * t * t, (0.30 - 0.11 * t) * rm
        rings.append(len(V))
        V.extend((cx + math.cos(a * 1.0472) * r, cy + math.sin(a * 1.0472) * r, ZT + height * t) for a in range(6))
    for k_ in range(5):
        for a in range(6):
            b = (a + 1) % 6
            quad(rings[k_] + a, rings[k_] + b, rings[k_ + 1] + b, rings[k_ + 1] + a, 0)
    top = Vector((px + math.cos(lean) * bend, py + math.sin(lean) * bend, ZT + height))
    nfr = 22
    for i in range(nfr):                                 # crown: young fronds upright, old ones hanging
        phi = i * 2.39996 + rng.uniform(-0.3, 0.3)
        elev = math.radians(78.0 - 110.0 * (i / (nfr - 1)) ** 0.9 + rng.uniform(-8.0, 8.0))
        droop = math.radians(rng.uniform(55.0, 95.0))
        length = rng.uniform(3.3, 4.6) * rm
        side = Vector((-math.sin(phi), math.cos(phi), 0.0))
        p = top.copy()
        base = len(V)
        for k_ in range(6):
            t = k_ / 5.0
            e = elev - droop * t ** 1.5
            dirv = Vector((math.cos(phi) * math.cos(e), math.sin(phi) * math.cos(e), math.sin(e)))
            up = side.cross(dirv)
            wdt = 0.62 * rm * math.sin(math.pi * (0.12 + 0.88 * t)) ** 0.7
            V.extend((tuple(p - side * wdt * 0.9 + up * wdt * 0.42), tuple(p), tuple(p + side * wdt * 0.9 + up * wdt * 0.42)))
            p += dirv * (length / 5.0)
        for k_ in range(5):
            a, u0, u1 = base + k_ * 3, k_ / 5.0 * length, (k_ + 1) / 5.0 * length
            quad(a, a + 1, a + 4, a + 3, 1, ((u0, -1), (u0, 0), (u1, 0), (u1, -1)))
            quad(a + 1, a + 2, a + 5, a + 4, 1, ((u0, 0), (u0, 1), (u1, 1), (u1, 0)))
# Planted the way a park is: in groups of mixed ages with gaps between them, not one tree every 15 m.
tower_feet = [((wbox(o)[0].x + wbox(o)[1].x) / 2, (wbox(o)[0].y + wbox(o)[1].y) / 2) for o in shafts]
# The game's low building at the main tower's foot (a wide mesh one storey high), which nothing may be planted in.
podiums = [c for c in tower_meshes if 4.0 * m <= (wbox(c)[1] - wbox(c)[0]).z < 9.0 * m and min((wbox(c)[1] - wbox(c)[0]).x, (wbox(c)[1] - wbox(c)[0]).y) > 25.0 * m]
def plantable(x, y, clear=9.0 * m):
    if any(math.hypot(x - fx, y - fy) < clear for fx, fy in tower_feet):
        return False
    return not any(wbox(c)[0].x - 2.0 * rm < x < wbox(c)[1].x + 2.0 * rm and wbox(c)[0].y - 2.0 * rm < y < wbox(c)[1].y + 2.0 * rm for c in podiums)
npalm = 0
def grove(points, fewest, most, spread, h_lo, h_hi, skip):
    global npalm
    for px, py, _, _ in points:
        if rng.random() < skip:
            continue
        for _ in range(rng.randint(fewest, most)):
            a, r_ = rng.uniform(0.0, 6.283), spread * math.sqrt(rng.random())
            qx, qy = px + math.cos(a) * r_, py + math.sin(a) * r_
            if shore(qx, qy) < -2.5 * rm and plantable(qx, qy):
                palm(qx, qy, rng.uniform(h_lo, h_hi) * rm)
                npalm += 1
grove(along(7.0 * rm, 26.0 * rm, 175.0 * m), 2, 5, 5.0 * rm, 5.5, 13.0, 0.15)
grove(along(4.0 * rm, 12.0 * rm, 175.0 * m, phase=5.0 * rm), 1, 1, 1.5 * rm, 4.0, 6.5, 0.35)     # young ones by the promenade
grove(along(13.0 * rm, 30.0 * rm, 950.0 * m, min_r=175.0 * m), 1, 3, 5.0 * rm, 6.0, 13.0, 0.2)
grove(along(41.0 * rm, 36.0 * rm, 950.0 * m, phase=9.0 * rm, min_r=230.0 * m), 1, 3, 5.0 * rm, 6.0, 12.0, 0.2)
add_mesh("palms", V, F, [bark, frond], FM, UV)
print(f"[towers] {npalm} palms, {len(F)} faces")

# The park round the towers is green: a clipped hedge where the promenade meets the lawn, and broad
# shade trees on the lawn behind it. From the sea they are what hides the foot of the model.
foliage, nt, lb, out = new_mat("foliage")
geo = node(nt, "ShaderNodeNewGeometry")
leaf = node(nt, "ShaderNodeTexNoise", ins={"Vector": geo.outputs["Position"], "Scale": 1.0 / (0.7 * rm), "Detail": 4.0}).outputs["Fac"]
nt.links.new(blend(nt, lerp(nt, 0.55, leaf, geo.outputs["Random Per Island"]), rgb((0.012, 0.032, 0.009)), rgb((0.046, 0.095, 0.024))), lb.inputs["Base Color"])
lb.inputs["Roughness"].default_value = 0.6
nt.links.new(node(nt, "ShaderNodeBump", ins={"Height": leaf, "Distance": 0.45 * rm, "Strength": 1.0}).outputs["Normal"], lb.inputs["Normal"])
GV, GF, GM = [], [], []
def clump(cx, cy, cz, rx, ry, rz, fine):
    vs, fs = ICO[fine]
    base = len(GV)
    mat4 = Matrix.Translation((cx, cy, cz)) @ Euler((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0.0, 6.283))).to_matrix().to_4x4() @ Matrix.Diagonal((rx, ry, rz, 1.0))
    GV.extend(mat4 @ (v_ * rng.uniform(0.82, 1.18)) for v_ in vs)
    GF.extend((a + base, b + base, c + base) for a, b, c in fs)
    GM.extend([1] * len(fs))
def tree(px, py, fine):
    trunk_h, r = rng.uniform(1.0, 1.8) * rm, rng.uniform(2.8, 4.2) * rm
    base = len(GV)
    for z in (ZT, ZT + trunk_h + 0.5 * r):
        GV.extend(Vector((px + math.cos(a * 1.2566) * 0.22 * rm, py + math.sin(a * 1.2566) * 0.22 * rm, z)) for a in range(5))
    for a in range(5):
        GF.append((base + a, base + (a + 1) % 5, base + 5 + (a + 1) % 5, base + 5 + a))
        GM.append(0)
    for k_ in range(rng.randint(8, 11)):                 # a crown is many overlapping masses of leaf, wider than it is tall
        a, off = rng.uniform(0.0, 6.283), rng.uniform(0.1, 1.0) * r
        rr = r * rng.uniform(0.32, 0.58)
        clump(px + math.cos(a) * off, py + math.sin(a) * off, ZT + trunk_h + r * (0.25 + rng.uniform(0.0, 0.75) * (1.0 - 0.5 * off / r)), rr, rr, rr * rng.uniform(0.6, 0.85), fine)
ntree = 0
for px, py, gx, gy in along(9.5 * rm, 1.7 * rm, 175.0 * m):
    r = rng.uniform(0.85, 1.25) * rm
    clump(px, py, ZT + 0.45 * r, r, r, 0.8 * r, False)
for px, py, gx, gy in along(18.0 * rm, 8.0 * rm, 175.0 * m) + along(20.0 * rm, 14.0 * rm, 950.0 * m, phase=3.0 * rm, min_r=175.0 * m):
    off = rng.uniform(-6.5, 6.5) * rm
    qx, qy = px - gx * off, py - gy * off
    if rng.random() < 0.35 or shore(qx, qy) > -10.5 * rm or not plantable(qx, qy, 16.0 * m):   # clear of the flood lamps at each foot
        continue
    tree(qx, qy, math.hypot(qx, qy) < 175.0 * m)
    ntree += 1
add_mesh("planting", GV, GF, [bark, foliage], GM).data.polygons.foreach_set("use_smooth", [True] * len(GF))
print(f"[towers] {ntree} trees, {len(GF)} faces of planting")

# Lamp posts: a 9 m pole with two arms along the promenade. The heads glow at night; the light they
# cast comes from point lamps that share one datablock, so the light tree samples them cheaply.
pole, nt, pb, out = new_mat("pole")
pb.inputs["Base Color"].default_value = (0.10, 0.11, 0.12, 1)
pb.inputs["Metallic"].default_value = 0.6
pb.inputs["Roughness"].default_value = 0.5
SODIUM = (1.0, 0.60, 0.24)
glow, nt, eb, out = new_mat("lamp-head")
eb.inputs["Base Color"].default_value = (0.75, 0.75, 0.72, 1)
eb.inputs["Emission Color"].default_value = rgb(SODIUM)
eb.inputs["Emission Strength"].default_value = 25.0 if night else 0.0
glow.cycles.emission_sampling = "NONE"
V, F, FM = [], [], []
def box(cx, cy, cz, hx, hy, hz, ax, ay, mat_i):          # a box with its x axis along the unit vector (ax, ay)
    b = len(V)
    for sx, sy, sz in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)):
        V.append((cx + ax * sx * hx - ay * sy * hy, cy + ay * sx * hx + ax * sy * hy, cz + sz * hz))
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        F.append(tuple(b + i for i in f))
        FM.append(mat_i)
LAMP_H = 9.0 * rm
lamp_pts = along(3.5 * rm, 30.0 * rm, 175.0 * m, phase=7.0 * rm) + along(4.0 * rm, 34.0 * rm, 950.0 * m, phase=5.0 * rm, min_r=175.0 * m) + along(47.0 * rm, 42.0 * rm, 950.0 * m, phase=20.0 * rm, min_r=230.0 * m)
for px, py, gx, gy in lamp_pts:
    tx, ty = -gy, gx                                     # along the wall
    box(px, py, ZT + LAMP_H / 2, 0.09 * rm, 0.09 * rm, LAMP_H / 2, tx, ty, 0)
    box(px, py, ZT + LAMP_H, 1.25 * rm, 0.05 * rm, 0.05 * rm, tx, ty, 0)
    for sgn in (-1.0, 1.0):
        box(px + tx * sgn * 1.3 * rm, py + ty * sgn * 1.3 * rm, ZT + LAMP_H - 0.02 * rm, 0.38 * rm, 0.16 * rm, 0.07 * rm, tx, ty, 1)
add_mesh("lamps", V, F, [pole, glow], FM)
if night:
    lamp_light = bpy.data.lights.new("corniche", "POINT")
    lamp_light.energy, lamp_light.color, lamp_light.shadow_soft_size = 2600.0 * rm * rm, SODIUM, 0.25 * rm
    for px, py, _, _ in lamp_pts:
        if math.hypot(px, py) < 520.0 * m:
            lo = bpy.data.objects.new("corniche", lamp_light)
            sc.collection.objects.link(lo)
            lo.location = (px, py, ZT + LAMP_H - 0.35 * rm)
print(f"[towers] {len(lamp_pts)} lamp posts")

# --- the city behind: a street grid, low by the shore and rising inland to the towers of Sharq ----
# The nearest block stands 600 m back from the sea wall, so the air softens all of it. Windows come
# from the walls' UVs, which are in metres, and every building carries four numbers of its own in
# the "tag" attribute: curtain wall or masonry, its shade, ribbon or punched windows, and how much of
# it is lit at night. u also carries the building's number (x 256), so each gets its own pattern.
FLOOR = 3.4 * rm
city_m, nt, yb, out = new_mat("city")
uv = node(nt, "ShaderNodeSeparateXYZ", ins={0: node(nt, "ShaderNodeUVMap").outputs["UV"]})
tag = node(nt, "ShaderNodeVertexColor", {"layer_name": "tag"})
tags = node(nt, "ShaderNodeSeparateColor", ins={0: tag.outputs["Color"]})
glass, tone, occupied = tags.outputs["Red"], tags.outputs["Green"], tag.outputs["Alpha"]
ribbon = calc(nt, "GREATER_THAN", tags.outputs["Blue"], 0.5)
def per_kind(punched, ribboned, glazed):
    return lerp(nt, glass, lerp(nt, ribbon, punched, ribboned), glazed)
u_, v_ = calc(nt, "DIVIDE", uv.outputs["X"], per_kind(2.4 * rm, 1.5 * rm, 1.5 * rm)), calc(nt, "DIVIDE", uv.outputs["Y"], FLOOR)
fu, fv = calc(nt, "FRACT", u_), calc(nt, "FRACT", v_)
win = calc(nt, "MULTIPLY", calc(nt, "LESS_THAN", calc(nt, "ABSOLUTE", calc(nt, "SUBTRACT", fu, 0.5)), per_kind(0.25, 0.44, 0.46)),
           calc(nt, "LESS_THAN", calc(nt, "ABSOLUTE", calc(nt, "SUBTRACT", fv, per_kind(0.56, 0.60, 0.53))), per_kind(0.26, 0.20, 0.41)))
upper = calc(nt, "GREATER_THAN", v_, 1.0)                                  # not the roof (v < 0), not the ground floor
win = calc(nt, "MULTIPLY", win, upper)
cell = node(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "2D"}, {"Vector": node(nt, "ShaderNodeCombineXYZ", ins={"X": calc(nt, "FLOOR", u_), "Y": calc(nt, "FLOOR", v_)}).outputs["Vector"]})
number = calc(nt, "FLOOR", calc(nt, "DIVIDE", uv.outputs["X"], 256.0 * rm))
streak = node(nt, "ShaderNodeTexNoise", ins={"Vector": node(nt, "ShaderNodeNewGeometry").outputs["Position"], "Scale": 1.0 / (8.0 * rm), "Detail": 3.0}).outputs["Fac"]
slab = calc(nt, "MULTIPLY", calc(nt, "LESS_THAN", fv, 0.08), upper)       # the floor edges show as fine dark lines
masonry = blend(nt, tone, rgb((0.34, 0.28, 0.21)), rgb((0.66, 0.64, 0.60)))
wallc = blend(nt, glass, masonry, rgb((0.10, 0.13, 0.16)))                # a curtain wall's spandrels and mullions are dark
wallc = blend(nt, 1.0, wallc, vec(nt, "SCALE", (1.0, 1.0, 1.0), scale=calc(nt, "MULTIPLY", smooth(nt, streak, 0.3, 0.7, 0.85, 1.0), calc(nt, "MULTIPLY_ADD", slab, -0.25, 1.0))), "MULTIPLY")
pane = blend(nt, glass, rgb((0.07, 0.10, 0.13)), blend(nt, tone, rgb((0.09, 0.16, 0.23)), rgb((0.42, 0.49, 0.50))))
nt.links.new(blend(nt, win, wallc, pane), yb.inputs["Base Color"])
nt.links.new(lerp(nt, win, 0.85, 0.12), yb.inputs["Roughness"])
nt.links.new(calc(nt, "MULTIPLY", calc(nt, "MULTIPLY", glass, win), 0.8), yb.inputs["Metallic"])   # curtain walls mirror the sky
if night:
    # A city at night is mostly dark wall: whole floors lit or dark, offices nearly empty, flats lit in
    # ones and twos, warm lamps far outnumbering cold tubes, and a line of shop light along the street.
    storey = node(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "2D"}, {"Vector": node(nt, "ShaderNodeCombineXYZ", ins={"X": calc(nt, "FLOOR", v_), "Y": number}).outputs["Vector"]}).outputs["Value"]
    share = calc(nt, "MULTIPLY", occupied, calc(nt, "MULTIPLY_ADD", calc(nt, "MULTIPLY", storey, storey), 1.9, 0.2))
    lit = calc(nt, "MULTIPLY", win, calc(nt, "LESS_THAN", cell.outputs["Value"], share))
    rnd = node(nt, "ShaderNodeSeparateXYZ", ins={0: cell.outputs["Color"]})
    cold = calc(nt, "GREATER_THAN", rnd.outputs["Y"], lerp(nt, glass, 0.85, 0.45))
    shop_at = node(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "1D"}, {"W": calc(nt, "FLOOR", calc(nt, "DIVIDE", uv.outputs["X"], 5.0 * rm))}).outputs["Value"]
    shop = calc(nt, "MULTIPLY", calc(nt, "MULTIPLY", calc(nt, "GREATER_THAN", uv.outputs["Y"], 0.3 * rm), calc(nt, "LESS_THAN", uv.outputs["Y"], 0.85 * FLOOR)),
                calc(nt, "MULTIPLY", calc(nt, "GREATER_THAN", shop_at, 0.65), calc(nt, "SUBTRACT", 1.0, glass)))
    nt.links.new(blend(nt, shop, blend(nt, cold, rgb((1.0, 0.72, 0.42)), rgb((0.80, 0.90, 1.0))), rgb((1.0, 0.70, 0.40))), yb.inputs["Emission Color"])
    nt.links.new(calc(nt, "MAXIMUM", calc(nt, "MULTIPLY", lit, calc(nt, "MULTIPLY_ADD", calc(nt, "MULTIPLY", rnd.outputs["Z"], rnd.outputs["Z"]), 1.2, 0.15)), calc(nt, "MULTIPLY", shop, 0.6)), yb.inputs["Emission Strength"])
    city_m.cycles.emission_sampling = "NONE"             # the windows are seen, not sampled as lights
V, F, FM, UV, TAG = [], [], [], [], []
nb = 0
kind = (0.0, 0.5, 0.0, 0.3)                              # the tag of the building being built
roof_lights = []
def wall_quad(a, b, c, d_, uvs):
    quad(a, b, c, d_, 0, uvs)
    TAG.extend((kind,) * 4)
def u_of(k_=0):
    return ((nb % 512) * 256.0 + k_ * 64.0) * rm          # wrapped, so u stays small enough to keep its precision
def box_on(cx, cy, hw, hd, z0, height, yaw, windows=True):
    """Four walls and a roof. Without windows the walls take the roof's part of the UV map (v < 0)."""
    b, ca, sa = len(V), math.cos(yaw), math.sin(yaw)
    foot = [(cx + ca * sx * hw - sa * sy * hd, cy + sa * sx * hw + ca * sy * hd) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V.extend([(x, y, z0) for x, y in foot] + [(x, y, z0 + height) for x, y in foot])
    v0 = z0 - ZT if windows else -height - 9.0 * rm
    for k_ in range(4):
        j = (k_ + 1) % 4
        u0 = u_of(k_)
        u1 = u0 + 2.0 * (hw if k_ % 2 == 0 else hd)
        wall_quad(b + k_, b + j, b + 4 + j, b + 4 + k_, ((u0, v0), (u1, v0), (u1, v0 + height), (u0, v0 + height)))
    wall_quad(b + 4, b + 5, b + 6, b + 7, ((u_of(), -9.0 * rm),) * 4)
def turned(cx, cy, z0, profile, sides, yaw=0.0, windows=False):
    """A shape turned on a lathe: rings of `sides` points at the (height, radius) pairs of `profile`."""
    b = len(V)
    for h, r in profile:
        V.extend((cx + math.cos(yaw + k_ * 2 * math.pi / sides) * r, cy + math.sin(yaw + k_ * 2 * math.pi / sides) * r, z0 + h) for k_ in range(sides))
    girth = min(250.0 * rm, 2 * math.pi * max(r for _, r in profile))
    for i in range(len(profile) - 1):
        v0, v1 = (z0 - ZT + profile[i][0], z0 - ZT + profile[i + 1][0]) if windows else (-9.0 * rm - profile[i + 1][0], -9.0 * rm - profile[i][0])
        for k_ in range(sides):
            j = (k_ + 1) % sides
            u0, u1 = u_of() + girth * k_ / sides, u_of() + girth * (k_ + 1) / sides
            wall_quad(b + i * sides + k_, b + i * sides + j, b + (i + 1) * sides + j, b + (i + 1) * sides + k_, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    F.append(tuple(b + (len(profile) - 1) * sides + k_ for k_ in range(sides)))
    FM.append(0)
    UV.extend(((u_of(), -9.0 * rm),) * sides)
    TAG.extend((kind,) * sides)
def building(cx, cy, hw, hd, height, yaw, glazed=None):
    global nb, kind
    if glazed is None:
        glazed = rng.random() < (0.6 if height > 70.0 * rm else 0.05)      # curtain wall is for the tall ones
    # Offices empty out at night and some stand wholly dark; flats are lit in ones and twos.
    lit_share = (0.0 if rng.random() < 0.25 else rng.uniform(0.03, 0.18)) if glazed else rng.uniform(0.06, 0.30)
    kind = (1.0 if glazed else 0.0, rng.random(), rng.random(), lit_share)
    if height > 40.0 * rm and rng.random() < 0.7:        # a tower stands on a podium of shops and parking
        box_on(cx, cy, hw * 1.6, hd * 1.6, ZT, rng.uniform(8.0, 12.0) * rm, yaw)
    box_on(cx, cy, hw, hd, ZT, height, yaw)
    top = ZT + height
    # What breaks a skyline up: a plant room or stair head on most roofs, a set-back crown on the tall ones.
    if height > 60.0 * rm and rng.random() < 0.7:
        crown = height * rng.uniform(0.06, 0.16)
        box_on(cx, cy, hw * 0.68, hd * 0.68, ZT + height, crown, yaw)
        top += crown
        if rng.random() < 0.5:
            spire = crown * rng.uniform(0.8, 1.6)
            box_on(cx, cy, hw * 0.12, hd * 0.12, top, spire, yaw, windows=False)
            top += spire
    elif rng.random() < 0.65:
        ox, oy = rng.uniform(-0.4, 0.4) * hw, rng.uniform(-0.4, 0.4) * hd
        box_on(cx + math.cos(yaw) * ox - math.sin(yaw) * oy, cy + math.sin(yaw) * ox + math.cos(yaw) * oy,
               hw * rng.uniform(0.2, 0.45), hd * rng.uniform(0.2, 0.45), ZT + height, rng.uniform(2.5, 5.0) * rm, yaw, windows=False)
    if height > 100.0 * rm:
        roof_lights.append((cx, cy, top + 1.0 * rm))
    nb += 1
CELL = 62.0 * rm
yaw0 = math.atan2(Ly, Lx)
SHARQ = compass(LAND_BEARING - 3.0) * 15.5 * H           # where the glass towers cluster
for iu in range(int((D0 + 200.0 * m) / CELL), int((D0 + CAPE_R + 2600.0 * m) / CELL)):
    for iv in range(-int(CAPE_R / CELL), int(CAPE_R / CELL) + 1):
        uu, vv = (iu + rng.uniform(-0.25, 0.25)) * CELL, (iv + rng.uniform(-0.25, 0.25)) * CELL
        cx, cy = uu * Lx - vv * Ly, uu * Ly + vv * Lx
        inland = -shore(cx, cy)
        if inland < 600.0 * rm or rng.random() < 0.42:
            continue
        glazed = None
        if inland < 1200.0 * rm:                         # villas and low blocks behind the Gulf Road
            height = rng.uniform(7.0, 16.0)
        else:
            height = rng.uniform(8.0, 20.0) + rng.random() ** 2.5 * 110.0 * min(1.0, (inland - 1200.0 * rm) / (2500.0 * rm))
            near_sharq = math.hypot(cx - SHARQ.x, cy - SHARQ.y) / (5.0 * H)
            if near_sharq < 1.0 and rng.random() < 0.22 * (1.0 - near_sharq):
                height, glazed = rng.uniform(110.0, 240.0), rng.random() < 0.85
        hw = rng.uniform(9.0, 22.0) * (0.75 if height > 80.0 else 1.0)
        building(cx, cy, hw * rm, rng.uniform(9.0, 22.0) * rm, height * rm, yaw0 + rng.uniform(-0.12, 0.12), glazed)
# Two towers anyone who knows the skyline looks for, in their own proportions against the 187 m main
# tower: the Liberation Tower (372 m: a concrete shaft, the pod at 150 m, the mast) and Al Hamra (413 m).
lib = compass(LAND_BEARING + 0.5) * 14.0 * H
kind = (0.0, 0.92, 0.0, 0.10)
turned(lib.x, lib.y, ZT, [(0.0, 0.050 * H), (0.80 * H, 0.032 * H), (0.83 * H, 0.085 * H)], 20)
turned(lib.x, lib.y, ZT + 0.83 * H, [(0.0, 0.085 * H), (0.07 * H, 0.085 * H)], 20, windows=True)
turned(lib.x, lib.y, ZT + 0.90 * H, [(0.0, 0.085 * H), (0.04 * H, 0.030 * H), (0.38 * H, 0.024 * H), (0.40 * H, 0.042 * H), (0.47 * H, 0.042 * H), (0.49 * H, 0.020 * H), (0.74 * H, 0.016 * H), (0.75 * H, 0.006 * H), (1.09 * H, 0.004 * H)], 20)
roof_lights.append((lib.x, lib.y, ZT + 1.99 * H))
nb += 1
ham = compass(LAND_BEARING - 6.0) * 17.0 * H
kind = (1.0, 0.25, 0.0, 0.10)
turned(ham.x, ham.y, ZT, [(0.0, 0.200 * H), (1.85 * H, 0.165 * H), (2.21 * H, 0.050 * H)], 4, yaw=yaw0 + 0.5, windows=True)
roof_lights.append((ham.x, ham.y, ZT + 2.21 * H))
nb += 1
add_mesh("city", V, F, [city_m], FM, UV, TAG)
# Aircraft warning lights on everything over 100 m.
if beacon_mat and roof_lights:
    V, F = [], []
    for x, y, z in roof_lights:
        base = len(V)
        V.extend(Vector((x, y, z)) + v_ * 1.1 * rm for v_ in ICO[False][0])
        F.extend((a_ + base, b_ + base, c_ + base) for a_, b_, c_ in ICO[False][1])
    add_mesh("roof-lights", V, F, [beacon_mat])
print(f"[towers] {nb} buildings, {len(roof_lights)} roof lights")

# The model's own island (its wide flat meshes, found by size): the rim is now inside the ground, and
# the plaza takes the promenade's paving, darker for being in the towers' lee.
for c in tower_meshes:
    ext = wbox(c)[1] - wbox(c)[0]
    if ext.z < 4.0 * m and max(ext.x, ext.y) > 60.0 * m:
        for slot in c.material_slots:
            nt, paved = slot.material.node_tree, pbsdf(slot.material)
            pos = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
            slabs = node(nt, "ShaderNodeTexBrick", ins={"Vector": pos, "Scale": 1.0 / (2.4 * rm), "Color1": rgb((0.21, 0.19, 0.16)), "Color2": rgb((0.17, 0.155, 0.135)), "Mortar": rgb((0.10, 0.09, 0.08)), "Mortar Size": 0.012}).outputs["Color"]
            worn = node(nt, "ShaderNodeTexNoise", ins={"Vector": pos, "Scale": 1.0 / (6.0 * rm), "Detail": 4.0}).outputs["Fac"]
            nt.links.new(blend(nt, 1.0, slabs, vec(nt, "SCALE", (1.0, 1.0, 1.0), scale=calc(nt, "MULTIPLY_ADD", worn, 0.5, 0.7)), "MULTIPLY"), paved.inputs["Base Color"])
            paved.inputs["Roughness"].default_value = 0.8
            print("[towers] plaza paving on", c.name, slot.material.name)
# The low building at the main tower's foot is a bare slab in the game. Here it becomes what stands
# there: one storey of dark glazing between piers, under a concrete fascia, lit from inside at night.
for c in podiums:
    lo, hi = wbox(c)
    nt, pod = c.material_slots[0].material.node_tree, pbsdf(c.material_slots[0].material)
    geo = node(nt, "ShaderNodeNewGeometry")
    ps = node(nt, "ShaderNodeSeparateXYZ", ins={0: geo.outputs["Position"]})
    round_ = calc(nt, "ARCTAN2", calc(nt, "SUBTRACT", ps.outputs["Y"], (lo.y + hi.y) / 2), calc(nt, "SUBTRACT", ps.outputs["X"], (lo.x + hi.x) / 2))
    bays = max(12, round(math.pi * 0.5 * ((hi.x - lo.x) + (hi.y - lo.y)) / (3.2 * rm)))
    pier = calc(nt, "ABSOLUTE", calc(nt, "SUBTRACT", calc(nt, "FRACT", calc(nt, "MULTIPLY", round_, bays / (2 * math.pi))), 0.5))
    sill, head = ZT + 0.7 * rm, hi.z - 1.1 * rm
    storey = calc(nt, "MULTIPLY", smooth(nt, ps.outputs["Z"], sill, sill + 0.05 * rm), smooth(nt, ps.outputs["Z"], head - 0.05 * rm, head, 1.0, 0.0))
    upright = smooth(nt, calc(nt, "ABSOLUTE", node(nt, "ShaderNodeSeparateXYZ", ins={0: geo.outputs["Normal"]}).outputs["Z"]), 0.3, 0.5, 1.0, 0.0)
    pane = calc(nt, "MULTIPLY", calc(nt, "MULTIPLY", storey, upright), smooth(nt, pier, 0.40, 0.43, 1.0, 0.0))
    stain = node(nt, "ShaderNodeTexNoise", ins={"Vector": geo.outputs["Position"], "Scale": 1.0 / (4.0 * rm), "Detail": 4.0}).outputs["Fac"]
    wall_ = blend(nt, 1.0, rgb((0.46, 0.43, 0.38)), vec(nt, "SCALE", (1.0, 1.0, 1.0), scale=calc(nt, "MULTIPLY_ADD", stain, 0.35, 0.75)), "MULTIPLY")
    nt.links.new(blend(nt, pane, wall_, rgb((0.012, 0.022, 0.028))), pod.inputs["Base Color"])
    nt.links.new(lerp(nt, pane, 0.8, 0.05), pod.inputs["Roughness"])
    pod.inputs["Metallic"].default_value = 0.0
    if night:
        pod.inputs["Emission Color"].default_value = (1.0, 0.66, 0.36, 1.0)
        bay = node(nt, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "1D"}, {"W": calc(nt, "FLOOR", calc(nt, "MULTIPLY", round_, bays / (2 * math.pi)))}).outputs["Value"]
        nt.links.new(calc(nt, "MULTIPLY", pane, calc(nt, "MULTIPLY", smooth(nt, bay, 0.25, 0.6), 0.55)), pod.inputs["Emission Strength"])
    print("[towers] entrance building on", c.name, f"{bays} bays")
print(f"[towers] shore built: {nrock} boulders, {npalm} palms, {ntree} trees, {len(lamp_pts)} lamp posts, {nb} buildings")

# ---- Sun, sky and lamps ------------------------------------------------------------------------
# The world shader is the sky. Each branch below also leaves three numbers for the camera (exposure,
# white balance, visibility) and a horizon_colour() function that the air fades distant things into.
def flatten(tree, direction, lift):
    """A direction laid down onto the horizon, then lifted a little: where the haze takes its colour from."""
    s = node(tree, "ShaderNodeSeparateXYZ", ins={0: direction})
    c = node(tree, "ShaderNodeCombineXYZ", ins={"X": s.outputs["X"], "Y": s.outputs["Y"]})
    return vec(tree, "ADD", vec(tree, "NORMALIZE", c.outputs["Vector"]), (0.0, 0.0, lift))
world = bpy.data.worlds.new("Sky")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
ray = vec(wn, "NORMALIZE", node(wn, "ShaderNodeTexCoord").outputs["Generated"])   # the direction looked along
ray_xyz = node(wn, "ShaderNodeSeparateXYZ", ins={0: ray})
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
    weather = {"night": 1.9, "morning": 3.7, "afternoon": 0.0}[args.time]   # each picture has its own clouds
    wisp = node(wn, "ShaderNodeTexNoise", {"noise_dimensions": "4D"}, {"W": weather})
    wisp.inputs["Scale"].default_value, wisp.inputs["Detail"].default_value = 1.3, 9.0
    wisp.inputs["Roughness"].default_value, wisp.inputs["Distortion"].default_value = 0.62, 2.2
    plug(wn, streak.outputs["Vector"], wisp.inputs["Vector"])
    patch = node(wn, "ShaderNodeTexNoise", {"noise_dimensions": "4D"}, {"W": weather})
    patch.inputs["Scale"].default_value, patch.inputs["Detail"].default_value = 0.22, 3.0
    plug(wn, layer.outputs["Vector"], patch.inputs["Vector"])
    body = smooth(wn, calc(wn, "MULTIPLY", wisp.outputs["Fac"], patch.outputs["Fac"]), 0.27, 0.52)
    high = smooth(wn, ray_up, 0.02, 0.28)
    clear = smooth(wn, vec(wn, "DOT_PRODUCT", ray, keep_clear), 0.94, 0.995, 1.0, 0.0)
    fac = calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", body, high), calc(wn, "MULTIPLY", clear, amount))
    return blend(wn, fac, below, cloud_rgb)
if night:
    # Night over a lit city: a deep blue-grey sky, the city's glow low on the horizon and strongest over the
    # land, a few stars high up where the glow lets them through, and a low summer moon over the open Gulf.
    LAND = compass(LAND_BEARING)
    MOON = compass(*(float(v) for v in args.moon.split(",")))
    MOON_LIGHT = 0.02
    def city_glow(tree, direction):
        """The night sky without moon or stars: dark overhead, the city's sodium glow towards the horizon."""
        s = node(tree, "ShaderNodeSeparateXYZ")
        plug(tree, direction, s.inputs[0])
        up = calc(tree, "MAXIMUM", s.outputs["Z"], 0.0)
        side = smooth(tree, vec(tree, "DOT_PRODUCT", flatten(tree, direction, 0.0), LAND), -1.0, 1.0, 0.30, 1.0)
        dome = calc(tree, "MULTIPLY", calc(tree, "EXPONENT", calc(tree, "MULTIPLY", up, -11.0)), 0.035)
        band = calc(tree, "MULTIPLY", calc(tree, "EXPONENT", calc(tree, "MULTIPLY", up, -28.0)), 0.16)
        warm = vec(tree, "SCALE", (1.0, 0.58, 0.28), scale=calc(tree, "MULTIPLY", calc(tree, "ADD", dome, band), side))
        return vec(tree, "ADD", warm, (0.004, 0.010, 0.036))
    horizon_colour = lambda tree, direction: city_glow(tree, flatten(tree, direction, 0.012))
    sky_rgb = city_glow(wn, ray)
    # The moon: its disc for the camera only (a lamp does the lighting), and its halo in the humid air.
    lp = node(wn, "ShaderNodeLightPath")
    off = vec(wn, "DISTANCE", ray, MOON)
    r_moon = math.radians(0.26)
    # Low over the Gulf the moon is amber, darker toward its limb and blotched with its seas.
    MOON_RGB = (1.0, 0.80, 0.52)
    maria = smooth(wn, node(wn, "ShaderNodeTexNoise", ins={"Vector": ray, "Scale": 330.0, "Detail": 4.0}).outputs["Fac"], 0.38, 0.62, 0.45, 1.0)
    disc = calc(wn, "MULTIPLY", smooth(wn, off, 0.92 * r_moon, 1.06 * r_moon, 4.5, 0.0), lp.outputs["Is Camera Ray"])
    disc = calc(wn, "MULTIPLY", disc, calc(wn, "MULTIPLY", maria, smooth(wn, off, 0.0, r_moon, 1.0, 0.7)))
    halo = calc(wn, "ADD",
                calc(wn, "MULTIPLY", calc(wn, "EXPONENT", calc(wn, "MULTIPLY", off, -45.0)), 0.20),
                calc(wn, "MULTIPLY", calc(wn, "EXPONENT", calc(wn, "MULTIPLY", off, -7.0)), 0.015))
    sky_rgb = vec(wn, "ADD", sky_rgb, vec(wn, "SCALE", MOON_RGB, scale=calc(wn, "ADD", disc, halo)))
    # Stars: one point per cell of a Voronoi field, most of them faint, none down in the glow.
    STAR_CELLS = 180.0
    cells = node(wn, "ShaderNodeTexVoronoi", {"feature": "F1"})
    cells.inputs["Scale"].default_value = STAR_CELLS
    plug(wn, ray, cells.inputs["Vector"])
    rnd = node(wn, "ShaderNodeSeparateXYZ")
    plug(wn, cells.outputs["Color"], rnd.inputs[0])
    point = smooth(wn, cells.outputs["Distance"], 0.0, math.radians(0.024) * STAR_CELLS, 1.0, 0.0)
    bright = calc(wn, "MULTIPLY", calc(wn, "POWER", rnd.outputs["X"], 16.0), 2.0)
    seen = calc(wn, "MULTIPLY", smooth(wn, ray_up, 0.30, 0.75), lp.outputs["Is Camera Ray"])
    star = calc(wn, "MULTIPLY", calc(wn, "MULTIPLY", point, bright), seen)
    sky_rgb = vec(wn, "ADD", sky_rgb, vec(wn, "SCALE", blend(wn, rnd.outputs["Y"], (1.0, 0.86, 0.70), (0.78, 0.87, 1.0)), scale=star))
    if CLOUDS:
        sky_rgb = cirrus(sky_rgb, (0.10, 0.07, 0.05), 0.6, MOON)   # thin cloud catches the city's light from below
    plug(wn, sky_rgb, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.0
    haze_gain = 1.0
    moon = bpy.data.lights.new("Moon", "SUN")
    moon.energy, moon.color, moon.angle = MOON_LIGHT, MOON_RGB, math.radians(2.5)   # wider than the disc: the humid air spreads it, and its path on the water stays smooth
    mo = bpy.data.objects.new("Moon", moon)
    sc.collection.objects.link(mo)
    mo.rotation_euler = (-MOON).to_track_quat("-Z", "Y").to_euler()
    exposure, white_balance, visibility = 0.4, 5200.0, 12000.0
    # The city's sodium spill, from over the land behind the towers: weak, so the white shafts stay
    # white, and hidden from reflections, because it is a fill and not a thing to see in the water.
    spill = bpy.data.lights.new("sodium", "AREA")
    spill.energy, spill.size, spill.color = 10.0 * H * H, 0.6 * H, (1.0, 0.66, 0.24)
    so = bpy.data.objects.new("sodium", spill)
    sc.collection.objects.link(so)
    so.location = compass(LAND_BEARING + 40.0, 24.0) * 2.2 * H
    so.rotation_euler = (Vector((0.0, 0.0, 0.45 * H)) - so.location).to_track_quat("-Z", "Y").to_euler()
    so.visible_glossy = False
    # How the towers are really lit: the third tower is a lighting mast whose floods rake the two
    # spheres it can see, and floods on the ground wash the shafts and the undersides. Cool white on
    # the enamel so its blues survive, a warmer white on the concrete. The white shafts lead, hot at
    # the foot; the spheres are lit from below, so their bellies glow and their crowns fall dark.
    MAST_FLOOD, GROUND_FLOOD, SHAFT_WASH, SHAFT_GRAZE = 14.0, 11.0, 8.0, 20.0   # irradiance on target; watts follow from distance
    COOL, WARM = (0.88, 0.95, 1.0), (1.0, 0.92, 0.80)
    def spot(name, loc, target, watts, cone, color, blend=0.4, soft=3.0):
        d = bpy.data.lights.new(name, "SPOT")
        d.energy, d.color = watts, color
        d.spot_size, d.spot_blend = cone, blend
        d.shadow_soft_size = soft * m
        o = bpy.data.objects.new(name, d)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    def cover(src, centre, radius, margin=1.12):
        """The cone that just covers a sphere from src, and the distance to it."""
        dist = (centre - src).length
        return 2 * math.asin(min(0.9, margin * radius / dist)), dist
    balls = []
    for o in sphere_objs:
        lo, hi = wbox(o)
        balls.append(((lo + hi) / 2, (hi.z - lo.z) / 2))
    # From the mast: one flood per sphere, leaving from the lamp ring the model already has.
    lamp_objs = roles.get("flood", [])
    if lamp_objs:
        mast = sum(((wbox(o)[0] + wbox(o)[1]) / 2 for o in lamp_objs), Vector()) / len(lamp_objs)
    else:
        lo, hi = wbox(shafts[-1])
        mast = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z - 0.045 * H))
    for i, (c, r) in enumerate(balls):
        src = mast + (c - mast).normalized() * 0.03 * H
        cone, dist = cover(src, c, r)
        spot(f"mast{i}", src, c, MAST_FLOOD * dist * dist, cone, COOL)
    # From the grounds: two floods close in on the camera's side, so their beams climb steeply and
    # the top of each sphere stays dark, and two weak ones behind for the rim.
    gz = 0.055 * H
    view = math.radians(args.azimuth) - math.pi / 2   # the bearing of the camera from the towers
    for i, (c, r) in enumerate(balls):
        for j, (da, ring, gain) in enumerate(((-48, 0.38, 1.0), (38, 0.38, 0.8), (135, 0.30, 0.25), (-140, 0.30, 0.25))):
            a = view + math.radians(da)
            src = Vector((c.x + ring * H * math.cos(a), c.y + ring * H * math.sin(a), 1.7 * gz))   # on a mast, clear of the trees
            cone, dist = cover(src, c, r)
            spot(f"up{i}{j}", src, c, gain * GROUND_FLOOD * dist * dist, cone, COOL)
    # The shafts: a warm wash from the same ring, even from foot to spire, and a pair of grazers close
    # in at each foot for the pool of light the real ones stand in.
    for i, o in enumerate(shafts):
        lo, hi = wbox(o)
        axis = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0.0))
        foot, tip = axis + Vector((0.0, 0.0, lo.z)), axis + Vector((0.0, 0.0, hi.z))
        for j, da in enumerate((-48, 38)):
            a = view + math.radians(da)
            src = axis + Vector((0.85 * H * math.cos(a), 0.85 * H * math.sin(a), 1.8 * gz))   # above the trees, or the nearest one burns
            tgt = (foot + tip) / 2
            beam = (tgt - src).normalized()
            cone = 2.3 * max(beam.angle((foot - src).normalized()), beam.angle((tip - src).normalized()))
            spot(f"wash{i}{j}", src, tgt, SHAFT_WASH * (tgt - src).length_squared, cone, WARM, blend=0.5)
        for j, da in enumerate((-65, 70)):
            a = view + math.radians(da)
            src = axis + Vector((0.09 * H * math.cos(a), 0.09 * H * math.sin(a), gz))
            tgt = axis + Vector((0.0, 0.0, 0.30 * H))
            spot(f"graze{i}{j}", src, tgt, SHAFT_GRAZE * (tgt - src).length_squared, math.radians(60), WARM, blend=1.0)
else:
    # Daylight from one physical sky: the sun's disc, its colour and the sky's colour all come out of the same
    # atmosphere, so the low morning sun is dimmer and warmer and the horizon whitens with the dust.
    sun_el, sun_az = sun_position(LAT, DAY, 5.6 if morning else 15.0)
    sun_v = compass(sun_az, sun_el)
    print(f"[towers] sun {sun_el:.1f} degrees up at bearing {sun_az:.1f}")
    def physical_sky(tree, disc):
        s = node(tree, "ShaderNodeTexSky", {"sky_type": "MULTIPLE_SCATTERING"})
        s.sun_elevation = math.radians(sun_el)
        s.sun_rotation = math.atan2(sun_v.x, sun_v.y)   # the node turns the sun clockwise from +Y
        s.altitude = 10.0
        s.air_density, s.ozone_density = 1.0, 1.0
        s.aerosol_density = 3.0 if morning else 1.3   # Gulf dust: 1.0 is a clear day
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
    exposure, white_balance, visibility = (1.85, 5900.0, 12000.0) if morning else (0.35, 6500.0, 22000.0)
# One sky gain and an exposure per time of day, as a camera would be set: opened up for the dim
# morning, closed down for the afternoon. The white balance keeps the night sky blue and its lamps amber.
sc.view_settings.exposure = exposure
sc.view_settings.use_white_balance = True
sc.view_settings.white_balance_temperature = white_balance
sc.view_settings.white_balance_tint = 0.0
sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"   # keeps sodium light and the beacons from clipping flat

# ---- The air -----------------------------------------------------------------------------------
# Every surface fades with distance towards the colour the sky has at the horizon in that direction
# (Koschmieder's law). Done in the materials, for camera rays only: no volume, no noise, no change
# to the light. It must run after every material in the scene has been made.
sigma = 3.912 / visibility   # extinction per metre, from the distance at which contrast is lost
def aerial_perspective(mat):
    nt = mat.node_tree
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) if nt else None
    if out is None or not out.inputs["Surface"].is_linked:
        return
    lit = any(n.type == "BSDF_PRINCIPLED" and (n.inputs["Emission Strength"].is_linked or n.inputs["Emission Strength"].default_value > 0) for n in nt.nodes)
    surface = out.inputs["Surface"].links[0].from_socket
    looking = vec(nt, "SCALE", node(nt, "ShaderNodeNewGeometry").outputs["Incoming"], scale=-1.0)
    airlight = node(nt, "ShaderNodeEmission", ins={"Color": horizon_colour(nt, looking), "Strength": haze_gain})
    thick = calc(nt, "MULTIPLY", node(nt, "ShaderNodeCameraData").outputs["View Distance"], -sigma)
    fog = calc(nt, "MULTIPLY", calc(nt, "SUBTRACT", 1.0, calc(nt, "EXPONENT", thick)), node(nt, "ShaderNodeLightPath").outputs["Is Camera Ray"])
    veil = node(nt, "ShaderNodeMixShader", ins={0: fog, 1: surface, 2: airlight.outputs["Emission"]}).outputs["Shader"]
    # A cut-out (the palm fronds) keeps its holes: the veil lies on the leaf, not across the gaps.
    cut = next((n.inputs["Alpha"] for n in nt.nodes if n.type == "BSDF_PRINCIPLED" and n.inputs["Alpha"].is_linked), None)
    if cut:
        alpha = cut.links[0].from_socket
        nt.links.remove(cut.links[0])
        veil = node(nt, "ShaderNodeMixShader", ins={0: alpha, 1: node(nt, "ShaderNodeBsdfTransparent").outputs["BSDF"], 2: veil}).outputs["Shader"]
    nt.links.new(veil, out.inputs["Surface"])
    if not lit:
        mat.cycles.emission_sampling = "NONE"   # the veil lights nothing: keep it out of the light tree
for mat in list(bpy.data.materials):
    aerial_perspective(mat)

# ---- The camera --------------------------------------------------------------------------------
# A photographer on the upper deck of a boat off the headland: eye about eight real metres over the
# water (high enough to see into the sea, not only the sky mirrored in it), a 50 mm lens
# on a full-frame body, the camera held dead level and the lens shifted up, as an architectural
# photographer would, so the three shafts stay vertical. The distance is solved from the frame:
# the horizon on the lower quarter line, the tallest spire whole with a tenth of the frame above it,
# the main tower on a third.
HORIZON, HEADROOM, THIRD = 0.24, 0.09, 1.0 / 3.0
cam_d = bpy.data.cameras.new("Cam")
cam_d.sensor_width = 36
cam_d.lens = args.lens
cam_d.clip_start, cam_d.clip_end = 0.5, 2000 * H   # the default far clip is 1 km: the sea, the city and the haze run far beyond it
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
aspect = args.height / args.width
eye = 0.045 * H
az = math.radians(args.azimuth)
fwd = Vector((-math.sin(az), math.cos(az), 0.0))      # from the camera toward the towers, level
right = Vector((fwd.y, -fwd.x, 0.0))
lo, hi = wbox(shafts[0])
main_xy = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0.0))
zoom = cam_d.lens / cam_d.sensor_width
depth = zoom * (H - eye) / ((1.0 - HEADROOM - HORIZON) * aspect)   # camera to the tallest tower
loc = -fwd * (depth - main_xy.dot(fwd)) + Vector((0.0, 0.0, eye))
cam.location = loc
cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
side = main_xy.dot(right)   # the main tower left or right of the group as seen from here
cam_d.shift_y = (0.5 - HORIZON) * aspect
cam_d.shift_x = 0.5 + zoom * side / depth - (THIRD if side < 0 else 1.0 - THIRD)
# f/8 by day, f/4 for the night exposure, focused on the main tower. At this distance everything past
# a few boat lengths is sharp, as it would be; only something right under the lens goes soft.
cam_d.dof.use_dof = True
cam_d.dof.focus_distance = depth
cam_d.dof.aperture_fstop = 4.0 if night else 8.0
cam_d.dof.aperture_blades = 7
print(f"[towers] camera {cam_d.lens:.0f} mm, {depth:.0f} m off the main tower, eye {eye:.1f} m")

# ---- Lens bloom --------------------------------------------------------------------------------
# What a real lens adds: a soft halo round anything far brighter than the scene, which here is the
# sun glint on the discs by day and the lamps and beacons at night. Compositor only, after the
# denoiser, so it costs seconds and cannot add noise. Sized as a fraction of the frame, so the
# preview and the 4K still bloom alike.
post = bpy.data.node_groups.new("TowersLens", "CompositorNodeTree")
rl = post.nodes.new("CompositorNodeRLayers")
glare = post.nodes.new("CompositorNodeGlare")
glare.inputs["Type"].default_value = "Bloom"
glare.inputs["Quality"].default_value = "High"
bloom_at = 3.2 * 2.0 ** -sc.view_settings.exposure   # 3.2x display white, whatever exposure the light branch chose
glare.inputs["Threshold"].default_value = bloom_at
glare.inputs["Smoothness"].default_value = 0.5
glare.inputs["Clamp"].default_value = True      # a visible sun disc must not white the frame out
glare.inputs["Maximum"].default_value = 20.0 * bloom_at
glare.inputs["Strength"].default_value = 0.3
glare.inputs["Saturation"].default_value = 1.0
glare.inputs["Size"].default_value = 0.30 if night else 0.45   # tighter at night, or every lamp head swells into a blob
post_out = post.nodes.new("NodeGroupOutput")
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
post.links.new(rl.outputs["Image"], glare.inputs["Image"])
# And what a camera file has that a clean render has not: the corners fall off a little (to 0.88) and
# there is fine luminance grain (about 1.5%). Both multiply the picture, so exposure does not change them.
where = post.nodes.new("CompositorNodeImageCoordinates")
post.links.new(rl.outputs["Image"], where.inputs["Image"])
off_axis = vec(post, "LENGTH", vec(post, "SUBTRACT", where.outputs["Normalized"], (0.5, 0.5, 0.0)))   # 0 at the centre, 0.707 in a corner
vignette = smooth(post, off_axis, 0.28, 0.72, 1.0, 0.88)
speck = node(post, "ShaderNodeTexWhiteNoise", {"noise_dimensions": "2D"}, {"Vector": where.outputs["Pixel"]}).outputs["Value"]
grain = calc(post, "MULTIPLY_ADD", speck, 0.03, 0.985)
lens = node(post, "ShaderNodeMix", {"data_type": "RGBA", "blend_type": "MULTIPLY"}, {0: 1.0})
post.links.new(glare.outputs["Image"], lens.inputs[6])
post.links.new(calc(post, "MULTIPLY", vignette, grain), lens.inputs[7])
post.links.new(lens.outputs[2], post_out.inputs["Image"])
sc.compositing_node_group = post
sc.render.use_compositing = True
sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)

path = os.path.abspath(os.path.join(args.out, f"kuwait-towers-{args.time}.png"))
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path)
