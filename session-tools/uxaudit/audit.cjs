const { chromium } = require('playwright');
const pages = ['/', '/explore', '/about', '/places/kuwait-towers', '/en', '/en/explore', '/en/about', '/en/places/kuwait-towers', '/game', '/hub', '/nope-404'];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const [vn, vp] of [['phone', { width: 390, height: 844 }], ['desk', { width: 1280, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: vn === 'phone' });
    const p = await ctx.newPage();
    await p.addInitScript(() => { document.cookie = 'nr_cookie_notice=1; Path=/'; });
    for (const u of pages) {
      const errs = [];
      p.removeAllListeners('console'); p.removeAllListeners('pageerror');
      p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 90)); });
      p.on('pageerror', e => errs.push('PAGEERROR ' + e.message.slice(0, 90)));
      const resp = await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
        const small = [...document.querySelectorAll('a,button,summary,input,select')].filter(vis).map(el => { const r = el.getBoundingClientRect(); return { t: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.h < 36 || x.w < 36);
        const noAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
        const tiny = [...document.querySelectorAll('body *')].filter(el => el.children.length === 0 && el.textContent.trim() && vis(el)).filter(el => parseFloat(getComputedStyle(el).fontSize) < 12).length;
        const h1 = document.querySelectorAll('h1').length;
        const heads = [...document.querySelectorAll('h1,h2,h3')].map(h => +h.tagName[1]); let skips = 0; for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i - 1] > 1) skips++;
        return { title: document.title, desc: !!document.querySelector('meta[name=description]'), canon: !!document.querySelector('link[rel=canonical]'), lang: document.documentElement.lang, h1, skips, noAlt, tiny, small: small.slice(0, 6), nsmall: small.length, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, skipLink: !!document.querySelector('a[href^="#"]') };
      });
      console.log(`${vn} ${u.padEnd(26)} ${resp.status()} title="${r.title}" h1=${r.h1} skips=${r.skips} noAlt=${r.noAlt} tiny=${r.tiny} small=${r.nsmall} ovf=${r.overflow} desc=${r.desc} lang=${r.lang}${errs.length ? ' ERR:' + errs.join('|') : ''}`);
      if (vn === 'phone' && r.nsmall) console.log('      small targets:', JSON.stringify(r.small));
    }
    await ctx.close();
  }
  await b.close();
})();
