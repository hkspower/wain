import {readPng,box} from "./png.mjs";
const D="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shots/t2/";
let im=readPng(D+"rain.png");console.log("rain",im.W,im.H);
for(const [k,b] of Object.entries({leftNear:[.02,.75,.25,.95],left:[.02,.57,.25,.7],centreNear:[.45,.75,.6,.95],glint:[.36,.8,.41,.98],rightNear:[.75,.65,.98,.95],rightMid:[.8,.56,.95,.62],far:[.68,.49,.78,.55],farther:[.66,.472,.75,.485],skyHor:[.8,.44,.9,.455],sky:[.7,.05,.95,.2]}))console.log(k.padEnd(11),JSON.stringify(box(im,...b)));
im=readPng(D+"night.png");console.log("night",im.W,im.H);
for(const [k,b] of Object.entries({near:[.05,.85,.4,.98],mid:[.1,.65,.3,.72],pool:[.2,.52,.3,.56],far:[.24,.485,.3,.5],sky:[.4,.05,.6,.2]}))console.log(k.padEnd(11),JSON.stringify(box(im,...b)));
