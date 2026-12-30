// The shop at three sizes. node shot.mjs <name> [WxH ...]
import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop";
const sizes=(process.argv.slice(3).length?process.argv.slice(3):["1280x720","844x390","390x844"]).map(x=>x.split("x").map(Number));
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium",args:["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"]});
const save=()=>{localStorage.clear();localStorage.setItem("gulf-road-nights-onboarded","2");localStorage.setItem("gulf-road-nights-coach","3");localStorage.setItem("gulf-road-nights-garage",JSON.stringify({kd:1400,car:"zeta-300",cars:["wain-special","zeta-300","black-demon"],builds:{"zeta-300":{owned:["paint-white","glow-none","intake-basic","diff-open","turbo","brakes-sport","tires-sport","tires-touring","ecu","pads-ceramic"],equipped:{paint:"paint-white",glow:"glow-none",intake:"intake-basic",diff:"diff-open",aspiration:"turbo",brakes:"brakes-sport",tires:"tires-sport",pads:"pads-ceramic"}}}}));};
for(const [w,h] of sizes){
  const c=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:Number(process.env.DSF??1),hasTouch:w<1000,isMobile:w<1000});const p=await c.newPage();p.setDefaultTimeout(90000);
  p.on("pageerror",e=>console.log("PAGEERROR",e.message.slice(0,300)));
  await p.goto("http://localhost:3031/shoptest",{waitUntil:"load"});await p.evaluate(save);await p.reload({waitUntil:"load"});await p.waitForSelector("[data-garage-tab]");await p.addStyleTag({content:"nextjs-portal{display:none}"});await p.waitForTimeout(1200);
  for(const step of (process.env.STEPS??"performance:pads").split(",")){const [tab,cat,filter,part]=step.split(":");
    await p.click(`[data-garage-tab='${tab}']`);await p.waitForSelector("[data-cat]");if(cat){await p.locator(`[data-cat='${cat}']`).click();}if(filter)await p.locator(`[data-filter='${filter}']`).click();
    if(part)await p.locator(`[data-part='${part}']`).click();await p.waitForTimeout(1800);
    const f=`${S}/shots/${process.argv[2]}-${w}x${h}-${tab}-${cat||"x"}${filter?"-"+filter:""}.png`;await p.screenshot({path:f});console.log(f);
    const o=await p.evaluate(()=>{const v=innerWidth;const bad=[];for(const e of document.querySelectorAll("[data-room] *")){const r=e.getBoundingClientRect();if(!r.width||e.closest("svg"))continue;if(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflowX==="visible"&&e.children.length===0&&e.clientWidth)bad.push(e.className.slice?.(0,30)+":"+e.textContent.slice(0,30));}return{page:document.documentElement.scrollWidth-v,bad:[...new Set(bad)].slice(0,8)};});console.log(JSON.stringify(o));}
  await c.close();}
await b.close();
