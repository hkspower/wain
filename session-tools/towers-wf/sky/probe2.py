import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
vs = sc.view_settings
print("default VT", vs.view_transform, "look", vs.look, "display", sc.display_settings.display_device)
for vt in ["ACES 1.3","ACES 2.0","AgX","Filmic","Standard","Khronos PBR Neutral","Raw","Bogus"]:
    try:
        vs.view_transform = vt
        print("OK", vt, "->", vs.view_transform)
        for lk in ["None","AgX - Punchy","Medium High Contrast","ACES 1.3 - Punchy","Punchy","High Contrast","Medium Contrast"]:
            try:
                vs.look = lk; print("   look ok", lk)
            except Exception as e: print("   look ERR", lk, str(e)[:200])
        vs.look="None"
    except Exception as e: print("ERR", vt, str(e)[:300])
vs.view_transform="ACES 1.3"
vs.use_white_balance=True
print("WB", vs.white_balance_temperature, vs.white_balance_tint, list(vs.white_balance_whitepoint))
for p in ("white_balance_temperature","white_balance_tint","exposure","gamma"):
    pr=vs.bl_rna.properties[p]; print(p, pr.hard_min, pr.hard_max, pr.default)
print("seq colorspace", sc.sequencer_colorspace_settings.name)
print("img settings", [p.identifier for p in sc.render.image_settings.bl_rna.properties])
print("file_format", sc.render.image_settings.file_format, sc.render.image_settings.color_depth)
w = bpy.data.worlds.new("w"); w.use_nodes=True
print("world nodes", [n.bl_idname for n in w.node_tree.nodes], [s.name for s in w.node_tree.nodes["Background"].inputs])
print("mist", [p.identifier for p in w.mist_settings.bl_rna.properties])
wc=w.cycles
for p in ("sampling_method","volume_sampling","volume_interpolation"):
    print(p, getattr(wc,p), [e.identifier for e in wc.bl_rna.properties[p].enum_items])
print("sample_map_resolution", wc.sample_map_resolution, "max_bounces", wc.max_bounces, "vss", wc.volume_step_size)
c=sc.cycles
for p in ("volume_step_rate","volume_preview_step_rate","volume_max_steps","volume_biased","volume_bounces","max_bounces","diffuse_bounces","glossy_bounces","transmission_bounces","transparent_max_bounces","sample_clamp_direct","sample_clamp_indirect","caustics_reflective","caustics_refractive","denoiser","use_light_tree","use_volume_guiding","light_sampling_threshold","use_adaptive_sampling","adaptive_threshold","blur_glossy","film_exposure","pixel_filter_type","filter_width"):
    try: print(p, getattr(c,p))
    except Exception as e: print("NO", p)
print("denoiser enum", [e.identifier for e in c.bl_rna.properties["denoiser"].enum_items])
print("cycles all", [p.identifier for p in c.bl_rna.properties])
# node existence
nt=w.node_tree
for idn in ["ShaderNodeTexSky","ShaderNodeTexNoise","ShaderNodeTexVoronoi","ShaderNodeTexWave","ShaderNodeTexGradient","ShaderNodeTexCoord","ShaderNodeMapping","ShaderNodeSeparateXYZ","ShaderNodeCombineXYZ","ShaderNodeValToRGB","ShaderNodeMapRange","ShaderNodeMath","ShaderNodeVectorMath","ShaderNodeMix","ShaderNodeMixRGB","ShaderNodeBlackbody","ShaderNodeBackground","ShaderNodeEmission","ShaderNodeAddShader","ShaderNodeMixShader","ShaderNodeLightPath","ShaderNodeVolumeScatter","ShaderNodeVolumeAbsorption","ShaderNodeVolumePrincipled","ShaderNodeNewGeometry","ShaderNodeObjectInfo","ShaderNodeRGBCurve","ShaderNodeHueSaturation","ShaderNodeGamma","ShaderNodeBrightContrast","ShaderNodeTexWhiteNoise","ShaderNodeVolumeCoefficients","ShaderNodeClamp","ShaderNodeRadialTiling","ShaderNodeTexGabor"]:
    try:
        n=nt.nodes.new(idn)
        extra={p.identifier: (getattr(n,p.identifier), [e.identifier for e in p.enum_items] if p.type=="ENUM" else None) for p in n.bl_rna.properties if p.identifier not in bpy.types.Node.bl_rna.properties.keys() and p.type in("ENUM","BOOLEAN","FLOAT","INT")}
        print(idn, "IN", [(s.name,s.identifier,s.type,s.enabled) for s in n.inputs], "OUT", [(s.name,s.identifier) for s in n.outputs], extra)
    except Exception as e: print("MISSING", idn, str(e)[:100])
