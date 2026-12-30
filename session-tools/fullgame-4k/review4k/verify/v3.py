import json, struct, math, numpy as np, collections
from PIL import Image
F='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/'
S=json.load(open(F+'sharq/scene.json')); ROWS=np.array(S['centreline']['rows'])
# ---- fill mirror projection per view
mt=np.array(S['env']['moon']['toward']); mt=mt/np.linalg.norm(mt)
f=np.array([-mt[0],-mt[1],0.37]); f/=np.linalg.norm(f); d=np.array([f[0],f[1],-f[2]])
print('fill toward-light',f.round(4),'elevation %.1f deg, azimuth %.1f deg left of travel'%(math.degrees(math.asin(f[2])),math.degrees(math.atan2(-f[0],f[1]))))
i=np.argmin(abs(ROWS[:,0]-6)); print('road heading at ds=6: t=(%.4f,%.4f)'%(ROWS[i,3],ROWS[i,4]),' at ds=-11: ',ROWS[np.argmin(abs(ROWS[:,0]+11)),3:5].round(4),' at ds=+25:',ROWS[np.argmin(abs(ROWS[:,0]-25)),3:5].round(4))
h2=ROWS[i,3:5]; hvec=np.array([h2[0],h2[1],0.0]); rvec=np.array([h2[1],-h2[0],0.0])
VIEWS={"front":((11.5,1.9,0.75),(0.0,0.1,1.80),35.0),"rear":((-10.0,3.4,1.35),(4.0,-0.75,0.75),33.0),"side":((12.0,-5.0,1.7),(0.0,0.4,0.72),46.0),"wide":((-17.0,-4.2,3.4),(30.0,1.2,2.2),24.0),"wide-back":((19.0,3.5,3.6),(-30.0,-2.0,6.0),24.0),"hero":((17.0,-5.6,1.3),(0.0,0.3,0.70),70.0)}
P=lambda t: hvec*t[0]+rvec*t[1]+np.array([0,0,t[2]])
for nm,(c,a,lens) in VIEWS.items():
    C,A=P(c),P(a); fw=(A-C)/np.linalg.norm(A-C); rt=np.cross(fw,[0,0,1]); rt/=np.linalg.norm(rt); up=np.cross(rt,fw); fp=lens/36*3840
    z=d@fw
    ang=math.degrees(math.acos(max(-1,min(1,z))))
    if z>0.05:
        x=1920+fp*(d@rt)/z; y=1080-fp*(d@up)/z; rad=fp*math.tan(math.radians(6))/ (z*z) 
        print('  %-9s mirror image of fill centre (%.0f, %.0f) px, about %.0f px across near the axis (%.0f px radially here); %.0f deg off axis; in frame: %s'%(nm,x,y,2*fp*math.tan(math.radians(6)),2*rad,ang,(-400<x<4240 and -400<y<2560)))
    else: print('  %-9s mirror image of fill is %.0f deg off the camera axis: behind or far outside the frame'%(nm,ang))
    # top of frame elevation and star disc size
    print('            lens %.0f mm: star outer disc %.1f-%.1f px; frame spans elevation %.1f to %.1f deg'%(lens,2*0.0003*fp,2*0.0006*fp,math.degrees(math.asin(fw[2]))-math.degrees(math.atan(10.125/lens)),math.degrees(math.asin(fw[2]))+math.degrees(math.atan(10.125/lens))))
# ---- wide blob: prev11 vs prev12
L=lambda x:(0.2126*x[...,0]+0.7152*x[...,1]+0.0722*x[...,2])
for pv in ('prev10','prev11','prev12'):
    try:
        w=L(np.asarray(Image.open(F+pv+'/game-wide.png').convert('RGB')).astype(float)); reg=w[400:540,60:420]
        ys,xs=np.where(reg>=180); print(pv,'wide: px>=180 in x60-420,y400-540: %d (%.2f%% of frame), >=235: %d, max %.0f'%(len(ys),100*len(ys)/w.size,(reg>=235).sum(),reg.max()), 'bbox x %d-%d y %d-%d'%(xs.min()+60,xs.max()+60,ys.min()+400,ys.max()+400) if len(ys) else '')
    except Exception as e: print(pv,'no wide',e)
for pv in ('prev11','prev12'):
    try:
        w=L(np.asarray(Image.open(F+pv+'/game-rear.png').convert('RGB')).astype(float)); reg=w[490:540,520:640]; print(pv,'rear bottom patch max %.0f, px>=180: %d'%(reg.max(),(reg>=180).sum()))
    except Exception as e: print(pv,'no rear',e)
z=np.asarray(Image.open(F+'look/zeta-flank-170.png').convert('RGB')).astype(int); print('look/zeta-flank-170.png',z.shape,'all-ch>=235: %.3f%%'%(100*(z.min(2)>=235).mean()),'max luma %.0f'%L(z.astype(float)).max())
# ---- GLB overlap checks
p=F+'sharq/glb/scene.glb'; fh=open(p,'rb'); fh.read(12); clen,_=struct.unpack('<II',fh.read(8)); J=json.loads(fh.read(clen)); blen,_=struct.unpack('<II',fh.read(8)); BIN=fh.read(blen)
print('extensionsUsed',J.get('extensionsUsed'))
CT={5126:('<f4',4),5123:('<u2',2),5125:('<u4',4),5121:('u1',1)}
def acc(i):
    a=J['accessors'][i]; bv=J['bufferViews'][a['bufferView']]; n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]; dt,sz=CT[a['componentType']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0); stride=bv.get('byteStride',0)
    if stride and stride!=n*sz:
        raw=np.frombuffer(BIN,dtype=np.uint8,count=stride*a['count'],offset=off).reshape(a['count'],stride)[:,:n*sz].copy(); return raw.view(dt).reshape(a['count'],n)
    return np.frombuffer(BIN,dtype=dt,count=a['count']*n,offset=off).reshape(a['count'],n)
