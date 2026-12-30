import glb,prof,numpy as np
R='/home/user/wain/public/models/'
for c,xs,zs in [('ford',np.arange(.64,.96,.02),[-2.36,-2.2,-2.0,-1.8]),('demon',np.arange(.2,.72,.04),np.arange(-2.12,-1.3,.05))]:
    parts=[p for p in glb.load(R+f'whole-{c}.glb') if not p[0].lower().startswith('wing') and not p[0].startswith('wheel')]
    T=np.concatenate([p[2] for p in parts]);names=[p[1].split('.')[0][:4] for p in parts for _ in range(len(p[2]))]
    H,M=prof.heights(T,xs,zs)
    print(c,'x   ',' '.join(f'{x:8.2f}' for x in xs))
    for b,z in enumerate(zs): print(f'{z:6.2f}',' '.join(f'{H[a,b]:.3f}{names[M[a,b]][:3] if M[a,b]>=0 else "-":3s}' for a in range(len(xs))))
