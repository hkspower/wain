// Braking in a race: the pedal, the kits you buy for it, and the rival's feet.
//
// Everything here failed before src/game/pedal.ts existed, and none of it
// was visible in a test, because the brake solver was right all along.
// What was wrong was what reached it. A key and a phone button were handed
// over raw, flat to the floor, so a car with no anti-lock locked its wheels
// on every press: the 1,000 KD brakes stopped a car later than the free
// ones, on the two controls nearly everybody plays with. The gas went on
// pushing while the brakes were on. And a rival with a lead sat on a
// switch, flat out one frame and shedding 2.2 g the next.
//
// Runs on the game's own modules, no browser: tests/racebrakes.mjs drives
// the same things through the real engine with real keys.
//
//   npm run test:braking
import { readFileSync } from "node:fs";
import { HANDLING as H } from "../src/game/handling.ts";
import { solveBrakes, newBrakeState, pedalAtLimit } from "../src/game/brakes.ts";
import { gripAtSpeed } from "../src/game/grip.ts";
import { CARS, computeEffects, freshBuild } from "../src/game/mods.ts";
import {
  PACE, PEDAL, cruisePace, gasCut, leadPace, liftDecel, looksLikeBraking, newFoot, solveFoot, solvePace,
} from "../src/game/pedal.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const DT = 1 / 60;

const KITS = ["", "brakes-sport", "brakes-race", "brakes-carbon"];
const tuneFor = (id, brakes) => {
  const b = structuredClone(freshBuild(id));
  if (brakes !== undefined) {
    b.equipped = { ...b.equipped, brakes };
    if (brakes) b.owned = [...new Set([...b.owned, brakes])];
  }
  return computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: b } }, id);
};

/** A stop, as engine.ts takes one. `control` is a button, a trigger's travel, or "raw": the pedal flat, no foot. */
const stop = (tune, kmh, control, { wet = 0, dt = DT, turnAt = null } = {}) => {
  const s = newBrakeState();
  const f = newFoot();
  let v = kmh / 3.6, d = 0, t = 0, lock = 0, locked = 0, steer = 0;
  while (v > 0.3 && t < 60) {
    if (turnAt !== null && t >= turnAt) steer += (1 - steer) * Math.min(1, dt * tune.steerRate);
    const grip = gripAtSpeed(tune.gripAccel * H.cornerGripScale * (1 - H.wetGripLoss * wet), tune.downforce, v);
    const latDemand = Math.min(1, (steer * v) / H.latDemandSpeed);
    const edge = { speed: v, latDemand, grip, throttle: 0, tune };
    const press = control === "raw" ? 1 : solveFoot(f, {
      dt,
      button: control === "button" ? 1 : 0,
      trigger: typeof control === "number" ? control : 0,
      limit: pedalAtLimit(s, edge),
      limitStraight: pedalAtLimit(s, { ...edge, latDemand: 0 }),
      hasAbs: tune.hasAbs,
    });
    const b = solveBrakes(s, { dt, brake: press, speed: v, latDemand, grip, steer, throttle: 0, tune });
    v = Math.max(0, v - (b.decel + H.dragA * v * v + H.dragB) * dt);
    d += v * dt; t += dt;
    lock = Math.max(lock, b.lock);
    if (b.lock > 0.35) locked += dt; // the level the HUD says WHEELS LOCKED at
  }
  return { d, t, lock, locked };
};

// --- 1. Every step up the brake shop stops the car sooner, on a button ---
{
  let worst = 1e9, worstAt = "", locks = 0;
  for (const car of CARS) {
    for (const kmh of [100, 200]) for (const wet of [0, 1]) {
      const runs = KITS.map((k) => stop(tuneFor(car.id, k), kmh, "button", { wet }));
      for (let i = 1; i < runs.length; i++) {
        const gain = runs[i - 1].d - runs[i].d;
        if (gain < worst) { worst = gain; worstAt = `${car.id}, ${KITS[i]}, ${kmh} km/h${wet ? ", wet" : ""}`; }
      }
      locks = Math.max(locks, ...runs.map((r) => r.lock));
    }
  }
  const t = KITS.map((k) => stop(tuneFor("jahra-pickup", k), 100, "button").d.toFixed(1)).join(" / ");
  const was = KITS.map((k) => stop(tuneFor("jahra-pickup", k), 100, "raw").d.toFixed(1)).join(" / ");
  console.log(`kits        the pickup from 100 km/h, stock / sport / race / ceramic: ${t} m (flat to the floor: ${was} m)`);
  console.log(`ladder      ${check(worst > 0.1, `a dearer brake stops the car later: ${worst.toFixed(2)} m at ${worstAt}`)}  ` +
    `every kit beats the one below it on all ${CARS.length} cars, dry and wet; the least by ${worst.toFixed(2)} m (${worstAt})`);
  console.log(`straight    ${check(locks < 0.05, `a button locks the wheels in a straight line (lock ${locks.toFixed(2)})`)}  ` +
    `no wheel ever locks braking straight on a button (worst ${locks.toFixed(2)})`);
}

