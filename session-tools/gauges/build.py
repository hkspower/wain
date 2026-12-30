"""One family of fourteen gauges drawn from the game's own dial (RevCounter: same bezel, sweep, amber to red, needle).
Writes set/<n>-<id>.svg, the list for shoot.mjs, and gauges.json: every shape flattened, for the Blender hero."""
import sys, json, math; S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; sys.path[:0]=[S+"stickers",S+"hudart"]
from kit import text, union
import importlib.util, contextlib, io
src=open(S+"hudart/text.py").read(); src=src[src.index("def flat"):src.index("W={")]; from fontTools.svgLib.path import parse_path; from fontTools.pens.recordingPen import RecordingPen; exec(src)
START,SWEEP=234,252
def pt(deg,r): a=math.radians(deg-90); return 50+math.cos(a)*r,50+math.sin(a)*r
def ang(f): return START+SWEEP*max(0,min(1,f))
def poly(p): return "M"+"L".join(f"{x:.3f} {y:.3f}" for x,y in p)+"Z"
def band(a0,a1,r,w,n=None):
    n=n or max(3,int(abs(a1-a0)/2)+1); t=[a0+(a1-a0)*i/(n-1) for i in range(n)]; return poly([pt(x,r+w/2) for x in t]+[pt(x,r-w/2) for x in t[::-1]])
def tick(deg,r0,r1,w):
    a=math.radians(deg-90); ux,uy=math.cos(a),math.sin(a); nx,ny=-uy*w/2,ux*w/2; return poly([(50+ux*r0+nx,50+uy*r0+ny),(50+ux*r1+nx,50+uy*r1+ny),(50+ux*r1-nx,50+uy*r1-ny),(50+ux*r0-nx,50+uy*r0-ny)])
def circ(x,y,r,n=48): return poly([(x+r*math.cos(2*math.pi*i/n),y+r*math.sin(2*math.pi*i/n)) for i in range(n)])
def word(s,f,size,x,y,at="middle",tr=0): return union(text(s,f,size,x,y,at,tr)[0])
def mid(s,f,size,x,y,tr=0):      # centred on its own ink
    d,a,b=text(s,f,size,0,0,"start",tr); c=flat(union(d),4); xs=[p[0] for q in c for p in q]; ys=[-p[1] for q in c for p in q]; return union(text(s,f,size,x-(min(xs)+max(xs))/2,y-(min(ys)+max(ys))/2,"start",tr)[0])
def rot(d,deg):
    a=math.radians(deg); c,s=math.cos(a),math.sin(a); return "".join(poly([(50+(x-50)*c-(-y-50)*s,50+(x-50)*s+(-y-50)*c) for x,y in q]) for q in flat(d,4))
