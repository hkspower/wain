import bpy, bmesh, sys
from mathutils import Vector
D=sys.argv[1]
for cid in sys.argv[2:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(f"{D}/src/blend/{cid}.blend", link=False) as (h,w): w.objects=list(h.objects)
    objs=[o for o in w.objects if o.type=="MESH"]
    for o in objs: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    H=max((o.matrix_world@Vector(c)).z for o in objs for c in o.bound_box); print("==",cid,"H %.2f"%H)
    for o in objs:
        names=[m.name.split(".")[0] if m else "" for m in o.data.materials]
        dark={i for i,n in enumerate(names) if n=="Screens"}
        if not dark: continue
        bm=bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        todo={f.index for f in bm.faces if f.material_index in dark}
        while todo:
            s=todo.pop(); patch=[s]; st=[s]
            while st:
                for e in bm.faces[st.pop()].edges:
                    for g in e.link_faces:
                        if g.index in todo: todo.discard(g.index); patch.append(g.index); st.append(g.index)
            A=sum(bm.faces[i].calc_area() for i in patch)
            pts=[o.matrix_world@v.co for i in patch for v in bm.faces[i].verts]
            lo,hi=Vector(map(min,*pts)),Vector(map(max,*pts)); cz=sum((o.matrix_world@bm.faces[i].calc_center_median()).z*bm.faces[i].calc_area() for i in patch)/max(A,1e-9)
            nz=sum(abs(bm.faces[i].normal.z)*bm.faces[i].calc_area() for i in patch)/max(A,1e-9)
            if cz>0.5*H and A>0.03: print("   %-16s faces %4d area %.2f cz/H %.2f  x %.2f..%.2f y %.2f..%.2f z %.2f..%.2f |nz| %.2f %s"%(o.name[:16],len(patch),A,cz/H,lo.x,hi.x,lo.y,hi.y,lo.z,hi.z,nz,"paint" if "paint" in names else ""))
        bm.free()
