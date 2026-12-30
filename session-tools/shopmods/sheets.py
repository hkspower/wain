# python3.13 sheets.py [numbers]: the shop's parts by category, readable on a phone.
import re,os,sys
sys.path.insert(0,'/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/stickers/lib')
from fontTools.ttLib import TTFont
from PIL import Image,ImageDraw,ImageFont,features
S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/"; M=S+"shopmods/"; src=open("/home/user/wain/src/game/mods.ts").read()
items=[(m[2],m[1],m[3],m[4]) for m in re.finditer(r'\{\s*id: "([a-z0-9-]+)",\s*cat: "([a-z-]+)",\s*name: "([^"]+)",\s*ar: "([^"]*)"',src)]
T={"engine":("Engines","المكاين"),"aspiration":("Turbo and supercharger","تيربو وسوبرتشارجر"),"internals":("Tuning","برمجة"),"exhaust":("Exhausts","الدبات"),"intake":("Intake","الفلاتر"),"gearbox":("Gearbox","القير"),"diff":("Differential","الدفرنس"),"chassis":("Chassis","الشاصي"),"extras":("Extras","إضافات"),"brakes":("Brakes","البريكات"),"tires":("Tyres","التواير"),"sidewall":("Tyre lettering","كتابة التواير"),"lamps":("Headlights","الشمعات"),"bulbs":("Bulbs","اللمبات"),"grille":("Grille","الشبك"),"film":("Window film","التظليل"),"carbon":("Carbon","الكاربون"),"paint":("Paint","الصبغ"),"finish":("Finish","اللمعة"),"glow":("Underglow","النيون"),"cover":("Engine covers","غطاء المكينة")}
SH={1:["engine","aspiration","internals","exhaust","intake","gearbox","diff","chassis","extras"],2:["brakes","tires","sidewall","lamps","bulbs","grille","film","carbon"],3:["finish","paint"],4:["glow","cover"]}
F=S+"stickers/fonts/"; L=ImageFont.Layout.RAQM; f=lambda n,s: ImageFont.truetype(F+n,s,layout_engine=L); big=f("saira.ttf",44); ab=f("changa.ttf",40); en=f("saira.ttf",24); ar=f("vazir.ttf",23)
# Every character drawn must be in the font it is drawn with: a missing one prints as a box.
for font,texts in (("saira.ttf",[i[2] for i in items]+[t[0] for t in T.values()]),("vazir.ttf",[i[3] for i in items]),("changa.ttf",[t[1] for t in T.values()])):
    cm=TTFont(F+font,lazy=True).getBestCmap(); bad={c for t in texts for c in t if c!=" " and ord(c) not in cm}
    if bad: sys.exit(f"{font} lacks {bad}")
print("fonts: every character present")
for n in [int(x) for x in sys.argv[1:]] or SH:
    W,C,cw,ch=1200,3,376,235; y=30; im=Image.new("RGB",(W,9000),(13,15,20)); d=ImageDraw.Draw(im); miss=[]
    for cat in SH[n]:
        its=[i for i in items if i[0]==cat]; d.text((30,y),T[cat][0],font=big,fill=(255,176,46)); d.text((W-30,y),T[cat][1],font=ab,fill=(255,255,255),anchor="ra",direction="rtl",language="ar"); d.line((30,y+62,W-30,y+62),fill=(60,66,80),width=2); y+=78
        for k,(c,i,e,a) in enumerate(its):
            x=24+(k%C)*(cw+12); yy=y+(k//C)*(ch+78); d.rounded_rectangle((x,yy,x+cw,yy+ch+66),14,fill=(21,24,32)); p=f"{M}png/{i}.webp"
            if os.path.exists(p): q=Image.open(p).convert("RGBA").resize((cw,ch),Image.LANCZOS); im.paste(q,(x,yy+2),q)
            else: miss.append(i)
            s=en
            while d.textlength(e,font=s)>cw-16: s=f("saira.ttf",s.size-1)
            d.text((x+cw/2,yy+ch+4),e,font=s,fill=(240,243,248),anchor="ma"); d.text((x+cw/2,yy+ch+34),a,font=ar,fill=(170,180,198),anchor="ma",direction="rtl",language="ar")
        y+=-(-len(its)//C)*(ch+78)+24
    im.crop((0,0,W,y)).save(f"{M}sheet-{n}.jpg",quality=90); print(n,(W,y),"missing",miss)
