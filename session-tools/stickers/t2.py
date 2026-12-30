import sys; import gen; sys.modules["gen"]=gen; MOD=os.environ.get("M","logos") if (os:=__import__("os")) else ""
from kit import *; import json, importlib; M=importlib.import_module(MOD)
out=[]
def add(sheet,id_,en,w,h,body,cm,place,ground="any",arabic=""):
    import re
    for i in set(re.findall(r'id="([^"]+)"', body)): body=body.replace(f'id="{i}"',f'id="{id_}-{i}"').replace(f"url(#{i})",f"url(#{id_}-{i})")
    out.append((id_,w,h,body))
getattr(M,sys.argv[1])(add); cols=int(sys.argv[2]); tw=int(sys.argv[3]); bg=sys.argv[4]; sel=out[int(sys.argv[5]):int(sys.argv[6])] if len(sys.argv)>5 else out; b=""; y=0; x=0; rowh=0
for id_,w,h,body in sel:
    k=(tw-20)/w; hh=h*k
    if x+tw>cols*tw+1: x=0; y+=rowh+14; rowh=0
    b+=f'<svg x="{x+10}" y="{y+8}" width="{tw-20}" height="{n(hh)}" viewBox="0 0 {w} {h}">{body}</svg>'; x+=tw; rowh=max(rowh,hh+8)
H=round(y+rowh+14); open("t.svg","w").write(svg(cols*tw,H,b,"t")); json.dump([{"svg":"t.svg","png":"t.png","w":cols*tw,"h":H,"bg":bg}],open("t.json","w")); print(len(out),H)
