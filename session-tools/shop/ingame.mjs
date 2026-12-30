// The new parts in the real race page: brake pads, nitrous, tyres and wheels in the running engine, and the shop inside it.
import { createRequire } from "node:module";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const S="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop";
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium",args:["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"]});
const p=await b.newPage({viewport:{width:960,height:540}});p.setDefaultTimeout(180000);let bad=0;const ok=(c,m)=>{console.log((c?"ok    ":"FAIL  ")+m);if(!c)bad++;};
p.on("pageerror",e=>ok(false,"page error "+e.message.slice(0,200)));
await p.goto("http://localhost:3031/race",{waitUntil:"load"});
await p.evaluate(()=>{localStorage.clear();localStorage.setItem("gulf-road-nights-onboarded","2");localStorage.setItem("gulf-road-nights-coach","3");localStorage.setItem("gulf-road-nights-garage",JSON.stringify({kd:3000,car:"jahra-pickup",cars:["wain-special","jahra-pickup"],builds:{"jahra-pickup":{owned:["paint-white","glow-none","intake-basic","diff-open"],equipped:{paint:"paint-white",glow:"glow-none",intake:"intake-basic",diff:"diff-open"}}}}));});
await p.reload({waitUntil:"load"});await p.waitForTimeout(2500);
// the shop, inside the real page
for(let i=0;i<40;i++){try{await p.locator("nav[aria-label='Main menu'] >> text=GARAGE").first().click({timeout:3000});await p.waitForSelector("[data-garage-tab]",{timeout:3000});break;}catch{}}
await p.addStyleTag({content:"nextjs-portal{display:none}"});
await p.click("[data-garage-tab='performance']");await p.click("[data-cat='pads']");await p.click("[data-part='pads-track']");await p.click("[data-buy]");await p.waitForTimeout(500);
let g=await p.evaluate(()=>JSON.parse(localStorage.getItem("gulf-road-nights-garage")));
ok(g.kd===2120&&g.builds["jahra-pickup"].equipped.pads==="pads-track","bought in the real page: 880 KD paid, track pads on the pickup");
await p.click("[data-garage-tab='showroom']");await p.waitForTimeout(600);await p.screenshot({path:S+"/shots/showroom-960x540.png"});
await p.click("text=DONE");
for(let i=0;i<40&&!(await p.evaluate(()=>!!window.__grnEngine));i++){try{await p.locator("text=START ENGINE").first().click({timeout:3000});}catch{}await p.waitForTimeout(1500);}
await p.waitForFunction(()=>!!window.__grnEngine&&!!window.__grnDebug);
const run=(eq,own,what)=>p.evaluate(([eq,own,what])=>{const e=window.__grnEngine;const k="gulf-road-nights-garage";const g=JSON.parse(localStorage.getItem(k));const B=g.builds[g.car];B.owned=["paint-white","glow-none","intake-basic","diff-open",...Object.values(eq),...own];B.equipped={paint:"paint-white",glow:"glow-none",intake:"intake-basic",diff:"diff-open",...eq};localStorage.setItem(k,JSON.stringify(g));e.applyGarage();e.setPaused(true);
  const reset=(v)=>{e.player.s=2400;e.player.lat=0;e.player.speed=v;e.heading=0;e.steerSmooth=0;e.driftYaw=0;e.slipVel=0;e.scrapeCooldown=0;e.bs.lock=0;e.bs.temp=0;e.bs.face=0;for(const t of e.traffic)t.s=e.track.wrap(e.player.s+e.track.length/2);e.setTouchInput({throttle:0,brake:0,steer:0});};
  if(what==="stop"){reset(100/3.6);let d=0;for(let i=0;i<600&&e.player.speed>0.3;i++){e.setTouchInput({throttle:0,brake:1});e.heading=0;e.player.lat=0;e.update(1/60);d+=e.player.speed/60;}return +d.toFixed(1);}
  if(what==="nos"){reset(20);e.nosCharge=1;let t=0,on=0;for(let i=0;i<60*9;i++){e.setTouchInput({throttle:1});e.keys.add("n");e.heading=0;e.player.lat=0;e.update(1/60);if(e.nosActive)on+=1/60;else if(on)break;}e.keys.delete("n");return +on.toFixed(1);}
  return {rims:e.tune.rims,horn:e.tune.horn,pad:e.tune.pad.bite};},[eq,own,what]);
const st=await run({},[],"stop"),tr=await run({pads:"pads-track"},[],"stop"),sp=await run({pads:"pads-ceramic"},[],"stop"),dr=await run({pads:"pads-drift"},[],"stop");
console.log("pickup, real engine, 100-0 cold: street",st,"ceramic",sp,"track",tr,"drift",dr);
ok(Math.abs(st-20.5)<0.7&&sp<st&&tr>st&&dr>st,"the running engine stops the way the table says");
const n0=await run({},["nos"],"nos"),n1=await run({bottle:"nos-twin"},[],"nos");console.log("nitrous lasts: first kit",n0,"s, twin bottles",n1,"s");ok(Math.abs(n0-3)<0.25&&Math.abs(n1-6)<0.35,"a bottle lasts what its text says");
const t=await run({rims:"rims-white"},[],"tune");ok(t.rims==="white","white wheels reach the car");
await b.close();console.log(bad?`FAILURES ${bad}`:"PASS");process.exit(bad?1:0);
