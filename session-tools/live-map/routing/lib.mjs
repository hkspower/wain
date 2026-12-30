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
export {live,neu,parse,L,N};
export const lm=new Map(),nm=new Map();for(const [n,o] of live)for(const [k,v] of Object.entries(o.mods))lm.set(k,[n,v.trim()]);for(const [n,o] of neu)for(const [k,v] of Object.entries(o.mods))nm.set(k,[n,v.trim()]);
export const reqs=v=>{const m=v.match(/^\(?\(?([\w$]+)\s*,\s*([\w$]+)\s*,\s*([\w$]+)\)?\s*=>/);if(!m)return [];const r=m[3].replace(/\$/g,"\\$");return [...new Set([...v.matchAll(new RegExp(`(?<![\\w$.])${r}(?:\\.bind\\(${r},|\\.t\\.bind\\(${r},|\\()(\\d+)[,)]`,"g"))].map(x=>x[1]))]};
export const lazy=v=>[...new Set([...v.matchAll(/\.e\((\d+)\)/g)].map(x=>x[1]))];
export const exps=v=>{const m=v.match(/\.d\([\w$]+,\{([^}]*)\}/);return m?[...m[1].matchAll(/([\w$]+):\(\)=>/g)].map(x=>x[1]).sort():[]};
