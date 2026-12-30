// engine push over what the tyres hold in a straight line: past 0.75-0.8 a hard corner lights them.
import { load } from "./game.mjs";
import { drive } from "./repo/tests/lib/pull.mjs";
const G = await load(process.argv[2]);
console.log("".padEnd(16), [20,40,60,80,100,120,150,200].map((k) => String(k).padStart(6)).join(""));
for (const c of G.CARS) { const t = G.showroomTune(c.id), r = drive(G, t, { metres: 3000 }).trace;
  console.log(c.id.padEnd(16), [20,40,60,80,100,120,150,200].map((k) => { const x = r.filter((y) => y.kmh >= k && y.kmh < k + 6 && !y.shifting); return x.length ? Math.max(...x.map((y) => y.engine / y.cap)).toFixed(2).padStart(6) : "     -"; }).join(""), c.drive); }
