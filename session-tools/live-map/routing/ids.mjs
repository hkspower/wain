// compare chunk ids and module ids of the live build and a new build
import ts from "/home/user/wain/node_modules/typescript/lib/typescript.js";
import {readFileSync as r,readdirSync,statSync,existsSync} from "node:fs"; import {join,basename} from "node:path"; import {createHash} from "node:crypto";
const L="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map", N="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live/repo/.next/static/chunks";
function parse(f){const t=r(f,"utf8");const sf=ts.createSourceFile(f,t,ts.ScriptTarget.Latest,false,ts.ScriptKind.JS);let out=null;(function w(n){if(out)return;if(ts.isCallExpression(n)&&n.arguments[0]&&ts.isArrayLiteralExpression(n.arguments[0])&&n.arguments[0].elements[0]&&ts.isArrayLiteralExpression(n.arguments[0].elements[0])){const [ids,mods]=n.arguments[0].elements;const m={};if(mods&&ts.isObjectLiteralExpression(mods))for(const p of mods.properties)m[p.name.text]=t.slice((p.initializer??p.body??p).pos,(p.initializer??p).end);out={ids:ids.elements.map(e=>e.text),mods:m};return}ts.forEachChild(n,w)})(sf);return out;}
const live=new Map(),neu=new Map();
const lf=[...readdirSync(L+"/chunks").filter(f=>f.endsWith(".js")).map(f=>[f.replaceAll("__","/"),L+"/chunks/"+f]),...readdirSync(L+"/routing/js").filter(f=>/^(1540|bd9|2780|5550|6810|6833|7920|b536)/.test(f)).map(f=>["chunks/"+f,L+"/routing/js/"+f])];
for(const [n,p] of lf){const o=parse(p);if(o)live.set(n,o)}
(function w(d){for(const e of readdirSync(d)){const p=join(d,e);if(statSync(p).isDirectory()){if(e!=="pages")w(p)}else if(e.endsWith(".js")&&!/^(framework|main-[0-9a-f]{16}|polyfills)/.test(e)){const o=parse(p);if(o)neu.set("chunks/"+p.slice(N.length+1),o)}}})(N);
const show=m=>{for(const [n,o] of m)console.log("  ",n,"ids",o.ids.join(","),"modules",Object.keys(o.mods).length)};
console.log("LIVE");show(live);console.log("NEW");show(neu);
const li=new Map(),ni=new Map();for(const [n,o] of live)for(const i of o.ids)li.set(i,n);for(const [n,o] of neu)for(const i of o.ids)ni.set(i,n);
console.log("same chunk id:");for(const [i,n] of ni)if(li.has(i))console.log("  ",i,"live",li.get(i),"new",n);
const lm=new Map(),nm=new Map();for(const [n,o] of live)for(const [k,v] of Object.entries(o.mods))lm.set(k,[n,v]);for(const [n,o] of neu)for(const [k,v] of Object.entries(o.mods))nm.set(k,[n,v]);
let same=0,diff=[];for(const [k,[n,v]] of nm)if(lm.has(k)){if(lm.get(k)[1]===v)same++;else diff.push([k,lm.get(k)[0],n,lm.get(k)[1].length,v.length,lm.get(k)[1].slice(0,90),v.slice(0,90)])}
console.log("live modules",lm.size,"new modules",nm.size,"same id+same code",same,"same id, different code",diff.length);for(const d of diff.slice(0,60))console.log("  ",JSON.stringify(d));
const names=new Set([...live.keys()]);console.log("same file name:",[...neu.keys()].filter(n=>names.has(n)));
