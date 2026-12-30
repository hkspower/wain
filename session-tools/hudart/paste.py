from PIL import Image, ImageFilter, ImageDraw; S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; im=Image.open(S+"minimap/final/full-map.png").convert("RGB"); W,H=im.size
for i,(x0,y0,x1,y1) in enumerate(((.13,.37,.25,.68),(.85,.35,.95,.56)),1):
    p=Image.open(S+f"minimap/patch{i}.png").convert("RGB"); m=Image.new("L",im.size,0); b=[int(x0*W)+22,int(y0*H)+22,int(x1*W)-22,int(y1*H)-22]; ImageDraw.Draw(m).rectangle(b,fill=255); m=m.filter(ImageFilter.GaussianBlur(7)); im.paste(p,(0,0),m)
im.save(S+"minimap/final/full-map-2.png"); im.save(S+"minimap/final/full-map-2.jpg",quality=94,subsampling=0)
a=im.crop((300,500,680,1010)); c=im.crop((2140,470,2480,840)).resize((469,510)); s=Image.new("RGB",(860,510)); s.paste(a,(0,0)); s.paste(c,(390,0)); s.save(S+"hudart/c-patch.jpg",quality=93)
