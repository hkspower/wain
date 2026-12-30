import json,re,subprocess
items=json.load(open("items.json")); T=[]
for l in items:
    m=re.search(r'id: "([^"]+)", cat: "([^"]+)", name: "([^"]+)", ar: "([^"]+)", price: (\d+), desc: "([^"]+)"',l); T.append(m.groups())
N={"pads":"Brake pads","brakekit":"Brake kit","brakes":"Brakes","tires":"Tyres","cooler":"Cooling","internals":"Internals","cams":"Cams","exhaust":"Exhaust","gearbox":"Gearbox","diff":"Differential","chassis":"Chassis","aero":"Aero","lightness":"Weight","bottle":"Nitrous","extras":"Extras","rims":"Rims","horn":"Horns (from the sound worker)"}
lab=subprocess.run(["node","--experimental-strip-types","--no-warnings","--import","./tools/parity/ts-resolve.mjs","tests/brakepads.mjs"],cwd="repo",capture_output=True,text=True).stdout
o=["# New mods\n",f"{len(T)} new items: {sum(1 for t in T if t[1]!='horn')} of mine and {sum(1 for t in T if t[1]=='horn')} horns from the sound worker. With the 157 there were, the shop now has {157+len(T)}. Every id is final.\n",
"## Brake pads: stopping distance\n","Metres, on the brake button. \"Hot\" is the next stop after five hard stops with 8 seconds between them. The 200 km/h rows for the pickup and the free car are calculated: stock, they top out at 195 and 180.\n"]
car=None
for line in lab.splitlines():
    m=re.match(r"(Jahra Pickup|Wain Special \(free\)|Demon Hunter)\s",line)
    if m: o+=[f"\n**{m[1]}**\n","| Pads | 100 cold | 100 hot | 200 cold | 200 hot |","|---|---:|---:|---:|---:|"]; continue
    m=re.match(r"  (.+? Pads)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)$",line)
    if m: o.append("| "+" | ".join(m.groups())+" |")
o.append("\n## All new items\n")
last=None
for i,c,n,a,p,d in T:
    if c!=last: o+=[f"\n### {N[c]}\n","| id | Name | Arabic | KD | What it does |","|---|---|---|---:|---|"]; last=c
    o.append(f"| `{i}` | {n} | {a} | {int(p):,} | {d} |")
open("NEW-MODS.md","w").write("\n".join(o)+"\n"); print(len(T)); print("\n".join(o)[:1500])
