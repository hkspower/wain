import sys; sys.path.insert(0,'.')
from lv import *
from collections import deque
def components(mask):
    """8-connected components of a boolean mask. Returns list of arrays of (y, x)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if seen[y0, x0]:
            continue
        q = deque([(y0, x0)]); seen[y0, x0] = True; pts = []
        while q:
            y, x = q.popleft(); pts.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True; q.append((yy, xx))
        out.append(np.array(pts))
    return out
if __name__ == "__main__":
    thr = int(sys.argv[1]) if len(sys.argv) > 1 else 235
    for spot in SPOTS:
        for view in VIEWS:
            im = load(spot, view); top = im.max(axis=2); l = luma(im)
            comps = components(top >= thr)
            comps.sort(key=lambda p: -len(p))
            tot = sum(len(p) for p in comps)
            print(f"== {spot} {view}: {len(comps)} blobs at max-channel >= {thr}, {100*tot/top.size:.2f}% of frame")
            for p in comps[:40]:
                if len(p) < 3: continue
                ys, xs = p[:,0], p[:,1]
                px = im[ys, xs]
                rgb = px.mean(axis=0)
                sat = (px.max(axis=1) - px.min(axis=1)).mean()
                n250 = int((px.max(axis=1) >= 250).sum())
                allclip = int((px.min(axis=1) >= 250).sum())
                print("   area %5d px (%.3f%%)  x %.3f-%.3f y %.3f-%.3f  centre (%.3f, %.3f)  rgb (%3.0f,%3.0f,%3.0f) sat %5.1f  >=250 on a channel: %5d  all three >=250: %5d" % (
                    len(p), 100*len(p)/top.size, xs.min()/960, (xs.max()+1)/960, ys.min()/540, (ys.max()+1)/540, xs.mean()/960, ys.mean()/540, *rgb, sat, n250, allclip))
