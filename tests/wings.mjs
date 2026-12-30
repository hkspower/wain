// The rear wings, every one on every car, measured on the cars the game builds.
//
//   npm run test:wings      (no browser, no dev server)
//
// Seventeen cars and eight wings is 136 fits that nobody will ever look at one
// by one, and a wing that floats, or stands on the rear window, is the sort of
// thing a player finds on the first evening. So each is built the way the engine
// builds it and asked:
//
//   seated    every foot is on the paint: no corner of it more than 1 cm off the
//             body, none sunk more than 1 cm into it. The ducktail, all along
//   narrow    no part of it is outside the car's own width
//   clear     nothing goes through the glass or the lamps, and no foot stands on
//             them; the moving wing is asked again with its blade up
//   one       the wing the car came with is gone, uprights and all
//   seen      from both chase cameras the road ahead shows over the top of it
//
// and then the numbers: what the shop's text says is what the car gets, no more;
// a big wing does not turn a cheap car into a fast one; an old save that bought
// the GT Wing still has it, and one that takes it off keeps it off.
import * as THREE from "three";
import { readFileSync, statSync } from "node:fs";
import "./lib/dom-stub.mjs";

process.env.NEXT_PUBLIC_ASSET_BASE = "http://assets.test";
const asked = new Map();
const realFetch = globalThis.fetch;
globalThis.fetch = (req, init) => {
  const url = typeof req === "string" ? req : req.url;
  if (!url.startsWith("http://assets.test/")) return realFetch(req, init);
  const path = new URL(url).pathname;
  asked.set(path, (asked.get(path) ?? 0) + 1);
  try {
    return Promise.resolve(new Response(readFileSync("public" + path)));
  } catch {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
};
globalThis.ProgressEvent ??= class extends Event { constructor(type, init) { super(type); Object.assign(this, init); } };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { createCar } = await import("../src/game/cars.ts");
const { CARS, PARTS, computeEffects, freshBuild, loadGarage, saveGarage, fitPart, previewEffects, EXCLUSIVE_CATS, SLOT_STOCK } = await import("../src/game/mods.ts");
const { WINGS, FACTORY_WING_DOWNFORCE, hasFactoryWing } = await import("../src/game/wingset.ts");
const { Skin, BODY, GLASS, LAMP, DARK, UNDER, surfaceKind, isWingNode } = await import("../src/game/wingfit.ts");
const { airbrake } = await import("../src/game/aero.ts");
const { gripAtSpeed } = await import("../src/game/grip.ts");
const { chaseArm } = await import("../src/game/camera.ts");
const { viewSpec } = await import("../src/game/views.ts");
const { HANDLING: H } = await import("../src/game/handling.ts");

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return !!c; };
const IDS = Object.keys(WINGS);
const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));

