/**
 * فحصُ المسارات: يسوق وكيل الطلب في متصفّحٍ حقيقيّ كما يسوقه الزبون — ومعه
 * ما يصل الطرفين بعد الإرسال: حالةُ الطلب على الإيصال، وتنبيهُ لوحة المكتب.
 *
 * اختبارات الخادم لا ترى هذه الأعطاب: الخادم يردّ صحيحًا والزبون يرى غير
 * ذلك — رسالةٌ تسقط لأنّها كُتبت والسابقةُ تُقرأ، أو طلبٌ يُرسل بلا آخر
 * تنبيه، أو إملاءٌ يُرسل مرّتين.
 *
 *   cd agent-system && npm install       # مرّةً واحدة
 *   node website/tools/check-flows.mjs   # أو بجزءٍ من اسم المسار: … retry
 *
 * يشغّل اللوحة والموقع بنفسه على منفذين حرّين وقاعدةٍ مؤقّتة تُحذف بعده، فلا
 * يمسّ المنشور ولا يرسل بريدًا. ويقدّم الصفحة **بسياسة المحتوى التي في ملفّ
 * النشر**، فسكربتٌ مضمَّن تغيّر ولم تُحدَّث بصمته يسقط هنا لا على الموقع.
 *
 * التعرّف على الكلام **محاكًى**: لا ميكروفون في الفحص، فلا يغني عن تجربةٍ
 * على هاتفٍ حقيقيّ. والمتصفّح Chromium وحده.
 *
 * يحتاج Playwright ومتصفّحه، و`CHROMIUM_PATH` إن كان المتصفّح في غير موضعه.
 * ويخرج بحالةٍ غير صفرية إن سقط فحصٌ واحد.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/* `require` لا `import`: المكتبة المثبّتة على مستوى الجهاز لا يراها `import` */
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = resolve(SITE, '..');
const only = process.argv[2] || '';

/* ------------------------------- الخادمان ------------------------------- */

const listen = (server) => new Promise((ok) => {
  server.listen(0, '127.0.0.1', () => ok(server.address().port));
});

async function freePort() {
  const s = createServer();
  const port = await listen(s);
  await new Promise((ok) => s.close(ok));
  return port;
}

const TYPE = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
};

async function startSite(api) {
  const deploy = await readFile(join(ROOT, 'deploy/vps/mawsoool-static.yml'), 'utf8');
  const live = /add_header Content-Security-Policy "([^"]+)"/.exec(deploy);
  if (!live) throw new Error('لم أجد سياسة المحتوى في deploy/vps/mawsoool-static.yml');
  /* اللوحة المحلّية على منفذٍ آخر، وليس في المعاينة HTTPS يُرقّى إليه */
  const csp = live[1].replace('connect-src ', `connect-src ${api} `)
    .replace(/;\s*upgrade-insecure-requests/, '');
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = resolve(SITE, `.${path === '/' ? '/index.html' : path}`);
      if (!file.startsWith(SITE)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPE[extname(file)] || 'application/octet-stream',
        'content-security-policy': csp,
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  return { server, origin: `http://127.0.0.1:${await listen(server)}` };
}

/* مديرٌ للقاعدة المؤقّتة وحدها: كلمةُ مروره تُولَّد لكلّ تشغيلٍ ولا تُحفظ */
const ADMIN = { username: 'flows-admin', password: randomBytes(12).toString('hex') };

async function startAgent(port, origin, dir) {
  /* لا يرث ضبط الجهاز: بريدٌ أو خطّافٌ حقيقيّ في البيئة أو في `.env` كان
     سيُرسل من الفحص */
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('MAWSOOL_')));
  Object.assign(env, {
    PORT: String(port), HOST: '127.0.0.1', MAWSOOL_TRUST_PROXY: '1', MAWSOOL_SITE_ORIGINS: origin,
    MAWSOOL_ENV_FILE: join(dir, 'none.env'), MAWSOOL_DATA_DIR: dir, MAWSOOL_DB: join(dir, 'flows.db'),
    MAWSOOL_ADMIN_USERNAME: ADMIN.username, MAWSOOL_ADMIN_PASSWORD: ADMIN.password,
  });
  const cwd = join(ROOT, 'agent-system');
  const setup = spawn(process.execPath, ['server/setup.js'], { cwd, env, stdio: 'ignore' });
  const [code] = await once(setup, 'exit');
  if (code !== 0) throw new Error('تعذّرت تهيئة اللوحة — أشغّلت «npm install» في agent-system؟');
  const child = spawn(process.execPath, ['server/index.js'],
    { cwd, env, stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.on('data', (d) => { errors += d; });
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/public/areas`)).ok) return child;
    } catch { /* لم تقم بعد */ }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  child.kill();
  throw new Error(`لم تقم اللوحة — أشغّلت «npm install» في agent-system؟\n${errors}`);
}

/* ------------------------------- المكتب ------------------------------- */

let API = '';                 // تُضبط حين تقوم اللوحة
const desk = { cookie: '', captain: 0 };

/** نداءٌ على اللوحة المحلّية بحساب المدير — أو بلا حساب كما يناديها الموقع */
async function office(method, path, body, anonymous = false) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(anonymous ? { 'x-forwarded-for': '10.0.1.1' } : { cookie: desk.cookie }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data.error || ''}`);
  if (path === '/api/auth/login') desk.cookie = res.headers.getSetCookie()[0].split(';')[0];
  return data;
}

async function openOffice() {
  await office('POST', '/api/auth/login', ADMIN);
  const made = await office('POST', '/api/agents',
    { name: 'كابتن الفحص', username: 'flows-captain', password: ADMIN.password, approval: 'approved' });
  desk.captain = made.agent.id;
}

const orderByCode = async (code) =>
  (await office('GET', '/api/orders?limit=100')).orders.find((o) => o.code === code);
const webOrder = async (dropoff) => (await office('POST', '/api/public/order',
  { customer_name: 'نورة', customer_phone: '99000000', pickup_area: 'حولي', dropoff_area: dropoff }, true)).order;

/** كابتنٌ معتمد دخل لوحته (فصار متاحًا)، ويشارك موقعه إن أُعطي نقطة */
async function onDuty(username, name, at) {
  await office('POST', '/api/agents', { name, username, password: ADMIN.password, governorate: 'حولي', approval: 'approved' });
  let cookie = '';
  const as = async (path, body) => {
    const res = await fetch(API + path, { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.7.7', cookie } });
    if (!res.ok) throw new Error(`${path} → ${res.status}`);
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] || cookie;
  };
  await as('/api/auth/login', { username, password: ADMIN.password });
  if (!at) return;
  await as('/api/me/location-consent', { granted: true });
  await as('/api/me/location', at);
}

/** يدخل اللوحةَ من صفحتها بحسابٍ من حسابَي الفحص */
async function enter(page, username) {
  await page.fill('#loginForm [name=username]', username);
  await page.fill('#loginForm [name=password]', ADMIN.password);
  await page.press('#loginForm [name=password]', 'Enter');
  await page.waitForSelector('#logoutBtn:visible');
}

/* ------------------------------- المسارات ------------------------------- */

const flows = [];
const flow = (name, a, b) => flows.push(b ? { name, opts: a, fn: b } : { name, opts: {}, fn: a });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const users = (t) => t.page.locator('.vo-msg--user').allInnerTexts();
const count = (t, sel) => t.page.locator(sel).count();
/** يبطئ قراءة الرسائل، أو يقطعها بعد المهلة */
const slow = (page, ms, fail = false) => page.route('**/order/parse', async (r) => {
  await sleep(ms);
  await (fail ? r.abort() : r.fallback());
});
/** ما يُكتب فيه الآن */
const BOX = '#voForm > :is(textarea, input):not([hidden])';
const box = (t) => t.page.evaluate((s) => {
  const [a, more] = document.querySelectorAll(s);
  return { id: a.id, type: a.type, auto: a.autocomplete, value: a.value, focus: document.activeElement === a, alone: !more };
}, BOX);
const cut = (page) => page.route('**/order/parse', (r) => r.abort());
const mend = (page) => page.unroute('**/order/parse');

/** سؤالُ السيارة بعد المكانين: صالون ما لم يُرَد غيرُه */
const car = async (t, kind = 'صالون') => { await t.asks('سيارة'); await t.pick(kind); };
const toTime = async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await t.say('من السالمية قطعة ٤'); await t.asks('إلى أين');
  await t.say('الجابرية'); await car(t); await t.asks('متى');
};
const full = async (t, time = 'الآن') => {
  await toTime(t); await t.pick(time); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك');
  await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.ready();
};
const send = async (t) => {
  await t.page.click('#voSubmit');
  await t.page.waitForSelector('#voDone:not([hidden])');
};
const quotes = (t) => t.page.locator('.vo-card__note:not([hidden]) q').allInnerTexts();

/* الحديث ينزلق من موضعه ولا يقفز، ومن طلب تقليل الحركة لا يُحرَّك له شيء */
for (const still of [false, true]) flow(still ? 'chat-still' : 'chat-glides', { w: 390 }, async (t) => {
  if (still) await t.page.emulateMedia({ reducedMotion: 'reduce' });
  await t.ask.waitFor(); await sleep(500);
  /* كم انزلاقًا بدأ خلال نصف ثانيةٍ من الضغطة */
  const seen = t.page.evaluate(() => new Promise((done) => {
    const all = new Set(), t0 = performance.now();
    const tick = () => {
      document.getAnimations().forEach((a) => { if (a.id === 'glide') all.add(a); });
      if (performance.now() - t0 < 900) requestAnimationFrame(tick); else done(all.size);
    };
    tick();
  }));
  await t.pick('توصيل');
  const n = await seen;
  t.ok(still ? 'لا شيء ينزلق' : 'الحديث ينزلق', still ? n === 0 : n > 0, n);
  await t.asks('من أين'); await t.pick('حولي'); await t.pick('بيان'); await t.asks('إلى أين');
  await t.pick('حولي'); await t.pick('السالمية'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.ready(); await sleep(700);
  t.ok('والبطاقة تُضغط بعد وصولها', await t.page.evaluate(() => getComputedStyle(document.getElementById('voCard')).pointerEvents !== 'none'));
});

/* لوحةُ أرقام الآيفون بلا زرّ إدخال: «إرسال» عند سؤال الرقم وحده، وعلى اللمس وحده */
for (const [w, h, touch] of [[390, 844, true], [320, 568, true], [1180, 820, true], [1280, 800, false]]) flow(`tel-enter-${w}`, { w, h, touch }, async (t) => {
  const go = t.page.locator('#voGo');
  await t.ask.waitFor();
  const early = await go.isVisible();
  await toTime(t); await t.pick('الآن'); await t.asks('اسمك');
  t.ok('لا زرّ قبل سؤال الرقم', !early && !(await go.isVisible()));
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await sleep(700);
  if (!touch) { t.ok('ولا يظهر لمن له لوحة مفاتيح', !(await go.isVisible())); return; }
  const at = await t.page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const ask = [...document.querySelectorAll('#voChat .vo-msg--agent')].pop().getBoundingClientRect();
    return { go: r('#voGo'), tel: r('#voTel'), mic: r('#voMic'), form: r('#voForm'), composer: r('#voComposer'), ask, h: innerHeight };
  });
  t.ok('على عرض الميكروفون والحقل معًا', Math.abs(at.go.right - at.mic.right) <= 2 && Math.abs(at.go.left - at.form.left) <= 2,
    JSON.stringify([at.go.left, at.form.left, at.go.right, at.mic.right]));
  t.ok('«إرسال» فوق حقل الرقم وعلى الشاشة', at.go.height >= 44 && at.go.bottom <= at.tel.top && at.go.top >= 0, JSON.stringify([at.go.top, at.go.bottom, at.tel.top]));
  t.ok('ولا يغطّي السؤال', at.ask.bottom <= at.composer.top + 1, `${at.ask.bottom} / ${at.composer.top}`);
  await t.page.fill('#voTel', '99000000'); await go.tap(); await t.ready();
  t.ok('وضغطته ترسل الرقم', (await t.card())['الهاتف'].length > 0);
  t.ok('ويذهب بعدها', !(await go.isVisible()));
});

/* نقطتا الياء الأخيرة كانتا تُقصّان في سطر الرحلة فتُقرأ «السالمى» */
flow('bar-descenders', { w: 390 }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية');
  await t.asks('إلى أين'); await t.pick('الجهراء'); await t.pick('السالمي'); await car(t); await t.asks('متى'); await sleep(700);
  const bar = t.page.locator('#voBar');
  const shown = await bar.screenshot();
  await t.page.$$eval('#voBar .vo-card__stop > span:last-child, #voBar .vo-card__when',
    (x) => x.forEach((e) => { e.style.overflow = 'visible'; }));
  t.ok('لا يقصّ الإطار من الحرف شيئًا', shown.equals(await bar.screenshot()));
});

/* السطرُ كلُّه يُضغط لا طرفُه */
flow('card-row-tap', { w: 390 }, async (t) => {
  await full(t); await sleep(700);
  const value = t.page.locator('.vo-card__list li', { hasText: 'الاستلام' }).locator('.vo-card__value');
  await value.scrollIntoViewIfNeeded();
  const r = await value.boundingBox();
  await t.page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await t.asks('من أين');
  t.ok('ضغطةٌ على قيمة السطر تعيد سؤاله', true);
});

/* **ما يخصّ الرحلة عمودان**، والمكانان بعرض البطاقة، وكلُّ خليّةٍ تُضغط من
   أطرافها الأربعة: السهمُ صغُر وسطحُ لمسه هو الخليّة */
for (const [w, h] of [[320, 568], [390, 844], [1280, 800]]) flow(`card-grid-${w}`, { w, h, touch: w < 900 }, async (t) => {
  await full(t); await sleep(900);
  const r = await t.page.evaluate(() => {
    document.getElementById('voHeard').scrollIntoView({ block: 'center', behavior: 'instant' });
    const list = document.getElementById('voHeard').getBoundingClientRect();
    const rows = [...document.querySelectorAll('#voHeard li')];
    const out = rows.map((li) => {
      const b = li.getBoundingClientRect(), label = li.querySelector('.vo-card__label').getBoundingClientRect();
      return { fact: li.classList.contains('is-fact'), top: Math.round(b.top), whole: Math.round(b.width) >= Math.round(list.width) - 1,
        h: Math.round(b.height), label: Math.round(label.top) };
    });
    /* البطاقةُ أطولُ من شاشة ٥٦٨: يُمرَّر إلى كلِّ سطرٍ قبل أن تُفحص أطرافُه */
    rows.forEach((li, i) => {
      li.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = li.getBoundingClientRect(), btn = li.querySelector('.vo-card__edit');
      const corners = [[b.left + 6, b.top + 6], [b.right - 6, b.top + 6], [b.left + 6, b.bottom - 6], [b.right - 6, b.bottom - 6]];
      out[i].own = corners.every(([x, y]) => document.elementFromPoint(x, y) === btn);
    });
    return out;
  });
  const facts = r.filter((x) => x.fact);
  t.ok('المكانان بعرض البطاقة', r.slice(0, 2).every((x) => x.whole && !x.fact), JSON.stringify(r));
  const pairs = [0, 2, 4];
  t.ok('والستّةُ عمودان', facts.length === 7 && facts.slice(0, 6).every((x) => !x.whole)
    && pairs.every((i) => facts[i].top === facts[i + 1].top), JSON.stringify(facts));
  t.ok('وسطرُ الموقع وحده بعرضها', facts[6].whole, JSON.stringify(facts[6]));
  t.ok('وتسميتا كلِّ صفٍّ على سطرٍ واحد', pairs.every((i) => facts[i].label === facts[i + 1].label), JSON.stringify(facts));
  t.ok('وكلُّ سطرٍ يُضغط من أطرافه', r.every((x) => x.own && x.h >= 44), JSON.stringify(r));
  const edge = await t.page.evaluate(() => {
    const ink = (el) => { const g = document.createRange(); g.selectNodeContents(el); return Math.round(g.getBoundingClientRect().right); };
    const list = document.getElementById('voHeard').getBoundingClientRect();
    const rows = [...document.querySelectorAll('#voHeard li')].filter((li) => li.getBoundingClientRect().right >= list.right - 1);
    return [ink(document.querySelector('.vo-card__title')), Math.round(document.getElementById('voSubmit').getBoundingClientRect().right),
      ...rows.flatMap((li) => [ink(li.querySelector('.vo-card__label')), ink(li.querySelector('.vo-card__value'))])];
  });
  t.ok('والعنوانُ والتسمياتُ والقيمُ والزرُّ على خطٍّ واحد', edge.length >= 10 && Math.max(...edge) - Math.min(...edge) <= 2, JSON.stringify(edge));
});

/* **حافّتان للصفحة كلّها**: كانت الترويسة والملتقط على ١٦px والحديثُ على ١٣ في
   الهاتف، والترويسةُ على عرض الشاشة كلِّه في الواسعة */
const edgesOf = (t, parts) => t.page.evaluate((list) => Object.fromEntries(Object.entries(list).map(([k, s]) => {
  const r = [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width).map((e) => e.getBoundingClientRect());
  return [k, [Math.round(Math.min(...r.map((x) => x.left))), Math.round(Math.max(...r.map((x) => x.right)))]];
})), parts);
const sameEdges = (a, b) => Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 2;
const topEdges = { brand: '.vo-top__brand', icon: '.vo-top__nav a:last-child > *' };
const underTop = (e, col) => Math.abs(e.brand[1] - col[1]) <= 2 && Math.abs(e.icon[0] - col[0]) <= 2;

for (const [w, h] of [[320, 640], [390, 844], [600, 900], [768, 1024], [1280, 800]]) flow(`edges-${w}`, { w, h, touch: w < 900 }, async (t) => {
  await t.ask.waitFor(); await sleep(700);
  const first = await edgesOf(t, { ...topEdges, chat: '#voChat', row: '.vo-composer__inner' });
  t.ok('ورقمُ الهاتف على الحاسوب وحده', await t.page.locator('.vo-top__num').isVisible() === (w >= 1020));
  t.ok('الافتتاح: الترويسةُ والحديثُ والملتقطُ على حافّتين', underTop(first, first.chat) && sameEdges(first.row, first.chat), JSON.stringify(first));
  await toTime(t); await sleep(600);
  /* على الواسعة عمودان: الترويسةُ على المتن كلِّه، والملتقطُ وزرّاه تحت الحديث */
  const e = await edgesOf(t, { ...topEdges, main: '.vo-main', chat: '#voChat', write: '#voForm, #voMic', quick: '.vo-quick__btn' });
  t.ok('الملتقطُ على حافّتَي الحديث', sameEdges(e.write, e.chat), JSON.stringify(e));
  t.ok('وزرّا الاتصال والإلغاء عليهما', sameEdges(e.quick, e.chat), JSON.stringify(e));
  t.ok('والشعارُ والأيقونةُ على المتن', underTop(e, e.main), JSON.stringify(e));
});

/* وبعد الإرسال زرّاه تحت الإيصال بعرضه، ومن عاد يجد سطرَ طلبه بعرض الحديث */
for (const [w, h] of [[390, 844], [1280, 800]]) flow(`edges-done-${w}`, { w, h, touch: w < 900 }, async (t) => {
  await full(t); await send(t); await t.page.locator('#voStage').waitFor(); await sleep(900);
  const done = await edgesOf(t, { done: '#voDone', quick: '.vo-quick__btn' });
  t.ok('زرّا الاتصال والإلغاء بعرض الإيصال', sameEdges(done.quick, done.done), JSON.stringify(done));
  await t.page.reload(); await t.page.locator('#voKept:not([hidden])').waitFor(); await t.ask.waitFor(); await sleep(700);
  const back = await edgesOf(t, { kept: '#voKept', chat: '#voChat' });
  t.ok('وسطرُ الطلب السابق بعرض الحديث', sameEdges(back.kept, back.chat), JSON.stringify(back));
});

/* ---- نوع السيارة ---- */

const toCar = async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await t.say('من السالمية'); await t.asks('إلى أين');
  await t.say('الجابرية'); await t.asks('أيّ سيارة');
};
const afterCar = async (t) => {
  await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.ready();
};

for (const [w, h] of [[390, 844], [320, 568]]) flow(`car-suv-${w}`, { w, h }, async (t) => {
  await toCar(t);
  const names = (await t.page.locator('.vo-choice').allInnerTexts()).map((x) => x.trim());
  t.ok('خياران: صالون وجيب', names.join() === 'صالون,جيب', names.join());
  t.ok('ولكلٍّ رسمتُه', await count(t, '.vo-choice svg') === 2);
  await t.pick('جيب'); await t.asks('متى');
  t.ok('وسطرُها في البطاقة', (await t.card())['السيارة'] === 'جيب', JSON.stringify(await t.card()));
  t.ok('ولا سطرَ «المركبة» ثانيًا', !('المركبة' in await t.card()));
  t.ok('ولا تُعاد إقرارًا', !(await t.page.locator('#voChat').innerText()).includes('تمام — السيارة'));
  await afterCar(t); await send(t);
  t.ok('تُرسل جيبًا', t.sent[0].vehicle === 'suv', JSON.stringify(t.sent[0]));
  t.ok('والإيصال يقولها', (await t.page.innerText('#voDone')).includes('جيب'));
  const order = await orderByCode(await t.page.innerText('#voCode'));
  t.ok('وتصل المكتب', order.vehicle === 'suv' && order.transcript.includes('سيارة جيب'), `${order.vehicle} / ${order.transcript}`);
});

flow('car-typed-and-changed', { w: 390 }, async (t) => {
  await toCar(t);
  await t.say('اي شي'); await t.asks('ما وصلني نوع السيارة');
  t.ok('والزرّان باقيان', await count(t, '.vo-choice') === 2);
  await t.say('الجيب'); await t.asks('متى');
  t.ok('«الجيب» وحدها تُفهم هنا', (await t.card())['السيارة'] === 'جيب', JSON.stringify(await t.card()));
  await afterCar(t);
  await t.edit('vehicle'); await t.asks('أيّ سيارة'); await t.pick('صالون'); await t.asks('جاهز');
  t.ok('«تغيير» يبدّلها', (await t.card())['السيارة'] === 'صالون', JSON.stringify(await t.card()));
  await t.say('لا خلها سيارة جيب'); await t.idle();
  t.ok('والأحدث يغلب', (await t.card())['السيارة'] === 'جيب', JSON.stringify(await t.card()));
});

flow('car-said-first', { w: 390 }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await t.say('من السالمية إلى الجابرية بسيارة صالون');
  await t.say('أبي سيارة جيب'); await t.asks('متى'); await t.idle();
  t.ok('من ذكرها لا يُسأل عنها', !(await t.page.locator('#voChat').innerText()).includes('أيّ سيارة'));
  t.ok('وآخرُ ما قال', (await t.card())['السيارة'] === 'جيب', JSON.stringify(await t.card()));
});

/* ---- الاتصال والإلغاء ---- */

const quickShown = (t) => t.page.locator('#voQuick').isVisible();
const cancel = async (t) => { await t.page.click('#voCancel'); await t.page.click('#voCancel'); };

