import bpy; from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/cars2/glb/black-demon.glb"); bpy.context.view_layer.update()
P=[]
for o in bpy.data.objects:
    if o.type!="MESH": continue
    for p in o.data.polygons:
        if o.data.materials[p.material_index].name.startswith("exhaust-tip"): P+=[o.matrix_world@o.data.vertices[i].co for i in p.vertices]
back=max(v.y for v in P); R=[v for v in P if v.y>back-0.012 and v.x>0]; xs=sorted(set(round(v.x,3) for v in R)); print(back,len(R),xs[:60]); print(sorted(set(round(v.z,3) for v in R))[:40])
