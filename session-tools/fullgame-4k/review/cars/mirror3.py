"""mirror.py with per-pixel interpolated shading normals (ray-triangle barycentrics)."""
import sys, json
import numpy as np
from PIL import Image
from proj import Scene, VIEWS
from masks import PARTS, part_of
from mirror import lights, tri_buffer
BASE = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6"
_cache = {}


def setup(spot, at):
    if (spot, at) in _cache:
        return _cache[(spot, at)]
    s = Scene(spot, at)
    N3 = []
    for c in s.cars:
        n = np.load(f"carn3-{c['id']}.npy").astype(np.float64)
        p, h, r, _ = s.road_at(c["nose_ds"])
        N3.append(-n[..., [0]] * r - n[..., [1]] * h + n[..., [2]] * np.array([0, 0, 1.0]))
    N3 = np.concatenate(N3)
    T = np.concatenate([c["w"] for c in s.cars])
    part = np.concatenate([np.array([part_of(m) for m in c["mats"]])[c["mi"]] for c in s.cars])
    which = np.concatenate([np.full(len(c["w"]), i) for i, c in enumerate(s.cars)])
    _cache[(spot, at)] = (s, N3, T, part, which)
    return _cache[(spot, at)]


def reflect_map(spot, at, cam, aim, lens, W=960, H=540):
    """Per car pixel: position, reflected ray, part, car index, mask."""
    s, N3, T, part, which = setup(spot, at)
    tb = tri_buffer(s, cam, aim, lens)
    loc, f, right, up = s.basis(cam, aim)
    m = tb > 0
    ys, xs = np.nonzero(m)
    ti = tb[m] - 1
    k = lens / 36.0 * W
    D = f[None, :] + ((xs + 0.5 - W / 2) / k)[:, None] * right[None, :] - ((ys + 0.5 - H / 2) / k)[:, None] * up[None, :]
    D /= np.linalg.norm(D, axis=1, keepdims=True)
    A, B, C = T[ti, 0], T[ti, 1], T[ti, 2]
    e1, e2 = B - A, C - A
    pv = np.cross(D, e2); det = (e1 * pv).sum(1); det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    tv = loc - A
    u = (tv * pv).sum(1) / det
    qv = np.cross(tv, e1)
    v = (D * qv).sum(1) / det
    t = (e2 * qv).sum(1) / det
    u = np.clip(u, 0, 1); v = np.clip(v, 0, 1 - u)
    n = N3[ti, 0] * (1 - u - v)[:, None] + N3[ti, 1] * u[:, None] + N3[ti, 2] * v[:, None]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    P = A + e1 * u[:, None] + e2 * v[:, None]
    flip = (n * D).sum(1) > 0
    n = np.where(flip[:, None], -n, n)
    R = D - 2 * (D * n).sum(1, keepdims=True) * n
    inc = np.degrees(np.arccos(np.clip(-(D * n).sum(1), -1, 1)))
    return s, m, ys, xs, P, R, part[ti], which[ti], inc


def hits(s, P, R, over=None):
    L = lights(s, over); names = list(L)
    hit = np.full(len(P), -1); best = np.full(len(P), 1e9)
    for li, name in enumerate(names):
        c0, u, v, hu, hv, f, watts, rad = L[name]
        denom = R @ f
        t = ((c0 - P) @ f) / np.where(np.abs(denom) < 1e-9, 1e-9, denom)
        Q = P + R * t[:, None] - c0
        ok = (t > 0) & (np.abs(Q @ u) <= hu) & (np.abs(Q @ v) <= hv) & (denom < 0)
        better = ok & (t < best); hit[better] = li; best[better] = t[better]
    return names, hit, L


def analyse(spot, at, view):
    cam, aim, lens = VIEWS[view]
    s, m, ys, xs, P, R, part, which, inc = reflect_map(spot, at, cam, aim, lens)
    names, hit, L = hits(s, P, R)
    im = np.asarray(Image.open(f"{BASE}/{spot}/game-{view}.png").convert("RGB")).astype(np.float64)
    top = im.max(axis=2)[ys, xs]
    lamp = np.isin(part, [PARTS.index(p) for p in ("headlamp", "taillamp", "indicator", "reverse", "plate")])
    res = {}
    for ci, c in enumerate(s.cars):
        sel = (which == ci) & ~lamp
        blown = sel & (top >= 235)
        tally = {names[li]: int((blown & (hit == li)).sum()) for li in range(len(names))} | {"none": int((blown & (hit == -1)).sum())}
        byp = {}
        for pi, pn in enumerate(PARTS):
            b = blown & (part == pi)
            if b.sum() >= 15:
                byp[pn] = {names[li]: int((b & (hit == li)).sum()) for li in range(len(names)) if (b & (hit == li)).sum()} | {"none": int((b & (hit == -1)).sum())}
        med = {names[li]: (round(float(np.median(top[sel & (hit == li)])), 0), int((sel & (hit == li)).sum()), round(float(np.median(inc[sel & (hit == li)])), 0)) for li in range(len(names)) if (sel & (hit == li)).sum() > 20}
        res[c["id"]] = {"blown_px": int(blown.sum()), "by_light": tally, "by_part": byp, "mirror(median top, px, incidence deg)": med}
    colmap = {"Key": (255, 220, 0), "Rim": (0, 200, 255), "Kick": (255, 120, 0), "Strip": (255, 0, 255), "FlankL": (0, 255, 120), "FlankR": (160, 255, 0)}
    vis = np.zeros(m.shape + (3,), dtype=np.uint8) + 25
    cols = np.array([colmap[nm] for nm in names] + [(70, 70, 80)], dtype=np.uint8)
    vis[ys, xs] = cols[hit]
    Image.fromarray(vis).save(f"mirror3-{spot}-{view}.png")
    return res


if __name__ == "__main__":
    out = {}
    for spot, at in (("sharq", 21.0), ("salmiya", 0.0)):
        for view in ("front", "rear", "side", "hero"):
            r = analyse(spot, at, view); out[f"{spot}/{view}"] = r
            for cid, d in r.items():
                print(f"{spot}/{view}/{cid}: blown {d['blown_px']} by light {d['by_light']}")
                print(f"      by part {d['by_part']}")
                print(f"      mirror {d['mirror(median top, px, incidence deg)']}")
    json.dump(out, open("mirror3.json", "w"), indent=1)
