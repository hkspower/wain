// Every car leans its own way.
//
//   npm run test:bodyroll      (no browser, no dev server)
//
// Drives the real law (attitude.ts) with every car's real numbers
// (chassis.ts, through the tune the engine reads). tests/body.mjs checks
// that the running game is on this law; what the law does is checked here,
// and each section is written to go red if somebody flattens it:
//
//   ordering    how far and how fast, car against car
//   soft limit  a little more lean at every g, and never past the stop
//   transition  a flick crosses over, passes its mark a little and settles
//   coilovers   flatter AND quicker, on every car
//   corners     braking in loads the outer front, power out the outer rear
//   the axis    the shell turns about a line above the road
//   the clock   the same lean at 20, 30, 60 and 144 frames a second
import { CARS, computeEffects, freshBuild, rollSpecFor } from "../src/game/mods.ts";
import { ATTITUDE, overshootOf, shellShift, softLimit, stepAttitude } from "../src/game/attitude.ts";
import { rollTarget, CAM_ROLL_MAX } from "../src/game/camera.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const DEG = 180 / Math.PI, G = 9.81;
const F = (x, d = 1) => x.toFixed(d);
const level = () => ({ roll: 0, pitch: 0, rollVel: 0, pitchVel: 0, sway: 0 });
const tuneOf = (id, extra = []) => {
  const build = freshBuild(id);
  for (const p of extra) { build.owned.push(p); build.equipped[p] = p; }
  return computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: build } });
};
/** Drive one body for `secs`, `g(t)` returning [lateral, longitudinal] in g. */
const drive = (spec, secs, g, { hz = 60, dive, from = level(), each } = {}) => {
  for (let i = 0; i < Math.round(secs * hz); i++) {
    const [lat, lng] = g(i / hz);
    stepAttitude(from, lat * G, lng * G, spec, 1 / hz, dive);
    each?.(from, (i + 1) / hz);
  }
  return from;
};
const steady = (spec, g, lng = 0) => drive(spec, 6, () => [-g, lng]).roll;

const cars = CARS.map((c) => ({ id: c.id, tune: tuneOf(c.id) })).map((c) => ({ ...c, spec: c.tune.roll }));
const of = (id) => cars.find((c) => c.id === id).spec;

