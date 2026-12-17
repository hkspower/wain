// Handling rating: every car rates 1-10, the roster is not flat, and a
// grip part raises the rating.
//   npm run test:handlingrating
import { CARS, PARTS, computeEffects, loadGarage, previewEffects } from "../src/game/mods.ts";
import { handlingRating } from "../src/game/handlingRating.ts";

let failed = 0;
const check = (name, ok, extra = "") => {
  console.log(`${name}  ${ok ? "ok" : "FAILED"} ${extra}`);
  if (!ok) failed++;
};
const g = loadGarage();
const rows = CARS.map((c) => {
  const fx = computeEffects(g, c.id);
  return { id: c.id, r: handlingRating(fx) };
});
check("17 cars rated", rows.length === 17, `(${rows.length})`);
check("every rating is within 1 to 10", rows.every((x) => x.r >= 1 && x.r <= 10 && Number.isFinite(x.r)));
const lo = Math.min(...rows.map((x) => x.r));
const hi = Math.max(...rows.map((x) => x.r));
check("the roster spreads at least 5 points", hi - lo >= 5, `(${lo} to ${hi})`);
check("the track specials out-handle the free car", rows.find((x) => x.id === "zeta-300-gtr").r > rows.find((x) => x.id === "jahra-pickup").r);
const grip = PARTS.find((p) => p.id === "coilovers");
const base = handlingRating(computeEffects(g, "deera-sedan"));
const withPart = handlingRating(previewEffects(g, "deera-sedan", grip, true));
check("coilovers raise handling", withPart > base, `(${base} -> ${withPart})`);
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
