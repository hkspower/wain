import sys, os
from PIL import Image
d,out=sys.argv[1],sys.argv[2]; vs=["hero","side","front","rear","top"]; s=Image.new("RGB",(640*3+16,360*2+8),(60,60,64))
for i,v in enumerate(vs):
    p=f"{d}/clay-{v}.png"
    if os.path.exists(p): s.paste(Image.open(p).convert("RGB"),((i%3)*648,(i//3)*368))
s.save(out)