NEEDLE="M50 10.5L51.9 44L51.15 58L48.85 58L48.1 44Z"
G=[ # id, English, Arabic, unit, low, high, step, minors, value, red from, red to, how the readout prints it, fed by the game?
 ("rpm","RPM","دورات المحرك","x1000 r/min",0,7,1,5,5.6,6.3,7,None,"tach.rpm, tach.redline"),
 ("speed","SPEED","السرعة","km/h",0,320,40,4,187,None,None,"187","speedKmh"),
 ("fuel","FUEL","الوقود","litres",0,82,20.5,4,55,0,8,"55","fuel.litres, fuel.capacity"),
 ("boost","TURBO BOOST","ضغط التيربو","bar",0,2,.5,5,1.2,1.7,2,"1.2","boost (0 to 1)"),
 ("nos","NOS","النيتروس","% charge",0,100,20,4,71,0,10,"71","nos.charge"),
 ("water","WATER TEMP","حرارة الماء","°C",40,130,15,3,92,115,130,"92",""),
 ("oilp","OIL PRESSURE","ضغط الزيت","bar",0,8,2,4,4.6,0,1,"4.6",""),
 ("oilt","OIL TEMP","حرارة الزيت","°C",50,150,25,5,109,130,150,"109",""),
 ("brakes","BRAKE TEMP","حرارة الفرامل","°C",0,800,200,4,490,650,800,"490","~brake temperature"),
 ("tyres","TYRE TEMP","حرارة الإطارات","°C",20,120,20,4,89,105,120,"89",""),
 ("battery","BATTERY","البطارية","volts",8,16,2,4,13.2,8,11,"13.2",""),
]
num=lambda v: ("%g"%v)
def dial(g):
    id_,en,ar,unit,lo,hi,st,mi,val,r0,r1,read,feed=g; F=lambda v:(v-lo)/(hi-lo); it=[]; add=lambda k,d: it.append((k,d)); main=id_=="rpm"
    add("ring",band(ang(0),ang(1),40,2.6)); f=F(val); redf=(F(r0),F(r1)) if r0 is not None else None
    if redf: add("red",band(ang(redf[0]),ang(redf[1]),40,2.6))
    a0=max(0,redf[1]) if redf and redf[0]==0 else 0; a1=min(f,redf[0]) if redf and redf[0]>0 else f
    if a1>a0: add("sweep",band(ang(a0),ang(a1),40,2.6))
    n=round((hi-lo)/st); size=9.6 if main else 7.2 if max(len(num(lo+st*i)) for i in range(n+1))<4 else 6.6
    for i in range(n*mi+1):
        v=F(lo+st*i/mi); hot=redf and redf[0]-1e-6<=v<=redf[1]+1e-6; big=i%mi==0; add("tickred" if hot else "tick",tick(ang(v),33.6 if big else 36.6,41.3,1.5 if big else .75))
    for i in range(n+1):
        v=lo+st*i; s={0:"E",82:"F",41:"½"}.get(v,"") if id_=="fuel" else num(v)
        if s: x,y=pt(ang(F(v)),27.6 if main else 27.4); add("numred" if redf and redf[0]-1e-6<=F(v)<=redf[1]+1e-6 else "num",mid(s,"barlow",size,x,y))
    if main:
        for i in range(9):
            x,y=pt(-32+i*8,52.2); add("led_"+("g" if i<3 else "a" if i<6 else "r")+("" if i<7 else "_off"),circ(x,y,2.1,28))
        add("ringfuel",band(202,252,51.2,4.8)); add("fuelfill",band(202,202+50*.667,51.2,4.8)); [add("cut",tick(202+50*i/12,48.6,53.8,.42)) for i in range(1,12)]
        add("needle",rot(NEEDLE,ang(f))); add("cap",circ(50,52,18.6,80)); add("speed",mid("187","barlowi",22,50,48.2)); add("unit",mid("km/h","barlow",4.6,50,59.2,.4)); add("gearbox",poly([(44.6,62.2),(51.4,62.2),(51.4,68.6),(44.6,68.6)])); add("gear",mid("4","barlowi",7.4,48,65.4)); add("unit",mid("5.6K","barlow",4.4,56.6,65.6)); add("unit",word(unit,"barlow",5.2,50,79.6,"middle",.5)); add("ar",word(ar,"cairo",4.8,50,87.2))
        return it
    add("needle",rot(NEEDLE,ang(f))); add("hub",circ(50,50,5,40)); add("hub2",circ(50,50,3.3,32))
    add("value",word(read,"barlowi",12,50,69.8)); add("unit",word(unit,"barlow",4.6,50,75.4,"middle",.4)); add("label",word(en,"barlow",5.4 if len(en)<9 else 4.8,50,81.6,"middle",.6)); add("ar",word(ar,"cairo",4.5,50,87.8)); return it
def gear():
    it=[]; add=lambda k,d: it.append((k,d)); add("ring",band(ang(0),ang(1),40,1.6))
    for i in range(15):
        x,y=pt(ang(i/14),40); add("led_"+("g" if i<5 else "a" if i<10 else "r")+("" if i<12 else "_off"),circ(x,y,2.5,28))
    add("bigred",mid("4","barlowi",44,50,47)); add("label",word("GEAR","barlow",5.8,50,78,"middle",.8)); add("ar",word("الغيار","cairo",5.4,50,86)); add("unit",word("SHIFT","barlow",4.6,50,92.4,"middle",.6)); return it
def gforce():
    it=[]; add=lambda k,d: it.append((k,d))
    for r in (13,26,39): add("grid",band(0,360,r,.7,121))
    add("grid",poly([(49.7,11),(50.3,11),(50.3,89),(49.7,89)])); add("grid",poly([(11,49.7),(89,49.7),(89,50.3),(11,50.3)]))
    for t,y in (("0.5",50-13),("1.0",50-26),("1.5",50-38.2)): add("num",mid(t,"barlow",5.2,43.8,y+3.4))
    tr=[(50+26*.62*math.sin(t*1.25)*t*.9,50-26*.8*t*.72) for t in [i/16 for i in range(17)]]; [add("trail",circ(x,y,.8+i*.06,14)) for i,(x,y) in enumerate(tr[:-1])]
    add("dot",circ(*tr[-1],3.7,36)); add("value",word("0.94","barlowi",11.5,50,74.6)); add("label",word("G-FORCE","barlow",5.2,50,82,"middle",.6)); add("ar",word("قوة التسارع","cairo",4.8,50,89.4)); return it
def lap():
    it=[]; add=lambda k,d: it.append((k,d)); add("ring",band(0,360,40,2.6,181)); add("sweep",band(0,360*.41,40,2.6)); add("white2",band(360*.41,360*.62,40,2.6))
    for i in range(24): add("tick",tick(i*15,36.8 if i%6 else 34.4,41.3,.75 if i%6 else 1.5))
    x,y=pt(360*.62,40); add("youdot",circ(x,y,3.0,32)); add("label",word("LAP 2","barlow",7,50,34,"middle",.6)); add("lapval",mid("3:42.18","barlowi",15.5,50,50)); add("good",mid("-0.64","barlowi",8.4,50,62.6)); add("unit",word("BEST 3:42.82","barlow",4.6,50,72.6,"middle",.4)); add("ar",word("زمن اللفة","cairo",5.4,50,81.4)); return it
