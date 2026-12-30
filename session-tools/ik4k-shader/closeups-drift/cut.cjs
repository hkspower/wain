const sharp=require('sharp');const D=process.argv[2];
const C={ 'paint-flank':[1900,960],'paint-roof-deck':[1300,780],'glass-side-window':[1840,700],'tyre-wheel-rear':[1660,980],'lamp-tail':[900,1000],'road-surface':[2700,1400]};
(async()=>{for(const [n,[l,t]] of Object.entries(C)){await sharp(D+'/drift.png').extract({left:l,top:t,width:800,height:600}).png().toFile(`${D}/closeups-drift/${n}.png`);
const s=await sharp(D+'/drift.png').extract({left:l,top:t,width:800,height:600}).raw().toBuffer({resolveWithObject:true});let w=0,b=0,N=s.info.width*s.info.height,ch=s.info.channels;
for(let i=0;i<s.data.length;i+=ch){const r=s.data[i],g=s.data[i+1],bb=s.data[i+2];if(r>=254&&g>=254&&bb>=254)w++;if(r<=2&&g<=2&&bb<=2)b++;}
console.log(n,l,t,'white%',(100*w/N).toFixed(2),'black%',(100*b/N).toFixed(2));}})();
