import sys; sys.path.insert(0,"/home/user/wain/tools/blender")
import numpy as np, build_demon_hunter as D
print("bonnet skin (height, mm) by distance along the car (rows: y, front is negative) and across (x):")
xs=[0,0.08,0.16,0.24,0.32,0.40]; print("   y     "+"  ".join(f"x{x:.2f}" for x in xs))
for y in np.arange(-1.50,-0.30,0.08):
    O=np.array([[x,y,1.6] for x in xs]); R=D.cast_many(O,(0,0,-1),1.55,700); print(f"{y:6.2f}  "+"  ".join("  -- " if np.isnan(r[2]) else f"{r[2]*1000:5.0f}" for r in R))