EXTRA=[("gear","GEAR AND SHIFT","tach.gear, tach.frac",gear),("gforce","G-FORCE","~sideways g",gforce),("lap","LAP TIMER","~lap time",lap)]
C={"ring":"#2b313c","sweep":"#f5a524","red":"#e01b0f","tick":"#f3dcb4","tickred":"#ff5a45","num":"#f3dcb4","numred":"#ff6a55","led_g":"#3ef07a","led_a":"#ffc233","led_r":"#ff3326","led_g_off":"#17351f","led_a_off":"#3a2f12","led_r_off":"#3d1512","ringfuel":"#1b2a23","fuelfill":"#2fe08f","cut":"#080b0f","needle":"url(#nd)","cap":"url(#capg)","speed":"#f2f5f8","unit":"#e2cfa9","gearbox":"#07090c","gear":"#ffc45c","ar":"#f3dcb4","hub":"url(#bz)","hub2":"#0d1116","value":"#f2f5f8","label":"#ffffff","bigred":"#ffc45c","grid":"#46505f","trail":"#b87a1c","dot":"#ff3b2f","white2":"#f3f5f8","youdot":"#ffffff","lapval":"#f2f5f8","good":"#3ef07a"}
DEF='''<defs><radialGradient id="fc" cx="42%" cy="34%" r="78%"><stop offset="0" stop-color="#232a34"/><stop offset=".55" stop-color="#141a21"/><stop offset="1" stop-color="#070a0e"/></radialGradient><linearGradient id="bz" x1=".3" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#c3cad4"/><stop offset=".34" stop-color="#565f6b"/><stop offset=".62" stop-color="#1b2029"/><stop offset="1" stop-color="#6c7581"/></linearGradient><linearGradient id="gl" x1=".12" y1="0" x2=".72" y2=".86"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".42" stop-color="#fff" stop-opacity=".035"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="nd" gradientUnits="userSpaceOnUse" x1="50" y1="8" x2="50" y2="92"><stop offset="0" stop-color="#ff7a4c"/><stop offset=".5" stop-color="#ff3b2f"/><stop offset="1" stop-color="#ff7a4c"/></linearGradient><radialGradient id="lg"><stop offset=".55" stop-color="#f5a524" stop-opacity="0"/><stop offset=".88" stop-color="#f5a524" stop-opacity=".16"/><stop offset="1" stop-color="#f5a524" stop-opacity="0"/></radialGradient><radialGradient id="capg" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#1c232d"/><stop offset="1" stop-color="#0a0d12"/></radialGradient><filter id="g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1"/></filter></defs>'''
GLOW={"sweep","red","led_g","led_a","led_r","fuelfill","dot","good","bigred","needle"}
def svg(it,title):
    b='<circle cx="50" cy="50" r="46.6" fill="#05070a"/><circle cx="50" cy="50" r="45" fill="url(#fc)"/><circle cx="50" cy="50" r="45" fill="url(#lg)"/>'
    b+="".join(f'<path d="{d}" fill="{C[k] if not C[k].startswith("url") else "#ff3b2f"}" filter="url(#g)" opacity=".55"/>' for k,d in it if k in GLOW)
    b+="".join(f'<path d="{d}" fill="{C[k]}"'+(' stroke="#3a424e" stroke-width=".5"' if k=="cap" else ' stroke="#6b5a34" stroke-width=".35"' if k=="gearbox" else "")+"/>" for k,d in it if k not in("ringfuel","fuelfill","cut") and not k.startswith("led_") or k in("ringfuel","fuelfill","cut") or k.startswith("led_"))
    b+='<circle cx="50" cy="50" r="45.2" fill="none" stroke="url(#bz)" stroke-width="3.4"/><circle cx="50" cy="50" r="43.2" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="1"/><circle cx="50" cy="50" r="43" fill="url(#gl)"/>'
    out=[x for x in it if x[0].startswith("led_") and title=="RPM" or x[0] in("ringfuel","fuelfill","cut")]; b+="".join(f'<path d="{d}" fill="{C[k]}"/>' for k,d in out)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-7 -7 114 114" role="img" aria-label="{title}"><title>{title}</title>{DEF}{b}</svg>'
if __name__=="__main__":
    allg=[(g[0],g[1],g[2],g[12],dial(g)) for g in G]+[(i,n,"",f,fn()) for i,n,f,fn in EXTRA]; jobs=[]; J={}; info=[]
    for k,(i,n,ar,feed,it) in enumerate(allg):
        fn=f"{k+1:02d}-{i}"; open(S+f"gauges/set/{fn}.svg","w").write(svg(it,n)); jobs.append(dict(svg=S+f"gauges/set/{fn}.svg",png=S+f"gauges/set/{fn}.png",w=1024,h=1024)); info.append(dict(file=fn,name=n,fed=feed)); J[i]=[(c,[[(round(x-50,4),round(y+50,4)) for x,y in q] for q in flat(d,5)]) for c,d in it]
    json.dump(jobs,open(S+"gauges/jobs.json","w")); json.dump(dict(items=J,colors=C),open(S+"gauges/gauges.json","w")); json.dump(info,open(S+"gauges/info.json","w"),ensure_ascii=False,indent=1); print(len(allg),"gauges")
