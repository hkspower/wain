const sharp=require('sharp');const path=require('path');
const D=__dirname, S=path.join(D,'..','sweep.png');
const names=['paint-flank','paint-bonnet-roof','glass','tyre-wheel','lamp','road'];
const boxes={'paint-flank':[1040,840],'paint-bonnet-roof':[1960,740],'glass':[1200,720],'tyre-wheel':[1130,860],'lamp':[1400,860],'road':[1500,1240]};
async function frac(l,t,w,h,label){
 const {data,info}=await sharp(S).extract({left:l,top:t,width:w,height:h}).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let wh=0,bl=0,n=w*h,lum=[];
 for(let i=0;i<data.length;i+=3){const r=data[i],g=data[i+1],b=data[i+2];if(r>=253&&g>=253&&b>=253)wh++;if(r<=4&&g<=4&&b<=4)bl++;lum.push(0.2126*r+0.7152*g+0.0722*b);}
 lum.sort((a,b)=>a-b);
 console.log(label,'white%',(100*wh/n).toFixed(2),'black%',(100*bl/n).toFixed(2),'p1',lum[Math.floor(n*.01)].toFixed(0),'p50',lum[n>>1].toFixed(0),'p99',lum[Math.floor(n*.99)].toFixed(0));
}
(async()=>{
 for(const n of names) await frac(boxes[n][0],boxes[n][1],800,600,n);
 await frac(1640,1110,340,60,'lamp bar A');
 await frac(1480,1120,90,110,'tyre A front');
 await frac(1560,1010,160,50,'cabin interior A');
 await frac(2400,1400,300,150,'lit road patch');
 await frac(1500,1500,250,250,'unlit road');
 // sheet
 const OW=960,OH=540,TW=520,TH=390,LAB=34,G=10;
 const W=OW+G+3*(TW+G)+G, H=G+2*(TH+LAB+G);
 const comps=[];
 // overview with boxes
 let rects='';names.forEach((n,i)=>{const [l,t]=boxes[n];rects+=`<rect x="${l/4}" y="${t/4}" width="200" height="150" fill="none" stroke="#ffe14a" stroke-width="1.5"/><text x="${l/4+3}" y="${t/4+13}" font-family="sans-serif" font-size="12" fill="#ffe14a">${i+1}</text>`;});
 const ov=await sharp(S).resize(OW,OH).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH}">${rects}</svg>`)}]).png().toBuffer();
 comps.push({input:ov,left:G,top:G});
 let labels=`<text x="${G}" y="${G+OH+26}" font-family="sans-serif" font-size="20" fill="#fff">sweep.png overview (3840x2160 -> 960 wide); boxes = native 800x600 crops</text>`;
 for(let i=0;i<names.length;i++){
  const c=i%3,r=Math.floor(i/3);const x=OW+2*G+c*(TW+G),y=G+r*(TH+LAB+G);
  comps.push({input:await sharp(path.join(D,names[i]+'.png')).resize(TW,TH).png().toBuffer(),left:x,top:y+LAB});
  labels+=`<text x="${x}" y="${y+24}" font-family="sans-serif" font-size="20" fill="#fff">${i+1}. ${names[i]}.png  @ ${boxes[names[i]].join(',')}</text>`;
 }
 comps.push({input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${labels}</svg>`),left:0,top:0});
 await sharp({create:{width:W,height:H,channels:3,background:'#16181c'}}).composite(comps).jpeg({quality:90}).toFile(path.join(D,'sheet.jpg'));
 console.log(W,H);
})();
