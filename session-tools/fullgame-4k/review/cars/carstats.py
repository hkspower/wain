"""Tones of each car part in each preview, blown patches, and how the outline separates from what is behind it."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
from masks import PARTS
BASE = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6"
VIEWS = ["front", "rear", "side", "wide", "wide-back", "hero"]
LAMP = {PARTS.index(p) for p in ("headlamp", "taillamp", "indicator", "reverse", "plate")}


def box(a, r):
    """Mean over a (2r+1)^2 window (zero padded sum, returns the SUM)."""
    p = np.pad(a.astype(np.float64), r, mode="constant")
    c = p.cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)))
    n = 2 * r + 1
    return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]


def erode(m, r=1):
    return box(m, r) >= (2 * r + 1) ** 2 - 0.5


def dilate(m, r=1):
    return box(m, r) > 0.5


def blobs(mask):
    """Connected components (4-neighbour), returns list of (size, x0, y0, x1, y1), largest first."""
    lab = np.zeros(mask.shape, dtype=np.int32); out = []; cur = 0
    ys, xs = np.nonzero(mask)
    H, W = mask.shape
    for y, x in zip(ys, xs):
        if lab[y, x]:
            continue
        cur += 1; stack = [(y, x)]; lab[y, x] = cur; n = 0; x0 = x1 = x; y0 = y1 = y
        while stack:
            cy, cx = stack.pop(); n += 1
            x0 = min(x0, cx); x1 = max(x1, cx); y0 = min(y0, cy); y1 = max(y1, cy)
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur; stack.append((ny, nx))
        out.append((n, int(x0), int(y0), int(x1), int(y1)))
    return sorted(out, reverse=True)


res = {}
for spot in ("sharq", "salmiya"):
    for v in VIEWS:
        im = np.asarray(Image.open(f"{BASE}/{spot}/game-{v}.png").convert("RGB")).astype(np.float64)
        luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
        top = im.max(axis=2)
        ids = np.load(f"ids-{spot}-{v}.npy").astype(np.int32)
        H, W = luma.shape
        for base, cid in ((100, "black-demon"), (200, "zeta-300-gtr")):
            S = (ids >= base) & (ids < base + 100)
            if S.sum() < 50:
                continue
            ys, xs = np.nonzero(S)
            r = {"px": int(S.sum()), "frame%": round(100 * S.sum() / S.size, 2), "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]}
            e = 1 if S.sum() > 8000 else 0
            for pi, pn in enumerate(PARTS):
                m = (ids == base + pi)
                if e:
                    m = erode(m, 1)
                if m.sum() < 12:
                    continue
                L = luma[m]; T = top[m]
                r[pn] = {"px": int(m.sum()), "p5": round(float(np.percentile(L, 5)), 1), "p50": round(float(np.percentile(L, 50)), 1), "p95": round(float(np.percentile(L, 95)), 1),
                         "mean_rgb": [round(float(x), 0) for x in im[m].mean(0)],
                         ">=235%": round(100 * float((T >= 235).mean()), 1), ">=250%": round(100 * float((T >= 250).mean()), 1), "<=10%": round(100 * float((L <= 10).mean()), 1), "<=4%": round(100 * float((L <= 4).mean()), 1)}
            # blown patches on the car that are not lamps
            notlamp = S & ~np.isin(ids - base, list(LAMP))
            notlamp_e = erode(notlamp, 1) if e else notlamp
            hot = notlamp_e & (top >= 250)
            warm = notlamp_e & (top >= 235)
            r["blown"] = {"px>=250": int(hot.sum()), "px>=235": int(warm.sum()), "of_car%>=250": round(100 * hot.sum() / S.sum(), 2), "of_car%>=235": round(100 * warm.sum() / S.sum(), 2),
                          "of_frame%>=235": round(100 * warm.sum() / S.size, 3), "largest>=235": blobs(warm)[:4]}
            # the whole car's tone spread
            L = luma[S]
            r["car"] = {"p5": round(float(np.percentile(L, 5)), 1), "p50": round(float(np.percentile(L, 50)), 1), "p95": round(float(np.percentile(L, 95)), 1), "<=10%": round(100 * float((L <= 10).mean()), 1), "<=4%": round(100 * float((L <= 4).mean()), 1)}
            # outline: inside ring vs outside ring
            R = 3 if S.sum() > 8000 else 2
            other = (ids >= 100) & ~S
            inside_ring = S & ~erode(S, R)
            outside_ring = dilate(S, R) & ~S & ~other
            # per boundary pixel: local means
            bnd = S & ~erode(S, 1)
            win = R + 1
            in_sum = box(np.where(inside_ring, luma, 0), win); in_n = box(inside_ring, win)
            out_sum = box(np.where(outside_ring, luma, 0), win); out_n = box(outside_ring, win)
            ok = bnd & (in_n > 2) & (out_n > 2)
            din = in_sum[ok] / in_n[ok]; dout = out_sum[ok] / out_n[ok]
            d = dout - din
            yy = np.nonzero(ok)[0]
            ymid = (ys.min() + ys.max()) / 2
            def shares(sel):
                if sel.sum() == 0: return None
                dd = d[sel]
                return {"n": int(sel.sum()), "lost(|d|<8)%": round(100 * float((np.abs(dd) < 8).mean()), 1), "behind_lighter(d>=8)%": round(100 * float((dd >= 8).mean()), 1), "car_lighter(d<=-8)%": round(100 * float((dd <= -8).mean()), 1),
                        "inside_p50": round(float(np.median(din[sel])), 1), "outside_p50": round(float(np.median(dout[sel])), 1)}
            r["outline"] = {"all": shares(np.ones(len(d), bool)), "upper_half": shares(yy < ymid), "lower_half": shares(yy >= ymid)}
            res[f"{spot}/{v}/{cid}"] = r
json.dump(res, open("carstats.json", "w"), indent=1)
for k, r in res.items():
    def g(p, f):
        return r.get(p, {}).get(f, "-")
    print(f"{k:34s} {r['frame%']:5.2f}% | paint p5/50/95 {g('paint','p5')}/{g('paint','p50')}/{g('paint','p95')} >=235 {g('paint','>=235%')}% <=10 {g('paint','<=10%')}% <=4 {g('paint','<=4%')}% | tyre p50 {g('tire','p50')} ({g('tire','p5')}-{g('tire','p95')}) | glass p50 {g('glass','p50')} >=235 {g('glass','>=235%')}% | rim p50 {g('rim','p50')} | blown(not lamps) {r['blown']['of_car%>=235']}% of car, {r['blown']['px>=235']} px | outline lost {r['outline']['all']['lost(|d|<8)%']}% (upper {r['outline']['upper_half']['lost(|d|<8)%']}%)")
