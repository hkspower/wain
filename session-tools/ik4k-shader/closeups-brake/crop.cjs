const sharp=require('sharp');const path=require('path');
const D=__dirname,S=path.join(D,'..','brake.png');
const C={
 'paint-flank':[1280,1040],'paint-reardeck-roof':[1760,880],'glass-rear-window':[1500,800],
 'tyre-wheel':[1340,1080],'lamp-tail':[1980,1000],'road-surface':[900,1380],'wing-brakelight':[1740,700]};
(async()=>{
 for(const[k,[l,t]]of Object.entries(C)) await sharp(S).extract({left:l,top:t,width:800,height:600}).png().toFile(path.join(D,k+'.png'));
 // stats
 for(const k of Object.keys(C)){const {data,info}=await sharp(path.join(D,k+'.png')).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let w=0,b=0,n=info.width*info.height;for(let i=0;i<data.length;i+=3){const r=data[i],g=data[i+1],bl=data[i+2];if(r>=253&&g>=253&&bl>=253)w++;if(r<=3&&g<=3&&bl<=3)b++;}
  console.log(k,'white%',(100*w/n).toFixed(2),'black%',(100*b/n).toFixed(2));}
 const names=Object.keys(C),tw=520,th=390,lab=34,cols=3,ox=960+20;
 const rows=Math.ceil(names.length/cols),H=Math.max(540,rows*(th+lab+10)+10),W=ox+cols*(tw+10)+10;
 const comp=[{input:await sharp(path.join(D,'..','brake-1080.jpg')).resize(960).toBuffer(),left:10,top:10}];
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><style>text{font:20px sans-serif;fill:#fff}</style>`;
 svg+=`<text x="10" y="${540+40}">brake.png overview (zeta-300-gtr, ultra, 3840x2160)</text>`;
 for(let i=0;i<names.length;i++){const x=ox+(i%cols)*(tw+10),y=10+Math.floor(i/cols)*(th+lab+10);
  comp.push({input:await sharp(path.join(D,names[i]+'.png')).resize(tw,th).toBuffer(),left:x,top:y+lab});
  const [l,t]=C[names[i]];svg+=`<text x="${x}" y="${y+24}">${names[i]}.png  @${l},${t} 800x600</text>`;
  // box on overview
  svg+=`<rect x="${10+l/4}" y="${10+t/4}" width="200" height="150" fill="none" stroke="#0f0" stroke-width="1.5"/>`;}
 svg+='</svg>';comp.push({input:Buffer.from(svg),left:0,top:0});
 await sharp({create:{width:W,height:Math.max(H,600),channels:3,background:'#181818'}}).composite(comp).jpeg({quality:88}).toFile(path.join(D,'sheet.jpg'));
 console.log(W,H);
})();
