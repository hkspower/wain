import { createRequire } from "node:module"; const require=createRequire("/home/user/wain/"); const sharp=require("sharp"); const P="/home/user/wain/public/images/";
const a=await sharp(P+"shots/night.webp").extract({left:0,top:0,width:360,height:240}).resize(720,480).toBuffer();
const b=await sharp(P+"og/night-racers.jpg").extract({left:0,top:0,width:225,height:150}).resize(720,480).toBuffer();
const c=await sharp(P+"shots/night.webp").extract({left:0,top:760,width:420,height:280}).resize(720,480).toBuffer();
const d=await sharp(P+"shots/map.webp").resize(720).toBuffer();
await sharp({create:{width:1450,height:970,channels:3,background:"#333"}}).composite([{input:a,left:0,top:0},{input:b,left:725,top:0},{input:c,left:0,top:485},{input:d,left:725,top:485}]).jpeg({quality:88}).toFile(process.argv[2]);
