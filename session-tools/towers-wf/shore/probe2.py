import bpy, sys, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for nm in ("Mesh_18","Mesh_19","Mesh_17","Mesh_14"):
    o=bpy.data.objects[nm]
    vs=[o.matrix_world@v.co for v in o.data.vertices]
    zs=sorted(set(round(v.z,2) for v in vs))
    print(nm,"z levels",zs)
    for z in zs:
        ring=[v for v in vs if abs(v.z-z)<0.01]
        cx=sum(v.x for v in ring)/len(ring); cy=sum(v.y for v in ring)/len(ring)
        rs=[math.hypot(v.x-cx,v.y-cy) for v in ring]
        print("   z",z,"n",len(ring),"c",round(cx,1),round(cy,1),"r",round(min(rs),1),round(max(rs),1), "x",round(min(v.x for v in ring),1),round(max(v.x for v in ring),1),"y",round(min(v.y for v in ring),1),round(max(v.y for v in ring),1))
# node/enum introspection
def enum(cls, prop):
    return [e.identifier for e in cls.bl_rna.properties[prop].enum_items]
print("TexSky sky_type", enum(bpy.types.ShaderNodeTexSky,"sky_type"))
print("Math ops", [e for e in enum(bpy.types.ShaderNodeMath,"operation")])
print("VecMath ops", enum(bpy.types.ShaderNodeVectorMath,"operation"))
print("Object instance_type", enum(bpy.types.Object,"instance_type"))
print("Mix data_type", enum(bpy.types.ShaderNodeMix,"data_type"), enum(bpy.types.ShaderNodeMix,"blend_type")[:8])
print("MapRange", enum(bpy.types.ShaderNodeMapRange,"interpolation_type"), enum(bpy.types.ShaderNodeMapRange,"data_type"))
print("Noise", enum(bpy.types.ShaderNodeTexNoise,"noise_dimensions"), enum(bpy.types.ShaderNodeTexNoise,"noise_type"))
print("Voronoi", enum(bpy.types.ShaderNodeTexVoronoi,"feature"), enum(bpy.types.ShaderNodeTexVoronoi,"distance"))
print("Wave", enum(bpy.types.ShaderNodeTexWave,"wave_type"), enum(bpy.types.ShaderNodeTexWave,"bands_direction"), enum(bpy.types.ShaderNodeTexWave,"wave_profile"))
print("WhiteNoise", enum(bpy.types.ShaderNodeTexWhiteNoise,"noise_dimensions"))
print("Mapping", enum(bpy.types.ShaderNodeMapping,"vector_type"))
m=bpy.data.materials.new("t"); m.use_nodes=True
nt=m.node_tree
print("default nodes", [n.name for n in nt.nodes])
def sockets(idname, setup=None):
    n=nt.nodes.new(idname)
    if setup: setup(n)
    print(idname, "IN", [(s.name,s.identifier,s.type) for s in n.inputs if s.enabled], "OUT", [(s.name,s.identifier) for s in n.outputs if s.enabled])
    return n
for idn in ("ShaderNodeBsdfPrincipled","ShaderNodeTexNoise","ShaderNodeTexVoronoi","ShaderNodeTexWave","ShaderNodeTexWhiteNoise","ShaderNodeBump","ShaderNodeNewGeometry","ShaderNodeCameraData","ShaderNodeLightPath","ShaderNodeMapping","ShaderNodeTexCoord","ShaderNodeSeparateXYZ","ShaderNodeCombineXYZ","ShaderNodeMath","ShaderNodeVectorMath","ShaderNodeMapRange","ShaderNodeValToRGB","ShaderNodeMixShader","ShaderNodeBsdfTransparent","ShaderNodeEmission","ShaderNodeLayerWeight","ShaderNodeFresnel","ShaderNodeAttribute","ShaderNodeVertexColor","ShaderNodeUVMap","ShaderNodeTexBrick","ShaderNodeObjectInfo","ShaderNodeBsdfGlossy","ShaderNodeBsdfDiffuse","ShaderNodeAddShader","ShaderNodeTexSky","ShaderNodeVolumeScatter","ShaderNodeVolumePrincipled","ShaderNodeTexGradient","ShaderNodeHueSaturation","ShaderNodeNormalMap","ShaderNodeBlackbody","ShaderNodeClamp","ShaderNodeRGBCurve","ShaderNodeTexMagic"):
    try: sockets(idn)
    except Exception as e: print("FAIL",idn,e)
n=nt.nodes.new("ShaderNodeMix"); n.data_type="RGBA"
print("Mix RGBA IN",[(i,s.name,s.identifier,s.type) for i,s in enumerate(n.inputs) if s.enabled],"OUT",[(i,s.name,s.identifier) for i,s in enumerate(n.outputs) if s.enabled])
n=nt.nodes.new("ShaderNodeMix"); n.data_type="FLOAT"
print("Mix FLOAT IN",[(i,s.name,s.identifier,s.type) for i,s in enumerate(n.inputs) if s.enabled],"OUT",[(i,s.name,s.identifier) for i,s in enumerate(n.outputs) if s.enabled])
n=nt.nodes.new("ShaderNodeMath"); n.operation="SMOOTH_MIN"
print("SMOOTH_MIN IN",[(i,s.name,s.identifier) for i,s in enumerate(n.inputs) if s.enabled], "use_clamp", n.use_clamp)
n=nt.nodes.new("ShaderNodeMapRange"); n.interpolation_type="SMOOTHSTEP"
print("MapRange SMOOTHSTEP IN",[(i,s.name,s.identifier) for i,s in enumerate(n.inputs) if s.enabled], "clamp", n.clamp)
print("mat.cycles props", [p.identifier for p in m.cycles.bl_rna.properties])
print("emission_sampling", enum(type(m.cycles),"emission_sampling") if "emission_sampling" in m.cycles.bl_rna.properties else None)
print("mat props", [p.identifier for p in m.bl_rna.properties if "displace" in p.identifier or "shadow" in p.identifier or "blend" in p.identifier or "surface" in p.identifier])
sc=bpy.context.scene
sc.render.engine="CYCLES"
print("cycles light_tree", sc.cycles.use_light_tree, "caustics", sc.cycles.caustics_reflective, sc.cycles.caustics_refractive, "volume props", [p.identifier for p in sc.cycles.bl_rna.properties if "volume" in p.identifier or "clamp" in p.identifier or "glossy" in p.identifier or "bounce" in p.identifier or "denois" in p.identifier])
o=bpy.data.objects["Mesh_18"]
print("obj vis props", [p.identifier for p in o.bl_rna.properties if "visible" in p.identifier or "instance" in p.identifier or "hide" in p.identifier])
l=bpy.data.lights.new("p","POINT"); print("point props",[p.identifier for p in l.bl_rna.properties if "shadow" in p.identifier or "soft" in p.identifier or "radius" in p.identifier or "energy" in p.identifier or "spec" in p.identifier])
print("view transforms", enum(type(sc.view_settings),"view_transform") if False else sc.view_settings.view_transform, "looks", sc.view_settings.look)
