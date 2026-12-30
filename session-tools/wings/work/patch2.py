import json,sys
D=json.load(open('../ITEMS.json'))
f='src/game/mods.ts';s=open(f).read()
def r(a,b):
    global s
    if s.count(a)<1: print('MISSING',a[:100]);sys.exit(1)
    s=s.replace(a,b,1)
r('''import type { TintFilm } from "./tint";''','''import type { TintFilm } from "./tint";
import { FACTORY_WING_DOWNFORCE, WINGS, hasFactoryWing } from "./wingset";''')
r('''  | "diff"
  | "carbon";''','''  | "diff"
  | "carbon"
  | "wing"
  | "wingskin";''')
r('''  "diff",
  "carbon",
]);''','''  "diff",
  "carbon",
  // The rear wing. One tail, one wing: a bought one takes the place of the
  // car's own, and "Factory Tail" is the way back to it. It was a tick-box
  // that every car wore and only the old bodies drew.
  "wing",
  // What the fitted wing is made of. Looks only, so it has a slot of its own.
  "wingskin",
]);''')
q=lambda p:'  { id: "%s", cat: "%s", name: "%s", ar: "%s", price: %d, desc: "%s" },\n'%(p['id'],p['cat'],p['name'],p['ar'],p['price'],p['desc'])
i=s.index('  { id: "spoiler", cat: "extras"');j=s.index('\n',i)+1
s=s[:i]+s[j:]
k=s.index('  { id: "gold-rims", cat: "extras"')
# after the extras block's last sticker line: find the sidewall comment start
m=s.index('  { id: "sidewall-rwl"');m=s.rindex('\n  // ',0,m);
while s[:m].rstrip().endswith('*/') is False and s[s.rindex('\n',0,m)+1:m].startswith('  //'): m=s.rindex('\n',0,m)
block='''
  // Rear wings, in real carbon (wings.ts). Exclusive, and the figures are the
  // ones in wingset.ts said in words: tests/wings.mjs reads them back out of
  // this text. "spoiler" is the GT Wing's old id, from when it was the only
  // one; a save that owns it still does.
'''+q(D['stock'][0])+''.join(q(p) for p in D['items'])+'''  // Which carbon it is. Cosmetic, for any wing.
'''+q(D['stock'][1])+q(D['finishes'][0])
s=s[:m]+'\n'+block.strip('\n')+s[m:]
r('''    owned: ["paint-white", "glow-none", "intake-basic", "diff-open"],''','''    // The tail it left the factory with is a part too, so a car that comes
    // with a wing has something to go back to.
    owned: ["paint-white", "glow-none", "intake-basic", "diff-open", "wing-stock", "wingskin-twill"],''')
r('''      diff: "diff-open",
    },
  };''','''      diff: "diff-open",
      wing: "wing-stock",
      wingskin: "wingskin-twill",
    },
  };''')
r('''          if (clampTint(b.tint) > 0 && !b.equipped.film) {''','''          // And the wing. The GT Wing was a tick-box in the extras: own it
          // and the car wore it. Whoever paid for one has it fitted; every
          // other car starts from its own tail. Asked only of a save with an
          // empty slot, so taking the wing off stays taken off.
          for (const id of ["wing-stock", "wingskin-twill"]) if (!b.owned.includes(id)) b.owned.push(id);
          if (!b.equipped.wing) b.equipped.wing = b.owned.includes("spoiler") ? "spoiler" : "wing-stock";
          if (!b.equipped.wingskin) b.equipped.wingskin = "wingskin-twill";
          if (clampTint(b.tint) > 0 && !b.equipped.film) {''')
r('''  slipMult: number; // scales centrifugal slip (base 1)''','''  slipMult: number; // scales centrifugal slip (base 1)
  /** Braking the active wing adds as it stands up, m/s² at
   *  downforceRefSpeed: air, on top of what the tyres do (aero.ts). */
  airbrake: number;''')
r('''  spoiler: boolean;
  goldRims''','''  /** The bought rear wing's part id (wingset.ts), or undefined for the
   *  car's own tail, and whether it is in forged carbon. */
  wing?: string;
  wingForged: boolean;
  goldRims''')
i=s.index('  // Aero is a v² term now, not a constant.');j=s.index('  gripAccel *= massTax;\n',i)
s=s[:i]+'''  // Aero is a v² term, not a constant: nothing at walking pace, the quoted
  // figure at 250 km/h. Each wing's numbers are in wingset.ts. The big ones
  // push the air as well as the car, and that comes off the top speed.
  let downforce = 0;
  const wing = eq.wing ? WINGS[eq.wing] : undefined;
  if (wing) {
    gripAccel += wing.grip;
    downforce += wing.downforce;
    slipMult *= 1 - wing.slide;
    topSpeedKmh -= wing.drag;
    // It stands where the car's own wing stood, so what that one did goes.
    if (hasFactoryWing(car)) downforce -= FACTORY_WING_DOWNFORCE;
  }
'''+s[j:]
r('''    slipMult,
    tractionMult,
    driveShare: driveShareFor''','''    slipMult,
    airbrake: wing?.airbrake ?? 0,
    tractionMult,
    driveShare: driveShareFor''')
r('''    spoiler: has("spoiler"),
''','''    wing: wing ? eq.wing : undefined,
    wingForged: eq.wingskin === "wingskin-forged",
''')
r('''  glow: "glow-none",
};

/** True for a part''','''  glow: "glow-none",
  wing: "wing-stock",
  wingskin: "wingskin-twill",
};

/** True for a part''')
open(f,'w').write(s)
f='server/backend/catalogue.mjs';s=open(f).read()
r('export const FREE_PARTS = ["paint-white", "glow-none", "intake-basic", "diff-open"];','export const FREE_PARTS = ["paint-white", "glow-none", "intake-basic", "diff-open", "wing-stock", "wingskin-twill"];')
r('intake: "intake-basic", diff: "diff-open" };','intake: "intake-basic", diff: "diff-open", wing: "wing-stock", wingskin: "wingskin-twill" };')
open(f,'w').write(s)
