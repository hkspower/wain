import re
p="/home/user/wain/src/game/mods.ts"
s=open(p).read()
old='export const SHOWROOM_ROSTER: ReadonlySet<string> = new Set(["wain-special", "zeta-300", "kaiju-r", "black-demon"]);'
assert old in s
s=s.replace(old,'''export const SHOWROOM_ROSTER: ReadonlySet<string> = new Set([
  // The free starter, then the eight cars that wear the new imported bodies (their records set whole:).
  "wain-special", "sharq-hatch", "jahra-pickup", "hawally-2t", "zeta-300", "kaiju-r", "falcon-720", "sahara-v12", "zeta-300-gtr",
]);''',1)
s=s.replace(" * The cars the showroom shows and sells right now: a short ladder, free\n * starter to top car."," * The cars the showroom shows and sells right now: the free starter and the\n * cars with the new bodies.",1)
open(p,"w").write(s)
t="/home/user/wain/tests/showroom.mjs"
x=open(t).read()
x=x.replace('check("a new garage sees exactly four cars", floor.length === 4,','check("a new garage sees exactly nine cars", floor.length === 9,')
x=x.replace('check("the four cover free starter to top car", floor.some((c) => c.price === 0) && floor.some((c) => c.id === "black-demon"));','check("the floor has the free starter and every new-body car", floor.some((c) => c.price === 0) && CARS.filter((c) => c.whole).every((c) => floor.some((f) => f.id === c.id)));')
x=x.replace('const demon = CARS.find((c) => c.id === "black-demon");\nconst need = demon.locked?.car;','const demon = CARS.find((c) => c.id === "zeta-300-gtr");\nconst need = demon.locked?.car;')
x=x.replace('check("the top car\'s unlock car is on the floor"','check("the top car\'s unlock car (if any) is on the floor"')
x=x.replace('console.log("\\nthe floor is four cars");','console.log("\\nthe floor is nine cars");')
open(t,"w").write(x)
print("applied")
