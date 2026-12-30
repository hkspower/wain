import bpy, sys
from mathutils import Vector
print("VERSION", bpy.app.version_string)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.data.objects:
    if o.type=="MESH":
        bb=[o.matrix_world@Vector(v) for v in o.bound_box]
        mn=[min(p[i] for p in bb) for i in range(3)]; mx=[max(p[i] for p in bb) for i in range(3)]
        print(o.name, len(o.data.vertices), len(o.data.polygons), [round(x,1) for x in mn],[round(x,1) for x in mx], [m.name for m in o.data.materials])
    else: print(o.name,o.type, o.parent)
for m in bpy.data.materials:
    print("MAT",m.name)
    if m.use_nodes:
        for n in m.node_tree.nodes:
            print("   ",n.bl_idname,n.name)
            if n.bl_idname=="ShaderNodeBsdfPrincipled":
                print("     base",tuple(round(x,3) for x in n.inputs["Base Color"].default_value), "rough",n.inputs["Roughness"].default_value,"metal",n.inputs["Metallic"].default_value, "em", tuple(round(x,3) for x in n.inputs["Emission Color"].default_value), n.inputs["Emission Strength"].default_value, [ (l.from_node.name,l.to_socket.name) for l in m.node_tree.links])