def mesh(name_pred):
    V=[];T=[];base=0
    for n in J['nodes']:
        if 'mesh' in n and name_pred(n.get('name','')):
            for pr in J['meshes'][n['mesh']]['primitives']:
                v=acc(pr['attributes']['POSITION']).astype(np.float64); idx=acc(pr['indices']).reshape(-1,3).astype(np.int64) if 'indices' in pr else np.arange(len(v)).reshape(-1,3)
                V.append(v);T.append(idx+base);base+=len(v)
    return (np.vstack(V),np.vstack(T)) if V else (np.zeros((0,3)),np.zeros((0,3),int))
def inside(pts,V,T):
    # pts (n,2) in gltf x,z ; returns bool per point: inside any triangle
    A=V[T[:,0]][:,[0,2]];B=V[T[:,1]][:,[0,2]];C=V[T[:,2]][:,[0,2]]
    lo=np.minimum(np.minimum(A,B),C);hi=np.maximum(np.maximum(A,B),C); out=np.zeros(len(pts),bool)
    for k,q in enumerate(pts):
        m=(lo[:,0]<=q[0])&(hi[:,0]>=q[0])&(lo[:,1]<=q[1])&(hi[:,1]>=q[1])
        if not m.any(): continue
        a,b,c=A[m],B[m],C[m]; s=lambda u,v,w:(u[:,0]-w[:,0])*(v[:,1]-w[:,1])-(v[:,0]-w[:,0])*(u[:,1]-w[:,1])
        qq=np.repeat(q[None],len(a),0); d1=s(qq,a,b);d2=s(qq,b,c);d3=s(qq,c,a)
        out[k]=(~(((d1<0)|(d2<0)|(d3<0))&((d1>0)|(d2>0)|(d3>0)))).any()
    return out
PRE=('road-line','road-dash','road-approach','road-stop','road-arrow','road-zebra','road-legend')
Vp,Tp=mesh(lambda n:n.startswith(PRE)); Vm,Tm=mesh(lambda n:n.startswith('road-manhole')); Vr,Tr=mesh(lambda n:n=='road'); Vs,Ts=mesh(lambda n:n.startswith(('street-dash','street-stop')))
print('paint tris',len(Tp),'manhole verts',len(Vm),'tris',len(Tm),'road tris',len(Tr),'street-mark tris',len(Ts))
def ds_of(x,zg):
    bx,by=x,-zg; k=np.argmin((ROWS[:,1]-bx)**2+(ROWS[:,2]-by)**2); lat=(bx-ROWS[k,1])*ROWS[k,4]-(by-ROWS[k,2])*ROWS[k,3]; return ROWS[k,0],lat
# manholes: union-find components
par=list(range(len(Vm)))
def fd(i):
    while par[i]!=i: par[i]=par[par[i]]; i=par[i]
    return i
key={}
for i,v in enumerate(Vm):
    k=(round(v[0],3),round(v[2],3),round(v[1],3)); 
    if k in key: par[fd(i)]=fd(key[k])
    else: key[k]=i
for t in Tm:
    par[fd(t[0])]=fd(t[1]); par[fd(t[1])]=fd(t[2])
comp=collections.defaultdict(list)
for i in range(len(Vm)): comp[fd(i)].append(i)
hits=[]
for c,ix in comp.items():
    v=Vm[ix]; cen=v[:,[0,2]].mean(0); rad=np.sqrt(((v[:,[0,2]]-cen)**2).sum(1)).max()
    pts=np.array([cen]+[cen+0.9*rad*np.array([math.cos(t),math.sin(t)]) for t in np.linspace(0,2*math.pi,12,endpoint=False)])
    n=inside(pts,Vp,Tp).sum(); ds,lat=ds_of(*cen)
    if n: hits.append((ds,lat,rad,n))
print('manholes',len(comp),'typical radius %.2f m'%np.median([np.sqrt(((Vm[ix][:,[0,2]]-Vm[ix][:,[0,2]].mean(0))**2).sum(1)).max() for ix in comp.values()]),'overlapping road paint:',len(hits))
for hgt in sorted(hits)[:20]: print('   ds %.0f m (cars at 6), lat %.2f m, radius %.2f, sample points on paint %d/13'%hgt)
# street markings lying over the main road footprint
if len(Ts):
    cen=Vs[Ts].mean(1)[:,[0,2]]; ins=inside(cen,Vr,Tr); print('street-mark triangles whose centre lies over the main road: %d of %d'%(ins.sum(),len(Ts)))
    if ins.sum():
        dd=[ds_of(*q) for q in cen[ins]]; print('   ds range %.0f..%.0f, nearest to the cars: %.0f m; lat range %.1f..%.1f'%(min(x[0] for x in dd),max(x[0] for x in dd),min(dd,key=lambda x:abs(x[0]-6))[0],min(x[1] for x in dd),max(x[1] for x in dd)))
# road paint triangles not over the road (would float over streets at 0.016 by 5.5mm: harmless) 
cenp=Vp[Tp].mean(1)[:,[0,2]]; insp=inside(cenp,Vr,Tr); print('road-paint triangles whose centre is over the main road: %d of %d'%(insp.sum(),len(Tp)))
