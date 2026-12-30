from frontscan import *
import itertools
at=6; S=Scene("sharq",at)
rows=[]
for ahead in (9.5,11.5,13.5):
  for c in np.arange(-5.0,6.01,0.5):
    for lens in (32.0,35.0,40.0):
      for aimz in (1.6,1.8):
        for aimlat in (-0.6,0.1,0.8):
            cam=S.camera(cam=(ahead,float(c),0.75),aim=(0,aimlat,aimz),lens=lens)
            r=evaluate(S,at,cam)
            if r is None or r["in_frame"]<1.0: continue
            d,z=r["demon"],r["zeta"]
            if min(d[0],z[0])<0.06 or max(d[1],z[1])>0.94 or max(d[3],z[3])>0.93: continue   # cars inside the frame
            if r["beacon"][1]<0.04: continue                                                 # the needle's tip inside the frame
            sb=r["sph_box"]
            rows.append((r["col_px"],round(r["cone_cover"],3),round(r["palm_cover"],3),ahead,float(c),lens,aimz,aimlat,round(sb[0],3),round(sb[1],3),round(sb[2],3),round(sb[3],3),round(z[0],3),round(z[1],3),round(d[0],3),round(d[1],3),round(r["gap"],3),round(r["pair_area"],3),round(r["beacon"][1],3)))
print(len(rows),"candidates inside the frame")
clean=[r for r in rows if r[0]==0 and r[1]<=0.005 and r[2]<=0.01]
print(len(clean),"with no column, no cone and under 1% palm on the spheres")
print("col cone palm | ahead camlat lens aimz aimlat | spheres x0 x1 y0 y1 | zeta x0 x1 | demon x0 x1 | gap pair beacon_y")
def where(r):
    # spheres relative to cars
    sx=(r[8]+r[9])/2
    if r[13]<sx<r[14]: return "over the gap"
    if r[12]<=sx<=r[13]: return "over the Zeta"
    if r[14]<=sx<=r[15]: return "over the Demon"
    return "beside the pair"
for r in sorted(clean,key=lambda r:(where(r)!="over the gap",-r[17]))[:40]:
    print(r[:3],"|",r[3:8],"|",r[8:12],"|",r[12:14],"|",r[14:16],"|",r[16:],where(r))
