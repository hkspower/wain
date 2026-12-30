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
DISC_PITCH = 0.283 * m  # centre to centre, which puts the real count on the three spheres: about 41,000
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
# The two galleries share one material in the game; each needs its own pane count, so each gets a copy.
for o, gmat in [(o, o.material_slots[0].material.copy()) for o in roles.get("glass", [])]:
    lo, hi = wbox(o)
    o.material_slots[0].material = gmat
    dress_glazing(gmat, 0.25 * ((hi.x - lo.x) + (hi.y - lo.y)), GLOW)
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
