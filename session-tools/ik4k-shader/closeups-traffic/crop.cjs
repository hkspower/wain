const sharp=require('sharp');const D=__dirname;const S=D+'/../traffic.png';
const C={
 'paint-flank':[1180,820],'paint-roof':[1420,540],'glass-windscreen':[1840,680],
 'wheel-front':[1470,900],'lamp-headlights':[2260,860],'road-beside-car':[1300,1400]};
(async()=>{
 const m=await sharp(S).metadata();console.log(m.width,m.height);
 for(const[k,[l,t]] of Object.entries(C)){
  await sharp(S).extract({left:l,top:t,width:800,height:600}).png().toFile(`${D}/${k}.png`);
  const st=await sharp(`${D}/${k}.png`).stats();
  const {data}=await sharp(`${D}/${k}.png`).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let w=0,b=0,n=data.length/3;for(let i=0;i<data.length;i+=3){const r=data[i],g=data[i+1],bl=data[i+2];if(r>=254&&g>=254&&bl>=254)w++;if(r<=2&&g<=2&&bl<=2)b++;}
  console.log(k,'white%',(100*w/n).toFixed(2),'black%',(100*b/n).toFixed(2),'mean',st.channels.slice(0,3).map(c=>c.mean.toFixed(0)).join(','));
 }
 // sheet
 const ov=await sharp(D+'/../traffic-1080.jpg').resize(960).toBuffer();
 const tw=520,th=390,lab=34;const keys=Object.keys(C);
 const W=960+3*tw+4*10,H=2*(th+lab)+30;
 const comps=[{input:ov,left:0,top:Math.round((H-540)/2)}];let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
 svg+=`<text x="10" y="${Math.round((H-540)/2)-10}" font-family="sans-serif" font-size="22" fill="#fff">overview (traffic-1080.jpg)</text>`;
 for(let i=0;i<keys.length;i++){const x=970+(i%3)*(tw+10),y=10+Math.floor(i/3)*(th+lab+10);
  comps.push({input:await sharp(`${D}/${keys[i]}.png`).resize(tw,th).toBuffer(),left:x,top:y+lab});
  svg+=`<text x="${x+4}" y="${y+24}" font-family="sans-serif" font-size="22" fill="#fff">${keys[i]}.png  @${C[keys[i]].join(',')} 800x600</text>`;}
 svg+='</svg>';comps.push({input:Buffer.from(svg),left:0,top:0});
 await sharp({create:{width:W,height:H,channels:3,background:'#181818'}}).composite(comps).jpeg({quality:88}).toFile(D+'/sheet.jpg');
 console.log('sheet',W,H);
})();
