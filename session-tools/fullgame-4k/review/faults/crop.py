"""crop.py <spot> <view> <x0> <y0> <x1> <y1> [scale] [name] [gamma]
fractions of width/height; writes review/faults/<spot>-<view>-<name>.png"""
import sys
from PIL import Image
import numpy as np
R = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
spot, view = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = map(float, sys.argv[3:7])
scale = float(sys.argv[7]) if len(sys.argv) > 7 else 4.0
name = sys.argv[8] if len(sys.argv) > 8 else "crop"
gamma = float(sys.argv[9]) if len(sys.argv) > 9 else 1.0
im = Image.open(f"{R}/prev6/{spot}/game-{view}.png").convert("RGB")
w, h = im.size
box = (int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))
c = im.crop(box)
if gamma != 1.0:
    a = np.asarray(c).astype(np.float32) / 255.0
    a = a ** (1.0 / gamma)
    c = Image.fromarray((a * 255).clip(0, 255).astype(np.uint8))
c = c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS)
out = f"{R}/review/faults/{spot}-{view}-{name}.png"
c.save(out)
print(out, c.size, "px box", box)
