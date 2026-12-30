import re,sys
def sub(f,pairs):
    s=open(f).read()
    for a,b in pairs:
        if s.count(a)<1: print('MISSING in',f,':',a[:90]); sys.exit(1)
        s=s.replace(a,b,1)
    open(f,'w').write(s)
# ---- cars.ts
sub('src/game/cars.ts',[
('import { createWholeCar } from "./wholecar";','import { createWholeCar } from "./wholecar";\nimport { wearWing } from "./wings";'),
('''  /** GT wing on the trunk (garage mod). */
  spoiler?: boolean;''','''  /** The rear wing bought for it: a part id (wingset.ts). It takes the place of whatever the
   *  car has on its tail (wings.ts). */
  wing?: string;
  /** That wing in forged carbon instead of the twill. */
  wingForged?: boolean;'''),
('''      whole: colors.whole, body: colors.body ?? 0x808080, lengthM: colors.lengthM, name: colors.name, trike: colors.trike,''','''      whole: colors.whole, body: colors.body ?? 0x808080, lengthM: colors.lengthM, name: colors.name, trike: colors.trike,
      wing: colors.wing, wingForged: colors.wingForged,'''),
('''  if (kit === "street" && !colors.spoiler && !colors.simple) {''','''  // What the car was built with on its tail. A bought wing takes the place of all of it, once it is here.
  const factoryWing = <T extends THREE.Object3D>(o: T): T => { o.userData.factoryWing = true; return o; };
  if (kit === "street" && !colors.simple) {'''),
('''    duck.rotation.x = -0.22;
    group.add(duck);''','''    duck.rotation.x = -0.22;
    group.add(factoryWing(duck));'''),
('''      post.position.set(sx, d.deckY + 0.14, -1.92);
      group.add(post);''','''      post.position.set(sx, d.deckY + 0.14, -1.92);
      group.add(factoryWing(post));'''),
('''    plane.position.set(0, wingY, -1.95);
    plane.rotation.x = -0.14;
    group.add(plane);''','''    plane.position.set(0, wingY, -1.95);
    plane.rotation.x = -0.14;
    group.add(factoryWing(plane));'''),
('''      endplate.position.set(sx, wingY, -1.95);
      group.add(endplate);''','''      endplate.position.set(sx, wingY, -1.95);
      group.add(factoryWing(endplate));'''),
('''      stay.rotation.x = STAY_RAKE; // swept back into the plane
      group.add(stay);''','''      stay.rotation.x = STAY_RAKE; // swept back into the plane
      group.add(factoryWing(stay));'''),
('''  // made this silhouette read as unfinished from behind. It steps aside
  // for either aftermarket wing rather than stacking with them.''','''  // made this silhouette read as unfinished from behind. It steps aside
  // for the attack kit's wing rather than stacking with it.'''),
('''  if (style === "hatch" && !colors.spoiler && !colors.raceKit) {''','''  if (style === "hatch" && !colors.raceKit) {'''),
('''    lip.rotation.x = 0.32; // follows the hatch glass down
    group.add(lip);''','''    lip.rotation.x = 0.32; // follows the hatch glass down
    group.add(factoryWing(lip));'''),
('''      fin.position.set(sx, seat - 0.05, lipZ - 0.02);
      fin.rotation.x = 0.32;
      group.add(fin);''','''      fin.position.set(sx, seat - 0.05, lipZ - 0.02);
      fin.rotation.x = 0.32;
      group.add(factoryWing(fin));'''),
('''  if (style === "zx" && !colors.spoiler && !colors.raceKit) {''','''  if (style === "zx" && !colors.raceKit) {'''),
('''      post.position.set(sx, deck + 0.05, wz);
      group.add(post);''','''      post.position.set(sx, deck + 0.05, wz);
      group.add(factoryWing(post));'''),
('''    blade.rotation.x = -0.07;
    group.add(blade);''','''    blade.rotation.x = -0.07;
    group.add(factoryWing(blade));'''),
('''    lip.position.set(0, deck + 0.15, wz - 0.19);
    group.add(lip);''','''    lip.position.set(0, deck + 0.15, wz - 0.19);
    group.add(factoryWing(lip));'''),
('''  if (!colors.simple) {
    upgradeCarShells(group, style);''','''  // The bought wing, measured on to the shells that are really there: now, and again if the modelled
  // ones take their place.
  if (colors.wing) {
    const wear = () => wearWing(group, { wing: colors.wing, wingForged: colors.wingForged });
    wear();
    group.userData.refitWing = wear;
  }
  if (!colors.simple) {
    upgradeCarShells(group, style);'''),
])
s=open('src/game/cars.ts').read();a=s.index("  // GT wing — always the player's choice");b=s.index("  // ------------------------------------------------------------ stickers\n  // The rally pack")
s=s[:a]+s[b:];assert 'colors.spoiler' not in s,re.findall('.*colors.spoiler.*',s);open('src/game/cars.ts','w').write(s)
# ---- models.ts
sub('src/game/models.ts',[('''      live.get("canopy") ?? bySlot.get("canopy")!.geometry
    );
''','''      live.get("canopy") ?? bySlot.get("canopy")!.geometry
    );
    // And a bought wing stands on the boot lid that is really there.
    (group.userData.refitWing as (() => void) | undefined)?.();
''')])
# ---- wholecar.ts
sub('src/game/wholecar.ts',[
('import { BODY_EULER_ORDER, WHEEL_EULER_ORDER } from "./suspension";','import { BODY_EULER_ORDER, WHEEL_EULER_ORDER } from "./suspension";\nimport { wearWing } from "./wings";'),
('''  trike?: boolean;
  /** The game's own ground shadow''','''  trike?: boolean;
  /** The rear wing bought for it, in place of the model's own (wings.ts). */
  wing?: string;
  wingForged?: boolean;
  /** The game's own ground shadow'''),
('''        return m;
      };
      mesh.material =''','''        return m;
      };
      // What it was in the file, for whoever has to tell the bodywork from the lamps afterwards.
      const was = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      mesh.userData.surface = was.name;
      mesh.userData.twoSided = was.side === THREE.DoubleSide;
      mesh.material ='''),
('''    if (wing) group.userData.wing = wing;
''','''    if (wing) group.userData.wing = wing;
    if (colors.wing) wearWing(group, { wing: colors.wing, wingForged: colors.wingForged, whole: colors.whole });
'''),
])
# ---- wings.ts: read the car as it will be, keep one body
sub('src/game/wings.ts',[
('''const read = new Map<string, { skin: Skin; seat: Seat }>();''','''/** The last body measured: a shop trying eight wings on one car reads it once. */
let read: { body: string; skin: Skin; seat: Seat } | null = null;'''),
('''      let car = read.get(body);
      if (!car) {
        const skin = skinOf(group, wearer.whole);
        read.set(body, (car = { skin, seat: findSeat(skin) }));
      }
      const fit = fitWing(model, car.skin, car.seat);''','''      if (read?.body !== body) {
        const skin = skinOf(group, wearer.whole);
        read = { body, skin, seat: findSeat(skin) };
      }
      const fit = fitWing(model, read.skin, read.seat);'''),
('''  const at = new THREE.Matrix4(), v = [''','''  const necks = whole ? LEFT_BEHIND[whole] : undefined;
  const at = new THREE.Matrix4(), v = ['''),
('''          const up = (v[1].z''','''          if (necks && name === "carbon" && v.every((p) => isNeck(p, necks))) continue;
          const up = (v[1].z'''),
('''/** The body without the uprights that belonged to the wing just taken off. */''','''const isNeck = (p: THREE.Vector3, [x, half, y, z]: readonly [number, number, number, number]) =>
  Math.abs(Math.abs(p.x) - x) < half && p.y > y && p.z < z;

/** The body without the uprights that belonged to the wing just taken off. */'''),
('''  const [x, half, y, z] = cut;
  const p = new THREE.Vector3(), at = new THREE.Matrix4();
''','''  const p = new THREE.Vector3(), at = new THREE.Matrix4();
  group.updateMatrixWorld(true);
'''),
('''        inside[i] = Math.abs(Math.abs(p.x) - x) < half && p.y > y && p.z < z ? 1 : 0;''','''        inside[i] = isNeck(p, cut) ? 1 : 0;'''),
])
# ---- engine.ts, attract callers
s=open('src/game/engine.ts').read()
assert s.count('spoiler: this.tune.spoiler,')==2
s=s.replace('spoiler: this.tune.spoiler,','wing: this.tune.wing,\n      wingForged: this.tune.wingForged,',1).replace('spoiler: this.tune.spoiler,','wing: this.tune.wing,\n        wingForged: this.tune.wingForged,',1)
s=s.replace('        spoiler: def.bodyStyle === "gtr",\n','')
s=s.replace('''import { solveWing } from "./aero";''','''import { airbrake, solveWing } from "./aero";''')
s=s.replace('''    const drag = 0.0012 * p.speed * p.speed * this.tow.drag + 1.2;
''','''    // The wing that stands up under the brakes is air, not tyre: it is counted here, and nowhere
    // the tyres' share is asked for.
    const drag = 0.0012 * p.speed * p.speed * this.tow.drag + 1.2;
    const slowing = braking + airbrake(this.tune.airbrake, press, p.speed);
''')
a='p.speed = Math.max(0, p.speed + (accel - braking - drag * (this.throttle ? 0.35 : 1)) * dt);';assert a in s;s=s.replace(a,a.replace('- braking','- slowing'))
a='aLong: accel - braking - drag * (this.throttle ? 0.35 : 1),';assert a in s;s=s.replace(a,a.replace('- braking','- slowing'))
open('src/game/engine.ts','w').write(s)
f='src/app/(en)/race/RaceClient.tsx';s=open(f).read();s=s.replace('            spoiler: tune.spoiler,\n','            wing: tune.wing,\n            wingForged: tune.wingForged,\n').replace('                  spoiler: false,\n','');open(f,'w').write(s)
# ---- aero.ts
s=open('src/game/aero.ts').read()
s+='''
/**
 * What the raised wing is worth as a brake, in m/s².
 *
 * `quoted` is the shop's figure: the braking it adds at downforceRefSpeed
 * with the pedal to the floor. It is air, so it goes with the square of the
 * speed like the downforce does, up to half as much again on the fastest
 * cars, and it is worth nothing in a car park. Added beside the drag, not to
 * the brakes: it asks nothing of the tyres.
 */
export function airbrake(quoted: number, brake: number, speed: number): number {
  if (!(quoted > 0)) return 0;
  const v = speed / H.downforceRefSpeed;
  return quoted * Math.min(1, Math.max(0, brake)) * Math.min(1.5, v * v);
}
'''
s=s.replace('''// at a second threshold invented here.
''','''// at a second threshold invented here.
//
// The Active Air-Brake Wing in the shop (wingset.ts) is tilted by the same
// solver and adds what `airbrake` says while it stands up.
''');open('src/game/aero.ts','w').write(s)
