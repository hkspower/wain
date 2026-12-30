import { createRequire } from "node:module"; const require=createRequire("/home/user/wain/"); const sharp=require("sharp"); import {readdirSync} from "node:fs";
for (const d of ["shots","cars","og"]) for (const f of readdirSync("/home/user/wain/public/images/"+d)) { const m=await sharp(`/home/user/wain/public/images/${d}/${f}`).metadata(); const s=await sharp(`/home/user/wain/public/images/${d}/${f}`).stats(); console.log(d,f,m.width+"x"+m.height,m.hasAlpha?"alpha":"", "mean",s.channels.slice(0,3).map(c=>c.mean.toFixed(0)).join("/"), m.hasAlpha? "alphaMean "+s.channels[3].mean.toFixed(0):""); }
const names=["night","towers","rain","city","coast","love","station","drift","ring","dawn","towersday","menu"];
const W=800,H=450; const tiles=[]; for (let i=0;i<6;i++) tiles.push({input:await sharp(`/home/user/wain/public/images/shots/${names[i]}.webp`).resize(W,H,{fit:"fill"}).toBuffer(),left:(i%2)*W,top:Math.floor(i/2)*H});
await sharp({create:{width:2*W,height:3*H,channels:3,background:"#000"}}).composite(tiles).jpeg({quality:85}).toFile(process.argv[2]+"/sheetA.jpg");
const t2=[]; for (let i=6;i<12;i++) t2.push({input:await sharp(`/home/user/wain/public/images/shots/${names[i]}.webp`).resize(W,H,{fit:"fill"}).toBuffer(),left:((i-6)%2)*W,top:Math.floor((i-6)/2)*H});
await sharp({create:{width:2*W,height:3*H,channels:3,background:"#000"}}).composite(t2).jpeg({quality:85}).toFile(process.argv[2]+"/sheetB.jpg");
const c=["black-demon","zeta-300-gtr","zeta-300","kaiju-r","falcon-720","sahara-v12","hawally-2t","sharq-hatch","jahra-pickup"]; const t3=[]; for (let i=0;i<9;i++) t3.push({input:await sharp(`/home/user/wain/public/images/cars/${c[i]}.webp`).resize(540,202,{fit:"fill"}).toBuffer(),left:(i%3)*545,top:Math.floor(i/3)*210});
t3.push({input:await sharp(`${process.argv[2]}/live/images_cars_black-demon.webp`).resize(540,202,{fit:"fill"}).toBuffer(),left:0,top:640});
t3.push({input:await sharp(`/home/user/wain/public/images/og/night-racers.jpg`).resize(1080,567).toBuffer(),left:550,top:640});
await sharp({create:{width:1635,height:1210,channels:3,background:"#0a0f1a"}}).composite(t3).jpeg({quality:88}).toFile(process.argv[2]+"/sheetC.jpg");
