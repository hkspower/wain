"""Flat-projection scan of front cameras at sharq: are the Kuwait Towers' spheres clear of lamp columns, light cones and palms?"""
import pickle, sys
from proj import *
cloud = pickle.load(open("cloud-sharq.pkl", "rb"))
SPH = {"upper": cloud["group-013-4"], "lower-tall": cloud["group-013-2"], "second": cloud["group-013-7"]}
CROWN = np.vstack([cloud["palm-crowns-full"], cloud["palm-crowns-kept"], cloud["palm-crowns-young"]])
TRUNK = cloud["palm-trunks"]
COLS = cloud["street-columns"]
# keep only what stands between the cars and the towers (y from -420 to 60, x from -80 to 40)
def near(P): return P[(P[:, 1] > -420) & (P[:, 1] < 80) & (P[:, 0] > -90) & (P[:, 0] < 60)]
CROWN, TRUNK, COLS = near(CROWN), near(TRUNK), near(COLS)
W, H = 480, 270
def proj_pts(S, cam, P):
    eye, fwd, right, up, l = cam
    d = P - eye; zc = d @ fwd; ok = zc > 0.5
    x = 0.5 + (d @ right) / np.where(ok, zc, 1) * (l / 36.0); y = 0.5 - (d @ up) / np.where(ok, zc, 1) * (l / 36.0) * 16 / 9
    return x, y, zc, ok
def mask_of(S, cam, P, r=1):
    x, y, zc, ok = proj_pts(S, cam, P)
    m = np.zeros((H, W), bool)
    xi = np.round(x * W).astype(int); yi = np.round(y * H).astype(int)
    good = ok & (xi >= -r) & (xi < W + r) & (yi >= -r) & (yi < H + r)
    xi, yi = xi[good], yi[good]
    for dx in range(-r, r + 1):
        for dy in range(-r, r + 1):
            xx = np.clip(xi + dx, 0, W - 1); yy = np.clip(yi + dy, 0, H - 1); m[yy, xx] = True
    return m
def car_box(S, k, at, length, width, height):
    lane = (-1.75, 1.75)[k]; nose = at + (0.0, 0.9)[k]; pts = []
    for ds in (nose - length, nose):
        for lat in (lane - width / 2, lane + width / 2):
            for z in (0.0, height):
                p, h, r = S.road_at(ds); pts.append(p + r * lat + np.array([0, 0, z]))
    return np.array(pts)
def evaluate(S, at, cam, verbose=False):
    out = {}
    # spheres
    sm = {}
    for k, P in SPH.items():
        sm[k] = mask_of(S, cam, P, r=1)
    allsph = sm["upper"] | sm["lower-tall"] | sm["second"]
    out["sph_px"] = int(allsph.sum())
    ys, xs = np.nonzero(allsph)
    if len(xs) == 0:
        return None
    out["sph_box"] = (xs.min() / W, xs.max() / W, ys.min() / H, ys.max() / H)
    # clipped by the frame?
    x, y, zc, ok = proj_pts(S, cam, np.vstack(list(SPH.values())))
    out["in_frame"] = float(((x > 0.01) & (x < 0.99) & (y > 0.01) & (y < 0.99)).mean())
    xt, yt, _, _ = proj_pts(S, cam, cloud["group-013-21"]); out["beacon"] = (float(xt.mean()), float(yt.mean()))
    crown = mask_of(S, cam, CROWN, r=1); trunk = mask_of(S, cam, TRUNK, r=1); cols = mask_of(S, cam, COLS, r=0)
    out["palm_cover"] = float((allsph & (crown | trunk)).sum() / allsph.sum())
    out["col_cover"] = float((allsph & cols).sum() / allsph.sum())
    # light cones: every lit head within 200 m of the cars: polygon apex-head, base 5.2 m radius circle at pool; weight by height fraction^1.2
    cone = np.zeros((H, W), np.float32)
    for hd in S.F["lamps"]["heads"]:
        hp = np.array(hd["head"]); pool = np.array(hd["pool"])
        if np.hypot(*(hp[:2] - S.shot(0, 0, 0)[:2])) > 330: continue
        eye = cam[0]; dist = np.linalg.norm(hp - eye)
        fade = np.clip((dist - 10) / 20, 0, 1) * np.clip((180 - dist) / 90, 0, 1)
        if fade <= 0: continue
        axis = hp - pool; L = np.linalg.norm(axis); axis /= L
        side = np.cross(axis, cam[1]); side /= np.linalg.norm(side)
        for t in np.linspace(0.05, 1, 60):
            c = pool + axis * L * t; rad = 5.2 + (0.25 - 5.2) * t
            a = S.project(c - side * rad, cam); b = S.project(c + side * rad, cam)
            if a is None or b is None: continue
            x0, x1 = sorted((a[0], b[0])); yy = int(round((a[1] + b[1]) / 2 * H))
            if 0 <= yy < H:
                xa, xb = max(0, int(x0 * W)), min(W - 1, int(x1 * W))
                if xb >= xa: cone[yy, xa:xb + 1] = np.maximum(cone[yy, xa:xb + 1], fade * t ** 1.2)
    out["cone_cover"] = float((cone[allsph] > 0.25).mean())
    out["cone_max"] = float(cone[allsph].max())
    # cars
    for k, nm, dims in ((0, "demon", (4.918, 2.463, 1.479)), (1, "zeta", (4.70, 2.075, 1.299))):
        x, y, zc, ok = proj_pts(S, cam, car_box(S, k, at, *dims)); out[nm] = (float(x.min()), float(x.max()), float(y.min()), float(y.max()))
    d, z = out["demon"], out["zeta"]
    out["gap"] = d[0] - z[1]
    out["pair_area"] = (d[1] - d[0]) * (d[3] - d[2]) + (z[1] - z[0]) * (z[3] - z[2])
    sb = out["sph_box"]
    out["sphere_bottom_above_cars"] = min(d[2], z[2]) - sb[3]
    return out
