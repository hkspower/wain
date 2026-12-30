"""A finished 4K frame, cut up for looking at: python3.13 crops4k.py <picture.png> <outdir> [regions.json]

Writes into <outdir>: overview.jpg (the whole frame at 1920 wide), nine tiles at 100%
(tile-r<row>c<col>.png, 1280x720 each, rows top to bottom, columns left to right), and, when
a regions file is given, one 100% crop per car with some road and sky round it.
"""
import json, os, sys
from PIL import Image

def main(pic, out, regions=None):
    os.makedirs(out, exist_ok=True)
    im = Image.open(pic).convert("RGB"); w, h = im.size
    im.resize((1920, round(1920 * h / w)), Image.LANCZOS).save(f"{out}/overview.jpg", quality=92)
    tw, th = w // 3, h // 3
    for r in range(3):
        for c in range(3):
            im.crop((c * tw, r * th, (c + 1) * tw, (r + 1) * th)).save(f"{out}/tile-r{r}c{c}.png")
    made = ["overview.jpg"] + [f"tile-r{r}c{c}.png" for r in range(3) for c in range(3)]
    if regions and os.path.exists(regions):
        for cid, reg in json.load(open(regions))["cars"].items():
            if not reg.get("car"):
                continue
            x0, x1, y0, y1 = reg["car"]; px, py = 0.25 * (x1 - x0), 0.3 * (y1 - y0)
            box = (max(0, int((x0 - px) * w)), max(0, int((y0 - py) * h)), min(w, int((x1 + px) * w)), min(h, int((y1 + py) * h)))
            crop = im.crop(box)
            if crop.width > 1800:   # keep a car crop readable in one look
                crop = crop.resize((1800, round(1800 * crop.height / crop.width)), Image.LANCZOS)
            crop.save(f"{out}/car-{cid}.png"); made.append(f"car-{cid}.png")
    print(f"{pic.split('/')[-1]}: {w}x{h} -> {out}: " + ", ".join(made))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
