// The showroom floor: the nine cars with new bodies, the rest hidden but not gone.
//   npm run test:showroom
import { CARS, SHOWROOM_ROSTER, onShowroom, forSale, lockedByCar } from "../src/game/mods.ts";

let failed = 0;
const check = (name, ok, extra = "") => { console.log(`${name}  ${ok ? "ok" : "FAILED"} ${extra}`); if (!ok) failed++; };

const none = [];
const floor = CARS.filter((c) => onShowroom(c, none));
check("a new garage sees exactly nine cars", floor.length === 9, `(${floor.map((c) => c.id).join(", ")})`);
check("the floor has the free starter and every new-body car", floor.some((c) => c.price === 0) && CARS.filter((c) => c.whole).every((c) => floor.some((f) => f.id === c.id)));
check("all 17 cars are still in the catalogue", CARS.length === 17);
const hidden = CARS.find((c) => !SHOWROOM_ROSTER.has(c.id));
check("a hidden car cannot be bought", !forSale(hidden, none, 99), `(${hidden.id})`);
check("a garage that owns a hidden car still sees it", onShowroom(hidden, [hidden.id]));
const demon = CARS.find((c) => c.id === "black-demon");
const need = demon.locked?.car;
check("the top car's unlock car (if any) is on the floor", !need || SHOWROOM_ROSTER.has(need), `(needs ${need})`);
check("with that car owned and 8 legends beaten the top car is for sale", forSale(demon, need ? [need] : [], 8));
check("without that car it is not", need ? !forSale(demon, [], 8) : true);
check("every showroom car still has a free path: the starter costs nothing", floor.some((c) => c.price === 0));
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nthe floor is nine cars");
