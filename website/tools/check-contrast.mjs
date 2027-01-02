/**
 * حارس التباين: يقرأ الألوان **من الصفحة المرسومة** في الثيمتين.
 *
 * ── لماذا من الصفحة لا من ورقة الأنماط ───────────────────────────────
 * الرمز في `site.css` لا يقول ما يراه الزبون: قيمته تمرّ على `light-dark`
 * وعلى الوراثة وعلى الشفافية، وقد يقع على سطحٍ غير الذي قُدّر له. وقد
 * وقع هذا فعلًا في تاريخ هذا الملفّ: لونٌ صحيحٌ في الرمز ظهر ١٫٣٧ على
 * الأرضيّة الداكنة لأنّه كُتب ثابتًا لا رمزًا. فالمقياس على البكسل.
 *
 * ── ما يفحصه ─────────────────────────────────────────────────────────
 * كلّ نصٍّ يقرؤه الزبون ≥ ٤٫٥، وكلّ حدٍّ لما يُنقر ويُكتب فيه ≥ ٣
 * (WCAG 1.4.3 و1.4.11)، في الفاتحة والداكنة معًا — لأنّ اللوحتين
 * مستقلّتان، ولونٌ يمرّ في إحداهما قد يسقط في الأخرى.
 *
 *   node website/tools/check-contrast.mjs [http://127.0.0.1:8080/?api=…]
 *
 * ⚠ يُرسل طلبًا حقيقيًّا إلى الخادم الذي يشير إليه `?api=`، فشغّله على محلّيّ
 * لا على المنشور. ولكلّ عميلٍ حدٌّ لعدد الطلبات، فالتشغيلات المتكرّرة على
 * خادمٍ واحدٍ تُرفض بعد حدّها.
 *
 * يحتاج متصفّحًا: `CHROMIUM_PATH` أو ما يجده Playwright. ويخرج بحالة
 * غير صفرية إن سقط زوجٌ واحد، فيصلح أن يُوضع في مسار نشرٍ آليّ.
 */
import { createRequire } from 'node:module';

/* `require` لا `import`: المكتبة المثبّتة على مستوى الجهاز لا يراها `import` */
const { chromium } = createRequire(import.meta.url)('playwright');

const URL = process.argv[2] || 'http://127.0.0.1:8080/';
const EXEC = process.env.CHROMIUM_PATH || undefined;

