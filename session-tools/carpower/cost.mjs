import { load } from "./game.mjs";
const G = await load(process.argv[2]);
for (let i=0;i<3;i++) G.CARS.map((c) => G.showroomTune(c.id));
const u0 = process.cpuUsage(); let n = 0;
for (let i=0;i<10;i++) for (const c of G.CARS) { G.showroomTune(c.id); n++; }
const u = process.cpuUsage(u0);
console.log(process.argv[2].split("/").slice(-3).join("/"), (u.user/1000/n).toFixed(2), "ms per tune");
