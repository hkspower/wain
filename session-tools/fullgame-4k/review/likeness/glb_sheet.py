import json, struct, sys, io
from PIL import Image, ImageDraw
path, out = sys.argv[1], sys.argv[2]
want = [int(x) for x in sys.argv[3].split(",")]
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
        im = Image.open(io.BytesIO(fh.read(v["byteLength"]))).convert("RGB")
        size = im.size
        im.thumbnail((420, 300))
        tiles.append((i, size, im))
cols = 4
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 440, rows * 340), (40, 40, 48))
d = ImageDraw.Draw(sheet)
for n, (i, size, im) in enumerate(tiles):
    x, y = (n % cols) * 440 + 10, (n // cols) * 340 + 24
    sheet.paste(im, (x, y))
    d.text((x, y - 16), f"image {i}  {size[0]}x{size[1]}", fill=(255, 255, 255))
sheet.save(out)
print(out, sheet.size)
