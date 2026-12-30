const sharp=require('sharp');const path=require('path');
const D=__dirname, S=path.join(D,'..','sweep.png');
const crops=[
 ['paint-flank',1040,840,[1400,1120]],
 ['paint-bonnet-roof',1960,740,[2300,1020]],
 ['glass',1200,720,[1620,1020]],
 ['tyre-wheel',1130,860,[1530,1160]],
 ['lamp',1400,860,[1800,1160]],
 ['road',1500,1240,[1900,1500]],
];
(async()=>{
 for(const [n,l,t,c] of crops){
  await sharp(S).extract({left:l,top:t,width:800,height:600}).png().toFile(path.join(D,n+'.png'));
  await sharp(S).extract({left:c[0]-150,top:c[1]-110,width:300,height:220}).resize(900,660,{kernel:'nearest'}).png().toFile(path.join(D,'inspect',n+'-3x.png'));
 }
 const st=await sharp(S).stats();console.log(st.channels.map(c=>[c.min,c.max,Math.round(c.mean)]));
})();
