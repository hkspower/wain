import sys, json, numpy as np
from PIL import Image
sys.path.insert(0, '.')
from blobs import comps
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
def load(p): return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
A = load("../4k-first/game-rear.png"); P = load("../prev12/game-rear.png"); G = load("/home/user/wain/press/ik/4k/brake.jpg")
def stat(img, s, box, label, only_white=False):
    x0, x1, y0, y1 = box
    r = img[int(y0 / s):int(np.ceil(y1 / s)), int(x0 / s):int(np.ceil(x1 / s))].reshape(-1, 3)
    w = r[r.min(axis=1) >= 200] if only_white else r
    if not len(w): print(f"  {label:<60} nothing"); return
    t = w.max(axis=1)
    print(f"  {label:<60} px4k {len(w)*s*s:6d}  mean rgb {w.mean(axis=0).round(0).astype(int).tolist()}  top-channel p50 {np.percentile(t,50):.0f} p90 {np.percentile(t,90):.0f} max {t.max():.0f}  at 235+ {int((w.min(axis=1)>=235).sum()*s*s)} px4k  at 250+ {int((t>=250).sum()*s*s)}")
print("WHITE (all channels 200+) parts, 4K vs final-state preview")
for name, box in {"BD wing streak x 495-1085 y 920-948": (495, 1085, 920, 948), "Zeta right flank x 2545-2735 y 1050-1310": (2545, 2735, 1050, 1310), "Zeta roof corner x 2055-2155 y 1025-1115": (2055, 2155, 1025, 1115),
                  "Zeta end plate x 2655-2685 y 955-1080": (2655, 2685, 955, 1080), "BD edge above lamps x 440-690 y 1134-1150": (440, 690, 1134, 1150), "Zeta left fender edge x 1890-1935 y 1183-1240": (1890, 1935, 1183, 1240),
                  "BD plate x 598-808 y 1324-1387": (598, 808, 1324, 1387), "BD reversing lamps x 425-935 y 1245-1295": (425, 935, 1245, 1295)}.items():
    stat(A, 1, box, "4K   " + name, True); stat(P, 4, box, "prev " + name, True)
print("ROAD PAINT and other bright lit surfaces (4K): top-channel levels")
for name, box in {"lane line foreground right x 2960-3070 y 1640-2060": (2960, 3070, 1640, 2060), "lane line foreground left x 560-1380 y 1540-1850 (white px only)": (560, 1380, 1540, 1850), "right building lit window x 3735-3830 y 665-735": (3735, 3830, 665, 735),
                  "tower on the horizon x 684-708 y 775-850": (684, 708, 775, 850), "blue sign x 2885-2965 y 872-905": (2885, 2965, 872, 905), "flyover yellow band x 2760-3250 y 843-850": (2760, 3250, 843, 850)}.items():
    stat(A, 1, box, name, "white px only" in name)
print("SKY colour: render vs game still (median rgb)")
for nm, img, bx in (("render top-left", A, (100, 1000, 40, 300)), ("render mid-height", A, (100, 1000, 500, 600)), ("render above horizon", A, (100, 600, 800, 850)), ("game top", G, (1400, 2000, 20, 200)), ("game mid", G, (2500, 3000, 150, 300)), ("game above horizon L", G, (300, 700, 700, 760))):
    r = img[bx[2]:bx[3], bx[0]:bx[1]].reshape(-1, 3); m = np.median(r, axis=0)
    print(f"  {nm:<22} rgb {m.round(0).astype(int).tolist()}  chroma {m.max()-m.min():.0f}")
# isolated bright specks (possible fireflies): 250+ blobs of at most 12 px whose surroundings are dark
top = A.max(axis=2); L = A @ LW; h, w = L.shape
cs = [c for c in comps(top >= 250) if len(c) <= 12]
out = []
for c in cs:
    y, x = c.mean(axis=0).astype(int)
    y0, y1, x0, x1 = max(0, y - 14), min(h, y + 15), max(0, x - 14), min(w, x + 15)
    ring = L[y0:y1, x0:x1].copy(); ring[max(0, y - 6 - y0):y + 7 - y0, max(0, x - 6 - x0):x + 7 - x0] = np.nan
    out.append((x, y, len(c), float(np.nanmedian(ring)), A[c[:, 0], c[:, 1]].mean(axis=0).round(0).astype(int).tolist()))
print(f"SMALL 250+ SPECKS (<= 12 px): {len(out)}; by area of the frame:")
zones = {"sky/top y<700": lambda x, y: y < 700, "junction band y 700-1000": lambda x, y: 700 <= y < 1000, "cars+road y>=1000": lambda x, y: y >= 1000}
for zn, f in zones.items():
    z = [o for o in out if f(o[0], o[1])]
    print(f"  {zn}: {len(z)}" + ("" if zn.startswith("junction") else "  " + "; ".join(f"({o[0]},{o[1]}) {o[2]}px ring {o[3]:.0f} rgb {o[4]}" for o in z[:40])))
# also 235+ single specks on the road far from cars (fireflies would be anywhere): any pixel >= 200 on the plain road regions
for name, (x0, x1, y0, y1) in {"plain road bottom x 0-3840 y 1990-2160": (0, 3840, 1990, 2160)}.items():
    reg = top[y0:y1, x0:x1]; Lr = L[y0:y1, x0:x1]
    print(f"  {name}: px at 150+ {(reg >= 150).sum()} ; max {reg.max():.0f}; p99.9 luma {np.percentile(Lr, 99.9):.0f}")
