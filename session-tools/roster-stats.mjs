import { CARS, computeEffects, loadGarage } from "/home/user/wain/src/game/mods.ts";
import { handlingRating } from "/home/user/wain/src/game/handlingRating.ts";
const NEW = ["zeta-300","zeta-300-gtr","kaiju-r","falcon-720","sahara-v12","hawally-2t","sharq-hatch","jahra-pickup"];
const g = loadGarage();
const rows = CARS.map((c) => {
  const fx = computeEffects(g, c.id);
  return { id: c.id, cls: c.cls, price: c.price, locked: c.locked?.rivals ?? 0, power: c.power, topSpeed: c.topSpeedKmh, grip: c.grip, brake: c.brake, zeroTo100s: c.zeroTo100s, drive: c.drive, rating: handlingRating(fx), gripAccel: +(fx.gripAccel ?? 0).toFixed(3), steerRate: fx.steerRate, understeer: fx.understeerMult, downforce: fx.downforce };
});
for (const r of rows) if (NEW.includes(r.id)) console.log(JSON.stringify(r));
console.log("ALL", rows.map((r) => `${r.id}:${r.rating}:${r.price}`).join(" "));
