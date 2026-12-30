const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const port of [3001, 3000]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.addInitScript(() => { document.cookie = 'nr_cookie_notice=1; Path=/'; });
    await p.goto(`http://localhost:${port}/about`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(3000);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'main p' });
    let ar = null;
    for (const id of nodeIds) { const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId: id }); if (/[؀-ۿ]/.test(outerHTML)) { ar = id; break; } }
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: ar });
    const info = await p.evaluate(() => { const el = [...document.querySelectorAll('main p')].find(x => /[؀-ۿ]/.test(x.textContent)); const cs = getComputedStyle(el); return { family: cs.fontFamily.slice(0, 140), size: cs.fontSize, weight: cs.fontWeight, loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(' | ') }; });
    console.log(`\n== port ${port} (${port === 3001 ? 'OLD next/font/google' : 'NEW self-hosted'})`);
    console.log(JSON.stringify(info, null, 1));
    console.log('platform fonts used:', JSON.stringify(fonts.map(f => `${f.familyName}${f.isCustomFont ? ' [web]' : ' [system]'} x${f.glyphCount}`)));
    await ctx.close();
  }
  await b.close();
})();