const garageOf = (id, extra = {}) => {
  const b = freshBuild(id);
  for (const [slot, part] of Object.entries(extra)) { b.owned.push(part); b.equipped[slot] = part; }
  return { kd: 0, cars: [id], car: id, builds: { [id]: b } };
};
/** The car as the engine builds it for a player, with its model, its shells and its wing in. */
async function build(id, extra) {
  const t = computeEffects(garageOf(id, extra));
  const g = createCar({
    body: t.paint, accent: t.accent, stripes: t.stripes, style: t.bodyStyle, wing: t.wing, wingForged: t.wingForged, goldRims: t.goldRims, rims: t.rims,
    livery: t.livery, trike: t.trike, whole: t.whole, wholePackWheels: t.wholePackWheels, face: t.face, raceKit: t.raceKit, kit: t.kit,
    headlamps: t.headlamps, tint: t.tint, tintFilm: t.tintFilm, finish: t.finish, name: t.carName, nameAr: t.carNameAr, lengthM: t.lengthM, widthMul: t.widthMul, exhaust: t.exhaust,
  });
  for (let i = 0; i < 400; i++) {
    const body = t.whole ? g.userData.wholeCarVerdict : g.userData.shellSwap?.body ?? g.userData.shellSwap?.all;
    if (body && (!t.wing || g.userData.wingVerdict)) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  await new Promise((r) => setTimeout(r, 30)); // a refit after the shells were swapped
  g.updateMatrixWorld(true);
  return { g, t };
}

/** Everything on the car, as triangles in metres: the body, and the wing apart from it. */
function triangles(g, whole) {
  const body = { tri: [], kind: [] }, wing = [];
  const wheels = new Set(g.userData.wheels);
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  const walk = (o, on, moving) => {
    if (!o.visible || wheels.has(o)) return;
    on ||= !!o.userData.wingPart;
    if (o === g.userData.wing) moving = o;
    if (o.isMesh && (on || whole || o.userData.shell)) {
      const p = o.geometry.getAttribute("position"), ix = o.geometry.index;
      const mirror = /mirror/i.test(o.name) || /mirror/i.test(o.parent?.name ?? "");
      for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
        for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(p, ix ? ix.getX(i + c) : i + c).applyMatrix4(o.matrixWorld);
        if (on) wing.push({ p: v.map((q) => q.clone()), mat: o.material, moving });
        else if (!mirror) {
          const up = (v[1].z - v[0].z) * (v[2].x - v[0].x) - (v[1].x - v[0].x) * (v[2].z - v[0].z) > 0;
          for (const q of v) body.tri.push(q.x, q.y, q.z);
          body.kind.push(whole ? surfaceKind(o.userData.surface ?? "", up || o.userData.twoSided) : !up ? UNDER : o.userData.shell === "canopy" ? GLASS : BODY);
        }
      }
    }
    for (const c of o.children) walk(c, on, moving);
  };
  walk(g, false, null);
  return { skin: new Skin(new Float32Array(body.tri), new Uint8Array(body.kind)), wing };
}

/** Points all over a triangle, no more than `step` apart: the middle of a two-metre blade counts too. */
function* over([a, b, c], step) {
  const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step));
  for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
    yield new THREE.Vector3().addScaledVector(a, i / n).addScaledVector(b, j / n).addScaledVector(c, 1 - (i + j) / n);
  }
}

