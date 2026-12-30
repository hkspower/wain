import sys; sys.path.insert(0,"/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers")
from kit import *; import json
P="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/minimap/"; m=json.load(open(P+"map.json")); N=4096; b=""
for k in m["markers"]: print(k["kind"],k["name"],k["arabic"],round(k["x"],3),round(k["y"],3))
for k in m["markers"]:
    if k["kind"] not in ("district","landmark","plaza"): continue
    ox,oy={"Ras Al-Ard":(60,290),"Shuwaikh Residential":(110,-120),"City Centre":(-120,-330),"Sharq Circle":(120,-40),"Sharq":(120,40),"Dasma":(110,60)}.get(k["name"],(110,0))
    x,y=k["x"]*N,k["y"]*N+oy; dx=ox; at="start"
    c="#ffffff" if k["kind"]=="district" else "#ffd27a"
    b+=path(text(k["arabic"],"cairo",112,x+dx,y-6,at)[0],c)+path(text(k["name"].upper(),"barlow",80,x+dx,y+86,at,3)[0],c,extra='opacity=".8"')
for l,x,y,r in ((m["legs"][0],560,2300,-90),(m["legs"][1],3960,2100,90)):
    b+=f'<g transform="translate({x} {y}) rotate({r})">'+path(text(l["arabic"],"cairo",92,0,-28)[0],"#8fe6ff" if x<1000 else "#ffc46a")+path(text(l["name"].upper(),"barlow",62,0,72,"middle",10)[0],"#8fe6ff" if x<1000 else "#ffc46a")+"</g>"
b+=path(text("الخليج العربي","naskh",120,430,700)[0],"#4f86a8")
open(P+"labels.svg","w").write(svg(N,N,b,"labels")); json.dump([dict(svg=P+"labels.svg",png=P+"labels.png",w=N,h=N)],open(P+"l.json","w"))
