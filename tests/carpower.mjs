// Every car pulls in its own way. No browser.
//
//   npm run test:carpower
//
// The nine cars in the showroom shared four engines, one gearbox and one
// answer to the pedal, so eight pairs of them were the same car with a
// different number on the card: the Sahara and the Falcon were within a
// tenth of each other on every single thing a driver can feel. Each has its
// own record now (carpower.ts), and this is what keeps them apart.
import { readFileSync } from "node:fs";
import { GAME, drive, measure } from "./lib/pull.mjs";
import { CAR_POWER, PLAIN_ANSWER, newPush, ownEngineOf, stepPush } from "../src/game/carpower.ts";
import { ENGINES, asHeard, clutchRev, getEngine, landingRev, layoutTag, torqueShape } from "../src/game/engines.ts";
import { ENGINE_VOICES } from "../src/game/voices.ts";
import { revFractionIn } from "../src/game/gears.ts";
import { HANDLING as H } from "../src/game/handling.ts";
import { PACE, liftDecel, looksLikeBraking } from "../src/game/pedal.ts";
import { launchThrustFor, zeroTo100For } from "../src/game/accel.ts";
import { CARS, SHOWROOM_ROSTER, computeEffects, freshBuild, getCar, loadGarage, showroomTune } from "../src/game/mods.ts";
import { RIVALS, rivalCar } from "../src/game/rivals.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const shop = CARS.filter((c) => SHOWROOM_ROSTER.has(c.id));

const WHAT = {
  t60: "0-60", t100: "0-100", t200: "0-200", t80120: "80-120", m1000: "1000 m",
  peak: "peak push", peakAt: "at km/h", answer: "answer", limiter: "limiter",
};
const KEYS = Object.keys(WHAT);
/** Within ten percent of each other, against the larger. A car that cannot do
 *  a thing at all is not like one that can. */
const close = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) <= 0.1 * Math.max(a, b));
const alike = (a, b) => KEYS.filter((k) => close(a[k], b[k]));
const show = (m) =>
  [m.t60.toFixed(2), m.t100.toFixed(2), m.t200?.toFixed(1) ?? "-", m.t80120.toFixed(2), m.m1000.toFixed(1),
    (m.peak / 9.81).toFixed(2) + " g", m.peakAt.toFixed(0), m.answer.toFixed(2) + " s", String(Math.round(m.limiter))];

// --- 1. No two of the nine are the same car ---
{
  const M = Object.fromEntries(shop.map((c) => [c.id, measure(GAME, showroomTune(c.id))]));
  const row = (id, cells) => console.log(id.padEnd(14) + cells.map((x) => x.padStart(10)).join(""));
  row("", Object.values(WHAT));
  for (const c of shop) row(c.id, show(M[c.id]));
  let worst = [], n = 0;
  for (let i = 0; i < shop.length; i++) for (let j = i + 1; j < shop.length; j++) {
    const a = shop[i].id, b = shop[j].id, same = alike(M[a], M[b]);
    n++;
    if (same.length > worst.length) worst = same;
    check(same.length <= 2, `${a} and ${b} are the same car again: within 10% on ${same.map((k) => WHAT[k]).join(", ")}`);
  }
  console.log(`\napart       ${n} pairs, none alike on more than ${worst.length} of the ${KEYS.length}  ` + check(shop.length === 9, `${shop.length} cars in the showroom, not nine`));

  // The same two cars with their records taken away: what this is here to see.
  const bare = (id, engine) => {
    const c = getCar(id), t = showroomTune(id), e = getEngine(engine);
    const lc = { ceiling: Math.max(115, (c.topSpeedKmh / 3.6) * 1.25), gripAccel: t.gripAccel, downforce: t.downforce, tractionMult: t.tractionMult, driveShare: t.driveShare, engine: e, boostMult: 0, twinTurbo: false };
    return measure(GAME, { ...t, engine: e, ownEngine: e, answer: PLAIN_ANSWER, launchThrust: launchThrustFor(c.zeroTo100s, lc) });
  };
  const was = alike(bare("sahara-v12", "v8-57"), bare("falcon-720", "v8-57"));
  console.log(`before      the Sahara and the Falcon on the engine they shared: alike on ${was.length} of ${KEYS.length}  ` + check(was.length > 6, "this test cannot see the fault it is for"));
}

