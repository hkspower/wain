import numpy as np
from PIL import Image, ImageDraw
A = Image.open("../4k-first/game-rear.png").convert("RGB")
G = Image.open("/home/user/wain/press/ik/4k/brake.jpg").convert("RGB")
P = Image.open("../prev12/game-rear.png").convert("RGB")
def crop(img, box, z, s=1):
    x0, y0, x1, y1 = [int(v / s) for v in box]
    c = img.crop((x0, y0, x1, y1))
    return c.resize((int((x1 - x0) * z * s), int((y1 - y0) * z * s)), Image.NEAREST)
tiles = [
    ("render 4K stars x380-620 y90-190 (4x)", crop(A, (380, 90, 620, 190), 4)),
    ("preview same place (shown at same size)", crop(P, (380, 90, 620, 190), 4, 4)),
    ("GAME still sky x380-620 y90-190 (4x)", crop(G, (380, 90, 620, 190), 4)),
    ("GAME still sky x1700-1940 y60-160 (4x)", crop(G, (1700, 60, 1940, 160), 4)),
    ("render palm x1500-1580 y395-465 (6x)", crop(A, (1500, 395, 1580, 465), 6)),
    ("render palm x1860-1940 y450-600 (4x)", crop(A, (1860, 450, 1940, 600), 4)),
    ("render signal L x2565-2625 y660-720 (8x)", crop(A, (2565, 660, 2625, 720), 8)),
    ("render signal R x3130-3190 y645-705 (8x)", crop(A, (3130, 645, 3190, 705), 8)),
    ("render BD wing x470-1110 y900-965 (1.5x)", crop(A, (470, 900, 1110, 965), 1.5)),
    ("preview BD wing (same size)", crop(P, (470, 900, 1110, 965), 1.5, 4)),
    ("render lamp head x2240-2460 y100-220 (4x)", crop(A, (2240, 100, 2460, 220), 4)),
    ("preview lamp head (same size)", crop(P, (2240, 100, 2460, 220), 4, 4)),
]
W = 1960; pad = 6; x = y = pad; rowh = 0
sheet = Image.new("RGB", (W, 2400), (60, 60, 60)); d = ImageDraw.Draw(sheet)
for name, t in tiles:
    if x + t.width + pad > W:
        x = pad; y += rowh + pad; rowh = 0
    d.text((x, y), name, fill=(255, 255, 0)); sheet.paste(t, (x, y + 12))
    x += t.width + pad; rowh = max(rowh, t.height + 12)
sheet = sheet.crop((0, 0, W, y + rowh + pad))
sheet.save("sheet1.png"); print(sheet.size)
