import sys
import numpy as np
from PIL import Image, ImageDraw
from tangent import Probe
W,H=960,540
at=float(sys.argv[1]); p=Probe("sharq",at); s=p.s
def mask(T,cam,aim,lens):
    loc,f,right,up=s.basis(cam,aim); k=lens/36*W
    v=T-loc; z=v@f; ok=(z>0.5).all(axis=1)
    x=W/2+(v[ok]@right)/z[ok]*k; y=H/2-(v[ok]@up)/z[ok]*k
    im=Image.new("L",(W,H),0); dr=ImageDraw.Draw(im)
    for j in range(len(x)):
        if x[j].max()<0 or x[j].min()>W: continue
        dr.polygon([(x[j,0],y[j,0]),(x[j,1],y[j,1]),(x[j,2],y[j,2])],fill=255)
    return np.asarray(im)>0
land=s.T[np.char.startswith(s.kind,"group-013")]
sph=land[(land[:,:,2].min(axis=1)>36)]
cols=s.T[np.char.startswith(s.kind,"street-columns")|np.char.startswith(s.kind,"street-lamp-lens")]
crowns=s.T[np.char.startswith(s.kind,"palm-crowns")|np.char.startswith(s.kind,"palm-trunks")]
print(f"sharq at {at}: front candidates, cam (11.5, L, 0.75) aim (0, 0.1, 1.8) 35 mm")
for L in (-3.0,-2.0,-1.0,0.2,1.0,1.6,1.9,2.5,3.2,4.0):
    cam=(11.5,L,0.75); aim=(0.0,0.1 if abs(L)<=2 else 0.1+0.25*(L-np.sign(L)*2),1.8); lens=35
    MS=mask(sph,cam,aim,lens); MC=mask(cols,cam,aim,lens); MP=mask(crowns,cam,aim,lens)
    r=p.view(cam,aim,lens)
    ys,xs=np.nonzero(MS)
    cars=sorted([c["bbox"] for c in r["cars"]])
    carmask_x=[(c[0]/W,c[2]/W) for c in cars]
    hard=[(c["what"][0],c["x"],c["width_px"],c["car"][:3]) for c in r["contacts"] if c["width_px"]>=5 and c["what"]!="palm"]
    palm=[(c["x"],c["width_px"],c["car"][:3]) for c in r["contacts"] if c["width_px"]>=8 and c["what"]=="palm"]
    print(f" L {L:5.1f}: spheres x {xs.min()/W:.3f}-{xs.max()/W:.3f} y {ys.min()/H:.2f}-{ys.max()/H:.2f} | cars x {carmask_x[0][0]:.2f}-{carmask_x[0][1]:.2f}, {carmask_x[1][0]:.2f}-{carmask_x[1][1]:.2f} | column over spheres {int((MS&MC).sum()):4d}px ({100*(MS&MC).sum()/MS.sum():.0f}%) palms over spheres {100*(MS&MP).sum()/MS.sum():.0f}% | on cars: {hard} palms {palm}")
