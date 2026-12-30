import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
m=bpy.data.materials.new("haze"); m.use_nodes=True
print("mat nodes", [(n.bl_idname,n.name) for n in m.node_tree.nodes])
out=m.node_tree.nodes["Material Output"]; print("out in", [s.name for s in out.inputs])
print("mat cycles", [p.identifier for p in m.cycles.bl_rna.properties])
print("mat props vol", [p.identifier for p in m.bl_rna.properties if "vol" in p.identifier or "displ" in p.identifier])
nz=m.node_tree.nodes.new("ShaderNodeTexNoise")
try: print("noise outputs['Fac'] ->", nz.outputs["Fac"].name)
except Exception as e: print("noise Fac ERR", e)
print("noise outputs['Factor'] ->", nz.outputs["Factor"].identifier)
r=m.node_tree.nodes.new("ShaderNodeValToRGB")
try: print("ramp inputs['Fac'] ->", r.inputs["Fac"].name)
except Exception as e: print("ramp Fac ERR", e)
print("ramp inputs['Factor'] ->", r.inputs["Factor"].identifier)
mx=m.node_tree.nodes.new("ShaderNodeMix"); mx.data_type="RGBA"
print("mix enabled in", [(i,s.name,s.identifier) for i,s in enumerate(mx.inputs) if s.enabled], "out", [(i,s.name,s.identifier) for i,s in enumerate(mx.outputs) if s.enabled])
try: print("mix inputs['A'] with RGBA ->", mx.inputs["A"].identifier, mx.inputs["Factor"].identifier, mx.outputs["Result"].identifier)
except Exception as e: print("ERR", e)
mr=m.node_tree.nodes.new("ShaderNodeMapRange"); mr.interpolation_type="SMOOTHSTEP"
print("maprange smoothstep in", [(s.name,s.identifier) for s in mr.inputs if s.enabled])
vm=m.node_tree.nodes.new("ShaderNodeVectorMath"); vm.operation="DOT_PRODUCT"
print("vm dot in", [(i,s.name) for i,s in enumerate(vm.inputs) if s.enabled], "out", [(s.name,s.enabled) for s in vm.outputs])
vm.operation="NORMALIZE"; print("vm norm in", [(i,s.name) for i,s in enumerate(vm.inputs) if s.enabled], "out", [(s.name,s.enabled) for s in vm.outputs])
vm.operation="SCALE"; print("vm scale in", [(i,s.name) for i,s in enumerate(vm.inputs) if s.enabled])
vo=m.node_tree.nodes.new("ShaderNodeTexVoronoi"); vo.feature="F1"
print("voronoi out enabled", [(s.name,s.enabled) for s in vo.outputs], "in", [(s.name,s.enabled) for s in vo.inputs])
cam=m.node_tree.nodes.new("ShaderNodeCameraData"); print("camdata", [s.name for s in cam.outputs])
L=bpy.data.lights.new("s","SUN"); print("sun props", [p.identifier for p in L.bl_rna.properties if p.identifier not in bpy.types.ID.bl_rna.properties.keys()])
print("light cycles", [p.identifier for p in L.cycles.bl_rna.properties] if hasattr(L,"cycles") else None)
o=bpy.data.objects.new("s",L)
print("obj vis", [p.identifier for p in o.bl_rna.properties if p.identifier.startswith("visible_") or p.identifier.startswith("hide") or "shadow" in p.identifier])
# compositor
print("scene comp attrs", [a for a in dir(sc) if "comp" in a.lower() or a in("node_tree","use_nodes")])
print("render comp", [p.identifier for p in sc.render.bl_rna.properties if "compos" in p.identifier])
try:
    g=bpy.data.node_groups.new("Comp","CompositorNodeTree")
    sc.compositing_node_group=g
    rl=g.nodes.new("CompositorNodeRLayers")
    gl=g.nodes.new("CompositorNodeGlare")
    print("glare in", [(s.name,s.identifier,s.type, getattr(s,'default_value',None)) for s in gl.inputs])
    print("glare out", [s.name for s in gl.outputs])
    print("glare props", [(p.identifier, getattr(gl,p.identifier) if p.type in('ENUM','BOOLEAN','FLOAT','INT') else None, [e.identifier for e in p.enum_items] if p.type=='ENUM' else None) for p in gl.bl_rna.properties if p.identifier not in bpy.types.Node.bl_rna.properties.keys()])
    for s in gl.inputs:
        if s.type=="MENU": print("  menu", s.name, s.default_value)
    print("rl out", [s.name for s in rl.outputs if s.enabled])
    go=g.nodes.new("NodeGroupOutput")
    sock=g.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    print("group out in", [s.name for s in go.inputs])
    for idn in ("CompositorNodeComposite","CompositorNodeViewer","CompositorNodeLensdist","CompositorNodeEllipseMask","CompositorNodeMixRGB","ShaderNodeMix","CompositorNodeBlur"):
        try: n=g.nodes.new(idn); print("comp node ok", idn, [s.name for s in n.inputs])
        except Exception as e: print("comp node MISSING", idn)
except Exception as e:
    import traceback; traceback.print_exc()
