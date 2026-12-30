import { load } from "./game.mjs";
import { drive } from "./repo/tests/lib/pull.mjs";
const G = await load(process.argv[2]);
const shop = ["black-demon","zeta-300-gtr","kaiju-r","sahara-v12","falcon-720","zeta-300","hawally-2t","jahra-pickup","sharq-hatch"];
for (const id of shop) {
  const row = [];
  for (const e of [null, ...G.ENGINES.map((x) => x.id)]) {
    const b = structuredClone(G.freshBuild(id));
    if (e) { b.owned.push("engine-" + e); b.equipped.engine = "engine-" + e; }
    const st = G.showroomTune(id);
    let t = G.computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: b } }, id);
    t = { ...t, answer: st.answer };
    row.push(drive(G, t, { to: 100 }).time.toFixed(2) + "/" + drive(G, t, { metres: 5000 }).time.toFixed(1) + "/" + drive(G, t, { until: 200 }).kmh.toFixed(0));
  }
  console.log(id.padEnd(14), row.map((r) => r.padStart(15)).join(""));
}
