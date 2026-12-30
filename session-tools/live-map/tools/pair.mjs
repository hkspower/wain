import {modules} from "./mods.mjs"; import fs from "node:fs"; import {execFileSync} from "node:child_process";
const [,,A,ia,B,ib]=process.argv;const a=[...modules(A).values()].find(m=>m.id===ia),b=[...modules(B).values()].find(m=>m.id===ib);
fs.writeFileSync("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/p1.txt",a.n.split(" ").join("\n"));fs.writeFileSync("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/p2.txt",b.n.split(" ").join("\n"));
try{execFileSync("diff",["-U3",..."12".split("").map(n=>`/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/p${n}.txt`)]);console.log("identical");}catch(e){console.log(e.stdout.toString().split("\n").join(" ").slice(0,3500));}