// --- how far, how fast --------------------------------------------------
{
  for (const { id, spec } of cars) {
    const lean = steady(spec, 1) * DEG, end = steady(spec, 0.8);
    let settle = 0;
    drive(spec, 4, () => [-0.8, 0], { each: (a, t) => { if (Math.abs(a.roll - end) > 0.05 * end) settle = t; } });
    console.log(`${id.padEnd(15)} ${F(lean)} deg at 1 g, ${F(steady(spec, 1.6) * DEG)} at 1.6, stop ${F(spec.max * DEG)}; ${F(spec.w / (2 * Math.PI), 2)} Hz, settles in ${F(settle, 2)} s, ${F((overshootOf(spec.zeta) - 1) * 100, 0)}% past`);
    // Never silly: a body past ten degrees is a boat, one under one never moved.
    check(lean > 1 && spec.max * ATTITUDE.rollOver * DEG < 10.6, `${id} leans ${F(lean, 2)} deg at 1 g with a stop at ${F(spec.max * DEG)}`);
    check(settle < 0.8, `${id} takes ${F(settle, 2)} s to settle: that is a boat`);
  }
  const order = ["jahra-pickup", "deera-sedan", "anniversary-30", "sahara-v12", "zeta-300-gtr", "black-demon"];
  const leans = order.map((id) => steady(of(id), 1) * DEG), hz = order.map((id) => of(id).w / (2 * Math.PI));
  console.log(`ordering  1 g: ${order.map((id, i) => `${id} ${F(leans[i])}`).join(" > ")}  ` +
    check(leans.every((l, i) => !i || l < leans[i - 1] * 0.92), `cars that should lean less and less at 1 g lean ${leans.map((l) => F(l, 2)).join(", ")}`));
  console.log(`          Hz: ${hz.map((h) => F(h, 2)).join(" < ")}  ` +
    check(hz.every((h, i) => !i || h > hz[i - 1] * 1.02) && hz.at(-1) > hz[0] * 2, `cars that should swing quicker and quicker run at ${hz.map((h) => F(h, 2)).join(", ")} Hz`));
  const all = cars.map((c) => [c.id, steady(c.spec, 1)]).sort((a, b) => a[1] - b[1]);
  console.log(`          least ${all[0][0]}, most ${all.at(-1)[0]}  ` +
    check(all[0][0] === "black-demon" && all.at(-1)[0] === "jahra-pickup", `${all[0][0]} leans least and ${all.at(-1)[0]} most`) + " " +
    check(all.at(-1)[1] > all[0][1] * 3.5, `the softest car leans only ${F(all.at(-1)[1] / all[0][1], 2)}x the stiffest`));
  const suv = rollSpecFor({ style: "suv" }), sedan = rollSpecFor();
  console.log(`traffic   an SUV leans ${F(steady(suv, 1) * DEG)} deg at ${F(suv.w / (2 * Math.PI), 2)} Hz, a saloon ${F(steady(sedan, 1) * DEG)} at ${F(sedan.w / (2 * Math.PI), 2)}  ` +
    check(steady(suv, 1) > steady(sedan, 1) * 1.08 && suv.w < sedan.w * 0.95, "an SUV in the traffic leans like a saloon"));
  const g = new Set(cars.map((c) => F(c.spec.w, 3) + F(c.spec.perG, 4)));
  console.log(`          ${g.size} different bodies among ${cars.length} cars  ` + check(g.size >= cars.length - 1, `only ${g.size} different bodies among ${cars.length} cars`));
}

// --- the soft limit ------------------------------------------------------
{
  let least = Infinity, who = "";
  for (const { id, spec } of cars) {
    let was = 0;
    for (const g of [0.2, 0.4, 0.8, 1.2, 1.43, 1.7, 2.2, 3, 4, 6]) {
      const now = steady(spec, g);
      check(now > was, `${id} leans no further at ${g} g than below it: it is sitting on a hard stop`);
      check(now < spec.max, `${id} leans ${F(now * DEG, 2)} deg at ${g} g, past its own limit`);
      was = now;
    }
    const more = steady(spec, 1.7) / steady(spec, 1.43) - 1;
    if (more < least) { least = more; who = id; }
    // ...and at town speeds the springs are still just springs.
    check(Math.abs(steady(spec, 0.3) / (0.3 * spec.perG) - 1) < 0.03, `${id} does not follow the force at 0.3 g`);
  }
  console.log(`soft      every car leans further at every step from 0.2 to 6 g; from 1.43 to 1.7 g at least ${F(least * 100)}% (${who})  ` +
    check(least > 0.03, `${who} gains only ${F(least * 100)}% from 1.43 to 1.7 g: the limit is a wall again`));
  check(Math.abs(softLimit(1e9) - 1) < 1e-9 && softLimit(-2) === -softLimit(2), "the soft limit is not even-handed");
}