const lum = (c) => {
  const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const nums = (s) => (s.match(/[\d.]+/g) || []).map(Number);
/* السطح الشفّاف يُسطَّح على ما تحته قبل القياس — وإلّا قِيس لونٌ لا يُرى */
const flatten = (fg, bg) => {
  const a = fg.length > 3 ? fg[3] : 1;
  return fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
};

/* الحوار يُساق إلى الحالات التي تُظهر كلّ لونٍ في الصفحة: ما بقي في
   البطاقة، واقتراح «هل تقصد؟»، وأزرار الاختيار ورجوعها، والبطاقة المكتملة،
   وشاشة التأكيد. وما كان `{ pick }` يُضغط زرًّا لا يُكتب. */
const SCRIPT = [
  'كم سعر التوصيل؟',                 // جوابٌ من المعرفة، وتحته فعلاه
  { click: '.vo-nothelp' },          // وسطرُ الشكوى بعد أن تُرسل
  'ابغى توصيل من السالمي',
  'الاستلام من السالمية قطعة ٤ شارع ١٢',   // والشارع يُعرض بلفظه
  'التسليم في الجابرية',
  { pick: 'جيب' },
  { pick: 'غدًا' },                  // تُفتح ساعاته، ومعها الرجوع والعنوان
  { click: '.vo-choice[aria-label="٥ عصرًا"]' },
  'اسمي نورة ورقمي ٩٩٠٠١١٢٢',
  { pick: 'كاش' },
];

async function sample(page) {
  return page.evaluate(() => {
    const cs = (el) => getComputedStyle(el);
    const q = (s) => document.querySelector(s);
    const out = [];

    /* **السطح الشفّاف ليس أسود.** `backgroundColor` تعطي `rgba(0,0,0,0)`
       لعنصرٍ بلا أرضيّة، فتُقرأ سوادًا وتُحسب نسبةٌ لا وجود لها. وقعت
       فعلًا: الملتقط أرضيّته شفّافة ما دام الافتتاح ظاهرًا، فظهر سطر
       التلميح ٤٫٠٣ وهو ٤٫٨٥ على أرضيّته الحقيقية. فيُصعد في الآباء حتى
       أوّل سطحٍ غير شفّاف، وإليه يُنتهى بأرضيّة الصفحة. */
    const bgOf = (el) => {
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
        const c = cs(n).backgroundColor;
        const a = (c.match(/[\d.]+/g) || [])[3];
        if (c && c !== 'transparent' && a !== '0') return c;
      }
      return cs(document.body).backgroundColor;
    };

    /* الصنفُ الغائب لا يُسقَط بصمت: يُسجَّل غيابه، فيُفشل الحارس إن لم يُقَس
       الصنف في ثيمةٍ كاملة. وإلّا صار تغيير اسم صنفٍ في الـCSS يُخرج زوجه من
       الفحص ويبقى الحارس يقول «كلّها فوق الحدّ». */
    const text = (name, sel, bgSel) => {
      const el = q(sel), on = bgSel ? q(bgSel) : el;
      if (!el || !on) return out.push({ name, missing: true });
      out.push({ name, fg: cs(el).color, bg: bgOf(on), min: 4.5 });
    };
    const edge = (name, sel, bgSel) => {
      const el = q(sel), on = q(bgSel);
      if (!el || !on) return out.push({ name, missing: true });
      out.push({ name, fg: cs(el).borderTopColor, bg: bgOf(on), min: 3 });
    };
    text('متن الوكيل', '.vo-msg--agent');
    text('فقاعة الزبون', '.vo-msg--user');
    text('تسمية السطر', '.vo-card__label', '.vo-card');
    text('قيمة السطر', '.vo-card__list li:not(.is-empty) .vo-card__value', '.vo-card');
    text('سطرٌ لم يُحدَّد', '.is-empty .vo-card__value', '.vo-card');
    edge('سهم التغيير في البطاقة', '.vo-card__go', '.vo-card');
    text('ما بقي', '.vo-card__missing:not([hidden])', '.vo-card');
    text('محطّة سطر الرحلة', '.vo-card__stop', '.vo-card');
    text('وقت سطر الرحلة', '.vo-card__when', '.vo-card');
    text('زرّ الاختيار', '.vo-choice');
    edge('حدّ زرّ الاختيار', '.vo-choice', '.vo-msg--ask');
    text('رجوع الاختيار', '.vo-ask__back', '.vo-msg--ask');
    text('عنوان الاختيار', '.vo-ask__head span', '.vo-msg--ask');
    /* ما يُرسم بعنصرٍ زائف لا يُقرأ من العنصر نفسه */
    const part = (name, sel, pseudo, prop, bgSel, min) => {
      const el = q(sel), on = q(bgSel);
      if (!el || !on) return out.push({ name, missing: true });
      out.push({ name, fg: getComputedStyle(el, pseudo)[prop], bg: bgOf(on), min });
    };
    part('النصّ النائب', '#voInput:not([placeholder=""])[placeholder]', '::placeholder', 'color', '.vo-typebar', 4.5);
    part('نائبُ حقلَي الاسم والرقم', '#voForm > input:not([hidden])[placeholder]', '::placeholder', 'color', '.vo-typebar', 4.5);
    part('نقطة الرحلة', '.is-stop:not(.is-empty)', '::before', 'borderTopColor', '.vo-card', 3);
    part('نقطةٌ لم تُحدَّد', '.is-stop.is-empty', '::before', 'borderTopColor', '.vo-card', 3);
    text('الإقرار تحت البطاقة', '.vo-card__note', '.vo-card');
    text('زرّ الإرسال الأساسيّ', '.vo-card__send');
    text('زرّ الرسالة الصوتية', '.vo-voice__btn');
    edge('حدّ زرّ الرسالة الصوتية', '.vo-voice__btn', '.vo-card');
    text('شرحُ الرسالة الصوتية', '.vo-voice__note', '.vo-card');
    text('«احذف» التسجيل', '#voDrop', '.vo-card');
    text('زرٌّ يسجّل', '.vo-voice.is-on .vo-voice__btn');
    text('سطرُ وصول الرسالة', '.vo-done__voice', '.vo-done');
    text('محافظةُ الاقتراح', '.vo-choice small', '.vo-choice');
    text('واتساب تحت الجواب', '.vo-msg__act', '.vo-msg--agent');
    text('سطرُ الشكوى', '.vo-msg__foot > span', '.vo-msg--agent');
    text('كلامُه بلفظه', '.vo-card__note q', '.vo-card');
    text('فترةُ الساعات', '.vo-hours__label', '.vo-msg--ask');
    text('«ما جاوبني»', '.vo-nothelp', '.vo-msg--agent');
    text('رمز الطلب', '.vo-done__code', '.vo-done');
    text('نصّ التأكيد', '.vo-done p', '.vo-done');
    text('حالة الطلب', '.vo-done__stage b', '.vo-done__stage');
    text('شرحُ الحالة', '.vo-done__stage span', '.vo-done__stage');
    text('رمزُ الطلب السابق', '.vo-kept span', '.vo-kept');
    text('حالةُ الطلب السابق', '.vo-kept b', '.vo-kept');
    text('«×» الطلب السابق', '.vo-kept__x', '.vo-kept');
    text('سطر التلميح', '.vo-composer__hint', '.vo-composer');
    text('زرّ المكالمة', '.vo-hero__call');
    edge('حدّ زرّ المكالمة', '.vo-hero__call', '.vo-main');
    text('روابط الترويسة', '.vo-top__nav a', '.vo-top');
    text('زرّ الثيمة', '.vo-top__theme', '.vo-top');
    text('الميكروفون', '.vo-mic');
    text('زرّ الإرسال في الملتقط', '.vo-typebar__send');
    edge('حدّ مساحة الكتابة', '.vo-typebar', '.vo-composer');
    text('زرّا الاتصال والإلغاء', 'a.vo-quick__btn', '.vo-composer');
    edge('حدّ زرَّي الاتصال والإلغاء', 'a.vo-quick__btn', '.vo-composer');
    text('زرّ تأكيد الإلغاء', '.vo-quick__btn.is-armed');
    return out;
  });
}