// --- 2. The card still holds, and so does the governor ---
{
  let worst = 0, id = "", short = 0, slow = "";
  for (const c of CARS) {
    const t = showroomTune(c.id), off = Math.abs(drive(GAME, t, { to: 100 }).time - c.zeroTo100s) / c.zeroTo100s;
    if (off > worst) { worst = off; id = c.id; }
    const left = t.topSpeedKmh - drive(GAME, t, { until: 240 }).kmh;
    if (left > short) { short = left; slow = c.id; }
    // ...and it gets there in top with revs in hand. The gears used to end at
    // 320 for everybody, so the five fastest cars sat on the rev limiter
    // from there to the end of the straight.
    const e = t.engine, top = revFractionIn(5, t.topSpeedKmh, landingRev(e, 5), e.box.at);
    check(top < H.limiterRevStart, `${c.id} is on its rev limiter at its own top speed (${top.toFixed(2)} of the dial)`);
  }
  console.log(`cards       worst ${(worst * 100).toFixed(1)}% off its 0-100, on ${id}  ` + check(worst < 0.06, `${id} is ${(worst * 100).toFixed(1)}% off its card`));
  console.log(`top speed   every car reaches its own, worst ${short.toFixed(2)} km/h short${slow ? ` (${slow})` : ""}  ` + check(short < 1, `${slow} stops ${short.toFixed(1)} km/h under its governor`));
}

// --- 3. Dearer is faster over a race ---
{
  // The Kaiju is the exception its own card makes: it costs more than the
  // Sahara and the Falcon, and its card gives it 310 km/h to their 385 and
  // 360. It is bought for its grip. And past 5 km the pickup's 195 loses to
  // the free hatch's 203, which is also on the cards.
  const byPrice = [...shop].sort((a, b) => b.price - a.price).filter((c) => c.id !== "kaiju-r");
  const lines = [];
  for (const km of [1, 2, 5]) {
    const T = byPrice.map((c) => drive(GAME, showroomTune(c.id), { metres: km * 1000 }).time);
    for (let i = 1; i < T.length; i++) check(T[i - 1] < T[i], `over ${km} km ${byPrice[i - 1].id} (${T[i - 1].toFixed(1)} s) loses to the cheaper ${byPrice[i].id} (${T[i].toFixed(1)} s)`);
    lines.push(`${km} km ${T[0].toFixed(0)} to ${T.at(-1).toFixed(0)} s`);
  }
  console.log(`price       dearer is quicker at every step but the Kaiju: ${lines.join(", ")}  ` + check(!fail.some((f) => f.startsWith("over ")), "the price order is broken"));
}

// --- 4. An engine out of the shop ---
{
  let n = 0;
  for (const c of shop) for (const e of ENGINES) {
    const b = structuredClone(freshBuild(c.id));
    b.owned.push(`engine-${e.id}`); b.equipped.engine = `engine-${e.id}`;
    const t = computeEffects({ kd: 0, cars: [c.id], car: c.id, builds: { [c.id]: b } }, c.id), stock = showroomTune(c.id);
    const itsOwn = t.engine.id === e.id && t.engine.redlineRpm === e.redlineRpm && !t.engine.turbo && [0.15, 0.5, 0.95].every((r) => torqueShape(t.engine, r) === torqueShape(e, r));
    check(itsOwn, `${e.id} in ${c.id} does not pull like ${e.id}`);
    check(t.answer === stock.answer && t.engine.box === stock.engine.box, `${e.id} changed how ${c.id} answers or shifts`);
    const z = zeroTo100For(t);
    check(Number.isFinite(z) && z < 20, `${c.id} with ${e.id} never gets to 100`);
    n++;
    if (e.id === "v8-40fp") {
      const now = drive(GAME, t, { metres: 5000 }).time, was = drive(GAME, stock, { metres: 5000 }).time;
      check(now < was, `the dearest engine in the shop makes ${c.id} slower: ${now.toFixed(1)} s over 5 km, ${was.toFixed(1)} as delivered`);
    }
  }
  console.log(`swaps       ${n} engines into cars: each brings its own curve, the car keeps its answer, and the 34,000 KD one never slows a car down  ` + check(true));
}

// --- 5. A save from before ---
{
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
  store.set("gulf-road-nights-garage", JSON.stringify({
    kd: 900, car: "sahara-v12", cars: ["sahara-v12", "falcon-720", "black-demon"],
    builds: {
      "sahara-v12": { owned: ["ecu", "turbo"], equipped: { aspiration: "turbo" } },
      "falcon-720": { owned: ["engine-v8-40fp"], equipped: { engine: "engine-v8-40fp" } },
      "black-demon": freshBuild("black-demon"),
    },
  }));
  const g = loadGarage();
  const s = computeEffects(g, "sahara-v12"), f = computeEffects(g, "falcon-720"), d = computeEffects(g, "black-demon");
  delete globalThis.localStorage;
  console.log(`old saves   the Sahara opens with its ${layoutTag(s.engine)} and keeps its turbo, the Falcon keeps the engine it was given, the Demon is as delivered  ` +
    check(s.engine.id === "v12-40" && s.boostMult === 0.25 && zeroTo100For(s) < showroomTune("sahara-v12").zeroTo100s, "a Sahara from an old save lost something") +
    check(f.engine.id === "v8-40fp" && f.engine.redlineRpm === 9000, "a Falcon from an old save lost its engine") +
    check(d.launchThrust === showroomTune("black-demon").launchThrust && d.boostMult === 0.45, "a Demon from an old save is not the one the showroom sells"));
}

