import sys; sys.path.insert(0,'.')
from lv import *
from cc import components
# Street-lamp heads: near-white, unsaturated blobs standing against the sky or the skyline. Found as blobs at max channel >= 200
# with low saturation, small, above the road; then hand-filtered by the list LAMPS below (centres in fractions).
LAMPS = {
 ("sharq","front"): [(0.522,0.281),(0.377,0.368),(0.442,0.412),(0.374,0.435)],
 ("sharq","rear"): [(0.762,0.192),(0.831,0.206),(0.841,0.205),(0.662,0.283)],
 ("sharq","side"): [(0.952,0.247),(0.975,0.325),(0.985,0.356)],
 ("sharq","wide"): [(0.404,0.274),(0.512,0.369),(0.549,0.380),(0.555,0.380)],
 ("sharq","wide-back"): [(0.406,0.331),(0.491,0.436),(0.388,0.470),(0.426,0.491)],
 ("sharq","hero"): [(0.831,0.129),(0.859,0.261),(0.995,0.208),(0.956,0.292),(0.850,0.315)],
 ("salmiya","front"): [(0.556,0.283)],
 ("salmiya","rear"): [(0.733,0.192),(0.620,0.281)],
 ("salmiya","side"): [],
 ("salmiya","wide"): [(0.406,0.268)],
 ("salmiya","wide-back"): [(0.403,0.337),(0.505,0.438)],
 ("salmiya","hero"): [(0.906,0.325)],
}
def analyse(spot, view, cx, cy):
    im = load(spot, view); l = luma(im); top = im.max(axis=2); h, w = l.shape
    X, Y = int(round(cx*w)), int(round(cy*h))
    # grow the core: the connected blob at max-channel >= 200 nearest to the nominal centre
    win = 14
    x0, x1, y0, y1 = max(0,X-win), min(w,X+win), max(0,Y-win), min(h,Y+win)
    sub = top[y0:y1, x0:x1]
    comps = components(sub >= 200)
    if not comps:
        return None
    best = min(comps, key=lambda p: ((p[:,1].mean()+x0-X)**2 + (p[:,0].mean()+y0-Y)**2))
    ys, xs = best[:,0]+y0, best[:,1]+x0
    px = im[ys, xs]
    core_max = int(px.max()); n250 = int((px.max(axis=1) >= 250).sum()); n235 = int((px.max(axis=1) >= 235).sum())
    bx0, bx1, by0, by1 = xs.min(), xs.max(), ys.min(), ys.max()
    mcx, mcy = xs.mean(), ys.mean()
    # halo: mean luma in rings outside the blob's bounding box, against the local background (a far ring)
    yy, xx = np.mgrid[0:h, 0:w]
    dx = np.maximum(np.maximum(bx0 - xx, xx - bx1), 0); dy = np.maximum(np.maximum(by0 - yy, yy - by1), 0)
    dist = np.hypot(dx, dy)                      # distance in px from the blob's box
    rings = []
    for a, b in ((1,3),(3,6),(6,10),(10,16),(16,26),(26,40)):
        m = (dist > a) & (dist <= b) & (top < 200)
        # only sky-like pixels above the head (so that poles, palms and buildings do not pollute): take the median
        rings.append(float(np.median(l[m])) if m.any() else float('nan'))
    return dict(core=(bx0/w, (bx1+1)/w, by0/h, (by1+1)/h), size=(bx1-bx0+1, by1-by0+1), area=len(best), core_max=core_max, n250=n250, n235=n235,
                rgb=[round(float(v)) for v in px.mean(axis=0)], rings=[round(r,1) for r in rings])
if __name__ == "__main__":
    for (spot, view), pts in LAMPS.items():
        print(f"== {spot} {view}")
        for cx, cy in pts:
            r = analyse(spot, view, cx, cy)
            if r is None:
                print(f"   lamp near ({cx:.3f},{cy:.3f}): nothing at 200 or above"); continue
            print("   lamp x %.3f-%.3f y %.3f-%.3f  size %2dx%-2d px  area %3d  max %3d  px>=250: %3d  px>=235: %3d  mean rgb %s | median luma in rings 1-3, 3-6, 6-10, 10-16, 16-26, 26-40 px out: %s" % (
                *r["core"], *r["size"], r["area"], r["core_max"], r["n250"], r["n235"], r["rgb"], r["rings"]))
