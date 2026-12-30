const sharp=require('sharp');const D=process.argv[2],O=D+'/closeups-drift';
(async()=>{
const src=D+'/drift.png';
await sharp(src).extract({left:2440,top:1140,width:800,height:600}).png().toFile(O+'/road-surface.png');
await sharp(src).extract({left:2700,top:1400,width:800,height:600}).png().toFile(O+'/road-open.png');
await sharp(src).extract({left:1000,top:560,width:800,height:600}).png().toFile(O+'/wing-rear-glass.png');
// inspection zooms (not deliverables)
const z=async(n,l,t,w,h,k)=>sharp(src).extract({left:l,top:t,width:w,height:h}).resize(w*k,h*k,{kernel:'nearest'}).png().toFile(`${O}/inspect-${n}.png`);
await z('moire',1580,1120,260,200,3); await z('smalltext',2280,1180,260,120,4); await z('glint',1000,1040,260,200,3);
// road banding: stretch contrast
await sharp(O+'/road-open.png').normalise().png().toFile(O+'/inspect-road-norm.png');
const crops=[['paint-flank',1900,960],['paint-roof-deck',1300,780],['glass-side-window',1840,700],['wing-rear-glass',1000,560],['tyre-wheel-rear',1660,980],['lamp-tail',900,1000],['road-surface',2440,1140],['road-open',2700,1400]];
const tw=396,th=297,lab=26,gap=8,ovw=960,ovh=540;
const cols=4,W=ovw+gap+cols*(tw+gap),H=Math.max(ovh+lab,2*(th+lab+gap));
const comps=[];
let boxes='';crops.forEach(([n,l,t],i)=>{boxes+=`<rect x="${l/4}" y="${t/4}" width="200" height="150" fill="none" stroke="#0ff" stroke-width="2"/><text x="${l/4+4}" y="${t/4+16}" font-family="sans-serif" font-size="14" font-weight="bold" fill="#0ff" stroke="#000" stroke-width="0.6">${i+1}</text>`});
const ov=await sharp(D+'/drift-1080.jpg').resize(ovw,ovh).composite([{input:Buffer.from(`<svg width="${ovw}" height="${ovh}" xmlns="http://www.w3.org/2000/svg">${boxes}</svg>`)}]).png().toBuffer();
comps.push({input:ov,left:0,top:lab});
let svg=`<text x="6" y="19" font-family="sans-serif" font-size="17" fill="#fff">drift overview (zeta-300-gtr, ultra) - boxes = native 800x600 crops</text>`;
for(let i=0;i<crops.length;i++){const [n,l,t]=crops[i];const x=ovw+gap+(i%cols)*(tw+gap),y=Math.floor(i/cols)*(th+lab+gap);
comps.push({input:await sharp(`${O}/${n}.png`).resize(tw,th).png().toBuffer(),left:x,top:y+lab});
svg+=`<text x="${x+4}" y="${y+19}" font-family="sans-serif" font-size="17" fill="#fff">${i+1}. ${n}  @${l},${t}</text>`;}
comps.push({input:Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`),left:0,top:0});
await sharp({create:{width:W,height:H,channels:3,background:'#181818'}}).composite(comps).jpeg({quality:90}).toFile(O+'/sheet.jpg');
console.log(W,H);
})();
