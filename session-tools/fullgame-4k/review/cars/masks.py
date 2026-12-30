"""Per-part masks of the two cars in a view (ids drawn with the same projection), for measuring the renders."""
import numpy as np
from PIL import Image, ImageDraw
from proj import Scene, VIEWS
PARTS = ["paint", "tire", "glass", "rim", "headlamp", "taillamp", "indicator", "plate", "reverse", "decal", "accent", "chrome", "carbon", "other"]


def part_of(mat):
    for i, p in enumerate(PARTS[:-1]):
        if mat.startswith(p):
            return i
    return len(PARTS) - 1


def id_image(s, cam, aim, lens, W=960, H=540, scale=2):
    """Returns an int array HxW: 0 nothing, 100+part for the Black Demon, 200+part for the GTR, 1 for street geometry above the ground."""
    W2, H2 = W * scale, H * scale
    loc, f, right, up = s.basis(cam, aim)
    k = lens / 36.0 * W2
    im = Image.new("I", (W2, H2), 0)
    dr = ImageDraw.Draw(im)
    Ts, Is = [s.T[~s.flat]], [np.full(int((~s.flat).sum()), 1, dtype=np.int32)]
    for c in s.cars:
        pid = np.array([part_of(m) for m in c["mats"]], dtype=np.int32)[c["mi"]]
        Ts.append(c["w"]); Is.append((100 if c["id"] == "black-demon" else 200) + pid)
    T = np.concatenate(Ts); I = np.concatenate(Is)
    v = T - loc
    zc = v @ f; xc = v @ right; yc = v @ up
    ok = (zc > 0.3).all(axis=1)
    x = W2 / 2 + xc[ok] / zc[ok] * k; y = H2 / 2 - yc[ok] / zc[ok] * k
    vis = (x.max(1) > 0) & (x.min(1) < W2) & (y.max(1) > 0) & (y.min(1) < H2)
    x, y = x[vis], y[vis]; ids = I[ok][vis]; depth = zc[ok][vis].max(1)
    order = np.argsort(-depth)
    for j in order:
        dr.polygon([(x[j, 0], y[j, 0]), (x[j, 1], y[j, 1]), (x[j, 2], y[j, 2])], fill=int(ids[j]))
    a = np.asarray(im)
    return a[::scale, ::scale] if scale > 1 else a


if __name__ == "__main__":
    import sys
    spot, at = sys.argv[1], float(sys.argv[2])
    s = Scene(spot, at)
    for v, (cam, aim, lens) in VIEWS.items():
        ids = id_image(s, cam, aim, lens)
        np.save(f"ids-{spot}-{v}.npy", ids.astype(np.int16))
        print(spot, v, "demon px", int(((ids >= 100) & (ids < 200)).sum()), "gtr px", int((ids >= 200).sum()))
