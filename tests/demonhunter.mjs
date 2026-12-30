// Demon Hunter, Demon Hunter's own body, measured on the car the game builds.
//
//   npm run test:demonhunter      (no browser, no dev server)
//
// The body is a finished model (public/models/whole-demon.glb, made by
// tools/blender/build_demon_hunter.py) on the three wheels the game drives.
// A model file cannot be wrong in the ways a built car can, and is wrong in
// ways a built car cannot, so this asks:
//
//   wheels    three of them, one steering on the centreline, each standing on
//             the road at its own size, 1.72 and 1.4 times the fleet's tyre
//   clear     no part of the body is ever inside a tyre: at every steering
//             angle the car has, dived, squatted and rolled to its limits
//   seen      the nose tyre stands in the open, and its rim has a face on
//             both sides of it
//   marked    the horned mark on all four sides, facing out, with nothing
//             in front of it
//   solid     nothing is built inside out. The game draws the outside of a
//             triangle only, so a part turned the wrong way is a hole
//   cockpit   from the driver's eyes the road shows through the glass and
//             not through the floor
//   facts     the exhaust flames leave the pipes, the cameras are where the
//             tyre does not block them
//   wing      the horned wing is a part of its own on the necks, and tilts up
//             as an airbrake the way the engine tilts it
//   bought    gold rims the player paid for beat the factory black
//   weight    light enough for a phone
import * as THREE from "three";
import { readFileSync, statSync } from "node:fs";
import "./lib/dom-stub.mjs";

