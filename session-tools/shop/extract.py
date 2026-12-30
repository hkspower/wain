# the item lines I wrote, lifted out of the working copy in shelf order
import re
s=open("repo/src/game/mods.ts").read(); b=open("base/src/game/mods.ts").read()
rx=re.compile(r'^  \{ id: "([^"]+)", cat: "([^"]+)".*\},$',re.M)
old={m[1] for m in rx.finditer(b)}
new=[(m[2],m[1],m[0]) for m in rx.finditer(s) if m[1] not in old]
order="pads brakekit brakes tires cooler internals cams exhaust gearbox diff chassis aero lightness bottle extras rims horn".split()
import json
json.dump([x[2] for c in order for x in new if x[0]==c],open("items.json","w"),ensure_ascii=False,indent=0)
print(len(new),{c:sum(1 for x in new if x[0]==c) for c in order}); assert {x[0] for x in new}<=set(order)
