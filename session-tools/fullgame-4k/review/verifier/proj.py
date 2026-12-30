"""Reproduce render_game.py's cameras from scene.json (no Blender): project scene points into a view."""
import json, math
import numpy as np
ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
VIEWS = {
    "front": ((11.5, 0.2, 0.60), (0.0, 0.0, 0.80), 32.0),
    "front-left": ((11.5, -4.4, 0.62), (0.0, 0.2, 0.85), 32.0),
    "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0),
    "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
    "wide": ((-24.0, -4.5, 4.2), (30.0, 1.5, 3.0), 24.0),
    "wide-back": ((27.0, 3.5, 3.6), (-30.0, -2.0, 6.0), 24.0),
    "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0),
}
CAR_LEN = {"black-demon": 4.918, "zeta-300-gtr": 4.530}
class Scene:
    def __init__(self, spot, at):
        self.F = json.load(open(f"{ROOT}/{spot}/scene.json"))
        self.rows = np.array(self.F["centreline"]["rows"])
        self.z = self.F["frame"]["roadZ"]
        self.mid = at + 0.45 - (CAR_LEN["black-demon"] + CAR_LEN["zeta-300-gtr"]) / 4
    def road_at(self, ds):
        R = self.rows; lo = R[0, 0]; step = R[1, 0] - lo
        f = min(max((ds - lo) / step, 0.0), len(R) - 1.0); i = min(int(f), len(R) - 2); t = f - i
        a, b = R[i], R[i + 1]
        p = np.array([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, self.z])
        h = np.array([a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t, 0.0]); h /= np.linalg.norm(h)
        return p, h, np.array([h[1], -h[0], 0.0])
    def shot(self, ds, lat, z):
        p, h, r = self.road_at(self.mid + ds)
        return p + r * lat + np.array([0, 0, z])
    def camera(self, view=None, cam=None, aim=None, lens=None):
        c, a, l = VIEWS[view] if view else (cam, aim, lens)
        if cam: c = cam
        if aim: a = aim
        if lens: l = lens
        eye = self.shot(*c); tgt = self.shot(*a)
        fwd = tgt - eye; fwd /= np.linalg.norm(fwd)
        right = np.cross(fwd, [0, 0, 1.0]); right /= np.linalg.norm(right)
        up = np.cross(right, fwd)
        return eye, fwd, right, up, l
    def project(self, P, camdef, aspect=16 / 9):
        eye, fwd, right, up, l = camdef
        d = np.asarray(P, float) - eye
        zc = d @ fwd
        if zc <= 0.05:
            return None
        x = (d @ right) / zc * (l / 36.0)          # half-width of sensor = 18 mm -> ndc = x*l/18 ; frame fraction = 0.5 + x*l/36
        y = (d @ up) / zc * (l / 36.0) * aspect
        return 0.5 + x, 0.5 - y, zc
    def ds_lat(self, P):
        R = self.rows; d = np.hypot(R[:, 1] - P[0], R[:, 2] - P[1]); i = int(d.argmin())
        tx, ty = R[i, 3], R[i, 4]
        return R[i, 0] + (P[0] - R[i, 1]) * tx + (P[1] - R[i, 2]) * ty, (P[0] - R[i, 1]) * ty + (P[1] - R[i, 2]) * (-tx)
