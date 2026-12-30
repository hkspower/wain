import { load } from "./game.mjs";
import { drive } from "./repo/tests/lib/pull.mjs";
const G = await load(process.argv[2]);
const shop = ["black-demon","zeta-300-gtr","kaiju-r","sahara-v12","falcon-720","zeta-300","hawally-2t","jahra-pickup","sharq-hatch"];
const show = process.argv.includes("all") ? G.CARS.map(c=>c.id) : shop;
for (const id of show) { const t = G.showroomTune(id); console.log(id.padEnd(16), String(G.getCar(id).price).padStart(7), [1,2,5,10,20].map((k) => drive(G, t, { metres: k*1000, until: 900 }).time.toFixed(1).padStart(7)).join("")); }
