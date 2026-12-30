import { CARS } from "/home/user/wain/src/game/mods.ts";
import { getEngine, torqueShape } from "/home/user/wain/src/game/engines.ts";
import { GEARS, revFractionIn, upshiftAt } from "/home/user/wain/src/game/gears.ts";
for (const id of ["zeta-300","sharq-hatch","gulf-coupe-rs","hawally-2t","anniversary-30","salmiya-turbo"]) {
  const c = CARS.find((x) => x.id === id); const e = getEngine(c.engine);
  const lim = c.topSpeedKmh;
  const g = GEARS.findIndex((b, i) => lim >= b && lim < (GEARS[i+1] ?? 999));
  const sa = e.shiftAt;
  const up = upshiftAt(g - 1, sa);
  console.log(id.padEnd(15), c.engine.padEnd(10), "lim", lim, "gear", g, "shiftAt", sa, "upshift out of g-1 at", up.toFixed(1),
    "| torque just before shift", torqueShape(e, revFractionIn(g - 1, up)).toFixed(2),
    "after (gear g at that speed)", torqueShape(e, revFractionIn(g, up + 2.5)).toFixed(2),
    "at lim", torqueShape(e, revFractionIn(g, lim)).toFixed(2));
}
