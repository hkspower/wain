import { CARS, UPCOMING_CARS } from "/home/user/wain/src/game/mods.ts";
import { RIVALS } from "/home/user/wain/src/game/rivals.ts";
for (const c of CARS) console.log(c.id, "|", c.name, "|", c.ar, "| whole", c.whole ?? "-", "| lock", JSON.stringify(c.locked ?? null));
console.log(UPCOMING_CARS);
for (const r of RIVALS) console.log(r.id, r.carId, r.name, r.arabicName);
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const words = new Set(slug("Demon Hunter").split("-"));
console.log("section 2 orphans after rename:", "black-demon".split("-").filter((p) => !words.has(p)));