for (const [w, h] of [[390, 844], [320, 568]]) flow(`quick-bar-${w}`, { w, h }, async (t) => {
  await t.ask.waitFor();
  t.ok('لا شيء منهما على الشاشة الأولى', !(await quickShown(t)));
  await t.pick('توصيل'); await t.asks('من أين');
  /* الملتقطُ ينزلق من وسط الشاشة إلى أسفلها: يُقاس بعد أن يستقرّ، وحركةٌ لم
     تنتهِ على جهازٍ مشغول ليست موضعَه */
  await t.page.waitForFunction(() => {
    const bar = document.getElementById('voComposer');
    return !bar.getAnimations().length && bar.getBoundingClientRect().bottom >= innerHeight - 1;
  }, null, { timeout: 8000 }).catch(() => {});
  const at = await t.page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const b = [r('#voQuick a'), r('#voCancel')];
    return { tall: Math.min(...b.map((x) => x.height)), inside: b.every((x) => x.bottom <= innerHeight && x.left >= 0 && x.right <= innerWidth),
      row: b[0].top === b[1].top, href: document.querySelector('#voQuick a').getAttribute('href'),
      stuck: r('#voComposer').bottom >= innerHeight - 1, gap: innerHeight - r('#voComposer').bottom };
  });
  t.ok('زرّان في سطرٍ لاصقٍ بأسفل الشاشة', at.row && at.inside && at.stuck && at.tall >= 44, JSON.stringify(at));
  t.ok('والأوّل يتّصل بالمكتب', at.href === 'tel:+96550599904', at.href);
  await t.say('من السالمية'); await t.asks('إلى أين');
  await t.page.click('#voCancel');
  t.ok('ضغطةٌ واحدة تسأل ولا تمحو', (await t.page.innerText('#voCancel')).includes('أكّد الإلغاء') && (await t.card())['الاستلام'] === 'السالمية');
  const armed = await t.page.evaluate(() => document.getElementById('voCancel').offsetHeight);
  t.ok('وسؤالُها سطرٌ واحد', armed <= 44, armed);
  await t.page.click('#voCancel'); await t.ask.waitFor();
  t.ok('والثانية تعود إلى أوّل الصفحة', await t.page.locator('#voHero').isVisible() && await t.page.locator('#voCard').isHidden() && !(await quickShown(t)));
  t.ok('بلا شيءٍ من السابق', await count(t, '.vo-msg--user') === 0);
  await full(t);
  t.ok('وطلبٌ جديد يكتمل بعده', await t.page.locator('#voSubmit').isVisible());
});

flow('quick-cancel-while-reading', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await slow(t.page, 1500);
  await t.say('من السالمية'); await sleep(200);
  await cancel(t); await t.ask.waitFor(); await sleep(2000);
  t.ok('الردُّ المتأخّر لا يكتب في الجديد', await t.page.locator('#voCard').isHidden() && await count(t, '.vo-msg') === 1, await t.chat());
  await t.page.unroute('**/order/parse');
  await t.pick('توصيل'); await t.asks('من أين'); await t.say('من بيان'); await t.asks('إلى أين');
  t.ok('والجديد يمضي', (await t.card())['الاستلام'] === 'بيان', JSON.stringify(await t.card()));
});

flow('quick-cancel-sent', { clock: true }, async (t) => {
  await full(t); await send(t);
  const code = await t.page.innerText('#voCode');
  t.ok('الخياران وحدهما بعد الإرسال', await quickShown(t) && await t.page.locator('#voForm').isHidden() && await t.page.locator('#voMic').isHidden());
  await cancel(t);
  await stageShows(t, 'أُلغي الطلب');
  t.ok('ويُقال إنّه أُلغي', await t.page.innerText('#voCancelNote') === 'أُلغي طلبك.');
  t.ok('ولا إلغاءَ ثانيًا', await t.page.locator('#voCancel').isHidden() && await t.page.locator('#voCall').isHidden());
  const order = await orderByCode(code);
  t.ok('وملغًى عند المكتب', order.status === 'cancelled', order.status);
  await t.page.click('#voAgain'); await t.pick('توصيل'); await t.asks('من أين');
  t.ok('وطلبٌ جديد يعود له زرُّ الإلغاء', await t.page.locator('#voCancel').isVisible());
});

flow('quick-cancel-assigned', async (t) => {
  await full(t); await send(t);
  const { id } = await orderByCode(await t.page.innerText('#voCode'));
  await office('POST', `/api/orders/${id}/assign`, { agent_id: desk.captain });
  await t.page.route('**/order/cancel', (r) => r.abort());
  await cancel(t);
  await t.page.waitForFunction(() => document.querySelector('#voCancelNote')?.innerText.includes('تعذّر'));
  t.ok('الانقطاع يُبقي الزرّ', await t.page.locator('#voCancel').isEnabled());
  await t.page.unroute('**/order/cancel');
  await cancel(t);
  await t.page.waitForFunction(() => document.querySelector('#voCancelNote')?.innerText.includes('وصل طلب الإلغاء'));
  const order = (await office('GET', `/api/orders/${id}`)).order;
  t.ok('ولا تتبدّل حالةُ ما خرج له كابتن', order.status === 'assigned' && !!order.cancel_requested_at, `${order.status} ${order.cancel_requested_at}`);
});

/* ---- طريقة الدفع ---- */

const toPay = async (t) => {
  await toCar(t); await t.pick('صالون'); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.asks('كيف تدفع');
};

for (const [w, h] of [[390, 844], [320, 568]]) flow(`pay-knet-${w}`, { w, h }, async (t) => {
  await toPay(t);
  const names = (await t.page.locator('.vo-choice').allInnerTexts()).map((x) => x.trim());
  t.ok('خياران: كاش ورابط كي نت', names.join() === 'كاش,رابط كي نت', names.join());
  t.ok('ولا إرسالَ قبل اختياره', await t.page.locator('#voSubmit').isHidden());
  await t.pick('رابط كي نت'); await t.asks('اكتمل الطلب');
  t.ok('ولا يُجاب سؤالًا عن طرق الدفع', !(await t.chat()).includes('نقبل الدفع'));
  t.ok('وسطرُه في البطاقة', (await t.card())['الدفع'] === 'رابط كي نت', JSON.stringify(await t.card()));
  await send(t);
  t.ok('يُرسل رابطًا', t.sent[0].pay_method === 'knet', JSON.stringify(t.sent[0]));
  const doneText = await t.page.innerText('#voDone');
  t.ok('والإيصال يقوله ومن يرسل الرابط', doneText.includes('رابط كي نت') && doneText.includes('ورابط الدفع (كي نت) يرسله لك المكتب'), doneText);
  const order = await orderByCode(await t.page.innerText('#voCode'));
  t.ok('ويصل المكتب', order.pay_method === 'knet', order.pay_method);
});

flow('pay-typed-and-changed', { w: 390 }, async (t) => {
  await toPay(t);
  await t.say('رابط'); await t.asks('اكتمل الطلب');
  t.ok('«رابط» وحدها تُفهم هنا', (await t.card())['الدفع'] === 'رابط كي نت', JSON.stringify(await t.card()));
  await t.edit('pay'); await t.asks('كيف تدفع'); await t.pick('كاش'); await t.asks('جاهز');
  t.ok('«تغيير» يبدّلها', (await t.card())['الدفع'] === 'كاش', JSON.stringify(await t.card()));
  await send(t);
  const doneText = await t.page.innerText('#voDone');
  t.ok('ولا يُذكر رابطٌ لمن يدفع كاش', t.sent[0].pay_method === 'cash' && !doneText.includes('رابط الدفع'), doneText);
});

/* **الزاويةُ من موضع العنصر**: كان في الشاشة الواحدة أربعُ استداراتٍ لأزرارٍ
   متجاورة. ما في الحديث على زاويةٍ واحدة، وما في الملتقط مستديرٌ كلُّه */
const corners = (t, parts) => t.page.evaluate((list) => Object.fromEntries(list.map((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width);
  if (!e) return [s, null];
  const r = parseFloat(getComputedStyle(e).borderTopRightRadius);
  return [s, { r, round: r >= e.getBoundingClientRect().height / 2 - 1.5 }];
})), parts);
const oneCorner = (o) => Object.values(o).every((v) => v && v.r === Object.values(o)[0].r && !v.round);
const allRound = (o) => Object.values(o).every((v) => v && v.round);

flow('corners', { w: 390 }, async (t) => {
  await t.ask.waitFor(); await sleep(700);
  const first = await corners(t, ['.vo-hero__call', '.vo-choice', '.vo-msg--ask']);
  const bar = await corners(t, ['#voForm', '.vo-typebar__send', '#voMic']);
  await full(t); await sleep(500);
  const card = await corners(t, ['#voCard', '#voSubmit', '#voRec']);
  const quick = await corners(t, ['.vo-quick__btn']);
  await t.page.focus('#voSubmit'); await t.page.keyboard.press('Shift+Tab'); await t.page.keyboard.press('Tab');
  const focused = await corners(t, ['#voSubmit']);
  await send(t); await t.page.locator('#voStage').waitFor(); await sleep(900);
  const done = await corners(t, ['#voDone', '.vo-done .vo-choice']);
  t.ok('ما في الحديث على زاويةٍ واحدة', oneCorner({ ...first, ...card, ...done }), JSON.stringify({ first, card, done }));
  t.ok('وما في الملتقط مستديرٌ كلُّه', allRound({ ...bar, ...quick }), JSON.stringify({ bar, quick }));
  t.ok('والتركيزُ لا يبدّل الزاوية', focused['#voSubmit'].r === card['#voSubmit'].r, JSON.stringify({ focused, card }));
});

/* ---- الوقت والتغيير ---- */

flow('typed-time', async (t) => {
  await toTime(t);
  let c = await t.card();
  t.ok('القطعة في البطاقة', c['الاستلام'] === 'السالمية، قطعة ٤', JSON.stringify(c));
  await t.say('كم السعر؟'); await t.idle();
  t.ok('السؤال لا يصير وقتًا', !(await t.card())['الوقت'], JSON.stringify(await t.card()));
  t.ok('وأزرار الوقت ما زالت', await count(t, '.vo-choice') === 4);
  await t.say('طيب'); await t.idle();
  t.ok('«طيب» ليست وقتًا', !(await t.card())['الوقت']);
  await t.say('الساعة ٥ العصر'); await t.asks('اسمك');
  t.ok('الوقت المكتوب قُبل', (await t.card())['الوقت'] === 'الساعة ٥ العصر');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('٩٩٠٠٠٠٠٠'); await t.ready();
  await t.say('المحل يسكر الساعة ١٠'); await t.idle();
  t.ok('تنبيهٌ فيه ساعة لا يبدّل الموعد', (await t.card())['الوقت'] === 'الساعة ٥ العصر', JSON.stringify(await t.card()));
  await t.say('لا، الساعة ٦ المغرب'); await t.idle();
  c = await t.card();
  t.ok('والتصحيح يبدّله', c['الوقت'] === 'الساعة ٦ المغرب', JSON.stringify(c));
  await send(t);
  const tr = t.sent[0].transcript;
  t.ok('الحديث فيه وقتٌ واحد هو الأخير', tr.filter((x) => x.startsWith('الوقت: ')).join() === 'الوقت: الساعة ٦ المغرب', tr.join(' / '));
  t.ok('ونوع الخدمة', tr.includes('نوع الخدمة: توصيل'));
  t.ok('والتأكيد يذكر الوقت', (await t.page.innerText('#voDone')).replace(/\u00A0/g, ' ').includes('الساعة ٦ المغرب'));
});

flow('edit-everything', async (t) => {
  await full(t);
  await t.edit('pickup_area'); await t.asks('من أين');
  t.ok('التغيير يفتح أزراره', await count(t, '.vo-choice') === 6);
  await t.pick('حولي');
  await t.page.waitForFunction(() => document.querySelectorAll('.vo-choice').length > 6);
  await t.page.click('.vo-ask__back');
  t.ok('الرجوع إلى المحافظات', await count(t, '.vo-choice') === 6);
  await t.pick('حولي'); await t.pick('بيان'); await t.asks('جاهز للإرسال');
  let c = await t.card();
  t.ok('الاستلام تبدّل وقطعتُه القديمة ذهبت', c['الاستلام'] === 'بيان', JSON.stringify(c));
  t.ok('والتسليم كما هو', c['التسليم'] === 'الجابرية', JSON.stringify(c));
  await t.edit('customer_name'); await t.asks('اسمك'); await t.say('فهد'); await t.asks('جاهز للإرسال');
  t.ok('الاسم تبدّل', (await t.card())['الاسم'] === 'فهد', JSON.stringify(await t.card()));
  await t.edit('customer_phone'); await t.asks('هاتفك'); await t.say('٦٦٠٠٠٠٠٠'); await t.asks('جاهز للإرسال');
  t.ok('الهاتف تبدّل', (await t.card())['الهاتف'].replace(/\s/g, '') === '٦٦٠٠٠٠٠٠', JSON.stringify(await t.card()));
  await t.edit('time'); await t.asks('متى'); await t.pick('غدًا');
  await t.page.click('.vo-choice[aria-label="٨ صباحًا"]'); await t.asks('جاهز للإرسال');
  t.ok('الوقت تبدّل', /^غدًا .+، ٨ صباحًا$/.test((await t.card())['الوقت']), (await t.card())['الوقت']);
  await t.edit('service'); await t.asks('ما الخدمة'); await t.pick('توصيل طلبات'); await t.asks('جاهز للإرسال');
  c = await t.card();
  t.ok('وكلّ تغييرٍ ثبت إلى الآخر', c['الاستلام'] === 'بيان' && c['الاسم'] === 'فهد' && /٨/.test(c['الوقت'])
    && c['الخدمة'] === 'توصيل طلبات', JSON.stringify(c));
  await t.edit('dropoff_area'); await t.edit('time');
  t.ok('سؤالٌ واحد مفتوح', await count(t, '.vo-ask') === 1);
  await send(t);
  const s = t.sent[0];
  t.ok('المُرسل هو الأخير', s.pickup_area === 'بيان' && s.customer_name === 'فهد'
    && s.transcript.filter((x) => x.startsWith('نوع الخدمة')).length === 1, JSON.stringify(s));
});

flow('hours', async (t) => {
  await toTime(t); await t.pick('غدًا'); await t.page.waitForSelector('.vo-hours');
  const g = await t.page.$$eval('.vo-hours', (x) => x.map((y) => `${y.getAttribute('aria-label')}:${y.querySelectorAll('button').length}`));
  t.ok('ثلاث فترات بستٍّ', g.join('|') === 'صباحًا:6|ظهرًا وعصرًا:6|مساءً:6', g.join('|'));
  const a = await t.page.$$eval('.vo-hours button', (x) => x.map((b) => b.getAttribute('aria-label')));
  t.ok('والاسم كامل لقارئ الشاشة', a[0] === '٦ صباحًا' && a[6] === '١٢ ظهرًا' && a[9] === '٣ عصرًا' && a[17] === '١١ مساءً', a.join());
  await t.page.click('.vo-choice[aria-label="٦ مساءً"]'); await t.asks('اسمك');
  t.ok('والقيمة بفترتها', /٦ مساءً$/.test((await t.card())['الوقت']), (await t.card())['الوقت']);
});

for (const w of [320, 360, 390]) flow(`hours-size-${w}`, { w, h: 700 }, async (t) => {
  await toTime(t); await t.pick('غدًا'); await t.page.waitForSelector('.vo-hours');
  const m = await t.page.evaluate(() => {
    const r = [...document.querySelectorAll('.vo-hours button')].map((b) => b.getBoundingClientRect());
    return { w: Math.min(...r.map((x) => x.width)), h: Math.min(...r.map((x) => x.height)), over: document.documentElement.scrollWidth > innerWidth };
  });
  t.ok('هدف اللمس ≥ ٤٤ ولا فيض', m.w >= 44 && m.h >= 44 && !m.over, JSON.stringify(m));
});

/* ---- بطاقات الاختيار ---- */

/* ملمسُ البطاقة: لونُها من موضع الإصبع، ثمّ تطير فتصير ردَّ الزبون */
const flights = (t) => t.page.evaluate(() => new Promise((done) => {
  const all = new Set(), t0 = performance.now();
  const tick = () => {
    document.getAnimations().forEach((a) => { if (a.id === 'flight') all.add(a.effect.target.textContent.trim()); });
    if (performance.now() - t0 < 900) requestAnimationFrame(tick); else done([...all].join('|'));
  };
  tick();
}));
for (const still of [false, true]) flow(still ? 'cards-feel-still' : 'cards-feel', { w: 390 }, async (t) => {
  if (still) await t.page.emulateMedia({ reducedMotion: 'reduce' });
  await t.page.locator('.vo-choice').first().waitFor(); await sleep(500);
  let seen = flights(t);
  const at = await t.page.$eval('.vo-choice', (b) => {
    const r = b.getBoundingClientRect();
    b.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + 10, clientY: r.top + 12 }));
    return [parseFloat(b.style.getPropertyValue('--x')), parseFloat(b.style.getPropertyValue('--y'))];
  });
  /* `clientX` عددٌ صحيح وحافّةُ البطاقة كسر */
  t.ok('اللون يبدأ من موضع الضغطة', Math.abs(at[0] - 10) <= 1 && Math.abs(at[1] - 12) <= 1, at.join());
  let got = await seen;
  t.ok(still ? 'ومن طلب تقليل الحركة لا يطير له شيء' : 'والبطاقة تطير فتصير ردَّه', got === (still ? '' : 'توصيل'), got);
  await t.asks('من أين'); await sleep(400);
  seen = flights(t); await t.pick('حولي'); got = await seen;
  t.ok('والمحافظة تفتح مناطقها بلا طيران', got === '', got);
  seen = flights(t); await t.pick('السالمية'); got = await seen;
  t.ok('والمنطقة تطير إلى ردّها', got === (still ? '' : 'الاستلام من السالمية'), got);
  await t.asks('إلى أين'); await sleep(400);
  seen = flights(t); await t.say('الجابرية'); got = await seen;
  t.ok('والمكتوب لا يطير', got === '', got);
  await t.asks('سيارة');
  const key = await t.page.$eval('.vo-choice', (b) => { b.click(); return b.style.getPropertyValue('--x'); });
  t.ok('وضغطةٌ بلا موضعٍ من الوسط', key === '', key);
  await t.asks('متى'); await sleep(700);
  const left = await t.page.$$eval('.vo-msg--user', (x) => x.map((m) => getComputedStyle(m).transform).filter((v) => v !== 'none' && v !== 'matrix(1, 0, 0, 1, 0, 0)'));
  t.ok('ولا تبقى فقاعةٌ مزاحة', !left.length, left.join());
});

/* كانت البطاقة تختفي تحت الإصبع، فلا يدري صاحبها أيَّها ضغط */
flow('cards-picked', async (t) => {
  await t.page.locator('.vo-choice').first().waitFor();
  const cards = await t.page.$$eval('.vo-choice', (x) => x.map((b) => ({ svg: !!b.querySelector('svg'), h: b.offsetHeight, t: b.innerText.trim() })));
  t.ok('بطاقتا الخدمة برسمهما واسمهما', cards.map((c) => c.t).join('|') === 'توصيل|توصيل طلبات' && cards.every((c) => c.svg && c.h >= 100), JSON.stringify(cards));
  const s = await t.page.$eval('.vo-choice', (b) => { const c = getComputedStyle(b); return { select: c.userSelect, tap: c.touchAction }; });
  t.ok('لا تحديد نصٍّ ولا انتظار نقرتين', s.select === 'none' && s.tap === 'manipulation', JSON.stringify(s));
  /* ضغطتان في اللحظة نفسها، ويُقرأ ما يُرى قبل أن تمضي البطاقة */
  const seen = await t.page.$$eval('.vo-choice', ([a, b]) => { a.click(); b.click(); return [a.className, b.className, a.isConnected]; });
  t.ok('المختارة تمتلئ وحدها قبل أن تمضي', seen[0].includes('is-picked') && !seen[1].includes('is-picked') && seen[2], seen.join());
  await t.asks('من أين');
  const said = await t.page.locator('.vo-msg--user').allInnerTexts();
  t.ok('واختيارٌ واحد لا اثنان', said.join('|') === 'توصيل', said.join('|'));
  t.ok('والمحافظات بسهمٍ يقول إنّ بعدها قائمة', await count(t, '.vo-choice[data-more]') === 6);
  await t.pick('حولي'); await t.page.waitForSelector('.vo-ask__back');
  t.ok('والمناطق تدخل من جهتها بلا سهم', await t.page.$eval('.vo-ask', (a) => a.dataset.move) === 'in' && await count(t, '.vo-choice[data-more]') === 0);
  await t.page.click('.vo-ask__back');
  t.ok('والرجوع من الجهة الأخرى', await t.page.$eval('.vo-ask', (a) => a.dataset.move) === 'back');
});

/* من طلب تقليل الحركة لا يُنتظَر */
flow('cards-reduced-motion', async (t) => {
  await t.page.emulateMedia({ reducedMotion: 'reduce' });
  await t.page.locator('.vo-choice').first().waitFor();
  const gone = await t.page.$eval('.vo-choice', (b) => { b.click(); return !b.isConnected; });
  t.ok('يمضي في الضغطة نفسها', gone);
});

/* ---- سطرُ الرحلة على الضيّقة ---- */

