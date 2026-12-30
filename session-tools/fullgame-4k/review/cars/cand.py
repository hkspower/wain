"""cand.py <spot> <at> <out.png> name=camx,camy,camz,aimx,aimy,aimz,lens ...  -> a sheet of flat projections"""
import sys
from PIL import Image, ImageDraw
from proj import Scene
spot, at, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
s = Scene(spot, at)
items = []
for a in sys.argv[4:]:
    name, vals = a.split("=")
    v = [float(x) for x in vals.split(",")]
    items.append((name, tuple(v[0:3]), tuple(v[3:6]), v[6]))
cols = 2 if len(items) > 1 else 1
rows = (len(items) + cols - 1) // cols
W, H = 960, 540
sheet = Image.new("RGB", (cols * W + (cols + 1) * 6, rows * (H + 26) + 6), (10, 10, 12))
d = ImageDraw.Draw(sheet)
for i, (name, cam, aim, lens) in enumerate(items):
    im = s.draw(cam, aim, lens)
    # thirds
    dd = ImageDraw.Draw(im)
    for f in (1 / 3, 2 / 3):
        dd.line([(W * f, 0), (W * f, H)], fill=(60, 60, 70)); dd.line([(0, H * f), (W, H * f)], fill=(60, 60, 70))
    x = 6 + (i % cols) * (W + 6); y = 6 + (i // cols) * (H + 26)
    sheet.paste(im, (x, y)); d.text((x + 4, y + H + 6), f"{name}: cam {cam} aim {aim} {lens:g} mm", fill=(230, 230, 235))
sheet.save(out); print(out, sheet.size)
