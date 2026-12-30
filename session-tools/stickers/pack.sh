#!/bin/bash
# pack.sh <cut-out picture>: car.webp, the zip and the page
cd "$(dirname "$0")"; python3.13 - "$1" <<'PY'
import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert("RGBA"); a=im.getchannel("A").point(lambda v: 255 if v>10 else 0); x0,y0,x1,y1=a.getbbox(); 
import numpy as np
A=np.asarray(im)[...,3]; ys=np.where((A>200).sum(1)>3)[0]; xs=np.where((A>200).sum(0)>3)[0]; m=int(im.width*.03)
box=(max(0,xs[0]-m),max(0,ys[0]-m//2),min(im.width,xs[-1]+m),min(im.height,ys[-1]+m)); im=im.crop(box)
B=np.asarray(im).astype(np.float32).copy(); h,w=B.shape[:2]; f=int(w*.05); r=np.ones(w,np.float32); r[:f]=np.linspace(0,1,f); r[-f:]=np.linspace(1,0,f); q=np.ones(h,np.float32); g=int(h*.05); q[-g:]=np.linspace(1,0,g)
soft=(r[None,:]*q[:,None]); keep=B[...,3]>200; B[...,3]=np.where(keep,B[...,3],B[...,3]*soft); im=Image.fromarray(B.clip(0,255).astype(np.uint8),"RGBA")
im.save("pack/car.webp",quality=88,method=6); print("car.webp",im.size)
PY
rm -f pack/night-racers-stickers.zip; (cd pack && zip -q -9 -r night-racers-stickers.zip READ-ME.txt stickers.json svg png print game); python3.13 - <<'PY'
import json,os,shutil
S=json.load(open('pack/stickers.json')); A={}
for i in S: A.setdefault(i['sheet'],{})[i['id']]=open(f"pack/svg/{i['sheet']}/{i['id']}.svg").read().strip()
os.makedirs('site/art',exist_ok=True)
for k,v in A.items(): json.dump(v,open(f'site/art/{k}.json','w'),ensure_ascii=False,separators=(',',':'))
shutil.copy('pack/svg/stripes/stripe-sadu.svg','site/sadu.svg'); shutil.move('pack/car.webp','site/car.webp'); shutil.move('pack/night-racers-stickers.zip','site/night-racers-stickers.zip')
PY
python3.13 build.py page
