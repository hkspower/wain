import { CARS, computeEffects, loadGarage } from "/home/user/wain/src/game/mods.ts";
const g = loadGarage();
for (const c of CARS) { const f = computeEffects(g, c.id);
 console.log(c.id.padEnd(16), f.drive, "grip", f.gripAccel.toFixed(1), "df", f.downforce.toFixed(1), "us", f.understeerMult.toFixed(2), "steer", f.steerRate, "slip", f.slipMult.toFixed(2), "ds", f.driveShare.toFixed(2)); }
