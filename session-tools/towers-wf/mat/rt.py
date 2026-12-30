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
ap.add_argument("--lens", type=float, default=50.0, help="focal length in mm on a 36 mm sensor")
ap.add_argument("--nobloom", action="store_true")
ap.add_argument("--sunoff", type=float, default=None)
ap.add_argument("--crop", default="")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
args = ap.parse_args(argv)
if args.preview:
    args.width, args.height, args.samples = 960, 540, 32
os.makedirs(args.out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
MAST_FLOOD, GROUND_FLOOD, SHAFT_WASH, SHAFT_GRAZE, SODIUM = 45.0, 22.0, 6.0, 6.0, 10.0
BLOOM = 0.3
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
# ======================================================================= BLOCK A: materials
# The game's mesh, re-dressed: real enamel discs on the spheres, weathered concrete shafts, a glazed
# gallery with mullions, and lamps that only burn at night. The roles are read off the materials the
# exporter wrote, never off their names, so a re-export with a different order still dresses right.
bpy.context.view_layer.update()
night = args.time == "night"
m = H / 115.0  # one "model metre": every texture scale below is in metres times this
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

def _math(nt, op, a, b=None, c=None):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def _vmath(nt, op, a, b=None, scale=None):
    n = nt.nodes.new("ShaderNodeVectorMath")
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (tuple, list)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    if scale is not None:
        if isinstance(scale, (int, float)):
            n.inputs["Scale"].default_value = scale
        else:
            nt.links.new(scale, n.inputs["Scale"])
    return n.outputs["Vector"]

def _mix(nt, blend, fac, a, b):
    """A colour mix; fac, a and b are each a socket or a constant."""
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    n.blend_type = blend
    for idx, v in ((0, fac), (6, a), (7, b)):
        if isinstance(v, (int, float, tuple, list)):
            n.inputs[idx].default_value = v
        else:
            nt.links.new(v, n.inputs[idx])
    return n.outputs[2]

def _smooth(nt, v, lo, hi, a=0.0, b=1.0):
    n = nt.nodes.new("ShaderNodeMapRange")
    n.interpolation_type = "SMOOTHSTEP"
    nt.links.new(v, n.inputs["Value"])
    n.inputs["From Min"].default_value, n.inputs["From Max"].default_value = lo, hi
    n.inputs["To Min"].default_value, n.inputs["To Max"].default_value = a, b
    return n.outputs["Result"]

# Eight shades, the game's own (world.ts discCladdingTexture), sorted dark to light and deepened a
# little: enamel in full sun reads lighter than its swatch.
SHADES = ["#2b6f8f", "#3f8fa8", "#6e8ea3", "#57a49c", "#74b7a4", "#93c4b6", "#aec6c4", "#c6d1d2"]
DISC_PITCH = 0.34 * m   # centre to centre; about 25,000 discs over the three spheres
DISC_DOME = 0.30        # how far a disc's face bows out: the spread of the sun glints
DISC_TILT = 0.10        # each disc hangs a few degrees off true: the glitter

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
    vr = _math(nt, "MULTIPLY_ADD", v, rows, -0.5)   # ring r has its centre line at vr == r
    def ring_cell(r):
        lat = _math(nt, "SINE", _math(nt, "MULTIPLY", _math(nt, "ADD", r, 0.5), math.pi / rows))
        count = _math(nt, "MAXIMUM", _math(nt, "ROUND", _math(nt, "MULTIPLY", lat, 2 * rows * 0.866)), 6.0)
        uu = _math(nt, "MULTIPLY_ADD", u, count, _math(nt, "MULTIPLY", _math(nt, "FLOORED_MODULO", r, 2.0), 0.5))
        cx = _math(nt, "SUBTRACT", _math(nt, "FRACT", uu), 0.5)
        cy = _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", vr, r), 0.866)
        cd = _math(nt, "SQRT", _math(nt, "ADD", _math(nt, "MULTIPLY", cx, cx), _math(nt, "MULTIPLY", cy, cy)))
        return _math(nt, "FLOORED_MODULO", _math(nt, "FLOOR", uu), count), cx, cy, cd
    r_a = _math(nt, "MULTIPLY", _math(nt, "ROUND", _math(nt, "MULTIPLY", vr, 0.5)), 2.0)
    r_b = _math(nt, "MULTIPLY_ADD", _math(nt, "ROUND", _math(nt, "MULTIPLY_ADD", vr, 0.5, -0.5)), 2.0, 1.0)
    col_a, dx_a, dy_a, d_a = ring_cell(r_a)
    col_b, dx_b, dy_b, d_b = ring_cell(r_b)
    use_b = _math(nt, "LESS_THAN", d_b, d_a)
    def pick2(a_, b_):
        return _math(nt, "MULTIPLY_ADD", _math(nt, "SUBTRACT", b_, a_), use_b, a_)
    col, row, dx, dy = pick2(col_a, col_b), pick2(r_a, r_b), pick2(dx_a, dx_b), pick2(dy_a, dy_b)
    dist = _math(nt, "MINIMUM", d_a, d_b)
    cid = nt.nodes.new("ShaderNodeCombineXYZ")
    L.new(col, cid.inputs["X"])
    L.new(row, cid.inputs["Y"])
    cid.inputs["Z"].default_value = seed
    wn = nt.nodes.new("ShaderNodeTexWhiteNoise")
    wn.noise_dimensions = "3D"
    L.new(cid.outputs["Vector"], wn.inputs["Vector"])
    disc = _smooth(nt, dist, 0.43, 0.49, 1.0, 0.0)
    # Colour: one of eight per disc, pulled along a slow spiral so the shades drift round the sphere
    # in bands the way the real cladding does, instead of television snow.
    spiral = _math(nt, "SINE", _math(nt, "MULTIPLY", _math(nt, "MULTIPLY_ADD", u, 5.0, _math(nt, "MULTIPLY", v, 3.0)), 2 * math.pi))
    pick = _math(nt, "MULTIPLY_ADD", spiral, 0.16, _math(nt, "MULTIPLY_ADD", wn.outputs["Value"], 0.68, 0.16))
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    while len(els) < len(SHADES):
        els.new(0.5)
    for i, hx in enumerate(SHADES):
        els[i].position = i / len(SHADES)
        els[i].color = lin(hx, 0.92)
    L.new(pick, ramp.inputs["Factor"])
    rgb = nt.nodes.new("ShaderNodeSeparateColor")
    L.new(wn.outputs["Color"], rgb.inputs["Color"])
    # Dust: this is Kuwait. The tops of the spheres carry a film of sand that dulls colour and gloss.
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    nsep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(geo.outputs["Normal"], nsep.inputs["Vector"])
    dust = _math(nt, "MULTIPLY", _smooth(nt, nsep.outputs["Z"], 0.15, 1.0, 0.0, 1.0), 0.30)
    enamel = _mix(nt, "MIX", dust, ramp.outputs["Color"], (0.42, 0.36, 0.27, 1.0))
    base = _mix(nt, "MIX", disc, (0.030, 0.046, 0.058, 1.0), enamel)   # the mounting shows between the discs
    L.new(base, p.inputs["Base Color"])
    rough = _math(nt, "ADD", _math(nt, "MULTIPLY_ADD", rgb.outputs["Red"], 0.10, 0.13), _math(nt, "MULTIPLY", dust, 0.5))
    L.new(_math(nt, "ADD", _math(nt, "MULTIPLY", disc, _math(nt, "SUBTRACT", rough, 0.85)), 0.85), p.inputs["Roughness"])
    p.inputs["Metallic"].default_value = 0.0        # vitreous enamel is glass over the steel: a dielectric
    p.inputs["IOR"].default_value = 1.52
    p.inputs["Emission Strength"].default_value = 0.0
    for l in list(p.inputs["Emission Color"].links):
        L.remove(l)
    # Normal: a shallow dome on each disc plus its own small tilt. No bump node: at three pixels a
    # disc a bump map only aliases, where this is exact at any distance.
    tan = _vmath(nt, "NORMALIZE", _vmath(nt, "CROSS_PRODUCT", (0.0, 0.0, 1.0), geo.outputs["Normal"]))
    bit = _vmath(nt, "CROSS_PRODUCT", geo.outputs["Normal"], tan)
    dome = _vmath(nt, "ADD", _vmath(nt, "SCALE", tan, scale=dx), _vmath(nt, "SCALE", bit, scale=dy))
    tilt = _vmath(nt, "SCALE", _vmath(nt, "SUBTRACT", wn.outputs["Color"], (0.5, 0.5, 0.5)), scale=DISC_TILT)
    bend = _vmath(nt, "ADD", _vmath(nt, "SCALE", dome, scale=DISC_DOME), tilt)
    nrm = _vmath(nt, "NORMALIZE", _vmath(nt, "ADD", geo.outputs["Normal"], _vmath(nt, "SCALE", bend, scale=disc)))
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
    L.new(_math(nt, "FLOOR", _math(nt, "DIVIDE", psep.outputs["Z"], 2.4 * m)), lift.inputs["W"])
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 4
    ao.inputs["Distance"].default_value = 9.0 * m
    shade = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY_ADD", blotch.outputs["Factor"], 0.20, 0.84), _math(nt, "MULTIPLY_ADD", lift.outputs["Value"], 0.07, 0.94))
    shade = _math(nt, "MULTIPLY", shade, _smooth(nt, streak.outputs["Factor"], 0.30, 0.62, 0.84, 1.0))
    paint = _mix(nt, "MULTIPLY", 1.0, (0.80, 0.78, 0.73, 1.0), _vmath(nt, "SCALE", (1.0, 1.0, 1.0), scale=shade))
    grime = _smooth(nt, ao.outputs["AO"], 0.45, 0.95, 0.40, 0.0)
    L.new(_mix(nt, "MIX", grime, paint, (0.20, 0.17, 0.13, 1.0)), p.inputs["Base Color"])
    L.new(_math(nt, "MULTIPLY_ADD", blotch.outputs["Factor"], 0.20, 0.62), p.inputs["Roughness"])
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
    panes = max(12, round(2 * math.pi * radius / (1.5 * m)))
    uv = nt.nodes.new("ShaderNodeUVMap")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(uv.outputs["UV"], sep.inputs["Vector"])
    up = _math(nt, "MULTIPLY", sep.outputs["X"], panes)
    fu = _math(nt, "FRACT", up)
    pane = _math(nt, "MULTIPLY", _smooth(nt, _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", fu, 0.5)), 0.42, 0.46, 1.0, 0.0),
                 _smooth(nt, _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", sep.outputs["Y"], 0.5)), 0.38, 0.42, 1.0, 0.0))
    L.new(_mix(nt, "MIX", pane, (0.035, 0.035, 0.038, 1.0), (0.004, 0.010, 0.016, 1.0)), p.inputs["Base Color"])
    L.new(_math(nt, "MULTIPLY_ADD", pane, -0.36, 0.40), p.inputs["Roughness"])       # frames 0.40, glass 0.04
    p.inputs["Metallic"].default_value = 0.0
    p.inputs["IOR"].default_value = 2.2   # solar-control glass throws back about 14% head on, far more than clear glass
    lit = nt.nodes.new("ShaderNodeTexWhiteNoise")
    lit.noise_dimensions = "1D"
    L.new(_math(nt, "FLOOR", up), lit.inputs["W"])
    room = _math(nt, "MULTIPLY", pane, _math(nt, "MULTIPLY_ADD", lit.outputs["Value"], 0.75, 0.25))
    room = _math(nt, "MULTIPLY", room, _math(nt, "MULTIPLY_ADD", sep.outputs["Y"], 0.7, 0.45))   # the ceiling lights sit high
    p.inputs["Emission Color"].default_value = (1.0, 0.62, 0.30, 1.0)
    L.new(_math(nt, "MULTIPLY", room, glow), p.inputs["Emission Strength"])

sphere_objs = sorted(roles.get("mosaic", []), key=lambda o: -o.dimensions.z)
for i, o in enumerate(sphere_objs):
    dress_mosaic(o.material_slots[0].material, 0.5 * o.dimensions.z, 7.0 * (i + 1))
dress_concrete(shaft_mat)
GLOW = 3.5 if night else 0.0
for i, o in enumerate(roles.get("glass", [])):
    lo, hi = wbox(o)
    if i:   # the two galleries share one material in the game; each needs its own pane count
        o.material_slots[0].material = o.material_slots[0].material.copy()
    dress_glazing(o.material_slots[0].material, 0.25 * ((hi.x - lo.x) + (hi.y - lo.y)), GLOW)
for o in roles.get("flood", [])[:1]:
    pbsdf(o.material_slots[0].material).inputs["Emission Strength"].default_value = 30.0 if night else 0.0
beacon_mat = roles["beacon"][0].material_slots[0].material if roles.get("beacon") else None
if beacon_mat:
    pbsdf(beacon_mat).inputs["Emission Strength"].default_value = 70.0 if night else 0.4
# Aircraft warning lights on the two lower spires as well: the model only carries the top one.
shafts = sorted(roles["shaft"], key=lambda o: -wbox(o)[1].z)
if beacon_mat:
    for o in shafts[1:]:
        lo, hi = wbox(o)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.0045 * H, location=((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z + 0.004 * H))
        bpy.context.active_object.data.materials.append(beacon_mat)
# ======================================================================= END BLOCK A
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
k = H * H
world = bpy.data.worlds.new("Sky")
sc.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes["Background"]
if args.time == "night":
    area("sodium", (-1.2 * H, -1.6 * H, 0.9 * H), (0, 0, 0.45 * H), SODIUM * k, 0.6 * H, (1.0, 0.66, 0.24))
    area("sky", (0, 0, 4 * H), (0, 0, 0), 0.25 * k, 3 * H, (0.45, 0.55, 0.9))
    # ------------------------------------------------------------------ BLOCK B: night floodlighting
    # How the towers are really lit: the third tower is a lighting mast whose floods rake the two
    # spheres it can see, and floods on the ground wash the shafts and the undersides. Cool white on
    # the enamel so its blues survive, warm on the concrete.
    COOL, WARM = (0.88, 0.95, 1.0), (1.0, 0.84, 0.62)
    def spot(name, loc, target, watts, cone, color, blend=0.4, soft=0.5):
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
    # From the grounds: two floods well back on the camera's side, low enough to reach most of the way
    # up each sphere, and two close in behind for the rim.
    gz = 0.055 * H
    view = math.radians(args.azimuth) - math.pi / 2   # the bearing of the camera from the towers
    for i, (c, r) in enumerate(balls):
        for j, (da, ring, gain) in enumerate(((-48, 0.85, 1.0), (38, 0.85, 0.8), (135, 0.30, 0.5), (-140, 0.30, 0.5))):
            a = view + math.radians(da)
            src = Vector((c.x + ring * H * math.cos(a), c.y + ring * H * math.sin(a), gz))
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
            src = axis + Vector((0.85 * H * math.cos(a), 0.85 * H * math.sin(a), gz))
            tgt = (foot + tip) / 2
            beam = (tgt - src).normalized()
            cone = 2.3 * max(beam.angle((foot - src).normalized()), beam.angle((tip - src).normalized()))
            spot(f"wash{i}{j}", src, tgt, SHAFT_WASH * (tgt - src).length_squared, cone, WARM, blend=0.5)
        for j, da in enumerate((-65, 70)):
            a = view + math.radians(da)
            src = axis + Vector((0.09 * H * math.cos(a), 0.09 * H * math.sin(a), gz))
            tgt = axis + Vector((0.0, 0.0, gz))
            spot(f"graze{i}{j}", src, tgt, SHAFT_GRAZE * (tgt - src).length_squared, math.radians(85), WARM, blend=1.0)
    # ------------------------------------------------------------------ END BLOCK B
    # Night sky: near black overhead, a warm city glow low on the horizon.
    tc = wn.nodes.new("ShaderNodeTexCoord")
    sp = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.16, 0.07, 0.02, 1)
    ramp.color_ramp.elements[1].position = 0.22
    ramp.color_ramp.elements[1].color = (0.004, 0.008, 0.02, 1)
    wn.links.new(tc.outputs["Generated"], sp.inputs[0])
    wn.links.new(sp.outputs[2], ramp.inputs["Fac"])
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
else:
    # Daylight: a gradient sky and a sun. Morning is a low warm sun from the sea side with a pale
    # hazy horizon; afternoon is a high sun and a deeper blue.
    morning = args.time == "morning"
    tc = wn.nodes.new("ShaderNodeTexCoord")
    sp = wn.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wn.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (1.0, 0.72, 0.5, 1) if morning else (0.72, 0.84, 0.95, 1)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (0.30, 0.52, 0.85, 1) if morning else (0.10, 0.32, 0.78, 1)
    wn.links.new(tc.outputs["Generated"], sp.inputs[0])
    wn.links.new(sp.outputs[2], ramp.inputs["Fac"])
    wn.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.9 if morning else 1.2
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 3.0 if morning else 5.0
    sun.color = (1.0, 0.82, 0.62) if morning else (1.0, 0.97, 0.92)
    sun.angle = math.radians(2.0)
    so = bpy.data.objects.new("Sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(74 if morning else 38), 0, math.radians(120 if morning else -40))
    if args.sunoff is not None:
        so.rotation_euler[2] = math.radians(args.azimuth + args.sunoff)
    sb.inputs["Base Color"].default_value = (0.03, 0.12, 0.16, 1) if morning else (0.02, 0.16, 0.22, 1)
    sc.view_settings.exposure = -0.6 if morning else -0.9
# ======================================================================= BLOCK C: camera
# A photographer on a boat off the headland: eye two and a half metres over the water, a 50 mm lens
# on a full-frame body, the camera held dead level and the lens shifted up, as an architectural
# photographer would, so the three shafts stay vertical. The distance is solved from the frame:
# the horizon on the lower quarter line, the tallest spire whole with a tenth of the frame above it,
# the main tower on a third.
HORIZON, HEADROOM, THIRD = 0.24, 0.09, 1.0 / 3.0
cam_d = bpy.data.cameras.new("Cam")
cam_d.sensor_width = 36
cam_d.lens = args.lens
cam_d.clip_start, cam_d.clip_end = 0.5, 200 * H
cam = bpy.data.objects.new("Cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
aspect = args.height / args.width
eye = 0.02 * H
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
cam_d.dof.aperture_fstop = 4.0 if args.time == "night" else 8.0
cam_d.dof.aperture_blades = 7
print(f"[towers] camera {cam_d.lens:.0f} mm, {depth:.0f} m off the main tower, eye {eye:.1f} m")
# ======================================================================= END BLOCK C
# ======================================================================= BLOCK D: lens bloom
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
glare.inputs["Strength"].default_value = BLOOM
glare.inputs["Saturation"].default_value = 1.0
glare.inputs["Size"].default_value = 0.45
post_out = post.nodes.new("NodeGroupOutput")
post.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
post.links.new(rl.outputs["Image"], glare.inputs["Image"])
post.links.new(glare.outputs["Image"], post_out.inputs["Image"])
sc.compositing_node_group = post
sc.render.use_compositing = True
sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)
# ======================================================================= END BLOCK D
path = os.path.abspath(os.path.join(args.out, f"kuwait-towers-{args.time}.png"))
sc.render.filepath = path
if args.nobloom:
    sc.compositing_node_group = None
if args.crop:
    x0, x1, y0, y1 = (float(v) for v in args.crop.split(","))
    sc.render.use_border = True
    sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = x0, x1, y0, y1
bpy.ops.render.render(write_still=True)
print("[towers] wrote", path)
