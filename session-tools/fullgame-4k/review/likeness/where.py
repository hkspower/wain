import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness")
from proj import *
spot = sys.argv[1]
pat = sys.argv[2].split(",")
S = Spot(spot)
W, H = 960, 540
for n in S.F["nodes"]:
    if not any(n["name"] == p or n["kind"] == p or n["material"] == p for p in pat):
        continue
    mn, mx = np.array(n["min"]), np.array(n["max"])
    ctr = (mn + mx) / 2; size = mx - mn
    line = []
    for view in VIEWS:
        q = S.project(view, ctr)
        if q is None: continue
        x, y, z = q
        if -0.05 * W <= x <= 1.05 * W and -0.05 * H <= y <= 1.05 * H:
            # apparent size: project the 8 box corners
            xs, ys = [], []
            for cx in (mn[0], mx[0]):
                for cy in (mn[1], mx[1]):
                    for cz in (mn[2], mx[2]):
                        qq = S.project(view, (cx, cy, cz))
                        if qq: xs.append(qq[0]); ys.append(qq[1])
            line.append(f"{view}: x {min(xs)/W:.3f}-{max(xs)/W:.3f} y {min(ys)/H:.3f}-{max(ys)/H:.3f} ({max(xs)-min(xs):.0f}x{max(ys)-min(ys):.0f} px, {z:.0f} m)")
    if line:
        print(f"{n['name']} [{n['material']}] centre {np.round(ctr,1)} size {np.round(size,1)}")
        for l in line: print("     ", l)