// The loader fetches the model as a page would; here the page is this folder.
process.env.NEXT_PUBLIC_ASSET_BASE = "http://assets.test";
const realFetch = globalThis.fetch;
globalThis.fetch = (req, init) => {
  const url = typeof req === "string" ? req : req.url;
  if (!url.startsWith("http://assets.test/")) return realFetch(req, init);
  try {
    return Promise.resolve(new Response(readFileSync("public" + new URL(url).pathname)));
  } catch {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
};
globalThis.ProgressEvent ??= class extends Event { constructor(type, init) { super(type); Object.assign(this, init); } };
const { createCar, TRIKE_FRONT_R, TRIKE_REAR_R } = await import("../src/game/cars.ts");
const { CARS, computeEffects, freshBuild, rollSpecFor, diveMaxFor } = await import("../src/game/mods.ts");
const { solveSuspension } = await import("../src/game/suspension.ts");
const { ATTITUDE, shellShift } = await import("../src/game/attitude.ts");
const { HANDLING } = await import("../src/game/handling.ts");

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const ID = "black-demon";
const record = CARS.find((c) => c.id === ID);
const FILE = `public/models/${record.whole}.glb`;

/** The car as the engine builds it for a player (engine.ts), once its model is in. */
const build = async (extra = {}) => {
  const tune = computeEffects({ kd: 0, cars: [ID], car: ID, builds: { [ID]: freshBuild(ID) } });
  const g = createCar({
    body: tune.paint, style: tune.bodyStyle, goldRims: tune.goldRims, rims: tune.rims, livery: tune.livery, trike: tune.trike,
    whole: tune.whole, wholePackWheels: tune.wholePackWheels, face: tune.face, kit: tune.kit, raceKit: tune.raceKit,
    finish: tune.finish, lengthM: tune.lengthM, widthMul: tune.widthMul, name: tune.carName, ...extra,
  });
  for (let i = 0; i < 200 && !g.userData.wholeCarVerdict; i++) await new Promise((r) => setTimeout(r, 50));
  g.updateMatrixWorld(true);
  return g;
};

const car = await build();
console.log(`model      ${car.userData.wholeCar}: ${car.userData.wholeCarVerdict}  ` +
  check(car.userData.wholeCarVerdict === "loaded" && car.userData.wholeCar === "whole-demon", `the car did not take its own body (${car.userData.wholeCar}: ${car.userData.wholeCarVerdict})`));

const wheels = car.userData.wheels;
const isWheel = (o) => { for (let p = o; p; p = p.parent) if (wheels.includes(p)) return true; return false; };
const body = [];
const rubber = [];
car.traverse((o) => {
  if (!o.isMesh || o.userData.noShadow) return;
  if (isWheel(o)) { if (o.userData.wheelPart === "tire") rubber.push(o); } else body.push(o);
});
const nameOf = (o) => (o.material?.name ?? "").split(".")[0];
const V = new THREE.Vector3();

// ---- wheels ---------------------------------------------------------
{
  const R = car.userData.wheelR;
  const r = wheels.map((w) => R * (w.userData.rMul ?? 1));
  // The fleet's tyre on this car: its own rolling radius over the multiplier it is built at.
  const fleet = r[1] / TRIKE_REAR_R;
  const plan = car.userData.wheelPlan;
  console.log(`wheels     ${wheels.length}, radii ${r.map((x) => x.toFixed(3)).join(" / ")} m, plan ${JSON.stringify(plan)}  ` +
    check(wheels.length === 3 && plan.front === 1 && Math.abs(wheels[0].position.x) < 0.001 && wheels[1].position.x < -0.9 && wheels[2].position.x > 0.9,
      "it is not one steering wheel on the centreline and two driven ones behind, -x then +x"));
  console.log(`sizes      nose ${(r[0] / fleet).toFixed(2)}x and rear ${(r[1] / fleet).toFixed(2)}x the fleet's tyre  ` +
    check(Math.abs(r[0] / fleet - TRIKE_FRONT_R) < 0.02 && Math.abs(r[1] - r[2]) < 1e-4,
      `the nose tyre is ${(r[0] / fleet).toFixed(2)}x the fleet's, not ${TRIKE_FRONT_R}`));
  const low = rubber.map((t) => new THREE.Box3().setFromObject(t).min.y);
  const worst = Math.max(...low.map(Math.abs));
  console.log(`on road    the lowest point of a tyre is ${(worst * 1000).toFixed(1)} mm off it  ` + check(worst < 0.004, `a tyre is ${(worst * 1000).toFixed(0)} mm off the road`));
}

// ---- clear: steering, dive and roll ---------------------------------
{
  const sizes = wheels.map((w, i) => {
    const b = new THREE.Box3().setFromObject(rubber.find((t) => { for (let p = t; p; p = p.parent) if (p === w) return true; return false; }));
    return { r: car.userData.wheelR * (w.userData.rMul ?? 1), half: (b.max.x - b.min.x) / 2, i };
  });
  // The body's points near any tyre, in the car's own frame.
  const near = [];
  for (const o of body) {
    const p = o.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      if (wheels.some((w, k) => V.distanceTo(w.position) < sizes[k].r + 0.35)) near.push([V.clone(), nameOf(o)]);
    }
  }
  // The furthest this car itself ever goes over, as it is sold: the top of a flick.
  const roll = rollSpecFor(record).max * ATTITUDE.rollOver, dive = diveMaxFor(record.trike);
  const rest = wheels.map((w) => w.position.y), restX = wheels.map((w) => w.position.x);
  let poses = 0, worst = Infinity, where = "";
  for (const steer of [-0.48, -0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36, 0.48]) {
    for (const pitch of [-dive, 0, dive]) for (const lean of [-roll, 0, roll]) {
      const shift = shellShift({ roll: lean, pitch, rollVel: 0, pitchVel: 0, sway: 0 }, rollSpecFor(record));
      const solved = solveSuspension({ roll: lean, pitch, shift, wheels: wheels.map((w, i) => ({ x: restX[i], z: w.position.z, restY: rest[i] })) });
      wheels.forEach((w, i) => { w.position.x = solved[i].x; w.position.y = solved[i].y; w.rotation.set(0, i === 0 ? steer : 0, solved[i].camber); w.updateMatrix(); });
      poses++;
      const back = wheels.map((w) => w.matrix.clone().invert());
      for (const [p, n] of near) for (const s of sizes) {
        V.copy(p).applyMatrix4(back[s.i]);
        if (Math.hypot(V.y, V.z) < 0.13) continue; // the hub itself, where the axle goes in and the wheel turns about it
        // How far outside the tyre's cylinder: negative is inside it.
        const gap = Math.max(Math.abs(V.x) - s.half, Math.hypot(V.y, V.z) - s.r);
        if (gap < worst) { worst = gap; where = `${n} at the ${s.i ? "rear" : "nose"} tyre, steer ${(steer * 57.3).toFixed(0)} deg, pitch ${(pitch * 57.3).toFixed(1)}, roll ${(lean * 57.3).toFixed(1)}`; }
      }
    }
  }
  wheels.forEach((w, i) => { w.position.x = restX[i]; w.position.y = rest[i]; w.rotation.set(0, 0, 0); });
  car.updateMatrixWorld(true);
  console.log(`clear      ${poses} poses: the body comes no closer than ${(worst * 1000).toFixed(0)} mm to a tyre (${where})  ` +
    check(worst > 0.001, `the body is ${(-worst * 1000).toFixed(0)} mm inside a tyre: ${where}`));
}

