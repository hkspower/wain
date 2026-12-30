// The mod shop's own rules, as sums.
//
//   npm run test:modshop      (no browser, no dev server)
//
// The shop sells about two hundred things. What goes wrong with a list like
// that is quiet: a part that changes nothing, a text that promises a number
// the part does not have, a stack nobody tried that turns a free car into the
// fastest thing on the road, a save that comes back different. Each is a
// check here.
import { zeroTo100For } from "../src/game/accel.ts";
import { HANDLING as H } from "../src/game/handling.ts";
import { solveBrakes, newBrakeState, pedalAtLimit } from "../src/game/brakes.ts";
import { gripAtSpeed } from "../src/game/grip.ts";
import { newFoot, solveFoot } from "../src/game/pedal.ts";
import { HORNS } from "../src/game/horns.ts";
import {
  CARS, EXCLUSIVE_CATS, EXHAUSTS, PARTS, computeEffects, fitPart, freshBuild, loadGarage, previewEffects,
} from "../src/game/mods.ts";
import { NOS_BOTTLES, NOS_KIT, OWNED_BITS, RIMS_OF_PART, SLOT_BITS, SLOT_DEFAULT } from "../src/game/shopParts.ts";
import { PADS, STREET_PAD } from "../src/game/brakePads.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const byId = new Map(PARTS.map((p) => [p.id, p]));
const save = (car, ids = []) => {
  const b = freshBuild(car);
  for (const id of ids) {
    const p = byId.get(id);
    if (!b.owned.includes(id)) b.owned.push(id);
    if (EXCLUSIVE_CATS.has(p.cat)) b.equipped[p.cat] = id;
  }
  return { kd: 0, cars: [car], car, builds: { [car]: b } };
};
const tune = (car, ids) => computeEffects(save(car, ids), car);
const stop = (t, kmh) => {
  const s = newBrakeState(), f = newFoot();
  let v = kmh / 3.6, d = 0;
  while (v > 0.3) {
    const grip = gripAtSpeed(t.gripAccel * H.cornerGripScale, t.downforce, v);
    const edge = { speed: v, latDemand: 0, grip, throttle: 0, tune: t };
    const limit = pedalAtLimit(s, edge);
    const press = solveFoot(f, { dt: 1 / 60, button: 1, trigger: 0, limit, limitStraight: limit, hasAbs: t.hasAbs });
    v = Math.max(0, v - (solveBrakes(s, { dt: 1 / 60, brake: press, steer: 0, ...edge }).decel + H.dragA * v * v + H.dragB) / 60);
    d += v / 60;
  }
  return d;
};

// --- 1. The list itself -----------------------------------------------
{
  check(byId.size === PARTS.length, "two parts share an id");
  for (const p of PARTS) {
    check(/^[a-z0-9-]+$/.test(p.id) && p.name && p.price >= 0 && p.desc.length > 10, `${p.id}: incomplete`);
    check(/^[\u0600-\u06FF\u0660-\u0669\s٫().]+$/.test(p.ar), `${p.id}: the Arabic name has something else in it: ${p.ar}`);
    if (!["turbo-big"].includes(p.id)) check(p.desc.length <= 132, `${p.id}: ${p.desc.length} letters is not one line`);
  }
  for (const table of [SLOT_BITS, OWNED_BITS, NOS_BOTTLES, RIMS_OF_PART, PADS, Object.fromEntries(Object.entries(SLOT_DEFAULT).filter(([c]) => PARTS.some((p) => p.cat === c)).map(([, id]) => id).map((id) => [id, 1]))]) {
    for (const id of Object.keys(table)) check(byId.has(id), `${id} has an effect and is not on sale`);
  }
  for (const id of Object.keys(SLOT_BITS)) check(EXCLUSIVE_CATS.has(byId.get(id)?.cat), `${id} works from a slot and has none`);
  for (const id of Object.keys(OWNED_BITS)) check(!EXCLUSIVE_CATS.has(byId.get(id)?.cat), `${id} works by being owned and sits in a slot`);
  for (const p of PARTS.filter((x) => x.cat === "exhaust")) check(EXHAUSTS[p.id], `${p.id} has no pipe behind it`);
  // The two lists of horns: this one is what is sold, horns.ts is what is heard.
  if (HORNS.length) {
    const sold = PARTS.filter((p) => p.cat === "horn" && p.id !== "horn-stock");
    check(sold.length === HORNS.length, `${sold.length} horns on sale, ${HORNS.length} with a voice`);
    for (const h of HORNS) {
      const p = byId.get(`horn-${h.id}`);
      check(p && p.name === h.name && p.ar === h.ar && p.price === h.price && p.desc === h.desc, `horn-${h.id}: the shop and horns.ts disagree`);
    }
  }
  console.log(`list        ${PARTS.length} parts, ${new Set(PARTS.map((p) => p.cat)).size} shelves, every effect is on sale and every id is one of a kind`);
}

