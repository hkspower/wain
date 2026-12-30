const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  for (const u of ['/', '/explore', '/about']) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForTimeout(1500);
    const r = await p.evaluate(() => {
      const lum = ([r,g,b]) => { const f = c => { c/=255; return c<=0.03928? c/12.92 : Math.pow((c+0.055)/1.055,2.4); }; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b); };
      const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', {willReadFrequently:true});
      const parse = s => { cx.clearRect(0,0,1,1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = s; cx.fillRect(0,0,1,1); const d = cx.getImageData(0,0,1,1).data; return [d[0],d[1],d[2],d[3]/255]; };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0.5) return c.slice(0,3); } return [8,8,10]; };
      const out = {};
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement; const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || el.closest('[aria-hidden=true]')) continue;
        const fg = parse(cs.color); const bg = bgOf(el);
        const a = fg[3];
        const mix = fg.slice(0,3).map((c,i)=> c*a + bg[i]*(1-a));
        const L1 = lum(mix), L2 = lum(bg);
        const cr = (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
        const size = parseFloat(cs.fontSize);
        const key = cr < 4.5 ? 'FAIL' : cr < 7 ? 'ok' : 'good';
        out[key] = (out[key]||0) + 1;
        if (cr < 4.5 && (out.list||[]).length < 8) (out.list ||= []).push(`${cr.toFixed(2)} ${size}px "${n.textContent.trim().slice(0,40)}" ${cs.color}`);
      }
      return out;
    });
    console.log(u, JSON.stringify(r));
  }
  await b.close();
})();
