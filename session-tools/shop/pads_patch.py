import sys
R=sys.argv[1].rstrip("/")+"/src/game/"
def edit(f,pairs):
    s=open(R+f).read()
    for a,b in pairs:
        assert s.count(a)==1,(f,s.count(a),a[:90]); s=s.replace(a,b)
    open(R+f,"w").write(s)
edit("brakes.ts",[
('import { HANDLING as H } from "./handling";\n','import { HANDLING as H } from "./handling";\nimport { biteNow, padFade, rearCost, warmFace, type PadSpec } from "./pads";\n'),
('  hasAbs: boolean;\n}','  hasAbs: boolean;\n  /** The pads (pads.ts). Without them the solver is the plain one the\n   *  engine ports mirror: full bite at any temperature. */\n  pad?: PadSpec;\n}'),
('  pulse: number;\n}','  pulse: number;\n  /** The pads\' own face, °C above ambient: what decides their bite. */\n  face?: number;\n}'),
('/** m/s² the engine holds','''/**
 * What the pads are worth at this instant: the kit's force with their bite
 * and their fade in it, and the tune as the tyres' ceiling should see it.
 *
 * With a pad fitted, fade reaches the ceiling as well as the pedal. The
 * pads' share of a stop is theirs to lose, and with brakes this strong a
 * fade that only shortened the pedal was one nobody could ever feel.
 */
function working(s: BrakeState, tune: BrakeTune): { fade: number; force: number; tune: BrakeTune; keep: number } {
  const p = tune.pad;
  if (!p) {
    const fade = fadeAt(s.temp);
    return { fade, force: tune.brakeForce * (1 - fade), tune, keep: 1 };
  }
  const fade = padFade(p, s.temp);
  const force = tune.brakeForce * biteNow(p, s.face ?? 0) * (1 - fade);
  return { fade, force, tune: { ...tune, brakeForce: force }, keep: rearCost(p) };
}

/** m/s² the engine holds'''),
('  const ceiling = brakeCeiling(i.tune, Math.min(1, Math.max(0, i.latDemand)), i.grip) * H.brakeLockMargin;\n  const pads = i.tune.brakeForce * (1 - fadeAt(s.temp));\n','  const w = working(s, i.tune);\n  const ceiling = brakeCeiling(w.tune, Math.min(1, Math.max(0, i.latDemand)), i.grip) * w.keep * H.brakeLockMargin;\n  const pads = w.force;\n'),
('  const ceiling = brakeCeiling(tune, Math.min(1, Math.max(0, i.latDemand)), i.grip);\n','  const w = working(s, tune);\n  const ceiling = brakeCeiling(w.tune, Math.min(1, Math.max(0, i.latDemand)), i.grip) * w.keep;\n'),
('  const fade = fadeAt(s.temp);\n  // Pad force','  const fade = w.fade;\n  // Pad force'),
('  const padForce = tune.brakeForce * (1 - fade);\n\n','  const padForce = w.force;\n\n'),
('  if (s.temp < 0) s.temp = 0;\n','  if (s.temp < 0) s.temp = 0;\n  if (tune.pad) s.face = warmFace(s.face ?? 0, decel * padShare, i.speed, dt);\n'),
('  const flat = tune.gripAccel * H.brakeGripK + tune.brakeForce * H.brakePadK;\n  const weight','  const flat = tune.gripAccel * H.brakeGripK + w.tune.brakeForce * H.brakePadK;\n  const weight'),
('  const spare = Math.max(0, 1 - Math.min(1, demand / Math.max(ceiling, 1e-3)));\n','''  // A rear-biased pad keeps turning the car after the fronts have run out:
  // it is the back that is sliding, and that is what it was bought for.
  const rear = tune.pad?.rear ?? 0;
  const spare = Math.max(rear * 0.35, 1 - Math.min(1, demand / Math.max(ceiling, 1e-3)));
'''),
('    spare *\n    (1 - s.lock) *','    spare *\n    (1 + rear) *\n    (1 - s.lock) *'),
])
edit("engine.ts",[('      hasAbs: this.tune.hasAbs,\n','      hasAbs: this.tune.hasAbs,\n      pad: this.tune.pad,\n')])
edit("mods.ts",[
('  | "cooler"\n  | "cams"','  | "pads"\n  | "cooler"\n  | "cams"'),
('  "cooler",\n  "cams",\n  "bottle",','  "pads",\n  "cooler",\n  "cams",\n  "bottle",'),
('  // Brake extras — additive, they work with any pads and any discs.\n','''  // Pads — exclusive, and separate from the kits above: a kit is how much the
  // brakes can do, a pad is how they behave (pads.ts). The figures are the
  // game's own stops, not the brochure's: tests/pads.mjs reads them back.
  // The free one is what every car has already, and what an empty slot means.
  { id: "pads-street", cat: "pads", name: "Street Organic Pads", ar: "فحمات شارع", price: 0, desc: "@@street" },
  { id: "pads-ceramic", cat: "pads", name: "Ceramic Pads", ar: "فحمات سيراميك", price: 260, desc: "@@ceramic" },
  { id: "pads-sport", cat: "pads", name: "Sport Semi-Metal Pads", ar: "فحمات رياضية", price: 480, desc: "@@sport" },
  { id: "pads-drift", cat: "pads", name: "Drift Rear Pads", ar: "فحمات تفحيط", price: 540, desc: "@@drift" },
  { id: "pads-track", cat: "pads", name: "Track Pads", ar: "فحمات حلبة", price: 880, desc: "@@track" },
  { id: "pads-endurance", cat: "pads", name: "Endurance Pads", ar: "فحمات تحمّل", price: 1250, desc: "@@endurance" },
  // Brake extras — additive, they work with any pads and any discs.
'''),
('  brakeThermalMult: number;\n  /** Anti-lock','  brakeThermalMult: number;\n  /** The pads in the calipers: bite, warm-up and fade. See pads.ts. */\n  pad: PadSpec;\n  /** Anti-lock'),
('    brakeThermalMult,\n    hasAbs,','    brakeThermalMult,\n    pad: PADS[eq.pads ?? ""] ?? STREET_PAD,\n    hasAbs,'),
('import { writeJSON } from "./storage";\n','import { PADS, STREET_PAD, type PadSpec } from "./pads";\nimport { writeJSON } from "./storage";\n'),
('/** True for a part that came with the car and can only be replaced. */','''/**
 * What an EMPTY slot is running, where the shop sells the same thing by name.
 * Not in a save and never bought: a car with nothing in "pads" is on the
 * street pads, so the shop shows them fitted instead of offering them, and
 * choosing them again just takes the other set off.
 */
export const SLOT_DEFAULT: Readonly<Partial<Record<ExclusiveCat, string>>> = {
  pads: "pads-street",
  carbon: "carbon-none",
};

/** True for a part that came with the car and can only be replaced. */'''),
])
