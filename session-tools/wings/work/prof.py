import glb,numpy as np
R='/home/user/wain/public/models/'
def heights(T,xs,zs):
    H=np.full((len(xs),len(zs)),np.nan);M=np.full((len(xs),len(zs)),-1)
    lo=T.min(1);hi=T.max(1)
    for a,x in enumerate(xs):
        S=np.nonzero((lo[:,0]<=x)&(hi[:,0]>=x))[0]
        if not len(S): continue
        t=T[S];A,B,C=t[:,0],t[:,1],t[:,2]
        d=(B[:,0]-A[:,0])*(C[:,2]-A[:,2])-(C[:,0]-A[:,0])*(B[:,2]-A[:,2]);ok=np.abs(d)>1e-12
        for b,z in enumerate(zs):
            u=((x-A[:,0])*(C[:,2]-A[:,2])-(C[:,0]-A[:,0])*(z-A[:,2]))/np.where(ok,d,1);v=((B[:,0]-A[:,0])*(z-A[:,2])-(x-A[:,0])*(B[:,2]-A[:,2]))/np.where(ok,d,1)
            m=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)
            if m.any():
                y=A[:,1]+u*(B[:,1]-A[:,1])+v*(C[:,1]-A[:,1]);y=np.where(m,y,-9);k=y.argmax();H[a,b]=y[k];M[a,b]=S[k]
    return H,M
if __name__=='__main__':
    for c in ['mini','ford','dodge','supra','r34','porsche','bugatti','r35','demon']:
        parts=[p for p in glb.load(R+f'whole-{c}.glb') if not p[0].lower().startswith('wing') and not p[0].startswith('wheel')]
        T=np.concatenate([p[2] for p in parts]);names=[p[1].split('.')[0][:5] for p in parts for _ in range(len(p[2]))]
        tail=T[:,:,2].min();zs=np.arange(tail+.02,tail+1.25,.06);xs=[0,.3,.5,.62,.75]
        H,M=heights(T,xs,zs);print('==',c,'tail',tail.round(3))
        for b,z in enumerate(zs): print(f'{z:6.2f} '+'  '.join(f'{H[a,b]:6.3f} {names[M[a,b]] if M[a,b]>=0 else "-":5s}' for a in range(len(xs))))