/* كان الملخّص تحت السؤال فيختفي خلف الملتقط: نصفُ بطاقةٍ أو لا شيء */
for (const [w, h] of [[320, 640], [390, 844], [768, 1024]]) flow(`summary-bar-${w}`, { w, h }, async (t) => {
  await toTime(t); await t.page.waitForTimeout(700);
  const m = () => t.page.evaluate(() => {
    const bar = document.querySelector('#voBar'), r = bar.getBoundingClientRect();
    const comp = document.querySelector('.vo-composer').getBoundingClientRect().top;
    const q = [...document.querySelectorAll('.vo-ask .vo-choice')].map((x) => x.getBoundingClientRect());
    const ask = document.querySelector('.vo-msg--ask')?.getBoundingClientRect();
    return {
      is: document.querySelector('#voCard').classList.contains('is-bar'), top: r.top, h: r.height, bottom: r.bottom, comp,
      clear: q.every((c) => c.top >= r.bottom && c.bottom <= comp), gap: ask ? Math.round(comp - ask.bottom) : null,
      text: bar.innerText, wide: document.documentElement.scrollWidth > innerWidth,
    };
  });
  const a = await m();
  t.ok('الملخّص سطرٌ ظاهر كلّه', a.is && a.h >= 44 && a.h <= 90 && a.top >= 0 && a.bottom < a.comp, JSON.stringify(a));
  t.ok('فيه المكانان', a.text.includes('السالمية') && a.text.includes('الجابرية') && !a.wide, a.text);
  t.ok('ولا يغطّي أزرار السؤال', a.clear, JSON.stringify(a));
  t.ok('والسؤال عند الإبهام', a.gap !== null && a.gap >= 0 && a.gap <= 40, String(a.gap));
  t.ok('والقائمة مطويّة', !(await t.page.isVisible('#voPanel')));
  await t.page.click('#voBar');
  const open = () => t.page.evaluate(() => document.querySelector('#voBar').getAttribute('aria-expanded') === 'true');
  t.ok('ضغطةٌ تفتحها بأزرار «تغيير»', await open() && await t.page.isVisible('[data-edit="pickup_area"]'));
  await t.page.keyboard.press('Escape');
  t.ok('وEscape يطويها', !(await open()) && !(await t.page.isVisible('#voPanel')));
  await t.page.click('#voBar'); await t.page.click('.vo-composer', { position: { x: 4, y: 4 } });
  t.ok('وضغطةٌ خارجها تطويها', !(await open()));
  await t.edit('pickup_area'); await t.asks('من أين');
  t.ok('و«تغيير» يطويها ويسأل', !(await open()));
  /* القائمة الطويلة تبدأ تحت السطر مباشرةً: لا تحته ولا بعيدًا عنه */
  await t.pick('العاصمة'); await t.page.waitForSelector('.vo-ask__back'); await t.page.waitForTimeout(1200);
  const l = await t.page.evaluate(() => {
    const q = document.querySelector('.vo-msg--ask').getBoundingClientRect(), b = document.querySelector('#voBar').getBoundingClientRect();
    const room = document.querySelector('.vo-composer').getBoundingClientRect().top - b.bottom;
    return { q: Math.round(q.top), b: Math.round(b.bottom), long: q.height > room };
  });
  t.ok('والقائمة الطويلة تحته لا خلفه', l.q >= l.b && (!l.long || l.q - l.b <= 24), JSON.stringify(l));
  await t.page.click('.vo-ask__back');
  await t.pick('حولي'); await t.pick('بيان'); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('نورة'); await t.asks('هاتفك'); await t.say('99001122'); await t.ready();
  const done = () => t.page.evaluate(() => ({ bar: document.querySelector('#voCard').classList.contains('is-bar'), title: document.querySelector('.vo-card__title').offsetHeight > 0 }));
  const d = await done();
  t.ok('وحين يكتمل تعود بطاقةً كاملة بزرّها', !d.bar && d.title && await t.page.isVisible('#voSubmit'), JSON.stringify(d));
  /* من ضغط «تغيير» ثم عدل عنه لا يُحبس: زرُّ الإرسال باقٍ */
  await t.edit('time'); await t.asks('متى');
  t.ok('ومن غيّر بعد الاكتمال بقيت البطاقة وزرُّها', !(await done()).bar && await t.page.isVisible('#voSubmit'));
});

/* ---- مساحة الكتابة ---- */

/* من كتب ثم محا ثم ضغط زرًّا بقي الحديث بمربّعٍ من ثلاثة أسطر */
flow('input-collapses', async (t) => {
  await t.ask.waitFor(); await t.page.fill('#voInput', 'سلام'); await t.page.fill('#voInput', '');
  await t.pick('توصيل'); await t.asks('من أين'); await sleep(600);
  const h = await t.page.$eval('#voInput', (e) => e.offsetHeight);
  t.ok('يعود سطرًا واحدًا حين يبدأ الحديث', h <= 60, String(h));
});

/* الإنجليزيّة تبدأ من يسارها، والفارغةُ على اتّجاه الصفحة: مؤشّرُها من اليمين */
flow('input-direction', async (t) => {
  await t.ask.waitFor();
  const own = () => t.page.$eval('#voInput', (e) => getComputedStyle(e).unicodeBidi.includes('plaintext'));
  t.ok('الفارغةُ على اتّجاه الصفحة', !(await own()));
  await t.page.fill('#voInput', 'Salmiya to Jabriya');
  t.ok('وما كُتب على اتّجاه نصّه', await own());
  await t.page.fill('#voInput', '');
  t.ok('ويعود بالمحو', !(await own()));
});

/* على القصير كان زرّ الإرسال ينزل تحت الشاشة مع طول الكلام */
for (const [w, h] of [[320, 568], [375, 548]]) flow(`input-send-visible-${w}`, { w, h }, async (t) => {
  await t.ask.waitFor(); await t.page.focus('#voInput');
  await t.page.fill('#voInput', 'أبغى توصيل من السالمية قطعة ١٠ شارع سالم المبارك بناية ٥ الدور الثالث إلى الجابرية قطعة ٣ شارع ١ منزل ٨ الساعة ٥ العصر ولا تنسون الكيس الثاني'); await sleep(500);
  const at = await t.page.evaluate(() => ({ send: document.querySelector('.vo-typebar__send').getBoundingClientRect().bottom, h: innerHeight }));
  t.ok('زرّ الإرسال على الشاشة', at.send <= at.h, JSON.stringify(at));
});

/* الخادم يردّ الرسالة فوق ١٠٠٠ محرف: كان إملاءٌ طويل يعلق فلا تنجح إعادة */
flow('input-long-message', async (t) => {
  let posted = null;
  t.page.on('request', (r) => { if (r.url().endsWith('/api/public/order') && r.method() === 'POST') posted = r.postDataJSON(); });
  await t.pick('توصيل'); await t.asks('من أين');
  await t.say(`من السالمية ${'وعندي ملاحظه طويله '.repeat(70)} ثم آخر كلمة هنا`); await t.idle(); await sleep(900);
  const said = await t.chat();
  t.ok('لا خطأ يعلق', !said.includes('أطول من الحدّ') && !(await t.page.locator('[data-retry]').count()), said.slice(-200));
  t.ok('وردٌّ واحد على رسالةٍ واحدة', !said.includes('ما عرفت هذه المنطقة') && said.split('إلى أين').length === 2, said.slice(-200));
  await t.pick('حولي'); await t.pick('بيان'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('نورة'); await t.asks('هاتفك'); await t.say('99001122'); await t.ready();
  await t.page.click('#voSubmit'); await t.page.waitForSelector('#voDone:not([hidden])');
  t.ok('وصل الطلب ولم يضِع آخرُ الكلام', !!posted && posted.transcript.join(' ').includes('آخر كلمة هنا'));
  t.ok('ولا سطرَ فوق حدّ الخادم', !!posted && posted.transcript.every((s) => s.length <= 1000));
});

/* وسطرُ «ملاحظات:» الطويل حدُّه في الخادم ٦٠٠: كان يردّ الطلب كلّه عند الإرسال */
flow('input-long-note', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين');
  await t.pick('حولي'); await t.pick('بيان'); await car(t); await t.asks('متى'); await t.say(`ملاحظات: ${'الباب الخلفي '.repeat(60)}`); await t.idle();
  await t.pick('الآن'); await t.asks('اسمك'); await t.say('نورة'); await t.asks('هاتفك'); await t.say('99001122'); await t.ready();
  await t.page.click('#voSubmit');
  const sent = await t.page.waitForSelector('#voDone:not([hidden])', { timeout: 6000 }).then(() => true, () => false);
  t.ok('يصل الطلب', sent, sent ? '' : await t.chat());
});

/* وشكوى الجواب حدُّ سؤالها ٣٠٠: كانت «لم تصل» ولا تنجح إعادتها */
flow('input-long-question', async (t) => {
  await t.ask.waitFor(); await t.say(`كم السعر؟ ${'والله حبيت أسأل قبل لا أطلب '.repeat(14)}`); await t.idle();
  await t.page.locator('.vo-nothelp').click(); await sleep(1500);
  t.ok('تصل الشكوى', !(await t.chat()).includes('لم تصل شكواك'), await t.chat());
});

/* ---- الردّ يُكتب ---- */

flow('reply-types', async (t) => {
  await t.ask.waitFor();
  t.ok('التحيّةُ حاضرةٌ كما هي', await count(t, '#voChat .vo-word') === 0);
  await t.pick('توصيل'); await t.page.waitForSelector('.vo-msg--ask .vo-word');
  const first = await t.page.evaluate(() => {
    const b = [...document.querySelectorAll('.vo-msg--ask')].pop();
    const q = [...b.querySelectorAll('.vo-word')];
    return { n: q.length, hidden: q.filter((w) => +getComputedStyle(w).opacity < 0.5).length, h: b.offsetHeight, text: b.querySelector('b').textContent,
      inButtons: b.querySelectorAll('button .vo-word').length, button: +getComputedStyle(b.querySelector('.vo-choice')).opacity };
  });
  t.ok('الكلماتُ تظهر تباعًا', first.n === 3 && first.hidden > 0, JSON.stringify(first));
  t.ok('والأزرارُ لا تُكتب', first.inButtons === 0);
  /* لا يُمسّ النصّ بعد إدراجه، وإلّا قرأه قارئ الشاشة مرّتين */
  await t.page.evaluate(() => {
    window.touched = 0;
    const q = [...document.querySelectorAll('.vo-msg--ask > b')].pop();
    new MutationObserver((m) => { window.touched += m.length; }).observe(q, { childList: true, characterData: true, subtree: true });
  });
  await sleep(1600);
  const done = await t.page.evaluate(() => {
    const b = [...document.querySelectorAll('.vo-msg--ask')].pop();
    return { faint: [...b.querySelectorAll('.vo-word')].filter((w) => +getComputedStyle(w).opacity < 1).length, h: b.offsetHeight, text: b.querySelector('b').textContent, touched: window.touched };
  });
  t.ok('ثمّ يظهر كلُّه', done.faint === 0 && done.text === first.text, JSON.stringify(done));
  t.ok('ولا يتبدّل بعدها', done.touched === 0, done.touched);
  t.ok('والفقاعةُ بحجمها من أوّلها', Math.abs(done.h - first.h) <= 1, `${first.h} / ${done.h}`);
});

/* ومن طلب تقليل الحركة يصله الردّ كاملًا */
flow('reply-still', { setup: (p) => p.emulateMedia({ reducedMotion: 'reduce' }) }, async (t) => {
  await t.ask.waitFor(); await t.pick('توصيل'); await t.asks('من أين');
  t.ok('بلا كتابة', await count(t, '#voChat .vo-word') === 0);
});

/* **ولا يتراكم الانتظار**: كان كلُّ ردٍّ ينتظر ما قبله كلَّه، فمن أرسل رسائلَ
   متتابعةً بقيت فقاعةُ آخرِها فارغةً إحدى عشرة ثانية. فلا يبقى نصٌّ خفيًّا فوق
   ثلاث ثوانٍ وبعضِها */
flow('reply-backlog', async (t) => {
  await t.ask.waitFor(); await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين');
  await t.pick('الجهراء'); await t.pick('السالمي'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك'); await t.say('نورة'); await t.asks('هاتفك');
  for (let i = 0; i < 8; i++) { await t.say('ما عندي'); await sleep(150); }
  await sleep(3500);
  const r = await t.page.evaluate(() => {
    const words = [...document.querySelectorAll('#voChat .vo-msg--agent .vo-word')];
    return { faint: words.filter((w) => +getComputedStyle(w).opacity < 1).length, longest: Math.max(...words.map((w) => parseFloat(w.style.animationDelay))),
      replies: [...document.querySelectorAll('#voChat .vo-msg--agent')].filter((m) => m.textContent.includes('رقم هاتف')).length };
  });
  t.ok('رسائلُ متتابعةٌ وردودُها', r.replies >= 4, JSON.stringify(r));
  t.ok('ولا يبقى منها خفيّ', r.faint === 0 && r.longest <= 3000, JSON.stringify(r));
});

/* **إطارٌ ثابت**: لا فُرجة حول السطر تظهر منها الفقاعات، والترويسة لا تذهب وتعود */
for (const [w, h] of [[390, 844], [320, 568], [820, 1180], [360, 420]]) flow(`frame-${w}`, { w, h }, async (t) => {
  const seen = [];
  const look = () => t.page.evaluate(() => {
    const top = document.querySelector('.vo-top').getBoundingClientRect();
    const card = document.querySelector('#voCard'), bar = card.classList.contains('is-bar') ? card.getBoundingClientRect() : null;
    const end = bar ? bar.bottom : top.bottom, holes = [];
    for (let y = 2; y < end - 1; y += 6) for (const x of [2, innerWidth / 2, innerWidth - 2]) {
      const e = document.elementFromPoint(x, y);
      if (!e?.closest('.vo-top, #voCard')) holes.push(`${Math.round(x)},${y}`);
    }
    return { top: Math.round(top.top), foot: Math.round(top.bottom), bar: bar && Math.round(bar.top), holes: holes.slice(0, 4), y: Math.round(scrollY) };
  });
  const step = async () => { await sleep(900); seen.push(await look()); };
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين'); await step();
  await t.pick('الجهراء'); await t.page.waitForSelector('.vo-ask__back'); await step();
  await t.pick('السالمي'); await car(t); await t.asks('متى'); await step();
  t.ok('لا فُرجة في أعلى الشاشة', seen.every((s) => s.holes.length === 0), JSON.stringify(seen.map((s) => s.holes)));
  t.ok('والترويسة ثابتة في كلّ سؤال', seen.every((s) => s.top === 0), JSON.stringify(seen));
  t.ok('والسطرُ ملتصقٌ بها', seen.every((s) => Math.abs(s.bar - s.foot) <= 1), JSON.stringify(seen));
  await t.pick('الآن'); await t.asks('اسمك'); await t.say('نورة'); await t.asks('هاتفك'); await t.say('99001122'); await t.ready();
  await t.page.click('#voSubmit'); await t.page.waitForSelector('#voDone:not([hidden])'); await sleep(1500);
  const d = await t.page.evaluate(() => {
    const m = document.querySelector('.vo-done__mark').getBoundingClientRect(), top = document.querySelector('.vo-top');
    return { mark: Math.round(m.top), under: getComputedStyle(top).position === 'sticky' ? Math.round(top.getBoundingClientRect().bottom) : 0 };
  });
  t.ok('والإيصال يبدأ تحت الترويسة لا خلفها', d.mark >= d.under, JSON.stringify(d));
});

/* وعلى الواسعة هي عمودٌ جانبيّ كما كانت */
flow('summary-wide', { w: 1280, h: 800, touch: false }, async (t) => {
  await toTime(t);
  const s = await t.page.evaluate(() => ({ bar: document.querySelector('#voCard').classList.contains('is-bar'), btn: document.querySelector('#voBar').offsetHeight, list: document.querySelector('#voHeard').offsetHeight }));
  t.ok('بطاقةٌ كاملة بلا سطر', !s.bar && s.btn === 0 && s.list > 0, JSON.stringify(s));
});

/* **على الواسعة**: الحديثُ من الأسفل والبطاقةُ بجانبه، ومن كتب بلا نقرٍ وصل
   حرفُه، والشاشةُ الكبيرة تُكبَّر */
for (const [w, h] of [[1280, 600], [1280, 800], [1366, 768], [1920, 1080]]) flow(`desk-${w}x${h}`, { w, h, touch: false }, async (t) => {
  const look = () => t.page.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const last = [...document.querySelectorAll('#voChat > *')].filter((e) => e.getBoundingClientRect().height).pop().getBoundingClientRect();
    const send = r('#voSubmit');
    return { composer: r('#voComposer').top, head: r('.vo-top').bottom, last: last.bottom, card: r('#voCard').bottom,
      cardTop: r('#voCard').top, send: send.height ? send.bottom : null,
      rec: r('#voRec').height ? r('#voRec').bottom : null, sendTop: send.top,
      field: r('#voForm').height, mic: r('#voMic').height,
      hidden: document.querySelector('#voPanel').scrollHeight - document.querySelector('#voPanel').clientHeight,
      dot: (() => { const li = document.querySelector('.vo-card__list li.is-stop'); return li && Math.round(r('#voPanel').right - li.getBoundingClientRect().right + parseFloat(getComputedStyle(li, '::before').insetInlineStart)); })(), font: parseFloat(getComputedStyle(document.documentElement).fontSize),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  await t.ask.waitFor(); await sleep(700);
  await t.pick('توصيل'); await t.asks('من أين'); await sleep(700);
  /* حرفٌ عربيّ بضغطةٍ كاملة كما تفعل لوحتُه: `keyboard.type` يُدرجه بلا `keydown` */
  const cdp = await t.page.context().newCDPSession(t.page);
  for (const key of 'من') {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
  }
  t.ok('من كتب بلا نقرٍ وصل حرفُه', (await t.page.inputValue(BOX)) === 'من', await t.page.inputValue(BOX));
  await t.page.keyboard.type(' السالمية'); await t.page.keyboard.press('Enter'); await t.asks('إلى أين'); await sleep(1200);
  const a = await look();
  t.ok('السؤالُ قريبٌ من مساحة الكتابة', a.composer - a.last < 40 && a.composer - a.last >= 0, JSON.stringify(a));
  t.ok('والبطاقةُ بمحاذاته', Math.abs(a.card - a.last) < 24, JSON.stringify(a));
  await t.say('الجابرية'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.ready(); await sleep(1500);
  const b = await look();
  t.ok('والبطاقةُ كلُّها بين الترويسة والملتقط وزرُّها فيها', b.cardTop >= b.head - 1 && b.card <= b.composer + 1 && b.send <= b.card + 1, JSON.stringify(b));
  if (h >= 768) t.ok('وتتّسع كلُّها بلا تمرير', b.hidden <= 1, JSON.stringify(b));
  t.ok('ونقطتا الرحلة لا تُقصّان', b.dot >= 0, JSON.stringify(b));
  t.ok('وزرُّ الإرسال لا يغطّي التسجيل', b.rec !== null && b.rec <= b.sendTop + 1, JSON.stringify(b));
  t.ok('والميكروفونُ بطول مساحة الكتابة', Math.abs(b.mic - b.field) <= 3, JSON.stringify(b));
  t.ok('وحجمُ الخطّ بحجم الشاشة', b.font === (w >= 1800 ? 20 : 16) && b.wide <= 0, JSON.stringify(b));
  await send(t); await t.page.locator('#voStage').waitFor(); await sleep(1500);
  const d = await t.page.evaluate(() => ({ top: document.querySelector('#voDone').getBoundingClientRect().top, bottom: document.querySelector('#voDone').getBoundingClientRect().bottom, head: document.querySelector('.vo-top').getBoundingClientRect().bottom, composer: document.querySelector('#voComposer').getBoundingClientRect().top }));
  if (h >= 768) t.ok('والإيصالُ كلُّه يُرى', d.top >= d.head - 1 && d.bottom <= d.composer + 1, JSON.stringify(d));
});

/* ---- الأماكن ---- */

flow('similar-areas', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين');
  await t.pick('الجهراء'); await t.pick('السالمي'); await car(t); await t.asks('متى');
  const c = await t.card();
  t.ok('السالمية ← السالمي بلا سؤال', c['الاستلام'] === 'السالمية' && c['التسليم'] === 'السالمي', JSON.stringify(c));
  t.ok('وفقاعته باسمها وحده', (await t.chat()).includes('التسليم في السالمي\n'), await t.chat());
  t.ok('ولا إقرار مكرّر', !(await t.chat()).includes('تمام'), await t.chat());
});

flow('one-sentence', async (t) => {
  await t.say('أبغى توصيل من حولي إلى السالمية الساعة ٥ العصر اسمي نورة ورقمي ٩٩٠٠٠٠٠٠'); await t.ready();
  const c = await t.card();
  t.ok('كلّه من جملةٍ واحدة', c['الوقت'] === 'الساعة ٥ العصر' && c['الاسم'] === 'نورة', JSON.stringify(c));
  t.ok('والخدمة تُختار من البطاقة', c['الخدمة'] === 'لم تُختر' && (await t.page.innerText('[data-edit="service"]')) === 'اختيار');
  t.ok('لا أزرار معلّقة', await count(t, '.vo-choice') === 0);
  await sleep(500);
  const visible = await t.page.evaluate(() => {
    const r = document.getElementById('voSubmit').getBoundingClientRect();
    return r.top >= 0 && r.bottom <= document.getElementById('voComposer').getBoundingClientRect().top;
  });
  t.ok('زرّ الإرسال ظاهر فوق الملتقط', visible);
});

flow('typing-filters-areas', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  const opts = () => t.page.locator('.vo-choice').allInnerTexts();
  const type = async (x) => { await t.page.fill('#voInput', ''); await t.page.type('#voInput', x); };
  await type('جاب'); t.ok('«جاب» تجد الجابرية', (await opts()).includes('الجابرية'), await opts());
  await type('الاحمدي'); t.ok('بلا همزة', (await opts()).some((x) => x.includes('أحمدي')), await opts());
  await type('السالميه'); t.ok('بهاءٍ بدل التاء', (await opts())[0] === 'السالمية', await opts());
  await type('كم السعر'); t.ok('ما لا يطابق يُبقي المحافظات', (await opts()).length === 6, await opts());
  await type('جاب'); await t.page.fill('#voInput', ''); t.ok('والمسح يعيدها', (await opts()).length === 6, await opts());
  await type('جاب'); await t.pick('الجابرية'); await t.asks('إلى أين');
  t.ok('والمساحة فرغت بعد الاختيار', (await t.page.inputValue('#voInput')) === '');
  t.ok('والاختيار وقع', (await t.card())['الاستلام'] === 'الجابرية');
});

flow('areas-unavailable', { setup: (p) => p.route('**/api/public/areas', (r) => r.fulfill({ status: 404, body: '{}' })) }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين نستلم');
  t.ok('يُسأل نصًّا', await count(t, '.vo-choice') === 0);
  await t.say('السالمية'); await t.asks('إلى أين'); await t.say('الجابرية'); await car(t); await t.asks('متى');
  t.ok('والوقت بأزراره', await count(t, '.vo-choice') === 4);
});

flow('areas-slow', { setup: (p) => p.route('**/api/public/areas', async (r) => { await sleep(1500); await r.fallback(); }) }, async (t) => {
  await t.pick('توصيل');
  await t.page.waitForSelector('.vo-msg--waiting', { timeout: 1000 }).catch(() => {});
  t.ok('نقاط انتظار', await count(t, '.vo-msg--waiting') === 1);
  await t.asks('من أين');
  t.ok('ثم أزرار', await count(t, '.vo-choice') === 6);
  t.ok('وذهبت النقاط', await count(t, '.vo-msg--waiting') === 0);
});

/* ---- «هل تقصد؟» ---- */

flow('suggestion-other-area', async (t) => {
  await t.say('ابغى توصيل من السالمي'); await t.page.waitForSelector('.vo-choice small');
  const o = (await t.page.locator('.vo-choice').allInnerTexts()).join('|');
  t.ok('المحافظة تحت الاسم', /السالمية\s+حولي/.test(o) && /السالمي\s+الجهراء/.test(o), o);
  await t.pick('منطقة أخرى'); await t.asks('من أين'); await t.pick('العاصمة'); await t.page.waitForSelector('.vo-ask__back');
  await t.page.locator('.vo-choice').first().click(); await t.asks('إلى أين');
  const c = await t.card();
  t.ok('ومنطقةٌ أخرى تملأ الاستلام وحده', !!c['الاستلام'] && !/السالمي/.test(JSON.stringify(c)), JSON.stringify(c));
});

