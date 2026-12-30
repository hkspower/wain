"""crop.py <spot> <view> <x0> <y0> <x1> <y1> <scale> <outname>  (pixel coords in the 960x540 preview)"""
import sys
from PIL import Image
BASE = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/prev6"
spot, view, x0, y0, x1, y1, scale, out = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7]), float(sys.argv[7]), sys.argv[8]
im = Image.open(f"{BASE}/{spot}/game-{view}.png").convert("RGB").crop((x0, y0, x1, y1))
im = im.resize((int(im.size[0] * scale), int(im.size[1] * scale)), Image.LANCZOS)
im.save(out)
print(out, im.size)
