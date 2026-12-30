const sharp=require('sharp');const D=process.argv[2];
const C={
 'paint-flank':[1080,740],'paint-bonnet':[1560,800],'glass-windscreen':[1640,520],
 'tyre-wheel':[960,900],'lamp-lightbar':[1320,940],'road-beside':[2820,1060],
 'lamp-tail-othercar':[760,440],'paint-right-fender-mirror':[2360,680]};
(async()=>{for(const[k,[l,t]]of Object.entries(C)){await sharp(D+'/lock.png').extract({left:l,top:t,width:800,height:600}).png().toFile(`${D}/closeups-lock/${k}.png`);
 const s=await sharp(`${D}/closeups-lock/${k}.png`).stats();
 const raw=await sharp(`${D}/closeups-lock/${k}.png`).removeAlpha().raw().toBuffer();let w=0,b=0,n=raw.length/3;
 for(let i=0;i<raw.length;i+=3){const r=raw[i],g=raw[i+1],bb=raw[i+2];if(r>=254&&g>=254&&bb>=254)w++;if(r<=2&&g<=2&&bb<=2)b++;}
 console.log(k,l,t,'white%',(100*w/n).toFixed(2),'black%',(100*b/n).toFixed(2),'mean',s.channels.map(c=>c.mean.toFixed(0)).join(','));}})();
