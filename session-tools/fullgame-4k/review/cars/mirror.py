"""Which softbox does each pixel of the cars mirror? Reflects the camera ray off the cars' shading normals and
tests it against the six car lights of render_game.py. Tallies the blown pixels (max channel >= 235) by light."""
import sys, json
import numpy as np
from PIL import Image, ImageDraw
from proj import Scene, VIEWS, LANES
from masks import PARTS, part_of
BASE = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6"


def lights(s, over=None):
    """name -> (centre, u axis, v axis, half u, half v, watts). `over` replaces entries: name -> dict(loc=, aim=, size=, size_y=, watts=)."""
    spec = {"Key": dict(loc=(9.0, -5.8, 5.5), aim=(0, 0, 0.7), size=8.0, watts=2400),
            "Rim": dict(loc=(-10.0, 5.5, 4.5), aim=(0, 0, 0.8), size=5.0, watts=3000),
            "Kick": dict(loc=(5.0, 6.0, 1.0), aim=(0, 0, 0.6), size=3.5, watts=1200),
            "Strip": dict(loc=(-0.5, 0.0, 4.2), aim=(-0.5, 0, 0.6), size=11.0, size_y=0.5, watts=650, strip=True),
            "FlankL": dict(loc=(-0.5, -6.4, 1.3), aim=(-0.5, 0, 0.6), size=11.0, size_y=1.1, watts=520, strip=True),
            "FlankR": dict(loc=(-0.5, 6.4, 1.3), aim=(-0.5, 0, 0.6), size=11.0, size_y=1.1, watts=520, strip=True)}
    for k, v in (over or {}).items():
        if v is None: spec.pop(k, None)
        else: spec.setdefault(k, {}).update(v)
    out = {}
    lane_dir = s.road_at(s.at + 0.0)[1]
    for name, d in spec.items():
        loc = s.shot(*d["loc"]); tgt = s.shot(*d["aim"])
        f = tgt - loc; f /= np.linalg.norm(f)
        if d.get("strip"):
            u = lane_dir - f * lane_dir.dot(f); u /= np.linalg.norm(u)
            v = -np.cross(f, u)
            hu, hv = d["size"] / 2, d["size_y"] / 2
        else:
            u = np.cross(f, [0, 0, 1.0]); u /= np.linalg.norm(u)
            v = np.cross(u, f)
            hu = hv = d["size"] / 2
        area = 4 * hu * hv
        out[name] = (loc, u, v, hu, hv, f, d["watts"], d["watts"] / area)
    return out


def tri_buffer(s, cam, aim, lens, W=960, H=540, scale=2):
    W2, H2 = W * scale, H * scale
    loc, f, right, up = s.basis(cam, aim)
    k = lens / 36.0 * W2
    im = Image.new("I", (W2, H2), 0); dr = ImageDraw.Draw(im)
    Ts = [s.T[~s.flat]]; Is = [np.zeros(int((~s.flat).sum()), dtype=np.int64)]
    off = 1
    for c in s.cars:
        Ts.append(c["w"]); Is.append(np.arange(len(c["w"]), dtype=np.int64) + off); c["off"] = off; off += len(c["w"])
    T = np.concatenate(Ts); I = np.concatenate(Is)
    v = T - loc
    zc = v @ f; xc = v @ right; yc = v @ up
    ok = (zc > 0.3).all(axis=1)
    x = W2 / 2 + xc[ok] / zc[ok] * k; y = H2 / 2 - yc[ok] / zc[ok] * k
    vis = (x.max(1) > 0) & (x.min(1) < W2) & (y.max(1) > 0) & (y.min(1) < H2)
    x, y = x[vis], y[vis]; ids = I[ok][vis]; depth = zc[ok][vis].max(1)
    for j in np.argsort(-depth):
        dr.polygon([(x[j, 0], y[j, 0]), (x[j, 1], y[j, 1]), (x[j, 2], y[j, 2])], fill=int(ids[j]))
    return np.asarray(im)[::scale, ::scale]


def world_normals(s):
    out = []
    for c in s.cars:
        n = np.load(f"carn-{c['id']}.npy").astype(np.float64)
        p, h, r, _ = s.road_at(c["nose_ds"])
        out.append(-n[:, [0]] * r - n[:, [1]] * h + n[:, [2]] * np.array([0, 0, 1.0]))
    return np.concatenate(out)


