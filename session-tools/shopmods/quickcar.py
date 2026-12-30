import bpy,numpy as np,sys
from mathutils import Vector
from PIL import Image,ImageDraw
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shopmods/"; bpy.ops.wm.open_mainfile(filepath=S+"car/gtr.blend"); sc=bpy.context.scene; dg=bpy.context.evaluated_depsgraph_get(); T=[];C=[];N=[];NMS=[]
for o in sc.objects:
    if o.type!="MESH" or o.name.startswith("cove"): continue
    e=o.evaluated_get(dg); me=e.to_mesh(); me.calc_loop_triangles(); n=len(me.loop_triangles); v=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get("co",v); X=np.array(o.matrix_world); v=v.reshape(-1,3)@X[:3,:3].T+X[:3,3]; t=np.empty(n*3,np.int32); me.loop_triangles.foreach_get("vertices",t); mi=np.empty(n,np.int32); me.loop_triangles.foreach_get("material_index",mi); T.append(v[t.reshape(-1,3)]); names=[m.name for m in o.data.materials]; cols={"hero-paint":(.35,.45,.75),"hero-trim":(.1,.1,.1),"hero-window":(.15,.2,.25),"hero-carbon":(.2,.2,.2),"hero-headlamp":(.9,.9,.95),"hero-seal":(.05,.05,.05)}; C.append(np.array([cols.get(names[min(i,len(names)-1)],(.45,.4,.4)) for i in mi])); N.append(np.array([names[min(i,len(names)-1)]=="hero-paint" for i in mi])); NMS.append(np.array([names[min(i,len(names)-1)] for i in mi])); e.to_mesh_clear()
NM=np.concatenate(NMS); T=np.concatenate(T); C0=np.concatenate(C); P=np.concatenate(N); nr=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); nr/=np.linalg.norm(nr,axis=1)[:,None]+1e-9; c=T.mean(1)
from collections import Counter; print('roof is',Counter(NM[(abs(c[:,0])<.3)&(c[:,1]>-.2)&(c[:,1]<.8)&(c[:,2]>1.1)&(nr[:,2]>.5)]), 'side',Counter(NM[(c[:,0]>.85)&(abs(c[:,1])<.8)&(c[:,2]>.45)]))
q=c[P]; print("bonnet/roof heights by y:",[(round(y,1),round(float(q[(abs(q[:,1]-y)<.05)&(abs(q[:,0])<.3)][:,2].max(initial=0)),2)) for y in np.arange(-2.3,2.4,.3)])
exec(open(S+"cams.py").read())
def draw(cam,C,out):
    at,to,lens=cam; f=lens/36*640; d=(Vector(to)-Vector(at)); R=np.array(d.to_track_quat("-Z","Y").to_matrix()); Q=(T-np.array(at))@R; z=-Q[...,2]; x=Q[...,0]/z*f+320; y=200-Q[...,1]/z*f; s=np.sign((nr*(np.array(at)-c)).sum(1)); sh=np.clip(.35+.7*np.clip((nr*s[:,None])@(np.array((.3,-.55,.78))),0,1),0,1); col=np.clip(C*sh[:,None]*255*1.15+8,0,255).astype(int); im=Image.new("RGB",(640,400),(14,18,26)); g=ImageDraw.Draw(im); ok=(x.max(1)>0)&(x.min(1)<640)&(y.max(1)>0)&(y.min(1)<400)
    for i in np.argsort(-z.mean(1)):
        if ok[i]: g.polygon([(x[i,0],y[i,0]),(x[i,1],y[i,1]),(x[i,2],y[i,2])],fill=tuple(col[i]))
    im.save(out)
def mask(full):
    X,Y,Z=abs(c[:,0]),c[:,1],c[:,2]; up=abs(nr[:,2])>.35; p=lambda x1,y0,y1,zm,sl=0,u=True:(X<x1+Y*sl)&(Y>y0)&(Y<y1)&(Z>zm)&(up|(not u)); m=np.zeros(len(c),bool)
    for a in (PANELS+(FULL if full else [])): m|=p(*a)
    if full: m|=Z<LOW
    return m&P
for k,v in CAM.items(): draw(v,C0,S+f"q/car-{k}.png")
for n,f in (("panels",0),("full",1)):
    C=C0.copy(); C[mask(f)]=(.12,.12,.13); draw(CAM["high"],C,S+f"q/car-{n}.png")