flow('suggestion-pick', async (t) => {
  await t.say('ابغى توصيل من السالمي'); await t.page.waitForSelector('.vo-choice small');
  await t.page.locator('.vo-choice', { hasText: 'الجهراء' }).click(); await t.asks('إلى أين');
  t.ok('السالمي في الجهراء', (await t.card())['الاستلام'] === 'السالمي', JSON.stringify(await t.card()));
});

flow('suggestion-fails', async (t) => {
  await t.say('ابغى توصيل من السالمي'); await t.page.waitForSelector('.vo-choice small');
  const n = await count(t, '.vo-choice');
  t.ok('خياران ومنطقة أخرى', n === 3, n);
  await cut(t.page); await t.page.locator('.vo-choice', { hasText: 'السالمي' }).last().click(); await t.asks('أعد المحاولة');
  await mend(t.page); await t.page.locator('.vo-choice--inline').last().click(); await t.asks('إلى أين');
  t.ok('والإعادة تملأ الحقل', /^السالمي/.test((await t.card())['الاستلام']), JSON.stringify(await t.card()));
});

flow('message-during-suggestion', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.say('من حوالي'); await t.asks('هل تقصد');
  await slow(t.page, 800);
  await t.page.locator('.vo-ask .vo-choice').first().click(); await t.say('إلى الجابرية'); await t.idle();
  t.ok('ما كُتب أثناء «أقصد» يُقرأ', (await t.card())['التسليم'] === 'الجابرية', JSON.stringify(await t.card()));
});

/* ---- البطاقات ---- */

flow('address-lines', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await t.say('من السالمية قطعة ٤ شارع ١٢ منزل ٨'); await t.asks('إلى أين');
  t.ok('العنوان بلفظه في البطاقة', (await quotes(t)).join() === 'من السالمية قطعة ٤ شارع ١٢ منزل ٨', JSON.stringify(await quotes(t)));
  await t.edit('pickup_area'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('بيان'); await t.asks('إلى أين');
  t.ok('ومن بدّل المنطقة ذهب عنوانها', (await quotes(t)).length === 0 && (await t.card())['الاستلام'] === 'بيان', JSON.stringify([await quotes(t), await t.card()]));
  await t.say('التسليم: الجابرية قطعة ٧ شارع ١٠١ منزل ٥'); await car(t); await t.asks('متى');
  t.ok('والمعنون في سطر مكانه', (await t.card())['التسليم'] === 'الجابرية، قطعة ٧، شارع ١٠١ منزل ٥', JSON.stringify(await t.card()));
  t.ok('ولا يُكرَّر', (await quotes(t)).length === 0 && !(await t.card())['شارع التسليم'], JSON.stringify([await quotes(t), await t.card()]));
});

flow('remarks', async (t) => {
  await full(t);
  t.ok('الهاتف مجموعتان', (await t.card())['الهاتف'] === '٩٩٠٠ ٠٠٠٠', JSON.stringify(await t.card()));
  t.ok('التلميح قبل أيّ تنبيه', (await t.page.innerText('#voNote')).includes('بحروفه'));
  await t.say('اتصل قبل ما توصل'); await t.asks('أضفته إلى طلبك');
  t.ok('التنبيه في البطاقة', (await quotes(t)).includes('اتصل قبل ما توصل'), JSON.stringify(await quotes(t)));
  await t.say('كم سعر التوصيل؟'); await t.asks('طلبك جاهز للإرسال');
  t.ok('والسؤال لا يُضاف', (await quotes(t)).length === 1 && !(await t.last()).includes('أضفته'), JSON.stringify(await quotes(t)));
  await t.edit('time'); await t.asks('متى'); await t.pick('الآن'); await t.asks('طلبك جاهز');
  t.ok('والاختيار نفسه لا يُقال إنّه أُضيف', !(await t.last()).includes('أضفته'), await t.last());
  await t.say('<b>شارع</b> ٥ منزل ٣'); await t.idle();
  t.ok('ولا يُنفَّذ وسمٌ كتبه', await count(t, '.vo-card__note b') === 0);
  await send(t);
  t.ok('ويصل المكتب', t.sent[0].transcript.includes('اتصل قبل ما توصل'));
});

flow('answer-and-complaint', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.say('كم سعر التوصيل؟'); await t.page.waitForSelector('.vo-nothelp');
  const b = await t.page.$$eval('.vo-msg__foot > *', (x) => x.map((e) => {
    const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)];
  }));
  t.ok('الفعلان في سطرٍ واحد وبهدفٍ كامل', b.length === 2 && b[0][0] === b[1][0] && b.every((x) => x[1] >= 44), JSON.stringify(b));
  const foot = (text) => t.page.waitForFunction((x) => document.querySelector('.vo-msg__foot').innerText.includes(x), text);
  await t.page.route('**/faq/feedback', (r) => r.abort()); await t.page.click('.vo-nothelp'); await foot('لم تصل');
  await t.page.unroute('**/faq/feedback'); await t.page.click('.vo-nothelp'); await foot('وصلت');
  t.ok('وواتساب مرّةً واحدة', await count(t, '.vo-msg__foot a') === 1);
});

flow('receipt', { setup: (p, ctx) => ctx.grantPermissions(['clipboard-read', 'clipboard-write']) }, async (t) => {
  await full(t); await send(t);
  const code = await t.page.innerText('#voCode');
  const txt = (await t.page.innerText('#voDone')).replace(/[\u2066\u2069]/g, '').replace(/\u00A0/g, ' ');
  t.ok('الرقم الذي سيُتّصل به', txt.includes('٩٩٠٠ ٠٠٠٠'), txt);
  t.ok('والمكانان والوقت', txt.includes('السالمية، قطعة ٤') && txt.includes('الجابرية') && txt.includes('الآن'), txt);
  await t.page.click('#voCopy'); await t.page.waitForFunction(() => document.getElementById('voCopy').innerText === 'نُسخ');
  t.ok('النسخ يقع فعلًا', await t.page.evaluate(() => navigator.clipboard.readText()) === code);
  const href = await t.page.getAttribute('#voDone a.vo-choice', 'href');
  t.ok('واتساب يحمل الرمز', decodeURIComponent(href).endsWith(code) && href.startsWith('https://wa.me/96550599904'), href);
  await t.page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('x')); });
  await t.page.click('#voCopy'); await sleep(200);
  t.ok('ومن مُنع نسخُه حُدّد له', await t.page.evaluate(() => getSelection().toString()) === code
    && (await t.page.innerText('#voCopy')).includes('التحديد'));
});

/* ---- موقع الزبون ---- */

const HOME = { latitude: 29.3339, longitude: 48.0782, accuracy: 20 };
const standAt = (where) => async (p, ctx) => {
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation(where);
};
const here = (t) => t.page.locator('.vo-here__btn').last();
const hereNote = (t) => t.page.locator('.vo-here__note').last().innerText();
const attached = (t) => t.page.waitForFunction(() => [...document.querySelectorAll('.vo-here__btn')]
  .some((b) => b.innerText.includes('موقعك مرفق')));
/** البطاقة تحمل المنطقة التي ضُغطت: الضغطة تمضي بعد لحظة */
const pickedUp = (t, area) => t.page.waitForFunction((a) => document.querySelector('.vo-card__list li .vo-card__value')
  ?.innerText === a, area);
const rest = async (t) => {
  await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('رقمي ٩٩٠٠٠٠٠٠'); await t.ready();
};

for (const [w, h] of [[390, 844], [320, 568]]) flow(`here-pickup-${w}`, { w, h, setup: standAt(HOME) }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  t.ok('الزرّ تحت المحافظات', (await here(t).innerText()).includes('أرسل موقعي الحالي'));
  t.ok('ولا يُحسب بين الخيارات', await count(t, '.vo-choice') === 6);
  await sleep(600);
  const tall = await here(t).evaluate((b) => b.offsetHeight);
  t.ok('هدفُ لمسٍ كامل', tall >= 44, tall);
  await here(t).click(); await attached(t);
  t.ok('ويُقال إنّه أُرفق ويُطلب ما بقي', await hereNote(t) === 'أُرفق موقعك. اختر المنطقة.', await hereNote(t));
  await t.pick('حولي');
  t.ok('ويبقى مرفقًا بين المناطق', (await here(t).innerText()).includes('موقعك مرفق'));
  await t.pick('السالمية'); await t.asks('إلى أين');
  t.ok('ولا يُحسب على التسليم', (await here(t).innerText()).includes('أرسل موقعي الحالي'));
  await t.say('الجابرية'); await rest(t);
  t.ok('وسطرُه في البطاقة', (await t.card())['موقعك'] === 'مرفق مع الاستلام', JSON.stringify(await t.card()));
  await send(t);
  t.ok('يُرسل مع الاستلام وحده', t.sent[0].pickup_pin === '29.3339,48.0782' && !t.sent[0].dropoff_pin, JSON.stringify(t.sent[0]));
  t.ok('والإيصال يقوله', (await t.page.innerText('#voDone')).includes('وصل مع الطلب'));
  const order = await orderByCode(await t.page.innerText('#voCode'));
  t.ok('ويصل المكتبَ دبّوسًا', order.pickup_lat === 29.3339 && order.pickup_lng === 48.0782, `${order.pickup_lat},${order.pickup_lng}`);
  await t.page.click('#voAgain'); await t.pick('توصيل'); await t.asks('من أين');
  t.ok('وطلبٌ جديد يبدأ بلا موقع', (await here(t).innerText()).includes('أرسل موقعي الحالي'));
});

/* من كتب طلبه جملةً لم يُسأل عن مكان، فالبابُ في البطاقة */
flow('here-typed', { setup: standAt(HOME) }, async (t) => {
  await t.say('أبغى توصيل من حولي إلى السالمية الساعة ٥ العصر اسمي نورة ورقمي ٩٩٠٠٠٠٠٠'); await t.ready();
  t.ok('اختياريّ', (await t.card())['موقعك'] === 'اختياري', JSON.stringify(await t.card()));
  await t.edit('pin'); await t.asks('أين أنت الآن');
  await t.pick('مكان التسليم');
  await t.page.waitForSelector('[data-edit="pin"][aria-label="إزالة موقعك"]');
  t.ok('مع التسليم', (await t.card())['موقعك'] === 'مرفق مع التسليم', JSON.stringify(await t.card()));
  t.ok('ويُقال في الحديث', (await t.chat()).includes('أُرفق موقعك مع التسليم.'), await t.chat());
  await t.edit('pin');
  t.ok('وبضغطةٍ يُزال', (await t.card())['موقعك'] === 'اختياري');
  await t.edit('pin'); await t.asks('أين أنت الآن'); await t.pick('مكان التسليم');
  await t.page.waitForSelector('[data-edit="pin"][aria-label="إزالة موقعك"]');
  await send(t);
  t.ok('يُرسل مع التسليم', t.sent[0].dropoff_pin === '29.3339,48.0782' && !t.sent[0].pickup_pin, JSON.stringify(t.sent[0]));
});

flow('here-area-changed', { setup: standAt(HOME) }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await here(t).click(); await attached(t);
  await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين'); await t.say('الجابرية'); await rest(t);
  /* أعاد السؤالَ وأرسل موقعه من جديد ثمّ اختار غيرها: هو موقع المختارة */
  await t.edit('pickup_area'); await t.asks('من أين');
  await here(t).click(); await t.page.waitForFunction(() => document.querySelector('.vo-here__btn').innerText.includes('أرسل'));
  await here(t).click(); await attached(t);
  await t.pick('حولي'); await t.pick('بيان'); await pickedUp(t, 'بيان'); await t.idle();
  t.ok('يبقى مع ما اختاره بعده', (await t.card())['موقعك'] === 'مرفق مع الاستلام', JSON.stringify(await t.card()));
  /* وبدّل المنطقة ولم يمسّ الزرّ: لا يُرسل موقعُ غيرها */
  await t.edit('pickup_area'); await t.asks('من أين'); await t.pick('حولي'); await t.pick('السالمية');
  await pickedUp(t, 'السالمية'); await t.idle();
  t.ok('ويُزال إن بُدّلت المنطقة', (await t.card())['موقعك'] === 'اختياري', JSON.stringify(await t.card()));
  t.ok('ويُقال لماذا', (await t.chat()).includes('تغيّرت المنطقة فأزلت موقعك المرفق.'), await t.chat());
});

for (const [name, setup, why] of [
  ['denied', (p) => p.addInitScript(() => { navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({ code: 1 }), 50); }), 'لم تسمح بمشاركة الموقع.'],
  ['failed', (p) => p.addInitScript(() => { navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({ code: 3 }), 50); }), 'تعذّر تحديد موقعك.'],
  ['outside', standAt({ latitude: 51.5, longitude: -0.12, accuracy: 20 }), 'موقعك خارج الكويت.'],
  ['vague', standAt({ ...HOME, accuracy: 5000 }), 'موقع جهازك غير دقيق.'],
]) flow(`here-${name}`, { setup }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await here(t).click();
  await t.page.waitForFunction((y) => document.querySelector('.vo-here__note').innerText.includes(y), why);
  t.ok('السبب وما يُفعل', await hereNote(t) === `${why} اختر المنطقة.`, await hereNote(t));
  t.ok('والزرّ يُعاد', await here(t).isEnabled());
  await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين'); await t.say('الجابرية'); await rest(t);
  await send(t);
  t.ok('والطلب يصل بلا موقع', !t.sent[0].pickup_pin && !t.sent[0].dropoff_pin, JSON.stringify(t.sent[0]));
});

/* يردّ الجهاز بعد أن مضى الزبون: يُقال في الحديث ولا يضيع */
flow('here-slow', { setup: (p) => p.addInitScript(() => {
  navigator.geolocation.getCurrentPosition = (ok) => { window.__fix = () => ok({ coords: { latitude: 29.3339, longitude: 48.0782, accuracy: 20 } }); };
}) }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await here(t).click();
  t.ok('ينتظر ولا يُضغط مرّتين', (await here(t).innerText()).includes('نحدّد موقعك') && await here(t).isDisabled());
  await t.pick('حولي'); await t.pick('السالمية'); await t.asks('إلى أين');
  await t.page.evaluate(() => window.__fix());
  await t.page.waitForFunction(() => document.getElementById('voChat').innerText.includes('أُرفق موقعك مع الاستلام.'));
  t.ok('وزرُّ التسليم يعود جاهزًا', await here(t).isEnabled() && (await here(t).innerText()).includes('أرسل'));
  await t.say('الجابرية'); await rest(t);
  t.ok('ومع الاستلام', (await t.card())['موقعك'] === 'مرفق مع الاستلام', JSON.stringify(await t.card()));
});

/* ---- بعد الإرسال ---- */

/** يعدّ أسئلةَ الصفحة عن حالة الطلب */
const statusAsks = (t) => {
  const seen = { n: 0 };
  t.page.on('request', (r) => { if (r.url().endsWith('/order/status')) seen.n++; });
  return seen;
};
const stageShows = (t, text) =>
  t.page.waitForFunction((x) => document.querySelector('#voStage b')?.innerText === x, text);

flow('receipt-status', { clock: true }, async (t) => {
  const asked = statusAsks(t);
  await full(t); await send(t);
  const line = () => t.page.innerText('#voStage b');
  t.ok('يبدأ بانتظار التأكيد', await line() === 'بانتظار تأكيد المكتب', await line());
  const { id } = await orderByCode(await t.page.innerText('#voCode'));
  const move = (status) => office('PATCH', `/api/orders/${id}/status`, { status });

  await office('POST', `/api/orders/${id}/assign`, { agent_id: desk.captain });
  await t.page.clock.fastForward(15_000); await stageShows(t, 'عُيّن كابتن لطلبك');
  t.ok('و«سيتّصل بك» باقية', await t.page.locator('#voCall').isVisible());

  /* صفحةٌ مخفيّة لا تسأل، وحين يعود تسأل فورًا */
  await t.page.evaluate(() => {
    window.__away = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__away });
  });
  await move('on_the_way');
  const before = asked.n;
  await t.page.clock.fastForward(60_000); await sleep(300);
  t.ok('لا تسأل وهي مخفيّة', asked.n === before, asked.n - before);
  await t.page.evaluate(() => { window.__away = false; document.dispatchEvent(new Event('visibilitychange')); });
  await stageShows(t, 'طلبك مع الكابتن في الطريق');
  t.ok('و«سيتّصل بك» تذهب وقد تحرّك الكابتن', await t.page.locator('#voCall').isHidden());

  /* انقطاعٌ لا يمسح ما عُرف ولا يوقف السؤال */
  await t.page.route('**/order/status', (r) => r.abort());
  await t.page.clock.fastForward(15_000); await sleep(300);
  t.ok('الانقطاع يُبقي آخر حالة', await line() === 'طلبك مع الكابتن في الطريق', await line());
  await t.page.unroute('**/order/status');

  await move('delivered');
  await t.page.clock.fastForward(15_000); await stageShows(t, 'سُلّم طلبك');
  t.ok('وسطرُ «تتحدّث وحدها» يذهب', await t.page.locator('#voStage span').isHidden());
  const after = asked.n;
  await t.page.clock.fastForward(120_000); await sleep(300);
  t.ok('ولا سؤال بعد التسليم', asked.n === after, asked.n - after);
});

flow('receipt-old-panel', { clock: true, setup: (p) => p.route('**/api/public/order', async (r) => {
  const res = await r.fetch();
  const body = await res.json();
  delete body.order.track;
  await r.fulfill({ response: res, json: body });
}) }, async (t) => {
  const asked = statusAsks(t);
  await full(t); await send(t);
  await t.page.clock.fastForward(60_000); await sleep(300);
  t.ok('بلا رمزٍ: الإيصال كما كان ولا سؤال', await count(t, '#voStage') === 0 && asked.n === 0, asked.n);
});

/* من أغلق الصفحة يجد حالة طلبه حين يعود — إلى أن ينتهي أو يُخفيها */
flow('receipt-remembered', { w: 390, h: 844 }, async (t) => {
  const { page } = t;
  const kept = () => page.evaluate(() => localStorage.getItem('mawsool-last-order'));
  const back = async () => { await page.reload(); await page.waitForSelector('.vo-choice'); await sleep(600); };
  const says = (x) => page.waitForFunction((y) => !document.getElementById('voKept')?.hidden
    && document.querySelector('#voKept b')?.innerText === y, x);

  await full(t); await send(t);
  t.ok('ويُقال له إنّه يجدها إن عاد', (await page.innerText('#voStage span')).includes('إن عدت'), await page.innerText('#voStage span'));
  const code = await page.innerText('#voCode');
  const { id } = await orderByCode(code);
  const saved = JSON.parse(await kept());
  t.ok('لا يُحفظ على الجهاز اسمٌ ولا رقم', Object.keys(saved).sort().join() === 'at,code,track', await kept());

  await office('POST', `/api/orders/${id}/assign`, { agent_id: desk.captain });
  await back(); await says('عُيّن كابتن لطلبك');
  t.ok('بعد العودة: رمزُه وحالتُه تحت «اطلب»', (await page.innerText('#voKept')).includes(code)
    && await page.isVisible('#voHero h1'), await page.innerText('#voHero'));
  const fits = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth <= innerWidth,
    x: document.querySelector('.vo-kept__x').offsetHeight,
    under: document.getElementById('voKept').getBoundingClientRect().bottom <= document.getElementById('voComposer').getBoundingClientRect().top }));
  t.ok('ولا يغطّيه الملتقط، وزرُّ إخفائه يُلمس', fits.wide && fits.x >= 44 && fits.under, JSON.stringify(fits));

  /* تتحدّث وهو ينظر */
  await office('PATCH', `/api/orders/${id}/status`, { status: 'accepted' });
  await office('PATCH', `/api/orders/${id}/status`, { status: 'picked_up' });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await says('طلبك مع الكابتن في الطريق');
  t.ok('وتتبدّل وهو ينظر بومضة', await page.locator('#voKept.is-new').count() === 1);

  /* ما انتهى يُقال مرّةً ثمّ يُنسى */
  await office('PATCH', `/api/orders/${id}/status`, { status: 'on_the_way' });
  await office('PATCH', `/api/orders/${id}/status`, { status: 'delivered' });
  await back(); await says('سُلّم طلبك');
  await page.waitForFunction(() => !localStorage.getItem('mawsool-last-order'));
  await back();
  t.ok('والمنتهي لا يعود في الزيارة التالية', await count(t, '#voKept') === 0);

  /* من أخفاها لا تعود، والأقدمُ من يومٍ لا يُسأل عنه */
  /* بساعةِ الصفحة: الفحصُ يثبّتها */
  const put = (age) => page.evaluate(([v, ms]) => localStorage.setItem('mawsool-last-order', JSON.stringify({ ...v, at: Date.now() - ms })), [saved, age]);
  await put(0); await back(); await page.click('.vo-kept__x');
  t.ok('«×» تُخفيها وتنساها', await count(t, '#voKept') === 0 && await kept() === null);
  const asked = statusAsks(t);
  await put(25 * 60 * 60_000); await back();
  t.ok('وبعد يومٍ تُنسى بلا سؤال', await count(t, '#voKept') === 0 && await kept() === null && asked.n === 0, asked.n);

  /* ومن بدأ طلبًا جديدًا تنطوي مع الافتتاح */
  await put(0); await back(); await page.waitForSelector('#voKept:not([hidden])');
  await t.pick('توصيل'); await t.asks('من أين');
  t.ok('وتنطوي حين يبدأ طلبًا', await page.isHidden('#voKept'));
});

flow('new-order-in-place', { clock: true }, async (t) => {
  const asked = statusAsks(t);
  await full(t);
  await t.say('اتصل قبل ما توصل'); await t.idle();
  await send(t);
  await t.page.evaluate(() => { window.__same = true; });
  await t.page.click('#voAgain'); await t.ask.waitFor();
  const now = await t.page.evaluate(() => ({
    same: window.__same === true,
    shown: ['voHero', 'voChat', 'voCard', 'voDone', 'voComposer'].filter((id) => !document.getElementById(id).hidden),
    bubbles: document.querySelectorAll('.vo-msg').length,
    input: document.getElementById('voInput').value + document.getElementById('voInput').placeholder,
  }));
  t.ok('بلا إعادة تحميل', now.same);
  t.ok('وتعود كما فُتحت', now.shown.join() === 'voHero,voChat,voComposer' && now.bubbles === 1 && !now.input, JSON.stringify(now));
  t.ok('وزرّا الخدمة', await count(t, '.vo-choice') === 2);
  const before = asked.n;
  await t.page.clock.fastForward(120_000); await sleep(300);
  t.ok('ولا يُسأل عن الطلب السابق', asked.n === before, asked.n - before);

  await full(t, 'أيّ وقت');
  t.ok('لا ملاحظةَ باقية من السابق', (await quotes(t)).length === 0, (await quotes(t)).join());
  t.ok('وزرّ الإرسال باسمه', (await t.page.innerText('#voSubmit')).trim() === 'أرسل الطلب إلى موصول', await t.page.innerText('#voSubmit'));
  await send(t);
  const second = t.sent[1]?.transcript || [];
  t.ok('والثاني لا يحمل حديث الأوّل', t.sent.length === 2 && !second.includes('اتصل قبل ما توصل')
    && second.filter((x) => x.startsWith('نوع الخدمة')).length === 1, second.join(' / '));
});