const RATIO = 16 / 9;
let worst = { gap: 0, sunk: 0, near: Infinity, tall: 0 }, built = 0;
for (const car of CARS) {
  if (only.length && !only.includes(car.id)) continue;
  const line = [];
  for (const id of IDS) {
    const { g, t } = await build(car.id, { wing: id });
    const tag = `${car.id} + ${id}`;
    built++;
    if (!check(/ on the /.test(g.userData.wingVerdict ?? ""), `${tag}: ${g.userData.wingVerdict ?? "no wing arrived"}`)) continue;
    const { skin, wing } = triangles(g, t.whole);
    const holder = g.getObjectByName("shop-wing");
    const windows = holder.userData.place === "bed" ? [GLASS, LAMP] : [GLASS, LAMP, DARK];

    // seated
    let off = 0, sunk = 0, near = Infinity, wide = 0, top = -Infinity, back = Infinity;
    const all = wing.flatMap((w) => w.p);
    for (const f of holder.userData.feet) {
      const mine = all.filter((p) => Math.abs(p.x - f.x) < 0.04 && Math.abs(p.z - f.z) < 0.09);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
        // The lowest metal at that edge of the foot, against the paint under it.
        const x = f.x + a * 0.026, z = f.z + b * (holder.userData.place === "bed" ? 0.052 : 0.066);
        const close = mine.filter((p) => Math.hypot(p.x - x, p.z - z) < 0.03).map((p) => p.y - skin.top(p.x, p.z)).filter((v) => !Number.isNaN(v));
        const gap = Math.min(...close);
        off = Math.max(off, Math.abs(gap));
        skin.top(x, z);
        check(!windows.includes(skin.hit), `${tag}: a foot stands on glass or a lamp`);
      }
    }
    const lip = !holder.userData.feet.length;
    if (lip) {
      // The front edge and both ends, all the way across.
      const reach = Math.max(...all.map((p) => p.x));
      for (let x = -reach * 0.96; x <= reach * 0.96; x += reach * 0.08) {
        const strip = all.filter((p) => Math.abs(p.x - x) < reach * 0.12);
        const front = strip.reduce((a, p) => (p.z > a.z ? p : a), strip[0]);
        const y = skin.top(front.x, front.z);
        if (!Number.isNaN(y)) off = Math.max(off, Math.abs(front.y - y));
        check(!windows.includes(skin.hit), `${tag}: its front edge is on glass or a lamp at x ${x.toFixed(2)}`);
      }
    }
    // narrow, clear, seen
    const poses = g.userData.wing ? [0, H.wingAirbrakeRad, -H.wingTrimRad] : [0];
    const turn = new THREE.Matrix4(), q = new THREE.Vector3();
    for (const w of wing) {
      for (const a of w.moving ? poses : [0]) {
        const home = w.moving?.getWorldPosition(new THREE.Vector3());
        if (home) turn.makeRotationX(a);
        for (const p of over(w.p, 0.05)) {
          if (home) q.copy(p).sub(home).applyMatrix4(turn).add(home);
          else q.copy(p);
          wide = Math.max(wide, Math.abs(q.x));
          if (a === 0) { top = Math.max(top, q.y); back = Math.min(back, q.z); }
          const y = skin.top(q.x, q.z);
          if (Number.isNaN(y)) continue;
          sunk = Math.max(sunk, y - q.y);
          if (windows.includes(skin.hit)) near = Math.min(near, q.y - y);
        }
      }
    }
    check(off <= 0.01, `${tag}: ${(off * 1000).toFixed(0)} mm between a foot and the paint`);
    check(sunk <= 0.01, `${tag}: ${(sunk * 1000).toFixed(0)} mm of it is inside the body`);
    check(near > 0.005, `${tag}: ${(near * 1000).toFixed(0)} mm from the glass or a lamp`);
    check(wide <= skin.half, `${tag}: ${(wide * 1000).toFixed(0)} mm out, on a body ${(skin.half * 1000).toFixed(0)} mm out`);
    check(back >= skin.tail - 0.1, `${tag}: reaches ${((skin.tail - back) * 100).toFixed(0)} cm past the bumper`);
    for (const view of ["chase", "close"]) {
      const { back: arm, up } = chaseArm(0, view === "close", viewSpec(view).fov, RATIO, 0, 1);
      // The line from the camera to the road ten metres ahead of the car, where it passes over the wing.
      const over10 = up * (1 - (back + arm) / (skin.tail + car.lengthM + 10 + arm));
      check(top < over10, `${tag}: stands ${top.toFixed(2)} m high and hides the road from the ${view} camera (${over10.toFixed(2)} m)`);
    }
    // one
    const old = [];
    g.traverse((o) => {
      if (!(isWingNode(o.name) || o.userData.factoryWing)) return;
      for (let p = o, on = true; on && p; p = p.parent) if (!(on = p.visible)) return;
      old.push(o.name || "part");
    });
    check(!old.length, `${tag}: still wears its own wing (${old.join(", ")})`);
    check(!!g.userData.wing === !!WINGS[id].airbrake, `${tag}: ${g.userData.wing ? "moves and should not" : "does not move"}`);
    const draws = new Set(); holder.traverse((o) => { if (o.isMesh) draws.add(o); });
    check(draws.size <= 5, `${tag}: ${draws.size} draws`);
    worst = { gap: Math.max(worst.gap, off), sunk: Math.max(worst.sunk, sunk), near: Math.min(worst.near, near), tall: Math.max(worst.tall, top) };
    line.push(`${WINGS[id].model} ${(off * 1000).toFixed(0)}`);
  }
  console.log(`${car.id.padEnd(16)} ${line.join("  ")}  (mm off the paint)`);
}
console.log(`\n${built} fits: worst gap ${(worst.gap * 1000).toFixed(1)} mm, deepest ${(worst.sunk * 1000).toFixed(1)} mm, nearest glass or lamp ${(worst.near * 1000).toFixed(0)} mm, tallest ${worst.tall.toFixed(2)} m`);

