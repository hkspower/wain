"""Does a lamp column, a palm trunk, a sign or a signal mast grow out of a car in a given view? And where do the
cars and the landmark sit in the frame? Pure projection (render_game.py's camera maths), no render."""
import numpy as np
from PIL import Image, ImageDraw
from proj import Scene, VIEWS
THIN = {"column": ("street-columns",), "palm": ("palm-trunks",), "sign": ("prop", "speed-sign", "bend-chevrons", "love-street-sign", "bus-shelter", "plaza-floodlight", "signal-lens", "group-032", "group-031", "group-030", "group-029")}
LAND = {"sharq": ("group-013",), "salmiya": ("group-017",)}


class Probe:
    def __init__(self, spot, at):
        self.s = Scene(spot, at); self.spot = spot
        s = self.s
        self.thin = {}
        for cat, prefixes in THIN.items():
            m = np.zeros(len(s.T), dtype=bool)
            for p in prefixes:
                m |= np.char.startswith(s.kind, p)
            self.thin[cat] = s.T[m]
        m = np.zeros(len(s.T), dtype=bool)
        for p in LAND[spot]:
            m |= np.char.startswith(s.kind, p)
        self.land = s.T[m].reshape(-1, 3)
        self.crowns = s.T[np.char.startswith(s.kind, "palm-crowns")]
        self.carpts = [c["w"].reshape(-1, 3) for c in s.cars]

    def view(self, cam, aim, lens, W=960, H=540):
        s = self.s
        loc, f, right, up = s.basis(cam, aim)
        k = lens / 36.0 * W

        def pr(P):
            v = P - loc
            z = v @ f
            return W / 2 + (v @ right) / z * k, H / 2 - (v @ up) / z * k, z
        out = {"cars": [], "contacts": []}
        masks = []
        for ci, P in enumerate(self.carpts):
            x, y, z = pr(P)
            ok = (z > 0.3)
            xi = np.round(x[ok]).astype(int); yi = np.round(y[ok]).astype(int)
            inside = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
            m = np.zeros((H, W), dtype=bool); m[yi[inside], xi[inside]] = True
            # close small gaps
            p = np.pad(m, 2); d = np.zeros_like(m)
            for dy in range(5):
                for dx in range(5):
                    d |= p[dy:dy + H, dx:dx + W]
            p = np.pad(d, 2, constant_values=True); e = np.ones_like(m)
            for dy in range(5):
                for dx in range(5):
                    e &= p[dy:dy + H, dx:dx + W]
            masks.append(e)
            bb = (float(x[ok].min()), float(y[ok].min()), float(x[ok].max()), float(y[ok].max()))
            out["cars"].append({"id": s.cars[ci]["id"], "bbox": [round(v) for v in bb], "in_frame": bool(bb[0] >= 0 and bb[2] <= W and bb[1] >= 0 and bb[3] <= H), "px": int(e.sum()), "dist": round(float(np.median(z[ok])), 1)})
        both = masks[0] | masks[1]
        bb = [min(c["bbox"][0] for c in out["cars"]), min(c["bbox"][1] for c in out["cars"]), max(c["bbox"][2] for c in out["cars"]), max(c["bbox"][3] for c in out["cars"])]
        out["pair"] = {"bbox": bb, "x": (round(bb[0] / W, 3), round(bb[2] / W, 3)), "y": (round(bb[1] / H, 3), round(bb[3] / H, 3)), "area%": round(100 * both.sum() / (W * H), 2),
                       "centre": (round((bb[0] + bb[2]) / 2 / W, 3), round((bb[1] + bb[3]) / 2 / H, 3)),
                       "overlap_px": int((masks[0] & masks[1]).sum()), "gap_px": round(max(out["cars"][0]["bbox"][0], out["cars"][1]["bbox"][0]) - min(out["cars"][0]["bbox"][2], out["cars"][1]["bbox"][2]))}
        # thin things behind the cars
        for cat, T in self.thin.items():
            if len(T) == 0:
                continue
            v = T - loc; z = v @ f
            ok = (z > 0.5).all(axis=1)
            x = W / 2 + (v[ok] @ right) / z[ok] * k; y = H / 2 - (v[ok] @ up) / z[ok] * k
            vis = (x.max(1) > bb[0] - 40) & (x.min(1) < bb[2] + 40) & (y.max(1) > bb[1] - 80) & (y.min(1) < bb[3] + 10)
            im = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(im)
            for j in np.nonzero(vis)[0]:
                dr.polygon([(x[j, 0], y[j, 0]), (x[j, 1], y[j, 1]), (x[j, 2], y[j, 2])], fill=255)
            M = np.asarray(im) > 0
            zmed = z[ok][vis].min() if vis.any() else 0
            for ci, car in enumerate(masks):
                cols = np.nonzero(car.any(axis=0))[0]
                touch = np.zeros(W, dtype=bool)
                for cx in cols:
                    ytop = int(np.argmax(car[:, cx]))
                    if ytop >= 3 and M[ytop - 3:ytop, cx].any() and M[max(0, ytop - 14):ytop, cx].sum() >= 6:
                        touch[cx] = True
                # runs
                xs = np.nonzero(touch)[0]
                if len(xs):
                    runs = np.split(xs, np.nonzero(np.diff(xs) > 2)[0] + 1)
                    for r in runs:
                        if len(r) >= 2:
                            cb = out["cars"][ci]["bbox"]
                            out["contacts"].append({"what": cat, "car": s.cars[ci]["id"], "x": round(float(r.mean()) / W, 3), "width_px": int(len(r)), "at_car_fraction": round((float(r.mean()) - cb[0]) / max(1, cb[2] - cb[0]), 2)})
        # landmark
        if len(self.land):
            x, y, z = pr(self.land)
            okz = z > 1
            if okz.any():
                lb = [float(x[okz].min()), float(y[okz].min()), float(x[okz].max()), float(y[okz].max())]
                inside = (x[okz] >= 0) & (x[okz] < W) & (y[okz] >= 0) & (y[okz] < H)
                out["landmark"] = {"bbox": [round(v) for v in lb], "x": (round(lb[0] / W, 3), round(lb[2] / W, 3)), "y": (round(lb[1] / H, 3), round(lb[3] / H, 3)), "in_frame%": round(100 * float(inside.mean())),
                                   "overlaps_cars_x": bool(lb[0] < bb[2] and lb[2] > bb[0]), "h_px": round(lb[3] - lb[1])}
                # palms in front of the landmark
                if len(self.crowns) and inside.mean() > 0.2:
                    v = self.crowns - loc; z2 = v @ f; ok2 = (z2 > 0.5).all(axis=1)
                    cx = W / 2 + (v[ok2] @ right) / z2[ok2] * k; cy = H / 2 - (v[ok2] @ up) / z2[ok2] * k
                    vis = (cx.max(1) > lb[0]) & (cx.min(1) < lb[2]) & (cy.max(1) > lb[1]) & (cy.min(1) < lb[3]) & (z2[ok2].min(1) < z[okz].min())
                    im = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(im)
                    for j in np.nonzero(vis)[0]:
                        dr.polygon([(cx[j, 0], cy[j, 0]), (cx[j, 1], cy[j, 1]), (cx[j, 2], cy[j, 2])], fill=255)
                    Mc = np.asarray(im) > 0
                    iml = Image.new("L", (W, H), 0); dl = ImageDraw.Draw(iml)
                    LT = self.land.reshape(-1, 3, 3); v = LT - loc; z3 = v @ f; ok3 = (z3 > 1).all(axis=1)
                    lx = W / 2 + (v[ok3] @ right) / z3[ok3] * k; ly = H / 2 - (v[ok3] @ up) / z3[ok3] * k
                    for j in range(len(lx)):
                        dl.polygon([(lx[j, 0], ly[j, 0]), (lx[j, 1], ly[j, 1]), (lx[j, 2], ly[j, 2])], fill=255)
                    Ml = np.asarray(iml) > 0
                    out["landmark"]["hidden_by_palms%"] = round(100 * float((Ml & Mc).sum()) / max(1, Ml.sum()), 1)
                    out["landmark"]["hidden_by_cars%"] = round(100 * float((Ml & both).sum()) / max(1, Ml.sum()), 1)
        return out


if __name__ == "__main__":
    import json, sys
    for spot, at in (("sharq", 21.0), ("salmiya", 0.0)):
        p = Probe(spot, at)
        for v, (cam, aim, lens) in VIEWS.items():
            r = p.view(cam, aim, lens)
            print(f"{spot}/{v}: pair x {r['pair']['x']} y {r['pair']['y']} area {r['pair']['area%']}% centre {r['pair']['centre']} gap {r['pair']['gap_px']} px overlap {r['pair']['overlap_px']} px")
            for c in r["contacts"]:
                print("     CONTACT", c)
            if "landmark" in r:
                print("     landmark", r["landmark"])
