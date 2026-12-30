import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
m=bpy.data.materials.new("m"); m.use_nodes=True
nt=m.node_tree
n=nt.nodes.new("ShaderNodeMath")
ok=[]
for op in ("MULTIPLY","ADD","SUBTRACT","DIVIDE","FLOOR","FRACT","SINE","ROUND","MAXIMUM","MINIMUM","MODULO","FLOORED_MODULO","SQRT","POWER","LESS_THAN","GREATER_THAN","MULTIPLY_ADD","ABSOLUTE","SMOOTH_MIN","WRAP","PINGPONG"):
    try: n.operation=op; ok.append(op)
    except Exception as e: print("math FAIL", op)
print("math ok", ok)
v=nt.nodes.new("ShaderNodeVectorMath"); ok=[]
for op in ("CROSS_PRODUCT","NORMALIZE","SCALE","ADD","SUBTRACT","LENGTH","MULTIPLY","DOT_PRODUCT","MULTIPLY_ADD"):
    try: v.operation=op; ok.append(op)
    except Exception as e: print("vmath FAIL", op)
print("vmath ok", ok)
mr=nt.nodes.new("ShaderNodeMapRange")
for it in ("LINEAR","STEPPED","SMOOTHSTEP","SMOOTHERSTEP"):
    try: mr.interpolation_type=it; print("maprange ok", it)
    except Exception: print("maprange FAIL", it)
r=nt.nodes.new("ShaderNodeValToRGB")
for it in ("CONSTANT","LINEAR","EASE"):
    try: r.color_ramp.interpolation=it; print("ramp ok", it)
    except Exception: print("ramp FAIL", it)
mx=nt.nodes.new("ShaderNodeMix"); mx.data_type="RGBA"
for bt in ("MIX","MULTIPLY","ADD","OVERLAY","SCREEN"):
    try: mx.blend_type=bt; print("mix ok", bt)
    except Exception: print("mix FAIL", bt)
print("mix sockets", [(i, s.identifier, s.enabled) for i,s in enumerate(mx.inputs)], [(i,s.identifier,s.enabled) for i,s in enumerate(mx.outputs)])
w=nt.nodes.new("ShaderNodeTexWhiteNoise")
for d in ("1D","2D","3D","4D"):
    w.noise_dimensions=d; print("wn", d, [(s.name,s.enabled) for s in w.inputs])
t=nt.nodes.new("ShaderNodeTangent")
for d in ("RADIAL","UV_MAP"):
    try: t.direction_type=d; print("tangent ok", d)
    except Exception: print("tangent FAIL", d)
ao=nt.nodes.new("ShaderNodeAmbientOcclusion"); print("ao props", [p.identifier for p in ao.bl_rna.properties if not p.is_readonly][-6:])
mp=nt.nodes.new("ShaderNodeMapping"); print("mapping vector_type", mp.vector_type)
sc=bpy.context.scene
sc.render.engine="CYCLES"
print("pixel_filter", sc.cycles.pixel_filter_type, sc.cycles.filter_width, "light tree", sc.cycles.use_light_tree, "clamp", sc.cycles.sample_clamp_direct, sc.cycles.sample_clamp_indirect, "denoiser", sc.cycles.denoiser, "adaptive", sc.cycles.use_adaptive_sampling, sc.cycles.adaptive_threshold)
l=bpy.data.lights.new("s","SPOT"); print("spot defaults", l.spot_size, l.spot_blend, l.shadow_soft_size, l.use_soft_falloff, l.normalize, l.exposure)
