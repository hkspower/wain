import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness")
from proj import *
for spot in ("sharq", "salmiya"):
    S = Spot(spot)
    rows = np.array(S.rows)
    pts = rows[:, 1:3]
    print(f"== {spot}: cars' middle at ds {S.mid:.1f}; lamp heads near the cars (ds along the road relative to the cars' middle, lat = metres right of centreline)")
    out = []
    for hd in S.F["lamps"]["heads"]:
        hp = np.array(hd["head"][:2]); pl = np.array(hd["pool"][:2])
        d = np.linalg.norm(pts - hp, axis=1); i = int(d.argmin())
        if d[i] > 30: continue
        ds = rows[i, 0]
        p, h, r, half = S.road_at(ds)
        lat = (hp - p[:2]) @ r[:2]
        plat = (pl - p[:2]) @ r[:2]
        out.append((ds - S.mid, lat, plat, hd["k"], half))
    out.sort()
    for rel, lat, plat, k, half in out:
        if -140 < rel < 340:
            print(f"   k{k:3d}  ds {rel:+7.1f} m   head lat {lat:+6.2f}  pool lat {plat:+6.2f}   road half-width {half:.1f}")
