import sys, numpy as np
from PIL import Image
from collections import deque

def comps(mask):
    ys, xs = np.nonzero(mask)
    pts = set(zip(ys.tolist(), xs.tolist()))
    out = []
    while pts:
        s = pts.pop(); q = deque([s]); cur = [s]
        while q:
            y, x = q.popleft()
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    p = (y + dy, x + dx)
                    if p in pts:
                        pts.remove(p); q.append(p); cur.append(p)
        out.append(np.array(cur))
    return out

def run(path, thr, scale, minpx, label):
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    h, w = a.shape[:2]
    top = a.max(axis=2)
    m = top >= thr
    cs = comps(m)
    cs.sort(key=lambda c: -len(c))
    n = h * w
    print(f"== {label}: {path.split('/')[-2]}/{path.split('/')[-1]} thr {thr}: {int(m.sum())} px = {100*m.sum()/n:.3f}% of frame, {len(cs)} blobs; listing blobs >= {minpx} px (coords in 4K px)")
    tot_listed = 0
    for c in cs:
        if len(c) < minpx: break
        y0, x0 = c.min(axis=0); y1, x1 = c.max(axis=0)
        rgb = a[c[:, 0], c[:, 1]].mean(axis=0)
        white = (a[c[:, 0], c[:, 1]].min(axis=1) >= 235).mean()
        tot_listed += len(c)
        tile = f"r{int(((y0+y1)/2*scale)//720)}c{int(((x0+x1)/2*scale)//1280)}"
        print(f"  x {int(x0*scale):4d}-{int((x1+1)*scale):4d} y {int(y0*scale):4d}-{int((y1+1)*scale):4d}  {int(len(c)*scale*scale):7d} px4k ({100*len(c)/n:.3f}%)  rgb {rgb.round(0).astype(int).tolist()}  all-ch>=235 {100*white:3.0f}%  tile {tile}")
    print(f"  listed {100*tot_listed/n:.3f}% ; rest {100*(m.sum()-tot_listed)/n:.3f}% in {sum(1 for c in cs if len(c) < minpx)} small blobs")
    return a, cs

if __name__ == "__main__":
    path, thr, scale, minpx, label = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
    run(path, thr, scale, minpx, label)