// ---- rays, from here on ---------------------------------------------
// Against double-sided copies, so a ray also stops at the back of a triangle and says that it did.
const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const all = [];
car.traverse((o) => {
  if (!o.isMesh || !o.visible || o.userData.noShadow || (o.material?.transparent && nameOf(o) !== "glass" && !o.material.transmission)) return;
  const c = new THREE.Mesh(o.geometry, both);
  c.matrixWorld.copy(o.matrixWorld); c.matrixAutoUpdate = false;
  c.userData = { of: nameOf(o), wheel: isWheel(o), part: o.userData.wheelPart, lamp: o.material === car.userData.tailMat };
  c.geometry.computeBoundingSphere();
  all.push(c);
});
const ray = new THREE.Raycaster();
const first = (from, dir, far = 60, list = all) => { ray.set(from, dir); ray.far = far; return ray.intersectObjects(list, false)[0]; };
const isBack = (h, dir) => h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(dir) > 0;

// ---- seen: the nose tyre and its two faces --------------------------
{
  const hub = wheels[0].getWorldPosition(new THREE.Vector3());
  let rays = 0, hit = 0;
  for (const dx of [-0.12, 0, 0.12]) for (const dy of [-0.3, -0.1, 0.1, 0.3]) {
    rays++;
    const h = first(new THREE.Vector3(hub.x + dx, hub.y + dy, hub.z + 6), new THREE.Vector3(0, 0, -1));
    if (h?.object.userData.part === "tire") hit++;
  }
  const faces = [1, -1].map((side) => {
    let n = 0;
    for (let a = 0; a < 40; a++) for (const rr of [0.12, 0.17]) {
      const t = (a / 40) * Math.PI * 2;
      const h = first(new THREE.Vector3(hub.x + side * 3, hub.y + Math.cos(t) * rr * 1.55, hub.z + Math.sin(t) * rr * 1.55), new THREE.Vector3(-side, 0, 0));
      if (h?.object.userData.part === "alloy") n++;
    }
    return n;
  });
  console.log(`seen       ${hit} of ${rays} rays from ahead meet the nose tyre first; spokes meet ${faces.join(" and ")} of 80 rays from its two sides  ` +
    check(hit === rays, `only ${hit} of ${rays} rays from ahead reach the nose tyre`) + " " +
    check(Math.min(...faces) > 12, `one side of the nose wheel is an empty barrel (${faces.join(" / ")})`));
}

