import { CARS, computeEffects, loadGarage } from "/home/user/wain/src/game/mods.ts";
import { handlingRating } from "/home/user/wain/src/game/handlingRating.ts";
const g = loadGarage();
const rows = CARS.map(c => { const f = computeEffects(g, c.id); return {
  id: c.id, name: c.name, style: c.style ?? "sedan*", cls: c.class ?? c.cls ?? "", price: c.price, len: c.lengthM,
  drive: f.drive, power: +f.accelMult.toFixed(2), z100: c.zeroTo100 ?? f.zeroTo100s, top: f.topSpeedKmh, grip: +f.gripAccel.toFixed(1), brake: Math.round(f.brakeForce), hdl: handlingRating(f), engine: c.engine }; });
console.log(JSON.stringify(rows));
