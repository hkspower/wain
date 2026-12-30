"""Every word on the three objects as closed outlines (HarfBuzz joins the Arabic), for render_hud_objects.py."""
import sys, json; S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; sys.path.insert(0,S+"stickers")
from kit import text, union
from fontTools.svgLib.path import parse_path
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
def flat(d, q=7):
    p=RecordingPen(); parse_path(d,p); out=[]; cur=None
    for op,a in p.value:
        if op=="moveTo": cur=[a[0]]
        elif op=="lineTo": cur.append(a[0])
        elif op in("qCurveTo","curveTo"):
            pts=[cur[-1],*a]
            if op=="qCurveTo" and len(pts)>3:      # implied on-curve points
                segs=[]; o=pts[0]
                for i in range(1,len(pts)-2):
                    m=((pts[i][0]+pts[i+1][0])/2,(pts[i][1]+pts[i+1][1])/2); segs.append((o,pts[i],m)); o=m
                segs.append((o,pts[-2],pts[-1]))
            else: segs=[tuple(pts)]
            for s in segs:
                k=len(s)-1
                for j in range(1,q+1):
                    t=j/q; P=[tuple(x) for x in s]
                    while len(P)>1: P=[(P[i][0]*(1-t)+P[i+1][0]*t,P[i][1]*(1-t)+P[i+1][1]*t) for i in range(len(P)-1)]
                    cur.append(P[0])
        elif op in("closePath","endPath") and cur:
            c=[cur[0]]
            for v in cur[1:]:
                if abs(v[0]-c[-1][0])+abs(v[1]-c[-1][1])>1e-3: c.append(v)
            if abs(c[0][0]-c[-1][0])+abs(c[0][1]-c[-1][1])<1e-3: c.pop()
            if len(c)>2: out.append([(x,-y) for x,y in c])
    return out
W={"NOS":("NOS","barlowi",0),"YOU":("YOU","barlow",4),"anta":("أنت","cairo",0),"abu":("أبو شنب","cairo",0),"Abu":("Abu Shanab","barlow",2),"1":("1","barlowi",0),"ST":("ST","barlowi",0),"gap":("37 m ahead","barlow",1),"left":("3.2 km left","barlow",1),"SP":("SP","barlow",2),"pump":("980 m","barlow",1)}
R=json.load(open(S+"hudart/regs.json")); W.update({"n:"+v["reg"]:(v["reg"],"barlow",0) for v in R.values() if v["roster"]}); W.update({"layl":("الليل","plex",0),"NIGHT":("NIGHT","barlow",2)})
out={}
for k,(s,f,tr) in W.items():
    d,a,b=text(s,f,100,0,0,"start",tr); c=flat(union(d)); xs=[x for q in c for x,_ in q]; ys=[y for q in c for _,y in q]; out[k]={"c":c,"box":[min(xs),min(ys),max(xs),max(ys)]}; print(k,s,len(c),[round(v,1) for v in out[k]["box"]])
out["plates"]=["520558"]+[v["reg"] for v in R.values() if v["roster"] and v["reg"]!="520558"]
json.dump(out,open(S+"hudart/text.json","w"))
