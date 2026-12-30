import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness")
from proj import *
import glbmesh
S = Spot("sharq")
js, fh, start = glbmesh.load(f"{ROOT}/sharq/glb/scene.glb")
tr = glbmesh.positions(js, fh, start, "palm-trunks")
cl = glbmesh.clusters(tr, 1.5)
print("palm trunks:", len(cl))
W, H = 960, 540
spheres = {"main lower sphere": ((-55.2, -324.3, 49.6), 10.4), "main upper sphere": ((-55.2, -324.3, 74.3), 5.7), "second tower sphere": ((-51.7, -357.5, 53.3), 9.2)}
def frame(view, lat_shift=0.0, ds_shift=0.0, z_shift=0.0):
    (cd, cl_, cz), (ad, al, az), lens = VIEWS[view]
    C = S.shot(cd + ds_shift, cl_ + lat_shift, cz + z_shift); T = S.shot(ad, al, az)
    f = (T - C); f /= np.linalg.norm(f)
    r = np.cross(f, np.array([0, 0, 1.0])); r /= np.linalg.norm(r)
    u = np.cross(r, f)
    def P(p):
        d = np.asarray(p, float) - C; z = d @ f
        return ((0.5 + (d @ r) / z * lens / 36.0), (0.5 - (d @ u) / z * lens / 36.0 * (W / H)), z) if z > 0.1 else None
    return P, C
for view in ("front", "wide-back"):
    for shift in (0.0,):
        P, C = frame(view, shift)
        print(f"== {view}: camera {np.round(C,1)}")
        for name, (c, rad) in spheres.items():
            q = P(c); rr = rad / q[2] * VIEWS[view][2] / 36.0
            print(f"   {name}: centre x {q[0]:.3f} y {q[1]:.3f}  radius {rr:.3f} of width ({rr*W:.0f} px)  dist {q[2]:.0f} m")
        # palms whose crown (top ~ zmax + 2 m, radius ~3.5 m) lands near the spheres
        for (cx, cy, z0, z1, n) in cl:
            top = (cx, cy, z1 + 1.0)
            q = P(top)
            if q is None: continue
            if 0.40 < q[0] < 0.75 and 0.0 < q[1] < 0.6 and q[2] < 250:
                rr = 3.6 / q[2] * VIEWS[view][2] / 36.0
                print(f"      palm at ({cx:6.1f},{cy:7.1f}) trunk top z {z1:4.1f}: crown centre x {q[0]:.3f} y {q[1]:.3f}  crown radius ~{rr:.3f} ({rr*W:.0f} px)  dist {q[2]:.0f} m")
