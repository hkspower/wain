"""A flat projection of the street and the two cars from any camera, to check framing before a render.
Pure numpy + PIL (no Blender, no render). The camera maths is render_game.py's.

    from proj import Scene; s = Scene("sharq", at=21); im = s.draw(cam=(11.5,0.2,0.6), aim=(0,0,0.8), lens=32)
"""
import json, math, re, os
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
LANES = (-1.75, 1.75); STAGGER = (0.0, 0.9)
VIEWS = {
    "front": ((11.5, 0.2, 0.60), (0.0, 0.0, 0.80), 32.0),
    "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0),
    "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
    "wide": ((-24.0, -4.5, 4.2), (30.0, 1.5, 3.0), 24.0),
    "wide-back": ((27.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0),
    "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0),
}
GROUND = ("ground", "sea", "beach", "corniche-walkway", "footway", "road", "streets", "plaza-kerb", "mesh")
FLAT = ("road-", "street-dash", "street-stop", "kerb-paint", "kerb-gully", "brake-rubber")
COL = [  # prefix, colour
    ("sea", (18, 26, 44)), ("beach", (70, 58, 40)), ("ground", (26, 24, 22)), ("corniche-walkway", (52, 48, 44)), ("footway", (48, 48, 50)),
    ("road-line", (225, 225, 225)), ("road-dash", (225, 225, 225)), ("road-arrow", (225, 225, 225)), ("road-zebra", (225, 225, 225)), ("road-stop", (225, 225, 225)),
    ("road-approach", (200, 200, 200)), ("road-legend", (200, 200, 200)), ("road-stud", (150, 150, 110)), ("road-manhole", (40, 40, 42)), ("road", (34, 36, 42)),
    ("street-dash", (190, 190, 190)), ("street-stop", (190, 190, 190)), ("streets", (30, 31, 36)), ("kerb", (95, 95, 98)),
    ("guardrail-reflector", (255, 120, 40)), ("guardrail", (150, 156, 165)),
    ("street-columns", (255, 225, 0)), ("street-lamp-lens", (255, 255, 255)), ("plaza-floodlight", (255, 200, 60)),
    ("signal-lens", (255, 60, 40)), ("speed-sign", (255, 140, 0)), ("bend-chevrons", (255, 140, 0)), ("love-street-sign", (255, 140, 0)),
    ("bus-shelter", (0, 200, 200)), ("utility-cabinet", (0, 160, 160)), ("street-bin", (0, 160, 160)), ("street-bollard", (0, 160, 160)), ("prop", (255, 100, 200)),
    ("palm-trunks", (120, 86, 40)), ("palm-crowns", (30, 120, 50)), ("planting", (24, 70, 34)),
    ("city", (88, 80, 70)), ("flyover", (110, 110, 130)), ("canal-bridge", (110, 110, 130)), ("fuel-station", (130, 90, 90)),
    ("alHamraTower", (60, 150, 200)), ("liberationTower", (60, 150, 200)), ("group", (70, 170, 190)),
]
CARCOL = {"black-demon": {"default": (70, 30, 90), "tire": (120, 120, 120), "paint": (25, 25, 30), "glass": (10, 10, 60), "rim": (60, 60, 70)},
          "zeta-300-gtr": {"default": (90, 80, 110), "tire": (110, 110, 110), "paint": (110, 60, 190), "glass": (30, 40, 90), "rim": (190, 140, 50)}}
LAMPCOL = {"headlamp": (255, 255, 235), "taillamp": (255, 40, 30), "indicator": (255, 170, 30), "plate": (240, 240, 255), "reverse": (235, 235, 235), "decal": (240, 220, 200), "accent": (60, 200, 120)}


def colour_of(name):
    for p, c in COL:
        if name.startswith(p):
            return c
    return (120, 120, 120)


class Scene:
    def __init__(self, spot, at):
        self.spot, self.at = spot, at
        self.F = json.load(open(f"{ROOT}/{spot}/scene.json"))
        self.rows = np.array(self.F["centreline"]["rows"], dtype=np.float64)
        self.roadz = self.F["frame"]["roadZ"]
        d = np.load(f"{HERE}/scene-{spot}.npz")
        self.names = [str(n) for n in d["names"]]
        self.T = d["tris"].astype(np.float64); self.O = d["owner"]
        cols = np.array([colour_of(n) for n in self.names], dtype=np.float64)
        self.C = cols[self.O]
        base = [re.sub(r"\.\d+$", "", n) for n in self.names]
        g = np.array([any(b == x or b.startswith(x + "-") for x in GROUND) or b.startswith(FLAT) for b in base])
        # the flat layer: everything lying on the ground, drawn first in file order
        self.flat = g[self.O]
        self.kind = np.array(base)[self.O]
        self.cars = []
        lens = []
        for k, cid in enumerate(("black-demon", "zeta-300-gtr")):
            c = np.load(f"{HERE}/car-{cid}.npz")
            t = c["tris"].astype(np.float64); mats = [str(m) for m in c["mats"]]; mi = c["mat"]
            lo = t.reshape(-1, 3).min(0); hi = t.reshape(-1, 3).max(0)
            lens.append(hi[1] - lo[1])
            self.cars.append({"id": cid, "t": t, "mats": mats, "mi": mi, "lo": lo, "hi": hi, "k": k})
        self.mid = at + sum(STAGGER) / 2 - sum(lens) / 2 / 2
        for c in self.cars:
            ds = at + STAGGER[c["k"]]
            p, h, r, _ = self.road_at(ds)
            t = c["t"]
            along = (c["lo"][1] - t[..., 1]); lat = LANES[c["k"]] - t[..., 0]; z = self.roadz + t[..., 2] - c["lo"][2]
            w = p[None, None, :] + along[..., None] * h + lat[..., None] * r
            w[..., 2] = z
            c["w"] = w
            cc = CARCOL[c["id"]]
            col = np.array([next((v for kk, v in {**LAMPCOL, **cc}.items() if m.startswith(kk)), cc["default"]) for m in c["mats"]], dtype=np.float64)
            c["col"] = col[c["mi"]]
            c["nose_ds"] = ds; c["tail_ds"] = ds - (c["hi"][1] - c["lo"][1])

    def road_at(self, ds):
        R = self.rows
        lo = R[0, 0]; step = R[1, 0] - lo
        f = min(max((ds - lo) / step, 0.0), len(R) - 1.0)
        i = min(int(f), len(R) - 2); t = f - i
        a, b = R[i], R[i + 1]
        p = np.array([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, self.roadz])
        h = np.array([a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0]); h /= np.linalg.norm(h)
        return p, h, np.array([h[1], -h[0], 0.0]), a[5] + (b[5] - a[5]) * t

    def shot(self, ds, lat, z):
        p, h, r, _ = self.road_at(self.mid + ds)
        return p + r * lat + np.array([0.0, 0.0, z])

    def basis(self, cam, aim):
        loc = self.shot(*cam); tgt = self.shot(*aim)
        f = tgt - loc; f /= np.linalg.norm(f)
        right = np.cross(f, [0, 0, 1.0]); right /= np.linalg.norm(right)
        up = np.cross(right, f)
        return loc, f, right, up

    def project(self, pts, cam, aim, lens, W=960, H=540):
        loc, f, right, up = self.basis(cam, aim)
        v = np.asarray(pts, dtype=np.float64) - loc
        zc = v @ f; xc = v @ right; yc = v @ up
        k = lens / 36.0 * W
        with np.errstate(divide="ignore", invalid="ignore"):
            px = W / 2 + xc / zc * k; py = H / 2 - yc / zc * k
        return px, py, zc

    def draw(self, cam, aim, lens, W=960, H=540, cars=True, near=0.3, hide=()):
        loc, f, right, up = self.basis(cam, aim)
        k = lens / 36.0 * W
        im = Image.new("RGB", (W, H), (20, 22, 34))
        dr = ImageDraw.Draw(im)
        light = np.array([0.3, -0.4, 0.86]); light /= np.linalg.norm(light)

        def layer(T, C, sort=True, shade=True):
            if len(T) == 0:
                return
            v = T - loc
            zc = v @ f; xc = v @ right; yc = v @ up
            ok = (zc > near).all(axis=1)
            straddle = (zc > near).any(axis=1) & ~ok
            polys = []
            if ok.any():
                x = W / 2 + xc[ok] / zc[ok] * k; y = H / 2 - yc[ok] / zc[ok] * k
                vis = (x.max(1) > 0) & (x.min(1) < W) & (y.max(1) > 0) & (y.min(1) < H)
                idx = np.nonzero(ok)[0][vis]
                x, y = x[vis], y[vis]
                depth = zc[idx].mean(1)
                n = np.cross(T[idx, 1] - T[idx, 0], T[idx, 2] - T[idx, 0])
                ln = np.linalg.norm(n, axis=1); ln[ln == 0] = 1
                s = 0.45 + 0.55 * np.abs((n / ln[:, None]) @ light) if shade else np.ones(len(idx))
                col = np.clip(C[idx] * s[:, None], 0, 255).astype(int)
                for j in range(len(idx)):
                    polys.append((depth[j], [(x[j, 0], y[j, 0]), (x[j, 1], y[j, 1]), (x[j, 2], y[j, 2])], tuple(col[j])))
            for i in np.nonzero(straddle)[0]:        # clip against the near plane
                P = np.stack([xc[i], yc[i], zc[i]], axis=1); out = []
                for a in range(3):
                    A, B = P[a], P[(a + 1) % 3]
                    if A[2] > near: out.append(A)
                    if (A[2] > near) != (B[2] > near):
                        t = (near - A[2]) / (B[2] - A[2]); out.append(A + (B - A) * t)
                if len(out) >= 3:
                    out = np.array(out)
                    polys.append((out[:, 2].mean(), [(W / 2 + q[0] / q[2] * k, H / 2 - q[1] / q[2] * k) for q in out], tuple(np.clip(C[i], 0, 255).astype(int))))
            if sort:
                polys.sort(key=lambda q: -q[0])
            for _, pts, col in polys:
                dr.polygon(pts, fill=col)

        keep = np.ones(len(self.T), dtype=bool)
        for hname in hide:
            keep &= ~np.char.startswith(self.kind, hname)
        fl = self.flat & keep
        # ground layer in a fixed order: big planes first, then the road, then the paint
        order = ["ground", "sea", "beach", "corniche-walkway", "footway", "streets", "road", "plaza-kerb", "mesh"]
        for o in order:
            m = fl & ((self.kind == o))
            layer(self.T[m], self.C[m], sort=False, shade=False)
        m = fl & ~np.isin(self.kind, order)
        layer(self.T[m], self.C[m], sort=False, shade=False)
        T = [self.T[~self.flat & keep]]; C = [self.C[~self.flat & keep]]
        if cars:
            for c in self.cars:
                T.append(c["w"]); C.append(c["col"])
        layer(np.concatenate(T), np.concatenate(C))
        return im