// ---- marked: four sides ---------------------------------------------
{
  const tri = [];
  for (const o of body) {
    const mark = nameOf(o) === "mark", lamp = o.material === car.userData.tailMat;
    if (!mark && !lamp) continue;
    const p = o.geometry.getAttribute("position"), ix = o.geometry.index;
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(t + k)).applyMatrix4(o.matrixWorld));
      const mid = a.clone().add(b).add(c).divideScalar(3), n = b.clone().sub(a).cross(c.clone().sub(a)), area = n.length() / 2;
      const side = mark ? (mid.x > 0.5 ? "left flank" : mid.x < -0.5 ? "right flank" : "bonnet") : Math.abs(mid.x) < 0.14 && mid.y < 1 ? "tail" : null;
      if (side && area > 1e-7) tri.push({ side, mid, n: n.normalize(), area, y: [a, b, c] });
    }
  }
  const out = { "left flank": [1, 0, 0], "right flank": [-1, 0, 0], bonnet: [0, 1, 0], tail: [0, 0, -1] };
  for (const [side, d] of Object.entries(out)) {
    const mine = tri.filter((t) => t.side === side), dir = new THREE.Vector3(...d), area = mine.reduce((s, t) => s + t.area, 0);
    let away = 0, hidden = 0;
    for (const t of mine) {
      if (t.n.dot(dir) < 0.2) away += t.area;
      const h = first(t.mid.clone().addScaledVector(t.n, 0.0005), t.n, 1.2);
      // The mark's own eyes and teeth lie on it: they are the drawing, not something in front of it.
      if (h && h.distance > 0.006) hidden += t.area;
    }
    const box = new THREE.Box3().setFromPoints(mine.flatMap((t) => t.y)), s = box.getSize(V.clone()), long = side === "bonnet" ? s.z : s.y;
    console.log(`  ${side.padEnd(12)} ${long.toFixed(2)} m, ${(area * 1e4).toFixed(0)} cm2, ${((100 * away) / area || 0).toFixed(0)}% facing in, ${((100 * hidden) / area || 0).toFixed(0)}% behind something  ` +
      check(mine.length > 0 && long > 0.17, `no horned mark on the ${side}`) + " " +
      check(away < area * 0.02 && hidden < area * 0.05, `the ${side}'s mark is ${((100 * away) / area).toFixed(0)}% turned inwards and ${((100 * hidden) / area).toFixed(0)}% covered`));
  }
}

