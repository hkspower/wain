import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { makeCheck } from './harness/check.mjs';
import { requireFreshBuild } from './stale-build.mjs';

/**
 * One script file late, the rest on time: the page a phone gets on a weak line.
 *
 *   node tests/late-scripts.test.mjs [another export's folder]
 *
 * React threw #418 on these pages and drew them again from nothing, a few
 * times in a hundred runs of the other suites and never where anyone was
 * looking (22 December). It is a fault of the React that Next 15 carries, and it
 * needs one file to arrive while the page is being taken over: `error-….js` on
 * /queue and /callcenter, the links' own on /pick. scripts/patch-react.mjs has
 * the why and the fix; this holds back each file of each page in turn, twice,
 * because which wait is long enough depends on the page.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'out');
if (!process.argv[2]) requireFreshBuild(ROOT);

const PAGES = ['/', '/explore/', '/search/', '/find/', '/salem/', '/queue/', '/pick/', '/orders/', '/callcenter/', '/about/', '/places/marina-mall/'];
const LATE = [60, 250];
const WORKERS = 4;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const { ok, fails, counts } = makeCheck();
const jobs = PAGES.flatMap((page) => {
  const html = readFileSync(join(OUT, page, 'index.html'), 'utf8');
  // Not the old browsers' file (noModule): nothing asks for it here.
  const files = [...new Set([...html.matchAll(/<script src="([^"]+\.js)"([^>]*)>/g)].filter((m) => !/nomodule/i.test(m[2])).map((m) => m[1]))];
  return files.flatMap((file) => LATE.map((ms) => ({ page, file, ms })));
});
const bad = Object.fromEntries(PAGES.map((p) => [p, []]));
let held = 0;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const queue = [...jobs];
await Promise.all(Array.from({ length: WORKERS }, async () => {
  // A server each, so the file one worker holds back is late for it alone.
  let job;
  const server = createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = join(OUT, p);
    if (!f.startsWith(OUT) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    const send = () => { res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); res.end(readFileSync(f)); };
    // The page asks for the pages it links to after its turn is over.
    if (job && p === decodeURIComponent(job.file)) { held++; setTimeout(send, job.ms); } else send();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
  page.on('pageerror', (e) => bad[job.page].push(`${basename(job.file)} +${job.ms}ms: ${e.message.slice(0, 100)}`));
  while ((job = queue.shift() ?? null)) {
    await page.goto(base + job.page, { waitUntil: 'load' });
    await page.waitForTimeout(100);
  }
  await ctx.close();
  server.close();
}));
await browser.close();

console.log('── one script file late, on each page in turn ──');
ok(`control: every file was held back when its turn came (${jobs.length})`, held >= jobs.length, `${held}`);
for (const p of PAGES) ok(`${p} is taken over in place, whichever file trails`, bad[p].length === 0, bad[p].slice(0, 4).join('\n      '));

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
