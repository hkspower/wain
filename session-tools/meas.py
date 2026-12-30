import bpy, json, sys
from mathutils import Vector
exp = json.load(open(sys.argv[-2]))
res = []
for e in exp:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f"/home/user/wain/press/renders/glb/{e['id']}.glb")
    pts=[]; paint=None; tyre=[]
    for o in bpy.data.objects:
        if o.type!="MESH": continue
        ps=[o.matrix_world@Vector(c) for c in o.bound_box]
        pts+=ps
        for m in o.data.materials:
            if m and m.name=="paint" and m.node_tree and paint is None:
                n=m.node_tree.nodes.get("Principled BSDF")
                if n: paint=[round(v,4) for v in n.inputs["Base Color"].default_value[:3]]
            if m and m.name=="tire": tyre+=ps
    mn=[min(p[i] for p in pts) for i in range(3)]; mx=[max(p[i] for p in pts) for i in range(3)]
    tx=[min(p.x for p in tyre), max(p.x for p in tyre)] if tyre else [0,0]
    e.update(boxW=round(mx[0]-mn[0],3), boxL=round(mx[1]-mn[1],3), boxH=round(mx[2]-mn[2],3), track_outer=round(tx[1]-tx[0],3), paintLinear=paint)
    res.append(e)
json.dump(res, open(sys.argv[-1],"w"))
