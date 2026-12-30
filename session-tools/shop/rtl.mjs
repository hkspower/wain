import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop";let bad=0;
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
for(const [w,h] of [[390,844],[1280,720]]){const p=await b.newPage({viewport:{width:w,height:h}});p.setDefaultTimeout(90000);await p.goto("http://localhost:3031/shoptest");
  await p.evaluate(()=>{localStorage.clear();localStorage.setItem("gulf-road-nights-garage",JSON.stringify({kd:700,car:"zeta-300",cars:["wain-special","zeta-300"],builds:{"zeta-300":{owned:["paint-white","glow-none","intake-basic","diff-open","turbo"],equipped:{paint:"paint-white",glow:"glow-none",intake:"intake-basic",diff:"diff-open",aspiration:"turbo"}}}}));});
  await p.reload();await p.waitForSelector("[data-garage-tab]");await p.addStyleTag({content:"nextjs-portal{display:none}"});await p.evaluate(()=>{document.documentElement.dir="rtl";});
  await p.click("[data-garage-tab='performance']");await p.locator("[data-cat='pads']").click();await p.locator("[data-part='pads-track']").click();await p.waitForTimeout(1800);
  // Where the sign and the unit really are on the glass, letter by letter.
  const r=await p.evaluate(()=>{const out=[];const x=(n,i)=>{const g=document.createRange();g.setStart(n,i);g.setEnd(n,i+1);return g.getBoundingClientRect().left;};
    for(const e of document.querySelectorAll("[data-room] [class*=effectText],[data-room] [class*=rowText],[data-room] [class*=price] b,[data-room] [class*=need],[data-room] [class*=also] span,[data-room] [class*=carText]>span")){if(!e.getBoundingClientRect().width)continue;const W=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n,last=-1e9,ok=true;while((n=W.nextNode()))for(let i=0;i<n.data.length;i++){if(!n.data[i].trim())continue;const l=x(n,i);if(l<last-0.5)ok=false;last=l;}if(!ok)out.push(e.textContent);}
    return {scrambled:[...new Set(out)],page:document.documentElement.scrollWidth-innerWidth};});
  console.log(`${w}x${h}`,JSON.stringify(r));if(r.scrambled.length||r.page>0)bad++;await p.screenshot({path:`${S}/shots/rtl-${w}x${h}.png`});await p.close();}
await b.close();console.log(bad?"FAIL":"PASS");process.exit(bad?1:0);
