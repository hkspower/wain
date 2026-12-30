import json, sys
from PIL import Image, ImageDraw, ImageFont
S = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad"
widths = json.load(open(f"{S}/widths.json"))
cars = json.load(open("/home/user/wain/press/renders/cars.json"))
names = {c["id"]: c["name"] for c in cars}
ids = [c["id"] for c in cars]
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34) if __import__("os").path.exists("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf") else ImageFont.load_default()
tiles = []
for cid in ids:
    im = Image.open(f"{S}/rearw/all/{cid}-rearflat.png").convert("RGB")
    d = ImageDraw.Draw(im)
    label = f"{names[cid]}   overall width {widths[cid]:.2f} m"
    d.rectangle([0, 0, im.width, 52], fill=(11, 11, 13))
    d.text((14, 8), label, fill=(255, 255, 255), font=font)
    tiles.append(im)
cols = 3
w, h = tiles[0].size
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new("RGB", (cols * w, rows * h), (11, 11, 13))
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * w, (i // cols) * h))
sheet.save(f"{S}/rearw/rear-width-sheet.png")
sheet.convert("RGB").save(f"{S}/rearw/rear-width-sheet.jpg", quality=88)
print("sheet", sheet.size)
