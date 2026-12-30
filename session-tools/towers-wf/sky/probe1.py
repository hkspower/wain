import bpy
print("VER", bpy.app.version_string)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
vs = sc.view_settings
print("VT", [e.identifier for e in vs.bl_rna.properties["view_transform"].enum_items])
for vt in ["ACES 1.3","ACES 2.0","AgX","Filmic","Standard"]:
    try:
        vs.view_transform = vt
        print(vt, "LOOKS", [e.identifier for e in vs.bl_rna.properties["look"].enum_items][:40])
    except Exception as e: print(vt, "ERR", e)
print("VS props", [p.identifier for p in vs.bl_rna.properties])
print("display", sc.display_settings.display_device, [p.identifier for p in sc.display_settings.bl_rna.properties])
w = bpy.data.worlds.new("w"); w.use_nodes=True
nt = w.node_tree
sky = nt.nodes.new("ShaderNodeTexSky")
print("SKY types", [e.identifier for e in sky.bl_rna.properties["sky_type"].enum_items])
print("SKY props", [(p.identifier, p.type) for p in sky.bl_rna.properties if not p.identifier.startswith("bl_")])
for t in [e.identifier for e in sky.bl_rna.properties["sky_type"].enum_items]:
    sky.sky_type = t
    print(t, {p.identifier: getattr(sky,p.identifier) for p in sky.bl_rna.properties if p.type in ("FLOAT","BOOLEAN","INT","ENUM") and p.identifier not in ("bl_idname","bl_label")  and not p.identifier.startswith("bl_") and p.identifier not in("location","width","height","dimensions","color","location_absolute","warning_propagation")})
    print("  inputs", [(s.name, s.enabled) for s in sky.inputs], "outputs", [s.name for s in sky.outputs])
for p in sky.bl_rna.properties:
    if p.type=="FLOAT" and not p.identifier.startswith("bl_"):
        print(p.identifier, p.hard_min, p.hard_max, p.soft_min, p.soft_max, p.default if not p.is_array else list(p.default_array), p.unit, p.subtype)
print("world props", [p.identifier for p in w.bl_rna.properties])
try:
    print("world cycles", [p.identifier for p in w.cycles.bl_rna.properties])
except Exception as e: print("ERR",e)
print("cycles props vol", [p.identifier for p in sc.cycles.bl_rna.properties if "volume" in p.identifier or "clamp" in p.identifier or "denois" in p.identifier or "bounce" in p.identifier or "caustic" in p.identifier or "light" in p.identifier])
