const sharp = require('/home/user/wain/node_modules/sharp');
const N='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik4k/driver.png';
const C='/home/user/wain/press/ik/4k/driver.jpg';
const O='/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik4k/review/driver/';
// name, left, top, width, height, scale
const jobs = JSON.parse(process.argv[2]);
(async()=>{
  for (const [name,l,t,w,h,s] of jobs) {
    const r={left:l,top:t,width:w,height:h};
    const k = s||1;
    const a = await sharp(N).extract(r).resize(Math.round(w*k),Math.round(h*k),{kernel:'lanczos3'}).jpeg({quality:93}).toBuffer();
    const b = await sharp(C).extract(r).resize(Math.round(w*k),Math.round(h*k),{kernel:'lanczos3'}).jpeg({quality:93}).toBuffer();
    await sharp(a).toFile(O+'new-'+name+'.jpg');
    await sharp(b).toFile(O+'committed-'+name+'.jpg');
    console.log(name,'ok');
  }
})();
