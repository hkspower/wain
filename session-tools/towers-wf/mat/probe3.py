import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
print("has node_tree", hasattr(sc,"node_tree"), "compositing_node_group", hasattr(sc,"compositing_node_group"), "use_nodes", hasattr(sc,"use_nodes"))
ng=bpy.data.node_groups.new("Comp","CompositorNodeTree")
for idn in ("CompositorNodeRLayers","CompositorNodeGlare","NodeGroupOutput","CompositorNodeLensdist","CompositorNodeViewer","CompositorNodeComposite","CompositorNodeMixRGB","ShaderNodeMix","CompositorNodeEllipseMask","CompositorNodeBlur"):
    try:
        n=ng.nodes.new(idn)
        print("OK", idn, "IN", [(i.name,i.type) for i in n.inputs], "OUT", [o.name for o in n.outputs])
        if idn=="CompositorNodeGlare":
            print("  props", [p.identifier for p in n.bl_rna.properties if not p.is_readonly])
            for i in n.inputs:
                if hasattr(i,"default_value"):
                    try: print("    ", i.name, i.identifier, i.default_value if not hasattr(i.default_value,"__len__") or isinstance(i.default_value,str) else tuple(i.default_value))
                    except Exception as e: print("    ", i.name, "ERR", e)
                if i.type=="MENU":
                    try: print("     menu items", [e.identifier for e in i.bl_rna.properties["default_value"].enum_items])
                    except Exception as e: print("     menu err", e)
        if idn=="CompositorNodeLensdist":
            print("  props", [p.identifier for p in n.bl_rna.properties if not p.is_readonly])
    except Exception as e:
        print("FAIL", idn, e)
print("iface", [m for m in dir(ng.interface) if not m.startswith("_")])
# lights
l=bpy.data.lights.new("s","SPOT")
print("SPOT props", [p.identifier for p in l.bl_rna.properties if not p.is_readonly])
p=bpy.data.lights.new("p","POINT")
print("POINT props", [p_.identifier for p_ in p.bl_rna.properties if not p_.is_readonly])
c=bpy.data.cameras.new("c")
print("CAM props", [p.identifier for p in c.bl_rna.properties if not p.is_readonly])
print("DOF props", [p.identifier for p in c.dof.bl_rna.properties if not p.is_readonly])
print("cycles", [p.identifier for p in sc.cycles.bl_rna.properties if any(k in p.identifier for k in ("clamp","caustic","volume","denois","adaptive","blur","glossy","light_threshold","max_bounces","bounces"))])
print("view transforms", [e.identifier for e in sc.view_settings.bl_rna.properties["view_transform"].enum_items])
try: print("looks", [e.identifier for e in sc.view_settings.bl_rna.properties["look"].enum_items][:40])
except Exception as e: print(e)
m=bpy.data.materials.new("m"); m.use_nodes=True
nt=m.node_tree
for idn in ("ShaderNodeTexWhiteNoise","ShaderNodeTangent","ShaderNodeVectorMath","ShaderNodeMapRange","ShaderNodeValToRGB","ShaderNodeMix","ShaderNodeNewGeometry","ShaderNodeLayerWeight","ShaderNodeLightPath","ShaderNodeObjectInfo","ShaderNodeTexCoord","ShaderNodeTexVoronoi","ShaderNodeTexNoise","ShaderNodeBump","ShaderNodeSeparateXYZ","ShaderNodeCombineXYZ","ShaderNodeMath","ShaderNodeUVMap","ShaderNodeNormalMap","ShaderNodeMapping","ShaderNodeEmission","ShaderNodeAddShader","ShaderNodeMixShader","ShaderNodeBlackbody","ShaderNodeClamp","ShaderNodeTexWave","ShaderNodeAmbientOcclusion","ShaderNodeFresnel","ShaderNodeSeparateColor","ShaderNodeRGBCurve"):
    try:
        n=nt.nodes.new(idn)
        extra={}
        for a in ("operation","data_type","blend_type","interpolation_type","noise_dimensions","direction_type","feature","distance","voronoi_dimensions","mode","wave_type","bands_direction","clamp","clamp_factor","factor_mode"):
            if hasattr(n,a):
                extra[a]=getattr(n,a)
        print("OK", idn, "IN", [i.name+"("+i.identifier+")" if i.name!=i.identifier else i.name for i in n.inputs], "OUT", [o.name for o in n.outputs], extra)
    except Exception as e:
        print("FAIL", idn, e)
