import bpy, sys, json
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
objs=[o for o in bpy.data.objects if o.type=="MESH"]
print("objects",len(objs),"materials",len(bpy.data.materials),"images",len(bpy.data.images))
for o in objs:
    if o.name.startswith(("cityBlocks","cityDrums","street-lamp-lens","mesh","road","sea","ground","palm-crowns-kept","planting","speed-sign-face")):
        me=o.data
        print(" OBJ %-22s verts %6d attrs %s colors %s uv %s mats %s rotmode %s"%(o.name,len(me.vertices),[a.name+":"+a.data_type+":"+a.domain for a in me.attributes if not a.name.startswith(".") and a.name not in ("position","sharp_face","material_index")][:8],[c.name for c in me.color_attributes],[u.name for u in me.uv_layers],[m.name for m in me.materials],o.rotation_mode))
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt=m.node_tree
    b=nt.nodes.get("Principled BSDF")
    if not b: print(" MAT",m.name,"no principled", [n.bl_idname for n in nt.nodes][:6]); continue
    def src(sock):
        s=b.inputs[sock]
        if s.is_linked:
            n=s.links[0].from_node
            return n.bl_idname.replace("ShaderNode","")+(":"+n.image.name if getattr(n,"image",None) else "")
        v=s.default_value
        try: return [round(x,3) for x in v][:3]
        except TypeError: return round(v,3)
    imgs=[(n.name,n.image.name if n.image else None,n.interpolation,[l.to_node.bl_idname.replace("ShaderNode","")+"."+l.to_socket.name for o_ in n.outputs for l in o_.links][:3]) for n in nt.nodes if n.bl_idname=="ShaderNodeTexImage"]
    if m.name.startswith(("facade","lamp-lens","road","sea","mesh","palm","speed","planting","street-columns","cityParapets")) or "unlit" in m.name:
        print(" MAT %-22s base %s emis %s str %s rough %s alpha %s blend %s"%(m.name,src("Base Color"),src("Emission Color"),src("Emission Strength"),src("Roughness"),src("Alpha"),getattr(m,"surface_render_method","?")))
        for i in imgs: print("       img",i)
        print("       nodes",[n.bl_idname.replace("ShaderNode","") for n in nt.nodes])
for g in bpy.data.node_groups: print(" GROUP",g.name,[n.bl_idname for n in g.nodes][:5])