// --- left, right ---------------------------------------------------------
{
  for (const { id, spec } of cars) {
    const set = steady(spec, 0.9);
    const a = drive(spec, 4, () => [0.9, 0]);
    let cross = 0, peak = 0, last = a.roll, back = 0, settle = 0, jump = 0;
    drive(spec, 3, (t) => [0.9 - 1.8 * Math.min(1, t / 0.15), 0], { from: a, each: (b, t) => {
      if (!cross && b.roll > 0) cross = t;
      if (!cross && b.roll < last - 1e-6) back++;
      jump = Math.max(jump, Math.abs(b.roll - last));
      peak = Math.max(peak, b.roll); last = b.roll;
      if (Math.abs(b.roll - set) > 0.05 * set) settle = t;
    } });
    const over = peak / set - 1;
    check(back === 0, `${id} goes further over before it comes back`);
    check(cross > 0.1 && cross < 0.27, `${id} crosses level ${F(cross * 1000, 0)} ms after the flick`);
    check(over > 0.005 && over < 0.3, `${id} swings ${F(over * 100)}% past where it settles`);
    check(settle < 1, `${id} is still moving ${F(settle, 2)} s after the flick`);
    check(jump < 0.17 * 2 * set, `${id} moves ${F(jump * DEG, 2)} deg in one frame of a flick: it snaps`);
  }
  // 1 Hz slalom at 100 km/h, 0.9 g each way.
  const slalom = (spec) => { let peak = 0; drive(spec, 6, (t) => [-0.9 * Math.sin(2 * Math.PI * t), 0], { each: (a, t) => { if (t > 3) peak = Math.max(peak, Math.abs(a.roll)); } }); return peak * DEG; };
  const p = slalom(of("jahra-pickup")), s = slalom(of("deera-sedan")), z = slalom(of("zeta-300-gtr"));
  console.log(`flick     every car crosses over once and takes a set; a 1 Hz slalom swings the pickup ${F(p)} deg, the saloon ${F(s)}, the GTR ${F(z)}  ` +
    check(p > s * 1.2 && s > z * 1.8 && p < 9, `the slalom swings ${F(p)}, ${F(s)} and ${F(z)} deg`));
}

// --- coilovers -----------------------------------------------------------
{
  let flat = 0, quick = Infinity;
  for (const c of CARS) {
    const off = rollSpecFor(c, false), on = rollSpecFor(c, true);
    flat = Math.max(flat, steady(on, 1) / steady(off, 1)); quick = Math.min(quick, on.w / off.w);
  }
  console.log(`coilovers at least ${F((1 - flat) * 100, 0)}% flatter and ${F((quick - 1) * 100, 0)}% quicker on every car  ` +
    check(flat < 0.8 && quick > 1.15, `coilovers leave ${F(flat, 2)} of the lean and ${F(quick, 2)}x the speed`));
  const bought = tuneOf("deera-sedan", ["coilovers"]).roll, fresh = tuneOf("deera-sedan").roll;
  check(bought.w > fresh.w && bought.perG < fresh.perG, "coilovers bought in the garage do not reach the body");
}

// --- the loaded corner ---------------------------------------------------
{
  let least = Infinity;
  for (const { id, spec, tune } of cars) {
    // Compression at each corner, metres. This is a corner that leans the car toward +roll.
    const at = (a) => ({ outerF: Math.sin(a.roll) * spec.halfTrack + Math.sin(a.pitch) * spec.halfBase, outerR: Math.sin(a.roll) * spec.halfTrack - Math.sin(a.pitch) * spec.halfBase,
      innerF: -Math.sin(a.roll) * spec.halfTrack + Math.sin(a.pitch) * spec.halfBase, innerR: -Math.sin(a.roll) * spec.halfTrack - Math.sin(a.pitch) * spec.halfBase });
    const run = (lat, lng) => at(drive(spec, 4, () => [-lat, lng], { dive: tune.diveMax }));
    const inn = run(0.5, -0.5), out = run(0.5, 0.5), turn = run(0.5, 0), stop = run(0, -0.5);
    check(inn.outerF > Math.max(inn.outerR, inn.innerF, inn.innerR), `${id}: braking into a corner does not load the outer front most`);
    check(out.outerR > Math.max(out.outerF, out.innerF, out.innerR), `${id}: power out of a corner does not load the outer rear most`);
    least = Math.min(least, inn.outerF / (turn.outerF + stop.outerF));
  }
  console.log(`corners   brakes load the outer front, power the outer rear; together at least ${F((least - 1) * 100)}% more than one at a time  ` +
    check(least > 1.005 && least < 1.2, `braking and turning together load the outer front ${F(least, 3)}x the two apart`));
}

