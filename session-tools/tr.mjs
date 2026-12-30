import { computeEffects, freshBuild, CARS } from "/home/user/wain/src/game/mods.ts";
for (const id of ["black-demon","anniversary-30","zeta-300-gtr","wain-special"]) {
  const live = computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: freshBuild(id) } }, id);
  const stock = computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: freshBuild(id) } }, id, true);
  console.log(id, "live", live.gripAccel?.toFixed(3), live.downforce?.toFixed(3), live.tractionMult?.toFixed(3), live.launchThrust?.toFixed(3), "| stock", stock.gripAccel?.toFixed(3), stock.downforce?.toFixed(3), stock.tractionMult?.toFixed(3));
}
