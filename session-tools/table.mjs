import { CARS, computeEffects, loadGarage } from "/home/user/wain/src/game/mods.ts";
import { handlingRating } from "/home/user/wain/src/game/handlingRating.ts";
const g = loadGarage();
const rows = CARS.map(c => { const f = computeEffects(g, c.id); return { n: c.name, ar: c.ar, d: f.drive, r: handlingRating(f) }; }).sort((a,b)=>b.r-a.r);
let o = "# Handling rating, stock cars (1-10)\n\n| # | Car | Arabic | Drive | Handling |\n|---|---|---|---|---|\n";
rows.forEach((x,i)=>{o+=`| ${i+1} | ${x.n} | ${x.ar} | ${x.d.toUpperCase()} | ${x.r.toFixed(1)} |\n`});
console.log(o);
