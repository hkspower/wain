import {lm,nm,reqs,lazy,exps} from "./lib.mjs";
const T=["6946","1540","2780","8763","8637"];
for(const k of T){const [ln,lv]=lm.get(k),[nn,nv]=nm.get(k);const a=exps(lv),b=exps(nv);console.log(k,ln,"->",nn,"exports live",a.length,"new",b.length,"lost",a.filter(x=>!b.includes(x)),"added",b.filter(x=>!a.includes(x)));
 const r=reqs(nv),rl=reqs(lv);console.log("   requires new",r.length,"live",rl.length,"not in live build:",r.filter(x=>!lm.has(x)),"added",r.filter(x=>!rl.includes(x)),"dropped",rl.filter(x=>!r.includes(x)),"lazy",lazy(nv),"live lazy",lazy(lv));}
// closure of /race in the new build
const seen=new Set();(function w(k){if(seen.has(k)||!nm.has(k))return;seen.add(k);reqs(nm.get(k)[1]).forEach(w)});const q=["8515","8637","1540","2780"];while(q.length){const k=q.pop();if(seen.has(k)||!nm.has(k))continue;seen.add(k);q.push(...reqs(nm.get(k)[1]))}
const d=[...seen].filter(k=>!lm.has(k)||lm.get(k)[1]!==nm.get(k)[1]);console.log("modules /race uses in new build",seen.size,"different or absent in live:",d);
console.log("new-only modules",[...nm.keys()].filter(k=>!lm.has(k)).map(k=>k+":"+nm.get(k)[0]).join(" | "));
for(const k of ["8162","8795","508","2991"]){let a=lm.get(k)[1],b=nm.get(k)[1];console.log("--",k);console.log(" live",a.slice(0,k==="8162"?420:640));console.log(" new ",b.slice(0,k==="8162"?420:560));}