// --- 2. A part that costs money and claims a number moves one ----------
const LOOKS = new Set(["paint", "finish", "glow", "cover", "lamps", "grille", "sidewall", "film", "rims", "horn", "wingskin"]);
{
  const sum = (t) => {
    const o = { ...t };
    for (const k of ["horn", "paint", "glow", "exhaust", "carId", "aspiration"]) delete o[k];
    return JSON.stringify(o);
  };
  let n = 0;
  for (const p of PARTS) {
    if (LOOKS.has(p.cat) || p.price === 0 || p.id === "bulb-halogen" || /Cosmetic/.test(p.desc)) continue;
    // On a turbo car with a kit in the boot: some of these say they need one.
    // The breathing parts say the opposite: they want an engine without one.
    const base = (/no turbo or supercharger/.test(p.desc) ? ["nos"] : ["turbo", "nos"]).filter((id) => byId.get(id).cat !== p.cat);
    // An engine is a change on a car that came with another one.
    const car = p.cat === "engine" ? CARS.find((c) => `engine-${c.engine}` !== p.id && c.price < 30000).id : "zeta-300";
    const with_ = sum(tune(car, [...base, p.id]));
    check(with_ !== sum(tune(car, base)), `${p.id} costs ${p.price} KD and changes nothing`);
    n++;
  }
  // The five weight parts are the steps to Weight Reduction, not more on top.
  const kilos = Object.keys(OWNED_BITS).filter((id) => OWNED_BITS[id].kg);
  check(tune("zeta-300", ["weight", ...kilos]).kgOff === 0 && tune("zeta-300", kilos).kgOff === 30, "the weight parts still count on a car that is already stripped");
  const none = tune("zeta-300"), cool = tune("zeta-300", ["cooler-water", "turbo-bearing"]);
  check(none.accelMult === cool.accelMult && none.boostMult === cool.boostMult, "an intercooler does something on a car without a turbo, and its text says it does not");
  console.log(`honest      ${n} parts that claim a number, and every one of them moves it`);
}

