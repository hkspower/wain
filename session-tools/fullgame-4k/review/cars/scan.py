import sys, itertools, json
import numpy as np
from tangent import Probe
spot, at = sys.argv[1], float(sys.argv[2])
which = sys.argv[3].split(",")
p = Probe(spot, at)


def score(r, land=False):
    s = 0.0
    for c in r["contacts"]:
        if c["width_px"] < 3: continue
        s += c["width_px"] * (3.0 if c["what"] in ("column", "sign") else 1.0)
    return s


def show(name, cam, aim, lens, r):
    cs = "; ".join(f"{c['what']}@{c['x']}({c['width_px']}px,{c['car'][:3]})" for c in r["contacts"] if c["width_px"] >= 3)
    lm = r.get("landmark")
    l = f" | landmark x {lm['x']} y {lm['y']} in {lm['in_frame%']}% palms {lm.get('hidden_by_palms%','-')}% cars {lm.get('hidden_by_cars%','-')}%" if lm else ""
    print(f"  {name}: cam {cam} aim {aim} {lens}mm score {score(r):5.1f} pair x {r['pair']['x']} y {r['pair']['y']} area {r['pair']['area%']}% gap {r['pair']['gap_px']} ovl {r['pair']['overlap_px']}{l}\n       {cs}")


grids = {
    "rear": dict(base=((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0), ds=[-12.5, -11.5, -10.5, -9.5, -8.5], lat=[1.8, 2.3, 2.8, 3.2, 3.7, 4.2, 4.8, 5.4], z=[1.35], aimlat=[0.0]),
    "side": dict(base=((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0), ds=[6.5, 7.5, 8.5, 9.0, 9.5, 10.5, 11.5, 12.5], lat=[-5.9, -5.2, -4.5], z=[1.15], aimlat=[0.4]),
    "front": dict(base=((10.5, 1.3, 0.75), (0.0, 0.1, 2.0), 35.0), ds=[9.5, 10.5, 11.5], lat=[0.7, 1.0, 1.3, 1.6, 1.9, 2.2], z=[0.75], aimlat=[0.1]),
    "hero": dict(base=((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0), ds=[14.0, 15.5, 17.0, 18.5, 20.0], lat=[-5.9, -5.6, -5.0, -4.4, -3.8], z=[0.95], aimlat=[0.3]),
}
for v in which:
    g = grids[v]
    (c0, a0, lens) = g["base"]
    rows = []
    for ds, lat, z in itertools.product(g["ds"], g["lat"], g["z"]):
        cam = (ds, lat, z); aim = a0
        r = p.view(cam, aim, lens)
        rows.append((score(r), cam, aim, lens, r))
    rows.sort(key=lambda t: t[0])
    print(f"== {spot} at {at} view {v}: base")
    show("base", c0, a0, lens, p.view(c0, a0, lens))
    print("   best:")
    for sc, cam, aim, lens, r in rows[:6]:
        show("cand", cam, aim, lens, r)