def analyse(spot, at, view, over=None, cam_over=None, tag=""):
    s = Scene(spot, at)
    cam, aim, lens = cam_over or VIEWS[view]
    tb = tri_buffer(s, cam, aim, lens)
    N = world_normals(s)
    C = np.concatenate([c["w"].mean(axis=1) for c in s.cars])
    part = np.concatenate([np.array([part_of(m) for m in c["mats"]])[c["mi"]] for c in s.cars])
    which_car = np.concatenate([np.full(len(c["w"]), i) for i, c in enumerate(s.cars)])
    L = lights(s, over)
    loc = s.basis(cam, aim)[0]
    m = tb > 0
    ti = tb[m] - 1
    P = C[ti]; n = N[ti]
    V = P - loc; V /= np.linalg.norm(V, axis=1, keepdims=True)
    flip = (n * V).sum(1) > 0
    n = np.where(flip[:, None], -n, n)
    R = V - 2 * (V * n).sum(1, keepdims=True) * n
    hit = np.full(len(ti), -1); names = list(L)
    best = np.full(len(ti), 1e9)
    for li, name in enumerate(names):
        c0, u, v, hu, hv, f, watts, rad = L[name]
        denom = R @ f
        t = ((c0 - P) @ f) / np.where(np.abs(denom) < 1e-9, 1e-9, denom)
        Q = P + R * t[:, None] - c0
        ok = (t > 0) & (np.abs(Q @ u) <= hu) & (np.abs(Q @ v) <= hv) & (denom < 0)   # the light shines along f: we must look against it
        better = ok & (t < best)
        hit[better] = li; best[better] = t[better]
    res = {"names": names, "radiance(W/m2)": {k: round(L[k][7], 1) for k in names}}
    if cam_over is None:
        im = np.asarray(Image.open(f"{BASE}/{spot}/game-{view}.png").convert("RGB")).astype(np.float64)
        top = im.max(axis=2)[m]
        lamp = np.isin(part[ti], [PARTS.index(p) for p in ("headlamp", "taillamp", "indicator", "reverse", "plate")])
        for ci, c in enumerate(s.cars):
            sel = (which_car[ti] == ci) & ~lamp
            blown = sel & (top >= 235)
            tally = {names[li]: int((blown & (hit == li)).sum()) for li in range(len(names))}
            tally["none"] = int((blown & (hit == -1)).sum())
            cover = {names[li]: int((sel & (hit == li)).sum()) for li in range(len(names))}
            # how bright is each light's mirror image where it falls (median of max channel)
            med = {names[li]: (round(float(np.median(top[sel & (hit == li)])), 0) if (sel & (hit == li)).sum() > 20 else None) for li in range(len(names))}
            byp = {}
            for pi, pn in enumerate(PARTS):
                b = blown & (part[ti] == pi)
                if b.sum() >= 15:
                    byp[pn] = {names[li]: int((b & (hit == li)).sum()) for li in range(len(names)) if (b & (hit == li)).sum()} | {"none": int((b & (hit == -1)).sum())}
            res[c["id"]] = {"blown_px": int(blown.sum()), "blown_by_light": tally, "mirror_px_by_light": cover, "median_top_in_mirror": med, "blown_by_part": byp}
    # picture: which light each car pixel mirrors
    colmap = {"Key": (255, 220, 0), "Rim": (0, 200, 255), "Kick": (255, 120, 0), "Strip": (255, 0, 255), "FlankL": (0, 255, 120), "FlankR": (160, 255, 0)}
    vis = np.zeros(tb.shape + (3,), dtype=np.uint8) + 25
    cols = np.array([colmap[nm] for nm in names] + [(70, 70, 80)], dtype=np.uint8)
    vis[m] = cols[hit]
    Image.fromarray(vis).save(f"mirror-{spot}-{view}{tag}.png")
    return res


if __name__ == "__main__":
    out = {}
    for spot, at in (("sharq", 21.0), ("salmiya", 0.0)):
        for view in ("front", "rear", "side", "hero"):
            r = analyse(spot, at, view)
            out[f"{spot}/{view}"] = r
            for cid in ("black-demon", "zeta-300-gtr"):
                d = r[cid]
                print(f"{spot}/{view}/{cid}: blown {d['blown_px']} px by light {d['blown_by_light']}; mirror px {d['mirror_px_by_light']}; median top in mirror {d['median_top_in_mirror']}")
                print(f"      by part {d['blown_by_part']}")
    print(out["sharq/front"]["radiance(W/m2)"])
    json.dump(out, open("mirror.json", "w"), indent=1)