if (!only.length) {
  // ---- asked for once, and only by a car that wears one
  check(asked.get("/models/wings.glb") === 1, `wings.glb was fetched ${asked.get("/models/wings.glb") ?? 0} times`);
  const kb = statSync("public/models/wings.glb").size / 1024;
  check(kb < 400, `wings.glb is ${kb.toFixed(0)} KB`);
  {
    const src = readFileSync("src/game/wings.ts", "utf8");
    check(/if \(!spec\) return;\s*void wingFile\(\)/.test(src), "wings.ts fetches the file before it knows a wing is fitted");
  }
  // ---- forged
  const { g } = await build("zeta-300-gtr", { wing: "wing-swan", wingskin: "wingskin-forged" });
  const cloth = new Set(); g.getObjectByName("shop-wing").traverse((o) => { if (o.isMesh) cloth.add(o.material.name); });
  check(cloth.has("wing-forged") && !cloth.has("wing-carbon"), `forged carbon wears ${[...cloth].join(", ")}`);
  // ---- the car's own tail
  const own = await build("kaiju-r", {});
  check(!own.g.getObjectByName("shop-wing") && own.g.getObjectByName("Wing")?.visible !== false, "a car with no bought wing lost its own");

  // ---- the numbers and the words
  const parts = PARTS.filter((p) => p.cat === "wing");
  check(parts.length === IDS.length + 1, `${parts.length} parts on the wing shelf for ${IDS.length} wings and the factory tail`);
  check(EXCLUSIVE_CATS.has("wing") && EXCLUSIVE_CATS.has("wingskin"), "a car could wear two wings");
  const n = (text, re) => { const m = text.match(re); return m ? Number(m[1]) : 0; };
  const near0 = (a, b, m) => check(Math.abs(a - b) < 1e-9, `${m}: ${a} against ${b}`);
  for (const id of IDS) {
    const p = parts.find((q) => q.id === id), w = WINGS[id];
    if (!check(p, `${id} is not on sale`)) continue;
    near0(n(p.desc, /\+([\d.]+) m\/s² downforce at 250 km\/h/), w.downforce, `${id} says one downforce and gives another`);
    near0(n(p.desc, /([\d.]+)% less slide/) / 100, w.slide, `${id} says one slide and gives another`);
    near0(n(p.desc, /Costs ([\d.]+) km\/h/), w.drag, `${id} says one top speed cost and has another`);
    near0(n(p.desc, /\+([\d.]+) grip/), w.grip, `${id} says one grip and gives another`);
    near0(n(p.desc, /\+([\d.]+) m\/s² of braking at 250 km\/h/), w.airbrake, `${id} says one airbrake and gives another`);
    check(w.drag > 0 || /Costs no top speed/.test(p.desc), `${id} does not say it is free of drag`);
    for (const car of CARS) {
      const g0 = garageOf(car.id), was = computeEffects(g0), is = previewEffects(g0, car.id, p);
      near0(+(is.downforce - was.downforce).toFixed(9), +(w.downforce - (hasFactoryWing(car) ? FACTORY_WING_DOWNFORCE : 0)).toFixed(9), `${id} on ${car.id}, downforce`);
      near0(+(is.slipMult / was.slipMult).toFixed(9), +(1 - w.slide).toFixed(9), `${id} on ${car.id}, slide`);
      near0(is.topSpeedKmh - was.topSpeedKmh, -w.drag, `${id} on ${car.id}, top speed`);
      check(is.accelMult === was.accelMult && is.brakeForce === was.brakeForce, `${id} on ${car.id} changed the engine or the brakes`);
      // The launch is solved to meet the car's own card, so less of a wing than it came with moves it by a hair.
      check(Math.abs(is.launchThrust / was.launchThrust - 1) < 0.005, `${id} on ${car.id} moved the launch by ${((is.launchThrust / was.launchThrust - 1) * 100).toFixed(2)}%`);
      check(is.gripAccel - was.gripAccel >= 0 && is.gripAccel - was.gripAccel <= w.grip + 0.02, `${id} on ${car.id}: grip moved by ${(is.gripAccel - was.gripAccel).toFixed(3)}`);
    }
  }
  // The flag for "comes with a wing" against the models themselves.
  for (const car of CARS.filter((c) => c.whole)) {
    const b = readFileSync(`public/models/${car.whole}.glb`), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
    const has = j.nodes.some((k) => isWingNode(k.name ?? ""));
    if (car.kit === "attack") check(hasFactoryWing(car) === has, `${car.id}: wingset.ts says it ${has ? "has no" : "has a"} wing and the model disagrees`);
  }
  // Bigger costs more, and does more, up the shelf of fixed wings.
  const ladder = ["wing-ducktail", "wing-street", "spoiler", "wing-swan", "wing-double", "wing-attack"].map((id) => [WINGS[id], parts.find((p) => p.id === id)]);
  ladder.slice(1).forEach(([w, p], i) => {
    const [v, o] = ladder[i];
    check(w.downforce > v.downforce && w.drag >= v.drag && p.price > o.price, `${p.name} is not a step up from ${o.name}`);
  });

  // ---- balance: the biggest wing on the cheapest cars, at the most speed they have
  const at = (t, kmh) => gripAtSpeed(t.gripAccel, t.downforce, kmh / 3.6);
  const slowest = Math.min(...CARS.filter((c) => c.cls === "supercar").map((c) => { const t = computeEffects(garageOf(c.id)); return at(t, 200); }));
  for (const car of CARS.filter((c) => c.price < 10000)) {
    const t0 = computeEffects(garageOf(car.id)), t1 = computeEffects(garageOf(car.id, { wing: "wing-attack" }));
    const v = Math.min(200, t1.topSpeedKmh), gain = at(t1, v) / at(t0, v) - 1;
    check(gain < 0.12, `${car.id}: the time-attack wing is worth ${(gain * 100).toFixed(0)}% grip at ${v} km/h`);
    check(at(t1, v) < slowest, `${car.id} with a wing out-corners a supercar at ${v} km/h`);
    check(t1.topSpeedKmh < t0.topSpeedKmh, `${car.id} pays nothing for the big wing`);
    console.log(`balance      ${car.id}: +${(gain * 100).toFixed(1)}% grip at ${v} km/h for ${t0.topSpeedKmh - t1.topSpeedKmh} km/h; the least of the supercars has ${(slowest / at(t1, v) * 100 - 100).toFixed(0)}% more`);
  }

  // ---- the airbrake
  check(airbrake(2, 1, H.downforceRefSpeed) === 2 && airbrake(2, 1, 0) === 0 && airbrake(0, 1, 90) === 0, "the airbrake is not worth what it says at 250 km/h");
  check(Math.abs(airbrake(2, 0.5, H.downforceRefSpeed / 2) - 0.25) < 1e-12, "the airbrake does not go with the pedal and the square of the speed");
  check(airbrake(2, 1, 200) === 3, "the airbrake has no ceiling");

  // ---- saves
  const KEY = "gulf-road-nights-garage";
  const old = { kd: 5, cars: ["wain-special"], car: "wain-special", builds: { "wain-special": { owned: ["paint-white", "spoiler"], equipped: { paint: "paint-white" } } } };
  store.set(KEY, JSON.stringify(old));
  let g2 = loadGarage();
  check(g2.builds["wain-special"].equipped.wing === "spoiler" && computeEffects(g2).wing === "spoiler", "a save that bought the GT Wing lost it");
  fitPart(g2.builds["wain-special"], parts.find((p) => p.id === "spoiler"), false);
  saveGarage(g2);
  g2 = loadGarage();
  check(g2.builds["wain-special"].equipped.wing === SLOT_STOCK.wing && !computeEffects(g2).wing, "a wing that was taken off came back on the next load");
  check(computeEffects(garageOf("wain-special")).wing === undefined, "a car with nothing bought asks for a wing");
}

if (fail.length) {
  console.error(`\n${fail.length} wrong:`);
  for (const f of fail.slice(0, 60)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nevery wing sits on every car, and does what its card says");
