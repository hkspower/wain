import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import * as acorn from "/home/user/wain/node_modules/acorn/dist/acorn.mjs";
export function walkFiles(d,o=[]){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walkFiles(p,o);else if(p.endsWith(".js"))o.push(p);}return o;}
// tokens with identifiers that are not property names blanked, module-id args blanked
function norm(src){const t=[];let prev=null;const toks=[...acorn.tokenizer(src,{ecmaVersion:"latest"})];
 for(let i=0;i<toks.length;i++){const k=toks[i];let v=src.slice(k.start,k.end);
  if(k.type.label==="name"){const isProp=prev&&(prev==="."||prev==="?.");const nx=toks[i+1]&&src.slice(toks[i+1].start,toks[i+1].end);const isKey=nx===":"&&(prev==="{"||prev===",");
   v=isProp||isKey?v:"_";}
  t.push(v);prev=src.slice(k.start,k.end);}
 let s=t.join(" ");
 s=s.replace(/_ \( \d+ \)/g,"_(#)").replace(/_ \. (bind|e|t) \( _ , \d+/g,"_.$1(_,#").replace(/_ \. d \( _ , \{[^}]*?\} \)/g,m=>m.replace(/([,{]) (\w+) :/g,"$1 X :"));
 // exported names mangled by webpack: _(#) . ab  can't be told, blank 1-2 letter props
 s=s.replace(/\. [A-Za-z$_][A-Za-z0-9$_]?(?= |$)/g,". p");
 return s;}
export function modules(dir){const out=new Map();for(const f of walkFiles(dir)){const src=fs.readFileSync(f,"utf8");let ast;try{ast=acorn.parse(src,{ecmaVersion:"latest"});}catch(e){console.error("parse",f,e.message);continue;}
 for(const st of ast.body){const c=st.expression;if(!c||c.type!=="CallExpression")continue;const a=c.arguments[0];if(!a||a.type!=="ArrayExpression")continue;const obj=a.elements[1];if(!obj||obj.type!=="ObjectExpression")continue;
  for(const p of obj.properties){const id=src.slice(p.key.start,p.key.end);const body=src.slice(p.value.start,p.value.end);const n=norm("("+body+")");out.set(id+"@"+path.relative(dir,f),{id,file:path.relative(dir,f),len:body.length,body,n,h:crypto.createHash("md5").update(n).digest("hex")});}}}
 return out;}
