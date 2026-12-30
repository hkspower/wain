from frontscan import *
import sys
def scan(at, aheads=(9.5,11.5,13.5), lats=np.arange(-5.0,6.01,0.5), lenses=(32.0,35.0,40.0), camz=(0.75,), aimzs=(1.6,1.8), aimlats=(-0.6,0.1,0.8)):
    S=Scene("sharq",at); rows=[]
    for ahead in aheads:
      for c in lats:
        for cz in camz:
          for lens in lenses:
            for aimz in aimzs:
              for aimlat in aimlats:
                cam=S.camera(cam=(ahead,float(c),cz),aim=(0,aimlat,aimz),lens=lens)
                r=evaluate(S,at,cam)
                if r is None or r["in_frame"]<1.0: continue
                d,z=r["demon"],r["zeta"]
                if min(d[0],z[0])<0.06 or max(d[1],z[1])>0.94 or max(d[3],z[3])>0.93: continue
                if r["beacon"][1]<0.04: continue
                sb=r["sph_box"]; sx=(sb[0]+sb[1])/2
                pos="over the gap" if z[1]<sx<d[0] else "over the Zeta" if z[0]<=sx<=z[1] else "over the Demon" if d[0]<=sx<=d[1] else "beside the pair"
                rows.append(dict(at=at,col=r["col_px"],cone=round(r["cone_cover"],3),palm=round(r["palm_cover"],3),cam=(ahead,float(c),cz),lens=lens,aim=(0,aimlat,aimz),sph=tuple(round(v,3) for v in sb),zeta=tuple(round(v,3) for v in z[:2]),demon=tuple(round(v,3) for v in d[:2]),gap=round(r["gap"],3),pair=round(r["pair_area"],3),pos=pos,clear=round(float(r["sphere_bottom_above_cars"]),3)))
    return rows
if __name__=="__main__":
    at=float(sys.argv[1]) if len(sys.argv)>1 else 6
    rows=scan(at)
    print(len(rows),"candidates at --at",at)
    score=lambda r:(r["col"]>0, r["cone"]+r["palm"]+0.002*r["col"])
    for r in sorted(rows,key=score)[:14]:
        print(r)
