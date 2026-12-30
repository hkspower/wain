import sys; sys.path.insert(0,'.')
from lv import *
W, H = 960, 540
# Car boxes in ORIGINAL pixels (x0, x1, y0, y1), read off the pixel-gridded crops. Same camera in the pair's frame at both spots.
CARS = {
 "front": {"purple": (225,435,238,346), "black": (515,725,235,348)},
 "rear":  {"black": (45,395,215,370),  "purple": (440,650,240,352)},
 "side":  {"purple": (160,500,225,350), "black": (490,830,215,362)},
 "hero":  {"purple": (115,480,215,352), "black": (545,855,195,356)},
}
WIDE = {
 ("sharq","wide"): {"black": (437,515,328,385), "purple": (522,600,332,375)},
 ("salmiya","wide"): {"black": (450,528,328,378), "purple": (533,612,335,372)},
 ("sharq","wide-back"): {"purple": (442,505,348,395), "black": (513,585,342,390)},
 ("salmiya","wide-back"): {"purple": (430,490,348,392), "black": (503,575,340,386)},
}
def boxes(spot, view):
    return WIDE.get((spot, view)) or CARS[view]
def pstats(im, b):
    x0,x1,y0,y1 = b
    r = im[y0:y1, x0:x1]; l = luma(r); top = r.max(axis=2); n = l.size
    sh = lambda m: round(100.0*float(m.sum())/n, 1)
    return dict(n=n, rgb=[round(float(v),1) for v in r.reshape(-1,3).mean(axis=0)], mean=round(float(l.mean()),1),
                p5=round(float(np.percentile(l,5)),1), p25=round(float(np.percentile(l,25)),1), p50=round(float(np.percentile(l,50)),1),
                p75=round(float(np.percentile(l,75)),1), p95=round(float(np.percentile(l,95)),1), mn=round(float(l.min()),1), mx=round(float(l.max()),1), topmax=int(top.max()),
                B0=sh(l<=4), B1=sh((l>4)&(l<=10)), lt8=sh(l<8), B2=sh((l>10)&(l<=25)), B3=sh((l>25)&(l<=45)), B4=sh((l>45)&(l<=70)),
                ge235=sh(top>=235), ge250=sh(top>=250))
def line(label, s):
    print("  %-30s n %6d rgb %-22s luma p5 %5.1f p25 %5.1f p50 %5.1f p75 %5.1f p95 %5.1f min %5.1f | B0 %4.1f B1 %4.1f <8 %4.1f B2 %4.1f B3 %4.1f B4 %4.1f | >=235 %4.1f >=250 %4.1f" % (
        label, s["n"], s["rgb"], s["p5"], s["p25"], s["p50"], s["p75"], s["p95"], s["mn"], s["B0"], s["B1"], s["lt8"], s["B2"], s["B3"], s["B4"], s["ge235"], s["ge250"]))
if __name__ == "__main__":
    for spot in SPOTS:
        for view in VIEWS:
            im = load(spot, view); l = luma(im)
            print(f"== {spot} {view}")
            tot_b0 = float((l<=4).sum()); tot_b1 = float(((l>4)&(l<=10)).sum()); n = l.size
            in_b0 = in_b1 = 0.0
            for name, b in boxes(spot, view).items():
                s = pstats(im, b); line(f"car box {name} {b}", s)
                x0,x1,y0,y1 = b; r = l[y0:y1, x0:x1]
                in_b0 += float((r<=4).sum()); in_b1 += float(((r>4)&(r<=10)).sum())
            print("  frame B0 %.2f%% of which in car boxes %.2f%% of frame (%.0f%% of all B0); frame B1 %.2f%% of which in car boxes %.2f%% of frame (%.0f%% of all B1)" % (
                100*tot_b0/n, 100*in_b0/n, 100*in_b0/max(tot_b0,1), 100*tot_b1/n, 100*in_b1/n, 100*in_b1/max(tot_b1,1)))
