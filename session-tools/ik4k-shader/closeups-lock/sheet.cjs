const sharp=require('sharp');const D=process.argv[2],C=D+'/closeups-lock';
(async()=>{
await sharp(D+'/lock.png').extract({left:1240,top:1500,width:800,height:600}).png().toFile(C+'/road-beam-pool.png');
const names=['paint-flank','paint-bonnet','paint-right-fender-mirror','glass-windscreen','tyre-wheel','lamp-lightbar','other-car-headlamps','road-beside','road-beam-pool'];
const tw=520,th=390,lab=30,ow=960,oh=540,cols=3;
const W=ow+cols*tw+4*8,H=3*(th+lab)+4*8;
const comp=[{input:await sharp(D+'/lock-1080.jpg').resize(ow,oh).toBuffer(),left:8,top:8+lab}];
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><style>text{font:20px sans-serif;fill:#fff}</style><text x="12" y="28">overview lock.png (zeta-300-gtr, ultra, full lock 14 km/h)</text>`;
for(let i=0;i<names.length;i++){const x=ow+16+(i%cols)*(tw+8),y=8+Math.floor(i/cols)*(th+lab+8);
 comp.push({input:await sharp(`${C}/${names[i]}.png`).resize(tw,th).toBuffer(),left:x,top:y+lab});
 svg+=`<text x="${x+4}" y="${y+22}">${names[i]}.png</text>`;}
svg+='</svg>';comp.push({input:Buffer.from(svg),left:0,top:0});
await sharp({create:{width:W,height:H,channels:3,background:'#181818'}}).composite(comp).jpeg({quality:88}).toFile(C+'/sheet.jpg');
console.log(W,H);})();
