import {modules} from "./mods.mjs";
const [,,A,B]=process.argv;const a=modules(A),b=modules(B);
const hb=new Map();for(const m of b.values())hb.set(m.h,m);const ha=new Map();for(const m of a.values())ha.set(m.h,m);
let same=0;console.log("A",A,a.size,"B",B,b.size);
const ua=[...a.values()].filter(m=>!hb.has(m.h)),ub=[...b.values()].filter(m=>!ha.has(m.h));
console.log("same",a.size-ua.length);
const lits=s=>new Set((s.match(/"[^"]{4,}"|\d*\.?\d{2,}/g)||[]));
for(const m of ua){const la=lits(m.n);let best=null,bs=-1;for(const x of ub){const lb=lits(x.n);let i=0;for(const v of la)if(lb.has(v))i++;const s=i/Math.max(1,Math.max(la.size,lb.size));if(s>bs){bs=s;best=x;}}
 console.log("A-only",m.id,m.file,m.len,"~",best?.id,best?.file,best?.len,bs.toFixed(3));}
console.log("B-only unmatched:");for(const x of ub)console.log("  ",x.id,x.file,x.len);
