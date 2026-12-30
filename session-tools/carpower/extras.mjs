// Fuel for 5 km flat out, and the push against the tyres on a wet road.
import { load } from "./game.mjs";
import { drive } from "./repo/tests/lib/pull.mjs";
const G = await load(process.argv[2]);
for (const c of G.CARS) {
  const t = G.showroomTune(c.id), r = drive(G, t, { metres: 5000 }).trace;
  let l = 0; for (const x of r) l += G.fuelLitresPerSecond(t.engine, 1, x.rev) * G.FUEL_RATE / 120;
  const w = drive(G, { ...t, gripAccel: t.gripAccel * 0.65 }, { to: 150 });
  console.log(c.id.padEnd(16), l.toFixed(1).padStart(6), "L of", String(c.tankLitres).padStart(3), "  wet: wheels spin", w.spin.toFixed(1), "s of", w.time.toFixed(1));
}
