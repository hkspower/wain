/* وكيل الطلب على واجهة موصول.
 *
 * ما هو: بابُ استقبالٍ يفهم كلام الزبون ويجمع حقول الطلب ثم يرسله للمكتب.
 * الفهم كلّه في الخادم (`/api/public/order/parse`) — المستخرِج القاعديّ نفسه
 * الذي تستعمله اللوحة: يقترح ولا يخمّن، وما لم يُقَل يبقى فارغًا ويُسأل عنه.
 *
 * الخادم بلا حالة: كلُّ جولةٍ تُرسل الحديثَ كلّه من أوّله، فالتصحيح
 * والإضافة يعملان بالتراكم لا بجلسةٍ محفوظة. والإملاء يجري في المتصفّح نفسه
 * (Web Speech) فيُرسل النصّ وحده. والصوت الوحيد الذي يُرسل رسالةٌ يسجّلها
 * الزبون بزرّها على بطاقة الطلب (`sendVoice`).
 */
(() => {
  'use strict';

  /* عنوان البوّابة. `data-api` يكتبه من ينشر الموقع في صفحته، فهو مأمون.
     أمّا `?api=` فمن الرابط — أي من أيّ أحد.
     كان يُقرأ في كل مكان، وهي ثغرة تسريبٍ كاملة: رابطٌ نصّه
     `https://www.mawsoool.com/?api=https://…` يفتح صفحة موصول بنطاقها
     وشعارها وكلّ ما يطمئن له الزبون، ثم يذهب **كل ما يقوله** — اسمه
     وهاتفه وعنوانا الاستلام والتسليم — إلى خادم صاحب الرابط، ويردّ هو
     بتأكيدٍ مصنوع فلا يشكّ أحد. (جُرّب فعلًا: وصل النصّ كاملًا.)
     فصار التجاوز **للمعاينة المحلّية وحدها**: على أيّ مضيفٍ حقيقيّ
     يُهمَل ولا يُقرأ. */
  const DEV_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1', ''];
  const override = DEV_HOSTS.includes(location.hostname)
    ? new URLSearchParams(location.search).get('api')
    : null;
  const API = override || document.body.dataset.api || '';

  /* **لا يُنتظر ردٌّ بلا حدّ.** شبكةُ الهاتف تَعلق أحيانًا ولا تنقطع: لا ردّ
     ولا خطأ، فتبقى النقاط الثلاث أو «نرسل طلبك…» دقائقَ بلا كلمة. والمهلة
     تُبنى باليد لأنّ هواتفَ أقدم لا تعرف `AbortSignal.timeout`. */
  const WAIT = 20000;
  const limit = () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), WAIT);
    return stop.signal;
  };

  const $ = (id) => document.getElementById(id);
  const hero = $('voHero'), chat = $('voChat'), card = $('voCard');
  const heardEl = $('voHeard'), missingEl = $('voMissing'), submitBtn = $('voSubmit');
  const voiceBox = $('voVoice'), recBtn = $('voRec'), dropBtn = $('voDrop'), voiceNote = $('voVoiceNote');
  const recUse = recBtn.querySelector('use'), recLabel = recBtn.querySelector('span');
  /* رسالةُ الزبون الصوتية: تسجيلٌ جارٍ، أو مقطعٌ محفوظ على جهازه حتى يرسل */
  let taping = null, clip = null, playing = null, opening = false;
  const noteEl = $('voNote'), barBtn = $('voBar');
  const wide = matchMedia('(min-width: 1020px)');   // البطاقة فيها عمودٌ جانبيّ
  const done = $('voDone'), composer = $('voComposer');
  const quick = $('voQuick'), cancelBtn = $('voCancel'), cancelLabel = cancelBtn.querySelector('span');
  const mic = $('voMic'), form = $('voForm'), input = $('voInput'), hint = $('voHint');
  const pills = $('voSuggest');

  /* ------------------------------- الصوت -------------------------------- */

  /* **أصواتٌ تُصنع في الصفحة** (Web Audio) لا ملفّات: لا شيءَ يُحمَّل ولا يُضاف
     إلى النشر. خفيضة، ولا تبدأ قبل أوّل ضغطة (المتصفّح يمنعها)، وتسكت
     والميكروفون يسمع كي لا يسمع نفسه، وآيفون الصامت يُسكتها. وزرُّ الترويسة
     يكتمها، ويُحفظ على الجهاز. */
  const sfx = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    const KEY = 'mawsool-sound';
    let on = true, ctx = null, woke = 0;
    const heard = {};
    try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* تصفّحٌ خاصّ */ }
    const wake = () => {
      if (!on || !AC) return;
      try {
        ctx = ctx || new AC();
        if (ctx.state !== 'running') { woke = performance.now(); ctx.resume(); }
      } catch { ctx = null; }
    };
    for (const e of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(e, wake, { capture: true, passive: true });
    /* من تردّدٍ إلى آخر: [من، إلى، متى، طولًا، شدّةً، شكلًا] */
    const SOUNDS = {
      send: [[440, 880, 0, .11, .09]],
      reply: [[660, 660, 0, .08, .05], [880, 880, .07, .1, .05]],
      key: [[1900, 1500, 0, .022, .018, 'triangle']],
      tap: [[900, 600, 0, .045, .06, 'triangle']],
      done: [[523, 523, 0, .16, .09], [659, 659, .11, .16, .09], [784, 784, .22, .32, .09]],
      oops: [[330, 300, 0, .14, .08], [247, 220, .13, .22, .08]],
    };
    function tone(from, to, at, len, vol, type = 'sine') {
      const t = ctx.currentTime + at;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.value = from;
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + .008);     // بلا طقّةٍ في أوّلها
      g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + len + .02);
    }
    return {
      get on() { return on; },
      set(value) {
        on = value;
        try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* لا يمنع التبديل */ }
        wake();
      },
      play(name) {
        /* المعلَّق لا يُصفّ فيه شيء: ينطلق دفعةً واحدة حين يصحو */
        if (!on || !ctx || document.hidden || mic.getAttribute('aria-pressed') === 'true'
          || (ctx.state !== 'running' && performance.now() - woke > 500)) return;
        if (performance.now() - heard[name] < 60) return;      // فقاعتان معًا نغمةٌ لا اثنتان
        heard[name] = performance.now();
        for (const n of SOUNDS[name]) tone(...n);
      },
    };
  })();
  const soundBtn = $('voSound');
  const showSound = () => {
    soundBtn.setAttribute('aria-pressed', String(sfx.on));
    soundBtn.querySelector('use').setAttribute('href', sfx.on ? '#i-sound' : '#i-mute');
  };
  soundBtn.addEventListener('click', () => { sfx.set(!sfx.on); showSound(); sfx.play('tap'); });
  showSound();
  const sendLabel = submitBtn.querySelector('span');
  const SEND = sendLabel.textContent;      // يعود إليه الزرّ مع الطلب التالي

  /* البوّابة تطلب أربعة لا غير؛ الباقي إثراء يُذكر إن ذُكر.
   *
   * **والترتيب هنا هو ترتيب السؤال** — وهو مقصود: الوجهة قبل الهُويّة.
   * كان الاسم أوّلًا، فقِيس حوارٌ واقعيّ: قال الزبون «السلام عليكم» فردّ
   * الوكيل «ما اسمك؟»، وسأل «كم سعر التوصيل؟» فردّ «ما اسمك؟». وهذا
   * استجوابٌ لا محادثة: يُسأل الغريب عن اسمه قبل أن يقول ما يريد أصلًا.
   *
   * والزبون يفكّر بالطلب لا بنفسه: «ودّي أطرش من حولي للفحيحيل» جملةٌ
   * تأتي وحدها، والاسمُ والرقم يأتيان حين يُطلبان في آخر الكلام — كما
   * يسأل الموظّف على الهاتف. والاسم أعلى الحقول احتكاكًا أيضًا: يحتاج
   * صيغةً («اسمي فلان») ولا يُفهم مجرّدًا، فتأخيره يؤخّر أوّل تعثّر.
   *
   * ويسري الترتيب على الإقرار والنواقص معًا: «تمام — الاستلام من حولي،
   * التسليم في الفحيحيل، الاسم نورة» تُقرأ كما وقع الكلام. */
  /* ومعها **الوقت** بعد المكانين: ليس له حقلٌ في الخادم، فيُحفظ هنا ويصل إلى
     المكتب سطرًا في الحديث. */
  /* و**نوع السيارة** بعد المكانين، و**طريقة الدفع** آخرًا */
  const STEPS = ['pickup_area', 'dropoff_area', 'vehicle', 'time', 'customer_name', 'customer_phone', 'pay'];
  /* ما يُعرض من أنواع المركبة في اللوحة (`domain.js`). الأوّلان يُسأل عنهما،
     والباقي لا يأتي إلّا من كلامٍ يذكره */
  const CAR = { sedan: 'صالون', suv: 'جيب', van: 'فان', reefer: 'مبرّدة', bike: 'دراجة' };
  const PAY = { cash: 'كاش', knet: 'رابط كي نت' };
  /* سؤالان بزرّين: `values` ما يُعرض ومقابلُه في اللوحة، و`say` ما يُرسل */
  const PICKS = {
    vehicle: { values: { 'صالون': 'sedan', 'جيب': 'suv' }, say: (o) => `سيارة ${o}` },
    pay: { values: { 'كاش': 'cash', 'رابط كي نت': 'knet' }, say: (o) => o },
  };

  /* السؤال بصيغةٍ يفهمها المستخرِج إذا أُجيب بمثلها — القالب جزء من العقد */
  const ASK = {
    customer_name: '<b>ما اسمك؟</b><span class="vo-msg__aside">قل مثلًا: اسمي نورة</span>',
    customer_phone: '<b>ما رقم هاتفك؟</b><span class="vo-msg__aside">قل مثلًا: رقمي ٩٩٠٠٠٠٠٠</span>',
    pickup_area: '<b>من أين نستلم؟</b><span class="vo-msg__aside">قل مثلًا: الاستلام من السالمية قطعة ٤</span>',
    dropoff_area: '<b>إلى أين نوصّل؟</b><span class="vo-msg__aside">قل مثلًا: التسليم في الجابرية قطعة ٧</span>',
    time: 'متى تريد التوصيل؟',
    vehicle: 'أيّ سيارة تريد؟',
    pay: 'كيف تدفع؟',
  };
  /* الهاتف يُعرض كما يقوله صاحبه: ثمانيةُ أرقامٍ في مجموعتين. و«+٩٦٥٩٩٠٠٠٠٠٠»
     سلسلةٌ من أحد عشر رقمًا لا تُراجَع بنظرة. ومعزولٌ يسارَ الاتجاه، وإلّا
     انقلبت المجموعتان في سطرٍ عربيّ. وغيرُ الكويتيّ يبقى كاملًا. */
  const phone = (v) => {
    const m = /^\+965(\d{4})(\d{4})$/.exec(v || '');
    return `\u2066${arDigits(m ? `${m[1]}\u00A0${m[2]}` : v)}\u2069`;
  };
  /* ما يُقال إقرارًا بما فُهم — تسميةٌ قصيرة لكل حقل */
  const GOT = {
    customer_name: (f) => `الاسم ${f.customer_name}`,
    /* يُعرض الرقم لا يُقال «رقمك»: الإقرار الذي لا يحمل القيمة لا يُمكّن
       من مراجعتها، والرقم أكثر ما يُخطئ فيه التعرّف على الكلام.
       ويُعزل عزلًا صريحًا (U+2066…U+2069) وإلّا وقعت «+» في يمين الرقم
       فقُرئ «٩٦٥…+». وعلامةُ الاتجاه وحدها (U+200E) لا تكفي — قِيس ذلك
       بالبكسل فلم تُغيّر شيئًا. والخطأ ظهر في الصورة لا في النصّ
       المستخرَج، فالنصّ يحمل العلامة والعين ترى الرقم مقلوبًا. */
    customer_phone: (f) => `رقمك ${phone(f.customer_phone)}`,
    pickup_area: (f) => `الاستلام من ${f.pickup_area}${f.pickup_block ? ' قطعة ' + arDigits(f.pickup_block) : ''}`,
    dropoff_area: (f) => `التسليم في ${f.dropoff_area}${f.dropoff_block ? ' قطعة ' + arDigits(f.dropoff_block) : ''}`,
    time: (f) => `الوقت ${f.time}`,
    vehicle: (f) => `السيارة ${CAR[f.vehicle]}`,
    pay: (f) => `الدفع ${PAY[f.pay]}`,
  };
  const arDigits = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

  /* الافتتاح: يحيّي الوكيل أوّلًا ويعرض الخدمة بأزرار، قبل أن يُطلب شيء.
     والكلام هنا وصفٌ لما يفعله الوكيل لا وعدٌ بوقتٍ أو سعر. وينتهي بالسؤال
     الذي تجيبه الأزرار تحته — كان خمسة أسطرٍ والسؤال ضائعٌ في آخرها. */
  const GREETING = 'أهلًا بك في موصول، نربطك بكابتنٍ بسيارةٍ حديثة داخل الكويت.<br>' +
    '<b>ما الخدمة التي تريدها؟</b>';
  const SERVICES = ['توصيل', 'توصيل طلبات'];
  /* رسمتا الخدمتين: سيّارةٌ وطرد. رسمٌ لا حرف، فخطّ الموقع لا يحمل الرموز.
     والسيّارة لا تقول «أفراد» ولا تنفيها — ذلك لم يُحسم. */
  const ICON = {
    'توصيل': '<path d="M5 17H4a1 1 0 0 1-1-1v-4l2.2-4.6A2 2 0 0 1 7 6.3h10a2 2 0 0 1 1.8 1.1L21 12v4a1 1 0 0 1-1 1h-1M9 17h6M3 12h18"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    'توصيل طلبات': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5"/>',
    /* الصالون بصندوقٍ خلفيّ منخفض، والجيب سقفُه ممتدٌّ إلى آخره */
    'صالون': '<path d="M5 17H3v-4l4-1 3-4h5l3 4 3 1v4h-2M9 17h6M7 12h11M12 8v4"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    'جيب': '<path d="M5 17H3V7a1 1 0 0 1 1-1h11l3 5 3 1v5h-2M9 17h6M3 11h15M10 6v5"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    'كاش': '<path d="M3 7h18v10H3zM6.5 12h.01M17.5 12h.01"/><circle cx="12" cy="12" r="2.5"/>',
    'رابط كي نت': '<path d="M10 14a4 4 0 0 0 5.700.300l3-3a4 4 0 0 0-5.600-5.700L11.500 7.200M14 10a4 4 0 0 0-5.700-.300l-3 3a4 4 0 0 0 5.600 5.700l1.600-1.600"/>',
  };

  /* المكانان يُسأل عنهما بالأزرار: المحافظة ثم المنطقة. و`say` ما يُرسل حين
     تُختار المنطقة — هو نفسه ما يكتبه الزبون، فيمرّ على المستخرِج نفسه. */
  const PLACE = {
    pickup_area: { ask: 'من أين نستلم؟', say: (a) => `الاستلام من ${a}` },
    dropoff_area: { ask: 'إلى أين نوصّل؟', say: (a) => `التسليم في ${a}` },
  };
  /* المحافظات والمناطق من الخادم (`/api/public/areas`) لا من نسخةٍ في الصفحة.
     فإن تعذّر تحميلها يُسأل الزبون نصًّا كما كان. و`SAY` ما يُرسل عن الاسم
     الملتبس بدل اسمه («السالمي» ← «السالمي الجهراء»). */
  let GOVS = null, SAY = {};

  /* ما يُكتب نائبًا في المساحة وهي تنتظر جوابًا بعينه. وتبقى فارغةً في
     الافتتاح: الصفحة هناك كلمةٌ واحدة. */
  const PLACEHOLDER = {
    pickup_area: 'أو اكتب المنطقة',
    dropoff_area: 'أو اكتب المنطقة',
    time: 'أو اكتب وقتًا آخر',
    vehicle: 'أو اكتب: صالون أو جيب',
    pay: 'أو اكتب: كاش أو كي نت',
    customer_name: 'اسمك',
    customer_phone: 'رقم هاتفك',
    done: 'أضف أيّ تنبيه',
  };

  /* حين لا يصل من الدورة شيء: يُقال ذلك صراحةً ومعه المثال — لا يُعاد
     السؤال بنصّه. الزبون الذي يرى سؤاله نفسه خمس مرّات يظنّ الآلة معطوبة،
     والذي يُقال له «ما وصلني رقم» يعرف أنّ عليه أن يكتبه بصيغةٍ أخرى. */
  const MISSED = {
    customer_name: 'ما وصلني اسم. اكتبه هكذا: <b>اسمي نورة</b>',
    customer_phone: 'ما وصلني رقم هاتف. اكتبه بأرقامه: <b>٩٩٠٠٠٠٠٠</b>',
    pickup_area: 'ما وصلتني منطقة استلام. اكتبها هكذا: <b>من السالمية قطعة ٤</b>',
    dropoff_area: 'ما وصلتني منطقة تسليم. اكتبها هكذا: <b>إلى الجابرية قطعة ٧</b>',
    time: 'ما وصلني الوقت. اختره، أو اكتبه هكذا: <b>الساعة ٥ العصر</b>',
    vehicle: 'ما وصلني نوع السيارة. اختره:',
    pay: 'ما وصلتني طريقة الدفع. اخترها:',
  };
  /* والمكان حين تكون أزراره حاضرة: يُدلّ عليها لا على صيغةٍ تُكتب */
  const MISSED_PLACE = 'ما عرفت هذه المنطقة. اخترها من القائمة:';

  /* الصيغة المختصرة حين يُعاد السؤال نفسه بعد جواب عن سؤال الزبون */
  const ASK_SHORT = {
    customer_name: 'ولنكمل طلبك: ما اسمك؟',
    customer_phone: 'ولنكمل: ما رقم هاتفك؟',
    pickup_area: 'ولنكمل: من أين نستلم؟',
    dropoff_area: 'ولنكمل: إلى أين نوصّل؟',
    time: 'ولنكمل: متى تريد التوصيل؟',
    vehicle: 'ولنكمل: أيّ سيارة تريد؟',
    pay: 'ولنكمل: كيف تدفع؟',
  };
  /* الجواب القصير يُغلَّف بعنوان الحقل المنتظَر («السالمية» ← «الاستلام من
     السالمية»)، والتغليف **في الخادم** لا هنا: هو قرارٌ يسبق القراءة، ولو
     وقع في المتصفّح أوّلًا لصار سؤالُ الزبون «كم سعر التوصيل؟» كلامًا
     معنونًا «اسمي كم سعر التوصيل» فلا يُعرف سؤالًا بعدها. الخادم يقرّر
     أوّلًا: سؤالٌ يُجاب، أو كلامُ طلبٍ يُغلَّف — ويردّ في `accepted` ما ضمّه
     فعلًا لنحفظه كما استُعمل. */

  /* حالةُ طلبٍ لم يبدأ: منها تُبنى الصفحة أوّلًا، وإليها تعود مع «طلبٌ آخر» */
  const fresh = () => ({
    utterances: [],     // ما ضمّه الخادم إلى **الطلب**، بترتيبه
    /* وما قاله الزبون كلّه — بما فيه أسئلته. وهما ليسا واحدًا: السؤال
       يُجاب ولا يدخل الطلب (وذاك صواب، وإلّا صار «كم السعر؟» عنوانًا)،
       لكنّه من كلام الزبون، والمكتب يقرأ الحديث لا الحقول. وكان المُرسَل
       `utterances` فكان الوعد «حديثك كلّه وصل» أوسع من الواقع. */
    said: [],
    known: {},          // ما امتلأ حتى الدورة الماضية — ليُقال الجديد وحده
    values: {},         // قيمُ ما امتلأ — ليُقال المصحَّح كما يُقال الجديد
    parsed: null,       // آخر ردّ تحليل
    pendingField: null, // الحقل الذي سُئل عنه آخرًا — لتغليف الجواب القصير
    sending: false,
    busy: false,        // جولةٌ قائمة: ما يُكتب بعدها ينتظر دورَه
    queue: [],          // ما قيل والجولة قائمة
    service: '',        // نوع الخدمة كما اختاره الزبون بالزرّ
    pin: null,          // موقع الزبون إن شاركه: { side, lat, lng, area }
    time: '',           // وقت التوصيل: اختاره بالزرّ أو كتبه
    typeIt: {},         // مكانٌ اختير بالزرّ فلم يُفهم: يُسأل عنه نصًّا
    extra: [],          // ما كُتب ولا سطر له في البطاقة: يُعرض فيها بلفظه
    added: false,       // ضُمّ إليها شيءٌ في هذه الجولة: يُقال مرّةً ثمّ يُطفأ
    complete: false,    // قيل «اكتمل الطلب» مرّةً، فلا يُعاد بنصّه
    unsent: [],         // ما سقط إرسالُه، بترتيبه: لا يضيع ولا يُقدَّم عليه لاحقُه
    failNote: null,     // فقاعةُ السقوط وفيها زرُّ الإعادة
    stuck: 0,           // كم مرّةً أُعيد السؤال نفسه بلا جديد
  });
  const state = fresh();

  /* ------------------------------ العرض ------------------------------ */

  /* `extra` عنصرٌ يُلحق بالفقاعة **قبل** أن يُمرَّر إليها. كانت الأزرار تُلحق
     بعد التمرير، فيُمرَّر إلى سطر السؤال وحده وتنزل أزراره خلف الملتقط: قِيس
     على ٣٩٠px فكان الظاهر منها **صفرًا** من واحدٍ وثلاثين. */
  function bubble(kind, html, extra = null, still = false, sound = 'reply') {
    chat.hidden = false;
    const div = document.createElement('div');
    div.className = `vo-msg vo-msg--${kind}`;
    div.innerHTML = html;
    if (extra) div.append(extra);
    if (!still) hold();
    chat.append(div);
    if (kind === 'agent' && !still && sound) sfx.play(sound);
    if (kind === 'agent' && !still && !calm.matches) {
      typeOut(div, extra, div.previousElementSibling?.classList.contains('vo-msg--user') ? 140 : 0);
    }
    if (!still) reveal(div);
    return div;
  }

  /* **الردّ يُكتب كلمةً كلمة.** الكلماتُ لا الحروف: الحرف العربيّ يتبدّل شكله
     حين يتّصل بما بعده فيرتجف. والفقاعةُ بحجمها التامّ من أوّلها فلا يتحرّك
     شيء، والأزرارُ والروابط حاضرةٌ من فورها فلا يبطؤ الطلب.

     **ولا يُمسّ النصّ بعد إدراجه**: الحديثُ منطقةٌ حيّة، وإعادةُ تركيبه حين
     تتمّ الكتابة تجعل قارئ الشاشة يقرأ الردّ مرّتين. */
  let typedUntil = 0;
  function typeOut(div, extra, after) {
    const walk = document.createTreeWalker(div, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (extra?.contains(n) || n.parentElement.closest('button, a') || !n.data.trim()
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const texts = [], words = [];
    while (walk.nextNode()) texts.push(walk.currentNode);
    for (const t of texts) {
      /* المسافةُ غير الفاصلة تبقى في كلمتها: الهاتف مجموعتان لا تنفصلان */
      t.replaceWith(...t.data.split(/([ \t\r\n]+)/).filter(Boolean).map((part) => {
        if (!part.trim()) return part;
        const s = document.createElement('span');
        s.className = 'vo-word';
        s.textContent = part;
        words.push(s);
        return s;
      }));
    }
    if (!words.length) return;
    /* **ولا ينتظر أكثر من ثانيةٍ ونصف**: من أرسل رسائلَ متتابعةً تراكم
       انتظارُها فبقيت فقاعةُ آخرِها فارغةً إحدى عشرة ثانية */
    const now = performance.now(), start = Math.min(Math.max(now + after, typedUntil), now + 1500);
    const step = Math.min(110, 1500 / words.length);   // والطويلُ لا يتجاوز ثانيةً ونصفًا
    const every = Math.ceil(70 / step);                // ونقرةُ الكتابة لا تتزاحم
    words.forEach((s, i) => {
      const at = Math.round(start - now + i * step);
      s.style.animationDelay = `${at}ms`;
      s.style.setProperty('--d', `${at}ms`);           // ومؤشّرُ الكتابة معها (site.css)
      s.style.setProperty('--step', `${Math.round(step)}ms`);
      if (i % every === 0) setTimeout(() => { if (div.isConnected && !chat.hidden) sfx.play('key'); }, at);
    });
    typedUntil = start + words.length * step;          // التالي يبدأ بعده
  }

  /* ما يسعه ما فوق الملتقط يُؤتى به كاملًا، وما يطول عنه يُبدأ من أوّله:
     السؤال قبل أزراره.

     **والحديث ينزلق ولا يقفز.** كان ما يتبدّل (أزرارٌ تذهب، قائمةٌ تطول، بطاقةٌ
     تظهر) ينقل الفقاعات في إطارٍ واحد: قِيس ٣٢٥px عند اختيار منطقة و٦٣٥ عند
     اكتمال الطلب. فيُحفظ موضع كلٍّ **قبل** التبديل (`hold`)، ثم يُمرَّر دفعةً
     واحدة، ثم يُحرَّك كلٌّ من موضعه القديم إلى الجديد. */
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let held = null, target = null, flight = null;
  let kb = 0;                           // ما غطّته لوحةُ المفاتيح من الصفحة (`lift`)
  const movers = () => [...chat.children, composer, card]
    .filter((el) => el.offsetParent && !el.classList.contains('is-bar'));
  function hold() {
    if (held) return;
    held = new Map(movers().map((el) => [el, el.getBoundingClientRect().top]));
    requestAnimationFrame(glide);
  }
  function reveal(el) { hold(); target = el; }
  function glide() {
    const was = held, el = target;
    held = target = null;
    if (el?.isConnected) {
      const room = innerHeight - kb - topHeight() - composer.offsetHeight - stuckBar() - 24;
      el.scrollIntoView({ block: el.offsetHeight > room ? 'start' : 'nearest', behavior: 'instant' });
    }
    /* وصل ردٌّ والانزلاق جارٍ: يُلغى قبل القياس، وإلّا قِيس الموضع بإزاحته.
       و`held` أُخذ من موضعها المرئيّ فيكمل منه. */
    for (const m of movers()) m.getAnimations().forEach((a) => { if (a.id === 'glide') a.cancel(); });
    if (calm.matches) return;
    let shift = 0;                              // الجديدُ يدخل مع ما فوقه
    for (const m of movers()) {
      const d = was.has(m) ? was.get(m) - m.getBoundingClientRect().top : m === composer ? 0 : shift;
      if (m.parentNode === chat) shift = d;
      if (flight && !was.has(m) && m.classList.contains('vo-msg--user')) {
        fly(m, flight);
        flight = null;
        continue;
      }
      if (Math.abs(d) < 2) continue;
      const a = m.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }],
        { duration: Math.min(380, 220 + Math.abs(d) * 0.25), easing: 'cubic-bezier(.3,0,.2,1)' });
      a.id = 'glide';
      /* البطاقةُ لا تُضغط وهي تتحرّك: من قصد «أرسل» قبل وصوله وقع على سطرٍ فيها */
      if (m === card) {
        card.style.pointerEvents = 'none';
        a.onfinish = a.oncancel = () => { card.style.pointerEvents = ''; };
      }
    }
    flight = null;                              // اختيارٌ لم يصر ردًّا (محافظةٌ تفتح مناطقها)
  }

  /* **البطاقةُ المختارة تصير ردَّك**: تنطلق فقاعتُك من موضعها وبلونها وتستقرّ
     في مكانها من الحديث، فيُرى أين ذهب ما ضُغط. */
  function fly(msg, { rect, color }) {
    const to = msg.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - (to.left + to.width / 2);
    const dy = rect.top + rect.height / 2 - (to.top + to.height / 2);
    msg.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(1.08)`, backgroundColor: color, opacity: 1 },
      { transform: 'none', backgroundColor: getComputedStyle(msg).backgroundColor, opacity: 1 },
    ], { duration: 320, easing: 'cubic-bezier(.3,0,.2,1)' }).id = 'flight';
  }

  /* النصّ النائب يتبع السؤال، والتركيز معه على جهازٍ له لوحة مفاتيح. وعلى
     اللمس لا يُركَّز: لوحةٌ تقفز في وجه الزبون تغطّي ما سُئل عنه. */
  const desk = matchMedia('(hover: hover) and (pointer: fine)');
  /* **الاسم والرقم بحقليهما.** المساحة لا تعرض على صاحبها اسمه ولا رقمه
     المحفوظين، ولا تفتح له لوحة الأرقام، فيحلّ محلّها عند كلٍّ من السؤالين
     حقلُه. وما يُكتب يبقى في أيّها ظهر. */
  const telBox = $('voTel'), nameBox = $('voName');
  const OWN = { customer_name: nameBox, customer_phone: telBox };
  const box = () => Object.values(OWN).find((b) => !b.hidden) || input;
  function keyboard(field) {
    const from = box(), to = OWN[field] || input;
    /* من في منتصف جملةٍ لا تُبدَّل لوحتُه تحت أصابعه */
    if (to === from || (to !== input && from.value.trim())) return;
    to.hidden = false;
    to.value = from.value; from.value = '';
    /* التركيز ينتقل قبل الإخفاء، وإلّا انطوت لوحة المفاتيح */
    if (document.activeElement === from) to.focus({ preventScroll: true });
    from.hidden = true;
    unsuggest();
    publishHeight();          // زرُّ «إرسال» يظهر مع حقل الرقم فيطول الملتقط
  }
  function expect(field, focus = false) {
    keyboard(field);
    input.placeholder = nameBox.placeholder = telBox.placeholder = PLACEHOLDER[field] || '';
    if (focus && desk.matches) box().focus({ preventScroll: true });
  }

  /* **على لوحة المفاتيح يكتب من غير أن ينقر**: اختيارُ زرٍّ يُذهب التركيزَ مع
     الزرّ، فكانت الحروفُ بعده تضيع. والمسافةُ تبقى لتمرير الصفحة، ومن تنقّل
     بـTab إلى زرٍّ فتركيزُه في محلّه لا يُؤخذ. */
  addEventListener('keydown', (e) => {
    const lost = !document.activeElement || document.activeElement === document.body || document.activeElement === $('main');
    if (!lost || !desk.matches || e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    box().focus({ preventScroll: true });
  });

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* لماذا لا تُؤخذ النواقص من `missing` كما تأتي؟
     لأن غيابها ليس اكتمالًا. قِيس ذلك: من دخل فسأل سؤالين ولم يُملِ طلبًا،
     صار الحديثُ الذي يخصّ الطلب فارغًا، فردّ المستخرِج نقصًا واحدًا هو
     «لا نصّ» — وهو ليس من الحقول الأربعة، فخلت القائمة، فأعلن الوكيل
     «اكتمل الطلب» وأظهر زرّ الإرسال على طلبٍ لا شيء فيه. الاكتمال يُقاس
     بحضور الأربعة لا بغياب شكواها. */
  const WHY = {
    customer_name: 'لم يُذكر اسم صاحب الطلب',
    customer_phone: 'لم يُذكر رقم هاتف كويتي واضح',
    pickup_area: 'لم تُذكر منطقة الاستلام بين مناطق الكويت',
    dropoff_area: 'لم تُذكر منطقة التسليم بين مناطق الكويت',
    time: 'لم يُذكر وقت التوصيل',
    vehicle: 'لم يُذكر نوع السيارة',
    pay: 'لم تُذكر طريقة الدفع',
  };
  /** ما عُرف حتى الآن: حقولُ الخادم، ومعها الوقت المحفوظ هنا */
  const facts = () => ({ ...((state.parsed && state.parsed.fields) || {}), time: state.time });

  function gaps() {
    const p = state.parsed || {};
    const f = facts();
    const said = p.missing || [];
    return STEPS.filter((k) => !f[k])
      .map((k) => said.find((m) => m.field === k) || { field: k, why: WHY[k] });
  }

  /**
   * البطاقة **رحلةٌ لا قائمة**: من أين، إلى أين، ثم ما يخصّها.
   *
   * كانت تسرد ما وصل بترتيب المستخرِج (الاسم قبل المكان)، وتفتتح بأربع
   * شكاوى برتقاليّة عمّا لم يُسأل عنه الزبون بعد. فصار النقص سطرًا هادئًا
   * يقول ما بقي، وصار لكلّ سطرٍ **«تغيير»**: التصحيح كان ممكنًا لمن يعرف أن
   * يكتبه، ولا شيء في الصفحة يقول إنّه ممكن.
   */
  const LABEL = {
    pickup_area: 'الاستلام', dropoff_area: 'التسليم', vehicle: 'السيارة', time: 'الوقت',
    service: 'الخدمة', customer_name: 'الاسم', customer_phone: 'الهاتف', pay: 'الدفع', pin: 'موقعك',
  };
  const place = (f, side) => [f[`${side}_area`],
    /* «قطعة» ورقمُها لا يفترقان: على ٣٢٠px كان الرقم ينزل وحده إلى سطر */
    f[`${side}_block`] && `قطعة\u00A0${arDigits(f[`${side}_block`])}`, f[`${side}_street`]].filter(Boolean).join('، ');
  const VALUE = {
    pickup_area: (f) => place(f, 'pickup'),
    dropoff_area: (f) => place(f, 'dropoff'),
    /* الساعة وفترتها لا يفترقان عند طيّ السطر: «٥» وحدها في آخره لا تُقرأ */
    time: (f) => f.time.replace(/([0-9٠-٩]) (?=\S+$)/, '$1\u00A0'),
    service: () => state.service,
    vehicle: (f) => CAR[f.vehicle],
    pay: (f) => PAY[f.pay],
    customer_name: (f) => f.customer_name,
    /* معزولٌ كما في `GOT`، وإلّا وقعت «+» في غير طرفها */
    customer_phone: (f) => phone(f.customer_phone),
  };

  function row(key, f) {
    const has = key === 'service' ? state.service : f[key];
    const stop = !!PLACE[key];
    if (!has && !stop && key !== 'service') return '';
    const value = has ? VALUE[key](f) : (stop ? 'لم يُحدَّد بعد' : 'لم تُختر');
    /* المكان الفارغ لا زرّ له: الوكيل يسأل عنه في موضعه من الحديث */
    const act = has ? 'تغيير' : (stop ? '' : 'اختيار');
    return `<li class="${stop ? 'is-stop' : 'is-fact'}${has ? '' : ' is-empty'}">
      <span class="vo-card__label">${LABEL[key]}</span>
      <span class="vo-card__value">${esc(value)}</span>
      ${act && `<button type="button" class="vo-card__edit" data-edit="${key}"
        aria-label="${act} ${LABEL[key]}">${
          has ? '<span class="vo-card__go" aria-hidden="true"></span>' : act}</button>`}</li>`;
  }

  function renderCard() {
    hold();
    const p = state.parsed, f = facts();
    bindPin(f);
    /* لا بطاقة حتى يُعرف شيءٌ من الطلب: قبلها ليس فيها إلّا ما ينقصها */
    if (!STEPS.some((k) => f[k])) { card.hidden = true; syncCard(); return; }
    card.hidden = false;
    const left = gaps().map((m) => LABEL[m.field]);
    /* وما فهمه الخادم ممّا لا سطر له (مبلغ، ملاحظة، شارع…) يُعرض كما قاله */
    /* والشارع في سطر مكانه — إلّا أن يُسمع بلا منطقة، فيبقى سطرًا وحده */
    const known = [...Object.values(LABEL), 'المركبة',     // سطرُها «السيارة»
      f.pickup_area && 'شارع الاستلام', f.dropoff_area && 'شارع التسليم'];
    const more = ((p && p.heard) || []).map((h) => h.split(/:\s*(.*)/s))
      .filter(([label]) => !known.includes(label))
      .map(([label, value]) => `<li><span class="vo-card__label">${esc(label)}</span>
        <span class="vo-card__value">${esc(value || '')}</span></li>`);
    heardEl.innerHTML = ['pickup_area', 'dropoff_area', 'vehicle', 'time', 'service', 'customer_name', 'customer_phone', 'pay']
      .map((k) => row(k, f)).concat(more, pinRow(left.length)).join('');
    missingEl.textContent = left.length ? `بقي: ${left.join('، ')}` : '';
    missingEl.hidden = !left.length;
    submitBtn.hidden = left.length !== 0;
    if (state.extra.length) {
      noteEl.innerHTML = 'ويصل المكتب كما كتبته:' + state.extra.map((x) => `<q>${esc(x)}</q>`).join('');
    } else noteEl.textContent = NOTE;
    noteEl.hidden = submitBtn.hidden && !state.extra.length;
    paintVoice();
    paintBar(f);
    syncCard();
  }

  /* **على الهاتف يصير الملخّص سطرَ رحلةٍ في أعلى الشاشة ما دام الطلب ناقصًا.**
     كان تحت السؤال فيختفي خلف الملتقط: ظهر منه ٧٨ من ٢٢٩px عند سؤال الوقت،
     وصفرٌ عند الساعات. ومتى اكتمل عاد بطاقةً كاملة في آخر الحديث وبقي كذلك،
     ولو فُتح «تغيير»: طيُّها يُخفي زرَّ الإرسال عمّن عدل عن التغيير. */
  function paintBar(f) {
    /* اسمُ المنطقة وحده: القطعةُ والشارع في المفتوح، وبهما كان الاسم ينكسر */
    const stop = (k) => `<span class="vo-card__stop${f[k] ? '' : ' is-empty'}"><span class="sr-only">${
      LABEL[k]}: </span><span>${esc(f[k] || 'لم يُحدَّد بعد')}</span></span>`;
    barBtn.innerHTML = `<span class="sr-only">طلبك </span><span class="vo-card__route">${
      stop('pickup_area')}${stop('dropoff_area')}</span>${
      f.time ? `<span class="vo-card__when">${esc(VALUE.time(f))}</span>` : ''}`;
  }
  const barHeight = () => (card.classList.contains('is-bar') ? barBtn.offsetHeight : 0);
  /* الترويسةُ ثابتة (site.css) إلّا على ما لا يتّسع لها: عليها يقف السطرُ تحتها
     وتُحسب هوامش التمرير */
  const topBar = document.querySelector('.vo-top');
  const topHeight = () => (getComputedStyle(topBar).position === 'sticky' ? topBar.offsetHeight : 0);
  const publishTop = () => document.documentElement.style.setProperty('--top-h', `${topHeight()}px`);
  /* وسطرُ الرحلة مثلُها: على المقصَّرة يمضي مع الصفحة فلا يُحسب له مكان */
  const stuckBar = () => (getComputedStyle(card).position === 'sticky' ? barHeight() : 0);
  publishTop();
  addEventListener('resize', publishTop);
  function openBar(on) {
    card.classList.toggle('is-open', on);
    barBtn.setAttribute('aria-expanded', String(on));
  }
  function syncCard() {
    const bar = !card.hidden && !wide.matches && gaps().length > 0;
    card.classList.toggle('is-bar', bar);
    if (!bar) openBar(false);
    /* عليه تُحسب هوامش التمرير: ما يُؤتى به لا يقع تحت السطر */
    document.documentElement.style.setProperty('--bar-h', `${barHeight()}px`);
  }
  wide.addEventListener('change', syncCard);
  barBtn.addEventListener('click', () => openBar(!card.classList.contains('is-open')));
  addEventListener('click', (e) => { if (!card.contains(e.target)) openBar(false); });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !card.classList.contains('is-open')) return;
    openBar(false);
    barBtn.focus();
  });
  const NOTE = noteEl.textContent.replace(/\s+/g, ' ').trim();

  /**
   * **ما كُتب ولا سطر له يُعرض بلفظه.**
   *
   * قِيس: «من السالمية قطعة ٤ شارع ١٢ منزل ٨» تُظهر البطاقة منها القطعة
   * وحدها. والشارع والمنزل يصلان المكتب في نصّ الحديث (لا يُخمَّن لهما
   * حقل)، لكنّ الزبون لا يرى ذلك فيعيد كتابتهما أو يظنّهما ضاعا. وكانت تحت
   * البطاقة جملةٌ تَعِد بأنّ كلّ ما قاله يصل؛ فصار الوعد كلامَه نفسه.
   */
  const DETAIL = new Set(['شارع', 'جاده', 'منزل', 'بيت', 'قسيمه', 'عماره', 'بنايه', 'برج',
    'مبني', 'دور', 'طابق', 'شقه']);
  const words = (s) => plain(s).split(/[\s،,.]+/).filter(Boolean);
  function keepWords(raw, before, same, clock) {
    const f = state.parsed.fields, was = (before && before.fields) || {};
    /* من بدّل المنطقة ذهب عنوانها القديم معها: لا يُعرض شارعُ مكانٍ تُرك */
    for (const k of ['pickup_area', 'dropoff_area']) {
      if (was[k] && f[k] !== was[k]) state.extra = state.extra.filter((x) => !x.includes(was[k]));
    }
    const shown = words(`${f.pickup_street || ''} ${f.dropoff_street || ''}`);
    const address = words(raw).some((w) => DETAIL.has(w.replace(/^و?(?:ال)?/, '')) && !shown.includes(w));
    const remark = same && !clock && !gaps().length && words(raw).length > 1;
    if ((address || remark) && !state.extra.includes(raw)) { state.extra.push(raw); state.added = true; }
  }

  /**
   * **يقول ما فهم قبل أن يسأل عمّا بقي.**
   *
   * كان يسأل ولا يقرّ: قِيس حوارٌ واقعيّ فقال الوكيل «ولنكمل: ما رقم هاتفك؟»
   * **خمس مرّات متتالية** — والزبون في أثنائها أعطى الاستلام، وسأل عن السعر،
   * وأعطى التسليم، وقال اسمه. كلُّ ذلك وصل وامتلأت به البطاقة، ولم يقل
   * الوكيل عنه كلمة. فالزبون لا يدري أوصل كلامُه أم ضاع، فيعيده أو ينصرف.
   *
   * ويُقال ما جدّ في هذه الدورة وحدها لا ما امتلأ من قبل: تكرارُ المعروف
   * ثرثرة، والجديدُ وحده خبر.
   */
  function acknowledge(quiet = '') {
    const f = facts();
    /* الجديد **والمصحَّح** كلاهما خبر. كان يُقارَن الحضورُ وحده (فارغ ←
       ممتلئ)، فمن قال «لا، اسمي فهد» بعد «بدر» رأى الوكيل يمضي إلى
       «اكتمل الطلب» ولا يذكر التصحيح بكلمة. والتصحيح أولى بالإقرار من
       الجديد: صاحبه يعرف أنّ شيئًا فُهم خطأً، وينتظر أن يرى أنّه صُحّح.

       ويُقارَن **نصُّ الإقرار** لا قيمةُ الحقل، فتُلتقط القطعةُ أيضًا:
       من قال «السالمية» ثمّ «السالمية قطعة ٤» أضاف شيئًا يستحقّ أن يُقال،
       واسم المنطقة لم يتغيّر. */
    const line = (k) => (f[k] ? GOT[k](f) : null);
    const gained = STEPS.filter((k) => f[k] && line(k) !== state.values[k]);
    for (const k of STEPS) state.values[k] = line(k);
    if (!gained.length) return false;
    /* `quiet` ما اختاره بالزرّ ففُهم كما هو: فقاعتُه تقوله، وإعادته بعدها
       بلفظها ثرثرة. والإقرار لما كُتب وقيل، ففيه يقع الخطأ. */
    const news = gained.filter((k) => k !== quiet);
    if (news.length) bubble('agent', 'تمام — ' + esc(news.map((k) => GOT[k](f)).join('، ')) + '.');
    return true;
  }

  function nextQuestion(gained) {
    settle();
    const missingReq = gaps();
    if (!missingReq.length) {
      state.pendingField = null;
      /* مرّةً بتمامها، وبعدها بما وقع: من أضاف تنبيهًا بعد الاكتمال كان يُجاب
         بالجملة نفسها حرفيًّا، ولا يُقال له إنّ ما أضافه وصل. */
      bubble('agent', !state.complete
        ? 'اكتمل الطلب. راجع الملخّص ثم اضغط <b>«أرسل الطلب إلى موصول»</b>.'
        : state.added ? 'أضفته إلى طلبك، وهو جاهز للإرسال.' : 'طلبك جاهز للإرسال.');
      state.complete = true; state.added = false;
      expect('done');
      /* ويُؤتى بالزرّ إلى العين. الملتقط ملتصقٌ بأسفل الشاشة، وقياسٌ على
         ٣٢٠px وجد الزرّ خلفه تمامًا (٩١٧–٩٧٢ تحت ملتقطٍ يبدأ عند ٨٨٧):
         يقول الوكيل «اضغط أرسل» والزرّ غير مرئيّ ولا مضغوط، ولا يعرف
         الزبون أنّ عليه أن يمرّر. و‎scroll-margin يوقفه فوق الملتقط. */
      reveal(submitBtn);
      return;
    }
    /* سؤالٌ معه اقتراح «هل تقصد؟» يتقدّم: جوابه ضغطة زرّ، وتركُه معلّقًا
       يجعل الزبون يجيب عن غيره والخطأ باقٍ. */
    const m = missingReq.find((x) => x.hint || x.choices) || missingReq[0];
    /* المكان والوقت يُسألان بالأزرار. ومن اختار منطقةً بالزرّ فلم تُفهم يُسأل
       عنها نصًّا بعدها — وإلّا دار السؤال على نفسه بأزرارٍ لا تنفع. */
    const byButtons = !m.hint && !m.choices
      && (m.field === 'time'
        || PICKS[m.field] || (PLACE[m.field] && GOVS && !state.typeIt[m.field]));
    /* سؤالٌ يتكرّر حرفيًّا يُختصر. الزبون الذي يسأل سؤالين قبل أن يُملي
       طلبه كان يرى «ما اسمك؟ قل مثلًا: اسمي نورة» مرّتين بنصّها — والتكرار
       الحرفيّ يقرأ كعطب لا كإلحاح. والنواقص باقية في البطاقة على أي حال. */
    const again = state.pendingField === m.field && !m.hint;
    /* «العالق» من حاول أن يجيب فلم يُفهم — لا من سأل سؤالًا فأُجيب.
       قِيس حوارٌ سأل فيه الزبون عن السعر والتغطية والوقت، فقيل له بعد
       ثالث سؤال «وإن تعذّر: راسلنا على واتساب» — وهو لم يتعثّر في شيء،
       إنّما كان يستطلع قبل أن يطلب. فالسؤال لا يُعدّ تعثّرًا. */
    const asked = !!(state.parsed && (state.parsed.answer || state.parsed.unanswered));
    state.stuck = again && !gained && !asked ? (state.stuck || 1) + 1 : 1;
    state.pendingField = m.field;
    /* ثلاث حالات لا واحدة: سؤالٌ أوّل، وسؤالٌ يُعاد وقد وصل شيءٌ غيره
       (فيُختصر)، وسؤالٌ يُعاد ولم يصل شيء (فيُقال إنّه لم يصل).
       و«ما وصلني اسم» لا تُقال لمن سأل سؤالًا: هو لم يحاول أن يجيب، فاتّهامه
       بأنّه أجاب بما لا يُفهم عتبٌ في غير موضعه. تُختصر له وحدها. */
    let html = (byButtons && PLACE[m.field] ? PLACE[m.field].ask : ASK[m.field]) || esc(m.why);
    if (again && !gained && !asked) {
      html = (byButtons && PLACE[m.field] ? MISSED_PLACE : MISSED[m.field]) || ASK_SHORT[m.field] || html;
    } else if (again) html = ASK_SHORT[m.field] || html;

    /* **ومن عَلِق مرّتين لا يُترك في الحلقة.**
       قِيس حوارٌ أجاب فيه الزبون بما لا يُفهم مرّتين، فقيل له «ما وصلني
       اسم» بنصّها مرّتين — والجملةُ المعادة حرفيًّا تُقرأ عطبًا لا إلحاحًا،
       ولا تفتح له بابًا. فبعد المرّة الثانية يُذكر طريق الإنسان: الوكيل
       بابُ استقبالٍ لا سدّ، ومن تعذّر عليه أن يُفهمه يجد من يكلّمه.
       والعدّ: الأولى سؤال، والثانية جوابٌ لم يُفهم، والثالثة ثانيه — فعندها
       يُفتح الباب. ولا يُفتح قبلها: أكثرُ من أخطأ مرّةً يصيب في الثانية. */
    if (state.stuck >= 3 && !m.hint && !m.choices) {
      html += `<br><span class="vo-msg__aside">وإن تعذّر: راسلنا على ${WA_LINK} ونكمل معك.</span>`;
    }
    if (byButtons) { (m.field === 'time' ? askTime : PICKS[m.field] ? askPick : askPlace)(html, m.field); return; }

    if (m.hint || m.choices) { askMeant(m); return; }
    bubble('agent', html);
    expect(m.field, true);
  }

  /**
   * «هل تقصد…؟» يأتي من الخادم اقتراحًا لا قيمةً، ويُسأل بأزرارٍ كغيره.
   *
   * و**المحافظة تحت الاسم**: «السالمية» و«السالمي» حرفٌ بينهما، وكانا زرّين
   * متجاورين لا يفرّقهما إلّا السطر الذي فوقهما. والمعروض الاسم، والمُرسل
   * ما يفهمه الخادم بلا التباس — وإلّا عاد السؤال على نفسه بلا نهاية.
   */
  function askMeant(m) {
    const from = m.choiceFrom || m.hintFrom || '';
    const names = m.choices || [m.hint];
    const govOf = (n) => ((GOVS || []).find((g) => g.areas.includes(n)) || {}).name || '';
    const html = m.choices && from ? `أيّ «${esc(from)}» تقصد؟`
      : from ? `«${esc(from)}» ليست من مناطق الكويت. هل تقصد:` : esc(m.why);
    openAsk(html, { kind: 'meant', field: m.field }, () => fill({
      cols: 2,
      options: names.map((n, i) => ({
        label: n, gov: govOf(n), say: (m.choiceValues && m.choiceValues[i]) || n,
      })).concat(GOVS ? [{ label: 'منطقة أخرى' }] : []),
      pick: (o) => {
        if (state.busy) return;
        settle();
        if (o.say) { bubble('user', `أقصد ${esc(o.label)}`); applyHint(from, o.say); return; }
        bubble('user', 'منطقة أخرى');
        /* والكلمة التي لم تُفهم تخرج من الحديث، وإلّا قُرئت مع التي ستُختار */
        if (from) state.utterances = state.utterances.map((u) => u.split(from).join(' '));
        askPlace(PLACE[m.field].ask, m.field);
      },
    }));
  }

  /* --------------------------- الاختيار بالأزرار --------------------------- */

  /**
   * **سؤالٌ واحد مفتوحٌ بأزراره في كلّ حين.**
   *
   * كانت أزرار كلّ سؤالٍ تبقى بعد جوابه معطّلةً في الحديث: واحدٌ وثلاثون
   * للاستلام ومثلها للتسليم، فبلغ طلبٌ واحد ٣٤٦٠ بكسلًا على شاشةٍ طولها ٨٤٤.
   * فيُرفع ما أُجيب، ويبقى السؤال وجوابُه — كما يُقرأ أيّ حديث.
   */
  let open = null;   // { kind, field, wrap, bubble }

  function openAsk(html, { kind, field = null, still = false }, paint) {
    settle();
    const wrap = document.createElement('div');
    wrap.className = 'vo-ask';
    wrap.setAttribute('role', 'group');
    /* السؤال يُقرأ عند ظهوره، والأزرار لا: منطقةٌ حيّة تقرأ على قارئ الشاشة
       واحدًا وثلاثين اسمًا دفعةً قبل أن يختار. يصل إليها بالتنقّل. */
    wrap.setAttribute('aria-live', 'off');
    wrap.setAttribute('aria-label', LABEL[field || kind]);
    open = { kind, field, wrap, bubble: null };
    paint();
    /* السؤال أثقل ما في بطاقته. التحيّة تُثقّل سؤالها بنفسها، وما عداها كان
       بوزن الكلام العاديّ تحت أزرارٍ أثقل منه. */
    open.bubble = bubble('agent', html.includes('<b>') ? html : `<b>${html}</b>`, wrap, still);
    open.bubble.classList.add('vo-msg--ask');
    expect(field);
    /* من يختار بلوحة المفاتيح تُرفع الأزرار من تحته، فيُحمل تركيزه إلى
       السؤال التالي بدل أن يعود إلى أوّل الصفحة. */
    if (lostFocus && document.activeElement === document.body) {
      wrap.querySelector('button').focus({ preventScroll: true });
    }
    lostFocus = false;
  }

  /** رقمُ الطلب الجاري: يزيد مع كلّ بدءٍ جديد، فلا يكتب ردٌّ متأخّر فيه */
  let round = 0, placed = null, maybeSent = false;

  /** يُغلق السؤال المفتوح: تذهب أزراره ويبقى نصّه */
  function settle() {
    if (!open) return;
    lostFocus = keys && open.wrap.contains(document.activeElement);
    hold();
    open.wrap.remove();
    open.bubble.classList.remove('vo-msg--ask');
    open = null;
    expect(null);
  }

  /* آخرُ ما استعمله الزبون: لوحة المفاتيح أم اللمس والفأرة */
  let keys = false, lostFocus = false;
  addEventListener('keydown', () => { keys = true; }, true);
  addEventListener('pointerdown', () => { keys = false; }, true);
  /* سفاري على الآيفون لا يُظهر `:active` إلّا لصفحةٍ تسمع اللمس، فبلا هذا
     لا تنضغط بطاقةٌ تحت الإصبع هناك */
  addEventListener('touchstart', () => {}, { passive: true });

  /* **الاختيار يُرى قبل أن تمضي.** كانت البطاقة تختفي تحت الإصبع في اللحظة
     نفسها فلا يدري صاحبها أيَّها ضغط. لحظةٌ تمتلئ فيها وتخفت أخواتها، ولا
     يُقبل في أثنائها اختيارٌ ثانٍ. ومن طلب تقليل الحركة لا يُنتظَر. */
  const BEAT = 180;
  let picking = false;
  function chosen(card, go, tap) {
    if (picking || state.sending) return;
    /* اللونُ ينتشر من تحت الإصبع. وضغطةُ لوحة المفاتيح بلا موضعٍ فمن الوسط */
    if (tap?.clientX || tap?.clientY) {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--x', `${tap.clientX - r.left}px`);
      card.style.setProperty('--y', `${tap.clientY - r.top}px`);
    }
    navigator.vibrate?.(8);                  // نقرةٌ تُحَسّ حيث يدعمها الجهاز
    sfx.play('tap');
    /* **والسؤالُ التالي جوابُه يُكتب؟ تُفتح اللوحةُ الآن**، في الضغطة نفسها: آيفون
       لا يفتحها لتركيزٍ يأتي بعد مهلةٍ أو بعد ردّ الخادم. ثمّ ينتقل التركيز
       إلى حقل الاسم أو الرقم (`keyboard`) وهي مفتوحة. */
    if (!desk.matches && typedNext(card)) input.focus({ preventScroll: true });
    if (calm.matches) { go(); return; }
    picking = true;
    card.classList.add('is-picked');
    /* سؤالٌ أُغلق أو أُعيد رسمُه في أثنائها: ذهبت البطاقة وذهب اختيارها */
    setTimeout(() => {
      picking = false;
      if (!card.isConnected || state.sending) return;
      flight = { rect: card.getBoundingClientRect(), color: getComputedStyle(card, '::before').backgroundColor };
      go();
      if (!held) flight = null;                 // لا رسمَ منتظَرًا: لا تبقى لرسالةٍ تُكتب لاحقًا
    }, BEAT);
  }

  function typedNext(card) {
    if ('more' in card.dataset || open?.kind === 'meant') return false;   // تتلوه أزرار
    const rest = gaps().filter((m) => m.field !== open?.field);
    const next = rest.find((m) => m.hint || m.choices) || rest[0];   // كترتيب `nextQuestion`
    return !!next && next.field in OWN && !next.hint && !next.choices;
  }

  /** يملأ لوح الأزرار: سطرُ رجوعٍ وعنوانٌ إن وُجدا، ثم الخيارات.
   *  `more` يعلّم ما يفتح قائمةً بعده، و`move` جهةُ دخول اللوح: `in` أو `back`. */
  function fill({ back = null, title = '', options, cols = 3, groups = [], more = null, move = '', foot = null, pick }) {
    const parts = [];
    const make = (cls, text, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = text;
      b.addEventListener('click', fn);
      return b;
    };
    if (back || title) {
      const head = document.createElement('div');
      head.className = 'vo-ask__head';
      if (back) head.append(make('vo-ask__back', back.label, back.go));
      if (title) {
        const s = document.createElement('span');
        s.textContent = title;
        head.append(s);
      }
      parts.push(head);
    }
    const gridOf = (list, n) => {
      const grid = document.createElement('div');
      grid.className = 'vo-ask__grid';
      grid.dataset.cols = n;
      for (const o of list) {
        const b = make('vo-choice', o.label || o, (e) => chosen(b, () => pick(o.value || o), e));
        if (ICON[o]) b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[o]}</svg>`);
        if (more?.(o)) b.dataset.more = '';
        /* الزرّ يعرض الساعة وحدها وفترتُها فوق مجموعتها، وقارئ الشاشة يسمعها
           كاملة. */
        if (o.value) b.setAttribute('aria-label', o.value);
        /* `gov` لا `sub`: الخيارات أغلبها نصوص، و`sub` دالّةٌ قديمة في كلّ نصّ،
           فكان مصدرُها يُطبع تحت كلّ زرّ. */
        if (o.gov) {
          const s = document.createElement('small');
          s.textContent = o.gov;
          b.append(s);
        }
        grid.append(b);
      }
      return grid;
    };
    parts.push(gridOf(options, cols));
    for (const g of groups) {
      const box = document.createElement('div');
      box.className = 'vo-hours';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', g.label);
      const name = document.createElement('span');
      name.className = 'vo-hours__label';
      name.textContent = g.label;
      box.append(name, gridOf(g.options, 6));
      parts.push(box);
    }
    if (foot) parts.push(foot);
    const focused = open.wrap.contains(document.activeElement);
    open.wrap.dataset.move = move;
    if (open.bubble) hold();
    open.wrap.replaceChildren(...parts);
    if (focused && keys) open.wrap.querySelector('.vo-ask__grid .vo-choice').focus({ preventScroll: true });
    if (open.bubble) reveal(open.bubble);
  }

  /* نوع الخدمة والوقت لا حقل لهما في الخادم: سطرٌ في الحديث يقرؤه المكتب.
     ومن غيّرهما يُبدَّل سطرُه في موضعه، فلا يقرأ الموظّف وقتين ويحار. */
  function record(label, value) {
    const line = `${label}: ${value}`;
    const at = state.said.findIndex((s) => s.startsWith(`${label}: `));
    if (at < 0) state.said.push(line); else state.said[at] = line;
  }

  function askService(html, still = false) {
    openAsk(html, { kind: 'service', still }, () => fill({ options: SERVICES, cols: 2, pick: pickService }));
  }

  async function pickService(label) {
    state.service = label;
    record('نوع الخدمة', label);
    hold();
    hero.hidden = true; quick.hidden = false;
    settle();
    /* ارتفاعُ الافتتاح لا يصحب المربّعَ إلى الحديث: كان من كتب ثم محا يبقى
       بمربّعٍ من ثلاثة أسطر */
    if (input.value) grow(); else baseH();
    bubble('user', esc(label));
    renderCard();
    if (state.busy) return;             // جولةٌ قائمة: هي تسأل عمّا بقي
    /* الضغطة قد تسبق قائمة المناطق على شبكةٍ بطيئة. يُنتظر قليلًا بنقاطٍ
       ظاهرة، فإن طال سُئل نصًّا. */
    if (!GOVS) {
      showWaiting();
      await Promise.race([areasReady, new Promise((r) => { setTimeout(r, 3000); })]);
      hideWaiting();
      if (state.busy || open) return;   // كتب شيئًا في أثنائها فتولّته جولتُه
    }
    nextQuestion(true);
  }

  /* --------------------------- السيارة والدفع --------------------------- */

  /* ما يُضغط يمرّ على المستخرِج كالمنطقة، فيعلو على ما قيل قبله ويصل المكتبَ
     في الحديث */
  function askPick(html, field) {
    const { values, say } = PICKS[field];
    openAsk(html, { kind: 'pick', field }, () => fill({
      options: Object.keys(values), cols: 2,
      pick: (o) => {
        settle();
        stopMic();
        input.value = ''; baseH();
        turn(say(o), { field, area: values[o] });
      },
    }));
  }

  /* ------------------------------- المكان ------------------------------- */

  function askPlace(html, field) {
    openAsk(html, { kind: 'place', field }, paintGovs);
  }
  function paintGovs(move) {
    open.gov = null; open.found = false;
    fill({ options: GOVS.map((g) => g.name), cols: 2, more: () => true, move,
      foot: here(sideOf(open.field)), pick: (g) => paintAreas(g, 'in') });
  }
  /* المحافظة تُفتح في موضعها عن مناطقها، ومعها رجوع: من ضغط غير محافظته
     كان لا يجد إلى غيرها سبيلًا. */
  function paintAreas(gov, move) {
    open.gov = gov; open.found = false;
    fill({
      move,
      back: { label: 'المحافظات', go: () => paintGovs('back') },
      title: `مناطق ${gov}`,
      options: GOVS.find((g) => g.name === gov).areas,
      cols: 'many', pick: pickArea, foot: here(sideOf(open.field)),
    });
  }
  function pickArea(area) {
    const { field } = open;
    settle();
    stopMic();
    input.value = ''; baseH();
    turn(PLACE[field].say(SAY[area] || area), { field, area });
  }

  /* ------------------------------- الموقع ------------------------------- */

  /* **«أرسل موقعي الحالي»**: دبّوسٌ يصل المكتبَ والكابتن مع الطلب، ولا يغني
     عن المنطقة — لا خريطةَ عندنا تقرأ اسمها من إحداثيتين، ولا يُرسل موقع
     الزبون إلى خدمةٍ خارجية لتقرأها. دبّوسٌ واحد: المرء في مكانٍ واحد. ولا
     يخرج من الصفحة إلّا مع «أرسل الطلب». */
  const canLocate = 'geolocation' in navigator && window.isSecureContext;
  const SIDE = { pickup: 'الاستلام', dropoff: 'التسليم' };
  const sideOf = (field) => field.split('_')[0];
  const WHYNOT = {
    denied: 'لم تسمح بمشاركة الموقع.',
    failed: 'تعذّر تحديد موقعك.',
    vague: 'موقع جهازك غير دقيق.',
    outside: 'موقعك خارج الكويت.',
  };
  let seeking = '';      // الجهةُ التي ننتظر موقعها، وإلّا فارغ
  let seek = 0;          // رقمُ آخر طلب: ما يتأخّر من سابقه يُهمَل
  let missed = {};       // سببُ آخر تعذّرٍ لجهته

  const asking = (side) => !!open && open.kind === 'place' && sideOf(open.field) === side;
  function stopSeek() { seek++; seeking = ''; missed = {}; }

  function locate(side) {
    const run = ++seek;
    seeking = side; missed = {};
    const end = (why, at) => {
      if (run !== seek) return;
      clearTimeout(giveUp);
      seek++; seeking = '';
      if (state.sending) return;
      const here = asking(side);          // أسؤالُ هذا المكان ما زال مفتوحًا؟
      if (why) missed[side] = why;
      /* من الملوَّح تحت السؤال يُربط بما سيُختار، وإلّا فبالمنطقة المعروفة */
      else state.pin = { side, ...at, area: here ? '' : facts()[`${side}_area`] || '' };
      if (!here) {
        bubble('agent', why ? `${WHYNOT[why]} طلبك يصل بدونه.` : `أُرفق موقعك مع ${SIDE[side]}.`,
          null, false, why ? 'oops' : 'reply');
      }
      redress();
      if (!here && !gaps().length) reveal(submitBtn);
    };
    /* متصفّحٌ داخل تطبيقٍ قد لا يردّ أبدًا، فلا يبقى الزرّ منتظرًا */
    const giveUp = setTimeout(() => end('failed'), 45000);
    redress();
    navigator.geolocation.getCurrentPosition(({ coords: c }) => {
      /* حدود الكويت كما يفحصها الخادم (`nearest.js`) */
      if (c.latitude < 28.45 || c.latitude > 30.15 || c.longitude < 46.5 || c.longitude > 48.55) end('outside');
      else if (c.accuracy > 1500) end('vague');
      else end('', { lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6) });
    }, (e) => end(e.code === 1 ? 'denied' : 'failed'),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  function unpin() { state.pin = null; redress(); }

  /* الدبّوس مربوطٌ بمنطقته: من بدّلها بعده قصد مكانًا آخر، ودبّوسٌ قديم
     يرسل الكابتن إلى غيره */
  function bindPin(f) {
    const pin = state.pin;
    const area = pin && !asking(pin.side) && f[`${pin.side}_area`];
    if (!area) return;
    if (!pin.area) pin.area = area;
    else if (pin.area !== area) {
      state.pin = null;
      bubble('agent', 'تغيّرت المنطقة فأزلت موقعك المرفق.');
    }
  }

  function dress(box) {
    const { side } = box.dataset;
    const btn = box.firstElementChild, note = box.lastElementChild;
    const on = !!state.pin && state.pin.side === side, busy = seeking === side;
    btn.disabled = busy;
    btn.lastElementChild.textContent = busy ? 'نحدّد موقعك…' : on ? 'موقعك مرفق — أزله' : 'أرسل موقعي الحالي';
    note.textContent = on ? (facts()[`${side}_area`] ? 'أُرفق موقعك.' : 'أُرفق موقعك. اختر المنطقة.')
      : missed[side] ? `${WHYNOT[missed[side]]} اختر المنطقة.` : 'يصل مع طلبك إلى المكتب والكابتن.';
  }
  function here(side) {
    if (!canLocate) return null;
    const box = document.createElement('div');
    box.className = 'vo-here';
    box.dataset.side = side;
    box.innerHTML = '<button type="button" class="vo-here__btn"><svg class="ic" aria-hidden="true">'
      + '<use href="#i-pin"></use></svg><span></span></button><p class="vo-here__note" role="status"></p>';
    box.firstElementChild.addEventListener('click', () => {
      if (state.sending) return;
      sfx.play('tap');
      if (state.pin && state.pin.side === side) unpin(); else locate(side);
    });
    dress(box);
    return box;
  }
  function redress() {
    chat.querySelectorAll('.vo-here').forEach(dress);
    renderCard();
  }

  /* ومن كتب طلبه جملةً لم يُسأل عن مكانٍ فلم يرَ الزرّ: سطرٌ في البطاقة
     متى اكتملت */
  function pinRow(left) {
    const pin = state.pin;
    if (!canLocate || (!pin && !seeking && left)) return '';
    const value = seeking ? 'نحدّده…' : pin ? `مرفق مع ${SIDE[pin.side]}` : 'اختياري';
    const act = seeking ? '' : pin ? 'إزالة' : 'إرفاق';
    return `<li class="is-fact${pin ? '' : ' is-empty'}">
      <span class="vo-card__label">موقعك</span>
      <span class="vo-card__value">${value}</span>
      ${act && `<button type="button" class="vo-card__edit" data-edit="pin"
        aria-label="${act} موقعك">${act}</button>`}</li>`;
  }
  function askWhere() {
    openAsk('أين أنت الآن؟', { kind: 'pin' }, () => fill({
      cols: 2, options: ['مكان الاستلام', 'مكان التسليم'],
      pick: (o) => {
        settle();
        bubble('user', `أنا في ${o}`);
        locate(o === 'مكان الاستلام' ? 'pickup' : 'dropoff');
      },
    }));
  }

  /* **الكتابة تُضيّق القائمة وهي تُكتب.** من يعرف منطقته يكتب حرفين أو ثلاثة
     فتظهر، من أيّ محافظةٍ كانت، بلا أن يفتّش في ستّ محافظات. وما لا يطابق
     شيئًا يُبقي القائمة كما كانت: قد يكون سؤالًا يُرسل. */
  const plain = (s) => s.normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  const bare = (s) => plain(s).replace(/\s+/g, '');
  function narrow() {
    if (!open || open.kind !== 'place') return;
    const q = bare(plain(input.value).replace(/^(الاستلام من|التسليم في|من|الي|في)\s+/, ''));
    const core = (s) => bare(s).replace(/^ال/, '');
    const at = (n) => core(n).indexOf(core(q));
    const found = core(q).length < 2 ? [] : GOVS.flatMap((g) => g.areas)
      .filter((n) => bare(n).includes(q))
      .sort((a, b) => (at(a) !== 0) - (at(b) !== 0)).slice(0, 9);
    if (found.length) {
      open.found = true;
      const { gov } = open;
      fill({ title: 'هل تقصد؟', options: found, cols: 2, pick: pickArea });
      open.gov = gov;
    } else if (open.found) {
      if (open.gov) paintAreas(open.gov); else paintGovs();
    }
  }

  /* **اسمُ المنطقة يُكمَّل وهو يُكتب**، في أيّ موضعٍ من الجملة وقبل أيّ سؤال:
     «من السا» ← «السالمية». و`narrow` لا تعمل إلّا وسؤالُ المكان معلَّق وما في
     المساحة اسمٌ وحده، فإذا عرضت قائمتها سكت هذا كي لا يتكرّر. ولا يُكتب شيءٌ
     من نفسه: الضغطةُ وحدها تكتب. */
  /* ما يلتصق بأوّل الاسم. مع أداة التعريف يكفي حرفان بعدها، ودونها ثلاثة:
     بحرفين تصير «من» المنقف. */
  const STUCK = ['', 'و', 'ل', 'ب', 'ع', 'ال', 'وال', 'لل', 'ولل', 'بال', 'عال'];
  /* وما بعد هذه اسمُ شارعٍ أو شخصٍ لا منطقة */
  const NOT_AREA = /(^|\s)(ش|شارع|طريق|جاده|اسمي)\s+$/;
  const stick = (p, name) => (p.replace(/لل$/, 'ل').replace(/ال$/, '') + name).replace(/^(و?)لال/, '$1لل');
  function completions(head) {
    const words = [...head.matchAll(/[^\s،,.؟?!:()]+/g)];
    const areas = GOVS.flatMap((g) => g.areas);
    /* الأطول أوّلًا: «صباح السا» اسمٌ من كلمتين لا «السا» وحدها */
    for (let k = Math.min(3, words.length); k > 0; k--) {
      const from = words[words.length - k].index;
      if (NOT_AREA.test(plain(head.slice(0, from)) + ' ')) continue;
      const spaced = /\s$/.test(head);
      const typed = plain(head.slice(from)).replace(/\s+/g, ' ') + (spaced ? ' ' : '');
      const starts = new Map(), inside = new Map();
      let whole = false;
      for (const p of STUCK) {
        if (!typed.startsWith(p)) continue;
        const stem = typed.slice(p.length), article = /ال|لل/.test(p);
        if (stem.trim().length < (article ? 2 : 3)) continue;
        for (const name of areas) {
          const full = plain(name), core = full.replace(/^ال/, '');
          /* والملتبسُ يُكتب كما يُرسل من زرّه («السالمي الجهراء») */
          const hit = { name, text: stick(p, SAY[name] || name) };
          if (core === stem || (!article && full === stem)) whole = true;
          else if (core.startsWith(stem) || (!article && full.startsWith(stem))) starts.set(name, hit);
          else if (!spaced && full.split(' ').slice(1).some((w) => w.replace(/^ال/, '').startsWith(stem))) inside.set(name, hit);
        }
      }
      /* ما يبدأ بما كُتب. فإن لم يبدأ به اسمٌ فما في كلمةٍ منه («البحر»)، ومن
         أتمّ اسمًا لا يُعرض عليه ما يحويه («حولي» ← «ميدان حولي») */
      const list = [...(starts.size || whole ? starts : inside).values()].slice(0, 4);
      if (whole || list.length) return { from, list };
    }
    return { from: 0, list: [] };
  }
  let lit = -1;                         // المعلَّمُ بالأسهم، ولا شيء ما لم يُطلب
  function light(i) {
    const all = [...pills.children];
    lit = i < 0 || !all.length ? -1 : i % all.length;
    all.forEach((b, n) => b.setAttribute('aria-selected', String(n === lit)));
    if (lit < 0) { input.removeAttribute('aria-activedescendant'); return; }
    input.setAttribute('aria-activedescendant', all[lit].id);
    all[lit].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function unsuggest() { pills.hidden = true; light(-1); }
  /* **بلوحة المفاتيح**: ↑ يدخل الشريط، و← → يتنقّلان (← هو التالي)، وEnter أو
     Tab يختار، و↓ يعود. وما لم يُعلَّم شيءٌ فـEnter يُرسل كما كان. */
  function steer(e) {
    if (pills.hidden || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
    const n = pills.children.length;
    if (lit < 0) {
      if (e.key !== 'ArrowUp') return false;
      light(0);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') light(lit + 1);
    else if (e.key === 'ArrowRight') light(lit + n - 1);
    else if (e.key === 'ArrowDown') light(-1);
    else if (e.key === 'Enter' || e.key === 'Tab') pills.children[lit].click();
    else return false;
    e.preventDefault();
    return true;
  }
  function suggest() {
    unsuggest();
    const to = input.selectionStart;
    /* في منتصف كلمةٍ لا يُكمَّل */
    if (!GOVS || input.hidden || /^\S/.test(input.value.slice(to))
      || (open && open.kind === 'place' && open.found)) return;
    const { from, list } = completions(input.value.slice(0, to));
    if (!list.length) return;
    pills.replaceChildren(...list.map(({ name, text }, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = `voSuggest-${n}`;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', 'false');
      b.textContent = name;
      b.addEventListener('click', () => {
        input.setRangeText(text + (/^\s/.test(input.value.slice(to)) ? '' : ' '), from, to, 'end');
        unsuggest();
        input.focus({ preventScroll: true });
        grow();
        narrow();
      });
      return b;
    }));
    pills.hidden = false;
  }

  /* -------------------------------- الوقت -------------------------------- */

  /* الساعة بتوقيت الكويت لا بتوقيت الجهاز: من يطلب لأهله وهو مسافر يقصد
     ساعة الكويت. ولا توقيت صيفيّ فيها، فالفرق ثابت. */
  const kuwait = (days = 0) => new Date(Date.now() + 3 * 3600e3 + days * 86400e3);
  const dayName = (days) => new Intl.DateTimeFormat('ar-KW-u-ca-gregory-nu-arab',
    { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(kuwait(days)).replace(/،/g, '');
  const hourName = (h) => `${arDigits(h % 12 || 12)} ${
    h < 12 ? 'صباحًا' : h < 15 ? 'ظهرًا' : h < 18 ? 'عصرًا' : 'مساءً'}`;
  /* من السادسة صباحًا إلى الحادية عشرة ليلًا. وليست ساعات عملٍ تُوعد: ما
     عداها يُكتب، والمكتب يؤكّد في كلّ حال. */
  const FIRST = 6, LAST = 23;
  const PERIODS = [['صباحًا', FIRST, 11], ['ظهرًا وعصرًا', 12, 17], ['مساءً', 18, LAST]];

  function askTime(html) {
    openAsk(html, { kind: 'time', field: 'time' }, paintDays);
  }
  function paintDays(move) {
    const today = kuwait().getUTCHours() < LAST;
    const hasHours = (o) => o === 'اليوم' || o === 'غدًا';
    fill({
      options: ['الآن', ...(today ? ['اليوم'] : []), 'غدًا', 'أيّ وقت'], cols: 2, more: hasHours, move,
      pick: (o) => (hasHours(o) ? paintHours(o) : pickTime(o)),
    });
  }
  function paintHours(day) {
    const days = day === 'غدًا' ? 1 : 0;
    const from = days ? FIRST : Math.max(FIRST, kuwait().getUTCHours() + 1);
    /* **تسع عشرة ساعةً في شبكةٍ واحدة كانت جدارًا يدفع سؤاله خارج الشاشة.**
       ثلاث فتراتٍ بستٍّ في السطر: ثلاثة أسطرٍ لا سبعة، وموضع الساعة يدلّ
       على وقتها من اليوم. */
    const groups = PERIODS.map(([label, first, last]) => {
      const options = [];
      for (let h = Math.max(first, from); h <= last; h++) {
        options.push({ label: arDigits(h % 12 || 12), value: hourName(h) });
      }
      return { label, options };
    }).filter((g) => g.options.length);
    /* اسمُ اليوم وتاريخُه مع «غدًا»: المكتب قد يقرأ الطلب بعد منتصف الليل */
    const full = `${day} ${dayName(days)}`;
    fill({
      back: { label: 'الأيّام', go: () => paintDays('back') },
      move: 'in',
      title: full,
      options: ['أيّ وقت'], cols: 1, groups,
      pick: (h) => pickTime(`${full}، ${h}`),
    });
  }
  function setTime(t) { state.time = t; record('الوقت', t); }
  function pickTime(t) {
    settle();
    setTime(t);
    state.values.time = GOT.time({ time: t });   // فقاعتُه تقوله، فلا يُعاد إقرارًا
    bubble('user', esc(t));
    renderCard();
    if (!state.busy) nextQuestion(true);
  }

  /* والوقت المكتوب يُقبل كما كُتب. كان يُقال لمن كتب «الساعة ٥ العصر» «اختر
     من الأزرار أعلاه» — وقد أجاب. ويُطلب أن يُشبه وقتًا، وإلّا صارت «طيّب»
     موعدًا. */
  const TIMEISH = /[0-9٠-٩]|ساع|الآن|الان|الحين|هالحين|اليوم|باكر|باچر|باجر|بكر|غد|عقب|صباح|الصبح|فجر|ضحى|ظهر|عصر|مغرب|عشاء|العشا|مساء|ليل|وقت|سبت|أحد|احد|اثنين|إثنين|ثلاثاء|أربعاء|اربعاء|خميس|جمعة|جمعه/;
  const NOT_TIME = /قطعة|قطعه|شارع|منزل|بيت|شقة|شقه|دينار/;
  /* ومن قال ساعته في سياق طلبه («من حولي للسالمية الساعة ٥ العصر») لا
     يُسأل عنها بعد أن قالها. */
  const CLOCK = /(?:(?:اليوم|بكرة|بكره|باكر|باچر|باجر|غدًا|غدا)\s+)?(?:(?:قبل|بعد)\s+)?الساع[ةه]\s+[0-9٠-٩]{1,2}(?:[:.][0-9٠-٩]{2})?(?:\s+(?:ال)?(?:صباح\S*|صبح|فجر\S*|ظهر\S*|عصر\S*|مغرب|مساء\S*|ليل\S*))?/;
  const RETIME = /^$|^لا(?![\u0621-\u064A])|غيّ?ر|بدّ?ل|خلّ?[يه]|الوقت|الموعد/;

  /* ------------------------------- التغيير ------------------------------- */

  /** «تغيير» في البطاقة: يُعاد السؤال عن ذلك السطر وحده، ثم يُكمل ما بقي */
  function edit(key) {
    if (state.busy || state.sending) return;
    if (key === 'service') { askService('ما الخدمة التي تريدها؟'); return; }
    if (key === 'pin') { if (state.pin) unpin(); else askWhere(); return; }
    state.pendingField = key;
    if (key === 'time') { askTime(ASK.time); return; }
    if (PICKS[key]) { askPick(ASK[key], key); return; }
    if (PLACE[key]) {
      state.typeIt[key] = false;
      if (GOVS) { askPlace(PLACE[key].ask, key); return; }
    }
    settle();
    bubble('agent', ASK[key]);
    expect(key);
    box().focus({ preventScroll: true });   // ضغطةٌ منه، فلوحة المفاتيح في محلّها
  }

  /* ----------------------------- الجولات ----------------------------- */

  /* يُرسَل ما ثبت من الحديث، وآخر ما قيل خامًا، والحقل المنتظَر. الخادم
     يقرأ المناطق بمواضعها من الحديث كلّه، ويجعل الأخيرة تعلو على ما سبقها،
     ويقرّر أهي سؤالٌ يُجاب أم كلامُ طلبٍ يُضمّ. */
  /* **الخادم يردّ ما فوق ١٠٠٠ محرف في الجملة** (`api.js`)، فكان إملاءٌ طويل
     يعلق و«أعد المحاولة» لا تنجح أبدًا. تُقسم عند المسافات: أوائلُها حديثٌ سابق
     وآخرُها «آخرُ ما قيل»، فتبقى رسالةً واحدة بردٍّ واحد. */
  const pieces = (s) => (s.match(/[\s\S]{1,1000}(?=\s|$)|[\s\S]{1,1000}/g) || [])
    .map((x) => x.trim()).filter(Boolean);

  async function parseAll(latest = '') {
    const mine = round;
    const head = pieces(latest), tail = head.pop() || '';
    const res = await fetch(`${API}/api/public/order/parse`, {
      method: 'POST',
      signal: limit(),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        utterances: state.utterances.concat(head),
        latest: tail,
        /* المقسومةُ وصفٌ حرٌّ لا جوابُ السؤال المعلّق */
        pending: !head.length && state.pendingField && state.pendingField !== 'time' ? state.pendingField : '',
      }),
    });
    if (!res.ok) {
      const said = (await res.json().catch(() => ({}))).error;
      const e = new Error(said || 'تعذّر الاتصال');
      /* **٤٠٤ ليست عطلًا عابرًا.** البوّابة ليست على هذا العنوان — إمّا
         أنّ `data-api` يشير إلى غير موضعها، وإمّا أنّ اللوحة متوقّفة — فالإعادة
         لا تنجح أبدًا.
         وتُحمل الحالة إلى مُظهر الخطأ ليقول الصدق. */
      e.status = res.status;
      throw e;
    }
    /* ردّ ليس JSON مع رمز نجاح (بوّابة أو صفحة صيانة تردّ HTML) لا يُعرض
       للزبون بحرفه: «Unexpected token '<'…». يُقال ما يُقال للعطب العابر. */
    let parsed;
    try { parsed = await res.json(); } catch { throw new Error('تعذّر الاتصال'); }
    if (mine === round) state.parsed = parsed;
  }

  /* **فقاعةُ انتظار.**
     الخادم بلا حالة، فكلُّ جولةٍ تُرسل الحديث كلّه وتأخذ وقتها. وقِيس على
     شبكةٍ بطيئة: بين كلام الزبون وردّ الوكيل **صمتٌ تامّ ٢٫٥ ثانية** — لا
     فقاعة ولا نقطة. والزبون لا يعرف: أوصل كلامه أم ضاعت الضغطة؟ فيعيدها.
     وثلاث نقاطٍ تقول «سمعتك، أفكّر» بلا كلمة. */
  let waitingBubble = null;
  const showWaiting = () => {
    if (waitingBubble) return;
    waitingBubble = bubble('agent', '<span class="vo-dots" aria-hidden="true"><i></i><i></i><i></i></span>', null, false, '');
    waitingBubble.classList.add('vo-msg--waiting');
    waitingBubble.setAttribute('aria-label', 'الوكيل يقرأ ما قلت');
  };
  const hideWaiting = () => { if (waitingBubble) { hold(); waitingBubble.remove(); waitingBubble = null; } };

  /**
   * **جولةٌ واحدة في كلّ مرّة.**
   *
   * الحديث (`state.utterances`) يُقرأ في أوّل الجولة ويُكتب في آخرها،
   * فجولتان متداخلتان تقرآن الحالة نفسها وتكتب الثانيةُ فوق الأولى.
   * قِيس ذلك: كُتب «من السالمية» ثمّ «إلى الجابرية» قبل أن يردّ الأوّل —
   * فوصلت البطاقة بالجابرية وحدها، **والسالمية سقطت** وقد قالها الزبون
   * ورآها في فقاعته. وهذا يقع كلّما تسرّع أحدٌ أو بطؤت شبكة.
   *
   * فما يُقال أثناء جولةٍ يصطفّ ويُؤخذ بعدها بترتيبه. وما سقط إرسالُه
   * يبقى في أوّل الصفّ: يخرج قبل ما يُكتب بعده، أو بزرّ الإعادة.
   */
  /** الانشغالُ وزرُّ الإرسال معًا: لا يُرسل طلبٌ ورسالةٌ منه تُقرأ بعد */
  function setBusy(on) { state.busy = on; submitBtn.disabled = on || state.sending; }

  function takeUnsent() {
    if (state.failNote) { state.failNote.remove(); state.failNote = null; }
    return state.unsent.splice(0);
  }

  /* رسالةٌ كلّها رقمٌ تُعزل يسارَ الاتجاه: «+965 9900 1122» في سطرٍ عربيّ
     تنقلب مجموعاتُه فيُقرأ آخرُه أوّلًا. */
  const quoted = (s) => (/^[\d٠-٩۰-۹\s+()-]+$/.test(s) ? `<bdi dir="ltr">${esc(s)}</bdi>` : esc(s));

  function turn(text, picked = null) {
    const raw = text.trim();
    if (!raw || state.sending) return;
    hold();
    hero.hidden = true; quick.hidden = false;
    const old = takeUnsent();
    state.queue.push(...old);
    /* **رسالةٌ سقطت ثمّ أُعيدت لا تُكتب مرّتين**: فقاعتُها على الشاشة */
    if (!old.some(([r]) => r === raw)) {
      bubble('user', picked ? esc(PLACE[picked.field] ? PLACE[picked.field].say(picked.area) : raw) : quoted(raw));
      if (!picked) sfx.play('send');            // وللمضغوط صوتُ ضغطته
      state.queue.push([raw, picked]);
    }
    drain();
  }

  async function drain() {
    if (state.busy || !state.queue.length) return;
    const mine = round;
    setBusy(true);
    try {
      for (let n = 0; state.queue.length; n++) {
        const item = state.queue.shift();
        const err = await runTurn(...item, n > 0);
        if (mine !== round) return;
        if (err) { failedTurn([item, ...state.queue.splice(0)], err); return; }
      }
    } finally {
      if (mine === round) { setBusy(false); hideWaiting(); }
    }
  }

  /** جولةُ رسالةٍ واحدة. تردّ الخطأ إن لم تصل، ولا شيء إن تمّت. */
  /* **ونقاطُ الكتابة تُرى قليلًا** قبل الجواب: ردٌّ في عُشر ثانيةٍ يقفز في وجه
     من أرسل ولا يبدو أنّ أحدًا كتبه. */
  const THINK = 450;
  async function runTurn(raw, picked, queued) {
    const since = performance.now();
    showWaiting();
    const before = state.parsed;
    const mine = round;
    try {
      await parseAll(raw);
    } catch (err) {
      if (mine !== round) return null;           // أُلغي الطلب في أثنائها
      hideWaiting();
      return err;
    }
    if (mine !== round) return null;
    /* ومن تتابعت رسائلُه لا ينتظر: لا لما خلفه صفّ ولا لآخرِ الصفّ */
    if (!calm.matches && !queued && !state.queue.length) await new Promise((r) => { setTimeout(r, THINK - (performance.now() - since)); });
    if (mine !== round) return null;
    hideWaiting();

    const p = state.parsed;
    const same = JSON.stringify(p.fields) === JSON.stringify((before && before.fields) || {});
    const talk = !p.answer && !p.unanswered && !picked;   // كلامُ طلبٍ لا سؤال

    /* سُئل عن الوقت فكتبه: يُحفظ وقتًا ولا يُضمّ إلى كلام الطلب، فرقمٌ مجرّد
       («٥») قد يُقرأ قطعةً في جولةٍ تالية. */
    if (talk && same && state.pendingField === 'time' && TIMEISH.test(raw) && !NOT_TIME.test(raw)) {
      setTime(raw);
      renderCard();
      nextQuestion(acknowledge());
      return;
    }

    /* ما قاله الزبون يُحفظ كما قاله — بعد أن تنجح الجولة لا قبلها، فسطرٌ
       سقطت شبكتُه يُعاد إرساله فلا يُسجَّل مرّتين. */
    const lines = pieces(raw);
    state.said.push(...lines);

    /* ما ضمّه الخادم إلى الطلب يُحفظ كما ضمّه. والسؤال لا يُحفظ أصلًا —
       وهذا هو الفرق بين وكيلٍ يجيب وآخر يبتلع كلَّ ما يُقال طلبًا. */
    state.utterances.push(...lines.slice(0, -1));
    if (p.accepted) state.utterances.push(p.accepted);

    /* وبعد أن عُرف الوقت لا يُبدّله إلّا كلامٌ عن الوقت: «المحل يسكّر الساعة
       ١٠» تنبيهٌ يُقرأ، لا موعدٌ جديد. */
    const clock = talk && raw.match(CLOCK);
    if (clock && (!state.time || RETIME.test(raw.replace(CLOCK, '').trim()))) setTime(clock[0].trim());

    /* وما ضُمّ مع سؤالٍ أُجيب عنه («كم السعر؟ وأبغى من … شارع ١٢») يُعرض كذلك */
    if (p.accepted) keepWords(picked ? '' : raw, before, same && talk, clock);

    const got = !!picked && p.fields[picked.field] === picked.area;
    if (picked) state.typeIt[picked.field] = !got;

    if (p.answer) answerBubble(p.answer, raw);
    else if (p.unanswered) bubble('agent', `${esc(p.unanswered)} ${WA_LINK}`);

    renderCard();
    /* يعود إلى ما كان يسأل عنه، فلا يضيع خيط الطلب */
    nextQuestion(acknowledge(got ? picked.field : ''));
    return null;
  }

  /**
   * **الجولة تفشل ولا يضيع ما قاله الزبون.**
   *
   * كانت المساحة تُفرَّغ قبل الإرسال، فإذا انقطعت الشبكة ذهب الكلام كلّه:
   * قِيس بطلبٍ كامل («اسمي بدر ورقمي… من حولي إلى السالمية») فمُحي عن
   * آخره، وبقي في الشاشة سطرٌ إنجليزيّ خام — «Failed to fetch» — يقرؤه
   * زبونٌ عربيّ. فعليه أن يكتب طلبه من أوّله وهو لا يدري لماذا.
   *
   * فالنصّ يُعاد إلى المساحة، والسبب يُقال بالعربية، ومعه زرٌّ يعيد
   * المحاولة بضغطة — فالشبكة تتذبذب ولا يُطلب من الزبون أن يكتب مرّتين.
   */
  function reason(err) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const status = err && err.status;

    /* **العطب الدائم لا يُعرض عطبًا عابرًا.**
       قِيس على الموقع المنشور حين كانت البوّابة على المضيف الثابت لا أكثر
       (قبل أن تُنشر اللوحة على ops.mawsoool.com): الطلب يردّ ٤٠٤ ويُقال
       للزبون «تعذّر الاتصال — أعد المحاولة». وهي
       جملةٌ تعني «جرّب بعد قليل»، والإعادة **لا تنجح أبدًا**: لا شيء هناك
       ليردّ. فيعيد الزبون ويعيد حتى ينصرف، ويظنّ العطب في شبكته.

       فما كان من ٤٠٤ أو من أخطاء الخادم يُقال على وجهه، ويُفتح فيه طريق
       الإنسان بدل زرٍّ يَعِد بما لا يقع. والعابر وحده يُعرض قابلًا للإعادة. */
    const permanent = status === 404 || status === 501 || status === 502 || status === 503;

    const why = offline
      ? 'يبدو أنّك غير متّصل بالإنترنت.'
      : permanent
        ? 'خدمة الطلب غير متاحة الآن.'
        /* انتهت مهلتُنا، أو أسقط المتصفّحُ الطلب — ورسالتُه بالإنجليزية */
        : (err && err.name === 'AbortError') || /fetch|network|load failed/i.test(String(err && err.message))
          ? 'تعذّر الوصول إلى موصول.'
          : esc(String((err && err.message) || 'تعذّر الاتصال'));
    return { why, permanent };
  }

  /* رقم الهاتف يُقرأ من الصفحة لا يُكتب هنا: هو مذكورٌ فيها أصلًا، وتكراره
     يجعل تغييره في موضعين — وينسى أحدهما. */
  const human = () => {
    const tel = document.querySelector('a[href^="tel:"]');
    return WA_LINK + (tel ? ` أو <a href="${esc(tel.getAttribute('href'))}">اتصل بنا</a>` : '');
  };

  function failedTurn(items, err) {
    const { why, permanent } = reason(err);
    const action = permanent
      ? `اطلب على ${human()} ونكمل معك.`
      : 'كلامك محفوظ.<br><button type="button" class="vo-choice vo-choice--inline" data-retry>أعد المحاولة</button>';

    state.unsent = items;
    const b = state.failNote = bubble('agent', `${why} ${action}`, null, false, 'oops');
    /* ما كتبه يُردّ إلى المساحة ليعدّله. وما ضغطه لم يكتبه، فلا يُوضع فيها
       جملةٌ لا يعرفها. */
    const [raw, picked] = items[0];
    if (!picked && !box().value.trim()) { box().value = raw; grow(); }
    const retry = b.querySelector('[data-retry]');
    if (!retry) return;
    retry.addEventListener('click', () => {
      if (state.sending) return;
      /* ما رُدّ إلى المساحة ولم يُلمس يُرفع منها، وما كُتب غيره يبقى لصاحبه */
      if (items.some(([r]) => r === box().value.trim())) { box().value = ''; baseH(); }
      state.queue.push(...takeUnsent());
      drain();
    });
  }

  const WA = 'https://wa.me/96550599904';
  const WA_LINK = `<a href="${WA}" target="_blank" rel="noopener">واتساب</a>`;

  /**
   * جواب من معرفة موصول. ما وُسم بالإحالة يُذيَّل بطريق الإنسان.
   *
   * **ومعه طريقٌ للشكوى منه.** الجواب الخاطئ أخطر من غياب الجواب: من لم
   * يجد جوابًا يُسجَّل سؤاله في «أسئلة بلا جواب» فيراه المكتب، أمّا من
   * أُجيب بما لا ينفعه فينصرف صامتًا — والوكيل يحسب نفسه أجاب، فيبقى
   * الجواب يخذل كلَّ من يسأل مثله ولا يعلم أحد.
   *
   * والزرّ يفعل للزبون شيئًا في حينه — يدلّه على إنسان — لا يجمع بيانًا
   * فقط: شكوى لا يُنتفع بها في حينها لا يضغطها أحد مرّتين.
   */
  function answerBubble(a, asked) {
    /* فعلا الجواب في سطرٍ واحد تحته. كانا سطرين متراكبين بينهما فراغ، وبعد
       الشكوى يُذكر واتساب مرّتين في الفقاعة نفسها. */
    const complain = a.id && asked;
    const foot = document.createElement('div');
    foot.className = 'vo-msg__foot';
    foot.innerHTML = (a.handoff ? `<a class="vo-msg__act" href="${WA}" target="_blank" rel="noopener">اسأل على واتساب</a>` : '')
      + (complain ? '<button type="button" class="vo-nothelp">ما جاوبني</button>' : '');
    bubble('agent', esc(a.answer), foot.childNodes.length ? foot : null);
    if (!complain) return;

    /* «وصلت» لا تُقال إلّا بردٍّ ناجح من الخادم. فإن تعذّر الإرسال — شبكة
       أو ردّ خطأ كحدّ الطلبات — يُقال ذلك، ويبقى الطريق إلى واتساب، وتُعرض
       الإعادة. وقبل هذا كانت «وصلت» تُقال حتى حين لم تصل، فيظنّ الزبون أنّ
       شكواه عند المكتب وهي ليست عنده. */
    const send = async () => {
      foot.textContent = 'أرسلها…';
      try {
        const res = await fetch(`${API}/api/public/faq/feedback`, {
          method: 'POST',
          signal: limit(),
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ question: asked.slice(0, 300), faq_id: a.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          foot.innerHTML = `<span>${esc(data.say || 'وصلت. ولسؤالك الآن:')} ${WA_LINK}</span>`;
          return;
        }
      } catch { /* الشبكة سقطت: يُعرض الطريق والإعادة أدناه */ }
      foot.innerHTML = `<span>لم تصل شكواك. راسلنا على ${WA_LINK} أو</span><button type="button" class="vo-nothelp">أعد المحاولة</button>`;
      foot.querySelector('button').addEventListener('click', send);
    };
    foot.querySelector('button').addEventListener('click', send);
  }

  /* تصحيح «هل تقصد…؟»: الكلمة الخاطئة تُستبدل في الحديث نفسه ثم يُعاد
     التحليل — لو أُلحقت الصحيحةُ إلحاقًا لبقيت الخاطئة تُقرأ معها. */
  async function applyHint(from, hintName) {
    const kept = state.utterances, mine = round;
    let fault = null;
    setBusy(true);
    showWaiting();
    try {
      if (from) {
        state.utterances = kept.map((u) => u.split(from).join(hintName));
        await parseAll();
      } else {
        /* بلا كلمةٍ تُستبدل: الاسم يُقال جملةً جديدة، ويضمّها الخادم كما
           يضمّ أي كلام — فلا تُدفع هنا وتُدفع هناك مرّتين. */
        await parseAll(hintName);
        if (mine !== round) return;
        if (state.parsed.accepted) state.utterances.push(state.parsed.accepted);
      }
    } catch (err) {
      fault = err;
      if (mine === round) state.utterances = kept;      // وإلّا استُبدلت الكلمة مرّتين عند الإعادة
    } finally {
      if (mine === round) { setBusy(false); hideWaiting(); }
    }
    if (mine !== round) return;

    if (fault) {
      /* كانت تعود صامتةً: يضغط الزبون «نعم، أقصد…» فلا يقع شيءٌ ولا يُقال له
         لماذا. */
      const { why, permanent } = reason(fault);
      const b = bubble('agent', permanent ? `${why} اطلب على ${human()} ونكمل معك.`
        : `${why}<br><button type="button" class="vo-choice vo-choice--inline">أعد المحاولة</button>`);
      const again = b.querySelector('button');
      if (again) again.addEventListener('click', () => {
        if (state.busy || state.sending) return;
        b.remove(); applyHint(from, hintName);
      });
    } else {
      /* والتصحيح من كلام الزبون أيضًا: من يقرأ الحديث في اللوحة يحتاج أن
         يعرف أنّ المنطقة صُحّحت، لا أن يجدها صحيحةً بلا سبب. */
      state.said.push(`نعم، أقصد ${hintName}`);
      renderCard();
      nextQuestion(acknowledge());
    }
    drain();                        // ما كُتب في أثنائها كان ينتظر
  }

  /* **إعادةُ الإرسال لا تكرّر الطلب.** قد يصل الطلب إلى اللوحة ويضيع ردّها،
     فيحمل الإرسالُ مفتاحًا، ومن أعاد به عاد له طلبُه الأوّل. يبقى المفتاح ما
     بقيت الحقول، ويُترك بعد الإيصال. */
  let attempt = null;
  const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (b) => b.toString(16).padStart(2, '0')).join('');

  async function submitOrder() {
    if (state.sending || state.busy || submitBtn.hidden) return;
    state.sending = true;
    submitBtn.disabled = true;
    sendLabel.textContent = 'نرسل طلبك…';
    await endTape();
    const f = state.parsed.fields;
    const fields = {
      customer_name: f.customer_name, customer_phone: f.customer_phone,
      pickup_area: f.pickup_area, pickup_block: f.pickup_block || '',
      pickup_street: f.pickup_street || '',
      dropoff_area: f.dropoff_area, dropoff_block: f.dropoff_block || '',
      dropoff_street: f.dropoff_street || '',
      cod_amount: f.cod_amount || 0,
      pay_method: f.pay || '',
      vehicle: f.vehicle || 'sedan', priority: f.priority || 'normal',
      notes: (f.notes || '').slice(0, 600),      // حدُّ الخادم، ونصُّها كاملٌ في الحديث
    };
    const { pin } = state;
    if (pin) fields[`${pin.side}_pin`] = `${pin.lat},${pin.lng}`;
    const what = JSON.stringify(fields);
    if (!attempt || attempt.what !== what) attempt = { what, key: newKey() };
    const wait = limit();
    try {
      const res = await fetch(`${API}/api/public/order`, {
        method: 'POST',
        signal: wait,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...fields,
          send_key: attempt.key,
          /* ما قاله الزبون بحروفه. الحقول أعلاه ما فهمه الوكيل، وهذا ما
             قيل — وبينهما فرقٌ قِيس: «شارع ٥ منزل ١٢»، «قبل الساعة ٥
             العصر»، «اتصل قبل ما توصل» لا حقل لها فكانت تسقط. يقرؤها
             الموظّف قبل أن يتّصل، فلا يُسأل الزبون عمّا قاله.
             و`said` لا `utterances`: الثاني ما دخل الطلب، والأوّل ما قيل. */
          /* وما لم يُقرأ لانقطاعٍ قيل أيضًا: يصل بلفظه */
          transcript: state.said.concat(state.unsent.flatMap(([r]) => pieces(r))),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.order) {
        const e = new Error(data.error || 'تعذّر إرسال الطلب');
        e.status = res.status;
        throw e;
      }
      attempt = null;
      showDone(data.order);
    } catch (err) {
      /* السبب بالعربية هنا أيضًا: كان انقطاع الشبكة عند الإرسال يُعرض
         «Failed to fetch» — في أحرج ضغطةٍ على الصفحة. */
      /* من انتهت مهلتُه لا يُقال له «لم يُرسل»: قد يكون وصل */
      if (!err.status) maybeSent = true;         // لا ردَّ من الخادم: ربّما وصله
      const what = wait.aborted ? '<b>لم يصل تأكيد طلبك.</b>' : `<b>لم يُرسل الطلب.</b> ${reason(err).why}`;
      bubble('agent', `${what}<br>أعد المحاولة، أو أكمل على ${human()}.`, null, false, 'oops');
      sendLabel.textContent = SEND;
      submitBtn.disabled = false;
      state.sending = false;
    }
  }

  function showDone(order) {
    stopMic();
    sfx.play('done');
    chat.hidden = true; card.hidden = true;
    composer.classList.add('is-done');
    disarm();
    $('voKept')?.remove();
    const kept = remember(order);
    /* لوحةٌ أقدم لا تعطي رمزًا، فلا إلغاءَ من الصفحة: يبقى الاتصال */
    placed = order.track ? { code: order.code, track: order.track } : null;
    cancelBtn.hidden = !placed;
    syncCard();
    done.hidden = false;
    /* **إيصالٌ يُحفظ لا رسالةُ شكر.** كان يقول «احفظ رمز الطلب» ولا يعين على
       حفظه، ويقول «يتّصل بك على رقمك» ولا يقول أيّ رقم — ورقمٌ أخطأ فيه
       صاحبُه لا يُكتشف إلّا حين لا يتّصل أحد. */
    const line = (label, value, stop) => `<li${stop ? ' class="is-stop"' : ''}>
        <span class="vo-card__label">${label}</span><span class="vo-card__value">${esc(value)}</span></li>`;
    const about = `${WA}?text=${encodeURIComponent(`بخصوص طلبي ${order.code}`)}`;
    done.innerHTML = `
      <div class="vo-done__mark"><svg class="ic" aria-hidden="true"><use href="#i-check"></use></svg></div>
      <h2>وصل طلبك إلى موصول</h2>
      <div class="vo-done__ref">
        <span class="vo-done__code" id="voCode" dir="ltr">${esc(order.code)}</span>
        <button class="vo-card__edit" type="button" id="voCopy" aria-label="نسخ رمز الطلب">نسخ</button>
      </div>
      ${order.track ? `<p class="vo-done__stage" id="voStage" data-stage="received">
        <b>${STAGE.received}</b><span>${kept ? 'تتحدّث هذه الحالة وحدها، وتجدها إن عدت إلى الصفحة.'
          : 'تتحدّث هذه الحالة وحدها ما دامت الصفحة مفتوحة.'}</span></p>` : ''}
      <p id="voCancelNote" role="status" hidden></p>
      <ul class="vo-card__list">${line('الاستلام', order.pickup_address, true)}${
        line('التسليم', order.dropoff_address, true)}${
        line('السيارة', CAR[state.parsed.fields.vehicle])}${state.time ? line('الوقت', VALUE.time(state)) : ''}${
        /* ما حفظه الخادم لا ما أرسلناه: لوحةٌ أقدم تُسقطه */
        order.located ? line('موقعك', 'وصل مع الطلب') : ''}${
        order.pay_method ? line('الدفع', PAY[order.pay_method]) : ''}</ul>
      <p id="voCall">سيتّصل بك المكتب على <b>${esc(phone(state.parsed.fields.customer_phone))}</b>
         للتأكيد والتسعير، ثم يتحرّك الكابتن.${
        order.pay_method === 'knet' ? ' ورابط الدفع (كي نت) يرسله لك المكتب.' : ''}</p>
      ${clip && order.track ? '<p class="vo-done__voice" id="voSent" role="status"></p>' : ''}
      <p class="vo-done__kept">وحديثك كلّه وصل مع الطلب كما قلته — لا تحتاج
         إلى إعادته على الهاتف.</p>
      <div class="vo-ask__grid" data-cols="2">
        <a class="vo-choice" href="${about}" target="_blank" rel="noopener">راسلنا عن الطلب</a>
        <button class="vo-choice" type="button" id="voAgain">اطلب توصيلًا آخر</button>
      </div>`;
    $('voAgain').addEventListener('click', restart);
    playing?.pause(); playing = null;
    if ($('voSent')) sendVoice(order, clip);
    $('voCopy').addEventListener('click', async (e) => {
      try {
        await navigator.clipboard.writeText(order.code);
        e.target.textContent = 'نُسخ';
      } catch {
        /* متصفّحٌ يمنع النسخ: يُحدَّد الرمز فينسخه بيده، ولا يُقال «نُسخ» كذبًا */
        getSelection().selectAllChildren($('voCode'));
        e.target.textContent = 'انسخه من التحديد';
      }
    });
    /* إيصالٌ أطول من الشاشة يُبدأ من أوّله: توسيطُه يُخفي «وصل طلبك» تحت الترويسة */
    publishHeight();
    done.scrollIntoView({ block: done.offsetHeight > innerHeight - topHeight() - composer.offsetHeight - 24 ? 'start' : 'center' });
    follow(order);
  }

  /** **طلبٌ آخر بلا إعادة تحميل**: تعود الصفحة كما فُتحت أوّل مرّة */
  function restart() {
    unfollow();
    $('voKept')?.remove();
    stopSeek();
    dropVoice();
    Object.assign(state, fresh());
    open = null; waitingBubble = null;
    done.hidden = true; done.innerHTML = '';
    chat.innerHTML = '';
    card.hidden = true; heardEl.innerHTML = ''; barBtn.innerHTML = '';
    syncCard();
    missingEl.textContent = ''; missingEl.hidden = true;
    noteEl.textContent = NOTE; noteEl.hidden = true;
    submitBtn.hidden = true; submitBtn.disabled = false; sendLabel.textContent = SEND;
    round++;
    disarm();
    placed = null; maybeSent = false;
    cancelBtn.hidden = false; cancelBtn.disabled = false; quick.hidden = true;
    composer.classList.remove('is-done');
    input.value = nameBox.value = telBox.value = ''; keyboard(null); baseH();
    if (!mic.hidden) hint.textContent = IDLE_HINT;
    hero.hidden = false;
    if (!GOVS) areasReady = loadAreas();     // تعذّر تحميلها أوّلًا: تُعاد
    lostFocus = keys;                        // من ضغط بلوحة المفاتيح لا يضيع تركيزه
    askService(GREETING, true);
    scrollTo(0, 0);
  }

  /* ---------------------------- متابعة الطلب ---------------------------- */

  /* بعد الإرسال يبقى الزبون على الإيصال، والمكتب يؤكّد ويعيّن. فيُسأل الخادم
     عن المرحلة ويتغيّر سطرها وحده: كلّ ١٠ ثوانٍ في العشر دقائق الأولى — وفيها
     يقع التأكيد — ثمّ كلّ نصف دقيقة. ولا يُسأل والصفحة مخفيّة: يُسأل حين يعود. */
  const STAGE = {
    received: 'بانتظار تأكيد المكتب',
    captain: 'عُيّن كابتن لطلبك',
    onway: 'طلبك مع الكابتن في الطريق',
    delivered: 'سُلّم طلبك',
    failed: 'تعذّر التسليم',
    returned: 'أُعيدت الشحنة',
    cancelled: 'أُلغي الطلب',
  };
  const CLOSED = ['delivered', 'returned', 'cancelled'];   // لا يتغيّر بعدها
  const FAST = 10_000, SLOW = 30_000, FAST_FOR = 10 * 60_000;
  let watch = null;     // { code, track, since, timer, asking }

  /* **من أغلق الصفحة يجد طلبه حين يعود**: يُحفظ على جهازه رمزُ الطلب ورمزُ
     متابعته ووقتُه، لا اسمٌ ولا رقمٌ ولا عنوان. يُنسى بعد يوم، أو حين ينتهي
     الطلب، أو حين يُخفيه صاحبه. */
  const KEEP = 'mawsool-last-order', KEEP_FOR = 24 * 60 * 60_000;

  function remember(order) {
    if (!order.track) return false;
    try {
      localStorage.setItem(KEEP, JSON.stringify({ code: order.code, track: order.track, at: Date.now() }));
      return true;
    } catch { return false; }                    // تصفّحٌ خاصّ: لا يُوعَد بما لا يُحفظ
  }

  function forget(code) {
    try {
      /* لسانٌ آخر قد حفظ طلبًا أحدث: لا يُمحى إلّا ما انتهى */
      if (!code || JSON.parse(localStorage.getItem(KEEP))?.code === code) localStorage.removeItem(KEEP);
    } catch { /* لا شيء يُمحى */ }
  }

  function follow(order) {
    if (!order.track) return;            // لوحةٌ أقدم لا تعطي رمزًا: يبقى الإيصال كما كان
    unfollow();
    watch = { code: order.code, track: order.track, since: Date.now(), timer: 0, asking: false };
    later();
  }

  /** سطرُ الطلب السابق تحت «اطلب»: لا يظهر حتى يردّ الخادم بحالته */
  function showKept() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(KEEP)); } catch { /* لا يُقرأ */ }
    if (!kept?.code || !kept.track || !(Math.abs(Date.now() - kept.at) < KEEP_FOR)) { forget(); return; }   // ولو اختلّت ساعةُ الجهاز
    const box = document.createElement('div');
    box.className = 'vo-kept'; box.id = 'voKept'; box.hidden = true;
    box.innerHTML = `<p role="status"><span>طلبك <bdi dir="ltr">${esc(kept.code)}</bdi></span><b></b></p>
      <button class="vo-kept__x" type="button" aria-label="إخفاء حالة الطلب">
        <svg class="ic" aria-hidden="true"><use href="#i-close"></use></svg></button>`;
    hero.append(box);
    box.querySelector('button').addEventListener('click', () => { forget(kept.code); unfollow(); box.remove(); });
    follow(kept);
    checkStage();                                // لا يُنتظر دورُه: جاء ليعرف
  }

  function unfollow() {
    if (watch) clearTimeout(watch.timer);
    watch = null;
  }

  function later() {
    clearTimeout(watch.timer);
    watch.timer = setTimeout(checkStage, Date.now() - watch.since < FAST_FOR ? FAST : SLOW);
  }

  async function checkStage() {
    const w = watch;
    if (!w || w.asking || document.hidden) return;
    w.asking = true;
    let stage = '', gone = false;
    try {
      const res = await fetch(`${API}/api/public/order/status`, {
        method: 'POST',
        signal: limit(),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: w.code, track: w.track }),
      });
      gone = res.status === 404;
      if (res.ok) stage = (await res.json()).stage;
    } catch { /* انقطاعٌ عابر: يُعاد في دوره، والسطر على آخر ما عُرف */ }
    w.asking = false;
    if (watch !== w) return;             // بدأ طلبٌ آخر والردّ في الطريق
    if (STAGE[stage]) paintStage(stage);
    if (gone) $('voKept')?.remove();
    if (gone || CLOSED.includes(stage)) { forget(w.code); unfollow(); }
    else later();
  }

  function paintStage(stage) {
    const receipt = $('voStage'), box = receipt || $('voKept');
    if (!box || box.dataset.stage === stage) return;   // ما لم يتغيّر لا يُقرأ ثانيةً
    /* تغيّرٌ رآه بعينه يُلفَت إليه بومضةٍ ونغمة، لا أوّلُ رسم */
    if (box.dataset.stage) {
      box.classList.remove('is-new'); void box.offsetWidth; box.classList.add('is-new');
      sfx.play('done');
    }
    box.dataset.stage = stage;
    box.querySelector('b').textContent = STAGE[stage];
    if (!receipt) { box.hidden = false; return; }
    box.querySelector('span').hidden = CLOSED.includes(stage);
    /* «سيتّصل بك ثمّ يتحرّك الكابتن» لا تُقال وقد تحرّك أو انتهى الأمر */
    $('voCall').hidden = !['received', 'captain'].includes(stage);
    if (CLOSED.includes(stage)) cancelBtn.hidden = true;     // لا شيء يُلغى
  }

  /* --------------------------- الاتصال والإلغاء --------------------------- */

  /* **«إلغاء الطلب» بضغطتين.** قبل الإرسال يمحو ما قيل ويعود إلى أوّل
     الصفحة. وبعده يُرسَل إلى المكتب: ما لم يخرج له كابتن يُلغى في الحال،
     وغيرُه يؤكّده المكتب. */
  let armed = 0;
  function disarm() {
    clearTimeout(armed); armed = 0;
    cancelLabel.textContent = 'إلغاء الطلب';
    cancelBtn.classList.remove('is-armed');
  }
  cancelBtn.addEventListener('click', () => {
    if (state.sending && !placed) return;        // الطلبُ في الطريق
    if (!armed) {
      cancelBtn.classList.add('is-armed');
      cancelLabel.textContent = 'أكّد الإلغاء';
      armed = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    if (placed) { askCancel(); return; }
    const unsure = maybeSent;
    stopMic();
    restart();
    /* طلبٌ لم يصل تأكيدُه لا يُقال إنّه أُلغي: قد يكون عند المكتب */
    if (unsure) bubble('agent', 'مسحت ما كتبت. وإن كان طلبك قد وصلنا فاتصل بنا لإلغائه.', null, false, 'oops');
    scrollTo(0, 0);
  });

  async function askCancel() {
    const order = placed;
    const say = (text) => { const p = $('voCancelNote'); p.textContent = text; p.hidden = false; };
    cancelBtn.disabled = true;
    cancelLabel.textContent = 'نرسل الإلغاء…';
    try {
      const res = await fetch(`${API}/api/public/order/cancel`, {
        method: 'POST',
        signal: limit(),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(order),
      });
      if (!res.ok) throw new Error('cancel');
      const { stage, requested } = await res.json();
      if (placed !== order) return;              // بدأ طلبٌ آخر والردّ في الطريق
      if (STAGE[stage]) paintStage(stage);
      if (CLOSED.includes(stage)) forget(order.code);
      say(requested ? 'وصل طلب الإلغاء. سيتّصل بك المكتب ليؤكّده.'
        : stage === 'cancelled' ? 'أُلغي طلبك.' : 'لا يمكن إلغاء هذا الطلب.');
      $('voCall').hidden = true;
      cancelBtn.hidden = true;
      if (CLOSED.includes(stage)) unfollow();
    } catch {
      if (placed !== order) return;
      say('تعذّر إرسال الإلغاء. أعد المحاولة أو اتصل بنا.');
      cancelBtn.disabled = false;
      cancelLabel.textContent = 'إلغاء الطلب';
    }
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStage(); });
  /* ومن عادت شبكتُه أو رجع إلى الصفحة بزرّ الرجوع لا ينتظر الدورة */
  addEventListener('online', () => checkStage());
  addEventListener('pageshow', (e) => { if (e.persisted) checkStage(); });

  /* --------------------------- رسالة صوتية --------------------------- */

  /* **رسالةٌ بصوته مع الطلب**، اختيارية: ما يصعب كتابته (مدخلُ البيت، علامةٌ
     بجنبه) يقوله. تبقى على جهازه حتى يرسل، ثمّ تُرفع برمز متابعة طلبه. دقيقةٌ
     على الأكثر، وبلا متصفّحٍ يسجّل لا يظهر لها زرّ. */
  const VOICE_MAX = 60;
  const canRecord = !!(window.isSecureContext && window.MediaRecorder && navigator.mediaDevices?.getUserMedia);
  /* `mp4` أوّلًا: يشغّله كلّ جهازٍ في المكتب */
  const KINDS = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm', 'audio/ogg', 'audio/mp4'];
  const clock = (s) => arDigits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  /* `performance.now` لا ساعة الجهاز: من تبدّلت ساعتُه لا تتبدّل مدّةُ تسجيله */
  const elapsed = () => Math.min(VOICE_MAX, Math.floor((performance.now() - taping.started) / 1000));

  function paintVoice(problem = '') {
    voiceBox.hidden = !canRecord || (submitBtn.hidden && !taping);
    if (submitBtn.hidden && taping) stopTape();           // صار الطلبُ ناقصًا: يُحفظ ما قيل
    voiceBox.classList.toggle('is-on', !!taping);
    recUse.setAttribute('href', taping ? '#i-stop' : !clip ? '#i-mic' : playing ? '#i-stop' : '#i-play');
    recLabel.textContent = taping ? `أوقف التسجيل · ${clock(elapsed())}`
      : !clip ? 'سجّل رسالة صوتية'
        : playing ? 'أوقف' : `اسمع رسالتك · ${clock(clip.seconds)}`;
    dropBtn.hidden = !clip || !!taping;
    voiceNote.textContent = problem || (taping ? 'نسمعك. دقيقةٌ على الأكثر.'
      : clip ? 'تُرسل مع طلبك.' : 'اختياري. تصل المكتب مع طلبك.');
  }

  async function startTape() {
    if (taping || opening || state.sending) return;
    stopMic();
    opening = true;
    const mine = round;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch {
      opening = false;
      paintVoice('لم يُسمح بالميكروفون. اسمح به من إعدادات المتصفّح.');
      return;
    }
    opening = false;
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (mine !== round || state.sending || submitBtn.hidden) { release(); return; }
    let tape;
    try {
      const type = KINDS.find((k) => MediaRecorder.isTypeSupported(k));
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 });
      tape = { recorder, release, chunks: [], started: performance.now() };
      recorder.addEventListener('dataavailable', (e) => { if (e.data.size) tape.chunks.push(e.data); });
      recorder.addEventListener('stop', () => keepTape(tape));
      recorder.start();
    } catch {
      release();
      paintVoice('تعذّر التسجيل على هذا الجهاز.');
      return;
    }
    taping = tape;
    tape.tick = setInterval(() => { if (elapsed() >= VOICE_MAX) stopTape(); else paintVoice(); }, 250);
    paintVoice();
  }

  function stopTape() {
    if (taping?.recorder.state === 'recording') taping.recorder.stop();
  }
  /** يُنهي تسجيلًا جاريًا وينتظر مقطعه: من أرسل وهو يسجّل وصل ما قاله */
  const endTape = () => (taping ? new Promise((done) => {
    taping.done = done;
    setTimeout(done, 3000);                     // متصفّحٌ لا يقول «توقّفت»: لا يُحبس الإرسال
    stopTape();
  }) : null);

  function keepTape(tape) {
    clearInterval(tape.tick);
    tape.release();
    if (taping !== tape) return;                  // حُذف وهو يُسجَّل
    const seconds = Math.max(1, elapsed());
    taping = null;
    const blob = new Blob(tape.chunks, { type: tape.recorder.mimeType || tape.chunks[0]?.type });
    if (blob.size) clip = { blob, seconds, url: URL.createObjectURL(blob) };
    paintVoice();
    tape.done?.();
  }

  function dropVoice() {
    const tape = taping;
    taping = null;
    if (tape) {
      clearInterval(tape.tick);
      if (tape.recorder.state !== 'inactive') tape.recorder.stop();
      tape.release();
    }
    playing?.pause();
    playing = null;
    if (clip) URL.revokeObjectURL(clip.url);
    clip = null;
  }

  function hear() {
    if (playing) { playing.pause(); playing = null; paintVoice(); return; }
    const audio = playing = new Audio(clip.url);
    const over = () => { if (playing === audio) { playing = null; paintVoice(); } };
    audio.addEventListener('ended', over);
    audio.play().catch(over);
    paintVoice();
  }

  recBtn.addEventListener('click', () => { if (taping) stopTape(); else if (clip) hear(); else startTape(); });
  dropBtn.addEventListener('click', () => { dropVoice(); paintVoice(); recBtn.focus({ preventScroll: true }); });
  /* صفحةٌ أُخفيت يقطع الهاتفُ ميكروفونها: يُحفظ ما قيل */
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopTape(); });

  /* تُرفع بعد قبول الطلب: لا يُعطَّل طلبٌ بصوتٍ لم يصعد */
  async function sendVoice(order, voice) {
    const line = $('voSent');
    line.textContent = 'نرسل رسالتك الصوتية…';
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 60_000);
    let sent = false;
    try {
      const res = await fetch(`${API}/api/public/order/voice`, {
        method: 'POST',
        signal: stop.signal,
        headers: {
          'content-type': voice.blob.type, 'x-order-code': order.code,
          'x-order-track': order.track, 'x-voice-seconds': String(voice.seconds),
        },
        body: voice.blob,
      });
      sent = res.ok;
    } catch { /* يُقال تحته */ }
    clearTimeout(timer);
    if (!line.isConnected) return;               // بدأ طلبًا آخر
    if (sent) { line.textContent = 'رسالتك الصوتية وصلت المكتب.'; return; }
    line.textContent = 'لم تصل رسالتك الصوتية. ';
    const again = document.createElement('button');
    again.type = 'button'; again.className = 'vo-card__edit'; again.textContent = 'أعد إرسالها';
    again.addEventListener('click', () => sendVoice(order, voice));
    line.append(again);
  }

  /* ------------------------------ الصوت ------------------------------ */

  /* الإملاء في المتصفّح نفسه: لا يُرسل منه إلّا النصّ. وهذه الواجهة أخشنُ
     ممّا تبدو، فما يلي مكتوبٌ على سلوكها الفعليّ
     لا على وصفها:

     ١. **`continuous` مطفأةٌ افتراضًا**، فينتهي الالتقاط عند أوّل سكتة.
        والزبون يسكت بين جُمَله طبعًا — «ودي أوصل أغراض…» ثم يفكّر — فكان
        الطلب يُقطع عند أوّل شطر ويُرسل ناقصًا وينطفئ الزرّ. وهذا وحده
        يجعل الصوت يبدو معطوبًا وإن كان كل سطرٍ فيه صحيحًا.
     ٢. **`end` يقع بعد `error` أيضًا** (هكذا تنصّ الواجهة). فكان معالجُ
        النهاية يمسح رسالة الخطأ التي يحتاجها الزبون ويرسل ما في الحقل.
     ٣. **كروم ينهي الجلسة على السكوت** حتى مع `continuous`، فيلزم استئنافٌ
        صامت ما دام الزبون لم يطلب الإيقاف — وبحدٍّ لئلّا تدور الحلقة أبدًا.
     ٤. **قائمة النتائج تُصفَّر مع كل جلسة**، فما ثبت في جلسةٍ سابقة يُحفظ
        عندنا وإلّا ضاع عند أوّل استئناف.
     ٥. **الواجهة تحتاج سياقًا آمنًا** (HTTPS). وعلى نشرٍ بلا شهادة يظهر
        الزرّ ويَعِد بما لا يستطيع: يضغطه الزبون فلا يقع شيء. */

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  /* الصفحة بلا نصٍّ ساكن، فالسطر تحت الملتقط يبقى فارغًا في السكون.
     ولا يُترك أبدًا: الالتقاط يقول فيه إنّه يسمع، والخطأ يقول فيه سببه —
     وذلك بيانُ حالٍ لا كتيّب. */
  const IDLE_HINT = '';
  const MAX_RESTARTS = 20;      // ‏استئنافٌ صامت بعد سكوتٍ يُنهيه المتصفّح
  const MAX_SESSION_MS = 90_000; // ميكروفونٌ منسيّ لا يبقى مفتوحًا للأبد
  /* يُنهي إملاءً جاريًا بلا إرسال. وبلا ميكروفونٍ لا يفعل شيئًا. */
  let stopMic = () => {};

  if (!SR) {
    mic.hidden = true;
    hint.textContent = 'متصفّحك لا يدعم الإدخال الصوتي — اكتب طلبك كتابةً.';
  } else if (!window.isSecureContext) {
    /* لا يُعرض زرٌّ لا يعمل: الواجهة تشترط سياقًا آمنًا، فبلا HTTPS تفشل
       بلا رسالة. الكتابة تبقى الطريق الكامل. */
    mic.hidden = true;
    hint.textContent = 'الإدخال الصوتي يحتاج اتصالًا آمنًا (HTTPS) — اكتب طلبك كتابةً.';
  } else {
    const rec = new SR();
    rec.lang = 'ar-KW';
    rec.interimResults = true;
    rec.continuous = true;
    if ('maxAlternatives' in rec) rec.maxAlternatives = 1;

    let listening = false;   // الزبون يريد الاستماع
    let stopping = false;    // ضغط الإيقاف: ننهي عند `end`
    let failed = false;      // وقع خطأ: لا يمسح `end` رسالته ولا يرسل
    let committed = '';      // ما ثبت في جلساتٍ سابقة (تُصفَّر قائمة النتائج)
    let restarts = 0;
    let deadline = 0;

    const setIdle = (msg) => {
      listening = false; stopping = false;
      mic.setAttribute('aria-pressed', 'false');
      mic.setAttribute('aria-label', 'تكلّم بطلبك');
      hint.classList.remove('is-listening');
      hint.textContent = msg || IDLE_HINT;
    };

    /* **المساحة وحدها هي ما يُرسل — لا هي و`committed` معًا.**
       كان هنا `committed + ' ' + input.value`، و`committed` مكتوبٌ أصلًا
       في المساحة (انظر معالج `result` تحته). فكان كلّ ما سُمع قبل السكتة
       يُرسل مرّتين. وقيس على الجلسة كما يجريها المتصفّح:

         «ودي أطرش أغراض من حولي» ‹سكتة› «للفحيحيل»
         → «ودي أطرش أغراض من حولي ودي أطرش أغراض من حولي للفحيحيل»

       والسكتة بين الجملتين هي الحال الغالبة لا النادرة — بل هي سببُ آلة
       الاستئناف كلّها. ومثلها من كتب نصف طلبه ثمّ أكمله نطقًا: يُضاعَف
       المكتوب. و`committed` ليس مصدرًا ثانيًا للنصّ، إنّما ذاكرةٌ تُعيد
       بناء المساحة بعد أن تُصفَّر قائمة نتائج المتصفّح. */
    const finish = () => {
      const said = input.value.trim().replace(/\s+/g, ' ');
      committed = ''; restarts = 0; input.value = ''; baseH();
      if (said) turn(said);
    };

    /* **من أرسل وهو يُملي انتهى إملاؤه.** نتائج الجلسة تتراكم، فكانت أوّل
       كلمةٍ بعد الإرسال تعيد ما أُرسل إلى المساحة فيُرسل مرّتين — ويبقى
       الميكروفون يسمع بعد وصول الطلب. */
    stopMic = () => {
      if (!listening) return;
      failed = true;                // `end` بعده لا يرسل
      rec.abort();
      setIdle('');
    };

    rec.addEventListener('result', (e) => {
      if (!listening) return;
      let t = '';
      for (const r of e.results) t += r[0].transcript;
      /* المعروض = ما ثبت سابقًا + ما تُسمعه هذه الجلسة */
      input.value = (committed ? committed + ' ' : '') + t.trim();
      grow();
    });

    rec.addEventListener('error', (e) => {
      /* «aborted» يقع حين نوقف نحن، و«no-speech» حين تمرّ سكتة — وليسا
         عطبًا يُخبَر به الزبون. ما عداهما يُشرح ويُنهي الجلسة. */
      if (e.error === 'aborted') return;
      if (e.error === 'no-speech' && listening && !stopping) return;
      failed = true;
      setIdle(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'لم يُسمح بالميكروفون — اسمح به من إعدادات المتصفّح، أو اكتب طلبك.'
          : e.error === 'network'
            ? 'تعذّر الاتصال بخدمة التعرّف — اكتب طلبك أو أعد المحاولة.'
            : 'تعذّر الالتقاط — أعد المحاولة أو اكتب طلبك.'
      );
    });

    rec.addEventListener('end', () => {
      /* **الفشل يمنع الإرسال، ولا يمحو شيئًا.**
         كان يُفرّغ المساحة، فمن كتب «اسمي بدر ورقمي ٥٥٥٠١٠٢٠» ثمّ ضغط
         الميكروفون فمُنع الإذن، وجد كتابته قد مُحيت — والرسالة تقول له
         «أو اكتب طلبك» بعد أن أُتلف ما كتب. وكذلك من انقطعت عنه خدمة
         التعرّف بعد جملةٍ صحيحة: تُمحى الجملة. فما في المساحة يبقى
         للزبون يصحّحه أو يرسله بيده، و`committed` وحده يُصفَّر لأن
         المساحة صارت هي المصدر الوحيد. */
      if (failed) { failed = false; committed = ''; return; }

      /* أنهى المتصفّح الجلسة والزبون لم يطلب ذلك: نُثبّت ما سُمع ونستأنف
         بصمت، فلا ينقطع الطلب عند سكتةٍ بين جملتين. */
      if (listening && !stopping && restarts < MAX_RESTARTS && Date.now() < deadline) {
        committed = input.value.trim();
        restarts++;
        try { rec.start(); return; } catch { /* تعذّر الاستئناف: نُنهي */ }
      }
      setIdle(listening && !stopping ? 'انتهى وقت الالتقاط — أُرسل ما سُمع.' : '');
      finish();
    });

    mic.addEventListener('click', () => {
      if (listening) { stopping = true; hint.textContent = 'أُنهي…'; rec.stop(); return; }
      stopTape();                 // ميكروفونٌ واحد: يُحفظ المقطع ثمّ يبدأ الإملاء
      /* لا يُمحى ما كتبه الزبون بيده: يُثبَّت ويُبنى عليه الكلام.
         والإملاء يُكتب في المساحة، فتعود هي. */
      keyboard(null);
      committed = input.value.trim();
      failed = false; restarts = 0;
      deadline = Date.now() + MAX_SESSION_MS;
      try { rec.start(); } catch { setIdle('تعذّر بدء الالتقاط — أعد المحاولة.'); return; }
      listening = true; stopping = false;
      mic.setAttribute('aria-pressed', 'true');
      mic.setAttribute('aria-label', 'أنهِ الالتقاط');
      hint.classList.add('is-listening');
      hint.textContent = 'أسمعك… تكلّم بطلبك كاملًا، واضغط الزرّ حين تنتهي.';
    });
  }

  /* المساحة تنمو بما فيها إلى سقفها ثم تُمرَّر. تُستدعى بعد كل كتابةٍ
     وبعد كل ما يكتبه الالتقاط الصوتي فيها.

     والسقف يُحسب من **الملتقط كلّه** لا من المساحة وحدها: للملتقط حشوٌ
     وسطرُ تلميحٍ تحته، فسقفٌ على المساحة بنسبةٍ من الشاشة يجعل أسفله يقع
     تحت الطيّة. قِيس ذلك: مساحةٌ بسقف ٤٠vh جعلت أسفل الملتقط عند ٨٩٨ في
     شاشةٍ طولها ٨٤٤. فيُطرح ما ليس مساحةً من الحساب. */
  /** ارتفاع الملتقط الحاليّ إلى الأنماط: عليه تُحسب هوامش التمرير */
  function publishHeight() {
    document.documentElement.style.setProperty('--composer-h', composer.offsetHeight + 'px');
  }

  /* **زرّ الإرسال يقول إن كان له ما يرسله.**
     المساحة بلا نائبٍ نصّيّ (الصفحة كلمةٌ واحدة)، فكان الملتقط صندوقًا
     فارغًا وفيه زرٌّ صلبٌ لامع لا يفعل شيئًا لو ضُغط — لمعانٌ يَعِد بفعلٍ
     لا يقع. فيهدأ ما دام لا شيء ليُرسل، ويستوي حين يُكتب حرف. وهذه
     إشارةٌ بلا كلمة، وهو المطلوب في صفحةٍ نُزع منها كلّ نصّ. */
  const sendBtn = form.querySelector('.vo-typebar__send');
  const markReady = () => {
    if (sendBtn) sendBtn.dataset.ready = box().value.trim() ? 'yes' : 'no';
  };

  function grow() {
    if (input.hidden) { publishHeight(); markReady(); return; }   // المخفيّ لا يُقاس
    const chrome = composer.offsetHeight - input.offsetHeight;   // حشوٌ وتلميحٌ وحدود
    const cap = Math.max(96, Math.round(innerHeight * 0.55) - chrome);
    /* إلى ارتفاعه في ورقة الأنماط لا إلى `auto`: `auto` تعني `rows` (ثلاثة)،
       فكان الملتقط يقفز من سطرٍ إلى ثلاثة عند أوّل حرفٍ في الحديث. */
    input.style.height = '';
    input.style.height = Math.min(input.scrollHeight, cap) + 'px';
    publishHeight();
    markReady();
  }
  publishHeight();
  markReady();
  addEventListener('resize', () => { if (input.style.height) grow(); else publishHeight(); });
  /* والملتقط يقصر حين يبدأ الحديث ويطول بسطر التلميح: يُنشر ارتفاعه كلّما
     تغيّر، لا حين تتغيّر النافذة وحدها. */
  if ('ResizeObserver' in window) new ResizeObserver(publishHeight).observe(composer);
  /* العودة إلى ثلاثة أسطر — وتُقرأ حالة الزرّ معها، فالمساحة تُفرَّغ هنا
     بعد الإرسال ولولا ذلك لبقي الزرّ مستويًا وما عاد فيه ما يُرسل. */
  const baseH = () => { input.style.height = ''; unsuggest(); publishHeight(); markReady(); };

  input.addEventListener('input', () => { grow(); narrow(); suggest(); });
  /* الاقتراحُ يزول مع تركِ المساحة، وضغطتُه لا تأخذ التركيز فلا تنطوي اللوحة */
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) unsuggest(); });
  /* و«أدخل» في حقلَي السطر يُرسل من نفسه */
  for (const b of Object.values(OWN)) b.addEventListener('input', markReady);
  /* **زرّ الإرسال لا يأخذ التركيز.** كان يأخذه فتنطوي لوحة المفاتيح بعد كلّ
     جواب، ويضغط الزبون المساحة من جديد ليكتب التالي. */
  for (const b of [sendBtn, $('voGo'), pills]) b.addEventListener('mousedown', (e) => e.preventDefault());

  /* **المساحة لا تُرسل بـEnter من نفسها**، بخلاف حقل السطر الواحد. فلو
     تُرك الأمر لها لكتب الزبون طلبه وضغط Enter فنزل سطرٌ ولم يُرسل شيء،
     ولا شيء يقول له لماذا. فـEnter يُرسل، وShift+Enter ينزل سطرًا لمن
     أراد أن يفصل جملتين. */
  input.addEventListener('keydown', (e) => {
    if (steer(e)) return;
    if (e.key === 'Escape') unsuggest();
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    form.requestSubmit();
  });

  /* **لوحةُ مفاتيح آيفون لا تقصّر الصفحة، تغطّيها**: الملتقطُ الملتصق بأسفلها
     كان يقع تحت اللوحة. فيُقاس ما غطّته (‎--kb) ويُرفع فوقه، ويُؤتى بآخر ما
     قيل إلى ما بقي ظاهرًا. وأندرويد يقصّر الصفحة من نفسه (`interactive-widget`)
     فيخرج الفرق صفرًا. والتكبيرُ بإصبعين ليس لوحة. */
  const vv = window.visualViewport;
  let keypad = false;
  function lift() {
    const root = document.documentElement;
    const short = root.clientHeight - vv.height;
    const now = composer.contains(document.activeElement) && document.activeElement.matches('input, textarea')
      && vv.scale < 1.05 && short > 80;          // أقلُّ منها شريطُ المتصفّح لا لوحة
    const covered = now ? Math.max(0, Math.round(short - vv.offsetTop)) : 0;
    if (covered !== kb) { kb = covered; root.style.setProperty('--kb', `${kb}px`); }
    composer.classList.toggle('has-kb', now);
    const opened = now && !keypad;
    keypad = now;
    if (opened) showLast();
  }
  /* آخرُ الحديث إلى فوق الملتقط */
  function showLast() {
    const last = chat.lastElementChild;
    if (!last || !hero.hidden) return;
    const r = last.getBoundingClientRect();
    const over = r.bottom + 8 - composer.getBoundingClientRect().top;
    const spare = r.top - (vv?.offsetTop || 0) - topHeight() - stuckBar() - 8;    // ولا يُدفع أوّلُه خارجًا
    if (over > 0 && spare > 0) scrollBy({ top: Math.min(over, spare), behavior: 'instant' });
  }
  /* **وأندرويد يقصّر الصفحة نفسها** حين تُفتح اللوحة فلا يراها `lift`: يبقى
     موضعُ التمرير فيقع آخرُ سؤالٍ تحت الملتقط. ولمن كان يراه وحده، فمن صعد
     ليقرأ ما سبق لا يُنزَل. */
  let tall = innerHeight;
  addEventListener('resize', () => {
    const was = tall;
    tall = innerHeight;
    if (was - tall < 80 || !composer.contains(document.activeElement)) return;
    const last = chat.lastElementChild;
    if (last && last.getBoundingClientRect().top < was - composer.offsetHeight) showLast();
  });
  if (vv) {
    vv.addEventListener('resize', lift);
    vv.addEventListener('scroll', lift);
    composer.addEventListener('focusin', lift);
    composer.addEventListener('focusout', () => setTimeout(lift));
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    stopMic();
    const t = box().value;
    box().value = '';
    baseH();
    turn(t);
  });
  submitBtn.addEventListener('click', submitOrder);

  heardEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b) return;
    if (card.classList.contains('is-open')) {
      openBar(false);
      /* زرٌّ طُوي تحت من ضغطه بلوحة المفاتيح: يُحمل تركيزه إلى السؤال */
      if (keys) { b.blur(); lostFocus = true; }
    }
    edit(b.dataset.edit);
  });

  /* تُطلب عند فتح الصفحة لا عند الحاجة: تكون حاضرةً قبل أن يُسأل عنها */
  const loadAreas = () => fetch(`${API}/api/public/areas`, { signal: limit() })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !Array.isArray(d.governorates)) return;
      GOVS = d.governorates; SAY = d.say || {};
    })
    .catch(() => { /* بلا القائمة يُسأل نصًّا كما كان */ });
  let areasReady = loadAreas();

  askService(GREETING, true);
  showKept();

  /* ------------------------------ الثيمة ------------------------------ */
  /*
   * ثلاث حالات لا اثنتان: **تفضيل النظام** هو الأصل، ويقطع الزبون بالفاتح
   * أو الداكن. ولولا الحالة الثالثة لما عاد من اختار مرّةً إلى ما يختاره
   * جهازه بالليل والنهار.
   *
   * والقيم كلّها في `site.css` بـ`light-dark`، فليس على هذا السطر إلّا أن
   * يكتب `data-theme` على الجذر — فتتبدّل `color-scheme` وتتبعها اللوحة
   * كلّها دفعةً واحدة، وتتبعها أدوات المتصفّح: شريط التمرير والقوائم.
   *
   * ويُحفظ الاختيار في `localStorage` لأنّه تفضيل هذا الجهاز لا بيانَ
   * طلب: لا يُرسل إلى الخادم ولا يُعرف عنه شيء.
   */
  const themeBtn = $('voTheme');
  if (themeBtn) {
    const KEY = 'mawsool-theme';
    const ORDER = ['auto', 'light', 'dark'];
    const LABEL = { auto: 'الثيمة: تتبع النظام', light: 'الثيمة: فاتحة', dark: 'الثيمة: داكنة' };
    /* الرمز يقول الحالة القائمة لا ما ستصير إليه: شمسٌ للفاتحة، وهلالٌ
       للداكنة، ورمزُ ما يختاره الجهاز حين تتبعه. */
    const sysDark = window.matchMedia('(prefers-color-scheme: dark)');
    const iconUse = themeBtn.querySelector('use');
    /* الشعار رسمتان يختار بينهما `<picture>` على تفضيل النظام. فإن قطع
       الزبون بخلافه حُوِّل شرطُ المصدر: `all` يُلزمه، و`not all` يُسقطه. */
    const brandDark = $('voBrandDark');

    let mode = 'auto';
    try { if (ORDER.includes(localStorage.getItem(KEY))) mode = localStorage.getItem(KEY); } catch { /* تصفّحٌ خاصّ */ }

    function applyTheme() {
      const dark = mode === 'dark' || (mode === 'auto' && sysDark.matches);
      if (mode === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = mode;
      themeBtn.setAttribute('aria-label', LABEL[mode]);
      iconUse.setAttribute('href', dark ? '#i-moon' : '#i-sun');
      if (brandDark) brandDark.media = mode === 'auto' ? '(prefers-color-scheme: dark)' : (dark ? 'all' : 'not all');
    }

    themeBtn.addEventListener('click', () => {
      mode = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
      try { localStorage.setItem(KEY, mode); } catch { /* لا يمنع التبديل */ }
      applyTheme();
    });

    /* ومن ترك الأمر لجهازه يتبعه وهو على الصفحة: الجهاز يقلب لوحته عند
       الغروب، فلا يبقى الرمز يقول شمسًا والصفحة داكنة. */
    sysDark.addEventListener('change', () => { if (mode === 'auto') applyTheme(); });
    applyTheme();
  }
})();
