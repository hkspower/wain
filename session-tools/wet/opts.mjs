import {lap} from "./lap.mjs";import * as M from "./model.mjs";
const a=(n,m)=>lap(n,m,[.5,2.5],194,10);
a("dry",M.now(0));a("wet as shipped",M.now(1));
a("wet, colour x0.6 only",{rough:.35,albedo:.6,env:1});
a("wet, pool x0.6 only",{rough:.35,albedo:1,env:1,pool:.6});
for(const k of [.45,.55,.65,.75])a("wet, rough x"+k+" only",{rough:k,albedo:1,env:1});
for(const k of [.35,.45,.55,.65])a("wet, rough x"+k+" pool .6 col .6",{rough:k,albedo:.6,env:1,pool:.6});
a("wet, as shipped if env 2.5 landed",{rough:.35,albedo:1,env:2.5});
a("wet, env .3 pool .6 col .6 r .35",{rough:.35,albedo:.6,env:.3,pool:.6});
