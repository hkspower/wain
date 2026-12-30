// Dry run, local files only: puts the new game's five modules into copies of the live build's chunks.
//   node transplant.mjs <out dir>
import {readFileSync as r,writeFileSync as w,mkdirSync} from "node:fs"; import {createHash} from "node:crypto"; import {live,neu,lm,nm,lazy,parse,L,N} from "./lib.mjs";
const out=process.argv[2];mkdirSync(out,{recursive:true});
const T=["6946","1540","2780","8763","8637","5261"];
// lazy chunk ids: a new-build id pairs with the live id whose chunk holds the same modules
const pair=new Map();const byMods=new Map([...live].filter(([n])=>n.startsWith("chunks/")).map(([n,o])=>[Object.keys(o.mods).sort().join(),o.ids[0]]));
for(const i of lazy(nm.get("8637")[1])){const o=[...neu.values()].find(o=>o.ids.length===1&&o.ids[0]===i);const l=byMods.get(Object.keys(o.mods).sort().join());if(!l)throw new Error("no live chunk holds the modules of "+i);pair.set(i,l)}
const src=new Map();for(const k of T){let v=nm.get(k)[1];v=v.replace(/\.e\((\d+)\)/g,(m,i)=>{if(!pair.has(i))throw new Error("lazy "+i);return `.e(${pair.get(i)})`});src.set(k,v)}
const path=n=>n.match(/^chunks\/(1540|2780|6833)/)?`${L}/routing/js/${n.slice(7)}`:`${L}/chunks/${n.replaceAll("/","__")}`;
const names=new Map(),hash=new Map();
for(const n of new Set(T.map(k=>lm.get(k)[0]))){let t=r(path(n),"utf8");for(const k of T)if(lm.get(k)[0]===n){const old=lm.get(k)[1];if(t.split(old).length!==2)throw new Error("module "+k+" is not once in "+n);t=t.split(old).join(src.get(k))}
 const h=createHash("sha256").update(t).digest("hex").slice(0,16),o=n.match(/([0-9a-f]{16})\.js$/)[1];names.set(n,n.replace(o,h));hash.set(o,h);w(`${out}/${n.replace(o,h).replaceAll("/","__")}`,t)}
// the loader names the lazy chunks by hash, so it changes and is renamed too
const wn="chunks/webpack-7a679be4ca4de739.js";let t=r(path(wn),"utf8"),c=0;for(const [o,h] of hash){const p=t.split(o);if(p.length>1)c+=p.length-1;t=p.join(h)}
const wh=createHash("sha256").update(t).digest("hex").slice(0,16);names.set(wn,wn.replace("7a679be4ca4de739",wh));w(`${out}/${names.get(wn).replaceAll("/","__")}`,t);
console.log(JSON.stringify({pair:Object.fromEntries(pair),names:Object.fromEntries(names),loaderHashes:c},null,1));
// check: every module the new /race uses is now in the copy, word for word, but for the two left as they are live
const now=new Map([...lm].map(([k,[n,v]])=>[k,v]));for(const n of names.values()){if(/webpack/.test(n))continue;const o=parse(`${out}/${n.replaceAll("/","__")}`);for(const [k,v] of Object.entries(o.mods))now.set(k,v.trim())}
const {reqs}=await import("./lib.mjs");const seen=new Set(),q=["8515","8637","1540","2780"];while(q.length){const k=q.pop();if(seen.has(k)||!nm.has(k))continue;seen.add(k);q.push(...reqs(nm.get(k)[1]))}
const un=v=>v.replace(/\.e\((\d+)\)/g,(m,i)=>`.e(${[...pair].find(([a,b])=>b===i)?.[0]??i})`);
console.log("modules",seen.size,"not word for word:",[...seen].filter(k=>un(now.get(k)??"")!==nm.get(k)[1]));