// --- 2. The physics is where it was: a trigger can still be overdone ---
{
  const tune = tuneFor("black-demon");
  check(!tune.hasAbs, "Demon Hunter has anti-lock now, so this section needs another car");
  const edge = stop(tune, 100, PEDAL.padEdge - 0.02), flat = stop(tune, 100, 1), button = stop(tune, 100, "button");
  console.log(`trigger     Demon Hunter from 100: held on the edge ${edge.d.toFixed(1)} m, flat ${flat.d.toFixed(1)} m (lock ${flat.lock.toFixed(2)}), a button ${button.d.toFixed(1)} m`);
  check(flat.lock > 0.9, "a trigger pulled all the way never locks a car with no anti-lock");
  check(edge.lock < 0.1 && edge.d < button.d && button.d < flat.d - 2,
    "the trigger's edge should beat a button, and a button should beat a locked wheel");
}

// --- 3. No anti-lock still costs something: turn hard on the brakes ---
{
  const at = { turnAt: 0.3 };
  const none = stop(tuneFor("black-demon"), 200, "button", at), abs = stop(tuneFor("black-demon", "brakes-sport"), 200, "button", at);
  console.log(`turning in  hard lock on the brakes from 200: wheels locked ${none.locked.toFixed(2)} s without anti-lock, ${abs.locked.toFixed(2)} s with it`);
  check(none.locked > 0.03, "turning hard on the brakes costs nothing without anti-lock, so anti-lock is worth nothing");
  check(none.locked < 0.3, `the foot takes ${none.locked.toFixed(2)} s to come off a locked wheel`);
  check(abs.locked === 0, "anti-lock let a wheel lock");
}

// --- 4. The same stop at any frame rate ---
{
  const t = tuneFor("zeta-300-gtr");
  const d = [30, 60, 144].map((hz) => stop(t, 200, "button", { dt: 1 / hz, turnAt: 0.3 }).d);
  const spread = (Math.max(...d) - Math.min(...d)) / d[1];
  console.log(`frame rate  Zeta 300 GTR from 200 at 30 / 60 / 144 fps: ${d.map((x) => x.toFixed(1)).join(" / ")} m  ` +
    check(spread < 0.04, `the stop depends on the frame rate by ${(spread * 100).toFixed(1)}%`));
}

// --- 5. The brake beats the gas, except where they are meant to fight ---
{
  console.log(`gas cut     flat brake at 100 km/h ${gasCut(1, 28)}, at a standstill ${gasCut(1, 0)}, a trailed 10% ${gasCut(0.1, 28)}`);
  check(gasCut(1, 28) === 1, "the engine still pushes against a flat brake pedal");
  check(gasCut(1, 0) === 0 && gasCut(1, 3) === 0, "a standing burnout is gone: the gas is cut at a standstill");
  check(gasCut(0.1, 28) === 0 && gasCut(0, 60) === 0, "the gas is cut with the brake barely touched");
  let last = -1, rises = true;
  for (let b = 0; b <= 1.0001; b += 0.05) { const c = gasCut(b, 28); if (c < last) rises = false; last = c; }
  check(rises, "pressing the brake harder gives the engine some of its gas back");
}

