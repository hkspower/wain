// Brake pads: how the brakes behave, measured as stops.
//
//   npm run test:brakepads      (no browser, no dev server)
//
// A pad is a trade, and a trade nobody can feel is a line in a shop. So every
// one of the six is fitted to three cars and stopped, from 100 and 200 km/h,
// stone cold and again after five hard stops eight seconds apart, through the
// same foot (pedal.ts) and the same solver (brakes.ts) the race runs. The
// table it prints is the one in the shop's notes.
import { readFileSync } from "node:fs";
import { HANDLING as H } from "../src/game/handling.ts";
import { solveBrakes, newBrakeState, pedalAtLimit } from "../src/game/brakes.ts";
import { gripAtSpeed } from "../src/game/grip.ts";
import { CARS, PARTS, computeEffects, freshBuild } from "../src/game/mods.ts";
import { SLOT_DEFAULT } from "../src/game/shopParts.ts";
import { PADS, STREET_PAD, biteNow, padFade } from "../src/game/brakePads.ts";
import { newFoot, solveFoot } from "../src/game/pedal.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const DT = 1 / 60;
const GAP = 8;

const tuneFor = (car, parts = []) => {
  const b = structuredClone(freshBuild(car));
  for (const id of parts) {
    const p = PARTS.find((x) => x.id === id);
    if (!b.owned.includes(id)) b.owned.push(id);
    if (p.cat === "brakes" || p.cat === "pads" || p.cat === "tires") b.equipped[p.cat] = id;
  }
  return computeEffects({ kd: 0, cars: [car], car, builds: { [car]: b } }, car);
};
const stop = (tune, kmh, s = newBrakeState()) => {
  const f = newFoot();
  let v = kmh / 3.6, d = 0, lock = 0;
  while (v > 0.3) {
    const grip = gripAtSpeed(tune.gripAccel * H.cornerGripScale, tune.downforce, v);
    const edge = { speed: v, latDemand: 0, grip, throttle: 0, tune };
    const limit = pedalAtLimit(s, edge);
    const press = solveFoot(f, { dt: DT, button: 1, trigger: 0, limit, limitStraight: limit, hasAbs: tune.hasAbs });
    const b = solveBrakes(s, { dt: DT, brake: press, steer: 0, ...edge });
    lock = Math.max(lock, b.lock);
    v = Math.max(0, v - (b.decel + H.dragA * v * v + H.dragB) * DT);
    d += v * DT;
  }
  return { d, lock };
};
/** The sixth stop: five before it, each with eight seconds back up to speed. */
const hot = (tune, kmh, n = 5) => {
  const s = newBrakeState();
  for (let i = 0; i < n; i++) {
    stop(tune, kmh, s);
    for (let t = 0; t < GAP; t += DT) solveBrakes(s, { dt: DT, brake: 0, speed: ((kmh / 3.6) * t) / GAP, latDemand: 0, steer: 0, throttle: 1, tune });
  }
  return stop(tune, kmh, s);
};

const ids = PARTS.filter((p) => p.cat === "pads").map((p) => p.id);
const LAB = [["jahra-pickup", "Jahra Pickup"], ["wain-special", "Wain Special (free)"], ["black-demon", "Demon Hunter"]];
const T = {};
for (const [car, name] of LAB) {
  console.log(`\n${name}`.padEnd(29) + "100 cold  100 hot | 200 cold  200 hot   (m)");
  for (const id of ids) {
    const t = tuneFor(car, [id]);
    const r = (T[`${car}/${id}`] = [stop(t, 100).d, hot(t, 100).d, stop(t, 200).d, hot(t, 200).d]);
    console.log(`  ${PARTS.find((p) => p.id === id).name.padEnd(25)} ${r.map((x, i) => x.toFixed(1).padStart(i ? 8 : 6)).join("").replace(/(.{30})$/, "$1")}`);
  }
}
const at = (car, pad) => T[`${car}/pads-${pad}`];
console.log("");

// --- 1. The shelf and the solver agree ---
check(ids.length === 6 && ids.every((id) => PADS[id]), "a pad on sale has no numbers behind it");
check(Object.keys(PADS).every((id) => ids.includes(id)), "a pad has numbers and is not on sale");
check(SLOT_DEFAULT.pads === "pads-street" && tuneFor("wain-special").pad === STREET_PAD, "an empty slot is not the street pads");

// --- 2. Nothing changes for a car that never buys any: cold is the old stop ---
for (const c of CARS) for (const kmh of [100, 200]) {
  const t = tuneFor(c.id);
  const was = stop({ ...t, pad: undefined }, kmh).d, is = stop(t, kmh).d;
  check(Math.abs(was - is) < 0.15, `${c.id} from ${kmh}: a cold stop moved from ${was.toFixed(1)} to ${is.toFixed(1)} m on the pads it came with`);
}
console.log("unchanged   every car stops from cold where it did before there were pads  ok");

