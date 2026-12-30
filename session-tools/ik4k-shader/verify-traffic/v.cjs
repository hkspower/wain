const sharp=require('sharp');const V=__dirname;const S=V+'/../traffic.png';
const C={left:[0,900,800,600,1],wing:[2060,960,400,300,2],red:[2060,1100,200,150,4],glass:[2000,680,500,300,2],tyre:[1700,1150,500,360,2],road2:[1500,1700,400,300,2],hl:[2330,960,700,200,1]};
(async()=>{for(const[k,[l,t,w,h,s]] of Object.entries(C)){
 await sharp(S).extract({left:l,top:t,width:w,height:h}).resize(w*s,h*s,{kernel:'nearest'}).png().toFile(`${V}/${k}.png`);
 const {data}=await sharp(S).extract({left:l,top:t,width:w,height:h}).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let wh=0,n=data.length/3;for(let i=0;i<data.length;i+=3)if(data[i]>=254&&data[i+1]>=254&&data[i+2]>=254)wh++;
 console.log(k,'white%',(100*wh/n).toFixed(2));}
 // red line pixels in wing region
 const {data,info}=await sharp(S).extract({left:2060,top:1080,width:200,height:200}).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let c=0;for(let i=0;i<data.length;i+=3)if(data[i]>data[i+1]+40&&data[i]>data[i+2]+40&&data[i+1]<140)c++;console.log('reddish px',c);
 // glass vs sky: sample glass interior and sky just outside
 const px=async(x,y)=>{const {data}=await sharp(S).extract({left:x-5,top:y-5,width:10,height:10}).removeAlpha().raw().toBuffer({resolveWithObject:true});let s=[0,0,0];for(let i=0;i<data.length;i+=3){s[0]+=data[i];s[1]+=data[i+1];s[2]+=data[i+2]}return s.map(v=>Math.round(v/100))};
 console.log('glass',await px(2340,830),'sky',await px(2460,760),'glass2',await px(2300,780),'sky2',await px(2440,700));
})();
