# Puts the mod shop into a mods.ts, brakes.ts, engine.ts and cars.ts: python3 build_mods.py <repo>
# Every line it adds to mods.ts sits between "mod shop >>>" and "<<< mod shop", or ends in "// mod shop".
import sys,json
R=sys.argv[1].rstrip("/")+"/src/game/"; items=json.load(open(sys.path[0]+"/items.json"))
def edit(f,pairs):
    s=open(R+f).read()
    for a,b in pairs:
        assert s.count(a)==1,(f,s.count(a),a[:90]); s=s.replace(a,b)
    open(R+f,"w").write(s)
H='  // mod shop'
SH={"pads":"Pads, exclusive, and separate from the brake kits: a kit is how much the brakes can do, a pad is how they behave (brakePads.ts). The figures are the game's own stops; tests/brakepads.mjs reads them back. The free one is what every car has already.",
"brakekit":"Brake extras: owned, they work with any pads and any kit.","brakes":"Two more brake kits.","tires":"Four more tyres.","cooler":"The core that cools what a turbo makes, and honest about the cars it does nothing for.","internals":"Inside the engine: owned, always on.","cams":"Cams, exclusive: one profile at a time.","exhaust":"Two more exhausts; their voices are in EXHAUSTS below.","gearbox":"Three more boxes.","diff":"One between the plain limited-slip and the clutch pack.","chassis":"The parts that argue with the body and the wheel.","aero":"Aero that sits low on the car: it shows in the numbers and barely on the body.","lightness":"Real kilos off a 1,400 kg car, so each is worth the same share of power, braking and grip.","bottle":"Nitrous, exclusive. Each is a whole kit: no need to own the first one.","extras":"","rims":"Wheels, exclusive and cosmetic: the finish goes on the car's own rim design.","horn":"Horns, exclusive, sound only. Written out because the backend and the engine exports read this list as text; horns.ts holds the voices and tests/modshop.mjs holds the two lists together."}
import re
block="  // mod shop >>> what the bigger shop sells. What each part is worth is in shopParts.ts.\n"; last=None
for l in items:
    c=re.search(r'cat: "([^"]+)"',l)[1]
    if c!=last and SH[c]: block+="  // "+SH[c]+"\n"
    last=c; block+=l+"\n"