/* ميكروفونٌ وهميّ: ألوانُ التسجيل لا تظهر إلّا وهو يسجّل */
const browser = await chromium.launch({ executablePath: EXEC,
  args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let failed = 0;
let checked = 0;

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ locale: 'ar-KW', viewport: { width: 390, height: 844 }, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });

  const rows = [];
  /* الافتتاح يُطوى عند أوّل رسالة، فما فيه يُقاس قبلها */
  rows.push(...await sample(page));
  /* تُلتقط الحالة بعد كلّ جملة: بعضُ الألوان لا يظهر إلّا في حالةٍ واحدة
     (النواقص تختفي حين يكتمل الطلب، والتأكيد لا يظهر قبل الإرسال). */
  for (const line of SCRIPT) {
    if (line.click) await page.click(line.click);
    else if (line.pick) {
      await page.click(`.vo-choice:text-is("${line.pick}")`);
    } else {
      /* في الحقل الظاهر: المساحة، أو حقلُ الاسم أو الرقم عند سؤاله */
      const box = '#voForm > :is(textarea, input):not([hidden])';
      await page.fill(box, line);
      await page.press(box, 'Enter');
    }
    await page.waitForTimeout(line.pick || line.click ? 500 : 1500);
    rows.push(...await sample(page));
  }
  /* آخرُ خطوةٍ ضغطةٌ لا كتابة: يُنتظر ردُّ جولتها */
  await page.waitForSelector('#voSubmit:not([hidden])', { timeout: 10000 }).catch(() => {});
  const send = await page.$('#voSubmit:not([hidden])');
  if (send) {
    if (await page.isVisible('#voRec')) {
      for (const wait of [700, 400]) {                  // يسجّل، ثمّ محفوظ
        await page.click('#voRec');
        await page.waitForTimeout(wait);
        rows.push(...await sample(page));
      }
    }
    await send.click();
    /* الطلب يُرسل إلى الخادم؛ فإن ردّ برفض (٤٢٩ حدّ المحاولات) لم تظهر شاشة
       التأكيد، ولا تُقاس ألوانها — وهذا يُقال صراحةً، لا يُحمَل على الصنف. */
    const shown = await page.waitForSelector('#voDone:not([hidden])', { timeout: 10000 }).then(() => true, () => false);
    if (!shown) console.log('  · شاشة التأكيد لم تظهر: الطلب لم يُقبل (حدّ المحاولات أو خطأ في الخادم)');
    rows.push(...await sample(page));
    /* ضغطةٌ أولى على «إلغاء الطلب» تسأل: لونُ السؤال يُقاس */
    if (await page.isVisible('#voCancel')) {
      await page.click('#voCancel');
      rows.push(...await sample(page));
    }
    /* ومن عاد يجد سطرَ طلبه تحت «اطلب» */
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#voKept:not([hidden])', { timeout: 10000 }).catch(() => {});
    rows.push(...await sample(page));
  }

  console.log(`\n══ ${scheme === 'light' ? 'الثيمة الفاتحة' : 'الثيمة الداكنة'} ══`);
  const seen = new Set();
  const asked = new Set();                             // كلّ صنفٍ طُلب قياسه
  const measured = new Set();                          // وما قِيس منه فعلًا
  for (const r of rows) {
    asked.add(r.name);
    if (r.missing) continue;                           // غائب في هذه الحالة
    const key = r.name + r.fg + r.bg;
    if (seen.has(key)) continue;
    seen.add(key);
    const bg = nums(r.bg).slice(0, 3);
    if (bg.length < 3) continue;                       // سطحٌ شفّاف بلا أب مرسوم
    const value = ratio(flatten(nums(r.fg), bg), bg);
    const ok = value >= r.min;
    checked += 1;
    measured.add(r.name);
    if (!ok) failed += 1;
    console.log(`  ${ok ? '✓' : '✗'} ${r.name}: ${value.toFixed(2)} (الحدّ ${r.min})`);
  }
  for (const name of asked) {
    if (measured.has(name)) continue;
    failed += 1;
    console.log(`  ✗ ${name}: لم يُقَس في هذه الثيمة — الصنف غاب من الصفحة أو تغيّر اسمه`);
  }
  await ctx.close();
}

await browser.close();
console.log(`\n${failed ? `✗ ${failed} إخفاقًا: دون الحدّ، أو صنفٌ لم يُقَس` : `✓ ${checked} زوجًا كلّها فوق الحدّ`}`);
process.exit(failed ? 1 : 0);
