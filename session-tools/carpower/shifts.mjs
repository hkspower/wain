import { load } from "./game.mjs";
import { drive } from "./repo/tests/lib/pull.mjs";
const G = await load(process.argv[2]);
for (const id of process.argv.slice(3)) {
  const t = G.showroomTune(id), r = drive(G, t, { metres: 3000 });
  const out = []; let p = 0;
  for (const x of r.trace) { if (x.gear !== p) { out.push(`${p + 1}>${x.gear + 1}@${x.kmh.toFixed(0)}/${x.time.toFixed(2)}s`); p = x.gear; } }
  console.log(id, out.join("  "));
}