flow('new-order-keyboard', { w: 1280, h: 860, touch: false }, async (t) => {
  await full(t); await send(t);
  await t.page.focus('#voAgain'); await t.page.keyboard.press('Enter'); await t.ask.waitFor();
  t.ok('التركيز على أوّل خدمة', await t.page.evaluate(() => document.activeElement.classList.contains('vo-choice')));
});

/* ---- رسالة الزبون الصوتية ---- */

const recSays = (t, x) => t.page.waitForFunction((y) => document.getElementById('voRec').innerText.includes(y), x);
const record = async (t, ms = 1200) => {
  await t.page.click('#voRec'); await recSays(t, 'أوقف التسجيل'); await sleep(ms);
};
const sentLine = (t, x) => t.page.waitForFunction((y) => document.getElementById('voSent')?.innerText.includes(y), x);

flow('voice-note', { w: 390 }, async (t) => {
  await full(t);
  t.ok('زرُّ التسجيل على البطاقة المكتملة', await t.page.isVisible('#voRec') && await t.page.isHidden('#voDrop'));
  await record(t); await t.page.click('#voRec'); await recSays(t, 'اسمع رسالتك');
  t.ok('ومدّتها تُقال', /٠:٠[١-٣]/.test(await t.page.innerText('#voRec')), await t.page.innerText('#voRec'));
  t.ok('ولها حذف', await t.page.isVisible('#voDrop'));
  await t.page.click('#voRec'); await recSays(t, 'أوقف');
  await t.page.click('#voRec'); await recSays(t, 'اسمع رسالتك');
  await t.page.click('#voDrop'); await recSays(t, 'سجّل رسالة صوتية');
  await record(t); await t.page.click('#voRec'); await recSays(t, 'اسمع رسالتك');
  await send(t); await sentLine(t, 'وصلت المكتب');
  const code = (await t.page.innerText('#voCode')).trim();
  const { id } = await orderByCode(code);
  const seen = (await office('GET', `/api/orders/${id}`)).order;
  t.ok('والرسالة على الطلب', seen.customer_voice?.seconds >= 1, JSON.stringify(seen.customer_voice));

  /* ويسمعها المكتب من صفحة الطلب */
  const desk2 = await t.page.context().newPage();
  await desk2.goto(API); await enter(desk2, ADMIN.username);
  await desk2.goto(`${API}/#/orders/${id}`);
  const audio = desk2.locator(`audio[src="/api/orders/${id}/customer-voice"]`);
  await audio.waitFor();
  const heard = await audio.evaluate((a) => new Promise((ok) => {
    a.onloadedmetadata = () => ok('loaded'); a.onerror = () => ok(`error ${a.error?.code}`); a.load();
  }));
  t.ok('ويُفتح التسجيل في اللوحة', heard === 'loaded', heard);

  /* وتحديثُ الصفحة تحته لا يقطع ما يسمعه */
  await audio.evaluate((a) => { a.muted = true; a.loop = true; window.__playing = a; return a.play(); });
  await office('POST', `/api/orders/${id}/assign`, { agent_id: desk.captain });
  await desk2.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await desk2.waitForFunction(() => document.querySelector('#view .page-head').innerText.includes('مُسند'), null, { timeout: 20_000 });
  await sleep(300);
  const still = await audio.evaluate((a) => ({ same: a === window.__playing, paused: a.paused }));
  t.ok('ولا ينقطع حين تتحدّث الصفحة', still.same && !still.paused, JSON.stringify(still));
  await desk2.close();

  await t.page.click('#voAgain'); await t.ask.waitFor();
  await full(t);
  t.ok('وطلبٌ جديد يبدأ بلا تسجيل', (await t.page.innerText('#voRec')).trim() === 'سجّل رسالة صوتية' && await t.page.isHidden('#voDrop'));
});

flow('voice-one-minute', { w: 390 }, async (t) => {
  await full(t); await record(t, 300);
  await t.page.evaluate(() => { const real = performance.now.bind(performance); performance.now = () => real() + 61_000; });
  await recSays(t, 'اسمع رسالتك');
  t.ok('يتوقّف وحده عند الدقيقة', (await t.page.innerText('#voRec')).includes('١:٠٠'), await t.page.innerText('#voRec'));
});

flow('voice-send-while-recording', { w: 320, h: 568 }, async (t) => {
  await full(t); await record(t);
  await send(t); await sentLine(t, 'وصلت المكتب');
  const { id } = await orderByCode((await t.page.innerText('#voCode')).trim());
  t.ok('من أرسل وهو يسجّل وصل ما قاله', !!(await office('GET', `/api/orders/${id}`)).order.customer_voice);
});

flow('voice-kept-on-edit', { w: 390 }, async (t) => {
  await full(t); await record(t);
  await t.edit('pay'); await t.asks('كيف تدفع'); await t.pick('كاش'); await t.asks('جاهز');
  await t.page.click('#voRec'); await recSays(t, 'اسمع رسالتك');
  t.ok('والتغيير لا يقطع تسجيلًا ولا يمحوه', true);
});

flow('voice-upload-fails', { w: 390 }, async (t) => {
  await full(t); await record(t); await t.page.click('#voRec'); await recSays(t, 'اسمع رسالتك');
  await t.page.route('**/order/voice', (r) => r.abort());
  await send(t); await sentLine(t, 'لم تصل رسالتك');
  t.ok('والطلب وصل وإن لم يصل الصوت', !!(await orderByCode((await t.page.innerText('#voCode')).trim())));
  await t.page.unroute('**/order/voice');
  await t.page.click('#voSent button'); await sentLine(t, 'وصلت المكتب');
  t.ok('و«أعد إرسالها» توصلها', true);
});

flow('voice-denied', { w: 390, setup: (p) => p.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
}) }, async (t) => {
  await full(t); await t.page.click('#voRec');
  await t.page.waitForFunction(() => document.getElementById('voVoiceNote').innerText.includes('لم يُسمح بالميكروفون'));
  await send(t);
  t.ok('والطلب يُرسل بلا رسالة', await count(t, '#voSent') === 0);
});

flow('voice-unsupported', { w: 390, setup: (p) => p.addInitScript(() => { delete window.MediaRecorder; }) }, async (t) => {
  await full(t);
  t.ok('ومن لا يسجّل متصفّحُه لا يرى زرًّا', await t.page.isHidden('#voVoice'));
});

/* ---- لوحة المكتب ---- */

flow('office-suggest', { panel: true, alone: true, w: 390, h: 844 }, async (t) => {
  const { page } = t;
  await onDuty('flows-sug-near', 'كابتن قريب', { lat: 29.3326, lng: 48.0289, accuracy: 20 });
  await onDuty('flows-sug-dark', 'كابتن بلا موقع');
  const made = await webOrder('الجابرية');
  const { id } = await orderByCode(made.code);
  const listed = () => page.waitForSelector('#suggest .near__item');
  const item = (name) => page.locator('#suggest .near__item', { hasText: name });

  await enter(page, ADMIN.username);
  await page.goto(`${API}/#/orders/${id}`); await listed();
  const plain = await page.innerText('#suggest');
  t.ok('ولا يوسّع حقلُ الموقع الصفحة', await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    await page.evaluate(() => document.documentElement.scrollWidth));
  t.ok('بلا موقعٍ للزبون يُقترح الكباتن لا قائمةٌ فارغة', plain.includes('كابتن بلا موقع') && plain.includes('كابتن قريب') && !plain.includes('كم'), plain);
  t.ok('ولا يُنسب انعدامُ الموقع إلى من يشاركه', !plain.includes('بلا موقعٍ حيّ'), plain);
  await page.fill('#suggest .near__input', '29.3326, 48.0300');
  await page.click('#suggest .near__save');
  await page.waitForFunction(() => document.querySelector('#suggest .near__km'));
  const first = await page.locator('#suggest .near__item').first().innerText();
  t.ok('وبعد لصق موقعه يتقدّم الأقرب بمسافته', first.includes('كابتن قريب') && first.includes('كم'), first);
  t.ok('ولا يُسأل عن موقعه ثانيةً', await page.locator('#suggest .near__input').count() === 0);
  t.ok('ومن لا موقع له يبقى', await item('كابتن بلا موقع').count() === 1);
  const fits = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth <= innerWidth,
    tall: Math.min(...[...document.querySelectorAll('#suggest .near__go')].map((b) => b.offsetHeight)) }));
  t.ok('ولا تمريرَ أفقيّ، والزرّ يُلمس', fits.wide && fits.tall >= 44, JSON.stringify(fits));

  await item('كابتن قريب').locator('.near__go').click();
  await page.waitForFunction(() => !document.getElementById('suggest') && document.getElementById('view').innerText.includes('إسناد لمندوب'));
  const { order } = await office('GET', `/api/orders/${id}`);
  t.ok('وضغطةٌ تُسنِد', order.agent_name === 'كابتن قريب' && order.status === 'assigned', `${order.agent_name} ${order.status}`);

  /* ونافذة الإسناد (لإعادة التوزيع) تختار ولا تُسنِد */
  await page.click('[data-open="assign"]');
  const pick = page.locator('#nearBox .near__item', { hasText: 'كابتن بلا موقع' });
  await pick.locator('.near__go').click();
  const chosen = await page.evaluate(() => document.querySelector('#assignForm select').selectedOptions[0].textContent);
  t.ok('«اختيار» يملأ القائمة', chosen.includes('كابتن بلا موقع') && await pick.evaluate((li) => li.classList.contains('is-picked')), chosen);
  t.ok('ولا يُسنِد وحده', (await office('GET', `/api/orders/${id}`)).order.agent_name === 'كابتن قريب');
});

/* **الشاشة المفتوحة تتحدّث وحدها**: ما يفعله الكابتن يظهر عند المكتب، وما
   يُسنده المكتب يظهر عند الكابتن — بلا تنقّل، وبلا إفساد ما تحت يد صاحبه */
flow('office-live', { panel: true, alone: true, w: 390, h: 844 }, async (t) => {
  const { page } = t;
  const made = await webOrder('الجابرية');
  const { id } = await orderByCode(made.code);
  const head = () => page.innerText('#view .page-head');
  const headSays = (x, timeout = 20_000) => page.waitForFunction(
    (y) => document.querySelector('#view .page-head')?.innerText.includes(y), x, { timeout });
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const move = (status) => office('PATCH', `/api/orders/${id}/status`, { status });

  await enter(page, ADMIN.username);
  await page.goto(`${API}/#/orders/${id}`); await page.waitForSelector('#suggest .near__item, #suggest p');
  /* من يكتب لا يُرسم فوقه */
  await page.fill('#suggest .near__input', '29.33');
  await page.evaluate(() => { document.querySelector('#view .page-head').dataset.same = '1'; });
  await office('POST', `/api/orders/${id}/assign`, { agent_id: desk.captain });
  await comeBack(); await sleep(1500);
  t.ok('وهو يكتب لا يُرسم فوقه', await page.inputValue('#suggest .near__input') === '29.33'
    && await page.locator('#view .page-head[data-same]').count() === 1);
  await page.locator('#suggest .near__input').blur();
  await headSays('مُسند');                                  // بدورة المؤقّت وحدها
  t.ok('ثمّ يظهر الإسناد بلا تنقّل', (await page.innerText('#view')).includes('كابتن الفحص'));
  t.ok('ويُنبَّه بما تغيّر', (await page.locator('.toast').allInnerTexts()).join().includes(made.code)
    && await page.locator('#view .page-head.is-fresh').count() === 1);

  /* ما لم يتغيّر شيءٌ لا يُرسم، والتمرير في موضعه بعد التغيّر */
  await page.evaluate(() => { document.querySelector('#view .detail').dataset.same = '1'; window.scrollTo(0, 260); });
  await sleep(1600); await comeBack(); await sleep(800);
  t.ok('بلا تغيّرٍ لا يُعاد رسم', await page.locator('#view .detail[data-same]').count() === 1);
  const at = await page.evaluate(() => scrollY);
  await move('accepted'); await comeBack(); await headSays('قبِله');
  t.ok('والتحديث لا يقفز بالقارئ', Math.abs(await page.evaluate(() => scrollY) - at) < 4, `${at} → ${await page.evaluate(() => scrollY)}`);

  await page.goto(`${API}/#/orders`); await page.waitForSelector(`#ordersList [data-order="${id}"]`);
  await move('picked_up'); await comeBack();
  await page.waitForFunction((n) => document.querySelector(`#ordersList [data-order="${n}"].is-fresh`), id);
  t.ok('والقائمة تومض ما تغيّر', true);

  await page.goto(`${API}/#/`); await page.waitForSelector('#dashActive .order');
  await page.fill('#askText', 'سؤالٌ لم يُرسل');
  const other = await webOrder('بيان');
  await comeBack(); await page.waitForFunction((c) => document.getElementById('dashActive').innerText.includes(c), other.code);
  t.ok('والرئيسية تتحدّث وما كُتب باقٍ', await page.inputValue('#askText') === 'سؤالٌ لم يُرسل');

  /* الكابتن: طلبٌ يُسنَد إليه وهو على رئيسيته */
  await page.click('#logoutBtn'); await page.waitForSelector('#loginForm:visible');
  await enter(page, 'flows-captain'); await page.waitForSelector('#dashActive');
  const next = await orderByCode(other.code);
  await office('POST', `/api/orders/${next.id}/assign`, { agent_id: desk.captain });
  await comeBack();
  await page.waitForFunction((c) => document.getElementById('dashActive').innerText.includes(c), other.code);
  t.ok('والكابتن يرى ما أُسند إليه وهو ينظر', true);

  /* ومن حُوّل عنه طلبٌ وهو يقرؤه لا يبقى أمامه */
  await page.goto(`${API}/#/orders/${next.id}`); await headSays(other.code);
  await onDuty('flows-live-two', 'كابتن ثانٍ');
  const two = (await office('GET', '/api/agents')).agents.find((a) => a.username === 'flows-live-two');
  await office('POST', `/api/orders/${next.id}/assign`, { agent_id: two.id });
  await comeBack();
  await page.waitForFunction(() => location.hash === '#/orders', null, { timeout: 20_000 });
  t.ok('وما سُحب منه يخرج منه', (await page.locator('.toast').allInnerTexts()).join().includes('لم يعد متاحًا'));
});

flow('live-map', { panel: true, alone: true, w: 1280, h: 860, touch: false }, async (t) => {
  const { page } = t;
  await onDuty('flows-map-one', 'كابتن الخريطة', { lat: 29.33, lng: 48.02, accuracy: 15 });
  let cookie = '';
  const as = async (path, body) => {
    const res = await fetch(API + path, { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.8.8', cookie } });
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] || cookie;
    return res.status;
  };
  await as('/api/auth/login', { username: 'flows-map-one', password: ADMIN.password });
  await enter(page, ADMIN.username);
  await page.goto(`${API}/#/live`); await page.waitForSelector('#liveBoard .pin', { state: 'attached' });   // النقطة بلا عرض
  const pin = page.locator('#liveBoard .pin[aria-label^="كابتن الخريطة"]');
  const where = () => pin.evaluate((p) => `${p.style.insetInlineStart} ${p.style.top}`);
  const before = await where();
  await page.evaluate(() => { document.querySelector('#liveBoard .map').dataset.same = '1'; window.__same = true; });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await sleep(800);
  t.ok('لم يتحرّك أحد فلا يُعاد رسم اللوحة', await page.locator('#liveBoard .map[data-same]').count() === 1);
  await sleep(10_500);                                       // أكثر من حدّ الخادم بين نقطتين
  /* مسافةٌ يقطعها سائق: القفزةُ البعيدة يرفضها الخادم */
  await as('/api/me/location', { lat: 29.3321, lng: 48.0216, accuracy: 15 });
  await page.waitForFunction((was) => {
    const p = document.querySelector('#liveBoard .pin[aria-label^="كابتن الخريطة"]');
    return p && `${p.style.insetInlineStart} ${p.style.top}` !== was;
  }, before, { timeout: 15_000 });
  t.ok('ومن تحرّك تحرّكت نقطته خلال ثوانٍ بلا تنقّل', await page.evaluate(() => window.__same === true));
});

flow('office-alert', { panel: true, alone: true, w: 1280, h: 860, touch: false, setup: (p) => p.addInitScript(() => {
  /* يُعدّ ما يُطلق من نغمات: لا سمّاعة في الفحص */
  window.__tones = 0;
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { window.__tones++; return make.call(this); };
}) }, async (t) => {
  const { page } = t;
  const signIn = (username) => enter(page, username);
  const tones = () => page.evaluate(() => window.__tones);
  const barSays = (x) => page.waitForFunction((y) => !document.getElementById('newBar').hidden
    && document.getElementById('newBarText').innerText.includes(y), x, { timeout: 20_000 });
  const listed = (code) => page.waitForFunction((c) => document.getElementById('view').innerText.includes(c), code);
  /* العودة إلى اللسان تسأل فورًا، فلا ينتظر الفحصُ الدورة */
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  const first = page.waitForResponse((r) => r.url().includes('/api/pulse'));
  await signIn(ADMIN.username); await first;
  await page.fill('#askText', 'سؤالٌ لم يُرسل');
  t.ok('لا تنبيه بما كان قبل الدخول', await page.locator('#newBar').isHidden() && await tones() === 0);

  /* الأولى تصل بدورة العامل وحدها */
  const one = await webOrder('الجابرية');
  await barSays(one.code); await listed(one.code);
  t.ok('الشريط يذكر المكانين', (await page.innerText('#newBarText')).includes('من حولي إلى الجابرية'), await page.innerText('#newBarText'));
  t.ok('ونغمتان', await tones() === 2, await tones());
  t.ok('والعنوان يعدّه', (await page.title()).startsWith('(١)'), await page.title());
  t.ok('وما كُتب في المربّع باقٍ', await page.inputValue('#askText') === 'سؤالٌ لم يُرسل');
  await page.click('#newBarClose');
  t.ok('«تمّ» تُغلقه', await page.locator('#newBar').isHidden() && !(await page.title()).startsWith('('));

  const two = await webOrder('السالمية'); await comeBack(); await barSays(two.code);
  await page.click('#newBarOpen');
  await page.waitForFunction(() => location.hash.startsWith('#/orders/'));
  await listed(two.code);
  t.ok('«عرض» تفتح الطلب وتُغلق الشريط', await page.locator('#newBar').isHidden());

  await page.goto(`${API}/#/orders`); await page.waitForSelector('#ordersList .order');
  await page.click('#soundBtn');                        // يوقف الصوت
  const quiet = await tones();
  const three = await webOrder('بيان'); await comeBack(); await barSays(three.code); await listed(three.code);
  t.ok('قائمةُ الطلبات تتحدّث مكانها', true);
  t.ok('ومن أوقف الصوت لا يُسمَع', await tones() === quiet, (await tones()) - quiet);
  t.ok('ويُحفظ اختياره', await page.evaluate(() => localStorage.getItem('mawsool-alert-sound')) === 'off');

  /* إلغاءُ الزبون يُنادى به كما يُنادى بالطلب الجديد */
  await page.click('#newBarClose');
  await office('POST', '/api/public/order/cancel', { code: three.code, track: three.track }, true);
  await comeBack(); await barSays(`ألغى الزبون ${three.code}`);
  t.ok('ويذكر الإلغاءَ برقمه', (await page.title()).startsWith('(١)'), await page.title());

  /* الكابتن لا يرى طلبات غيره: لا زرَّ ولا سؤال */
  await page.click('#logoutBtn'); await page.waitForSelector('#loginForm:visible');
  t.ok('الخروج يُغلق الشريط', await page.locator('#newBar').isHidden());
  let asks = 0;
  page.on('request', (r) => { if (r.url().includes('/api/pulse')) asks++; });
  await signIn('flows-captain'); await comeBack(); await sleep(500);
  t.ok('لا تنبيه للكابتن', asks === 0 && await page.locator('#soundBtn').isHidden(), asks);
});

/* ---- انقطاع الشبكة والإعادة ---- */

flow('offline-then-send', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي');
  await cut(t.page); await t.pick('بيان'); await t.asks('أعد المحاولة');
  t.ok('السبب بالعربية', (await t.last()).includes('تعذّر الوصول إلى موصول'), await t.last());
  await mend(t.page); await t.page.click('[data-retry]'); await t.asks('إلى أين');
  t.ok('والإعادة تنجح', (await t.card())['الاستلام'] === 'بيان');
  await t.say('الجابرية'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await t.say('٩٩٠٠٠٠٠٠'); await t.ready();
  await t.page.route('**/api/public/order', (r) => r.abort()); await t.page.click('#voSubmit'); await t.asks('لم يُرسل');
  t.ok('فشل الإرسال بالعربية', !/[A-Za-z]{4}/.test(await t.last()), await t.last());
  t.ok('والزرّ يعود', await t.page.isEnabled('#voSubmit') && (await t.page.innerText('#voSubmit')).includes('أرسل الطلب إلى موصول'));
  await t.page.unroute('**/api/public/order'); await send(t);
});

/* شبكةٌ عالقة: لا ردّ ولا خطأ. كانت النقاط تبقى حتى ييأس المتصفّح */
flow('stalled-parse', { clock: true }, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي');
  await t.page.route('**/order/parse', () => {});           // لا يُجاب أبدًا
  await t.pick('بيان'); await t.page.waitForSelector('.vo-msg--waiting');
  await t.page.clock.fastForward(15_000); await sleep(200);
  t.ok('قبل المهلة ينتظر', await count(t, '.vo-msg--waiting') === 1 && await count(t, '[data-retry]') === 0);
  await t.page.clock.fastForward(6_000); await t.asks('أعد المحاولة');
  const why = await t.last();
  t.ok('وبعدها يُقال السبب بالعربية', why.includes('تعذّر الوصول إلى موصول') && !/[A-Za-z]{4}/.test(why), why);
  await mend(t.page); await t.page.click('[data-retry]'); await t.asks('إلى أين');
  t.ok('والإعادة تنجح', (await t.card())['الاستلام'] === 'بيان', JSON.stringify(await t.card()));
});