// --- 3. The trades, on the cars with ordinary discs ---
for (const car of ["jahra-pickup", "wain-special"]) {
  const [st, ce, sp, dr, tr, en] = ["street", "ceramic", "sport", "drift", "track", "endurance"].map((p) => at(car, p));
  check(st[3] > st[2] * 1.03, `${car}: street pads do not fade`);
  check([ce, sp, tr, en].every((p) => p[3] < st[3] - 2), `${car}: a bought pad is no better than the free one when hot`);
  check(ce[3] / ce[2] < 1.025, `${car}: ceramic is not steady`);
  check(sp[1] < ce[1] && ce[0] <= sp[0] + 0.05, `${car}: sport should win warm and ceramic cold`);
  check(tr[0] > st[0] + 0.2, `${car}: a stone-cold track pad should be worse than a street pad`);
  check(tr[1] === Math.min(st[1], ce[1], sp[1], dr[1], tr[1], en[1]), `${car}: track pads are not the best once warm`);
  check(en[3] < en[2] && en[3] === Math.min(st[3], ce[3], sp[3], dr[3], tr[3], en[3]), `${car}: endurance is not the best at the end`);
  check(dr[0] > st[0] && dr[2] > st[2], `${car}: rear pads cost no distance`);
}
console.log("trades      each of the six wins something and pays for it  ok");

// --- 4. The rear pads turn the car, and the others do not ---
{
  const turn = (pad) => {
    const tune = tuneFor("zeta-300", [pad]);
    let sum = 0;
    const s = newBrakeState();
    s.face = 200;
    for (let i = 0; i < 30; i++) sum += solveBrakes(s, { dt: DT, brake: 0.35, speed: 30, latDemand: 0.3, steer: 0.5, throttle: 0, tune }).yaw * DT;
    return sum;
  };
  const a = turn("pads-street"), b = turn("pads-drift");
  console.log(`rear        half a second on the brakes in a bend turns the car ${((a * 180) / Math.PI).toFixed(1)}° on street pads, ${((b * 180) / Math.PI).toFixed(1)}° on drift pads  ${check(b > a * 1.4, "drift pads do not bring the back round")}`);
}

// --- 5. They stack with a kit, inside the rules ---
{
  let worst = 0;
  for (const c of CARS) for (const id of ids) for (const kit of ["brakes-sport", "brakes-race", "brakes-carbon"]) {
    worst = Math.max(worst, stop(tuneFor(c.id, [id, kit]), 100).lock);
  }
  check(worst < 0.05, `a button locks the wheels in a straight line with some pads (${worst.toFixed(2)})`);
  const free = stop(tuneFor("jahra-pickup"), 200).d, pad = stop(tuneFor("jahra-pickup", ["pads-sport"]), 200).d;
  const kit = stop(tuneFor("jahra-pickup", ["brakes-race"]), 200).d, both = stop(tuneFor("jahra-pickup", ["brakes-race", "pads-sport"]), 200).d;
  console.log(`stacking    pickup from 200: free ${free.toFixed(1)}, sport pads ${pad.toFixed(1)}, racing kit ${kit.toFixed(1)}, both ${both.toFixed(1)} m  ${check(both < kit - 0.5 && kit < pad && pad < free, "pads and a kit do not add up")}`);
  const demon = stop(tuneFor("black-demon"), 200).d;
  for (const c of CARS.filter((x) => x.price <= 27500 && x.power < 1.5)) {
    const all = ["brakes-carbon", "tires-slick", "weight", "brake-lines", "brake-discs", "carbon-full", "coilovers", "bushes", "aero-floor", "aero-diffuser", "aero-splitter", "aero-skirts", "aero-canards", "spoiler"];
    for (const id of ids) {
      const d = stop(tuneFor(c.id, [...all, id]), 200).d;
      check(d > demon, `${c.id} with ${id} and every brake part stops from 200 in ${d.toFixed(1)} m, shorter than Demon Hunter's ${demon.toFixed(1)}`);
    }
  }
}

// --- 6. The one-line texts say what the pads do ---
{
  const text = Object.fromEntries(ids.map((id) => [id, PARTS.find((p) => p.id === id).desc]));
  const pct = (x) => `${x > 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`;
  for (const id of ids) {
    const p = PADS[id];
    if (p.bite > 1.03) check(text[id].includes(`${pct(p.bite - 1)} bite`), `${id}: the text does not say ${pct(p.bite - 1)} bite`);
    if (p.cold < 1 && p.rear === 0) check(text[id].includes(pct(p.bite * p.cold - 1)), `${id}: the text does not say ${pct(p.bite * p.cold - 1)} cold`);
  }
  const later = Math.round((at("jahra-pickup", "street")[3] / at("jahra-pickup", "street")[2] - 1) * 100);
  check(text["pads-street"].includes(`${later}% longer`), `street pads are ${later}% longer when hot and the text says otherwise`);
  const more = Math.round((at("jahra-pickup", "drift")[2] / at("jahra-pickup", "street")[2] - 1) * 100);
  check(text["pads-drift"].includes(`${more}% more stopping`), `drift pads cost ${more}% and the text says otherwise`);
  check(biteNow(STREET_PAD, 0) === 1 && padFade(STREET_PAD, 0) === 0, "the free pad is not neutral when cold");
  console.log("texts       every percentage in the shop is the one the solver uses  ok");
}

// --- 7. ...and the engine hands them over ---
{
  const engine = readFileSync(new URL("../src/game/engine.ts", import.meta.url), "utf8");
  check(/solveBrakes\(this\.bs, \{[^}]*tune: this\.tune,/.test(engine), "the engine does not give the brake solver the car as built, pads and all");
}

console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
process.exit(fail.length ? 1 : 0);
