import sys
import numpy as np
from tangent import Probe
spot = sys.argv[1]; ats = [float(a) for a in sys.argv[2].split(",")]
CAMS = {
    "front*": ((10.5, 1.6, 0.75), (0.0, 0.1, 2.0), 35.0),
    "rear": ((-10.5, 3.2, 1.35), (4.0, 0.0, 0.75), 33.0),
    "side": ((9.0, -5.9, 1.15), (0.0, 0.4, 0.72), 35.0),
    "hero": ((17.0, -5.6, 0.95), (0.0, 0.3, 0.70), 70.0),
}
def score(r):
    return sum(c["width_px"] * (3.0 if c["what"] in ("column", "sign") else 1.0) for c in r["contacts"] if c["width_px"] >= 3)
print("at     " + "  ".join(f"{k:>24s}" for k in CAMS) + "   total")
for at in ats:
    p = Probe(spot, at)
    cells = []; tot = 0
    for k, (cam, aim, lens) in CAMS.items():
        r = p.view(cam, aim, lens)
        sc = score(r); tot += sc
        hard = [f"{c['what'][0]}{c['x']:.2f}/{c['width_px']}" for c in r["contacts"] if c["width_px"] >= 5 and c["what"] in ("column", "sign")]
        lm = r.get("landmark")
        extra = f" L{lm['x'][0]:.2f}-{lm['x'][1]:.2f} p{lm.get('hidden_by_palms%', 0):.0f}" if (lm and k == "front*") else ""
        cells.append(f"{sc:5.0f} {','.join(hard)[:14]:14s}{extra[:18]}")
    print(f"{at:5.1f}  " + "  ".join(f"{c:>24s}" for c in cells) + f"   {tot:5.0f}")