/* يصل الطلب إلى اللوحة ويضيع ردّها: الإعادةُ تعطيه هو لا طلبًا ثانيًا */
flow('stalled-send', { clock: true }, async (t) => {
  await full(t);
  let reached = '';
  await t.page.route('**/api/public/order', async (r) => {
    const res = await r.fetch({ headers: { ...r.request().headers(), 'x-forwarded-for': '10.0.2.1' } });
    reached = (await res.json()).order.code;                // ولا يُسلَّم الردّ
  });
  await t.page.click('#voSubmit');
  for (let i = 0; i < 100 && !reached; i++) await sleep(50);
  t.ok('الزرّ معطَّل وهو ينتظر', reached && await t.page.isDisabled('#voSubmit'), reached);
  await t.page.clock.fastForward(21_000); await t.asks('لم يصل تأكيد طلبك');
  t.ok('ولا يُقال «لم يُرسل»', !(await t.chat()).includes('لم يُرسل'), await t.chat());
  t.ok('والزرّ يعود', await t.page.isEnabled('#voSubmit'));
  await t.page.unroute('**/api/public/order'); await send(t);
  const code = await t.page.innerText('#voCode');
  t.ok('والإعادة تعطي الطلب نفسه', code === reached, `${reached} ثمّ ${code}`);
  t.ok('بالمفتاح نفسه', t.sent[0]?.send_key?.length === 32 && t.sent[0].send_key === t.sent[1]?.send_key, JSON.stringify(t.sent.map((s) => s.send_key)));
  await t.page.click('#voAgain'); await full(t); await send(t);
  t.ok('وطلبٌ آخر بمفتاحٍ آخر ورمزٍ آخر', t.sent[2]?.send_key !== t.sent[1].send_key && await t.page.innerText('#voCode') !== reached);
});

flow('retry-tapped', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين'); await t.pick('حولي');
  await cut(t.page); await t.pick('بيان'); await t.asks('أعد المحاولة');
  t.ok('ما ضغطه لا يُوضع في المساحة', (await t.page.inputValue('#voInput')) === '', await t.page.inputValue('#voInput'));
  await t.page.click('[data-retry]'); await t.asks('أعد المحاولة'); await t.idle();
  t.ok('وسقوطٌ ثانٍ لا يكرّر', (await users(t)).length === 2 && await count(t, '[data-retry]') === 1, (await users(t)).join(' / '));
  await mend(t.page); await t.page.click('[data-retry]'); await t.asks('إلى أين');
  t.ok('رسالةٌ واحدة لا اثنتان', (await users(t)).length === 2 && await count(t, '[data-retry]') === 0, (await users(t)).join(' / '));
  t.ok('ولا إقرارَ بما ضغطه', !(await t.chat()).includes('تمام'), await t.chat());
  t.ok('والحقل امتلأ', (await t.card())['الاستلام'] === 'بيان', JSON.stringify(await t.card()));
});

flow('retry-typed', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await cut(t.page); await t.say('من السالمية'); await t.asks('أعد المحاولة');
  t.ok('ما كتبه يُردّ إلى المساحة', (await t.page.inputValue('#voInput')) === 'من السالمية');
  await mend(t.page); await t.page.press('#voInput', 'Enter'); await t.asks('إلى أين');
  t.ok('وإرسالُه بزرّ الإرسال لا يكرّر', (await users(t)).length === 2 && await count(t, '[data-retry]') === 0, (await users(t)).join(' / '));
});

flow('retry-then-new-message', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await cut(t.page); await t.say('من السالمية'); await t.asks('أعد المحاولة');
  await mend(t.page); await t.say('من حولي'); await t.asks('إلى أين'); await t.idle();
  t.ok('رسالةٌ أخرى تُكتب ويذهب زرّ القديمة', (await users(t)).length === 3 && await count(t, '[data-retry]') === 0
    && (await t.card())['الاستلام'] === 'حولي', (await users(t)).join(' / '));
});

flow('two-messages-offline', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await slow(t.page, 800, true); await t.say('من السالمية'); await t.say('إلى الجابرية'); await t.asks('أعد المحاولة'); await t.idle();
  t.ok('زرُّ إعادةٍ واحد', await count(t, '[data-retry]') === 1, await count(t, '[data-retry]'));
  await mend(t.page); await t.page.locator('[data-retry]').last().click(); await t.idle();
  const c = await t.card();
  t.ok('الرسالتان قُرئتا', c['الاستلام'] === 'السالمية' && c['التسليم'] === 'الجابرية', JSON.stringify(c));
  t.ok('بلا تكرار', (await users(t)).length === 3, (await users(t)).join(' / '));
});

flow('retry-keeps-draft', async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await slow(t.page, 1000, true); await t.say('من السالمية'); await t.page.fill('#voInput', 'إلى الجابرية'); await t.asks('أعد المحاولة');
  await mend(t.page); await t.page.click('[data-retry]'); await t.idle();
  t.ok('الرسالة الساقطة أُعيدت', (await t.card())['الاستلام'] === 'السالمية', JSON.stringify(await t.card()));
  t.ok('وما يُكتب باقٍ', (await t.page.inputValue('#voInput')) === 'إلى الجابرية', await t.page.inputValue('#voInput'));
});

/* ---- سؤال الرقم ---- */

const toName = async (t) => { await toTime(t); await t.pick('الآن'); await t.asks('اسمك'); };

flow('phone-keypad', async (t) => {
  await toName(t);
  let n = await box(t);
  t.ok('وعند الاسم حقلُه وحده', n.id === 'voName' && n.auto === 'name' && n.alone, JSON.stringify(n));
  await t.page.focus('#voName');
  await t.say('اسمي نورة'); await t.asks('هاتفك');
  let b = await box(t);
  t.ok('وعنده حقلُ هاتفٍ وحده', b.id === 'voTel' && b.type === 'tel' && b.auto === 'tel' && b.alone, JSON.stringify(b));
  t.ok('ولوحة المفاتيح لا تنطوي', b.focus, JSON.stringify(b));
  await cut(t.page); await t.say('+965 9900 1122'); await t.asks('أعد المحاولة'); await t.idle();
  b = await box(t);
  t.ok('وإن سقط الإرسال عاد الرقم إلى حقله', b.id === 'voTel' && b.value === '+965 9900 1122', JSON.stringify(b));
  await mend(t.page); await t.page.click('[data-retry]'); await t.ready();
  t.ok('الرقم المعبّأ بمفتاح الدولة يُقرأ', (await t.card())['الهاتف'] === '٩٩٠٠ ١١٢٢', JSON.stringify(await t.card()));
  t.ok('وفقاعتُه لا تنقلب مجموعاتُها', await t.page.evaluate(() => {
    const el = [...document.querySelectorAll('.vo-msg--user')].find((m) => m.textContent.includes('+965'));
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    const x = (i) => { const r = document.createRange(); r.setStart(text, i); r.setEnd(text, i + 1); return r.getBoundingClientRect().x; };
    return x(0) < x(text.length - 1);
  }));
  b = await box(t);
  t.ok('وبعده تعود المساحة فارغة', b.id === 'voInput' && b.value === '', JSON.stringify(b));
  await t.edit('customer_phone'); await t.asks('هاتفك');
  b = await box(t);
  t.ok('وتغييره من البطاقة يفتح لوحته', b.id === 'voTel' && b.focus, JSON.stringify(b));
});

flow('phone-keypad-mid-sentence', async (t) => {
  await toName(t);
  await slow(t.page, 800); await t.say('اسمي نورة'); await t.page.fill(BOX, 'وعندي سؤال'); await t.asks('هاتفك');
  const b = await box(t);
  t.ok('من يكتب لا تُبدَّل لوحتُه', b.id === 'voName' && b.value === 'وعندي سؤال', JSON.stringify(b));
});

/* بالإبهام: الضغط على «أرسل» كان يطوي لوحة المفاتيح */
flow('send-button-keeps-keyboard', async (t) => {
  const send = async (x) => { await t.page.fill(BOX, x); await t.page.tap('.vo-typebar__send'); };
  await t.pick('توصيل'); await t.asks('من أين');
  await t.page.tap('#voInput'); await send('من السالمية'); await t.asks('إلى أين');
  let b = await box(t);
  t.ok('بعد «أرسل» يبقى التركيز في المساحة', b.id === 'voInput' && b.focus, JSON.stringify(b));
  await send('الجابرية'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.page.tap('#voName'); await send('محمد عبدالله أحمد الصباح'); await t.asks('هاتفك');
  b = await box(t);
  t.ok('ومن الاسم إلى الرقم لا تنطوي', b.id === 'voTel' && b.focus, JSON.stringify(b));
  await send('99001122'); await t.asks('كيف تدفع');
  b = await box(t);
  t.ok('وعند سؤال الدفع المساحةُ والتركيز باقٍ', b.id === 'voInput' && b.focus, JSON.stringify(b));
  await t.ready();
  t.ok('والاسم الرباعيّ كاملٌ في الملخّص', (await t.card())['الاسم'] === 'محمد عبدالله أحمد الصباح', JSON.stringify(await t.card()));
  b = await box(t);
  t.ok('ولا تُفتح اللوحة بعد الضغطة الأخيرة', b.id === 'voInput' && !b.focus, JSON.stringify(b));
});

/* ---- تزاحم الرسائل ---- */

flow('messages-overlap', async (t) => {
  await slow(t.page, 700);
  await t.say('من السالمية'); await t.pick('توصيل طلبات'); await t.say('إلى الجابرية'); await car(t); await t.asks('متى');
  const c = await t.card();
  t.ok('لا يضيع شيء مع التداخل', c['الاستلام'] === 'السالمية' && c['التسليم'] === 'الجابرية' && c['الخدمة'] === 'توصيل طلبات', JSON.stringify(c));
  t.ok('سؤالٌ واحد مفتوح', await count(t, '.vo-ask') === 1);
});

flow('send-waits-for-reading', async (t) => {
  await full(t, 'أيّ وقت');
  await slow(t.page, 1500); await t.say('اتصل قبل ما توصل');
  t.ok('الزرّ معطَّل والرسالة تُقرأ', await t.page.locator('#voSubmit').isDisabled());
  await send(t); await sleep(500);
  t.ok('الرسالة الأخيرة وصلت مع الطلب', t.sent.length === 1 && t.sent[0].transcript.includes('اتصل قبل ما توصل'), JSON.stringify(t.sent[0]?.transcript));
  t.ok('ولا تظهر البطاقة تحت الإيصال', await t.page.locator('#voCard').isHidden());
});

flow('unsent-in-transcript', async (t) => {
  await full(t, 'أيّ وقت');
  await slow(t.page, 200, true); await t.say('اتصل قبل ما توصل'); await t.asks('أعد المحاولة'); await mend(t.page);
  await send(t);
  t.ok('ما لم يُقرأ يصل بلفظه', t.sent[0]?.transcript.includes('اتصل قبل ما توصل'), JSON.stringify(t.sent[0]?.transcript));
});

/* ---- الصوت ---- */

/* محاكاةُ التعرّف على الكلام: نتائجُ الجلسة تتراكم كما في المتصفّح */
const voice = {
  setup: (page) => page.addInitScript(() => {
    class Rec extends EventTarget {
      constructor() { super(); window.__rec = this; this.active = false; this.heard = []; }
      start() { if (this.active) throw new Error('InvalidStateError'); this.active = true; this.heard = []; }
      say(x) { if (!this.active) return; this.heard.push([{ transcript: x }]); this.fire('result', { results: this.heard }); }
      stop() { this.end(); }
      abort() { setTimeout(() => this.fire('error', { error: 'aborted' }), 10); this.end(); }
      end() { if (!this.active) return; this.active = false; setTimeout(() => this.fire('end'), 30); }
      fire(type, props = {}) { this.dispatchEvent(Object.assign(new Event(type), props)); }
    }
    window.SpeechRecognition = Rec;
  }),
};
const hear = (t, x) => t.page.evaluate((y) => window.__rec.say(y), x);
const micOpen = (t) => t.page.evaluate(() => window.__rec.active);

flow('dictation-at-phone', voice, async (t) => {
  await toName(t); await t.say('اسمي نورة'); await t.asks('هاتفك');
  await t.page.click('#voMic');
  t.ok('الإملاء يعيد المساحة ليُرى ما يُسمع', (await box(t)).id === 'voInput', JSON.stringify(await box(t)));
  await hear(t, '٩٩٠٠١١٢٢'); await t.page.click('#voMic'); await t.ready();
});

flow('dictation-then-send', voice, async (t) => {
  await t.pick('توصيل'); await t.asks('من أين');
  await t.page.click('#voMic'); await hear(t, 'من السالمية');
  await t.page.click('.vo-typebar__send'); await t.asks('إلى أين');
  await hear(t, ' إلى الجابرية');
  if (await micOpen(t)) await t.page.click('#voMic');
  await sleep(300); await t.idle();
  t.ok('ما أُرسل لا يُرسل ثانية', (await users(t)).filter((x) => x.includes('السالمية')).length === 1, (await users(t)).join(' / '));
  await t.page.click('#voMic'); await hear(t, 'إلى الجابرية'); await t.page.click('#voMic'); await car(t); await t.asks('متى');
  t.ok('والصوت يعمل بعدها', (await t.card())['التسليم'] === 'الجابرية', JSON.stringify(await t.card()));
});

flow('mic-closes-with-order', voice, async (t) => {
  await full(t, 'أيّ وقت');
  await t.page.click('#voMic'); await send(t); await sleep(300);
  t.ok('الميكروفون يُغلق مع الطلب', !(await micOpen(t)));
});

/* ---- لوحة المفاتيح والعرض ---- */

flow('keyboard-desktop', { w: 1280, h: 860, touch: false }, async (t) => {
  await t.ask.waitFor(); await t.page.locator('.vo-choice').first().focus(); await t.page.keyboard.press('Enter'); await t.asks('من أين');
  const act = () => t.page.evaluate(() => `${document.activeElement.className}:${document.activeElement.innerText}`);
  t.ok('التركيز ينتقل إلى السؤال التالي', (await act()).startsWith('vo-choice'), await act());
  await t.page.keyboard.press('Enter'); await t.page.waitForSelector('.vo-ask__back');
  t.ok('وإلى المناطق', (await act()).startsWith('vo-choice'), await act());
  await t.page.keyboard.press('Enter'); await t.asks('إلى أين');
  t.ok('وبعد ردّ الخادم', (await act()).startsWith('vo-choice'), await act());
  await t.page.keyboard.press('Enter'); await t.page.waitForSelector('.vo-ask__back');
  await t.page.keyboard.press('Enter'); await t.asks('أيّ سيارة');
  t.ok('وإلى زرَّي السيارة', (await act()).startsWith('vo-choice'), await act());
  await t.page.keyboard.press('Enter'); await t.asks('متى');
  await t.page.keyboard.press('Enter'); await t.asks('اسمك');
  t.ok('والاسم في حقله', await t.page.evaluate(() => document.activeElement.id === 'voName'), await act());
});

for (const [w, touch] of [[320, true], [360, true], [390, true], [1280, false]]) flow(`fits-${w}`, { w, touch }, async (t) => {
  const overflowing = () => t.page.$$eval('.vo-choice', (x) => x.filter((b) => {
    const r = document.createRange(); r.selectNodeContents(b);
    const a = r.getBoundingClientRect(), o = b.getBoundingClientRect();
    return a.width > o.width - 3 || a.height > o.height;
  }).map((b) => b.innerText));
  const bad = [];
  await t.ask.waitFor(); bad.push(...await overflowing());
  await t.pick('توصيل'); await t.asks('من أين'); bad.push(...await overflowing());
  const govs = await t.page.$$eval('.vo-choice', (x) => x.map((y) => y.innerText.replace(/\n/g, ' ')));
  for (const g of govs) { await t.pick(g); bad.push(...await overflowing()); await t.page.click('.vo-ask__back'); }
  t.ok(`لا اسم يفيض عن زرّه (${govs.length} محافظات)`, bad.length === 0, bad.join(' | '));
  const wrapped = await t.page.evaluate(() => {
    const i = document.getElementById('voInput'), h = i.clientHeight;
    return ['أو اكتب المنطقة', 'أو اكتب وقتًا آخر', 'أضف أيّ تنبيه', 'رقم هاتفك']
      .filter((p) => { i.placeholder = p; return i.scrollHeight > h + 1; });
  });
  t.ok('النصّ النائب في سطر', wrapped.length === 0, wrapped.join(' | '));
  await t.page.fill('#voInput', 'سالم');
  const height = await t.page.evaluate(() => {
    const quick = document.getElementById('voQuick');       // سطرُ الاتصال والإلغاء خارجَ القياس
    return document.getElementById('voComposer').offsetHeight - quick.offsetHeight
      - parseFloat(getComputedStyle(quick).marginTop) - parseFloat(getComputedStyle(quick).marginBottom);
  });
  t.ok('الملتقط لا يقفز بكلمة', height <= 76, height);
  const gap = await t.page.evaluate(() => Math.round(document.getElementById('voChat').getBoundingClientRect().width
    - document.querySelector('.vo-msg--ask').getBoundingClientRect().width));
  t.ok('فقاعة السؤال بعرض الحديث', gap === 0, gap);
});

/* الافتتاح على هاتفٍ قصير وأشرطةُ المتصفّح ظاهرة: كان الميكروفون تحت الطيّة كلّه */
for (const [w, h] of [[320, 568], [360, 560], [375, 548]]) flow(`first-screen-${w}x${h}`, { w, h }, async (t) => {
  await t.ask.waitFor(); await sleep(500);
  const low = await t.page.evaluate(() => ['.vo-choice', '#voInput', '#voMic']
    .filter((s) => document.querySelector(s).getBoundingClientRect().bottom > innerHeight));
  t.ok('الأزرار والمساحة والميكروفون على الشاشة الأولى', low.length === 0, low.join(' '));
});

/* **من الافتتاح إلى آخر الحديث لا يتحرّك الشريطان**: الترويسةُ أعلى الشاشة
   والملتقطُ أسفلها، والصفُّ نفسه بالارتفاع نفسه، وما بينهما وحده يمرّ */
for (const [w, h] of [[390, 844], [375, 548], [1280, 800], [740, 360]]) flow(`fixed-${w}x${h}`, { w, h, touch: w < 1000 }, async (t) => {
  await t.ask.waitFor(); await sleep(700);
  const frame = () => t.page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    return { head: Math.round(box('.vo-top').top), foot: Math.round(innerHeight - box('#voComposer').bottom),
      row: Math.round(box('.vo-composer__inner').height), mic: Math.round(Math.abs(box('#voMic').bottom - box('#voForm').bottom)),
      y: Math.round(scrollY) };
  });
  const first = await frame();
  t.ok('الافتتاح: الترويسة أعلى والملتقط أسفل', first.head === 0 && first.foot === 0 && first.y === 0, JSON.stringify(first));
  await t.page.evaluate(() => scrollTo(0, 99999)); await sleep(200);
  const down = await frame();
  t.ok('وبالتمرير لا يتحرّكان', down.head === 0 && down.foot === 0, JSON.stringify(down));
  await t.page.evaluate(() => scrollTo(0, 0));
  await t.pick('توصيل'); await t.asks('من أين'); await sleep(900);
  const talk = await frame();
  t.ok('وفي الحديث الصفُّ نفسه في مكانه', talk.head === 0 && talk.foot === 0 && talk.mic <= 4
    && first.mic <= 4 && talk.row === first.row, JSON.stringify({ first, talk }));
});

/* أندرويد يقصّر الصفحة للوحة المفاتيح (resizes-content): لا يضيق المربّع تحت يد من يكتب */
for (const [w, h, open] of [[390, 844, 500], [360, 560, 300]]) flow(`first-screen-keyboard-${w}x${h}`, { w, h }, async (t) => {
  await t.ask.waitFor(); await sleep(500);
  const width = () => t.page.evaluate(() => document.getElementById('voInput').clientWidth);
  await t.page.focus('#voInput'); await t.page.setViewportSize({ width: w, height: open }); await sleep(300);
  const full = await t.page.evaluate(() => document.querySelector('.vo-composer__inner').clientWidth);
  const typed = await width();
  t.ok('المربّع واسعٌ ولوحة المفاتيح مفتوحة', typed > full * 0.55, `${typed} من ${full}`);
});

/* ---- لوحة المكتب على الهاتف ---- */

