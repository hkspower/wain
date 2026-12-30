import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/likeness")
from proj import *
from PIL import Image
spot, view = sys.argv[1], sys.argv[2]
S = Spot(spot)
im = np.asarray(Image.open(f"{ROOT}/prev6/{spot}/game-{view}.png").convert("RGB")).astype(np.float32)
H, W, _ = im.shape
luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
centre = S.on_road(S.mid, 0, 0)
print(f"{spot} {view}: camera at {np.round(S.camera(view)[0],1)}")
rows = []
for hd in S.F["lamps"]["heads"]:
    hp = np.array(hd["head"]); pool = np.array(hd["pool"])
    q = S.project(view, hp); pq = S.project(view, pool)
    if q is None: continue
    x, y, z = q
    if not (0 <= x < W and 0 <= y < H): continue
    lit = np.linalg.norm((hp - centre)[:2]) <= 330.0
    # the head's brightness in a 5x5 box
    x0, y0 = int(round(x)), int(round(y))
    box = im[max(0, y0 - 3):y0 + 4, max(0, x0 - 3):x0 + 4].max(axis=2)
    rows.append((z, hd["k"], x / W, y / H, lit, box.max(), pq))
rows.sort()
for z, k, fx, fy, lit, mx, pq in rows[:40]:
    s = ""
    if pq is not None:
        px, py, pz = pq
        if 0 <= px < W and 0 <= py < H:
            x0, y0 = int(px), int(py)
            b = luma[max(0, y0 - 2):y0 + 3, max(0, x0 - 4):x0 + 5]
            s = f"pool at x {px/W:.3f} y {py/H:.3f}  road luma there median {np.median(b):5.1f}"
        else:
            s = f"pool off frame ({px/W:.2f},{py/H:.2f})"
    print(f"  lamp k{k:3d} dist {z:6.1f} m  head at x {fx:.3f} y {fy:.3f}  {'LIT ' if lit else 'glow'} head max {mx:5.0f}  {s}")
