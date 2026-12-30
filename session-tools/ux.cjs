const { chromium } = require('playwright');
const pages = [['home','/'],['explore','/explore'],['about','/about'],['place','/places/kuwait-towers'],['en-home','/en'],['race-menu','/race'],['hub','/hub']];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const [vn, vp] of [['desk',{width:1280,height:800}],['phone',{width:390,height:844}]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: vn==='phone'?2:1 });
    for (const [n,u] of pages) {
      await p.goto('http://localhost:3000'+u, { waitUntil:'domcontentloaded', timeout:120000 });
      await p.waitForTimeout(2500);
      const skip = p.getByText('SKIP', { exact:false }).first();
      if (await skip.count()) await skip.click({timeout:2000}).catch(()=>{});
      await p.waitForTimeout(800);
      await p.screenshot({ path:`ux/${vn}-${n}.png` });
    }
    await p.close();
  }
  await b.close();
})();
