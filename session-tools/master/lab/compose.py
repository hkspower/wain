"""Two scenes put together from recorded frames: the race start (film, voice line, three horns, away) and a flat-out battle."""
import json,sys,copy
M=sys.argv[1]; R=lambda n: json.load(open(f"{M}/score/{n}.json")); U=lambda d: [c for c in d["calls"] if c[2]=="update"]
rec=json.load(open(f"{M}/score-start-rec.json"))
gears=U(R("gears")); film=next(c[0] for c in rec["calls"] if c[2]=="setMood" and c[3]==["battle"]); FIRST,GAP,LEN=map(float,sys.argv[2:5]); flag=film+FIRST+2*GAP+LEN; sec=round(flag+5.5,1)
g0=next(i for i,c in enumerate(gears) if c[3][0]["speedKmh"]>=50); calls=[]
ru=U(rec)
for i in range(int(sec*60)):
    t=round(i/60,4); f=copy.deepcopy(ru[min(i,len(ru)-1)][3][0])
    if film<=t<flag: f["throttle"]=0; f["rpmFrac"]=.3; f["skid"]=0
    if t>=flag: k=min(len(gears)-1,g0+i-int(flag*60)); g=copy.deepcopy(gears[k][3][0]); L=g["listener"]; g["rival"]={"x":L["x"]+L["fx"]*7+3,"y":.5,"z":L["z"]+L["fz"]*7,"speedKmh":g["speedKmh"],"throttle":1}; f=g
    calls.append([t,"sound","update",[f]])
calls+=[c for c in rec["calls"] if c[2] not in("update","hornOff") and c[0]<sec and not(c[2]=="setIntensity")]
for n in range(3): calls+= [[round(film+FIRST+n*GAP,4),"sound","hornOn",[]],[round(film+FIRST+n*GAP+LEN,4),"sound","hornOff",[]]]
calls.sort(key=lambda c:c[0]); json.dump({**rec,"sec":sec,"calls":calls,"made":True},open(f"{M}/score/start.json","w")); print("start",sec,"s: film ends",film,"flag",flag)
nos=U(R("nos")); fr=[c[3][0] for c in gears if c[3][0]["speedKmh"]>150][:540]+[c[3][0] for c in gears][-300:]; calls=[]
for i,f in enumerate(fr[:840]):
    f=copy.deepcopy(f); t=round(i/60,4); L=f["listener"]; d=9-4*min(1,i/500); f["rival"]={"x":L["x"]+L["fx"]*d+2.5,"y":.5,"z":L["z"]+L["fz"]*d,"speedKmh":f["speedKmh"],"throttle":1}; f["boost"]=max(f.get("boost",0),.9); calls.append([t,"sound","update",[f]])
calls+=[[0,"music","setMood",["battle"]],[0.5,"music","setIntensity",[.9]],[3,"sound","setNos",[True]],[3,"sound","nosKick",[]],[7,"sound","setNos",[False]],[7,"sound","nosRelease",[]],[9,"sound","bump",[1.4]],[9.05,"sound","scrape",[.9]],[10.4,"sound","backfire",[1]],[10.5,"sound","backfire",[.7]]]
calls.sort(key=lambda c:c[0]); s=R("gears"); json.dump({**s,"sec":14,"mood":"battle","calls":calls},open(f"{M}/score/battle.json","w")); print("battle",len(fr))
