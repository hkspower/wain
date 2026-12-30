import sys, colorsys, numpy as np
from PIL import Image
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
def load(p): return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
A = load("../4k-first/game-rear.png"); P = load("../prev12/game-rear.png")
def hue(rgb):
    h, s, v = colorsys.rgb_to_hsv(*(np.asarray(rgb) / 255.0)); return h * 360, s * 100
print("TAIL LAMPS: pixels in each lamp box with the top channel 200+ (the lit lens)")
boxes = {"BD lamp 1 (outer left)": (425, 498, 1174, 1244), "BD lamp 2": (528, 602, 1176, 1247), "BD lamp 3": (784, 861, 1182, 1255), "BD lamp 4 (outer right)": (895, 974, 1185, 1259),
         "BD stop bar on body": (730, 930, 1117, 1150), "BD wing bar red part": (495, 720, 923, 945), "BD wing bar right part": (720, 1082, 923, 945),
         "Zeta lamp inner left": (2026, 2080, 1160, 1225), "Zeta lamp outer left": (1955, 2017, 1146, 1222), "Zeta lamp inner right": (2401, 2456, 1169, 1233), "Zeta lamp outer right": (2468, 2548, 1156, 1235),
         "signal red left (junction)": (2585, 2605, 675, 700), "signal red right (junction)": (3147, 3171, 661, 689)}
for name, (x0, x1, y0, y1) in boxes.items():
    for img, s, lab in ((A, 1, "4K"), (P, 4, "prev")):
        r = img[int(y0 / s):int(np.ceil(y1 / s)), int(x0 / s):int(np.ceil(x1 / s))].reshape(-1, 3)
        lit = r[r.max(axis=1) >= 200]
        if not len(lit): print(f"  {name:<28} {lab:<5} nothing at 200+"); continue
        m = lit.mean(axis=0); h, sat = hue(m)
        white = (lit.min(axis=1) >= 200).mean(); orange = ((lit[:, 0] >= 250) & (lit[:, 1] >= 128)).mean(); clipR = (lit[:, 0] >= 254).mean()
        print(f"  {name:<28} {lab:<5} lit px {len(lit)*s*s:6d}  mean rgb {m.round(0).astype(int).tolist()}  hue {h:5.1f} sat {sat:4.0f}%  R at 254+ {100*clipR:3.0f}%  G over 128 with R clipped (orange/pink) {100*orange:3.0f}%  all channels 200+ (white) {100*white:3.0f}%  max G {int(lit[:,1].max())} max B {int(lit[:,2].max())}")
print("\nRED ON THE ROAD: R minus B on the tarmac (the dry road is blue-grey, R-B about -5)")
def redmap(img, s, lab):
    R = img[..., 0] - img[..., 2]
    L = img @ LW
    for name, (x0, x1, y0, y1) in {"behind BD (x 250-1150, y 1500-1700)": (250, 1150, 1500, 1700), "behind Zeta (x 1850-2650, y 1480-1640)": (1850, 2650, 1480, 1640),
                                    "road between, far from lamps (x 1300-1750, y 1750-1950)": (1300, 1750, 1750, 1950), "road right (x 3000-3600, y 1500-1700)": (3000, 3600, 1500, 1700)}.items():
        r = img[int(y0 / s):int(y1 / s), int(x0 / s):int(x1 / s)].reshape(-1, 3)
        d = r[:, 0] - r[:, 2]
        print(f"  {lab:<5} {name:<58} median rgb {np.median(r, axis=0).round(0).astype(int).tolist()}  R-B median {np.median(d):+5.1f} p90 {np.percentile(d, 90):+5.1f}  share with R-B > +6: {100*(d > 6).mean():4.1f}%")
    # extent of the red throw in the lower 45% of the frame, road only (dark pixels)
    h, w = L.shape
    low = np.zeros_like(L, bool); low[int(0.60 * h):] = True
    red = low & (R > 6) & (L < 110)
    ys, xs = np.nonzero(red)
    print(f"  {lab:<5} red-lit tarmac (R-B > 6, luma < 110, below y {int(0.60*h*s)}): {100*red.sum()/(h*w):.2f}% of the frame; x {int(xs.min()*s)}-{int(xs.max()*s)}, y {int(ys.min()*s)}-{int(ys.max()*s)}")
redmap(A, 1, "4K"); redmap(P, 4, "prev")
print("\nROAD LIGHT MAP (4K): median luma in 160x90 blocks, rows y 1080-2160; pools are the high cells")
L = A @ LW
for by in range(12, 24):
    print("   y%4d " % (by * 90) + " ".join("%3d" % np.median(L[by * 90:(by + 1) * 90, bx * 160:(bx + 1) * 160]) for bx in range(24)))
print("          " + " ".join("%3d" % (bx * 160 // 10) for bx in range(24)) + "   (x/10)")