// --- 3. The numbers in the texts are the numbers in the parts -----------
{
  const said = (id, re) => { const m = byId.get(id).desc.match(re); return m ? Number(m[1].replace("−", "-")) : NaN; };
  const near = (id, what, is, re, tol = 0.051) => check(Math.abs(said(id, re) - is) <= tol, `${id}: the text says ${said(id, re)} ${what}, the part does ${is.toFixed(2)}`);
  const all = { ...SLOT_BITS, ...OWNED_BITS };
  for (const [id, b] of Object.entries(all)) {
    if (b.power) near(id, "% power", b.power * 100, /\+(\d+)% power/);
    if (b.grip) near(id, "grip", b.grip, /\+([\d.]+) grip/);
    if (b.brake) near(id, "braking", b.brake, /\+([\d.]+) braking/);
    if (b.downforce) near(id, "downforce", b.downforce, /\+([\d.]+) m\/s² downforce/, 0.001);
    if (b.kg) near(id, "kg", b.kg, /(\d+) kg off/);
    if (b.top) {
      const t = byId.get(id).desc;
      const m = t.match(/(?:for|only) (\d+) km\/h off the governor/) ?? t.match(/\+(\d+) km\/h on the governor/);
      check(m && Number(m[1]) === Math.abs(b.top), `${id}: ${b.top} km/h on the governor, and the text says ${m?.[1] ?? "nothing"}`);
    }
    if (b.boost) near(id, "% boost", (b.boost - 1) * 100, /(\d+)% more boost/);
  }
  const share = (kg) => (kg / 1400) * 100;
  for (const id of Object.keys(OWNED_BITS).filter((x) => x.startsWith("light-"))) near(id, "% from the kilos", share(OWNED_BITS[id].kg), /\+([\d.]+)% power, braking/);
  for (const [id, k] of Object.entries(NOS_BOTTLES)) {
    near(id, "m/s²", k.shove, /\+(\d+) m\/s²/);
    const s = byId.get(id).desc.match(/up to (\d+) s|only ([\d.]+) s/);
    check(s && Number(s[1] ?? s[2]) === k.seconds, `${id}: the bottle lasts ${k.seconds} s and the text says otherwise`);
    const r = byId.get(id).desc.match(/(?:about) (\d+) s(?: to refill|\.)/);
    check(r && Math.abs(Number(r[1]) - 1 / k.refill) < 0.6, `${id}: it refills in ${(1 / k.refill).toFixed(1)} s and the text says ${r?.[1]}`);
  }
  for (const id of ["exhaust-oval", "exhaust-screamer"]) near(id, "% power", EXHAUSTS[id].power * 100, /\+(\d+)% power/);
  console.log("texts       power, grip, braking, downforce, kilos, governor, boost and bottles all read back");
}

// --- 4. No stack makes a cheap car a Demon Hunter -----------------------
//
// Every car under 30,000 KD against a Demon Hunter as it is sold. There are
// far too many builds to try them all, so this is a search: from a full build
// and from random ones, swap the part in every slot and take off every owned
// part until nothing improves the number. The random starts are what catch a
// build the first climb would walk past.
{
  const demon = tune("black-demon", []);
  // Level is not behind: other work moves these numbers by a per cent or two.
  const CLEAR = 0.03;
  const GOALS = {
    "0-100": (t) => zeroTo100For(t),
    "200-0": (t) => stop(t, 200),
    grip: (t) => -t.gripAccel,
    "top speed": (t) => -t.topSpeedKmh,
  };
  const slots = [...EXCLUSIVE_CATS].filter((c) => !LOOKS.has(c) && c !== "bulbs");
  const shelf = Object.fromEntries(slots.map((c) => [c, [undefined, ...PARTS.filter((p) => p.cat === c).map((p) => p.id)]]));
  // Only what can move one of these four: a diffuser is in, a sticker is not.
  const additive = PARTS.filter((p) => !EXCLUSIVE_CATS.has(p.cat) && !/Cosmetic/.test(p.desc)).map((p) => p.id);
  let seed = 20260;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const climb = (car, of, start) => {
    let { own, fit } = start;
    const run = () => of(tune(car, [...own, ...Object.values(fit).filter(Boolean)]));
    let best = run();
    for (let better = true; better; ) {
      better = false;
      for (const slot of slots) for (const id of shelf[slot]) {
        if (id === fit[slot]) continue;
        const was = fit[slot];
        fit[slot] = id;
        const v = run();
        if (v < best - 1e-9) { best = v; better = true; } else fit[slot] = was;
      }
      for (const id of additive) {
        const was = own;
        own = own.includes(id) ? own.filter((x) => x !== id) : [...own, id];
        const v = run();
        if (v < best - 1e-9) { best = v; better = true; } else own = was;
      }
    }
    return best;
  };
  const cheap = CARS.filter((c) => c.price < 30000);
  for (const [goal, of] of Object.entries(GOALS)) {
    const target = of(demon);
    let top = { v: Infinity, id: "" };
    let starts = 0;
    for (const car of cheap) {
      const v = climb(car.id, of, { own: [...additive], fit: {} });
      starts++;
      if (v < top.v) top = { v, id: car.id };
    }
    // Six more climbs, from nowhere in particular, on the car that came closest.
    for (let k = 0; k < 6; k++) {
      const v = climb(top.id, of, {
        own: additive.filter(() => rnd() < 0.5),
        fit: Object.fromEntries(slots.map((c) => [c, shelf[c][Math.floor(rnd() * shelf[c].length)]])),
      });
      starts++;
      if (v < top.v) top = { v, id: top.id };
    }
    // Both kinds of number: seconds and metres are positive, grip and speed negated.
    const behind = (top.v - target) / Math.abs(target);
    console.log(`balance     ${goal.padEnd(9)} best of ${starts} searches over ${cheap.length} cars: ${Math.abs(top.v).toFixed(2)} (${top.id}); Demon Hunter as sold ${Math.abs(target).toFixed(2)}  ${check(behind >= CLEAR, `${top.id} with parts is ${(behind * 100).toFixed(1)}% behind a standard Demon Hunter at ${goal}, and less than ${CLEAR * 100}% is not clearly behind`)} (${(behind * 100).toFixed(1)}% behind)`);
  }
}

