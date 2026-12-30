// The horns' table, without a browser: npm run test:horns
//
// Twelve horns, each named in both languages and priced; every car leaves the
// factory with one that exists; and a longer car's is lower. What they sound
// like is measured on the live engine by tests/audio.mjs.
import { HORNS, defaultHorn, hornPitch, hornDemoSeconds } from "../src/game/horns.ts";
import { CARS } from "../src/game/mods.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); };
const ids = HORNS.map((h) => h.id);
check(HORNS.length === 12 && new Set(ids).size === 12, `${HORNS.length} horns, ${new Set(ids).size} ids`);
for (const h of HORNS) {
  check(h.name.trim() && /[\u0600-\u06ff]/.test(h.ar) && h.desc.length > 20, `${h.id} is not named in both languages, or says nothing`);
  check(Number.isInteger(h.price) && h.price > 0, `${h.id} costs ${h.price}`);
  const s = hornDemoSeconds(h.id);
  check(s > 0.4 && s < 4, `the shop would play ${h.id} for ${s} s`);
}
const worn = {};
for (const c of CARS) { const h = defaultHorn(c); check(ids.includes(h), `${c.id} leaves the factory with "${h}"`); (worn[h] ??= []).push(c.id); }
check(defaultHorn({ id: "black-demon", lengthM: 4.66 }) === "demon", "Demon Hunter lost its growl");
check(defaultHorn({ id: "?", lengthM: 3.9 }) === "beep" && defaultHorn({ id: "?", lengthM: 5.2 }) === "deep" && defaultHorn({ id: "?", lengthM: 4.6 }) === "twin", "a car nobody listed gets the wrong horn for its size");
check(hornPitch(4.7) === 1 && hornPitch(3.95) > 1.18 && hornPitch(5.35) < 0.89 && hornPitch(0) === 1, "the pitch does not go by the car's length");
for (const [h, cars] of Object.entries(worn)) console.log(`${h.padEnd(9)} ${cars.join(", ")}`);
console.log(fail.length ? `\nFAILURES:\n - ${fail.join("\n - ")}` : `\n${HORNS.length} horns, ${CARS.length} cars, all fitted`);
process.exit(fail.length ? 1 : 0);
