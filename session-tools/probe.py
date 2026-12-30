import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath="/home/user/wain/press/renders/glb/zeta-300-gtr.glb")
allp=[]
for o in bpy.data.objects:
    if o.type!="MESH": continue
    ps=[o.matrix_world@Vector(c) for c in o.bound_box]
    allp+=ps
    n=o.name.lower()
    if any(k in n for k in ("driver","helmet","head","wheel_steer","steer","seat","dash","torso")):
        c=sum(ps,Vector())/8; print("OBJ",o.name,[round(v,2) for v in c])
mn=[min(p[i] for p in allp) for i in range(3)]; mx=[max(p[i] for p in allp) for i in range(3)]
print("BOX",[round(v,2) for v in mn],[round(v,2) for v in mx])
