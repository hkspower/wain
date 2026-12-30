import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=sys.argv[1]); bpy.context.view_layer.update()
rows=[]
for o in bpy.data.objects:
    if o.type!="MESH": continue
    ps=[o.matrix_world@Vector(c) for c in o.bound_box]; lo,hi=Vector(map(min,*ps)),Vector(map(max,*ps)); c=(lo+hi)/2; m=o.data.materials[0].name if o.data.materials else None
    front=abs(c.x)<0.35 and abs(c.y+2.053)<0.35 and c.z<0.9 and (hi-lo).y<1.25
    rear=c.x>0.6 and abs(c.y-1.205)<0.3 and c.z<0.8 and (hi-lo).y<1.05
    if front or rear: rows.append(("front" if front else "rear",m,o.name,[round(v,3) for v in lo],[round(v,3) for v in hi],len(o.data.polygons)))
for r in sorted(rows,key=lambda r:(r[0],str(r[1]))): print("  ",*r)