// ---- solid: nothing inside out --------------------------------------
{
  // A back met first is a hole only if there is no front close behind it: the black inside of the
  // shell lies just under the paint and across every recess in it (lamps, mouth, deck), and the
  // game never draws it from out here.
  let hits = 0, backs = 0;
  const by = {};
  const eyes = [[4.5, 1.6, 6.5], [-4.5, 1.2, 6], [0, 1.1, 8.5], [8, 0.9, -0.3], [-8, 1.4, 0], [4.5, 1.9, -6.5], [-3.5, 1, -7], [0, 3.4, -7.6], [0.4, 9, 1]];
  for (const e of eyes) {
    const from = new THREE.Vector3(...e), to = new THREE.Vector3(0, 0.55, 0), f = to.clone().sub(from).normalize();
    const sx = new THREE.Vector3().crossVectors(f, Math.abs(f.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(sx, f);
    for (let i = -11; i <= 11; i++) for (let j = -5; j <= 6; j++) {
      const dir = to.clone().addScaledVector(sx, i * 0.21).addScaledVector(up, j * 0.17).sub(from).normalize();
      ray.set(from, dir); ray.far = 60;
      const met = ray.intersectObjects(all, false), h = met[0];
      if (!h || h.object.userData.wheel) continue;
      hits++;
      const front = met.find((m) => !isBack(m, dir));
      if (!front || front.distance > h.distance + 0.25) { backs++; by[h.object.userData.of] = (by[h.object.userData.of] ?? 0) + 1; }
    }
  }
  console.log(`solid      ${backs} of ${hits} rays from nine sides go through a hole ${backs ? JSON.stringify(by) : ""}  ` +
    check(hits > 700 && backs <= hits * 0.004, `${backs} of ${hits} rays meet a part that is turned inside out: ${JSON.stringify(by)}`));
}

// ---- cockpit: glass above, no road through the floor -----------------
{
  const at = new THREE.Vector3(...car.userData.viewPoints.cockpit);
  // What the game would draw from here: the front of a triangle only.
  const shown = (dir) => { ray.set(at, dir); ray.far = 60; return ray.intersectObjects(all, false).find((h) => !isBack(h, dir)); };
  let down = 0, holes = 0, ahead = 0, blocked = 0;
  for (let yaw = -26; yaw <= 26; yaw += 4) {
    for (const pitch of [-20, -26, -32, -40]) {
      const d = new THREE.Vector3(Math.sin(yaw / 57.3) * Math.cos(pitch / 57.3), Math.sin(pitch / 57.3), Math.cos(yaw / 57.3) * Math.cos(pitch / 57.3));
      down++; if (!shown(d)) holes++;
    }
    for (const pitch of [2, 5]) {
      const d = new THREE.Vector3(Math.sin(yaw / 57.3) * Math.cos(pitch / 57.3), Math.sin(pitch / 57.3), Math.cos(yaw / 57.3) * Math.cos(pitch / 57.3));
      ahead++; if (shown(d)) blocked++;
    }
  }
  const straight = shown(new THREE.Vector3(0, -0.01, 1).normalize());
  console.log(`cockpit    ${holes} of ${down} rays down through the car meet nothing; ${blocked} of ${ahead} ahead are blocked; the road straight ahead is ${straight ? `behind ${straight.object.userData.of || straight.object.userData.part}` : "open"}  ` +
    check(holes <= down * 0.02, `the driver sees the road through the floor in ${holes} of ${down} directions`) + " " +
    check(!straight && blocked < ahead * 0.25, "the driver cannot see the road ahead"));
}

// ---- facts ------------------------------------------------------------
{
  const pipes = body.filter((o) => nameOf(o) === "exhaust-tip-titanium").map((o) => new THREE.Box3().setFromObject(o)).reduce((a, b) => a.union(b));
  const tips = car.userData.exhaustTips ?? [];
  const off = Math.max(...tips.map((t) => Math.abs(t.z - pipes.min.z)));
  console.log(`exhausts   ${tips.length} flames, ${(off * 1000).toFixed(0)} mm from the end of the pipes  ` +
    check(tips.length === 4 && off < 0.05 && tips.every((t) => t.x > pipes.min.x && t.x < pipes.max.x && t.y > pipes.min.y && t.y < pipes.max.y), "the exhaust flames do not leave the pipes"));
  const top = wheels[0].position.y + car.userData.wheelR, front = wheels[0].position.z + car.userData.wheelR;
  const { bonnet, bumper } = car.userData.viewPoints;
  console.log(`cameras    bonnet ${((bonnet[1] - top) * 1000).toFixed(0)} mm over the nose tyre, bumper ${((bumper[2] - front) * 1000).toFixed(0)} mm ahead of it  ` +
    check(bonnet[1] > top + 0.05 && bumper[2] > front + 0.05, "a camera is behind or inside the nose tyre"));
}

// ---- wing ---------------------------------------------------------------
{
  const wing = car.userData.wing;
  const at = (tilt) => { wing.rotation.x = tilt; car.updateMatrixWorld(true); return new THREE.Box3().setFromObject(wing); };
  const flat = wing ? at(0) : null, up = wing ? at(HANDLING.wingAirbrakeRad) : null;
  if (wing) at(0);
  // The tail edge of the blade, on the centreline: what an airbrake lifts.
  const parts = [];
  wing?.traverse((o) => { if (o.isMesh) parts.push(nameOf(o) || "lamp"); });
  console.log(`wing       ${wing ? `${(flat.max.x - flat.min.x).toFixed(2)} m wide, ${parts.length} parts, rises ${((up.max.y - flat.max.y) * 1000).toFixed(0)} mm and swings ${((up.max.z - flat.max.z) * 1000).toFixed(0)} mm forward at full brake` : "none"}  ` +
    check(!!wing && flat.max.x - flat.min.x > 1.9 && flat.max.x - flat.min.x < 2.1 && up.max.y > flat.max.y + 0.02, "the wing is not a part the engine can tilt"));
}

// ---- bought -------------------------------------------------------------
{
  const spokes = (g) => { const s = new Set(); g.traverse((o) => { if (o.userData?.wheelPart === "alloy") s.add(o.material?.name || "(unnamed)"); }); return [...s].join("/"); };
  const gold = spokes(await build({ goldRims: true }));
  console.log(`rims       factory ${spokes(car)}, bought gold ${gold}  ` + check(spokes(car) === "rim-black" && gold === "rim-gold", `factory ${spokes(car)}, bought gold gives ${gold}: a purchase the player cannot see`));
}

// ---- weight -------------------------------------------------------------
{
  const tris = body.reduce((n, o) => n + (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute("position").count) / 3, 0), kb = statSync(FILE).size / 1024;
  console.log(`weight     ${tris} triangles, ${kb.toFixed(0)} KB, ${body.length} draws  ` + check(tris < 70000 && kb < 1400 && body.length <= 20, `${tris} triangles, ${kb.toFixed(0)} KB and ${body.length} draws is heavy for a phone`));
}

if (fail.length) {
  console.log(`\nFAILURES:\n${fail.map((f) => ` - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("\nDemon Hunter stands on three wheels, clear of all of them, marked on four sides and solid from every one");
process.exit(0);
