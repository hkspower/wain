from frontscan_run2 import *
best={}
for at in (-6,-4,-2,0,2,4,6,8,10,12,14):
    rows=scan(at, aheads=(11.5,), lats=np.arange(-3.0,5.01,0.5), lenses=(35.0,), aimzs=(1.8,), aimlats=(0.1,))
    score=lambda r:(r["col"]>0)*0.05+r["cone"]+r["palm"]+0.002*r["col"]
    rows=sorted(rows,key=score)
    print("--at %4.0f: %3d candidates;"%(at,len(rows)), "clean (no column, cone<1%, palm<2%):", sum(1 for r in rows if r["col"]==0 and r["cone"]<0.01 and r["palm"]<0.02))
    for r in rows[:3]:
        print("     col %2d cone %.3f palm %.3f cam %s aim %s | spheres x %.3f-%.3f y %.3f-%.3f | zeta %s demon %s gap %.3f | %s"%(r["col"],r["cone"],r["palm"],r["cam"],r["aim"],r["sph"][0],r["sph"][1],r["sph"][2],r["sph"][3],r["zeta"],r["demon"],r["gap"],r["pos"]))