// --- the axis, and the give ----------------------------------------------
{
  for (const { id, spec } of cars) {
    const a = level(); let first = 0;
    drive(spec, 3, () => [-0.8, 0], { from: a, each: (b, t) => { if (t < 0.035) first = Math.abs(b.sway) / spec.sway / 0.8 - b.roll / (0.8 * spec.perG); } });
    // Leaning toward +roll carries the top toward -x. The line that stays put is the axis.
    const across = (h) => shellShift(a, spec) - Math.sin(a.roll) * h;
    check(Math.abs(across(spec.centre) - a.sway) < 1e-9, `${id}: the shell does not turn about its own axis`);
    check(a.sway < 0 && a.sway > -0.03, `${id}: the shell gives ${F(a.sway * 1000)} mm, which is not a little and outward`);
    check(across(1) < across(0.5) && across(0.5) < 0, `${id}: the body does not go outward in a corner`);
    check(first > 0, `${id}: the shell leans before it steps out`);
  }
  const p = of("jahra-pickup"); const a = drive(p, 3, () => [-0.8, 0]);
  console.log(`axis      the pickup turns about a line ${F(p.centre * 1000, 0)} mm up and gives ${F(-a.sway * 1000)} mm outward at 0.8 g  ` + check(p.centre > 0.05, "the pickup rolls about the tarmac"));
}

// --- the clock -----------------------------------------------------------
{
  let worst = 0, wild = 0;
  for (const { id, spec } of cars) {
    const run = (hz) => { const seen = []; drive(spec, 3, (t) => [Math.floor(t / 0.5 + 1e-9) % 2 ? 1.1 : -1.1, Math.floor(t + 1e-9) % 2 ? 0.4 : -0.8], { hz, each: (a, t) => { if (Math.abs(t * 10 - Math.round(t * 10)) < 1e-6) seen.push(a.roll); wild = Math.max(wild, Math.abs(a.roll)); } }); return seen; };
    const [a, ...rest] = [20, 30, 60, 120].map(run);
    for (const b of rest) for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
    const s = steady(spec, 1), t144 = drive(spec, 6, () => [-1, 0], { hz: 144 }).roll;
    check(Math.abs(s - t144) < 1e-6, `${id} leans differently at 144 fps`);
    const again = run(60), once = run(60);
    check(again.every((x, i) => x === once[i]), `${id} is not repeatable`);
  }
  console.log(`clock     20, 30, 60 and 120 fps agree to ${F(worst * DEG, 3)} deg through a slalom on and off the brakes  ` +
    check(worst * DEG < 0.35, `frame rate moves the lean by ${F(worst * DEG, 2)} deg`));
  const hitch = drive(of("jahra-pickup"), 4, () => [-1.4, -1], { hz: 2 });
  check(Number.isFinite(hitch.roll) && Math.abs(hitch.roll) < 0.2, `half-second frames throw the pickup to ${hitch.roll}`);
}

// --- the camera ----------------------------------------------------------
{
  let most = 0;
  for (const h of [-0.6, -0.2, 0, 0.2, 0.6]) for (const v of [10, 50, 110]) for (const s of [-8, 0, 8]) for (const d of [-8, -0.7, 0, 0.7, 8]) most = Math.max(most, Math.abs(rollTarget(h, v, 110, s, d)));
  const turn = rollTarget(0.12, 40, 110, 0, 0);
  console.log(`camera    banks ${F(turn * DEG, 2)} deg in a turn, never past ${F(most * DEG, 2)}  ` +
    check(most <= CAM_ROLL_MAX && most * DEG < 2, `the chase camera banks ${F(most * DEG)} deg`) + " " +
    check(turn > 0 && turn * 3 < steady(of("black-demon"), 1), `the camera banks ${F(turn * DEG, 2)} deg in a turn, too close to what the car leans`));
}

if (fail.length) {
  console.log(`\n${fail.length} FAILED\n  ` + fail.join("\n  "));
  process.exit(1);
}
console.log("\nevery car leans its own way, and none of them hits a wall");
