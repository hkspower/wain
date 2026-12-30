import json,sys
d=json.load(open(sys.argv[1]))
H=lambda x:"0x%06x"%x
p='src/game/paints.ts'; s=open(p).read()
lines=["  // Eight more, found in the gaps by tools/paint-space.mjs (the roomiest spots on the wall)."]
for n in d["NEW"]: lines.append('  { id: "%s", hex: %s, family: "%s" },'%(n["id"],H(n["hex"]),n["family"]))
i=s.index("export const PAINTS: Paint[] = ["); j=s.index("\n];",i); s=s[:j]+"\n"+"\n".join(lines)+s[j:]
g=['  { id: "%s", hex: %s },'%(e["id"],H(e["hex"])) for e in d["glowNew"]]
i=s.index("export const GLOWS: Glow[] = ["); j=s.index("\n];",i); s=s[:j]+"\n  // Derived from the paint wall: a neon of each paint's hue, kept 9 apart.\n"+"\n".join(g)+s[j:]
c=['  { id: "%s", hex: %s },'%(e["id"],H(e["hex"])) for e in d["coverNew"]]
i=s.index("export const COVERS: Cover[] = ["); j=s.index("\n];",i); s=s[:j]+"\n  // Derived from the paint wall: a deeper version of each paint's hue, kept 12 apart.\n"+"\n".join(c)+s[j:]
open(p,'w').write(s)
names=d["names"]; ov=d.get("coverNameOverride",{})
m=open('src/game/mods.ts').read()
def after_last(src,needle,new):
    L=src.split("\n"); k=[i for i,l in enumerate(L) if needle in l][-1]; return "\n".join(L[:k+1]+new+L[k+1:])
pp=['  { id: "%s", cat: "paint", name: "%s", ar: "%s", price: %d, desc: "%s, full respray. Cosmetic." },'%(n["id"],n["name"],n["ar"],n["price"],n["name"]) for n in d["NEW"]]
pg=[]
for e in d["glowNew"]:
    nm,ar=names[e["from"]]; pg.append('  { id: "%s", cat: "glow", name: "%s Glow", ar: "%s نيون", price: %d, desc: "%s neon under the car. Cosmetic." },'%(e["id"],nm,ar,250 if e["neutral"] else 200,nm))
pc=[]
for e in d["coverNew"]:
    nm,ar=ov.get(e["from"], names[e["from"]])
    pc.append('  { id: "%s", cat: "cover", name: "%s Cover", ar: "%s غطاء", price: %d, desc: "%s cam cover, shown through the bonnet vents. Cosmetic." },'%(e["id"],nm,ar,300 if e["dark"] else 350,nm))
m=after_last(m,'cat: "paint",',pp); m=after_last(m,'cat: "glow",',pg); m=after_last(m,'cat: "cover",',pc)
open('src/game/mods.ts','w').write(m)
print("applied", len(d["NEW"]), len(d["glowNew"]), len(d["coverNew"]))
