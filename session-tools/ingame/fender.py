import sys; sys.path.insert(0,"/home/user/wain/tools/blender")
import numpy as np, build_demon_hunter as D
for x in (0.80,0.90,1.00,1.05,1.10):
    ys=np.arange(0.70,1.75,0.10); R=D.cast_many(np.stack([np.full(len(ys),x),ys,np.full(len(ys),1.6)],1),(0,0,-1),1.5,600); print(f"fender top at x {x:.2f}:", "  ".join(f"y{y:.1f}:{z*1000:4.0f}" for y,z in zip(ys,R[:,2])))
