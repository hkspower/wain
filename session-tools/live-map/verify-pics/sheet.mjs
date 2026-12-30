import { createRequire } from "node:module"; const require=createRequire("/home/user/wain/"); const sharp=require("sharp");
const [out,cols,w,h,...files]=process.argv.slice(2); const C=+cols,W=+w,H=+h;
const t=[]; for (let i=0;i<files.length;i++) t.push({input:await sharp(files[i]).resize(W,H,{fit:"contain",background:"#222"}).toBuffer(),left:(i%C)*W,top:Math.floor(i/C)*H});
await sharp({create:{width:C*W,height:Math.ceil(files.length/C)*H,channels:3,background:"#000"}}).composite(t).jpeg({quality:85}).toFile(out);
