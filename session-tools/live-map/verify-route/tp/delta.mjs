// how small can the new module text be sent if the server already holds the old one
import {lm,nm} from "./lib.mjs"; import z from "node:zlib";
let ops=[],lit=0;
for(const k of ["6946","1540","2780","8763","8637","5261"]){const a=lm.get(k)[1],b=nm.get(k)[1],G=24,ix=new Map();for(let i=0;i+G<=a.length;i+=1){const s=a.slice(i,i+G);if(!ix.has(s))ix.set(s,i)}
 const o=[];let i=0,l="",near=0;while(i<b.length){let p=ix.get(b.slice(i,i+G));if(p!==undefined){let q=near+0;let n=G;if(b.slice(i,i+G)===a.slice(near,near+G))p=near;while(i+n<b.length&&p+n<a.length&&a[p+n]===b[i+n])n++;if(l){o.push(l);lit+=l.length;l=""}o.push([p-near,n]);near=p+n;i+=n}else{l+=b[i++];near++}}if(l){o.push(l);lit+=l.length}
 let out="",at=0;let nr=0;for(const x of o){if(typeof x==="string"){out+=x;nr+=x.length}else{nr+=x[0];out+=a.slice(nr,nr+x[1]);nr+=x[1]}}if(out!==b)console.log("bad",k,out.length,b.length);
 console.log(k,"ops",o.length,"brotli",z.brotliCompressSync(Buffer.from(JSON.stringify(o)),{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:22}}).length);ops.push(o)}
const t=z.brotliCompressSync(Buffer.from(JSON.stringify(ops)),{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:22}});console.log("all",t.length,"base64",t.toString("base64").length,"literals",lit);
