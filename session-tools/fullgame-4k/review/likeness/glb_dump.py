"""glb_dump.py <glb> <out.png> <indices> [flip]  -> stacked, vertically flipped back to reading order"""
import json, struct, sys, io
from PIL import Image, ImageDraw, ImageOps
path, out = sys.argv[1], sys.argv[2]
want = [int(x) for x in sys.argv[3].split(",")]
maxw = int(sys.argv[4]) if len(sys.argv) > 4 else 900
with open(path, "rb") as fh:
    fh.read(12)
    clen, ctype = struct.unpack("<II", fh.read(8))
    js = json.loads(fh.read(clen))
    blen, btype = struct.unpack("<II", fh.read(8))
    start = fh.tell()
    tiles = []
    for i in want:
        v = js["bufferViews"][js["images"][i]["bufferView"]]
        fh.seek(start + v.get("byteOffset", 0))
        im = ImageOps.flip(Image.open(io.BytesIO(fh.read(v["byteLength"]))).convert("RGB"))
        if im.width > maxw:
            im = im.resize((maxw, int(im.height * maxw / im.width)), Image.LANCZOS)
        tiles.append((i, im))
H = sum(t.height + 22 for _, t in tiles)
W = max(t.width for _, t in tiles)
sheet = Image.new("RGB", (W, H), (40, 40, 48))
d = ImageDraw.Draw(sheet); y = 0
for i, im in tiles:
    d.text((4, y + 4), f"image {i} (flipped back to reading order)", fill=(255, 255, 255))
    sheet.paste(im, (0, y + 22)); y += im.height + 22
sheet.save(out); print(out, sheet.size)
