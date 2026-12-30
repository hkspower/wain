"""crop.py <src> <x0> <y0> <x1> <y1> <scale> <out>   (fractions of width/height)"""
import sys
from PIL import Image
src, x0, y0, x1, y1, scale, out = sys.argv[1], *map(float, sys.argv[2:7]), sys.argv[7]
im = Image.open(src).convert("RGB")
w, h = im.size
box = (int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))
c = im.crop(box)
c = c.resize((max(1, int(c.width * scale)), max(1, int(c.height * scale))), Image.LANCZOS if scale < 1 else Image.BICUBIC)
c.save(out)
print(out, c.size, "from box", box)