block+="  // <<< mod shop\n"
edit("mods.ts",[
('import { writeJSON } from "./storage";\n','import { writeJSON } from "./storage";\n// mod shop >>>\nimport { shopEffects, type NosKit } from "./shopParts";\nimport type { PadSpec } from "./brakePads";\nimport { defaultHorn, type HornId } from "./horns";\n// <<< mod shop\n'),
('  | "carbon";\nexport type Category = ExclusiveCat | "internals" | "chassis" | "extras";','  | "carbon"\n  | "pads" | "cooler" | "cams" | "bottle" | "rims" | "horn"; // mod shop\nexport type Category = ExclusiveCat | "internals" | "chassis" | "extras"\n  | "brakekit" | "aero" | "lightness"; // mod shop'),
('  "diff",\n  "carbon",\n]);','  "diff",\n  "carbon",\n  // mod shop: each a choice between answers. None comes with the car, so taking\n  // one off leaves the slot empty and the car as it was.\n  "pads", "cooler", "cams", "bottle", "rims", "horn",\n]);'),
('\n];\n\n/**\n * An exhaust system, as the car and the ear see it.','\n'+block+'];\n\n/**\n * An exhaust system, as the car and the ear see it.'),
('  id: "stock" | "sport" | "race" | "titanium" | "square" | "twin";','  id: "stock" | "sport" | "race" | "titanium" | "square" | "twin"\n    | "oval" | "screamer"; // mod shop'),
('tone: { low: 0.6, mid: 1.25, high: 2.4 } },\n};','''tone: { low: 0.6, mid: 1.25, high: 2.4 } },
  // mod shop >>>
  // One big oval a side: a straight, wide bore with the silencer kept. The
  // deepest of them, and the least rasp for its volume.
  "exhaust-oval": { id: "oval", tips: 2, perSide: 1, bore: 0.086, shape: "oval", finish: "steel", pitch: 0.74, rasp: 1.15, loud: 1.45, pop: 1.6, power: 0.09, tone: { low: 2.0, mid: 1.1, high: 0.6 } },
  // A short open pipe. Small bore, no box, and pitched above the titanium.
  "exhaust-screamer": { id: "screamer", tips: 2, perSide: 1, bore: 0.056, shape: "round", finish: "titanium", pitch: 1.06, rasp: 2.2, loud: 1.9, pop: 2.6, power: 0.13, tone: { low: 0.5, mid: 1.7, high: 2.2 } },
  // <<< mod shop
};'''),
('  factoryBuild?: string[];\n}\n','  factoryBuild?: string[];\n  // mod shop: how the car pulls, in one line, for its card in the showroom.\n  pulls?: string; pullsAr?: string;  // mod shop\n}\n'),
('  hasNos: boolean;\n  spoiler: boolean;','''  hasNos: boolean;
  // mod shop >>>
  /** The nitrous in the boot. Only read while hasNos is true. */
  nos: NosKit;
  /** The pads in the calipers: bite, warm-up and fade. See brakePads.ts. */
  pad: PadSpec;
  /** How much of what rain takes from a tyre this one keeps (shopParts.ts). */
  wetKeep: number;
  /** Kilos taken out by the carbon and the weight parts together. */
  kgOff: number;
  /** What the button plays: the horn bought, or the one the car came with. */
  horn: HornId;
  // <<< mod shop
  spoiler: boolean;'''),
('/** The numbers a car actually races with: its own base, plus the parts\n','''// mod shop >>>
/**
 * The launch solve, remembered. It is a pure function of the car as
 * delivered, so every part the shop previews on one car asks for the same
 * answer, and solving it is by far the slowest line in computeEffects: a
 * shelf of cards took a second without this. Keyed on every number that goes
 * in; a few hundred entries is every car stripped every way.
 */
const launchSolved = new Map<string, number>();
function launchThrustOnce(target: number, car: Parameters<typeof launchThrustFor>[1]): number {
  const key = JSON.stringify([target, car]);
  let v = launchSolved.get(key);
  if (v === undefined) {
    if (launchSolved.size > 400) launchSolved.clear();
    launchSolved.set(key, (v = launchThrustFor(target, car)));
  }
  return v;
}
// <<< mod shop

/** The numbers a car actually races with: its own base, plus the parts
'''),
('  const car = getCar(carId);\n\n  // The block itself,','  const car = getCar(carId);\n  const shop = shopEffects(build.owned, eq);'+H+'\n\n  // The block itself,'),
('  const lightness = 1 + CARBON_KG[carbonLevel] / NOMINAL_CAR_KG;','  const kgOff = CARBON_KG[carbonLevel] + shop.kg;'+H+'\n  const lightness = 1 + kgOff / NOMINAL_CAR_KG;'),
('  if (has("weight")) accelMult += 0.1;\n','  if (has("weight")) accelMult += 0.1;\n  if (!eq.aspiration) accelMult += shop.power;'+H+'\n'),
('topSpeedKmh += 40; spoolRate = 2.6; }\n','topSpeedKmh += 40; spoolRate = 2.6; }\n  boostMult *= shop.boost; spoolRate *= shop.spool; topSpeedKmh += shop.top;'+H+'\n'),
('  brakeForce *= massTax; // the same kilos','  brakeForce += shop.brake; brakeThermalMult *= shop.brakeHeat;'+H+'\n  brakeForce *= massTax; // the same kilos'),
('slipMult *= 0.92; }\n  gripAccel *= massTax;','slipMult *= 0.92; }\n  gripAccel += shop.grip; slipMult *= shop.slip; downforce += shop.downforce;'+H+'\n  gripAccel *= massTax;'),
('accelMult *= 0.88; topSpeedKmh += 16; }\n','accelMult *= 0.88; topSpeedKmh += 16; }\n  accelMult *= shop.accel;'+H+'\n'),
('car.kit ?? "street", has("coilovers"));\n  if','car.kit ?? "street", has("coilovers")) * shop.roll;'+H+'\n  if'),
('  understeerMult *= diff.understeer;\n','  understeerMult *= diff.understeer;\n  tractionMult *= shop.traction; understeerMult *= shop.understeer;'+H+'\n'),
('steerRate = HANDLING.steerSmoothRate * 1.4;\n','steerRate = HANDLING.steerSmoothRate * 1.4;\n  steerRate *= shop.steer;'+H+'\n'),
('stockPass ? 0 : launchThrustFor(car.zeroTo100s, launchCar);','stockPass ? 0 : launchThrustOnce(car.zeroTo100s, launchCar);'),
('    launchThrust = launchThrustFor(car.zeroTo100s, launchCar);','    launchThrust = launchThrustOnce(car.zeroTo100s, launchCar);'),
('    hasNos: has("nos"),\n','''    hasNos: has("nos") || shop.hasBottle,'''+H+'''
    // mod shop >>>
    nos: shop.nos,
    pad: shop.pad,
    wetKeep: shop.wetKeep,
    kgOff,
    horn: eq.horn && eq.horn !== "horn-stock" ? (eq.horn.replace(/^horn-/, "") as HornId) : defaultHorn(car),
    // <<< mod shop
'''),
('    goldRims: has("gold-rims"),\n','    goldRims: has("gold-rims") && !shop.rims, // mod shop: wheels bought by name go on over the gold ones\n'),
('    rims: car.rims,\n','    rims: shop.rims ?? car.rims,'+H+'\n'),
])
edit("engine.ts",[
('this.nosCharge - dt / 3);','this.nosCharge - dt / this.tune.nos.seconds);'),
('this.nosCharge + dt * 0.06);','this.nosCharge + dt * this.tune.nos.refill);'),
('driveGrip + (this.nosActive ? 14 : 0);','driveGrip + (this.nosActive ? this.tune.nos.shove : 0);'),
('    const tyre = this.tune.gripAccel * this.wx.gripMult;\n','    // A rain tyre keeps some of what the water takes; a semi-slick gives up more (shopParts.ts, wetKeep).\n    const tyre = this.tune.gripAccel * (1 - (1 - this.wx.gripMult) * (1 - this.tune.wetKeep));\n'),
])
print("built",len(items),"items")
