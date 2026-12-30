import sys,glob,os
from PIL import Image,ImageDraw
d,out,cols=sys.argv[1],sys.argv[2],int(sys.argv[3]); ids=sys.argv[4].split(",") if len(sys.argv)>4 else [os.path.basename(p)[:-4] for p in sorted(glob.glob(d+"/*.png"),key=os.path.getmtime)]
ids=[i for i in ids if os.path.exists(f"{d}/{i}.png")]; w,h=(int(sys.argv[5]),int(sys.argv[5])*5//8) if len(sys.argv)>5 else (400,250); s=Image.new("RGB",(cols*(w+6),-(-len(ids)//cols)*(h+20)),(60,60,66)); g=ImageDraw.Draw(s)
for k,i in enumerate(ids): x,y=(k%cols)*(w+6),(k//cols)*(h+20); s.paste(Image.open(f"{d}/{i}.png").convert("RGB").resize((w,h)),(x,y)); g.text((x+4,y+h+3),i,fill=(255,255,255))
s.save(out,quality=88)
