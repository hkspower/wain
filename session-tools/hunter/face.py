import sys; sys.path.insert(0,"/home/user/wain/tools/blender")
import numpy as np, build_demon_hunter as D
def cast(ax,z,y0=-2.4,y1=-1.2):
    t=np.linspace(y0,y1,900).astype(np.float32); f=D.field(np.full_like(t,ax),t,np.full_like(t,z)); i=np.argmax(f<0)
    return t[i] if f[i]<0 else np.nan
print("skin y seen from the front, rows z, columns ax; * = surface facing more up than forward")
axs=[.32,.38,.45,.52,.60,.68,.76,.82,.86,.89]
print("  z    "+" ".join(f"{a:7.2f}" for a in axs))
for z in np.arange(.16,.84,.04):
    row=[]
    for a in axs:
        y=cast(a,z)
        if np.isnan(y): row.append("   -   "); continue
        g=D.gradient(D.field,np.array([[a,y,z]],float))[0]; g/=np.linalg.norm(g); row.append(f"{y:6.2f}"+("*" if g[2]>-g[1] else ">" if g[0]>-g[1] else " "))
    print(f"{z:5.2f}  "+" ".join(row))
