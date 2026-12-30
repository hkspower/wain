import bpy, bmesh, sys
from mathutils import Vector
D=sys.argv[1]
for cid in sys.argv[2:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(f"{D}/src/blend/{cid}.blend", link=False) as (h,w): w.objects=list(h.objects)
    objs=[o for o in w.objects if o.type=="MESH"]
    for o in objs: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update(); H=max((o.matrix_world@Vector(c)).z for o in objs for c in o.bound_box)
    for o in objs:
        names=[m.name.split(".")[0] if m else "" for m in o.data.materials]
        if "paint" not in names or "Screens" not in names: continue
        bm=bmesh.new(); bm.from_mesh(o.data); k=names.index("Screens"); hist={}
        for f in bm.faces:
            if f.material_index!=k or f.calc_center_median().z<0.60*H or f.calc_center_median().z>0.97*H: continue
            wd=f.calc_area()/max(e.calc_length() for e in f.edges); b=min(int(wd*100),30); hist.setdefault(b,[0,0.0]); hist[b][0]+=1; hist[b][1]+=f.calc_area()
        print(cid,"width cm: faces/area ->"," ".join(f"{b}:{n}/{a:.2f}" for b,(n,a) in sorted(hist.items())))
