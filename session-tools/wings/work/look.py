import sys,numpy as np,time
sys.path.insert(0,'../repo/tools/blender');import bpy,wings_shape as W,raster
from PIL import Image,ImageDraw
COL={'wing-carbon':(92,96,104),'wing-alu':(190,194,200),'wing-dark':(40,42,46),'wing-light':(255,50,40)}
def assemble(info,parts):
    out=[];mir=np.array((-1,1,1))
    pv=np.array((0,*info.get('pivot',(0,0)))); 
    for (role,mat),(V,N,U,F) in parts.items():
        T=V[F]
        def put(T,flip=False): out.append((mat,T[:,::-1] if flip else T))
        if role=='lip': put(T)
        elif role=='span': put(T+pv+(0,W.BOLT,0))
        elif role=='pad':
            x=info['legX']; off=pv+(0,W.BOLT,0); q=T.copy(); 
            if abs(q[...,0].mean())<.2: q=q+(x,0,0)
            put(q+off);put(q*mir+off,1)
        elif role=='tip': q=T+pv+(info['hs'],W.BOLT,0);put(q);put(q*mir,1)
        elif role in('leg','foot'): q=T+(info['legX'],W.BOLT,0);put(q);put(q*mir,1)
        elif role=='cross': put(T*(info['legX'],1,1)+(0,W.BOLT,0))
    return out
if __name__=='__main__':
    fine='--fine' in sys.argv;names=[a for a in sys.argv[1:] if a[0]!='-'] or [n for n,_ in W.SET];w,h=620,360;S=Image.new('RGB',(w*3,h*len(names)));tot=[0,0]
    for i,n in enumerate(names):
        t=time.time();info,parts=W.build(n,fine);v=sum(len(p[0]) for p in parts.values());f=sum(len(p[3]) for p in parts.values());tot[0]+=v;tot[1]+=f;print(n,info,'verts',v,'tris',f,{k:len(p[3]) for k,p in parts.items()},round(time.time()-t,1),'s',flush=True)
        A=assemble(info,parts);T=np.concatenate([a[1] for a in A]);C=[COL[a[0]] for a in A for _ in a[1]]
        T=np.concatenate([T,np.array([[(-1.1,0,-.4),(-1.1,0,.4),(1.1,0,.4)],[(-1.1,0,-.4),(1.1,0,.4),(1.1,0,-.4)]])]);C+=[(150,70,60)]*2
        for k,(e,to,fov,o) in enumerate([((1.5,.95,-1.9),(0,.16,0),38,None),((3,.17,0),(0,.17,-.02),0,.56),((.95,.75,1.35),(.42,.16,0),30,None)]):
            im=raster.view(T,C,e,to,fov,w,h,o);ImageDraw.Draw(im).text((5,5),n,fill=(0,0,0));S.paste(im,(k*w,i*h))
    S.save('look.png');print('total',tot)
