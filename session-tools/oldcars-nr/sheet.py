"""Labelled sheet of the eight old-shape cars: sheet.py <folder> <out.jpg> <tile width> "<title>" """
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
O = os.path.dirname(os.path.abspath(__file__)); src, out, w, title = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
names = {r["id"]: r["name"] for r in json.load(open(f"{O}/cars.json"))}
ids = ["gulf-coupe-rs", "anniversary-30", "efreet-rx", "storm-s8", "wain-special", "deera-sedan", "salmiya-turbo", "efreet-rx-kai"]
h = w * 9 // 16; g = 10; cap = max(38, w // 20); top = max(64, w // 11); f = lambda n: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", n)
s = Image.new("RGB", (2 * w + 3 * g, top + 4 * (h + cap) + g), (12, 13, 16)); d = ImageDraw.Draw(s); d.text((g + 4, top // 4), title, fill=(240, 240, 240), font=f(top // 2))
for i, c in enumerate(ids):
    x, y = g + (i % 2) * (w + g), top + (i // 2) * (h + cap); p = f"{src}/{c}-hero.png"
    if os.path.exists(p): s.paste(Image.open(p).convert("RGB").resize((w, h), Image.LANCZOS), (x, y))
    d.text((x + 6, y + h + 6), names.get(c, c), fill=(210, 212, 218), font=f(int(cap * 0.56)))
s.save(out, quality=92); print(out, s.size, round(os.path.getsize(out) / 1e6, 2), "MB")
