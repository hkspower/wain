# makes p3 (handling) out of p2 (grip): run again after any change to p2
import shutil, os, subprocess
B='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/bodyroll'
os.makedirs(B+'/p3',exist_ok=True)
for d in ['src','tests','tools','scripts','unreal']:
    shutil.rmtree(f'{B}/p3/{d}',ignore_errors=True); shutil.copytree(f'{B}/p2/{d}',f'{B}/p3/{d}')
for f in os.listdir(B+'/p2'):
    if f.endswith(('.json','.ts','.mjs')): shutil.copy(f'{B}/p2/{f}',f'{B}/p3/{f}')
for l in ['public','node_modules','server']:
    if not os.path.lexists(f'{B}/p3/{l}'): os.symlink(f'../repo/{l}',f'{B}/p3/{l}')
os.chdir(B+'/p3')
shutil.copy(B+'/stage/steering.ts','src/game/steering.ts')
if os.path.exists(B+'/stage/handling-accuracy.mjs'): shutil.copy(B+'/stage/handling-accuracy.mjs','tests/handling-accuracy.mjs')
def edit(p,pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a[:90]); s=s.replace(a,b)
    open(p,'w').write(s)
edit('src/game/chassis.ts',[
('''import type { KitLevel } from "./mods";
''','''import type { KitLevel } from "./mods";
import type { SteerSpec } from "./steering";
'''),
('''const stiffness = (kit''','''/** How each body answers the wheel: quick, push, loose, tuck (steering.ts).
 *  A pickup is a long wheelbase on soft bushes; a hatch is short, light and
 *  steers with the wheels that pull it; three wheels turn on one tyre at the
 *  front, which bites at once and has no partner to share the work with. */
const STEER_BODY: Record<RollStyle, SteerSpec> = {
  pickup: { quick: 0.76, push: 1.3, loose: 1.15, tuck: 0.03 },
  suv: { quick: 0.82, push: 1.35, loose: 0.7, tuck: 0.03 },
  sedan: { quick: 0.96, push: 1.15, loose: 0.8, tuck: 0.05 },
  hatch: { quick: 1.12, push: 1.05, loose: 1.1, tuck: 0.1 },
  pony: { quick: 0.92, push: 1.05, loose: 1.4, tuck: 0.05 },
  zx: { quick: 1.04, push: 1, loose: 0.9, tuck: 0.05 },
  rx7: { quick: 1.12, push: 0.8, loose: 1.3, tuck: 0.08 },
  gtr: { quick: 1.04, push: 1.05, loose: 0.75, tuck: 0.05 },
  super: { quick: 1.1, push: 0.9, loose: 1.05, tuck: 0.07 },
  trike: { quick: 1.2, push: 1.5, loose: 1.1, tuck: 0.05 },
};
/** Where a car is not its body: a V12 over the front wheels runs wide, an
 *  engine behind the back ones swings when the foot comes off. */
const STEER_CAR: Readonly<Record<string, Partial<SteerSpec>>> = {
  "sahara-v12": { push: 1.35, loose: 1.1, tuck: 0.04 },
  "falcon-720": { push: 0.75, loose: 1.6, tuck: 0.13 },
  "zeta-300-gtr": { push: 0.85, loose: 0.7 },
  "wain-special": { quick: 0.86, push: 1.2 },
};

/** How this car answers the wheel. Heavier is slower to; its kit and its
 *  coilovers are not in it, because the rack and the springs already are. */
export function steerSpecFor(car: RollCar = {}): SteerSpec {
  const style: RollStyle = car.trike ? "trike" : car.style ?? "sedan";
  const b = { ...STEER_BODY[style], ...STEER_CAR[car.id ?? ""] };
  const load = (KERB_KG[car.id ?? ""] ?? BODY[style].kg) / BODY[style].kg;
  return { ...b, quick: b.quick / Math.sqrt(load) };
}

const stiffness = (kit'''),
])
edit('src/game/mods.ts',[
('import { rollSpecFor, type RollSpec } from "./chassis";','import { rollSpecFor, steerSpecFor, type RollSpec } from "./chassis";\nimport type { SteerSpec } from "./steering";'),
('''  /** The tyre fitted: how''','''  /** How it answers the wheel, and which end goes first (steering.ts). */
  steer: SteerSpec;
  /** The tyre fitted: how'''),
('''    tyre: tyreOf(eq.tires),
''','''    steer: steerSpecFor(car),
    tyre: tyreOf(eq.tires),
'''),
])
edit('src/game/mods.ts',[('''  // genuine upgrade whatever the base becomes. 1.4x of 13 is 18.2, which
  // is 127 ms to 90% against the standard rack's 177.''','''  // genuine upgrade whatever the base becomes. How long a car takes to
  // answer is its own as well (steering.ts): on the saloon, 160 ms to 90%
  // against the standard rack's 200.''')])
