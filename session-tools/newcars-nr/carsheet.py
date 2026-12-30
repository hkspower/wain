"""Labelled sheet of the nine cars: carsheet.py <folder> <out.jpg> <tile width> "<title>" """
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
N = os.path.dirname(os.path.abspath(__file__)); src, out, w, title = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
names = {r["id"]: r["name"] for r in json.load(open(f"{N}/cars.json"))}; names["truck"] = "Steel truck (your model, not in the game yet)"
ids = ["zeta-300-gtr", "zeta-300", "kaiju-r", "sahara-v12", "falcon-720", "hawally-2t", "sharq-hatch", "jahra-pickup", "truck"]
h = w * 9 // 16; g = 10; cap = max(34, w // 22); top = max(60, w // 12)
f = lambda n: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", n)
s = Image.new("RGB", (3 * w + 4 * g, top + 3 * (h + cap) + 2 * g), (12, 13, 16)); d = ImageDraw.Draw(s)
d.text((g + 4, top // 4), title, fill=(240, 240, 240), font=f(top // 2))
for i, c in enumerate(ids):
    x, y = g + (i % 3) * (w + g), top + (i // 3) * (h + cap)
    p = f"{src}/{c}-hero.png"
    if os.path.exists(p):
        s.paste(Image.open(p).convert("RGB").resize((w, h), Image.LANCZOS), (x, y))
    d.text((x + 6, y + h + 5), names.get(c, c), fill=(210, 212, 218), font=f(int(cap * 0.58)))
s.save(out, quality=92); print(out, s.size, round(os.path.getsize(out) / 1e6, 2), "MB")
