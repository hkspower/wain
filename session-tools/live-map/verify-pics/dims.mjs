import { createRequire } from "node:module"; const require=createRequire("/home/user/wain/"); const sharp=require("sharp");
for (const f of process.argv.slice(2)) { try { const m=await sharp(f).metadata(); console.log(m.width+"x"+m.height, f.split("scratchpad/").pop()); } catch(e){console.log("ERR",f,e.message)} }
