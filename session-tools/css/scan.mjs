import { chromium } from "playwright-core";
const OUT="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/css";
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium",args:["--no-sandbox"]}); 
for (const [w,h] of [[390,844],[1280,800]]) {
  const p=await (await b.newContext({viewport:{width:w,height:h}})).newPage();
  for (const path of ["/","/about","/explore","/game","/nope"]) {
    await p.goto("http://localhost:3000"+path,{waitUntil:"networkidle",timeout:90000}).catch(()=>{});
    const r=await p.evaluate(()=>{const W=document.documentElement.clientWidth;const over=[...document.querySelectorAll("body *")].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.right>W+1||b.left<-1)}).slice(0,4).map(e=>e.tagName+"."+String(e.className).slice(0,50));
      const small=[...document.querySelectorAll("a,button")].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.height<32)}).length;
      return {sw:document.documentElement.scrollWidth,W,over,small}});
    console.log(w,path,JSON.stringify(r));
    await p.screenshot({path:`${OUT}/${w}${path.replace(/\//g,"_")||"_"}.png`,fullPage:true});
  }
}
await b.close();
