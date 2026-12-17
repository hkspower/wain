// The turbo ladder in the parts shop: each rung must be a real choice.
//   npm run test:turbos
import { PARTS, computeEffects, freshBuild } from "../src/game/mods.ts";

let failed = 0;
const check = (name, ok, extra = "") => { console.log(`${name}  ${ok ? "ok" : "FAILED"} ${extra}`); if (!ok) failed++; };

const car = "deera-sedan";
const tuneOf = (id) => {
  const b = freshBuild(car);
  if (id) {
    if (!b.owned.includes(id)) b.owned.push(id);
    b.equipped.aspiration = id;
  }
  return computeEffects({ kd: 1, car, cars: [car], builds: { [car]: b } }, car);
};
const fit = tuneOf;
const stock = tuneOf(null);
const ids = ["turbo-street", "turbo", "turbo-big", "twin-turbo"];
const parts = ids.map((id) => PARTS.find((p) => p.id === id));
check("all four turbo parts are in the shop", parts.every(Boolean));
check("they are one exclusive slot (aspiration)", parts.every((p) => p.cat === "aspiration"));
check("price rises up the ladder", parts.every((p, i) => i === 0 || p.price > parts[i - 1].price), `(${parts.map((p) => p.price).join(" < ")})`);
const fx = ids.map(fit);
check("boost rises up the ladder", fx.every((f, i) => i === 0 || f.boostMult > fx[i - 1].boostMult), `(${fx.map((f) => f.boostMult).join(" < ")})`);
check("every turbo adds boost over stock", fx.every((f) => f.boostMult > stock.boostMult));
check("the street turbo spools faster than the big single", fx[0].spoolRate > fx[2].spoolRate, `(${fx[0].spoolRate} vs ${fx[2].spoolRate})`);
check("the big single is the slowest to spool", fx[2].spoolRate === Math.min(...fx.map((f) => f.spoolRate)), `(${fx.map((f) => f.spoolRate).join(", ")})`);
check("the twin spools faster than the kit", fx[3].spoolRate > fx[1].spoolRate);
check("every kit raises the governor", fx.every((f) => f.topSpeedKmh > stock.topSpeedKmh));
check("every part has an Arabic name", parts.every((p) => p.ar && p.ar.length > 1));
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nthe turbo ladder is a ladder");
