import {lm,nm,exps,neu,live} from "./lib.mjs";
for(const k of ["8162","8795","508","2991","3275"]){const a=exps(lm.get(k)[1]),b=exps(nm.get(k)[1]);console.log(k,"exports same:",a.join()===b.join(),a.join())}
for(const k of ["6946","1540","2780","8763","8637"])console.log(k,"new build chunks holding it:",[...neu].filter(([n,o])=>o.mods[k]).map(([n])=>n).join(" "));
