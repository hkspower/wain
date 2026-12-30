import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=sys.argv[1]); bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type!="MESH": continue
    ps=[o.matrix_world@Vector(c) for c in o.bound_box]; lo,hi=Vector(map(min,*ps)),Vector(map(max,*ps)); c=(lo+hi)/2
    if c.x>0.5 and c.y<-0.8 and c.z<0.5 and (hi-lo).y<0.8:
        print("  %-14s %-10s x %.3f..%.3f  radius %.3f  faces %d"%(o.name[:14],o.data.materials[0].name if o.data.materials else None,lo.x,hi.x,(hi-lo).z/2,len(o.data.polygons)))
