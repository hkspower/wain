PAIRS = [
('help="camera angle round the towers, degrees")', 'help="camera angle round the towers, degrees; the land and the sun stay put, and the camera is over water from about -90 to 140")'),
('''m = H / 115.0   # one "model metre": every size and texture scale below is in metres times this
k = H * H
# ---- The towers' materials''', '''m = H / 115.0   # one "model metre": every size and texture scale below is in metres times this

# ---- The towers' materials'''),
('''        bpy.context.active_object.data.materials.append(beacon_mat)
# ---- Water and shore''', '''        bpy.context.active_object.data.materials.append(beacon_mat)

# ---- Water and shore'''),
('''# ---- Sun, sky and lamps ------------------------------------------------------------------------
def area(name, loc, target, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o.visible_glossy = False   # a fill light, not a thing: it must not show as a bright patch in the water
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
''', '''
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
'''),
('''    # The city's sodium spill, from over the land behind the towers: weak, so the white shafts stay white.
    area("sodium", compass(LAND_BEARING + 40.0, 24.0) * 2.2 * H, (0, 0, 0.45 * H), 10.0 * k, 0.6 * H, (1.0, 0.66, 0.24))
''', '''    # The city's sodium spill, from over the land behind the towers: weak, so the white shafts stay
    # white, and hidden from reflections, because it is a fill and not a thing to see in the water.
    spill = bpy.data.lights.new("sodium", "AREA")
    spill.energy, spill.size, spill.color = 10.0 * H * H, 0.6 * H, (1.0, 0.66, 0.24)
    so = bpy.data.objects.new("sodium", spill)
    sc.collection.objects.link(so)
    so.location = compass(LAND_BEARING + 40.0, 24.0) * 2.2 * H
    so.rotation_euler = (Vector((0.0, 0.0, 0.45 * H)) - so.location).to_track_quat("-Z", "Y").to_euler()
    so.visible_glossy = False
'''),
('''sc.view_settings.exposure = exposure
sc.view_settings.use_white_balance = True''', '''# One sky gain and an exposure per time of day, as a camera would be set: opened up for the dim
# morning, closed down for the afternoon. The white balance keeps the night sky blue and its lamps amber.
sc.view_settings.exposure = exposure
sc.view_settings.use_white_balance = True'''),
('''sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"
# ---- The air''', '''sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"   # keeps sodium light and the beacons from clipping flat

# ---- The air'''),
('''    aerial_perspective(mat)
# ---- The camera''', '''    aerial_perspective(mat)

# ---- The camera'''),
('''# ---- Lens bloom''', '''
# ---- Lens bloom'''),
('''sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)
path =''', '''sc.render.compositor_device = "CPU"   # the default is GPU, which aborts a headless render (no libEGL)

path ='''),
]
