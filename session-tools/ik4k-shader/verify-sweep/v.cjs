const sharp=require('sharp');const path=require('path');
const D=__dirname,S=path.join(D,'..','sweep.png');
const c=[['tyre',1440,1080,260,220,3],['wing',2150,940,330,260,3],['glass',1380,860,420,170,2],['door',1220,930,300,220,3],['roadlit',2300,1350,300,200,3],['lampbar',1620,1090,380,100,2.5],['poolstart',1780,1220,560,180,1.6]];
const lum=(r,g,b)=>0.2126*r+0.7152*g+0.0722*b;
async function st(n,l,t,w,h){const {data,info}=await sharp(S).extract({left:l,top:t,width:w,height:h}).removeAlpha().raw().toBuffer({resolveWithObject:true});const a=[];let cl=0;for(let i=0;i<data.length;i+=3){a.push(lum(data[i],data[i+1],data[i+2]));if(data[i]>=253&&data[i+1]>=253&&data[i+2]>=253)cl++;}a.sort((x,y)=>x-y);const p=q=>Math.round(a[Math.floor(q*(a.length-1))]);console.log(n,'p1',p(.01),'p50',p(.5),'p99',p(.99),'clip%',(100*cl/a.length).toFixed(1));}
(async()=>{for(const [n,l,t,w,h,z] of c)await sharp(S).extract({left:l,top:t,width:w,height:h}).resize(Math.round(w*z),Math.round(h*z),{kernel:'nearest'}).png().toFile(path.join(D,n+'.png'));
await st('lit',2400,1400,300,150);await st('unlit',1500,1500,250,250);await st('bar',1640,1110,340,60);await st('sidewall',1500,1180,40,40);})();