// --- 6. The pedal ---
{
  // The same at every frame rate, and a lift is a lift.
  let spread = 0, late = 0;
  for (const c of CARS) {
    const t = showroomTune(c.id), at = [30, 60, 144].map((hz) => {
      const p = newPush();
      for (let i = 0; i < hz * 0.5; i++) stepPush(p, 1, 1 / hz, t.answer, t.engine);
      const up = [p.gas, p.spool];
      stepPush(p, 0, 1 / hz, t.answer, t.engine);
      late = Math.max(late, p.gas);
      return up;
    });
    for (const k of [0, 1]) spread = Math.max(spread, Math.max(...at.map((x) => x[k])) - Math.min(...at.map((x) => x[k])));
    const a = t.answer;
    check(a.pickup >= 4 && a.shift >= 0.05 && a.shift <= 0.4 && a.flywheel > 0.4 && a.flywheel < 2, `${c.id}'s answer is outside what a player on a key or a phone can drive`);
    // A lift that slows a car like brakes would light its brake lamps for
    // everybody who only knows its speed.
    const v = 40, lift = H.dragA * v * v + H.dragB + H.engineBrakeK * a.engineBrake;
    check(!looksLikeBraking(-lift, v), `${c.id} looks like it is braking when it only lifts (${lift.toFixed(1)} m/s² against ${(liftDecel(v) + PACE.brakeSeen).toFixed(1)})`);
  }
  console.log(`pedal       half a second of gas is the same at 30, 60 and 144 Hz (spread ${spread.toExponential(0)}), and nothing pushes after a lift  ` +
    check(spread < 1e-9, `the pedal answers ${spread} differently between frame rates`) + check(late === 0, "a car goes on pushing after the foot is off"));
}

// --- 7. Every car on the roster has a record, a voice and a line ---
{
  const ar = new Set(), en = new Set();
  for (const c of CARS) {
    const p = CAR_POWER[c.id], e = ownEngineOf(c);
    check(!!p, `${c.id} has no record in carpower.ts`);
    if (!p) continue;
    const at = p.box.at;
    check(at.length === 7 && at.every((x, i) => i === 0 ? x === 0 : x > at[i - 1]), `${c.id}'s gears do not go up`);
    // The most the shop's own parts can put on a governor: the twin turbo and the tall drive.
    check(at[6] > c.topSpeedKmh + 56, `${c.id} runs out of top gear at ${at[6]} km/h, which a built one can reach`);
    check(ENGINE_VOICES[asHeard(e).id], `${c.id}'s engine has no voice`);
    check(clutchRev(e) >= 0.12 && clutchRev(e) <= 1, `${c.id} launches off its own dial`);
    check(showroomTune(c.id).engine === e, `${c.id} does not race with its own engine`);
    check(c.pulls.en.length <= 75 && c.pulls.ar.length <= 75, `${c.id}'s line is too long for a card`);
    check(/[؀-ۿ]/.test(c.pulls.ar) && !/[A-Za-z]/.test(c.pulls.ar), `${c.id} has no Arabic line`);
    ar.add(c.pulls.ar); en.add(c.pulls.en);
  }
  check(Object.keys(CAR_POWER).every((id) => CARS.some((c) => c.id === id)), "a record for a car that does not exist");
  console.log(`records     ${CARS.length} cars, ${en.size} lines in English and ${ar.size} in Arabic  ` + check(ar.size === CARS.length && en.size === CARS.length, "two cars are described the same way"));
  const v12 = ownEngineOf(getCar("sahara-v12"));
  console.log(`the V12     ${layoutTag(v12)} to ${v12.redlineRpm}, with the ${asHeard(v12).id} voice  ` + check(v12.cylinders === 12 && !ENGINES.includes(v12), "the Sahara has no twelve of its own"));
  check(RIVALS.every((r) => showroomTune(rivalCar(r).id).engine === ownEngineOf(rivalCar(r))), "a rival is not in the car the showroom sells");
}

// --- 8. ...and the game drives on it ---
{
  const e = readFileSync(new URL("../src/game/engine.ts", import.meta.url), "utf8");
  check(/this\.push\.gas \* Math\.max\(0, power/.test(e), "the push no longer follows this car's pedal");
  check(/boostShare\(this\.tune\.engine, this\.push\.spool\)/.test(e), "the factory turbo is not in the torque");
  check(/upshiftAt\(g, shiftAt, gears\)/.test(e) && /revFractionIn\(this\.gearHeld, kmh, landingRev\([^)]*\), gears\)/.test(e), "the car is on somebody else's gearbox");
  check((e.match(/setEngine\(asHeard\(this\.tune\.engine\)\)/g) ?? []).length === 2, "the sound is not told whose voice to use");
  check(/this\.spin\.quick = this\.tune\.answer\.flywheel/.test(e), "the revs do not have this car's flywheel");
  check(!/HANDLING\.shiftUpTime/.test(e), "an upshift takes the same time in every car again");
}

console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
process.exit(fail.length ? 1 : 0);