// --- 5. Nothing moves for a car that buys nothing, or a save from before ---
{
  for (const c of CARS) {
    const t = tune(c.id);
    check(t.pad === STREET_PAD && t.wetKeep === 0 && t.kgOff === 0 && JSON.stringify(t.nos) === JSON.stringify(NOS_KIT), `${c.id} is sold with something it was not sold with`);
    const miss = Math.abs(zeroTo100For(t) / c.zeroTo100s - 1);
    check(miss < 0.06, `${c.id}: the card says ${c.zeroTo100s} s to 100 and it does ${zeroTo100For(t).toFixed(2)}`);
  }
  const old = {
    kd: 1234, cars: ["wain-special", "zeta-300"], car: "zeta-300",
    builds: {
      "wain-special": freshBuild("wain-special"),
      "zeta-300": { owned: ["paint-white", "glow-none", "intake-basic", "diff-open", "gold-rims", "spoiler", "nos", "brakes-race"], equipped: { paint: "paint-white", glow: "glow-none", intake: "intake-basic", diff: "diff-open", brakes: "brakes-race" }, fuel: 31.5, tint: 0 },
    },
  };
  const text = JSON.stringify(old);
  globalThis.localStorage = { getItem: (k) => (k.endsWith("garage") ? text : null), setItem() {}, removeItem() {} };
  const g = loadGarage();
  check(JSON.stringify(g) === text, "a save from before the bigger shop comes back changed");
  const t = computeEffects(g);
  check(t.hasNos && t.nos.shove === 14 && t.goldRims && !t.hasAbs, "an old save lost a part it paid for");
  // On and off again is where it started, for every new slot.
  for (const p of PARTS.filter((x) => ["pads", "cooler", "cams", "bottle", "rims", "horn"].includes(x.cat))) {
    const s = save("zeta-300");
    const before = JSON.stringify(s.builds["zeta-300"].equipped);
    s.builds["zeta-300"].owned.push(p.id);
    check(fitPart(s.builds["zeta-300"], p, true) && fitPart(s.builds["zeta-300"], p, false), `${p.id} does not go on and come off`);
    check(JSON.stringify(s.builds["zeta-300"].equipped) === before, `${p.id} leaves something behind when it comes off`);
    check(previewEffects(save("zeta-300"), "zeta-300", p, true), `${p.id} cannot be previewed`);
  }
  console.log("saves       a save from before loads byte for byte, and every new slot goes back to empty");
}

console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
process.exit(fail.length ? 1 : 0);
