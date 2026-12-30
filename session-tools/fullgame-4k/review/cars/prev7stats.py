import numpy as np
from PIL import Image
from proj import Scene, VIEWS
from masks import id_image, PARTS

def box(a, r):
    p = np.pad(a.astype(np.float64), r, mode="constant"); c = p.cumsum(0).cumsum(1); c = np.pad(c, ((1, 0), (1, 0))); n = 2 * r + 1
    return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]
def erode(m, r=1):
    return box(m, r) >= (2 * r + 1) ** 2 - 0.5
def blobs(mask):
    lab = np.zeros(mask.shape, dtype=np.int32); out = []; cur = 0
    ys, xs = np.nonzero(mask); H, W = mask.shape
    for y, x in zip(ys, xs):
        if lab[y, x]: continue
        cur += 1; stack = [(y, x)]; lab[y, x] = cur; n = 0; x0 = x1 = x; y0 = y1 = y
        while stack:
            cy, cx = stack.pop(); n += 1
            x0 = min(x0, cx); x1 = max(x1, cx); y0 = min(y0, cy); y1 = max(y1, cy)
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur; stack.append((ny, nx))
        out.append((n, int(x0), int(y0), int(x1), int(y1)))
    return sorted(out, reverse=True)
P7 = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev7"
s = Scene("sharq", 6.0)
LAMP = {PARTS.index(p) for p in ("headlamp", "taillamp", "indicator", "reverse", "plate")}
for v in ("front", "rear", "side", "hero"):
    cam, aim, lens = VIEWS[v]
    ids = id_image(s, cam, aim, lens).astype(int)
    im = np.asarray(Image.open(f"{P7}/game-{v}.png").convert("RGB")).astype(float)
    luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]; top = im.max(axis=2)
    for base, cid in ((100, "black-demon"), (200, "zeta-300-gtr")):
        S = (ids >= base) & (ids < base + 100)
        out = []
        for pn in ("paint", "tire", "glass", "accent", "plate", "reverse"):
            m = erode(ids == base + PARTS.index(pn), 1)
            if m.sum() < 30: continue
            out.append(f"{pn} p50 {np.median(luma[m]):.0f} p5 {np.percentile(luma[m],5):.0f} >=235 {100*(top[m]>=235).mean():.0f}% <=10 {100*(luma[m]<=10).mean():.0f}%")
        notlamp = erode(S & ~np.isin(ids - base, list(LAMP)), 1)
        warm = notlamp & (top >= 235)
        bl = blobs(warm)[:2]
        print(f"prev7 {v:5s} {cid:13s} blown(not lamps) {int(warm.sum())}px = {100*warm.sum()/S.sum():.1f}% of car, largest {bl} | " + " | ".join(out))
