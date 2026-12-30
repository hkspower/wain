"""The clean sheet of all fourteen, readable on a phone, and the zip."""
import json, os, zipfile, subprocess; S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; import sys; sys.path.insert(0,S+"stickers")
from kit import text, union, path
import re
info=json.load(open("info.json")); W,H=1500,2000; b='<rect width="1500" height="2000" fill="#0b0e13"/><defs><radialGradient id="bga"><stop offset="0" stop-color="#f5a524" stop-opacity=".13"/><stop offset="1" stop-color="#f5a524" stop-opacity="0"/></radialGradient><radialGradient id="bgc"><stop offset="0" stop-color="#19c4ff" stop-opacity=".12"/><stop offset="1" stop-color="#19c4ff" stop-opacity="0"/></radialGradient></defs><circle cx="60" cy="0" r="1000" fill="url(#bga)"/><circle cx="1500" cy="1950" r="1050" fill="url(#bgc)"/>'
b+=path(text("NIGHT RACERS GAUGES","barlowi",84,60,122,"start")[0],"#fff")+path(text("عدادات متسابقي الليل","cairo",60,1440,120,"end")[0],"#f5a524")
def put(fn,x,y,s):
    t=open(f"set/{fn}.svg").read(); k='g'+fn[:2]; t=re.sub(r'id="(\w+)"',rf'id="\1{k}"',t); t=re.sub(r'url\(#(\w+)\)',rf'url(#\1{k})',t); return t.replace("<svg ",f'<svg x="{x}" y="{y}" width="{s}" height="{s}" ',1)
b+=put(info[0]["file"],30,170,700); order=info[1:]
tag=lambda f: ("LIVE IN THE HUD","#3ef07a") if f and f[0]!="~" else ("IN THE ENGINE, NOT ON SCREEN YET","#ffc233") if f else ("NEW DESIGN","#8fb4d8")
def cap(x,y,f,size=21): t,c=tag(f); return f'<circle cx="{x-5}" cy="{y-6}" r="0" fill="{c}"/>'+path(text(t,"barlow",size,x,y,"middle",.8)[0],c)
b+=cap(380,892,info[0]["fed"],26)
cells=[(760,200),(1125,200),(760,545),(1125,545)]+[(30+c*367,930+r*350) for r in range(3) for c in range(4)][:9]
cells=cells[:4]+[(30+c*367,930+r*352) for r,c in ((0,0),(0,1),(0,2),(0,3),(1,0),(1,1),(1,2),(1,3),(2,0))]
for g,(x,y) in zip(order,cells): b+=put(g["file"],x,y,318)+cap(x+159,y+336,g["fed"],19 if len(tag(g["fed"])[0])<20 else 16.5)
y0=1712
for i,(t,c) in enumerate((("LIVE IN THE HUD","#3ef07a"),("IN THE ENGINE, NOT ON SCREEN YET","#ffc233"),("NEW DESIGN","#8fb4d8"))):
    d={"LIVE IN THE HUD":"The game already sends this number to the screen.","IN THE ENGINE, NOT ON SCREEN YET":"The game works it out while you drive. It only needs a dial.","NEW DESIGN":"A picture for now: the game does not simulate it."}[t]
    b+=f'<rect x="440" y="{y0-22+i*84}" width="10" height="62" fill="{c}"/>'+path(text(t,"barlow",30,470,y0+4+i*84,"start",.6)[0],c)+path(text(d,"barlow",27,470,y0+36+i*84,"start",.2)[0],"#c9d2de")
open("sheet.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">{b}</svg>'); json.dump([dict(svg=S+"gauges/sheet.svg",png=S+"gauges/sheet.png",w=W,h=H,bg="#0b0e13")],open("sheet.json","w"))
subprocess.run(["node",S+"stickers/shoot.mjs","sheet.json"],check=True)
from PIL import Image; Image.open("sheet.png").convert("RGB").save("sheet.jpg",quality=93,subsampling=0)
read="Night Racers gauges: 14 dials, each as SVG (letters are shapes) and as a transparent PNG 1024 px.\n\n"+"\n".join(f"{g['file']:<14}{g['name']:<18}"+(f"live in the HUD now: {g['fed']}" if g['fed'] and g['fed'][0]!='~' else f"in the engine ({g['fed'][1:]}), not sent to the HUD yet" if g['fed'] else "new design, the game does not simulate it") for g in info)+"\n"
with zipfile.ZipFile("night-racers-gauges.zip","w",zipfile.ZIP_DEFLATED) as z:
    z.writestr("READ-ME.txt",read); z.write("sheet.jpg","sheet.jpg")
    for g in info:
        for e in ("svg","png"): z.write(f"set/{g['file']}.{e}",f"{e}/{g['file']}.{e}")
print(read,os.path.getsize("night-racers-gauges.zip"))
