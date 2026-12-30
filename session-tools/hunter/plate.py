import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=sys.argv[1]); bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type!="MESH": continue
    names=[m.name if m else None for m in o.data.materials]
    if any(n and n.startswith(("plate","decal","exhaust")) for n in names):
        ps=[o.matrix_world@Vector(c) for c in o.bound_box]; lo,hi=Vector(map(min,*ps)),Vector(map(max,*ps))
        print("  ",o.name,names,[round(v,2) for v in lo],[round(v,2) for v in hi],len(o.data.polygons),[n.image.name+str(tuple(n.image.size)) for m in o.data.materials if m for n in m.node_tree.nodes if n.type=="TEX_IMAGE" and n.image])
