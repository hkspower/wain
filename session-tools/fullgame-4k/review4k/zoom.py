"""python3.13 zoom.py name x0 y0 x1 y1 scale [gamma]  -> name.png (crop of the 4K frame, enlarged with NEAREST or LANCZOS)"""
import sys
from PIL import Image
import numpy as np
SRC = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/4k-first/game-rear.png"
def main():
    im = Image.open(SRC).convert("RGB")
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        name, x0, y0, x1, y1, sc = args[i], int(args[i+1]), int(args[i+2]), int(args[i+3]), int(args[i+4]), float(args[i+5])
        g = float(args[i+6]); i += 7
        c = im.crop((x0, y0, x1, y1))
        if g != 1.0:
            a = np.asarray(c).astype(np.float32) / 255.0
            a = np.clip(a ** (1.0 / g), 0, 1)
            c = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
        w, h = c.size
        c = c.resize((round(w * sc), round(h * sc)), Image.NEAREST if sc >= 3 else Image.LANCZOS)
        c.save(name + ".png")
        print(name, c.size)
main()