// --- 6. A rival with a lead drives, instead of standing on the brakes ---
{
  // The player holds 90% of the speed the rival is matched to, which is
  // inside the band the old rule switched across.
  const race = (rival) => {
    const top = 70, me = top * 0.9;
    let gap = 5, v = 40, on = false, slams = 0, was = false, worst = 0, brakes = 0, lo = 1e9, hi = -1e9;
    for (let i = 0; i < 60 * 90; i++) {
      const before = v;
      ({ v, on } = rival(v, gap, top, on));
      const shed = (before - v) / DT;
      worst = Math.max(worst, shed);
      if (shed > 9.81 && !was) slams++;
      was = shed > 9.81;
      if (on) brakes++;
      gap += (v - me) * DT;
      if (i > 60 * 60) { lo = Math.min(lo, gap); hi = Math.max(hi, gap); }
    }
    return { slams, worst: worst / 9.81, brakes: brakes / 60, lo, hi };
  };
  const now = race((v, gap, top, on) => {
    const p = solvePace(v, top * leadPace(gap), on, 13, DT);
    return { v: p.speed, on: p.braking };
  });
  // The rule it replaced, so the meter above is known to read one.
  const old = race((v, gap, top) => {
    const want = top * (gap > 120 ? 0.86 : 0.97);
    return { v: v + Math.max(-22 * DT, Math.min(13 * DT, want - v)), on: false };
  });
  console.log(`rival       leading for 90 s: ${now.slams} stabs over 1 g, worst ${now.worst.toFixed(2)} g, holding ${now.lo.toFixed(0)} to ${now.hi.toFixed(0)} m (the old rule: ${old.slams} stabs, ${old.worst.toFixed(2)} g)`);
  check(old.slams > 20, "this test cannot see the fault it is for");
  check(now.slams === 0 && now.brakes < 1, `a rival with a lead still stabs its brakes (${now.slams} times, ${now.brakes.toFixed(1)} s)`);
  check(now.lo > PACE.waitFrom - 1 && now.hi < PACE.waitTo + 1, `the lead settled at ${now.lo.toFixed(0)}-${now.hi.toFixed(0)} m, off the band it is meant to hold`);
}

// --- 7. Lifting is lifting, braking is braking, and a lamp knows which ---
{
  const lift = solvePace(70, 67, false, 13, DT), brake = solvePace(90, 60, false, 13, DT);
  check(!lift.braking && brake.braking, "a rival brakes to lose a little speed, or lifts to lose a lot");
  check(Math.abs((70 - lift.speed) / DT - liftDecel(70)) < 1e-6, "a rival that lifts does not slow the way a lifted throttle does");
  let v = 90, on = false, flips = 0, last = false;
  for (let i = 0; i < 600; i++) { const p = solvePace(v, 60, on, 13, DT); v = p.speed; on = p.braking; if (on !== last) flips++; last = on; }
  check(flips === 2 && v === 60, `slowing from 90 to 60 m/s put the brakes on and off ${flips} times`);
  check(cruisePace(0) === 33 && Math.abs(cruisePace(200) - 26) < 1e-9 && Math.abs(cruisePace(500) - 18) < 1e-9, "a cruising rival's pace moved");
  for (const speed of [15, 30, 60, 90]) {
    check(!looksLikeBraking(-liftDecel(speed), speed), `a lifted throttle at ${speed} m/s lights the brake lamps`);
    check(looksLikeBraking(-20, speed), `a hard stop at ${speed} m/s does not light them`);
  }
  check(looksLikeBraking(-6, 21) && looksLikeBraking(-6, 30), "traffic braking for the car in front lights nothing");
  console.log(`lamps       lift 0 lamps, brakes lit, traffic's 6 m/s² lit, one press per stop  ok`);
}

// --- 8. ...and the engine is wired to all of it ---
{
  const engine = readFileSync(new URL("../src/game/engine.ts", import.meta.url), "utf8");
  check(/const bk = solveBrakes\(this\.bs, \{\s*dt,\s*brake: press,/.test(engine), "the brake solver is handed something other than the foot");
  check(/rawThrottle \* \(1 - gasCut\(this\.brake, this\.player\.speed\)\)/.test(engine), "the throttle no longer gives way to the brake");
  for (const [who, line] of [["the rival", "this.brakeLamps(r, r.braking, dt)"], ["traffic", "this.brakeLamps(t, looksLikeBraking(t.accel, t.speed), dt)"], ["another player", "this.brakeLamps(r, theyBrake, dt)"]])
    check(engine.includes(line), `${who}'s brake lamps are not driven`);
  console.log("wiring      pedal, gas, rival, traffic and remote lamps  ok");
}

console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
process.exit(fail.length ? 1 : 0);
