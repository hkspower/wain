"""Projection helpers: where scene points land in each preview frame (numpy only)."""
import json, math
import numpy as np

VIEWS = {
    "front": ((11.5, 0.2, 0.60), (0.0, 0.0, 0.80), 32.0),
    "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0),
    "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
    "wide": ((-24.0, -4.5, 4.2), (30.0, 1.5, 3.0), 24.0),
    "wide-back": ((27.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0),
    "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0),
}
ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
AT = {"sharq": 21.0, "salmiya": 0.0}

class Spot:
    def __init__(self, spot, car_len=4.45):
        self.spot = spot
        self.F = json.load(open(f"{ROOT}/{spot}/scene.json"))
        self.rows = self.F["centreline"]["rows"]
        self.z = self.F["frame"]["roadZ"]
        self.mid = AT[spot] + 0.45 - car_len / 2
    def road_at(self, ds):
        rows = self.rows
        lo = rows[0][0]; step = rows[1][0] - lo
        f = min(max((ds - lo) / step, 0.0), len(rows) - 1.0)
        i = min(int(f), len(rows) - 2); t = f - i
        a, b = rows[i], rows[i + 1]
        p = np.array([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, self.z])
        h = np.array([a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0]); h /= np.linalg.norm(h)
        r = np.array([h[1], -h[0], 0.0])
        return p, h, r, a[5] + (b[5] - a[5]) * t
    def on_road(self, ds, lat, z):
        p, h, r, _ = self.road_at(ds)
        return p + r * lat + np.array([0, 0, z])
    def shot(self, ds, lat, z):
        return self.on_road(self.mid + ds, lat, z)
    def camera(self, view):
        (cd, cl, cz), (ad, al, az), lens = VIEWS[view]
        C = self.shot(cd, cl, cz); T = self.shot(ad, al, az)
        f = (T - C); f /= np.linalg.norm(f)
        r = np.cross(f, np.array([0, 0, 1.0])); r /= np.linalg.norm(r)
        u = np.cross(r, f)
        return C, f, r, u, lens
    def project(self, view, p, W=960, H=540):
        C, f, r, u, lens = self.camera(view)
        d = np.asarray(p, float) - C
        z = d @ f
        if z <= 0.05:
            return None
        x = (d @ r) / z * lens / 36.0
        y = (d @ u) / z * lens / 36.0 * (W / H)
        return (0.5 + x) * W, (0.5 - y) * H, z
