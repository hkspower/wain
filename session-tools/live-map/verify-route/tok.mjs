// token diff of webpack modules between the live chunks and a build, ignoring minified names
import ts from "/home/user/wain/node_modules/typescript/lib/typescript.js";
import {readFileSync as r,readdirSync,statSync,writeFileSync as w,mkdirSync} from "node:fs"; import {join} from "node:path"; import {execFileSync} from "node:child_process";
const [,,liveDir,buildDir,outDir,...ids]=process.argv;
export function parse(t){const sf=ts.createSourceFile("x.js",t,ts.ScriptTarget.Latest,false,ts.ScriptKind.JS);let out=null;(function v(n){if(out)return;if(ts.isCallExpression(n)&&n.arguments[0]&&ts.isArrayLiteralExpression(n.arguments[0])&&n.arguments[0].elements[0]&&ts.isArrayLiteralExpression(n.arguments[0].elements[0])&&n.arguments[0].elements[1]){const [i,m]=n.arguments[0].elements;const o={};for(const p of m.properties)o[p.name.text]=t.slice(p.initializer?p.initializer.pos:p.pos,p.end);out={ids:i.elements.map(e=>e.text),mods:o};return}ts.forEachChild(n,v)})(sf);return out}
const get=(d)=>{const m=new Map();(function v(x){for(const e of readdirSync(x)){const p=join(x,e);if(statSync(p).isDirectory()){if(e!=="pages")v(p)}else if(e.endsWith(".js")&&!/^(framework|main-[0-9a-f]{16}|polyfills|webpack)/.test(e)){const o=parse(r(p,"utf8"));if(o)for(const [k,c] of Object.entries(o.mods))m.set(k,[p.slice(d.length+1),c.trim(),o.ids])}}})(d);return m};
const K=ts.SyntaxKind;
function toks(c){const s=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,"("+c+")");
 // walk through AST tokens so regex and templates are right
 const sf=ts.createSourceFile("m.js","("+c+")",ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);const o=[];
 (function v(n){if(n.getChildCount(sf)===0){const t=n.getText(sf);if(!t)return;if(n.kind===K.Identifier){const p=n.parent;const prop=(ts.isPropertyAccessExpression(p)&&p.name===n)||(ts.isPropertyAssignment(p)&&p.name===n)||(ts.isMethodDeclaration(p)&&p.name===n)||(ts.isPropertyDeclaration(p)&&p.name===n);o.push(prop&&t.length>2?t:(t.length<=2?"_":t))}else o.push(t.replace(/\n/g,"\\n"));return}for(const ch of n.getChildren(sf))v(ch)})(sf);return o}
const L=get(liveDir),N=get(buildDir);mkdirSync(outDir,{recursive:true});
const list=ids.length?ids:[...N.keys()].filter(k=>L.has(k));
let same=0;const dif=[];for(const k of list){if(!L.has(k)||!N.has(k)){console.log(k,"live",L.has(k),"new",N.has(k));continue}if(L.get(k)[1]===N.get(k)[1]){same++;continue}dif.push(k)}
console.log("live mods",L.size,"new",N.size,"both",list.length,"identical",same,"differ",dif.join(" "));
for(const k of dif){const a=toks(L.get(k)[1]),b=toks(N.get(k)[1]);w(`${outDir}/${k}.live`,a.join("\n"));w(`${outDir}/${k}.new`,b.join("\n"));let d="";try{execFileSync("diff",["-u0",`${outDir}/${k}.live`,`${outDir}/${k}.new`],{maxBuffer:1e9})}catch(e){d=e.stdout.toString()}w(`${outDir}/${k}.diff`,d);const h=(d.match(/^@@/gm)||[]).length;console.log(k,L.get(k)[0],"->",N.get(k)[0],"len",L.get(k)[1].length,N.get(k)[1].length,"hunks",h,"-",(d.match(/^-(?!--)/gm)||[]).length,"+",(d.match(/^\+(?!\+\+)/gm)||[]).length)}
console.log("only live:",[...L.keys()].filter(k=>!N.has(k)).length,"only new:",[...N.keys()].filter(k=>!L.has(k)).map(k=>k+"@"+N.get(k)[0]).join(" "));
