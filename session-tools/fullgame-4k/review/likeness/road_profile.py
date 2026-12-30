import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness")
from proj import *
from PIL import Image
spot, view = sys.argv[1], sys.argv[2]
S = Spot(spot)
im = np.asarray(Image.open(f"{ROOT}/prev6/{spot}/game-{view}.png").convert("RGB")).astype(np.float32)
H, W, _ = im.shape
luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
print(f"{spot} {view}: matt road luma along the road (ds = metres ahead of the cars' middle); lamps: sea side (lat -5.8) and land side (lat +5.8) alternate every 42 m")
lam = []
for hd in S.F["lamps"]["heads"]:
    hp = np.array(hd["head"][:2])
    rows = np.array(S.rows); d = np.linalg.norm(rows[:, 1:3] - hp, axis=1); i = int(d.argmin())
    pass
for lat in (-5.25, -3.5, 0.0, 3.5, 5.25):
    line = []
    for ds in range(-12, 100, 6):
        vals = []
        for dd in (-1.5, 0, 1.5):
            for dl in (-0.5, 0, 0.5):
                q = S.project(view, S.on_road(S.mid + ds + dd, lat + dl, 0.0))
                if q and 2 <= q[0] < W - 2 and 2 <= q[1] < H - 2:
                    vals.append(np.percentile(luma[int(q[1]) - 1:int(q[1]) + 2, int(q[0]) - 2:int(q[0]) + 3], 35))   # a low percentile keeps paint and glints out
        line.append(f"{np.median(vals):3.0f}" if vals else "  .")
    print(f"   lat {lat:+5.2f}: " + " ".join(line))
print("            ds: " + " ".join(f"{ds:3d}" for ds in range(-12, 100, 6)))