edit('src/game/mods.ts',[('Steering answers 1.4× faster: 127 ms to bite instead of 177. Quick hands, quick car.','The wheel answers a quarter quicker: about 160 ms to bite instead of 200 on the saloon. Quick hands, quick car.')])
edit('src/game/tyres.ts',[
('''  drive: Drivetrain;
  tyre: Tyre;
}
''','''  drive: Drivetrain;
  tyre: Tyre;
  /** Which end of this car goes first (steering.ts SteerSpec). */
  push?: number;
  loose?: number;
}
'''),
('''    TAIL_BY_DRIVE[i.drive] *
    live;''','''    TAIL_BY_DRIVE[i.drive] *
    (i.loose ?? 1) *
    live;'''),
('''    hold: BITE * (1 - (1 - i.tyre.slide) * s.over),''','''    hold: BITE * (1 - (1 - i.tyre.slide) * s.over * (i.push ?? 1)),'''),
('''  /** Smoothed steering, -1..1: full lock asks for all the grip there is. */''','''  /** The share of its grip the steering asks for, -1..1. */'''),
])
edit('src/game/engine.ts',[
('import { BITE, newSlipState, solveSlip, wetGrip, type SlipResult } from "./tyres";\n','import { stepSteering } from "./steering";\nimport { BITE, newSlipState, wetGrip, type SlipResult } from "./tyres";\n'),
('''    // The smoother chases the driver's input at the rack's own rate. The
    // caster is what a released wheel does ON TOP of that: a real one is
    // self-aligning torque from the front tyres, so it grows with road
    // speed and is worth nothing standing still. Scaled by how far the
    // driver has LET GO — full when the input is centred, none when they
    // are holding lock — because a caster fights the hands rather than
    // helping them, and a car that centres itself while you are steering
    // is a car with a fault.
    const caster =
      HANDLING.casterRate *
      Math.min(1, p.speed / HANDLING.casterRefSpeed) *
      (1 - Math.min(1, Math.abs(this.steer)));
    this.steerSmooth +=
      (this.steer - this.steerSmooth) *
      Math.min(1, dt * (this.tune.steerRate + caster));
    this.slipOut = solveSlip(this.slip, {
      dt,
      steer: this.steerSmooth,
      speed: p.speed,
      grip,
      curvature: this.curvature,
      wetness: this.wx.wetness,
      rearLight: load.rearLight,
      wheelspin: this.wheelspin,
      drive: this.tune.drive,
      tyre: this.tune.tyre,
    });
''','''    // The hands, the rack, the tyres and the turn itself are steering.ts,
    // so the whole way from a key to a place on the road can be measured
    // for every car without a browser (tests/handling-accuracy.mjs).
'''),
('''    const yawRateMax =
      Math.min(1.6, grip / Math.max(p.speed, 2)) *
      (1 - 0.35''','''    const turnScale =
      (1 - 0.35'''),
('''      load.steerScale *
      // Dirty air.''','''      load.steerScale *
      // Off the gas the nose tucks in, on some cars more than others.
      (1 + this.tune.steer.tuck * Math.min(1, load.rearLight / 0.1) * (1 - this.throttle)) *
      // Dirty air.'''),
('''      // Asked for more than they have, the fronts slide a little and the
      // car runs wide until the driver takes some lock off (tyres.ts).
      this.slipOut.hold *
''',''),
('''    this.heading += this.steerSmooth * yawRateMax * dt;
''','''    const steered = stepSteering(this, this.slip, {
      dt,
      want: this.steer,
      button: this.steerIsButton,
      speed: p.speed,
      grip,
      rate: this.tune.steerRate,
      spec: this.tune.steer,
      tyre: this.tune.tyre,
      drive: this.tune.drive,
      curvature: this.curvature,
      slipMult: this.tune.slipMult,
      wetness: this.wx.wetness,
      rearLight: load.rearLight,
      wheelspin: this.wheelspin,
      tail: this.driftYaw,
      scale: turnScale,
    });
    this.slipOut = steered.slip;
'''),
('''    // Caster self-centering when the wheel is released
    if (Math.abs(this.steer) < 0.1) {
      this.heading -= this.heading * Math.min(1, dt * 2.4);
    }
    this.heading = THREE.MathUtils.clamp(this.heading, -0.45, 0.45);
''',''),
('''      this.heading += bk.yaw * (1 - 0.05 / Math.abs(bk.rotate)) * dt;
''','''      this.heading += bk.yaw * (1 - 0.05 / Math.abs(bk.rotate)) * dt;
      this.heading = THREE.MathUtils.clamp(this.heading, -HANDLING.headingClamp, HANDLING.headingClamp);
'''),
('''    // --- Centrifugal push: sweepers shove the car toward the outside,
    // demanding counter-steer at speed.
    const curvature = this.curvatureAt(p.s);
    const pushAccel = THREE.MathUtils.clamp(
      curvature * p.speed * p.speed * 0.22 * this.tune.slipMult,
      -8,
      8
    );
    this.slipVel += (pushAccel - this.slipVel * 2.5) * dt;
    this.curvature = curvature;

    // Sideways tires translate less of the heading into lateral travel —
    // the body hangs out while the trajectory stays controllable.
    const driftScrub = 1 - 0.5 * Math.min(1, Math.abs(this.driftYaw) / 0.5);
    p.lat += (Math.sin(this.heading) * p.speed * driftScrub + this.slipVel) * dt;
''','''    // --- Across the road: where the nose is pointing, and the push of the
    // bend, which shoves the car toward the outside and wants steering
    // against at speed (steering.ts).
    this.curvature = this.curvatureAt(p.s);
    const driftScrub = 1 - 0.5 * Math.min(1, Math.abs(this.driftYaw) / 0.5);
    p.lat += steered.across;
'''),
('''  private steerSmooth = 0;
  private slipVel = 0;''','''  steerSmooth = 0;
  slipVel = 0;'''),
('''  private heading = 0;
''','''  heading = 0;
'''),
('''  private get handbrake(): boolean {''','''  /** A key or a touch button has two positions; a stick has all of them. */
  private get steerIsButton(): boolean {
    return this.pad.steer === 0 && Math.abs(this.steer) === 1;
  }

  private get handbrake(): boolean {'''),
])
edit('package.json',[('''    "test:grip":''','''    "test:handling-accuracy": "node --experimental-strip-types --import ./tools/parity/ts-resolve.mjs tests/handling-accuracy.mjs",
    "test:grip":''')])
s=open('tests/README.md').read(); i=s.index("## braking.mjs and racebrakes.mjs")
s=s[:i]+"""## handling-accuracy.mjs — every car goes where it is pointed

Needs no browser. All seventeen cars, at 60, 120 and 200 km/h and near their own
top speed, at 30, 60 and 120 frames a second, on a key or a phone button: off
the line in a long bend, a lane change, hands off, letting go, a tap. Each has a
limit no car may pass. It also fails if the cars stop feeling different.

```bash
npm run test:handling-accuracy
```

"""+s[i:]
open('tests/README.md','w').write(s)
print('p3 made')
