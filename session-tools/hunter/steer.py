"""Does the front tyre clear the body at full lock? Samples the tyre's surface at each angle and asks the body's field."""
import sys; sys.path.insert(0,"/home/user/wain/tools/blender")
import numpy as np, build_demon_hunter as D
R,H=D.FRONT["r"],D.FRONT["half"]; a=np.linspace(0,2*np.pi,220); b=np.linspace(-H,H,15); A,B=np.meshgrid(a,b); 
for deg in (0,5,10,15,20,24,27,30):
    t=np.radians(deg); worst=9
    for s in (1,-1):
        lx,ly,lz=B.ravel(),(R*np.cos(A)).ravel(),(R*np.sin(A)).ravel()
        x=lx*np.cos(t)-s*ly*np.sin(t); y=s*lx*np.sin(t)+ly*np.cos(t)+D.FRONT["y"]; z=lz+D.FRONT["z"]
        worst=min(worst,float(D.field(x.astype(np.float32),y.astype(np.float32),z.astype(np.float32)).min()))
    print(f"steer {deg:2d} deg: nearest body {worst*1000:6.0f} mm {'clear' if worst>0 else 'CUTS IN'}")
