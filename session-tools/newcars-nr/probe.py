"""What stands at a pixel of a hero still: probe.py <scene.blend> "x,y;x,y" (fractions of the frame)."""
import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[1], use_scripts=False)
sc=bpy.context.scene; cam=sc.camera; dg=bpy.context.evaluated_depsgraph_get()
sc.render.resolution_x, sc.render.resolution_y = 3840, 2160
tr,br,bl,tl=[cam.matrix_world@v for v in cam.data.view_frame(scene=sc)]; eye=cam.matrix_world.translation
for p in sys.argv[2].split(";"):
    x,y=(float(v) for v in p.split(",")); q=tl+(tr-tl)*x+(bl-tl)*y; d=(q-eye).normalized(); o=eye.copy(); out=[]
    for _ in range(5):
        hit,loc,nrm,idx,ob,_m=sc.ray_cast(dg,o,d)
        if not hit: out.append("nothing"); break
        e=ob.evaluated_get(dg); me=e.data; k=me.polygons[idx].material_index if ob.type=="MESH" and idx<len(me.polygons) else 0
        m=ob.data.materials[k].name if ob.data.materials and k<len(ob.data.materials) else None
        out.append(f"{ob.name} [{m}] n({nrm.x:.2f},{nrm.y:.2f},{nrm.z:.2f}) at ({loc.x:.2f},{loc.y:.2f},{loc.z:.2f})")
        if m and ("window" in m): o=loc+d*0.002; continue
        break
    print(f"PROBE {x:.4f},{y:.4f}: "+" -> ".join(out))
