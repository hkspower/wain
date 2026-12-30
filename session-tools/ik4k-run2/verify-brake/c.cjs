const sharp=require('sharp');const D=process.argv[2];
const C=[['under',1650,1350,1300,260,1,2.5],['rear',1950,1220,800,160,2,1],['cab',1500,860,1160,300,1.5,1],['rod',1700,900,220,240,5,1],['palm',1000,60,700,480,2,1],['dist',0,540,720,280,2,1],['road',0,1700,1600,460,1,2.5],['text',1380,1220,300,130,5,1],['whole',0,0,3840,2160,0.4,1]];
(async()=>{for(const[n,x,y,w,h,s,b]of C){let p=sharp(D+'/brake.png').extract({left:x,top:y,width:w,height:h}).resize(Math.round(w*s));if(b!=1)p=p.linear(b,0);await p.toFile(D+'/verify-brake/'+n+'.png')}})()
