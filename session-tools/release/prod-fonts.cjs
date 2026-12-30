const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const ext = new Set(), fontReq = [];
  p.on('request', r => { const u = new URL(r.url()); if (u.host !== 'localhost:3002') ext.add(u.host); if (/\.woff2/.test(u.pathname)) fontReq.push(u.pathname.split('/').pop()); });
  await p.addInitScript(() => { document.cookie = 'nr_cookie_notice=1; Path=/'; });
  for (const [path, label] of [['/about', 'Arabic about'], ['/en', 'English home']]) {
    await p.goto('http://localhost:3002' + path, { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(2500);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'main p' });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: nodeIds[0] });
    console.log(label.padEnd(14), JSON.stringify(fonts.map(f => `${f.familyName}${f.isCustomFont ? ' [web]' : ' [SYSTEM]'} x${f.glyphCount}`)));
  }
  console.log('font files requested:', fontReq.length, '| hosts other than localhost:', JSON.stringify([...ext]));
  await b.close();
})();
