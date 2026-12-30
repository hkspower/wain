import sys
sys.argv=["x","--out",sys.argv[0]+"_o","--preview","--samples","1"]
src=open("/home/user/wain/tools/blender/render_emblem.py").read().replace('bpy.ops.render.render(write_still=True)','')
exec(compile(src,"emblem","exec"))
for ob in bpy.data.objects:
    if ob.type=='CURVE':
        m=ob.data.materials[0] if ob.data.materials else None
        print(ob.name, m.name if m else None)
m=bpy.data.materials['ink']; b=m.node_tree.nodes['Principled BSDF']
print('ink base',tuple(b.inputs['Base Color'].default_value),'metal',b.inputs['Metallic'].default_value)
print('lights',[(o.name,o.data.energy) for o in bpy.data.objects if o.type=='LIGHT'])
