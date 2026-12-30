# surfaces at 235+ on every channel (white-ish: not coloured lamps) and blobs 235+ any channel; 4K coords
import sys, numpy as np
from PIL import Image
sys.path.insert(0, '.')
from blobs import comps
for path, scale, minpx in ((sys.argv[1], 1, 150), (sys.argv[2], 4, 8)):
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    h, w = a.shape[:2]; n = h*w
    top = a.max(axis=2); low = a.min(axis=2)
    m = top >= 235
    cs = comps(m); cs.sort(key=lambda c: -len(c))
    print(f"== {path.split('/')[-2]} 235+ (any channel): {100*m.sum()/n:.3f}% , {len(cs)} blobs; white-ish (all channels 235+): {100*(low>=235).sum()/n:.3f}%")
    for c in cs:
        if len(c) < minpx: break
        y0, x0 = c.min(axis=0); y1, x1 = c.max(axis=0)
        px = a[c[:, 0], c[:, 1]]
        rgb = px.mean(axis=0)
        core = (px.max(axis=1) >= 250).sum()
        wh = (px.min(axis=1) >= 235).sum()
        kind = "white" if wh > 0.5*len(c) else ("red" if rgb[0] > 240 and rgb[1] < 150 else "warm" if rgb[0] > rgb[2] + 25 else "cool/other")
        print(f"  x {int(x0*scale):4d}-{int((x1+1)*scale):4d} y {int(y0*scale):4d}-{int((y1+1)*scale):4d}  {int(len(c)*scale*scale):6d} px4k  of which 250+ {int(core*scale*scale):6d}, all-ch235+ {int(wh*scale*scale):6d}  rgb {rgb.round(0).astype(int).tolist()}  {kind}  r{int(((y0+y1)/2*scale)//720)}c{int(((x0+x1)/2*scale)//1280)}")