for (const w of [320, 360, 390]) flow(`panel-fits-${w}`, { panel: true, w, h: 700 }, async (t) => {
  const { page } = t;
  for (const [who, username] of [['المدير', ADMIN.username], ['الكابتن', 'flows-captain']]) {
    await enter(page, username);
    await page.evaluate(() => { location.hash = '#/orders'; });
    await page.waitForSelector('#fq');
    const { box, over, list } = await page.evaluate(() => ({
      box: Math.round(document.getElementById('fq').getBoundingClientRect().width),
      list: Math.min(...[...document.querySelectorAll('.filters select')].map((e) => Math.round(e.getBoundingClientRect().width))),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    t.ok(`خانةُ البحث تسع ما يُكتب فيها (${who})`, box >= w * 0.8, box);
    t.ok(`والقوائمُ تُقرأ (${who})`, list >= w * 0.4, list);
    t.ok(`ولا تمرير أفقيّ (${who})`, over <= 1, over);
    await page.click('#logoutBtn'); await page.waitForSelector('#loginForm:visible');
  }
});

/* تبويبٌ يُضغط قبل أن تكتمل الصفحة التي قبله: لا تُرسم القديمة فوق الجديدة */
flow('panel-chat-number', { panel: true }, async (t) => {
  const { page } = t;
  const { order } = await office('POST', '/api/public/order', { customer_name: 'نورة', customer_phone: '99001122',
    pickup_area: 'حولي', dropoff_area: 'بيان', transcript: ['+965 9900 1122'] }, true);
  await enter(page, ADMIN.username); await page.waitForSelector('#askForm');
  const { orders } = await office('GET', '/api/orders?limit=100');
  await page.evaluate((id) => { location.hash = `#/orders/${id}`; }, orders.find((o) => o.code === order.code).id);
  await page.waitForSelector('.said li');
  t.ok('رقمُ الزبون في كلامه لا ينقلب', await page.evaluate(() => {
    const text = document.createTreeWalker(document.querySelector('.said li'), NodeFilter.SHOW_TEXT).nextNode();
    const x = (i) => { const r = document.createRange(); r.setStart(text, i); r.setEnd(text, i + 1); return r.getBoundingClientRect().x; };
    return x(0) < x(text.length - 1);
  }));
});

flow('panel-slow-screen', { panel: true }, async (t) => {
  const { page } = t;
  await enter(page, ADMIN.username); await page.waitForSelector('#askForm');
  const go = (hash) => page.evaluate((h) => { location.hash = h; }, hash);
  const shown = () => page.innerText('#view h1');
  for (const [from, to, held, title, fails] of [
    ['#/', '#/orders', '**/api/stats', 'الطلبات'],
    ['#/agents', '#/transfers', '**/api/agents', 'التحويلات'],
    ['#/settings', '#/new', '**/api/settings', 'طلب جديد'],
    ['#/faq', '#/orders', '**/api/faq', 'الطلبات', true],      // وسقوطُها المتأخّر كذلك
  ]) {
    await go('#/live'); await page.waitForSelector('#liveBoard');
    let release;
    const gate = new Promise((ok) => { release = ok; });
    await page.route(held, async (r) => { await gate; await (fails ? r.abort() : r.fallback()); });
    const asked = page.waitForRequest(held);
    await go(from); await asked;
    await go(to); await page.waitForFunction((x) => document.querySelector('#view h1')?.innerText === x, title);
    release(); await sleep(400);
    t.ok(`${from} البطيئة لا ترسم فوق ${to}`, await shown() === title, await shown());
    await page.unroute(held);
  }
  /* وأزرارٌ كانت ترسم صفحتها بنفسها تمرّ من الطريق نفسه */
  await go('#/agents'); await page.click('[data-approval="approved"]');
  await page.waitForSelector('[data-approval="approved"].is-on, [data-approval="approved"][aria-selected="true"]');
  t.ok('تصفية المندوبين تعمل', await shown() === 'المندوبون', await shown());
});

/* ---- اسمُ المنطقة يُكمَّل وهو يُكتب ---- */

const pills = (t) => t.page.$$eval('#voSuggest:not([hidden]) button', (a) => a.map((b) => b.textContent));
const typed = (t) => t.page.inputValue('#voInput');

for (const w of [320, 390, 1280]) {
  flow(`area-suggest-${w}`, { w, ...(w === 1280 ? { h: 800, touch: false } : {}) }, async (t) => {
    const { page } = t;
    const fill = async (x) => { await page.fill('#voInput', x); return pills(t); };
    const top = () => page.$eval('#voInput', (e) => Math.round(e.getBoundingClientRect().top));
    await page.waitForResponse('**/areas').catch(() => {});
    await page.click('#voInput');
    let list = await fill('من السا');
    t.ok('«من السا» تعرض السالمية', list[0] === 'السالمية' && !list.includes('المنقف'), list);
    /* النصُّ نفسه بالأزرار ودونها: نموُّ المساحة شأنٌ غيرُ شأنها */
    const shown = await top(); await page.keyboard.press('Escape');
    t.ok('ولا يتحرّك الحقل', await top() === shown && !(await pills(t)).length, `${shown} → ${await top()}`);
    await fill('من السا');
    const fits = await page.evaluate(() => {
      const bar = document.getElementById('voSuggest').getBoundingClientRect();
      const a = document.querySelector('#voSuggest button').getBoundingClientRect();
      return { in: bar.left >= 0 && bar.right <= innerWidth && bar.top >= 0, first: a.left >= bar.left && a.right <= bar.right,
        over: bar.bottom <= document.getElementById('voInput').getBoundingClientRect().top };
    });
    t.ok('والشريط داخل الشاشة وفوق المساحة', fits.in && fits.first && fits.over, JSON.stringify(fits));
    t.ok('ولا يعرض ما ليس أوّلَه', !list.includes('صباح السالم'), list);
    await page.click('#voSuggest button:has-text("السالمية")');
    t.ok('والضغطة تكمل الكلمة', await typed(t) === 'من السالمية ' && !(await pills(t)).length, await typed(t));
    t.ok('ويبقى التركيز في المساحة', await page.evaluate(() => document.activeElement.id === 'voInput'));
    t.ok('«من» و«في» وحدهما لا تقترحان', !(await fill('من')).length && !(await fill('أنا في')).length);
    await fill('من السا'); await page.click('#voSuggest button:text-is("السالمي")');
    t.ok('والملتبسُ يُكتب بمحافظته', await typed(t) === 'من السالمي الجهراء ', await typed(t));
    await fill('أبي توصيل للسا'); await page.click('#voSuggest button >> nth=0');
    t.ok('واللام تلتصق', await typed(t) === 'أبي توصيل للسالمية ', await typed(t));
    await fill('من بالسا'); await page.click('#voSuggest button >> nth=0');
    t.ok('والباء كذلك', await typed(t) === 'من بالسالمية ', await typed(t));
    list = await fill('من صباح ');
    t.ok('والاسمُ من كلمتين', list.includes('صباح السالم') && list.includes('صباح الأحمد'), list);
    t.ok('وسطرٌ واحد', new Set(await page.$$eval('#voSuggest button', (a) => a.map((b) => b.offsetTop))).size === 1);
    t.ok('وما في كلمةٍ منه حين لا أوّل', (await fill('من البحر')).includes('الشعب البحري'), await pills(t));
    await fill('من صباح ');
    await page.click('#voSuggest button:text-is("صباح السالم")');
    t.ok('يحلّ محلّ ما كُتب منه', await typed(t) === 'من صباح السالم ', await typed(t));
    t.ok('ومن أتمّ الاسم لا يُعرض عليه غيره', !(await fill('من حولي')).length, await pills(t));
    t.ok('واسمُ الشارع لا يُكمَّل', !(await fill('شارع سالم')).length, await pills(t));
    await fill('من الس الى حولي');
    await page.$eval('#voInput', (e) => e.setSelectionRange(6, 6)); await page.keyboard.type('ا');
    await page.click('#voSuggest button >> nth=0');
    t.ok('وفي وسط الجملة بلا مسافتين', await typed(t) === 'من السالمية الى حولي', await typed(t));
    await fill('من السا'); await page.keyboard.press('Escape');
    t.ok('و«Esc» يخفيه', !(await pills(t)).length);
    await fill('من السا'); await page.press('#voInput', 'Enter');
    t.ok('والإرسال يخفيه', !(await pills(t)).length && await typed(t) === '');
    /* وسؤالُ المكان المعلَّق: قائمتُه في الحديث تكفي ولا تُكرَّر */
    await page.reload(); await page.waitForSelector('.vo-msg--ask .vo-choice');
    await page.locator('.vo-msg--ask .vo-choice').first().click(); await t.asks('من أين');
    await page.waitForSelector('.vo-msg--ask .vo-choice >> text=حولي');
    t.ok('مع سؤال المكان لا يتكرّر', !(await fill('السا')).length && await count(t, '.vo-msg--ask .vo-choice >> text=السالمية') === 1, await pills(t));
    t.ok('وفي جملةٍ معه يُقترح', (await fill('أنا ساكن بالسا'))[0] === 'السالمية', await pills(t));
  });
}

/* ---- الهاتف بالعرض ---- */

const inside = (t, s) => t.page.$eval(s, (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
const pull = (t) => t.page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY);

for (const [w, h] of [[667, 375], [844, 390]]) flow(`landscape-${w}`, { w, h }, async (t) => {
  const { page } = t;
  await t.ask.waitFor();
  t.ok('الخدمتان ظاهرتان كلتاهما', await inside(t, '.vo-ask__grid'));
  t.ok('ومساحةُ الكتابة والميكروفون', await inside(t, '#voInput') && await inside(t, '#voMic'));
  t.ok('والسحبُ يُعيد التحميل قبل البدء', await pull(t) === 'auto', await pull(t));
  await t.pick('توصيل'); await t.asks('من أين');
  t.ok('ولا يُعيده والطلبُ يُكتب', await pull(t) === 'contain', await pull(t));
  await t.pick('العاصمة'); await sleep(300);
  const cols = await page.$eval('.vo-ask__grid[data-cols="many"]', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
  t.ok('والمناطقُ خمسٌ في الصفّ فأكثر', cols >= 5, cols);
  await page.locator('.vo-ask__grid .vo-choice').first().click(); await t.asks('إلى أين');
  await t.say('الجابرية'); await car(t); await t.asks('متى'); await t.pick('الآن'); await t.asks('اسمك');
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await sleep(900);
  const row = () => page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const ask = [...document.querySelectorAll('#voChat .vo-msg--agent')].pop().getBoundingClientRect();
    const go = r('#voGo'), tel = r('#voTel'), c = r('#voComposer'), bar = r('#voBar');
    return { beside: go.top < tel.bottom && tel.top < go.bottom && go.right <= tel.left + 1, tall: Math.round(go.height), comp: Math.round(c.height),
      arrow: getComputedStyle(document.querySelector('.vo-typebar__send')).display,
      ask: ask.top >= Math.max(0, bar.bottom) - 1 && ask.bottom <= c.top + 1, free: Math.round(c.top - ask.height), bar: Math.round(bar.top) };
  });
  let s = await row();
  t.ok('«إرسال» بجانب حقل الرقم لا فوقه', s.beside && s.tall >= 44 && s.comp <= 90 && s.arrow === 'none', JSON.stringify(s));
  t.ok('والسؤالُ ظاهر', s.ask, JSON.stringify(s));
  /* واللوحةُ مفتوحة: أندرويد يقصّر الصفحة إلى ما دون المئتين والعشرين */
  await page.setViewportSize({ width: w, height: 200 }); await sleep(300);
  await page.evaluate(() => [...document.querySelectorAll('#voChat .vo-msg--agent')].pop().scrollIntoView({ block: 'nearest' })); await sleep(300);
  s = await row();
  t.ok('ويُرى ولوحةُ المفاتيح مفتوحة', s.ask && s.beside, JSON.stringify(s));
  await page.setViewportSize({ width: w, height: h });
  await page.fill('#voTel', '99000000'); await page.locator('#voGo').tap(); await t.ready();
  await page.click('#voSubmit'); await page.waitForSelector('#voDone:not([hidden])');
  const copy = await page.$eval('#voCopy', (b) => [b.offsetWidth, b.offsetHeight]);
  t.ok('و«نسخ» هدفُ لمسٍ كامل', copy[0] >= 44 && copy[1] >= 44, copy);
});

/* ---- الصوت والكتابة ---- */

/* كلُّ نغمةٍ بتردّدِ أوّلها: ٤٤٠ إرسال · ٦٦٠ ردّ · ١٩٠٠ كتابة · ٩٠٠ ضغطة · ٥٢٣ تمّ · ٣٣٠ تعثّر */
const ears = (p) => p.addInitScript(() => {
  window.__sfx = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) { window.__sfx.push(Math.round(this.frequency.value)); return start.apply(this, a); };
});
const heard = async (t, ms = 0) => { await sleep(ms); return t.page.evaluate(() => window.__sfx.splice(0)); };

flow('sounds', { setup: ears }, async (t) => {
  const { page } = t;
  await t.ask.waitFor();
  let s = await heard(t, 900);
  t.ok('لا صوت قبل أوّل ضغطة', s.length === 0, s);
  await t.pick('توصيل'); await t.asks('من أين'); s = await heard(t, 900);
  t.ok('للضغطة صوتٌ وللسؤال', s.includes(900) && s.includes(660) && s.includes(1900) && !s.includes(440), s);
  await t.page.fill(BOX, 'من السالمية'); await t.page.press(BOX, 'Enter'); await sleep(150);
  t.ok('ونقاطُ الكتابة تظهر قبل الردّ', await count(t, '.vo-msg--waiting') === 1);
  await t.asks('إلى أين'); s = await heard(t, 900);
  t.ok('وللإرسال والردّ والكتابة', s.includes(440) && s.includes(660) && s.includes(1900), s);
  t.ok('ومع الكلمات مؤشّر', await page.$eval('#voChat .vo-msg--agent:last-child .vo-word', (w) => getComputedStyle(w, '::after').animationName) === 'caret');
  await page.evaluate(() => { document.getElementById('voMic').setAttribute('aria-pressed', 'true'); window.__sfx.length = 0; });
  await t.say('الجابرية'); await car(t); await t.asks('متى'); s = await heard(t, 900);
  t.ok('والميكروفون يسمع فلا صوت', s.length === 0, s);
  await page.evaluate(() => document.getElementById('voMic').setAttribute('aria-pressed', 'false'));
  await t.pick('الآن'); await t.asks('اسمك'); await t.say('اسمي نورة'); await t.asks('هاتفك');
  await heard(t, 900);
  await cut(page); await t.say('99000000'); await t.asks('أعد المحاولة'); s = await heard(t, 600);
  t.ok('وللتعثّر صوتُه لا صوتُ الردّ', s.includes(330) && !s.includes(660), s);
  await mend(page); await page.click('[data-retry]'); await t.ready();
  await heard(t, 900);
  await page.click('#voSubmit'); await page.waitForSelector('#voDone:not([hidden])'); s = await heard(t, 300);
  t.ok('ولوصول الطلب', [523, 659, 784].every((f) => s.includes(f)), s);
});

flow('sounds-muted', { setup: ears }, async (t) => {
  const { page } = t;
  const btn = page.locator('#voSound');
  const state = () => page.evaluate(() => [document.getElementById('voSound').getAttribute('aria-pressed'),
    document.querySelector('#voSound use').getAttribute('href'), localStorage.getItem('mawsool-sound')].join());
  await t.ask.waitFor();
  await btn.click(); await heard(t, 100);
  t.ok('يُكتم ويُحفظ', await state() === 'false,#i-mute,off', await state());
  await t.pick('توصيل'); await t.asks('من أين'); await t.say('من السالمية'); await t.asks('إلى أين');
  let s = await heard(t, 900);
  t.ok('ولا يُسمع شيء', s.length === 0, s);
  await page.reload(); await t.ask.waitFor();
  t.ok('ويبقى بعد إعادة التحميل', await state() === 'false,#i-mute,off', await state());
  await t.pick('توصيل'); await t.asks('من أين'); s = await heard(t, 600);
  t.ok('صامتًا', s.length === 0, s);
  await btn.click(); s = await heard(t, 200);
  t.ok('ويعود بضغطةٍ تُسمع', s.includes(900) && await state() === 'true,#i-sound,on', `${await state()} ${s}`);
});

/* ترويسةُ أصغر هاتف: أربعةُ أزرارٍ والشعار */
flow('header-320', { w: 320, h: 568 }, async (t) => {
  const r = await t.page.evaluate(() => {
    const logo = document.querySelector('.vo-top__brand').getBoundingClientRect();
    const all = [...document.querySelectorAll('.vo-top__nav > *')].map((e) => e.getBoundingClientRect());
    return { wide: document.documentElement.scrollWidth - innerWidth, out: all.filter((a) => a.left < 0 || a.right > innerWidth).length,
      small: all.filter((a) => a.width < 44 || a.height < 44).length, clear: Math.round(logo.left - Math.max(...all.map((a) => a.right))),
      one: new Set(all.map((a) => Math.round(a.top))).size };
  });
  t.ok('تتّسع لها', r.wide <= 0 && !r.out && !r.small && r.clear >= 0 && r.one === 1, JSON.stringify(r));
});

/* ---- لوحة المفاتيح ---- */

/* يُقرأ التركيز **في الضغطة نفسها**: ما بعدها لا يفتح لوحةَ آيفون */
const tapNow = (t, label) => t.page.evaluate((x) => {
  [...document.querySelectorAll('.vo-msg--ask .vo-choice')].find((b) => b.textContent === x).click();
  return document.activeElement.id;
}, label);
const focused = (t) => t.page.evaluate(() => document.activeElement.id);

flow('keys-open-by-itself', async (t) => {
  await t.ask.waitFor();
  t.ok('لا تُفتح لسؤالٍ جوابُه أزرار', await tapNow(t, 'توصيل') === '', await focused(t));
  await t.asks('من أين'); await t.say('من السالمية'); await t.asks('إلى أين'); await t.say('الجابرية'); await car(t); await t.asks('متى');
  await t.page.evaluate(() => document.activeElement.blur());
  t.ok('ولا لزرٍّ تتلوه ساعات', await tapNow(t, 'غدًا') === '', await focused(t));
  await t.page.waitForSelector('.vo-hours');
  t.ok('وتُفتح في ضغطة الوقت', await tapNow(t, 'أيّ وقت') === 'voInput', await focused(t));
  await t.asks('اسمك');
  t.ok('وتنتقل إلى حقل الاسم', await focused(t) === 'voName', await focused(t));
});

/* والاسمُ قد يأتي بعد ردّ الخادم: منطقةٌ أخيرةٌ تُختار بعد أن قيل الوقت */
flow('keys-open-after-server', async (t) => {
  await t.ask.waitFor(); await t.pick('توصيل'); await t.asks('من أين');
  await t.say('من السالمية الساعة ٥ العصر'); await t.asks('إلى أين');
  await t.page.evaluate(() => document.activeElement.blur());
  await t.pick('حولي');
  await t.page.waitForSelector('.vo-msg--ask .vo-choice >> text=بيان');
  t.ok('لا تُفتح وبعدها زرّان', await tapNow(t, 'بيان') === '', await focused(t));
  await t.asks('أيّ سيارة');
  t.ok('وتُفتح عند آخر ضغطةٍ قبل الاسم', await tapNow(t, 'صالون') === 'voInput', await focused(t));
  await t.asks('اسمك');
  t.ok('ثمّ حقلُ الاسم', await focused(t) === 'voName', await focused(t));
});

flow('keys-desktop', { w: 1280, h: 800, touch: false }, async (t) => {
  await toTime(t);
  await t.page.evaluate(() => document.activeElement.blur());
  t.ok('على المكتب كما كان', await tapNow(t, 'الآن') === '', await focused(t));
  await t.asks('اسمك');
  t.ok('ويُركَّز الحقلُ مع سؤاله', await focused(t) === 'voName', await focused(t));
});

/* لوحةُ آيفون محاكاةٌ: يقصر «المنفذ البصريّ» ولا تقصر الصفحة */
const fakeViewport = (p) => p.addInitScript(() => {
  window.__vv = {};
  for (const k of ['height', 'offsetTop', 'scale']) {
    const real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, k);
    Object.defineProperty(visualViewport, k, { configurable: true, get: () => window.__vv[k] ?? real.get.call(visualViewport) });
  }
});
const keypad = async (t, v) => {
  await t.page.evaluate((x) => { window.__vv = x; visualViewport.dispatchEvent(new Event('resize')); }, v);
  await sleep(150);
};
const layout = (t) => t.page.evaluate(() => {
  const last = document.getElementById('voChat').lastElementChild.getBoundingClientRect();
  const c = document.getElementById('voComposer').getBoundingClientRect();
  return { kb: parseFloat(document.documentElement.style.getPropertyValue('--kb')) || 0,
    bottom: Math.round(c.bottom), top: Math.round(c.top), lastTop: Math.round(last.top), lastBottom: Math.round(last.bottom),
    head: document.querySelector('.vo-top').getBoundingClientRect().bottom,
    words: Math.round(document.getElementById('voChat').lastElementChild.querySelector('b')?.getBoundingClientRect().bottom || 0) };
});

for (const [w, h] of [[390, 844], [320, 568]]) flow(`keys-lift-${w}`, { w, h, setup: fakeViewport }, async (t) => {
  const { page } = t;
  const open = h - 300;
  await toTime(t); await t.pick('الآن'); await t.asks('اسمك'); await sleep(600);
  await page.evaluate(() => document.activeElement.blur());
  await keypad(t, { height: open });
  t.ok('بلا تركيزٍ لا يُرفع شيء', (await layout(t)).kb === 0, JSON.stringify(await layout(t)));
  await keypad(t, {});
  await page.focus('#voName'); await keypad(t, { height: open });
  let s = await layout(t);
  t.ok('الملتقطُ فوق اللوحة', s.kb === 300 && s.bottom <= open + 1, JSON.stringify(s));
  t.ok('والسؤالُ ظاهرٌ فوقه', s.lastTop >= s.head - 1 && s.lastBottom <= s.top + 1, JSON.stringify(s));
  await keypad(t, { height: open, offsetTop: 100 });
  t.ok('ويتبع ما مُرّر من المنفذ', (await layout(t)).kb === 200, JSON.stringify(await layout(t)));
  await keypad(t, { height: open, scale: 2 });
  t.ok('والتكبيرُ ليس لوحة', (await layout(t)).kb === 0, JSON.stringify(await layout(t)));
  await keypad(t, { height: h - 60 });
  t.ok('وشريطُ المتصفّح ليس لوحة', (await layout(t)).kb === 0, JSON.stringify(await layout(t)));
  /* وسؤالٌ يأتي واللوحةُ مفتوحة يُمرَّر إلى ما فوقها */
  await keypad(t, { height: open });
  await t.say('اسمي نورة'); await t.asks('هاتفك'); await sleep(700);
  s = await layout(t);
  /* على الأصغر تزيد الفقاعةُ على الفسحة بحشوها: يُقاس نصُّ السؤال */
  t.ok('والسؤالُ التالي كذلك', s.words > 0 && s.words <= s.top && s.lastTop >= 0 && s.bottom <= open + 1 && await focused(t) === 'voTel', JSON.stringify(s));
  t.ok('و«إرسال» فوق اللوحة', await page.$eval('#voGo', (b, y) => b.getBoundingClientRect().bottom <= y, open));
  await page.evaluate(() => document.activeElement.blur()); await sleep(100);
  await keypad(t, {});
  t.ok('وبإغلاقها يعود', (await layout(t)).kb === 0, JSON.stringify(await layout(t)));
});

/* أندرويد يقصّر الصفحة للوحة المفاتيح: ما كان يُرى لا يقع تحت الملتقط */
for (const [w, h, open] of [[390, 844, 480], [667, 375, 200]]) flow(`keys-android-${w}`, { w, h }, async (t) => {
  const { page } = t;
  await toTime(t); await t.pick('الآن'); await t.asks('اسمك'); await t.say('نورة'); await t.asks('هاتفك'); await sleep(900);
  await page.focus('#voTel');
  const at = () => page.evaluate(() => {
    const r = document.getElementById('voChat').lastElementChild.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), composer: Math.round(document.getElementById('voComposer').getBoundingClientRect().top), y: Math.round(scrollY) };
  });
  await page.setViewportSize({ width: w, height: open }); await sleep(400);
  let s = await at();
  t.ok('السؤالُ الأخير فوق الملتقط', s.top >= 0 && s.bottom <= s.composer + 1, JSON.stringify(s));
  await page.setViewportSize({ width: w, height: h }); await sleep(300);
  await page.evaluate(() => scrollTo(0, 0)); await sleep(300);
  await page.setViewportSize({ width: w, height: open }); await sleep(400);
  s = await at();
  t.ok('ومن صعد ليقرأ لا يُنزَل', s.y === 0, JSON.stringify(s));
});

flow('keys-pick-area', { w: 1280, h: 800, touch: false }, async (t) => {
  const { page } = t;
  await page.waitForResponse('**/areas').catch(() => {});
  const on = () => page.evaluate(() => [...document.querySelectorAll('#voSuggest:not([hidden]) [aria-selected="true"]')].map((b) => b.textContent).join());
  const press = (k) => page.press('#voInput', k);
  await page.fill('#voInput', 'من السا');
  t.ok('لا شيء معلَّمٌ أوّلًا', await on() === '');
  await press('ArrowUp');
  t.ok('↑ يعلّم الأوّل', await on() === 'السالمية' && await page.getAttribute('#voInput', 'aria-activedescendant') === 'voSuggest-0', await on());
  await press('ArrowLeft'); t.ok('← التالي', await on() === 'السالمي', await on());
  await press('ArrowRight'); t.ok('→ السابق', await on() === 'السالمية', await on());
  await press('ArrowDown');
  t.ok('↓ يعود إلى الكتابة', await on() === '' && await page.getAttribute('#voInput', 'aria-activedescendant') === null, await on());
  await press('ArrowUp'); await press('Enter');
  t.ok('Enter يختار ولا يُرسل', await typed(t) === 'من السالمية ' && !(await count(t, '.vo-msg--user')), await typed(t));
  await page.fill('#voInput', 'من السا'); await press('ArrowUp'); await press('Tab');
  t.ok('وTab يختار', await typed(t) === 'من السالمية ' && await focused(t) === 'voInput', await typed(t));
  await page.fill('#voInput', 'من السا'); await press('Enter');
  t.ok('وبلا علامةٍ Enter يُرسل', await typed(t) === '' && await count(t, '.vo-msg--user') === 1, await typed(t));
});

