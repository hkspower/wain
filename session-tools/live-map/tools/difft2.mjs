import {modules} from "./mods.mjs"; import fs from "node:fs"; import {execFileSync} from "node:child_process"; import * as acorn from "/home/user/wain/node_modules/acorn/dist/acorn.mjs";
const [,,A,B,ids,ctx="6",mode="n"]=process.argv;const a=modules(A),b=modules(B);
for(const id of ids.split(",")){for(const m of a.values()){if(m.id!==id)continue;const x=[...b.values()].find(y=>y.id===id);if(!x||x.h===m.h)continue;
 const f1="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/e1.txt",f2=f1.replace("/e1.txt","/e2.txt");fs.writeFileSync(f1,m.n.split(" ").join("\n"));fs.writeFileSync(f2,x.n.split(" ").join("\n"));
 let out="";try{execFileSync("diff",["-U",ctx,f1,f2],{maxBuffer:1e9});}catch(e){out=e.stdout.toString();}
 console.log("=== module",id,m.file,"vs",x.file);
 for(const h of out.split(/^@@.*@@$/m).slice(1)){let s="";let cur=" ";for(const l of h.trim().split("\n")){const c=l[0];if(c!==cur){s+=c==="-"?" [LIVE:":c==="+"?" [OURS:":"";if(cur!==" ")s=s.replace(/( \[(LIVE|OURS):)?$/,(q)=>"]"+q);cur=c;}s+=" "+l.slice(1);}if(cur!==" ")s+=" ]";console.log("  * "+s.slice(0,1800));}
 }}