if __name__ == "__main__":
    at = 6; S = Scene("sharq", at)
    print("check current front camera (11.5,1.9,0.75) aim (0,0.1,1.8) 35mm:")
    r = evaluate(S, at, S.camera(cam=(11.5, 1.9, 0.75), aim=(0, 0.1, 1.8), lens=35.0)); print(r)

def column_lines():
    P = COLS
    key = np.round(P[:, :2] / 0.4).astype(int)
    from collections import defaultdict
    g = defaultdict(list)
    for k, p in zip(map(tuple, key), P): g[k].append(p)
    lines = []
    for k, pts in g.items():
        pts = np.array(pts)
        if pts[:, 2].max() - pts[:, 2].min() > 6.0 and len(pts) >= 8:
            lines.append((pts[:, 0].mean(), pts[:, 1].mean(), pts[:, 2].min(), pts[:, 2].max()))
    # merge near-duplicates
    out = []
    for l in lines:
        if not any(abs(l[0] - o[0]) < 0.8 and abs(l[1] - o[1]) < 0.8 for o in out): out.append(l)
    return out
COL_LINES = column_lines()
def col_mask(S, cam):
    m = np.zeros((H, W), bool)
    for (x, y, z0, z1) in COL_LINES:
        pts = np.array([[x, y, z] for z in np.linspace(z0, z1, 80)])
        px, py, zc, ok = proj_pts(S, cam, pts)
        xi = np.round(px * W).astype(int); yi = np.round(py * H).astype(int)
        good = ok & (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
        m[yi[good], xi[good]] = True
        # fill gaps vertically between consecutive samples
        for a in range(len(pts) - 1):
            if good[a] and good[a + 1] and abs(yi[a] - yi[a + 1]) > 1:
                y0, y1 = sorted((yi[a], yi[a + 1])); m[y0:y1 + 1, xi[a]] = True
    return m
_old_eval = evaluate
def evaluate(S, at, cam, verbose=False):
    out = _old_eval(S, at, cam)
    if out is None: return None
    sm = mask_of(S, cam, np.vstack(list(SPH.values())), r=1)
    cm = col_mask(S, cam)
    # a column counts when it crosses the spheres' silhouette: fraction of sphere columns (x) touched
    out["col_px"] = int((sm & cm).sum())
    return out
if __name__ == "__main__":
    print(len(COL_LINES), "columns near the cars/towers; e.g.", [tuple(round(v, 1) for v in l) for l in COL_LINES[:6]])
    at = 6; S = Scene("sharq", at)
    r = evaluate(S, at, S.camera(cam=(11.5, 1.9, 0.75), aim=(0, 0.1, 1.8), lens=35.0)); print("current front:", {k: (round(v, 3) if isinstance(v, float) else v) for k, v in r.items() if k in ("palm_cover", "cone_cover", "cone_max", "col_px", "gap", "pair_area")})
    r = evaluate(S, at, S.camera("wide-back")); print("wide-back (27 m script, old):", {k: (round(v, 3) if isinstance(v, float) else v) for k, v in r.items() if k in ("palm_cover", "cone_cover", "cone_max", "col_px")})
    r = evaluate(S, at, S.camera(cam=(19.0, 3.5, 3.6), aim=(-30.0, -2.0, 6.0), lens=24.0)); print("wide-back (19 m, current):", {k: (round(v, 3) if isinstance(v, float) else v) for k, v in r.items() if k in ("palm_cover", "cone_cover", "cone_max", "col_px", "sph_box")})
