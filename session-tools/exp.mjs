import { CARS } from "/home/user/wain/src/game/mods.ts";
import { bodyWidthFor, FLEET_WIDTH_MUL } from "/home/user/wain/src/game/cars.ts";
const out = CARS.map(c => ({ id: c.id, name: c.name, style: c.style ?? c.body, lengthM: c.lengthM, widthMul: c.widthMul ?? 1, color: "#" + (c.color >>> 0).toString(16).padStart(6, "0"),
  expectW: bodyWidthFor(c.style ?? c.body, c.lengthM) * FLEET_WIDTH_MUL * (c.widthMul ?? 1) }));
console.log(JSON.stringify(out));
