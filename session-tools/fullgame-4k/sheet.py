"""A labelled contact sheet.  python3.13 sheet.py out.png cols title name=path [name=path ...]"""
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, title = sys.argv[1], int(sys.argv[2]), sys.argv[3]
items = [a.split("=", 1) for a in sys.argv[4:]]
def font(sz):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        try: return ImageFont.truetype(p, sz)
        except OSError: pass
    return ImageFont.load_default()
W = 960; H = 540; pad = 14; lab = 40; head = 64
rows = (len(items) + cols - 1) // cols
sheet = Image.new("RGB", (cols * W + (cols + 1) * pad, head + rows * (H + lab + pad) + pad), (14, 15, 18))
d = ImageDraw.Draw(sheet)
d.text((pad, 16), title, fill=(236, 236, 240), font=font(30))
for i, (name, path) in enumerate(items):
    im = Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS)
    x = pad + (i % cols) * (W + pad); y = head + (i // cols) * (H + lab + pad)
    sheet.paste(im, (x, y))
    d.text((x + 2, y + H + 6), name, fill=(200, 204, 212), font=font(22))
sheet.save(out)
print(out, sheet.size)
