import sys, itertools
import numpy as np
from tangent import Probe
spot, at, view = sys.argv[1], float(sys.argv[2]), sys.argv[3]
p = Probe(spot, at)
def score(r):
    return sum(c["width_px"] * (3.0 if c["what"] in ("column", "sign") else 1.0) for c in r["contacts"] if c["width_px"] >= 3)
def show(cam, aim, lens, r):
    cs = "; ".join(f"{c['what']}@{c['x']}({c['width_px']}px,{c['car'][:3]})" for c in r["contacts"] if c["width_px"] >= 3)
    lm = r.get("landmark"); l = f" | LM x {lm['x']} y {lm['y']} in {lm['in_frame%']}% palms {lm.get('hidden_by_palms%', '-')} cars {lm.get('hidden_by_cars%', '-')}" if lm else ""
    print(f"  cam {cam} aim {aim} {lens}mm score {score(r):.0f} pair x {r['pair']['x']} y {r['pair']['y']} area {r['pair']['area%']}% gap {r['pair']['gap_px']} ovl {r['pair']['overlap_px']}{l}\n      {cs}")
G = {
 "rear": dict(ds=[-13.0, -12.0, -11.0, -10.0, -9.0], lat=[1.6, 2.2, 2.8, 3.4, 4.0, 4.6], z=[1.35], lens=[33, 38, 42], ads=[4.0], alat=[-1.5, -0.75, 0.0], az=[0.75], ok=lambda r: r["pair"]["x"][0] >= 0.05 and r["pair"]["x"][1] <= 0.78 and r["pair"]["area%"] >= 6.0 and r["pair"]["gap_px"] >= 15),
 "side": dict(ds=[7.5, 8.0, 8.5, 9.0, 9.5, 10.0, 10.5], lat=[-6.1, -5.6, -5.0, -4.5, -4.0], z=[1.15, 1.35], lens=[35, 40], ads=[0.0], alat=[0.0, 0.4], az=[0.72], ok=lambda r: r["pair"]["x"][0] >= 0.07 and r["pair"]["x"][1] <= 0.93 and r["pair"]["area%"] >= 7.5),
 "front": dict(ds=[10.5, 11.0, 11.5, 12.0, 12.5], lat=[1.0, 1.3, 1.6, 1.9], z=[0.75], lens=[35, 38, 40], ads=[0.0], alat=[0.1], az=[1.8, 2.0, 2.2], ok=lambda r: r["pair"]["y"][1] <= 0.92 and r.get("landmark", {}).get("y", (0, 0))[0] >= 0.05 and r["pair"]["x"][0] >= 0.1 and r["pair"]["x"][1] <= 0.9),
 "hero": dict(ds=[14.0, 15.0, 16.0, 17.0, 18.0, 19.0, 20.0], lat=[-6.1, -5.6, -5.0, -4.4, -3.8, -3.2], z=[0.95], lens=[70, 60], ads=[0.0], alat=[0.3], az=[0.7], ok=lambda r: r["pair"]["x"][0] >= 0.06 and r["pair"]["x"][1] <= 0.94),
}
g = G[view]; rows = []
for ds, lat, z, lens, ads, alat, az in itertools.product(g["ds"], g["lat"], g["z"], g["lens"], g["ads"], g["alat"], g["az"]):
    cam = (ds, lat, z); aim = (ads, alat, az)
    r = p.view(cam, aim, lens)
    if g["ok"](r):
        rows.append((score(r), -r["pair"]["area%"], cam, aim, lens, r))
rows.sort(key=lambda t: (t[0], t[1]))
print(f"== {spot} at {at} {view}: {len(rows)} admissible")
for sc, _, cam, aim, lens, r in rows[:8]:
    show(cam, aim, lens, r)
