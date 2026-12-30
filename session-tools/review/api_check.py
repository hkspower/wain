import bpy, traceback
bpy.ops.wm.read_factory_settings(use_empty=True)
ok, bad = [], []
def check(name, fn):
    try:
        fn(); ok.append(name)
    except Exception as e:
        bad.append(f"{name}: {type(e).__name__}: {str(e)[:140]}")
sc = bpy.context.scene
wn = bpy.data.worlds.new("W"); wn.use_nodes = True; nt = wn.node_tree
def sky(prop):
    def f():
        s = nt.nodes.new("ShaderNodeTexSky"); s.sky_type = "MULTIPLE_SCATTERING"
        setattr(s, prop, getattr(s, prop))
    return f
for p in ["air_density", "ozone_density", "aerosol_density", "dust_density", "altitude", "sun_disc", "sun_size", "sun_intensity", "sun_elevation", "sun_rotation"]:
    check(f"sky.{p}", sky(p))
def look():
    sc.view_settings.view_transform = "ACES 1.3"
    sc.view_settings.look = "ACES 1.3 - Reference Gamut Compression"
check("view look ACES 1.3 - Reference Gamut Compression", look)
def glare_in(name):
    def f():
        g = sc.node_tree if False else bpy.data.node_groups.new("G", "CompositorNodeTree")
        n = g.nodes.new("CompositorNodeGlare"); n.inputs[name]
    return f
for name in ["Type", "Quality", "Threshold", "Smoothness", "Clamp", "Maximum", "Strength", "Saturation", "Size"]:
    check(f"glare input {name}", glare_in(name))
def glare_prop(p):
    def f():
        g = bpy.data.node_groups.new("G2", "CompositorNodeTree"); n = g.nodes.new("CompositorNodeGlare"); getattr(n, p)
    return f
for p in ["glare_type", "quality", "threshold", "size"]:
    check(f"glare prop {p}", glare_prop(p))
def mat_emis():
    m = bpy.data.materials.new("M"); m.cycles.emission_sampling = "NONE"
check("material cycles.emission_sampling", mat_emis)
def mapping_rot():
    n = nt.nodes.new("ShaderNodeMapping"); n.inputs["Rotation"]; n.inputs["Scale"]
check("mapping inputs", mapping_rot)
def noise4():
    n = nt.nodes.new("ShaderNodeTexNoise"); n.noise_dimensions = "4D"; n.inputs["W"]
check("noise 4D + W input", noise4)
def ww():
    n = nt.nodes.new("ShaderNodeTexWhiteNoise"); n.noise_dimensions = "1D"; n.inputs["W"]
check("white noise 1D W", ww)
def vor():
    n = nt.nodes.new("ShaderNodeTexVoronoi"); n.feature = "F1"; n.outputs["Distance"]; n.outputs["Color"]
check("voronoi F1 outputs", vor)
def geom():
    g = nt.nodes.new("ShaderNodeNewGeometry"); g.outputs["Random Per Island"]; g.outputs["Incoming"]; g.outputs["Position"]
check("geometry outputs", geom)
def lp():
    l = nt.nodes.new("ShaderNodeLightPath"); l.outputs["Is Camera Ray"]
check("light path Is Camera Ray", lp)
def mapr():
    m = nt.nodes.new("ShaderNodeMapRange"); m.interpolation_type = "SMOOTHSTEP"
check("map range SMOOTHSTEP", mapr)
def mixn():
    m = nt.nodes.new("ShaderNodeMix"); m.data_type = "RGBA"; m.blend_type = "MULTIPLY"; m.inputs[6]; m.inputs[7]; m.outputs[2]
check("mix rgba inputs 6/7 out 2", mixn)
def brick():
    b = nt.nodes.new("ShaderNodeTexBrick"); b.inputs["Color1"]; b.inputs["Color2"]; b.inputs["Mortar"]; b.inputs["Mortar Size"]
check("brick inputs", brick)
def bump():
    b = nt.nodes.new("ShaderNodeBump"); b.inputs["Distance"]; b.inputs["Height"]; b.inputs["Normal"]
check("bump inputs", bump)
def vmath(op):
    def f():
        v = nt.nodes.new("ShaderNodeVectorMath"); v.operation = op
    return f
for op in ["DOT_PRODUCT", "DISTANCE", "LENGTH", "CROSS_PRODUCT", "NORMALIZE", "SCALE", "ADD", "SUBTRACT"]:
    check(f"vector math {op}", vmath(op))
def mop(op):
    def f():
        m = nt.nodes.new("ShaderNodeMath"); m.operation = op
    return f
for op in ["MULTIPLY_ADD", "FLOORED_MODULO", "SMOOTH_MIN", "ARCTAN2", "SINE", "ROUND", "FRACT", "EXPONENT", "POWER", "LESS_THAN", "GREATER_THAN", "MAXIMUM", "MINIMUM", "SQRT", "ABSOLUTE", "FLOOR", "DIVIDE", "ADD", "SUBTRACT", "MULTIPLY"]:
    check(f"math {op}", mop(op))
def sep_color():
    s = nt.nodes.new("ShaderNodeSeparateColor"); s.outputs["Red"]; s.outputs["Blue"]
check("separate color", sep_color)
def camera():
    cd = bpy.data.cameras.new("c"); cd.dof.use_dof = True; cd.dof.focus_distance = 1.0; cd.dof.aperture_fstop = 4.0; cd.dof.aperture_blades = 7; cd.shift_x = 0.1; cd.shift_y = 0.1; cd.clip_start = 0.5; cd.clip_end = 100.0
check("camera dof and shift", camera)
def ctree():
    g = bpy.data.node_groups.new("G3", "CompositorNodeTree"); g.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    n = g.nodes.new("CompositorNodeImageCoordinates"); n.outputs["Normalized"]; n.outputs["Pixel"]
    rl = g.nodes.new("CompositorNodeRLayers"); rl.outputs["Image"]
check("compositor group interface and nodes", ctree)
check("scene compositing_node_group", lambda: setattr(sc, "compositing_node_group", bpy.data.node_groups.new("G4", "CompositorNodeTree")))
check("compositor_device CPU", lambda: setattr(sc.render, "compositor_device", "CPU"))
check("use_compositing", lambda: setattr(sc.render, "use_compositing", True))
check("node tree ShaderNodeVertexColor layer_name", lambda: setattr(nt.nodes.new("ShaderNodeVertexColor"), "layer_name", "tag"))
check("ShaderNodeSeparateXYZ input 0", lambda: nt.nodes.new("ShaderNodeSeparateXYZ").inputs[0])
check("ShaderNodeValToRGB Factor", lambda: nt.nodes.new("ShaderNodeValToRGB").inputs["Fac"])
check("ShaderNodeAmbientOcclusion Distance", lambda: nt.nodes.new("ShaderNodeAmbientOcclusion").inputs["Distance"])
check("ShaderNodeTexNoise Distortion", lambda: nt.nodes.new("ShaderNodeTexNoise").inputs["Distortion"])
print("OK", len(ok))
for b in bad: print("BAD", b)
