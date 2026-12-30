import ts from "/home/user/wain/node_modules/typescript/lib/typescript.js";
import {readFileSync as r,readdirSync,statSync} from "node:fs"; import {join} from "node:path";
const [R,SRC,n]=process.argv.slice(2);
const norm=s=>s.replace(/\s+/g," ").trim();
function strs(name,text,kind){const sf=ts.createSourceFile(name,text,ts.ScriptTarget.Latest,false,kind);const o=[];(function w(x){ if(ts.isImportDeclaration(x)||ts.isExportDeclaration(x)) return; if(ts.isStringLiteralLike(x)||x.kind===ts.SyntaxKind.TemplateHead||x.kind===ts.SyntaxKind.TemplateMiddle||x.kind===ts.SyntaxKind.TemplateTail||x.kind===ts.SyntaxKind.JsxText) o.push(norm(x.text)); ts.forEachChild(x,w)})(sf);return o;}
const live=new Map(),mine=new Map();
for(const f of readdirSync(R+"/js")) if(/^(1540|2780|5263-cf|6810|race-page|6833|7920|chunks__7815)/.test(f)) for(const s of strs(f,r(R+"/js/"+f,"utf8"),ts.ScriptKind.JS)) if(!live.has(s)) live.set(s,f);
(function w(d){for(const e of readdirSync(d)){const p=join(d,e);if(statSync(p).isDirectory()){if(!/api$|dev$/.test(p))w(p)}else if(/\.tsx?$/.test(e)) for(const s of strs(p,r(p,"utf8"),e.endsWith("x")?ts.ScriptKind.TSX:ts.ScriptKind.TS)) if(!mine.has(s)) mine.set(s,p.slice(SRC.length));}})(SRC+"/src");
const liveAll=[...live.keys()].join("\u0001"), mineAll=[...mine.keys()].join("\u0001");
const a=[...mine].filter(([s,p])=>/src\/game\/|\(en\)\/(race|game)|lib\/site/.test(p)&&s.length>=8&&!liveAll.includes(s)), b=[...live].filter(([s,f])=>s.length>=8&&/^(1540|2780|5263|6810|race|chunks)/.test(f)&&!mineAll.includes(s));
console.log("source strings not live:",a.length); for(const [s,p] of a.slice(0,n)) console.log("  S",p,"|",s.slice(0,160)); console.log("live strings not in source:",b.length); for(const [s,p] of b.slice(0,n)) console.log("  L",p,"|",s.slice(0,160).toWellFormed());