/* ---- شبكةٌ تنقطع أو تَعلق: صفحةُ الكابتن واللوحة ---- */

/* كان خطأ المتصفّح بالإنجليزيّة يُعرض («Failed to fetch»)، والمعلَّق لا ينتهي */
const OFFLINE = 'تعذّر الاتصال — أعد المحاولة', UNSURE = 'لم يصل ردّ — تحقّق قبل أن تعيد';

flow('link-stalled', { panel: true }, async (t) => {
  const { page } = t;
  const { order } = await office('POST', '/api/orders', { customer_name: 'نورة', customer_phone: '99000000',
    pickup_address: 'حولي، قطعة ١', dropoff_address: 'بيان', governorate: 'حولي', vehicle: 'sedan', delivery_fee: 2, agent_id: desk.captain });
  const { link } = await office('POST', `/api/orders/${order.id}/link`);
  await page.goto(link.url); await page.waitForSelector('[data-outcome="delivered"]');
  await page.clock.install();
  await page.click('[data-outcome="delivered"]');
  const send = page.locator('#lkOutF button[type=submit]'), said = () => page.innerText('#lkOutMsg');
  await page.route('**/outcome', (r) => r.abort());
  await send.click(); await sleep(300);
  t.ok('انقطاعٌ يُقال بالعربيّة', await said() === OFFLINE && await send.isEnabled(), await said());
  await page.unroute('**/outcome'); await page.route('**/outcome', () => {});
  await send.click(); await page.clock.fastForward(61_000); await sleep(300);
  t.ok('ومعلَّقٌ ينتهي ويُعاد زرُّه', await said() === UNSURE && await send.isEnabled(), await said());
  await page.unroute('**/outcome');
  await page.route('**/api/link/*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>بوّابة الشبكة</p>' }));
  await page.reload(); await page.waitForSelector('.lk-card--msg');
  t.ok('وصفحةُ بوّابةٍ لا تصير خطأً إنجليزيًّا', (await page.innerText('.lk-card--msg')).includes(OFFLINE), await page.innerText('.lk-card--msg'));
  await page.unroute('**/api/link/*'); await page.reload(); await page.waitForSelector('[data-outcome="delivered"]');
  await page.click('[data-outcome="delivered"]'); await send.click(); await page.waitForSelector('.lk-msg__ic--ok');
  t.ok('ثمّ يصل البلاغ', true);
});

flow('panel-stalled', { panel: true, w: 1280, h: 860, touch: false }, async (t) => {
  const { page } = t;
  await enter(page, ADMIN.username); await page.waitForSelector('#askForm');
  await page.clock.install();
  const go = (h) => page.evaluate((x) => { location.hash = x; }, h);
  const view = () => page.innerText('#view');
  await page.route('**/api/agents*', (r) => r.abort());
  await go('#/agents'); await sleep(500);
  t.ok('انقطاعٌ يُقال بالعربيّة', (await view()).includes(OFFLINE), await view());
  await page.unroute('**/api/agents*'); await page.route('**/api/agents*', () => {});
  await go('#/'); await sleep(300); await go('#/agents'); await sleep(300);
  await page.clock.fastForward(31_000); await sleep(500);
  t.ok('ومعلَّقٌ لا يبقى بلا كلمة', (await view()).includes(OFFLINE), await view());
});

/* ---- نصٌّ عدائيّ في كلّ حقل (XSS) ---- */

/* يُفلت من سمةٍ بعلامتيها ويزرع عنصرًا. والسياسة **معطَّلة** هنا عمدًا: يُفحص
   التهريب وحده، فسياسة المحتوى شبكةٌ ثانية لا تُغني عنه. */
const EVIL = `"'><img src=x data-xss onerror=window.__x=self>`;
const SHORT = `"'><i data-xss></i>`;
/** يُلحق الحمولةَ بكلّ نصٍّ في ردّ، إلّا ما طابق مفتاحُه `keep` والتواريخ */
const taint = (v, keep, k = '') => (Array.isArray(v) ? v.map((x) => taint(x, keep, k))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, taint(b, keep, a)]))
  : typeof v === 'string' && !keep.test(k) && !/^\d{4}-\d\d-\d\d/.test(v) ? v + SHORT : v);

/** كلّ ما يُكتب بيدٍ، من أبوابه الحقيقية. يعيد ما تحتاجه الشاشات */
async function poison() {
  const as = async (cookie, method, path, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(API + path, {
      method, body: raw ? body : body && JSON.stringify(body),
      headers: { ...(body && !raw ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : { 'x-forwarded-for': '10.0.9.9' }), ...headers },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data.error || ''}`);
    return { data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const cap = (await office('POST', '/api/agents', { name: EVIL, username: 'flows-xss', password: ADMIN.password,
    phone: '99000001', governorate: SHORT, approval: 'approved' })).agent;
  await office('PATCH', `/api/agents/${cap.id}/approval`, { approval: 'under_test', note: EVIL });
  await office('POST', '/api/groups', { name: SHORT, perms: [] });
  const faq = (await office('POST', '/api/faq', { question: `هل ${EVIL}`, answer: EVIL, keys: SHORT })).item;
  await as('', 'POST', '/api/public/faq/feedback', { question: `ليش ${EVIL}`, faq_id: faq.id });
  await as('', 'POST', '/api/public/order/parse', { utterances: [`عندكم ${EVIL}؟`], latest: `عندكم ${EVIL}؟` });
  const s = await office('GET', '/api/settings');
  await office('PATCH', '/api/settings', { commission_type: Object.keys(s.commission_types)[0], commission_rate: 1, note: EVIL });

  await as('', 'POST', '/api/public/order', { customer_name: EVIL, customer_phone: '99000000', pickup_area: 'حولي',
    pickup_street: EVIL, dropoff_area: 'بيان', dropoff_street: EVIL, notes: EVIL, transcript: [EVIL] });
  const meta = await office('GET', '/api/meta');
  const made = (await office('POST', '/api/orders', { customer_name: EVIL, customer_phone: '99000000',
    pickup_address: EVIL, dropoff_address: EVIL, governorate: Object.keys(meta.areas)[0], notes: EVIL })).order;
  await office('POST', `/api/orders/${made.id}/assign`, { agent_id: cap.id, note: EVIL });
  const { cookie } = await as('', 'POST', '/api/auth/login', { username: 'flows-xss', password: ADMIN.password });
  await as(cookie, 'PATCH', `/api/orders/${made.id}/status`, { status: 'accepted', note: EVIL });
  await as(cookie, 'POST', `/api/orders/${made.id}/transfer`, { to_agent_id: desk.captain, reason: EVIL });
  const link = (await office('POST', `/api/orders/${made.id}/link`, {})).link;
  const token = link.url.split('/l/')[1];
  await as('', 'POST', `/api/link/${token}/consent`, { granted: true, consent: true });
  await as('', 'POST', `/api/link/${token}/location`, { lat: 29.33, lng: 48.03, accuracy: 20 });
  await as('', 'POST', `/api/link/${token}/voice`, Buffer.alloc(64, 1), { 'content-type': 'audio/webm' });
  await as('', 'POST', `/api/link/${token}/outcome`, { outcome: 'not_yet', note: EVIL });
  const loose = (await office('GET', '/api/orders?limit=100')).orders.find((o) => !o.agent_id && o.customer_name.includes('data-xss'))?.id;
  return { order: made.id, token, loose };
}

/** تنتظر هدوء الشاشة ثم تعدّ ما زُرع */
async function inspect(t, label, seen) {
  await t.page.waitForFunction(() => !document.querySelector('#view .skeleton, #modalBody .skeleton, .lk-spin'), null, { timeout: 5000 }).catch(() => {});
  await sleep(250);
  const r = await t.page.evaluate(() => ({
    n: document.querySelectorAll('[data-xss]').length, ran: !!window.__x,
    shown: [document.body.innerText, ...[...document.querySelectorAll('input, textarea')].map((i) => i.value)].join(' ').includes('data-xss'),
    where: document.querySelector('[data-xss]')?.parentElement?.outerHTML.slice(0, 160) || '',
  }));
  await t.page.evaluate(() => { delete window.__x; });   // لكلّ شاشةٍ حكمُها
  if (r.shown) seen.add(label);
  if (r.n || r.ran) t.ok(`لا عنصر مزروع في ${label}`, false, `${r.n} ${r.where}`);
}

/** يزور كلّ شاشةٍ ونافذة يصل إليها هذا الحساب */
async function tour(t, order, seen, loose) {
  const { page } = t;
  const go = async (h) => { await page.evaluate((x) => { document.querySelector('#modal')?.close?.(); location.hash = x; }, h); await sleep(150); await inspect(t, h.slice(0, 40), seen); };
  const modals = async (label, selector) => {
    const count = await page.locator(selector).count();
    for (let i = 0; i < Math.min(count, 4); i++) {
      await page.locator(selector).nth(i).click(); await inspect(t, `${label} ${i}`, seen);
      await page.evaluate(() => document.querySelector('#modal')?.close?.()); await sleep(80);
    }
    return count;
  };
  for (const h of ['#/', '#/orders', '#/transfers', '#/agents', '#/new', '#/location', '#/live', '#/settings', '#/faq',
    `#/orders?q=${encodeURIComponent(EVIL)}`, `#/orders/${encodeURIComponent(EVIL)}`]) await go(h);
  let opened = 0;
  if (loose) { await go(`#/orders/${loose}`); await page.waitForSelector('#suggest :is(.near__list, .near__pin)').catch(() => {}); await inspect(t, 'suggest', seen); }
  await go(`#/orders/${order}`);
  for (const k of ['transfer', 'assign', 'pricing', 'link']) opened += await modals(k, `[data-open="${k}"]`);
  opened += await modals('status', '#view [data-status]');
  await go('#/agents');
  opened += await modals('edit-agent', '#view [data-edit]');
  opened += await modals('approval', '#view [data-approval-for]');
  opened += await modals('new-agent', '#addAgent');
  await go('#/settings'); opened += await modals('group', '#view [data-edit-group]');
  opened += await modals('new-group', '#newGroup');
  await go('#/faq'); opened += await modals('faq', '#view [data-faq-edit]');
  opened += await modals('new-faq', '#faqNew');
  await go('#/');
  if (await page.locator('#view .ask input, #view .ask textarea').count()) {
    const box = page.locator('#view .ask input, #view .ask textarea').first();
    await box.fill(EVIL); await box.press('Enter'); await sleep(400); await inspect(t, 'ask', seen);
  }
  await go('#/new');
  if (await page.locator('#voText').count()) {
    await page.fill('#voText', `من حولي إلى بيان ${EVIL}`); await sleep(1300); await inspect(t, 'voice-read', seen);   // يقرأ وحده بعد الكتابة
  }
  return opened;
}

flow('panel-xss', { panel: true, alone: true, bypassCSP: true, w: 1280, h: 900, touch: false }, async (t) => {
  const { order, token, loose } = await poison();
  const seen = new Set();
  await enter(t.page, ADMIN.username);
  const opened = await tour(t, order, seen, loose);
  t.ok('النصّ وصل الشاشات فعلًا', seen.size >= 8 && opened >= 6 && seen.has('suggest'), `${seen.size} شاشة، ${opened} نافذة: ${[...seen].join(' · ')}`);

  await t.page.click('#logoutBtn'); await enter(t.page, 'flows-xss');
  const mine = new Set();
  await tour(t, order, mine);
  t.ok('وشاشات الكابتن', mine.size >= 2, [...mine].join(' · '));

  await t.page.goto(`${API}/l/${token}`); await sleep(600);
  const link = new Set();
  await inspect(t, 'link', link);
  t.ok('وصفحة المهمّة', link.has('link'));
});

/* وكلّ نصٍّ يعيده الخادم قد يكون عدائيًّا: صفٌّ قديم، أو استيراد، أو حقلٌ
   يُضاف غدًا بلا تحقّق. يُلحق الحمولةُ بكلّ نصٍّ في الردود ثم تُزار الشاشات. */
flow('panel-xss-tampered', { panel: true, alone: true, bypassCSP: true, w: 1280, h: 900, touch: false }, async (t) => {
  const { orders } = await office('GET', '/api/orders?limit=100');
  const order = orders.find((o) => o.agent_name?.includes('data-xss'))?.id || orders[0].id;
  const loose = orders.find((o) => !o.agent_id)?.id;
  const KEEP = /^(role|type_key|perms|permissions)$|_at$/;
  await enter(t.page, ADMIN.username);
  await t.page.route('**/api/**', async (r) => {
    if (r.request().method() !== 'GET' || r.request().url().includes('/api/voice/')) return r.continue();
    const res = await r.fetch();
    await r.fulfill({ response: res, json: taint(await res.json(), KEEP) });
  });
  await t.page.reload(); await t.page.waitForSelector('#logoutBtn:visible');
  const seen = new Set();
  const opened = await tour(t, order, seen, loose);
  t.ok('الردود المعبوثة رُسمت', seen.size >= 10 && opened >= 6 && seen.has('suggest'), `${seen.size} / ${opened}`);
});

/* وصفحة الزبون: ما يكتبه، وكلّ نصٍّ تعيده اللوحة — طلبٌ كاملٌ إلى الإيصال.
   لوحةٌ مخترقة أو صفٌّ قديم لا يزرعان في الموقع عنصرًا */
flow('site-xss', { bypassCSP: true }, async (t) => {
  const { page } = t;
  let refuse = '';
  await page.route('**/api/public/**', async (r) => {
    if (refuse && r.request().url().endsWith(refuse)) {
      refuse = '';
      return r.fulfill({ status: 400, json: { error: `خطأ ${SHORT}` } });
    }
    /* المعبوثُ يُعرض، ثمّ يعود مع الطلب فيردّه الخادم بحقّ: يُرسل الطلبُ منزوعَ الحمولة */
    const submit = r.request().url().endsWith('/public/order') && r.request().method() === 'POST';
    const res = await r.fetch({ headers: { ...r.request().headers(), 'x-forwarded-for': '10.0.8.8' },
      ...(submit ? { postData: r.request().postData().replaceAll(JSON.stringify(SHORT).slice(1, -1), '') } : {}) });
    await r.fulfill({ response: res, json: taint(await res.json(), /^(field|track)$/) });
  });
  await page.reload(); await t.ask.waitFor();
  const planted = [], shown = new Set();
  const look = async (label) => {
    /* الزرُّ المضغوط يبقى لحظةً قبل السؤال التالي (`chosen`): يُنتظر ذهابُه */
    await page.waitForFunction(() => !document.querySelector('.vo-choice.is-picked'));
    await t.idle(); await sleep(150);
    const r = await page.evaluate(() => ({ n: document.querySelectorAll('[data-xss]').length, ran: !!window.__x,
      shown: document.body.innerText.includes('data-xss') }));
    if (r.n || r.ran) planted.push(`${label}: ${r.n}`);
    if (r.shown) shown.add(label);
  };
  const done = () => count(t, '#voDone:not([hidden])');
  await look('greeting');
  await page.locator('.vo-msg--ask .vo-choice').first().click(); await look('service');
  /* سؤالٌ عدائيّ ثمّ شكوى من جوابه */
  await t.say(`كم السعر؟ ${EVIL}`); await look('question');
  if (await count(t, '.vo-nothelp')) { await page.locator('.vo-nothelp').last().click(); await sleep(500); await look('feedback'); }
  refuse = '/order/parse'; await t.say(`من السالمية ${EVIL}`); await look('parse-error');
  if (await count(t, '[data-retry]')) { await page.locator('[data-retry]').last().click(); await look('retry'); }
  for (let i = 0; i < 25 && !(await done()); i++) {
    if (await count(t, '#voSubmit:not([hidden])')) {
      if (!shown.has('submit-error')) { refuse = '/public/order'; await page.click('#voSubmit'); await sleep(500); await look('submit-error'); }
      await page.click('#voSubmit'); await sleep(600);
    } else if (await count(t, '#voTel:not([hidden])')) await t.say('99000000');
    else if (await count(t, '#voName:not([hidden])')) await t.say(`اسمي نورة ${SHORT}`);
    else if (await count(t, '.vo-msg--ask .vo-choice')) await page.locator('.vo-msg--ask .vo-choice').first().click();
    else await t.say(`الجابرية ${SHORT}`);
    await look(`step-${i}`);
  }
  await sleep(600); await look('receipt');
  t.ok('وصل الإيصال', await done());
  t.ok('والنصّ العدائيّ ظهر حروفًا', shown.size >= 6 && shown.has('receipt') && shown.has('submit-error'), [...shown].join(' · '));
  t.ok('ولا عنصرَ زُرع', !planted.length, planted.join(' | '));
});

/* ------------------------------- التشغيل ------------------------------- */

let passes = 0, fails = 0;

async function run(browser, url, { name, opts, fn }, n) {
  const { w = 390, h = 844, touch = true, setup, clock, panel } = opts;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar', hasTouch: touch, isMobile: touch, bypassCSP: !!opts.bypassCSP });
  const results = [];
  const ok = (label, cond, extra = '') => results.push({ label, cond: !!cond, extra: String(extra).slice(0, 300) });
  let page;
  try {
    /* ساعةٌ ثابتة (العاشرة صباحًا في الكويت): «اليوم» يختفي من أزرار الوقت
       بعد الحادية عشرة ليلًا، فكان الفحص يسقط بحسب ساعة تشغيله */
    const at = new Date('2026-01-15T07:00:00Z');
    /* ولوحة المكتب بساعتها: جلستُها تنتهي بتاريخٍ يحكم عليه الخادم */
    if (clock) await ctx.clock.install({ time: at });
    else if (!panel) await ctx.clock.setFixedTime(at);
    /* لا يخرج طلبٌ إلى غير اللوحة المحلّية: لو انكسر `?api=` يومًا لأرسل الفحصُ
       طلباتٍ وهميّة إلى اللوحة المنشورة. ولكلّ مسارٍ عنوانه، وإلّا بلغت
       المساراتُ حدَّ الطلبات معًا */
    await ctx.route('**/api/public/**', (r) => (new URL(r.request().url()).hostname === '127.0.0.1'
      ? r.continue({ headers: { ...r.request().headers(), 'x-forwarded-for': `10.0.0.${n}` } })
      : r.abort()));
    await ctx.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const sent = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/api/public/order') && r.method() === 'POST') sent.push(r.postDataJSON());
    });
    const last = () => page.evaluate(() => [...document.querySelectorAll('#voChat .vo-msg--agent')].pop()?.innerText || '');
    const t = {
      page, ok, sent, last,
      ask: page.locator('.vo-msg--ask'),
      pick: (l) => page.locator('.vo-choice', { hasText: new RegExp(`^${l}$`) }).click(),
      /* في الحقل الظاهر: المساحة، أو حقل الهاتف عند سؤال الرقم */
      say: async (x) => { await page.fill(BOX, x); await page.press(BOX, 'Enter'); },
      asks: (x) => page.waitForFunction((y) => [...document.querySelectorAll('#voChat .vo-msg--agent:not(.vo-msg--waiting)')]
        .pop()?.innerText.includes(y), x),
      /** حتى تُقرأ الرسائل كلّها */
      idle: () => page.waitForFunction(() => !document.querySelector('.vo-msg--waiting')),
      chat: () => page.evaluate(() => document.getElementById('voChat').innerText),
      card: () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.vo-card__list li')].map((li) => [
        li.querySelector('.vo-card__label').innerText,
        li.querySelector('.vo-card__value').innerText.replace(/[\u2066\u2069]/g, '').replace(/\u00A0/g, ' '),
      ]))),
      /* على الضيّقة تُطوى البطاقة إلى سطرٍ ما دام سؤالٌ معلّقًا: يُفتح أوّلًا */
      edit: async (k) => {
        if (await page.locator('.vo-card.is-bar:not(.is-open)').count()) await page.click('#voBar');
        await page.click(`[data-edit="${k}"]`);
      },
      /* سؤالا السيارة والدفع يُجابان «صالون» و«كاش» إن لم يُجَابا، ثمّ يُنتظر الزرّ */
      ready: async () => {
        const how = page.locator('.vo-choice:not(.is-picked)', { hasText: /^(صالون|كاش)$/ });
        for (;;) {
          await page.locator('#voSubmit:not([hidden])').or(how).first().waitFor();
          if (!(await how.count())) break;
          await how.first().click();
          await page.waitForFunction(() => !document.querySelector('.vo-choice.is-picked'));
          await t.idle();
        }
      },
    };
    if (setup) await setup(page, ctx);
    await page.goto(panel ? API : url, { waitUntil: 'load' });
    await fn(t);
    ok('لا خطأ في الصفحة', errors.length === 0, errors.join('|'));
    const blocked = await page.evaluate(() => window.__csp);
    ok('لا شيء تمنعه سياسة المحتوى', blocked.length === 0, blocked.join('|'));
  } catch (e) {
    const said = page ? await page.evaluate(() => [...document.querySelectorAll('#voChat .vo-msg--agent')].pop()?.innerText).catch(() => '') : '';
    ok('اكتمل المسار', false, `${e.message.split('\n')[0]} | آخر ما قيل: ${said}`);
  }
  await ctx.close();
  const bad = results.filter((r) => !r.cond);
  passes += results.length - bad.length;
  fails += bad.length;
  console.log(bad.length
    ? [`✗ ${name}`, ...bad.map((r) => `    ${r.label}  ← ${r.extra}`)].join('\n')
    : `✓ ${name} (${results.length})`);
}

const chosen = flows.filter((f) => f.name.includes(only));
if (!chosen.length) {
  console.error(`لا مسارَ باسمٍ فيه «${only}». الأسماء: ${flows.map((f) => f.name).join(' · ')}`);
  process.exit(2);
}

const dir = await mkdtemp(join(tmpdir(), 'mawsool-flows-'));
let site, agent, browser;
try {
  const port = await freePort();
  const api = `http://127.0.0.1:${port}`;
  site = await startSite(api);
  agent = await startAgent(port, site.origin, dir);
  API = api;
  await openOffice();
  /* ميكروفونٌ وهميّ يسجّل نغمةً، لرسالة الزبون الصوتية */
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const url = `${site.origin}/index.html?api=${api}`;
  const together = chosen.filter((f) => !f.opts.alone);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, availableParallelism()) }, async () => {
    while (next < together.length) {
      const i = next++;
      await run(browser, url, together[i], i + 1);
    }
  }));
  /* ومن يعدّ الطلبات الجديدة يُشغَّل وحده: المسارات الأخرى ترسل طلباتٍ
     إلى القاعدة نفسها، فيعدّها معه */
  for (const [i, f] of chosen.filter((x) => x.opts.alone).entries()) {
    await run(browser, url, f, together.length + i + 1);
  }
} finally {
  await browser?.close();
  if (agent && agent.exitCode === null) { agent.kill(); await once(agent, 'exit'); }
  site?.server.close();
  await rm(dir, { recursive: true, force: true });
}

console.log(`\n${fails ? '✗' : '✓'} ${passes} passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
