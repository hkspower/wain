"""stat.py <spot> <view> <x0> <y0> <x1> <y1>  -> region statistics (0-255 sRGB)"""
import sys
import numpy as np
from PIL import Image
R = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
def stat(spot, view, x0, y0, x1, y1, root="prev6"):
    im = np.asarray(Image.open(f"{R}/{root}/{spot}/game-{view}.png").convert("RGB")).astype(np.float32)
    h, w, _ = im.shape
    c = im[int(y0*h):max(int(y1*h), int(y0*h)+1), int(x0*w):max(int(x1*w), int(x0*w)+1)]
    luma = 0.2126*c[...,0] + 0.7152*c[...,1] + 0.0722*c[...,2]
    top = c.max(axis=2)
    return {"n": luma.size, "mean_rgb": [round(float(v),1) for v in c.reshape(-1,3).mean(axis=0)], "luma_mean": round(float(luma.mean()),1),
            "p1": round(float(np.percentile(luma,1)),1), "p5": round(float(np.percentile(luma,5)),1), "p50": round(float(np.percentile(luma,50)),1), "p95": round(float(np.percentile(luma,95)),1), "p99": round(float(np.percentile(luma,99)),1),
            "max": int(top.max()), "min": int(luma.min()), "pct_le4": round(100*float((luma<=4).mean()),2), "pct_ge250": round(100*float((top>=250).mean()),2), "pct_ge235": round(100*float((top>=235).mean()),2)}
if __name__ == "__main__":
    spot, view = sys.argv[1], sys.argv[2]
    print(spot, view, sys.argv[3:7], stat(spot, view, *map(float, sys.argv[3:7])))
