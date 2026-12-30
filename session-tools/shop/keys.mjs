// Keyboard, controller, buying, taking off, right to left, colour-safe, light view, jumps.
import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop";
const fail=[];const ok=(c,m)=>{console.log((c?"ok    ":"FAIL  ")+m);if(!c)fail.push(m);};
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
const save=(kd)=>{localStorage.clear();localStorage.setItem("gulf-road-nights-garage",JSON.stringify({kd,car:"zeta-300",cars:["wain-special","zeta-300"],builds:{"zeta-300":{owned:["paint-white","glow-none","intake-basic","diff-open"],equipped:{paint:"paint-white",glow:"glow-none",intake:"intake-basic",diff:"diff-open"}}}}));};
const open=async(w,h,kd=2000)=>{const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();p.setDefaultTimeout(60000);p.on("pageerror",e=>{ok(false,"page error "+e.message.slice(0,160));});await p.goto("http://localhost:3031/shoptest");await p.evaluate(save,kd);await p.reload();await p.waitForSelector("[data-garage-tab]");await p.addStyleTag({content:"nextjs-portal{display:none}"});await p.waitForTimeout(900);return p;};
const g=(p)=>p.evaluate(()=>JSON.parse(localStorage.getItem("gulf-road-nights-garage")));
const at=(p)=>p.evaluate(()=>{const e=document.activeElement;return e.dataset.part??(e.dataset.buy!==undefined?"BUY":e.dataset.cat?"cat:"+e.dataset.cat:e.dataset.filter?"filter:"+e.dataset.filter:e.dataset.garageTab?"tab:"+e.dataset.garageTab:e.tagName);});
{
  const p=await open(1280,720);
  await p.click("[data-garage-tab='performance']");await p.click("[data-cat='pads']");await p.waitForTimeout(500);
  const box=()=>p.evaluate(()=>["[data-zone='rail']","[data-zone='shelf']","[data-zone='counter']","[data-buy]"].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join();}));
  ok((await p.getAttribute("[data-part='pads-street']","data-state"))==="fitted","a car that bought no pads shows the street pads fitted");
  const one=await box();const kd0=(await g(p)).kd;
  await p.click("[data-part='pads-sport']");await p.waitForTimeout(200);
  ok((await g(p)).kd===kd0,"tapping a card spends nothing");
  const two=await box();ok(one.slice(0,3).join()===two.slice(0,3).join()&&one[3]===two[3],"choosing a part moves no panel and no button");
  await p.click("[data-part='pads-sport']");await p.waitForTimeout(150);ok((await g(p)).kd===kd0,"tapping it twice spends nothing either");
  await p.click("[data-buy]");await p.waitForTimeout(400);let s=await g(p);
  ok(s.kd===kd0-480&&s.builds["zeta-300"].equipped.pads==="pads-sport","the button buys and fits");
  await p.click("[data-buy]",{force:true});await p.waitForTimeout(200);ok((await g(p)).kd===kd0-480,"pressing it again does nothing");
  ok((await p.getAttribute("[data-part='pads-street']","data-state"))==="owned","the free pads turn into something you own");
  await p.click("[data-part='pads-street']");await p.click("[data-buy]");await p.waitForTimeout(300);s=await g(p);
  ok(!s.builds["zeta-300"].equipped.pads&&s.kd===kd0-480&&!s.builds["zeta-300"].owned.includes("pads-street"),"going back to the free pads is free and leaves the slot empty");
  // the arrow keys, whole way round
  await p.focus("[data-garage-tab='performance']");await p.keyboard.press("ArrowDown");ok((await at(p)).startsWith("pads-"),"down from the tabs lands on the chosen card: "+await at(p));
  await p.focus("[data-part='pads-street']");await p.keyboard.press("ArrowRight");ok((await at(p))==="pads-ceramic","right: next card "+await at(p));
  await p.keyboard.press("ArrowDown");ok(/pads-(track|endurance)/.test(await at(p)),"down: the row below "+await at(p));
  await p.focus("[data-part='pads-street']");await p.keyboard.press("ArrowLeft");ok((await at(p))==="cat:pads","left from the first card: the rail "+await at(p));
  await p.keyboard.press("ArrowDown");ok((await at(p))==="cat:brakekit","down the rail "+await at(p));await p.keyboard.press("Enter");await p.waitForTimeout(400);
  ok(await p.locator("[data-part='brake-lines']").count()===1,"Enter opens the shelf");
  await p.keyboard.press("ArrowRight");ok((await at(p)).startsWith("brake-"),"right from the rail: a card "+await at(p));
  await p.keyboard.press("Enter");ok((await at(p))==="BUY","Enter on a card goes to the button "+await at(p));
  const before=(await g(p)).kd;await p.keyboard.press("Enter");await p.waitForTimeout(400);ok((await g(p)).kd<before&&(await at(p)).startsWith("brake-"),"Enter buys, and the focus goes back to the card: "+await at(p));
  await p.focus("[data-buy]");await p.keyboard.press("Escape");ok((await at(p)).startsWith("brake-"),"Escape from the button goes to the card");
  await p.keyboard.press("Escape");await p.waitForTimeout(150);ok(await p.title()==="closed","Escape again leaves the garage");
  await p.focus("[data-filter='all']");await p.keyboard.press("ArrowRight");ok((await at(p))==="filter:owned","right along the filters "+await at(p));await p.keyboard.press("ArrowUp");ok((await at(p)).startsWith("tab:"),"up from the filters: the tabs "+await at(p));
  await p.context().close();
}
{ // a controller, faked at the browser's own interface
  const p=await open(1280,720);
  await p.evaluate(()=>{window.__b={};const pad={connected:true,axes:[0,0],get buttons(){return Array.from({length:17},(_,i)=>({pressed:!!window.__b[i]}));}};navigator.getGamepads=()=>[pad];});
  const press=async(i)=>{await p.evaluate(i=>{window.__b[i]=1;},i);await p.waitForTimeout(260);await p.evaluate(i=>{window.__b[i]=0;},i);await p.waitForTimeout(160);};
  await press(13);ok((await at(p)).startsWith("tab:"),"controller: the first press takes hold of the tabs "+await at(p));
  await press(5);await p.waitForTimeout(400);ok((await at(p))==="tab:performance","controller: the shoulder button changes room "+await at(p));
  await press(13);ok(/engine-/.test(await at(p)),"controller: down to a card "+await at(p));
  for(let i=0;i<4&&!(await at(p)).startsWith("cat:");i++)await press(14);ok((await at(p))==="cat:engine","controller: left reaches the rail "+await at(p));await press(13);await press(0);await p.waitForTimeout(400);ok(await p.locator("[data-part='turbo-street']").count()===1,"controller: along the rail and A opens a shelf");
  await press(15);await press(0);ok((await at(p))==="BUY","controller: A on a card goes to the button "+await at(p));
  const k=(await g(p)).kd;await press(0);await p.waitForTimeout(300);ok((await g(p)).kd<k,"controller: A buys");
  await press(1);await press(1);await p.waitForTimeout(150);ok(await p.title()==="closed","controller: B leaves");
  await p.context().close();
}
for(const [w,h] of process.argv[2]==="keys"?[]:[[1280,720],[844,390],[390,844],[768,1024],[1920,1080],[667,375]]){
  const p=await open(w,h,90);
  for(const tab of ["performance","style"]){await p.click(`[data-garage-tab='${tab}']`);await p.waitForTimeout(500);
    for(const cat of tab==="style"?["film","rims","crew"]:["all","gearbox"]){await p.locator(`[data-cat='${cat}']`).click();await p.waitForTimeout(350);
      const r=await p.evaluate(()=>{const v=[innerWidth,innerHeight];const buy=document.querySelector("[data-buy]").getBoundingClientRect();const small=[...document.querySelectorAll("[data-room] button")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.height<40||r.width<34);}).map(e=>e.getAttribute("aria-label")??e.textContent);
        const cut=[...document.querySelectorAll("[data-zone='counter'] *")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>v[0]+1;}).length;
        const tiny=[...document.querySelectorAll("[data-room] *")].filter(e=>e.children.length===0&&e.textContent.trim()&&e.getBoundingClientRect().width&&parseFloat(getComputedStyle(e).fontSize)<11).length;
        return {wide:document.documentElement.scrollWidth-v[0],buy:buy.bottom<=v[1]+1&&buy.right<=v[0]+1,small:[...new Set(small)].slice(0,4),cut,tiny};});
      ok(r.wide<=0&&r.buy&&!r.small.length&&!r.cut&&!r.tiny,`${w}x${h} ${tab}/${cat}: fits, button in view, targets big enough, no tiny type ${JSON.stringify(r)}`);}}
  await p.context().close();
}
{ // the page set right to left, colour-safe and light
  const p=await open(1280,720);await p.click("[data-garage-tab='performance']");await p.click("[data-cat='pads']");
  await p.evaluate(()=>{document.documentElement.dir="rtl";});await p.waitForTimeout(500);
  const r=await p.evaluate(()=>({rail:document.querySelector("[data-zone='rail']").getBoundingClientRect().x,counter:document.querySelector("[data-zone='counter']").getBoundingClientRect().x}));ok(r.rail>r.counter,"right to left: the rail is on the right and the counter on the left");
  const bidi=await p.evaluate(()=>[...document.querySelectorAll("[data-room] [class*=effectText],[data-room] [class*=rowText],[data-room] [class*=price] b")].filter(e=>getComputedStyle(e).direction!=="ltr").length);ok(bidi===0,"right to left: every figure keeps its sign in front and its unit behind");await p.screenshot({path:S+"/shots/rtl.png"});
  await p.evaluate(()=>{document.documentElement.dir="ltr";document.documentElement.dataset.cvd="1";});await p.click("[data-part='pads-track']");await p.waitForTimeout(400);await p.screenshot({path:S+"/shots/colour-safe.png"});
  await p.evaluate(()=>{delete document.documentElement.dataset.cvd;document.documentElement.dataset.comfort="light";});await p.waitForTimeout(400);await p.screenshot({path:S+"/shots/light.png"});
  await p.context().close();
}
await b.close();console.log(fail.length?`\nFAILURES ${fail.length}`:"\nPASS");process.exit(fail.length?1:0);
