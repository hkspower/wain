# Flat-shaded sketches of the parts' geometry, no render: python3.13 quick.py id,id,...
import sys,time
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; ids=sys.argv[1]
sys.argv=["x","--out",S+"shopmods/q","--fonts",S+"stickers/fonts","--art",S+"shopmods/art","--only",ids,"--force"]
src=open("/home/user/wain/tools/blender/render_mods.py").read().replace("bpy.ops.render.render(write_still=True)","QUICK(path)",1).replace('if not args.big: finish(png, png[:-4] + ".webp")','pass',1).replace("os.path.abspath(__file__)",'"/home/user/wain/tools/blender/x.py"')
from PIL import Image,ImageDraw
def QUICK(path):
    import numpy as np,bpy
    g=globals(); sc=g["sc"]; dg=bpy.context.evaluated_depsgraph_get(); cam=sc.camera; W,H=640,400; V=np.array(cam.matrix_world.inverted()); f=cam.data.lens/36*W; T=[];C=[]
    L=np.array((-.45,-.6,.66)); L/=np.linalg.norm(L); R=np.array(sc.camera.matrix_world.to_3x3())
    for o in g["MADE"]:
        e=o.evaluated_get(dg); me=e.to_mesh(); 
        if me is None: continue
        me.calc_loop_triangles(); n=len(me.loop_triangles)
        if not n: e.to_mesh_clear(); continue
        v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get("co",v); v=v.reshape(-1,3); Mx=np.array(o.matrix_world); v=v@Mx[:3,:3].T+Mx[:3,3]; t=np.empty(n*3,np.int32); me.loop_triangles.foreach_get("vertices",t); tri=v[t.reshape(-1,3)]
        m=o.data.materials[0] if o.data.materials else None; col=(.5,.5,.5)
        if m and m.use_nodes:
            b=next((x for x in m.node_tree.nodes if x.type=="BSDF_PRINCIPLED"),None)
            if b: col=tuple(b.inputs["Base Color"].default_value[:3]); em=tuple(b.inputs["Emission Color"].default_value[:3]); col=em if b.inputs["Emission Strength"].default_value>0 and max(em)>0 and max(col)==0 else col
        T.append(tri); C.append(np.tile(np.array(col)**.45,(n,1))); e.to_mesh_clear()
    T=np.concatenate(T); C=np.concatenate(C); nr=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); nr/=np.linalg.norm(nr,axis=1)[:,None]+1e-9; P=T@V[:3,:3].T+V[:3,3]; z=-P[...,2]; x=P[...,0]/z*f+W/2; y=H/2-P[...,1]/z*f; view=np.array(cam.matrix_world.translation)-T.mean(1); s=np.sign((nr*view).sum(1)); nr*=s[:,None]; sh=np.clip(.32+.75*np.clip(nr@L,0,1),0,1.1); col=np.clip((C*.85+.12)*sh[:,None]*255,0,255).astype(int); im=Image.new("RGB",(W,H),(18,22,32)); d=ImageDraw.Draw(im)
    for i in np.argsort(-z.mean(1)): d.polygon([(x[i,0],y[i,0]),(x[i,1],y[i,1]),(x[i,2],y[i,2])],fill=tuple(col[i]))
    im.save(path)
exec(compile(src,"render_mods","exec"),globals())
