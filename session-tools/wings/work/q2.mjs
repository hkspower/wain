import { car } from "./fit1.mjs"; import { Skin } from "../repo/src/game/wingfit.ts";
const {tri,kind}=car("../repo/public/models/whole-demon.glb");const s=new Skin(tri,kind);
for(let z=-2.1;z<-1.4;z+=.04)console.log(z.toFixed(2),[-.44,-.4,-.36,-.3,.3,.36,.4,.44].map(x=>s.at(x,z).toFixed(3)+":"+s.hit).join(" "));
