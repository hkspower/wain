import { car } from "./fit1.mjs"; import { Skin } from "../repo/src/game/wingfit.ts";
const {tri,kind}=car("../repo/public/models/whole-demon.glb");const s=new Skin(tri,kind);
for(let z=-2.15;z<-2.0;z+=.006)console.log(z.toFixed(3),[.44,.46,.48,.5].map(x=>s.top(x,z).toFixed(3)+"/"+s.at(x,z).toFixed(3)).join("  "));
