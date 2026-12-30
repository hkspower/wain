import sys
R=sys.argv[1].rstrip("/")+"/src/game/"
def edit(f,pairs):
    s=open(R+f).read()
    for a,b in pairs:
        assert s.count(a)==1,(f,s.count(a),a[:100]); s=s.replace(a,b)
    open(R+f,"w").write(s)
def after(line,new): return (line,line+new)
edit("mods.ts",[
('  | "diff"\n  | "carbon";\nexport type Category = ExclusiveCat | "internals" | "chassis" | "extras";','  | "diff"\n  | "carbon"\n  | "cooler"\n  | "cams"\n  | "bottle"\n  | "rims"\n  | "horn";\nexport type Category = ExclusiveCat | "internals" | "chassis" | "extras" | "brakekit" | "aero" | "lightness";'),
('  "diff",\n  "carbon",\n]);','''  "diff",
  "carbon",
  // One core in the nose, one pair of cams in the head, one set of bottles
  // in the boot, one set of wheels, one horn: each is a choice between
  // answers, and none of them comes with the car, so taking one off
  // leaves the slot empty and the car as it was.
  "cooler",
  "cams",
  "bottle",
  "rims",
  "horn",
]);'''),
after('''  { id: "twin-turbo", cat: "aspiration", name: "Twin Turbo", ar: "تيربو مزدوج", price: 2800, desc: "Up to +45% on full boost, spools ~1.7× faster than the single, +40 km/h on the governor." },
''','''  // The core that cools what a turbo makes. Exclusive, and honest about the
  // cars it does nothing for: no boost, nothing to cool.
  { id: "cooler-side", cat: "cooler", name: "Side-Mount Intercooler", ar: "إنتركولر جانبي", price: 420, desc: "Cooler air for a turbo: 5% more boost, no lag. Does nothing on a car without a turbo." },
  { id: "cooler-front", cat: "cooler", name: "Front-Mount Intercooler", ar: "إنتركولر أمامي", price: 900, desc: "10% more boost, but the long pipes make the turbo spool 10% slower. Turbo cars only." },
  { id: "cooler-water", cat: "cooler", name: "Water-Cooled Intercooler", ar: "إنتركولر ماي", price: 1900, desc: "10% more boost and no added lag, for about twice the money of the front mount. Turbo cars only." },
'''),
after('''  { id: "ecu", cat: "internals", name: "ECU Tune", ar: "برمجة", price: 550, desc: "+8% power from a remap. Stacks with every other part, always on." },
''','''  { id: "fuel-pump", cat: "internals", name: "High-Flow Fuel Pump", ar: "طرمبة بانزين", price: 140, desc: "+1% power. The cheapest honest gain under the bonnet. Stacks, always on." },
  { id: "flywheel", cat: "internals", name: "Light Flywheel", ar: "فلايويل خفيف", price: 320, desc: "Less metal to spin up: ×1.02 acceleration at every speed. Stacks, always on." },
  { id: "headers", cat: "internals", name: "Race Headers", ar: "هدرز", price: 380, desc: "+2% power. The engine breathes out before it ever reaches the exhaust. Stacks, always on." },
  { id: "injectors", cat: "internals", name: "Big Injectors", ar: "بخاخات كبيرة", price: 440, desc: "+2% power. More fuel where the engine asks for it. Stacks, always on." },
  { id: "turbo-bearing", cat: "internals", name: "Ball-Bearing Turbo Kit", ar: "بلي للتيربو", price: 900, desc: "The turbo builds boost 35% faster. The answer to a lazy big single; nothing without a turbo." },
  { id: "head-port", cat: "internals", name: "Ported Head", ar: "راس مفتوح", price: 850, desc: "+3% power from a head opened up by hand. Stacks, always on." },
  { id: "pistons", cat: "internals", name: "Forged Pistons", ar: "بساتم سباق", price: 1250, desc: "+3% power. Stronger pistons, higher compression. Stacks, always on." },
  // Cams — exclusive: one profile at a time.
  { id: "cam-street", cat: "cams", name: "Street Cams", ar: "كامات شارع", price: 420, desc: "+2% power. A mild profile you can live with every day." },
  { id: "cam-race", cat: "cams", name: "Race Cams", ar: "كامات سباق", price: 1450, desc: "+5% power, the most a pair of cams can give. Made for the long straights." },
'''),
after('''  { id: "exhaust-ti", cat: "exhaust", name: "Titanium Quad", ar: "دبة تيتانيوم", price: 1800, desc: "+14% power, the most of any exhaust. Four burnt-blue tips, loudest and rawest rasp (×2.3)." },
''','''  { id: "exhaust-oval", cat: "exhaust", name: "Big Oval Cat-Back", ar: "دبة بيضاوية", price: 620, desc: "+9% power. The deepest voice in the shop: all boom, little rasp, ×1.45 louder." },
  { id: "exhaust-screamer", cat: "exhaust", name: "Screamer Pipe", ar: "دبة صراخ", price: 1450, desc: "+13% power, one point under titanium. High and hard, ×1.9 louder, with the biggest pops of all (×2.6)." },
'''),
after('''  { id: "brakes-carbon", cat: "brakes", name: "Carbon Ceramic", ar: "بريكات سيراميك", price: 1800, desc: "+18 braking on top of your car's own, fade ×3.4, the heat never wins. No ABS: brake in a straight line, then turn." },
''','''  { id: "brakes-street", cat: "brakes", name: "Street Pads", ar: "قماشات شارع", price: 220, desc: "+3 braking on top of your car's own, fade ×1.2, ABS kept. The cheap first step." },
  { id: "brakes-track", cat: "brakes", name: "Track Kit with ABS", ar: "بريكات حلبة", price: 1500, desc: "+11 braking on top of your car's own, fade ×2.3, and the ABS stays: a point less bite than racing brakes, no locked wheels." },
  // Brake extras — additive, they work with any pads and any discs.
  { id: "brake-lines", cat: "brakekit", name: "Steel Brake Lines", ar: "ليات بريك ستيل", price: 180, desc: "+1 braking. The pedal stops swelling and starts working. Works with any brakes, always on." },
  { id: "brake-ducts", cat: "brakekit", name: "Brake Cooling Ducts", ar: "تبريد البريكات", price: 380, desc: "The brakes take 35% more heat before they fade. For long nights, not for one stop. Always on." },
  { id: "brake-discs", cat: "brakekit", name: "Bigger Discs", ar: "هوبات كبيرة", price: 480, desc: "+1.5 braking and 10% more heat before fade. Works with any pads, always on." },
'''),
after('''  { id: "tires-drift", cat: "tires", name: "Drift Tyres", ar: "تواير تفحيط", price: 1100, desc: "−1.2 grip and 10% more slide on purpose, with 45% more drift angle. Built for style points." },
''','''  { id: "tires-touring", cat: "tires", name: "Touring Tyres", ar: "تواير طرق", price: 180, desc: "+0.7 grip and 6% less slide, and rain takes a third less grip from them. The cheap first step." },
  { id: "tires-rain", cat: "tires", name: "Rain Tyres", ar: "تواير مطر", price: 650, desc: "+0.4 grip in the dry, but rain takes only a quarter of the grip it takes from the others." },
  { id: "tires-wide", cat: "tires", name: "Wide Sport Tyres", ar: "تواير عريضة", price: 650, desc: "+2.2 grip and 20% less slide, for 3 km/h off the governor: more rubber, more drag." },
  { id: "tires-semi", cat: "tires", name: "Semi-Slicks", ar: "نص سليك", price: 1250, desc: "+3.8 grip and 34% less slide on a dry road. In the rain they lose a third more grip than the others." },
'''),
after('''  { id: "gearbox-tall", cat: "gearbox", name: "Tall Final Drive", ar: "قير طويل", price: 900, desc: "−12% acceleration for +16 km/h on the governor. For the long inland run." },
''','''  { id: "gearbox-long", cat: "gearbox", name: "Highway Final Drive", ar: "قير خط", price: 450, desc: "−6% acceleration for +8 km/h on the governor. Half the tall drive, for half the money." },
  { id: "gearbox-street", cat: "gearbox", name: "Short-Shift Box", ar: "قير شارع", price: 1200, desc: "×1.08 acceleration at every speed, for 6 km/h off the governor. The mild one." },
  { id: "gearbox-seq", cat: "gearbox", name: "Sequential Race Box", ar: "قير سباق متتابع", price: 9500, desc: "×1.2 acceleration like the close box, but only 6 km/h off the governor instead of 16." },
'''),
after('''  { id: "diff-clutch", cat: "diff", name: "Clutch-Pack LSD", ar: "دفرنس كلتشات", price: 2400, desc: "+30% traction and 15% less understeer, no downside. Pays once the engine out-pulls the tyres." },
''','''  { id: "diff-helical", cat: "diff", name: "Helical LSD", ar: "دفرنس تروس", price: 1800, desc: "+22% traction and 10% less understeer: between the plain limited-slip and the clutch pack." },
'''),
after('''  { id: "rack", cat: "chassis", name: "Quick Steering Rack", ar: "دركسون سريع", price: 700, desc: "Steering answers 1.4× faster: 127 ms to bite instead of 177. Quick hands, quick car." },
''','''  { id: "strut-brace", cat: "chassis", name: "Strut Brace", ar: "بار شاصي", price: 160, desc: "One bar across the front towers: steering answers 6% faster. Stacks with the rack." },
  { id: "bushes", cat: "chassis", name: "Solid Bushes", ar: "جلب قوية", price: 260, desc: "+0.2 grip and 5% less understeer: the wheels stay where you point them." },
  { id: "wheel-small", cat: "chassis", name: "Small Steering Wheel", ar: "سكان صغير", price: 290, desc: "Less to turn: steering answers 10% faster. Stacks with the quick rack." },
  { id: "arb-front", cat: "chassis", name: "Front Anti-Roll Bar", ar: "بار توازن أمامي", price: 340, desc: "12% less body roll, but 8% more understeer. For a car whose tail is too lively." },
  { id: "arb-rear", cat: "chassis", name: "Rear Anti-Roll Bar", ar: "بار توازن خلفي", price: 340, desc: "12% less body roll and 10% less understeer, for 4% more slide. The nose comes round." },
  { id: "springs", cat: "chassis", name: "Stiff Springs", ar: "سبرنقات قوية", price: 380, desc: "+0.15 grip and 15% less body roll. Coilovers replace them: no extra once those are on." },
'''),
after('''  { id: "spoiler", cat: "extras", name: "GT Wing", ar: "جناح", price: 300, desc: "+0.8 m/s² downforce at 250 km/h, growing with speed. +0.1 grip, 8% less slide." },
''','''  // Aero — additive, and all of it a v² term: nothing at walking pace, all of
  // it on the sweepers. These sit low under the car, so they show in the
  // numbers and barely on the body, and the garage says so.
  { id: "aero-canards", cat: "aero", name: "Canards", ar: "زعانف أمامية", price: 180, desc: "+0.15 m/s² downforce at 250 km/h, for 1 km/h off the governor. Small, cheap, always on." },
  { id: "aero-skirts", cat: "aero", name: "Side Skirts", ar: "سكيرتات", price: 280, desc: "+0.2 m/s² downforce at 250 km/h and 4% less slide. Always on." },
  { id: "aero-splitter", cat: "aero", name: "Front Splitter", ar: "سبليتر أمامي", price: 360, desc: "+0.35 m/s² downforce at 250 km/h and 6% less understeer, for 2 km/h off the governor." },
  { id: "aero-diffuser", cat: "aero", name: "Rear Diffuser", ar: "دفيوزر خلفي", price: 520, desc: "+0.4 m/s² downforce at 250 km/h, and it costs no speed at all. Always on." },
  { id: "aero-floor", cat: "aero", name: "Flat Floor", ar: "أرضية مسطحة", price: 1200, desc: "+0.3 m/s² downforce at 250 km/h, and +5 km/h on the governor from the cleaner air. Always on." },
  // Weight — additive, real kilos off a 1,400 kg car, so each is worth the
  // same share of power, braking and grip. Same sum as the carbon panels.
  { id: "light-battery", cat: "lightness", name: "Small Battery", ar: "بطارية صغيرة", price: 260, desc: "8 kg off: about +0.6% power, braking and grip. Always on." },
  { id: "light-seats", cat: "lightness", name: "Racing Seats", ar: "كراسي سباق", price: 450, desc: "12 kg off: about +0.9% power, braking and grip. Always on." },
  { id: "light-glass", cat: "lightness", name: "Thin Glass", ar: "جام خفيف", price: 480, desc: "8 kg off, all of it up high: about +0.6% power, braking and grip, 4% less body roll." },
  { id: "light-strip", cat: "lightness", name: "Stripped Cabin", ar: "كبينة فاضية", price: 650, desc: "22 kg off: carpets, trim and back seat out. About +1.6% power, braking and grip." },
  { id: "light-wheels", cat: "lightness", name: "Forged Wheels", ar: "رنجات فورج", price: 900, desc: "10 kg off at the corners: about +0.7% power, braking and grip, and steering answers 5% faster." },
  // Nitrous bottles — exclusive. Each is a whole kit: no need to own the first one.
  { id: "nos-long", cat: "bottle", name: "Big Bottle", ar: "غرشة نيترو كبيرة", price: 1700, desc: "A complete kit: the same +14 m/s² shove for up to 5 s instead of 3. Takes about 22 s to refill." },
  { id: "nos-shot", cat: "bottle", name: "Big Shot Jets", ar: "طلقة نيترو", price: 2100, desc: "A complete kit: +20 m/s² of shove, the hardest hit there is, but only 2.2 s of it. Refills in about 17 s." },
  { id: "nos-twin", cat: "bottle", name: "Twin Bottles", ar: "غرشتين نيترو", price: 3600, desc: "A complete kit: +16 m/s² for up to 6 s, twice the first bottle. Takes about 24 s to refill." },
  { id: "nos-heater", cat: "extras", name: "Bottle Warmer", ar: "سخان النيترو", price: 650, desc: "Any nitrous refills in 40% less time. Does nothing without a kit." },
  // Wheels — exclusive and cosmetic. The finish goes on the car's own rim design.
  { id: "rims-steel", cat: "rims", name: "Steel Wheels", ar: "رنجات حديد", price: 120, desc: "Plain covered steelies: look slow, be quick. Cosmetic." },
  { id: "rims-silver", cat: "rims", name: "Silver Rims", ar: "رنجات فضية", price: 380, desc: "Bright cast alloy on every corner. Cosmetic." },
  { id: "rims-bronze", cat: "rims", name: "Bronze Rims", ar: "رنجات برونزية", price: 450, desc: "Matte forged bronze, not jewellery gold. Cosmetic." },
  { id: "rims-black", cat: "rims", name: "Black Rims", ar: "رنجات سوداء", price: 450, desc: "Satin black that still catches a street lamp. Cosmetic." },
  { id: "rims-white", cat: "rims", name: "White Rims", ar: "رنجات بيضاء", price: 480, desc: "Rally white: the first thing anyone sees at night. Cosmetic." },
  { id: "rims-red", cat: "rims", name: "Red Rims", ar: "رنجات حمراء", price: 520, desc: "Deep red under the arches. Cosmetic." },
  // Horns — exclusive. You press it, everybody hears it.
  { id: "horn-high", cat: "horn", name: "High Twin Horn", ar: "هرن عالي", price: 150, desc: "Two short trumpets, a third higher than stock. Small car, big mouth. Sound only." },
  { id: "horn-truck", cat: "horn", name: "Truck Horn", ar: "هرن لوري", price: 260, desc: "Far deeper than any car has a right to be. Sound only." },
  { id: "horn-air", cat: "horn", name: "Air Horn", ar: "هرن هوا", price: 420, desc: "Three trumpets on a wide open chord, the loudest of them. Sound only." },
'''),
('  id: "stock" | "sport" | "race" | "titanium" | "square" | "twin";','  id: "stock" | "sport" | "race" | "titanium" | "square" | "twin" | "oval" | "screamer";'),
after('''  "exhaust-ti": { id: "titanium", tips: 4, perSide: 1, bore: 0.058, shape: "round", finish: "titanium", pitch: 0.86, rasp: 2.3, loud: 1.75, pop: 2.4, power: 0.14, tone: { low: 0.6, mid: 1.25, high: 2.4 } },
''','''  // One big oval a side: a straight, wide bore with the silencer kept. The
  // deepest of them, and the least rasp for its volume.
  "exhaust-oval": { id: "oval", tips: 2, perSide: 1, bore: 0.086, shape: "oval", finish: "steel", pitch: 0.74, rasp: 1.15, loud: 1.45, pop: 1.6, power: 0.09, tone: { low: 2.0, mid: 1.1, high: 0.6 } },
  // A short open pipe. Small bore, no box, and pitched above the titanium.
  "exhaust-screamer": { id: "screamer", tips: 2, perSide: 1, bore: 0.056, shape: "round", finish: "titanium", pitch: 1.06, rasp: 2.2, loud: 1.9, pop: 2.6, power: 0.13, tone: { low: 0.5, mid: 1.7, high: 2.2 } },
'''),
('''export type Aspiration = "none" | "turbo" | "super" | "twin";
''','''export type Aspiration = "none" | "turbo" | "super" | "twin";

/** What a nitrous kit does: the shove in m/s², how long a full bottle
 *  lasts, and how much of it comes back each second. */
export interface NosKit { shove: number; seconds: number; refill: number }
/** The first kit, and what the engine did for everybody before there was
 *  a choice: 14 m/s² for 3 s, back in about 17. */
export const NOS_KIT: NosKit = { shove: 14, seconds: 3, refill: 0.06 };
export const NOS_BOTTLES: Readonly<Record<string, NosKit>> = {
  "nos-long": { shove: 14, seconds: 5, refill: 1 / 22 },
  "nos-shot": { shove: 20, seconds: 2.2, refill: 0.06 },
  "nos-twin": { shove: 16, seconds: 6, refill: 1 / 24 },
};

/** The finish each set of wheels puts on the car's own rim design. */
export const RIMS_OF_PART: Readonly<Record<string, WheelFinish>> = {
  "rims-steel": "steel",
  "rims-silver": "silver",
  "rims-bronze": "bronze",
  "rims-black": "black",
  "rims-white": "white",
  "rims-red": "red",
};

export type HornKind = "stock" | "high" | "truck" | "air";
export const HORN_OF_PART: Readonly<Record<string, HornKind>> = {
  "horn-high": "high",
  "horn-truck": "truck",
  "horn-air": "air",
};

/** Kilos each weight part takes off. A share of NOMINAL_CAR_KG, the way
 *  the carbon panels are, so a kilo is worth the same wherever it came from. */
export const LIGHT_KG: Readonly<Record<string, number>> = {
  "light-battery": 8,
  "light-seats": 12,
  "light-glass": 8,
  "light-strip": 22,
  "light-wheels": 10,
};
'''),
('  hasNos: boolean;\n  spoiler: boolean;','''  hasNos: boolean;
  /** The kit in the boot. Only read while hasNos is true. */
  nos: NosKit;
  /** How much of what rain takes from a tyre this one keeps: 0 is every
   *  ordinary tyre, 0.75 a rain tyre, and below 0 loses more than most. */
  wetKeep: number;
  /** Kilos taken out by the carbon and the weight parts together. */
  kgOff: number;
  horn: HornKind;
  spoiler: boolean;'''),
('  const lightness = 1 + CARBON_KG[carbonLevel] / NOMINAL_CAR_KG;','''  const kgOff =
    CARBON_KG[carbonLevel] + Object.entries(LIGHT_KG).reduce((kg, [id, v]) => kg + (has(id) ? v : 0), 0);
  const lightness = 1 + kgOff / NOMINAL_CAR_KG;'''),
('  if (has("weight")) accelMult += 0.1;\n','''  if (has("weight")) accelMult += 0.1;
  if (has("fuel-pump")) accelMult += 0.01;
  if (has("headers")) accelMult += 0.02;
  if (has("injectors")) accelMult += 0.02;
  if (has("head-port")) accelMult += 0.03;
  if (has("pistons")) accelMult += 0.03;
  if (eq.cams === "cam-race") accelMult += 0.05;
  else if (eq.cams === "cam-street") accelMult += 0.02;
'''),
after('''  else if (eq.aspiration === "twin-turbo") { aspiration = "twin"; boostMult = 0.45; topSpeedKmh += 40; spoolRate = 2.6; }
''','''  // The core scales what the turbo makes, so with no turbo it scales nothing.
  // A supercharger's gain is in accelMult, not in boost, and stays as it was.
  if (eq.cooler === "cooler-side") boostMult *= 1.05;
  else if (eq.cooler === "cooler-front") { boostMult *= 1.1; spoolRate *= 0.9; }
  else if (eq.cooler === "cooler-water") boostMult *= 1.1;
  if (has("turbo-bearing")) spoolRate *= 1.35;
'''),
('  else if (eq.brakes === "brakes-carbon") { brakeForce += 18; brakeThermalMult = 3.4; hasAbs = false; }\n','''  else if (eq.brakes === "brakes-carbon") { brakeForce += 18; brakeThermalMult = 3.4; hasAbs = false; }
  else if (eq.brakes === "brakes-street") { brakeForce += 3; brakeThermalMult = 1.2; }
  else if (eq.brakes === "brakes-track") { brakeForce += 11; brakeThermalMult = 2.3; }
  if (has("brake-lines")) brakeForce += 1;
  if (has("brake-discs")) { brakeForce += 1.5; brakeThermalMult *= 1.1; }
  if (has("brake-ducts")) brakeThermalMult *= 1.35;
'''),
('''    slipMult = 1.1;
    driftAngleMult = 1.45;
  }
''','''    slipMult = 1.1;
    driftAngleMult = 1.45;
  }
  else if (eq.tires === "tires-touring") { gripAccel += 0.7; slipMult = 0.94; wetKeep = 1 / 3; }
  else if (eq.tires === "tires-rain") { gripAccel += 0.4; wetKeep = 0.75; }
  else if (eq.tires === "tires-wide") { gripAccel += 2.2; slipMult = 0.8; topSpeedKmh -= 3; }
  else if (eq.tires === "tires-semi") { gripAccel += 3.8; slipMult = 0.66; wetKeep = -1 / 3; }
'''),
('  let driftAngleMult = 1;\n','  let driftAngleMult = 1;\n  let wetKeep = 0;\n'),
('  if (has("spoiler")) { gripAccel += 0.1; downforce += 0.8; slipMult *= 0.92; }\n','''  if (has("spoiler")) { gripAccel += 0.1; downforce += 0.8; slipMult *= 0.92; }
  if (has("aero-canards")) { downforce += 0.15; topSpeedKmh -= 1; }
  if (has("aero-skirts")) { downforce += 0.2; slipMult *= 0.96; }
  if (has("aero-splitter")) { downforce += 0.35; topSpeedKmh -= 2; }
  if (has("aero-diffuser")) downforce += 0.4;
  if (has("aero-floor")) { downforce += 0.3; topSpeedKmh += 5; }
'''),
('  else if (eq.gearbox === "gearbox-tall") { accelMult *= 0.88; topSpeedKmh += 16; }\n','''  else if (eq.gearbox === "gearbox-tall") { accelMult *= 0.88; topSpeedKmh += 16; }
  else if (eq.gearbox === "gearbox-long") { accelMult *= 0.94; topSpeedKmh += 8; }
  else if (eq.gearbox === "gearbox-street") { accelMult *= 1.08; topSpeedKmh -= 6; }
  else if (eq.gearbox === "gearbox-seq") { accelMult *= 1.2; topSpeedKmh -= 6; }
  if (has("flywheel")) accelMult *= 1.02;
'''),
('  const rollDegPerG = rollGradientFor(car.style ?? "sedan", car.kit ?? "street", has("coilovers"));\n','''  let rollDegPerG = rollGradientFor(car.style ?? "sedan", car.kit ?? "street", has("coilovers"));
  if (has("arb-front")) rollDegPerG *= 0.88;
  if (has("arb-rear")) rollDegPerG *= 0.88;
  if (has("light-glass")) rollDegPerG *= 0.96;
'''),
('  if (has("coilovers")) { understeerMult = 0.55; gripAccel += 0.4; }\n','''  if (has("coilovers")) { understeerMult = 0.55; gripAccel += 0.4; }
  // Springs are what coilovers come with: one or the other, never both.
  else if (has("springs")) { gripAccel += 0.15; rollDegPerG *= 0.85; }
  if (has("bushes")) { understeerMult *= 0.95; gripAccel += 0.2; }
  if (has("arb-front")) understeerMult *= 1.08;
  if (has("arb-rear")) { understeerMult *= 0.9; slipMult *= 1.04; }
  if (has("aero-splitter")) understeerMult *= 0.94;
'''),
('    "diff-clutch": { traction: 1.3, understeer: 0.85 },\n','    "diff-clutch": { traction: 1.3, understeer: 0.85 },\n    "diff-helical": { traction: 1.22, understeer: 0.9 },\n'),
('  if (has("rack")) steerRate = HANDLING.steerSmoothRate * 1.4;\n','''  if (has("rack")) steerRate = HANDLING.steerSmoothRate * 1.4;
  if (has("strut-brace")) steerRate *= 1.06;
  if (has("wheel-small")) steerRate *= 1.1;
  if (has("light-wheels")) steerRate *= 1.05;

  const bottle = NOS_BOTTLES[eq.bottle ?? ""];
  const nos: NosKit = { ...(bottle ?? NOS_KIT) };
  if (has("nos-heater")) nos.refill /= 0.6;
'''),
('    hasNos: has("nos"),\n','    hasNos: has("nos") || !!bottle,\n    nos,\n    wetKeep,\n    kgOff,\n    horn: HORN_OF_PART[eq.horn ?? ""] ?? "stock",\n'),
('    goldRims: has("gold-rims"),\n','    // A set of wheels bought by name goes on over the gold ones.\n    goldRims: has("gold-rims") && !RIMS_OF_PART[eq.rims ?? ""],\n'),
('    rims: car.rims,\n    rimInch','    rims: RIMS_OF_PART[eq.rims ?? ""] ?? car.rims,\n    rimInch'),
])
edit("engine.ts",[
('    if (this.nosActive) this.nosCharge = Math.max(0, this.nosCharge - dt / 3);\n    else this.nosCharge = Math.min(1, this.nosCharge + dt * 0.06);','    if (this.nosActive) this.nosCharge = Math.max(0, this.nosCharge - dt / this.tune.nos.seconds);\n    else this.nosCharge = Math.min(1, this.nosCharge + dt * this.tune.nos.refill);'),
('driveGrip + (this.nosActive ? 14 : 0);','driveGrip + (this.nosActive ? this.tune.nos.shove : 0);'),
('    const tyre = this.tune.gripAccel * this.wx.gripMult;\n','    // A rain tyre keeps some of what the water takes; a semi-slick gives up more (mods.ts, wetKeep).\n    const tyre = this.tune.gripAccel * (1 - (1 - this.wx.gripMult) * (1 - this.tune.wetKeep));\n'),
('      this.sound.setHorn(this.tune.lengthM);','      this.sound.setHorn(this.tune.lengthM, this.tune.horn);'),
('    this.sound?.setHorn(this.tune.lengthM);','    this.sound?.setHorn(this.tune.lengthM, this.tune.horn);'),
])
edit("sound.ts",[
('  setHorn(lengthM: number): void {\n    const L = Math.min(5.35, Math.max(3.95, lengthM || 4.7));\n    this.hornBase = 420 * (4.7 / L);\n  }','''  setHorn(lengthM: number, kind: "stock" | "high" | "truck" | "air" = "stock"): void {
    const L = Math.min(5.35, Math.max(3.95, lengthM || 4.7));
    // A bought horn is its own pair of trumpets: how far from the car's own
    // note, and the interval between the two.
    const [k, step] = { stock: [1, 1.2], high: [1.3, 1.26], truck: [0.56, 1.25], air: [0.8, 1.5] }[kind];
    this.hornBase = 420 * (4.7 / L) * k;
    this.hornStep = step;
    this.hornAir = kind === "air";
  }'''),
('  private hornBase = 420;\n','  private hornBase = 420;\n  private hornStep = 1.2;\n  private hornAir = false;\n'),
('    const high = low * 1.2;\n','    const high = low * this.hornStep;\n'),
('''      [high, 6, 0.42, 0.18],
    ];
''','''      [high, 6, 0.42, 0.18],
    ];
    if (this.hornAir) voices.push([low * 2, -7, 0.3, 0.12]); // the third trumpet, an octave up
'''),
])
edit("cars.ts",[
('export type WheelFinish = "silver" | "gold" | "bronze" | "steel" | "black";','export type WheelFinish = "silver" | "gold" | "bronze" | "steel" | "black" | "white" | "red";'),
('''/** The metal for a finish. A hubcap is not a rim and has none — see''','''/** Painted forged wheels: colour over metal, so no metalness and a coat's
 *  roughness. White is held under paper so a street lamp still models it. */
const whiteRimMat = new THREE.MeshStandardMaterial({ name: "rim-white", color: 0xd9dcdf, roughness: 0.34, metalness: 0.05, envMapIntensity: 0.9 });
const redRimMat = new THREE.MeshStandardMaterial({ name: "rim-red", color: 0x8e1014, roughness: 0.3, metalness: 0.1, envMapIntensity: 1 });
/** The metal for a finish. A hubcap is not a rim and has none — see'''),
('        ? blackRimMat\n        : rimMat;','        ? blackRimMat\n        : finish === "white"\n          ? whiteRimMat\n          : finish === "red"\n            ? redRimMat\n            : rimMat;'),
])
print("patched")
edit("mods.ts",[
('/** The numbers a car actually races with: its own base, plus the parts\n','''/**
 * The launch solve, remembered. It is a pure function of the car as
 * delivered, so every part the shop previews on one car asks for the same
 * answer, and solving it is by far the slowest line in computeEffects: the
 * shop's cards took a second a room without this. Keyed on every number that
 * goes in; a few hundred entries is every car stripped every way.
 */
const launchSolved = new Map<string, number>();
function launchThrustOnce(target: number, car: Parameters<typeof launchThrustFor>[1]): number {
  const key = [
    target, car.ceiling, car.gripAccel, car.downforce, car.tractionMult, car.driveShare,
    car.engine?.id, car.boostMult, car.twinTurbo,
  ].join("|");
  let v = launchSolved.get(key);
  if (v === undefined) {
    if (launchSolved.size > 400) launchSolved.clear();
    launchSolved.set(key, (v = launchThrustFor(target, car)));
  }
  return v;
}

/** The numbers a car actually races with: its own base, plus the parts
'''),
('stockPass ? 0 : launchThrustFor(car.zeroTo100s, launchCar);','stockPass ? 0 : launchThrustOnce(car.zeroTo100s, launchCar);'),
('    launchThrust = launchThrustFor(car.zeroTo100s, launchCar);','    launchThrust = launchThrustOnce(car.zeroTo100s, launchCar);'),
])
