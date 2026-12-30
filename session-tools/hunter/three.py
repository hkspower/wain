import os, sys
from PIL import Image, ImageDraw, ImageFont
d, out, title = sys.argv[1], sys.argv[2], sys.argv[3]
f = lambda n: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", n)
W = 1932; s = Image.new("RGB", (W, 80 + 1087 + 10 + 540 + 46), (12, 13, 16)); g = ImageDraw.Draw(s)
g.text((14, 20), title, fill=(240, 240, 240), font=f(36))
def put(v, box):
    p = f"{d}/demon-hunter-{v}.png"
    if os.path.exists(p): s.paste(Image.open(p).convert("RGB").resize((box[2], box[3]), Image.LANCZOS), box[:2])
put("hero", (0, 80, 1932, 1087)); put("rear", (0, 1177, 961, 540)); put("side", (971, 1177, 961, 540))
g.text((10, 1723), "from behind", fill=(200, 202, 208), font=f(22)); g.text((981, 1723), "side", fill=(200, 202, 208), font=f(22))
s.save(out, quality=93); print(out, s.size)
