import { RIVALS, rivalCar } from "/home/user/wain/src/game/rivals.ts";
import { CARS } from "/home/user/wain/src/game/mods.ts";
for (const r of RIVALS) {
  const car = (() => { try { return rivalCar(r); } catch (e) { return null; } })();
  const id = r.carId ?? r.car ?? "?";
  const c = CARS.find((x) => x.id === id);
  console.log(String(r.id).padEnd(16), String(id).padEnd(18), "def top", String(r.topSpeedKmh).padEnd(4), "car top", c ? c.topSpeedKmh : "MISSING", car ? "ok" : "no rivalCar");
}
