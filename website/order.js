/* وكيل الطلب على واجهة موصول.
 *
 * ما هو: بابُ استقبالٍ يفهم كلام الزبون ويجمع حقول الطلب ثم يرسله للمكتب.
 * الفهم كلّه في الخادم (`/api/public/order/parse`) — المستخرِج القاعديّ نفسه
 * الذي تستعمله اللوحة: يقترح ولا يخمّن، وما لم يُقَل يبقى فارغًا ويُسأل عنه.
 *
 * الخادم بلا حالة: كلُّ جولةٍ تُرسل الحديثَ كلّه من أوّله، فالتصحيح
 * والإضافة يعملان بالتراكم لا بجلسةٍ محفوظة. والصوت يُلتقط في المتصفّح
 * نفسه (Web Speech) فلا يغادر تسجيلٌ الجهاز — يُرسل النصّ وحده.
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

  const $ = (id) => document.getElementById(id);
  const hero = $('voHero'), chat = $('voChat'), card = $('voCard');
  const heardEl = $('voHeard'), missingEl = $('voMissing'), submitBtn = $('voSubmit');
  const noteEl = $('voNote');
  const done = $('voDone'), composer = $('voComposer');
  const mic = $('voMic'), form = $('voForm'), input = $('voInput'), hint = $('voHint');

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
  const REQUIRED = ['pickup_area', 'dropoff_area', 'customer_name', 'customer_phone'];

  /* السؤال بصيغةٍ يفهمها المستخرِج إذا أُجيب بمثلها — القالب جزء من العقد */
  const ASK = {
    customer_name: 'ما اسمك؟ <b>قل مثلًا: اسمي نورة</b>',
    customer_phone: 'ما رقم هاتفك؟ <b>قل مثلًا: رقمي ٩٩٠٠٠٠٠٠</b>',
    pickup_area: 'من أين نستلم؟ <b>قل مثلًا: الاستلام من السالمية قطعة ٤</b>',
    dropoff_area: 'إلى أين نوصّل؟ <b>قل مثلًا: التسليم في الجابرية قطعة ٧</b>',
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
    customer_phone: (f) => `رقمك ⁦${arDigits(f.customer_phone)}⁩`,
    pickup_area: (f) => `الاستلام من ${f.pickup_area}${f.pickup_block ? ' قطعة ' + arDigits(f.pickup_block) : ''}`,
    dropoff_area: (f) => `التسليم في ${f.dropoff_area}${f.dropoff_block ? ' قطعة ' + arDigits(f.dropoff_block) : ''}`,
  };
  const arDigits = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

  /* الافتتاح: يحيّي الوكيل أوّلًا ويعرض الخدمة بأزرار، قبل أن يُطلب شيء.
     والكلام هنا وصفٌ لما يفعله الوكيل لا وعدٌ بوقتٍ أو سعر. */
  const GREETING = 'أهلًا بك في موصول. أنا وكيل الطلبات، أرتّب توصيلك معك خطوةً بخطوة.<br>' +
    'نربطك بكابتنٍ بسيارةٍ حديثة داخل الكويت، وموصول وسيطٌ بينكما.<br>' +
    'اختر نوع الخدمة، أو اكتب طلبك مباشرةً.';
  const SERVICES = ['توصيل', 'توصيل طلبات'];
  const TIMES = ['الآن', 'صباحًا', 'ظهرًا', 'عصرًا', 'مساءً', 'أي وقت'];
  /* الجملة التي تُرسل للخادم حين يُختار الحيّ بالزرّ: هي نفسها ما يكتبه الزبون،
     فيمرّ على المستخرِج نفسه ولا يُقرّ الخادم ما لا يفهمه. (إضافة اسم المحافظة
     إليها قِيست فأضافت محافظةً منطقةً ثانية حين يكون اسمها اسم حيّ.) */
  const AREA_PHRASE = {
    pickup_area: (a) => `الاستلام من ${a}`,
    dropoff_area: (a) => `التسليم في ${a}`,
  };
  /* المحافظات والمناطق من الخادم (`/api/public/areas`) لا من نسخةٍ في الصفحة.
     فإن تعذّر تحميلها يُسأل الزبون نصًّا كما كان. */
  let GOVS = null;

  /* حين لا يصل من الدورة شيء: يُقال ذلك صراحةً ومعه المثال — لا يُعاد
     السؤال بنصّه. الزبون الذي يرى سؤاله نفسه خمس مرّات يظنّ الآلة معطوبة،
     والذي يُقال له «ما وصلني رقم» يعرف أنّ عليه أن يكتبه بصيغةٍ أخرى. */
  const MISSED = {
    customer_name: 'ما وصلني اسم. اكتبه هكذا: <b>اسمي نورة</b>',
    customer_phone: 'ما وصلني رقم هاتف. اكتبه بأرقامه: <b>٩٩٠٠٠٠٠٠</b>',
    pickup_area: 'ما وصلتني منطقة استلام. اكتبها هكذا: <b>من السالمية قطعة ٤</b>',
    dropoff_area: 'ما وصلتني منطقة تسليم. اكتبها هكذا: <b>إلى الجابرية قطعة ٧</b>',
  };

  /* الصيغة المختصرة حين يُعاد السؤال نفسه بعد جواب عن سؤال الزبون */
  const ASK_SHORT = {
    customer_name: 'ولنكمل طلبك: ما اسمك؟',
    customer_phone: 'ولنكمل: ما رقم هاتفك؟',
    pickup_area: 'ولنكمل: من أين نستلم؟',
    dropoff_area: 'ولنكمل: إلى أين نوصّل؟',
  };
  /* الجواب القصير يُغلَّف بعنوان الحقل المنتظَر («السالمية» ← «الاستلام من
     السالمية»)، والتغليف **في الخادم** لا هنا: هو قرارٌ يسبق القراءة، ولو
     وقع في المتصفّح أوّلًا لصار سؤالُ الزبون «كم سعر التوصيل؟» كلامًا
     معنونًا «اسمي كم سعر التوصيل» فلا يُعرف سؤالًا بعدها. الخادم يقرّر
     أوّلًا: سؤالٌ يُجاب، أو كلامُ طلبٍ يُغلَّف — ويردّ في `accepted` ما ضمّه
     فعلًا لنحفظه كما استُعمل. */

  const state = {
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
    time: '',           // وقت التوصيل كما اختاره بالزرّ
    areaGov: {},        // المحافظة المختارة لكل طرف، لتُعرض مناطقها
    chipAsked: {},      // أزرار الحيّ معروضةٌ وفي انتظار ضغطةٍ لكل طرف
    areaTry: {},        // كم مرّةً اختير حيٌّ بالزرّ لكل طرف — فإن لم يُفهم سُئل نصًّا
    timeAsked: false,   // أزرار الوقت معروضة وفي انتظار ضغطة
  };

  /* ------------------------------ العرض ------------------------------ */

  function bubble(kind, html) {
    chat.hidden = false;
    const div = document.createElement('div');
    div.className = `vo-msg vo-msg--${kind}`;
    div.innerHTML = html;
    chat.append(div);
    div.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return div;
  }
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
  };
  function gaps() {
    const p = state.parsed || {};
    const f = p.fields || {};
    const said = p.missing || [];
    return REQUIRED.filter((k) => !f[k])
      .map((k) => said.find((m) => m.field === k) || { field: k, why: WHY[k] });
  }

  function renderCard() {
    const p = state.parsed;
    /* الخدمة والوقت يُختاران بالزرّ فلا يصلان من الخادم: يُعرضان هنا مع ما فُهم */
    const chosen = [state.service && `نوع الخدمة: ${state.service}`, state.time && `الوقت: ${state.time}`]
      .filter(Boolean);
    if (!p && !chosen.length) { card.hidden = true; return; }
    const missingReq = gaps();
    const needTime = needsTime();
    const heard = [...chosen, ...((p && p.heard) || [])];
    if (!heard.length && !missingReq.length && !needTime) { card.hidden = true; return; }
    card.hidden = false;
    const missing = needTime ? [...missingReq, { why: 'لم يُختر وقت التوصيل' }] : missingReq;
    heardEl.innerHTML = heard.map((h) => `<li>${esc(h)}</li>`).join('');
    missingEl.innerHTML = missing.map((m) => `<li>${esc(m.why)}</li>`).join('');
    submitBtn.hidden = missing.length !== 0;
    noteEl.hidden = submitBtn.hidden;
  }

  /* الوقت يُسأل بعد المنطقتين: لا يُطلب إلا حين يكون الطلب قد تحدّد مكانه */
  function needsTime() {
    const f = (state.parsed && state.parsed.fields) || {};
    return !!(f.pickup_area && f.dropoff_area) && !state.time;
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
  function acknowledge() {
    const f = (state.parsed && state.parsed.fields) || {};
    /* الجديد **والمصحَّح** كلاهما خبر. كان يُقارَن الحضورُ وحده (فارغ ←
       ممتلئ)، فمن قال «لا، اسمي فهد» بعد «بدر» رأى الوكيل يمضي إلى
       «اكتمل الطلب» ولا يذكر التصحيح بكلمة. والتصحيح أولى بالإقرار من
       الجديد: صاحبه يعرف أنّ شيئًا فُهم خطأً، وينتظر أن يرى أنّه صُحّح.

       ويُقارَن **نصُّ الإقرار** لا قيمةُ الحقل، فتُلتقط القطعةُ أيضًا:
       من قال «السالمية» ثمّ «السالمية قطعة ٤» أضاف شيئًا يستحقّ أن يُقال،
       واسم المنطقة لم يتغيّر. */
    const line = (k) => (f[k] ? GOT[k](f) : null);
    const gained = REQUIRED.filter((k) => f[k] && line(k) !== state.values[k]);
    for (const k of REQUIRED) state.values[k] = line(k);
    if (!gained.length) return false;
    bubble('agent', 'تمام — ' + esc(gained.map((k) => GOT[k](f)).join('، ')) + '.');
    return true;
  }

  function nextQuestion(gained) {
    const missingReq = gaps();
    /* بعد المنطقتين يأتي الوقت بالأزرار، قبل الاسم والرقم — كما يُرتَّب الطلب على الهاتف */
    if (needsTime()) {
      state.pendingField = null;
      if (state.timeAsked) bubble('agent', 'اختر وقت التوصيل من الأزرار أعلاه.');
      else askTime();
      return;
    }
    if (!missingReq.length) {
      state.pendingField = null;
      bubble('agent', 'اكتمل الطلب. راجع الملخّص ثم اضغط <b>«أرسل الطلب إلى موصول»</b>.');
      /* ويُؤتى بالزرّ إلى العين. الملتقط ملتصقٌ بأسفل الشاشة، وقياسٌ على
         ٣٢٠px وجد الزرّ خلفه تمامًا (٩١٧–٩٧٢ تحت ملتقطٍ يبدأ عند ٨٨٧):
         يقول الوكيل «اضغط أرسل» والزرّ غير مرئيّ ولا مضغوط، ولا يعرف
         الزبون أنّ عليه أن يمرّر. و‎scroll-margin يوقفه فوق الملتقط. */
      /* قفزةٌ لا انزلاق: الانزلاق يُبقي الزرّ يتحرّك تحت الإصبع لحظةً بعد
         أن صار مرئيًّا، فتقع الضغطة على ما تحته. */
      requestAnimationFrame(() => submitBtn.scrollIntoView({ block: 'end' }));
      return;
    }
    /* سؤالٌ معه اقتراح «هل تقصد؟» يتقدّم: جوابه ضغطة زرّ، وتركُه معلّقًا
       يجعل الزبون يجيب عن غيره والخطأ باقٍ. */
    const m = missingReq.find((x) => x.hint || x.choices) || missingReq[0];
    /* المنطقة تُسأل بالأزرار: المحافظة ثم الحيّ. ومن اختار حيًّا بالزرّ فلم يُفهم
       يُسأل نصًّا بعدها — وإلّا دار السؤال على نفسه بأزرارٍ لا تنفع. */
    const areaField = m.field === 'pickup_area' || m.field === 'dropoff_area';
    if (areaField && !m.hint && !m.choices && GOVS && !state.areaTry[m.field] && !state.chipAsked[m.field]) {
      state.pendingField = m.field;
      askArea(m.field);
      return;
    }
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
       (فيُختصر)، وسؤالٌ يُعاد ولم يصل شيء (فيُقال إنّه لم يصل). */
    let html = ASK[m.field] || esc(m.why);
    /* و«ما وصلني اسم» لا تُقال لمن سأل سؤالًا: هو لم يحاول أن يجيب، فاتّهامه
       بأنّه أجاب بما لا يُفهم عتبٌ في غير موضعه. تُختصر له وحدها. */
    const wasAsking = !!(state.parsed && (state.parsed.answer || state.parsed.unanswered));
    if (again && !gained && !wasAsking) html = MISSED[m.field] || ASK_SHORT[m.field] || html;
    else if (again) html = ASK_SHORT[m.field] || html;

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
    /* «هل تقصد…؟» يأتي من الخادم اقتراحًا لا قيمةً — زرٌّ يقبله الزبون */
    if (m.hint) {
      html = `${esc(m.why)}<br><button type="button" class="vo-hintbtn"
        data-hint="${esc(m.hint)}" data-from="${esc(m.hintFrom || '')}">نعم، أقصد ${esc(m.hint)}</button>`;
    } else if (m.choices) {
      /* اسمٌ يحتمل موضعين («السالمي»: منطقةٌ في الجهراء واسمٌ دارج
         للسالمية). الخادم لا يملأ أحدهما ويسأل — والسؤال بلا زرٍّ يُجيبه
         أسوأ من ألّا يُسأل: يرى الزبون سؤالًا لا يعرف كيف يردّ عليه. */
      html = `${esc(m.why)}<br>` + m.choices.map((c, i) =>
        /* المعروض الاسم، والمُرسل ما يفهمه الخادم بلا التباس — وإلّا عاد
           السؤال على نفسه بلا نهاية. */
        `<button type="button" class="vo-hintbtn"
          data-hint="${esc((m.choiceValues && m.choiceValues[i]) || c)}"
          data-from="${esc(m.choiceFrom || '')}">${esc(c)}</button>`).join(' ');
    }
    const b = bubble('agent', html);
    for (const btn of b.querySelectorAll('.vo-hintbtn')) {
      btn.addEventListener('click', () => applyHint(btn.dataset.from, btn.dataset.hint));
    }
  }

  /* --------------------------- الاختيار بالأزرار --------------------------- */

  /* أزرارٌ داخل فقاعة الوكيل. بعد أوّل ضغطةٍ تتعطّل كلّها: الاختيار مرّةٌ واحدة،
     فلا يُضغط غيره والطلب قد ذهب في اتّجاه. */
  function choiceButtons(labels, onPick) {
    const wrap = document.createElement('div');
    wrap.className = 'vo-choices';
    for (const label of labels) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vo-choice';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        for (const other of wrap.querySelectorAll('button')) other.disabled = true;
        btn.setAttribute('aria-pressed', 'true');
        onPick(label);
      });
      wrap.append(btn);
    }
    return wrap;
  }

  function greet() {
    bubble('agent', GREETING).append(choiceButtons(SERVICES, pickService));
  }

  function pickService(label) {
    state.service = label;
    state.said.push(`نوع الخدمة: ${label}`);
    hero.hidden = true;
    bubble('user', esc(label));
    renderCard();
    nextQuestion(false);
  }

  /* المحافظة ثم الحيّ، كلاهما بزرّ. والحيّ يُرسل جملةً كما يكتبها الزبون،
     فيمرّ على المستخرِج نفسه. */
  function askArea(field) {
    const gov = state.areaGov[field];
    if (gov) { askAreaIn(field, gov); return; }
    state.chipAsked[field] = true;
    const q = field === 'pickup_area' ? 'من أي محافظة نستلم؟' : 'إلى أي محافظة نوصّل؟';
    bubble('agent', q).append(choiceButtons(GOVS.map((g) => g.name), (name) => {
      state.areaGov[field] = name;
      bubble('user', esc(name));
      askAreaIn(field, name);
    }));
  }

  function askAreaIn(field, gov) {
    state.chipAsked[field] = true;
    const areas = GOVS.find((g) => g.name === gov).areas;
    const q = field === 'pickup_area' ? `ومن أي منطقة في ${gov}؟` : `وإلى أي منطقة في ${gov}؟`;
    bubble('agent', q).append(choiceButtons(areas, (area) => {
      state.chipAsked[field] = false;
      state.areaTry[field] = (state.areaTry[field] || 0) + 1;
      turn(AREA_PHRASE[field](area));
    }));
  }

  function askTime() {
    state.timeAsked = true;
    state.pendingField = null;
    bubble('agent', 'متى تريد التوصيل؟').append(choiceButtons(TIMES, (t) => {
      state.timeAsked = false;
      state.time = t;
      state.said.push(`الوقت: ${t}`);
      bubble('user', esc(t));
      renderCard();
      nextQuestion(false);
    }));
  }

  /* ----------------------------- الجولات ----------------------------- */

  /* يُرسَل ما ثبت من الحديث، وآخر ما قيل خامًا، والحقل المنتظَر. الخادم
     يقرأ المناطق بمواضعها من الحديث كلّه، ويجعل الأخيرة تعلو على ما سبقها،
     ويقرّر أهي سؤالٌ يُجاب أم كلامُ طلبٍ يُضمّ. */
  async function parseAll(latest = '') {
    const res = await fetch(`${API}/api/public/order/parse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        utterances: state.utterances,
        latest,
        pending: state.pendingField || '',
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
    state.parsed = parsed;
  }

  /* **فقاعةُ انتظار.**
     الخادم بلا حالة، فكلُّ جولةٍ تُرسل الحديث كلّه وتأخذ وقتها. وقِيس على
     شبكةٍ بطيئة: بين كلام الزبون وردّ الوكيل **صمتٌ تامّ ٢٫٥ ثانية** — لا
     فقاعة ولا نقطة. والزبون لا يعرف: أوصل كلامه أم ضاعت الضغطة؟ فيعيدها.
     وثلاث نقاطٍ تقول «سمعتك، أفكّر» بلا كلمة. */
  let waitingBubble = null;
  const showWaiting = () => {
    if (waitingBubble) return;
    waitingBubble = bubble('agent', '<span class="vo-dots" aria-hidden="true"><i></i><i></i><i></i></span>');
    waitingBubble.classList.add('vo-msg--waiting');
    waitingBubble.setAttribute('aria-label', 'الوكيل يقرأ ما قلت');
  };
  const hideWaiting = () => { if (waitingBubble) { waitingBubble.remove(); waitingBubble = null; } };

  /**
   * **جولةٌ واحدة في كلّ مرّة.**
   *
   * الحديث (`state.utterances`) يُقرأ في أوّل الجولة ويُكتب في آخرها،
   * فجولتان متداخلتان تقرآن الحالة نفسها وتكتب الثانيةُ فوق الأولى.
   * قِيس ذلك: كُتب «من السالمية» ثمّ «إلى الجابرية» قبل أن يردّ الأوّل —
   * فوصلت البطاقة بالجابرية وحدها، **والسالمية سقطت** وقد قالها الزبون
   * ورآها في فقاعته. وهذا يقع كلّما تسرّع أحدٌ أو بطؤت شبكة.
   *
   * فما يُقال أثناء جولةٍ يصطفّ ويُؤخذ بعدها بترتيبه.
   */
  async function turn(text) {
    const raw = text.trim();
    if (!raw || state.sending) return;
    hero.hidden = true;
    bubble('user', esc(raw));
    if (state.busy) { state.queue.push(raw); return; }
    state.busy = true;
    try {
      await runTurn(raw);
      while (state.queue.length) await runTurn(state.queue.shift());
    } finally {
      state.busy = false;
      hideWaiting();
    }
  }

  async function runTurn(raw) {
    showWaiting();
    try {
      await parseAll(raw);
    } catch (err) {
      hideWaiting();
      failedTurn(raw, err);
      return;
    }
    hideWaiting();

    /* ما قاله الزبون يُحفظ كما قاله — بعد أن تنجح الجولة لا قبلها، فسطرٌ
       سقطت شبكتُه يُعاد إرساله فلا يُسجَّل مرّتين. */
    state.said.push(raw);

    /* ما ضمّه الخادم إلى الطلب يُحفظ كما ضمّه. والسؤال لا يُحفظ أصلًا —
       وهذا هو الفرق بين وكيلٍ يجيب وآخر يبتلع كلَّ ما يُقال طلبًا. */
    if (state.parsed.accepted) state.utterances.push(state.parsed.accepted);

    if (state.parsed.answer) {
      answerBubble(state.parsed.answer, raw);
      renderCard();
      nextQuestion(acknowledge());   // يعود إلى ما كان يسأل عنه، فلا يضيع خيط الطلب
      return;
    }
    if (state.parsed.unanswered) {
      bubble('agent', `${esc(state.parsed.unanswered)} ${WA_LINK}`);
      renderCard();
      nextQuestion(acknowledge());
      return;
    }

    renderCard();
    nextQuestion(acknowledge());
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
  function failedTurn(raw, err) {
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
        : /fetch|network|load failed/i.test(String(err && err.message))
          ? 'تعذّر الوصول إلى موصول.'
          : esc(String((err && err.message) || 'تعذّر الاتصال'));

    /* رقم الهاتف يُقرأ من الصفحة لا يُكتب هنا: هو مذكورٌ فيها أصلًا، وتكراره
       يجعل تغييره في موضعين — وينسى أحدهما. */
    const tel = document.querySelector('a[href^="tel:"]');
    const call = tel ? ` أو <a href="${esc(tel.getAttribute('href'))}">اتصل بنا</a>` : '';
    const action = permanent
      ? `اطلب على ${WA_LINK}${call} ونكمل معك.`
      : 'كلامك محفوظ — <button type="button" class="vo-hintbtn" data-retry>أعد المحاولة</button>';

    const b = bubble('agent', `${why} ${action}`);
    if (!input.value.trim()) { input.value = raw; grow(); }
    const retry = b.querySelector('[data-retry]');
    if (retry) retry.addEventListener('click', () => {
      b.remove();
      const t = input.value;
      input.value = ''; baseH();
      turn(t);
    });
  }

  const WA_LINK = '<a href="https://wa.me/96550599904" target="_blank" rel="noopener">واتساب</a>';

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
    const b = bubble('agent', esc(a.answer) + (a.handoff
      ? `<br><span class="vo-msg__aside">للتفصيل الدقيق: ${WA_LINK}</span>` : ''));
    if (!a.id || !asked) return;

    const aside = document.createElement('span');
    aside.className = 'vo-msg__aside';
    aside.innerHTML = '<button type="button" class="vo-nothelp">ما جاوبني</button>';
    b.append(aside);

    /* «وصلت» لا تُقال إلّا بردٍّ ناجح من الخادم. فإن تعذّر الإرسال — شبكة
       أو ردّ خطأ كحدّ الطلبات — يُقال ذلك، ويبقى الطريق إلى واتساب، وتُعرض
       الإعادة. وقبل هذا كانت «وصلت» تُقال حتى حين لم تصل، فيظنّ الزبون أنّ
       شكواه عند المكتب وهي ليست عنده. */
    const send = async () => {
      aside.textContent = 'أرسلها…';
      try {
        const res = await fetch(`${API}/api/public/faq/feedback`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ question: asked, faq_id: a.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          aside.innerHTML = `${esc(data.say || 'وصلت. ولسؤالك الآن:')} ${WA_LINK}`;
          return;
        }
      } catch { /* الشبكة سقطت: يُعرض الطريق والإعادة أدناه */ }
      aside.innerHTML = 'تعذّر الاتصال — <button type="button" class="vo-nothelp" data-feedback-retry>أعد المحاولة</button> · ' + WA_LINK;
      aside.querySelector('[data-feedback-retry]').addEventListener('click', send);
    };
    aside.querySelector('button').addEventListener('click', send);
  }

  /* تصحيح «هل تقصد…؟»: الكلمة الخاطئة تُستبدل في الحديث نفسه ثم يُعاد
     التحليل — لو أُلحقت الصحيحةُ إلحاقًا لبقيت الخاطئة تُقرأ معها. */
  async function applyHint(from, hintName) {
    bubble('user', `نعم، أقصد ${esc(hintName)}`);
    try {
      if (from) {
        state.utterances = state.utterances.map((u) => u.split(from).join(hintName));
        await parseAll();
      } else {
        /* بلا كلمةٍ تُستبدل: الاسم يُقال جملةً جديدة، ويضمّها الخادم كما
           يضمّ أي كلام — فلا تُدفع هنا وتُدفع هناك مرّتين. */
        await parseAll(hintName);
        if (state.parsed.accepted) state.utterances.push(state.parsed.accepted);
      }
    } catch { return; }
    /* والتصحيح من كلام الزبون أيضًا: من يقرأ الحديث في اللوحة يحتاج أن
       يعرف أنّ المنطقة صُحّحت، لا أن يجدها صحيحةً بلا سبب. */
    state.said.push(`نعم، أقصد ${hintName}`);
    renderCard();
    nextQuestion(acknowledge());
  }

  async function submitOrder() {
    if (state.sending || submitBtn.hidden) return;
    state.sending = true;
    submitBtn.disabled = true;
    const f = state.parsed.fields;
    try {
      const res = await fetch(`${API}/api/public/order`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customer_name: f.customer_name, customer_phone: f.customer_phone,
          pickup_area: f.pickup_area, pickup_block: f.pickup_block || '',
          pickup_street: f.pickup_street || '',
          dropoff_area: f.dropoff_area, dropoff_block: f.dropoff_block || '',
          dropoff_street: f.dropoff_street || '',
          cod_amount: f.cod_amount || 0,
          vehicle: f.vehicle || 'sedan', priority: f.priority || 'normal',
          notes: f.notes || '',
          /* ما قاله الزبون بحروفه. الحقول أعلاه ما فهمه الوكيل، وهذا ما
             قيل — وبينهما فرقٌ قِيس: «شارع ٥ منزل ١٢»، «قبل الساعة ٥
             العصر»، «اتصل قبل ما توصل» لا حقل لها فكانت تسقط. يقرؤها
             الموظّف قبل أن يتّصل، فلا يُسأل الزبون عمّا قاله.
             و`said` لا `utterances`: الثاني ما دخل الطلب، والأوّل ما قيل. */
          transcript: state.said.slice(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.order) throw new Error(data.error || 'تعذّر إرسال الطلب');
      showDone(data.order);
    } catch (err) {
      bubble('agent', `${esc(err.message)} — لم يُرسل الطلب. صحّح ثم أعد المحاولة، أو اتصل بنا.`);
      submitBtn.disabled = false;
      state.sending = false;
    }
  }

  function showDone(order) {
    chat.hidden = true; card.hidden = true; composer.hidden = true;
    done.hidden = false;
    done.innerHTML = `
      <div class="vo-done__mark"><svg class="ic" aria-hidden="true"><use href="#i-check"></use></svg></div>
      <h2>وصل طلبك إلى موصول</h2>
      <div class="vo-done__code" dir="ltr">${esc(order.code)}</div>
      <p>من ${esc(order.pickup_address)}<br>إلى ${esc(order.dropoff_address)}</p>
      <p>سيتّصل بك المكتب على رقمك للتأكيد والتسعير، ثم يتحرّك الكابتن.
         احفظ رمز الطلب لأيّ متابعة.</p>
      <p class="vo-done__kept">وحديثك كلّه وصل مع الطلب كما قلته — لا تحتاج
         إلى إعادته على الهاتف.</p>
      <button class="btn btn--primary" type="button" id="voAgain">اطلب توصيلًا آخر</button>`;
    $('voAgain').addEventListener('click', () => location.reload());
    done.scrollIntoView({ block: 'center' });
  }

  /* ------------------------------ الصوت ------------------------------ */

  /* الالتقاط الصوتي في المتصفّح نفسه: لا يغادر تسجيلٌ الجهاز، ويُرسل النصّ
     وحده. وهذه الواجهة أخشنُ ممّا تبدو، فما يلي مكتوبٌ على سلوكها الفعليّ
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

    rec.addEventListener('result', (e) => {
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
      /* لا يُمحى ما كتبه الزبون بيده: يُثبَّت ويُبنى عليه الكلام */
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
  const publishHeight = () =>
    document.documentElement.style.setProperty('--composer-h', composer.offsetHeight + 'px');

  /* **زرّ الإرسال يقول إن كان له ما يرسله.**
     المساحة بلا نائبٍ نصّيّ (الصفحة كلمةٌ واحدة)، فكان الملتقط صندوقًا
     فارغًا وفيه زرٌّ صلبٌ لامع لا يفعل شيئًا لو ضُغط — لمعانٌ يَعِد بفعلٍ
     لا يقع. فيهدأ ما دام لا شيء ليُرسل، ويستوي حين يُكتب حرف. وهذه
     إشارةٌ بلا كلمة، وهو المطلوب في صفحةٍ نُزع منها كلّ نصّ. */
  const sendBtn = form.querySelector('.vo-typebar__send');
  const markReady = () => {
    if (sendBtn) sendBtn.dataset.ready = input.value.trim() ? 'yes' : 'no';
  };

  function grow() {
    const chrome = composer.offsetHeight - input.offsetHeight;   // حشوٌ وتلميحٌ وحدود
    const cap = Math.max(96, Math.round(innerHeight * 0.55) - chrome);
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, cap) + 'px';
    publishHeight();
    markReady();
  }
  publishHeight();
  markReady();
  addEventListener('resize', () => { if (input.style.height) grow(); else publishHeight(); });
  /* العودة إلى ثلاثة أسطر — وتُقرأ حالة الزرّ معها، فالمساحة تُفرَّغ هنا
     بعد الإرسال ولولا ذلك لبقي الزرّ مستويًا وما عاد فيه ما يُرسل. */
  const baseH = () => { input.style.height = ''; publishHeight(); markReady(); };

  input.addEventListener('input', grow);

  /* **المساحة لا تُرسل بـEnter من نفسها**، بخلاف حقل السطر الواحد. فلو
     تُرك الأمر لها لكتب الزبون طلبه وضغط Enter فنزل سطرٌ ولم يُرسل شيء،
     ولا شيء يقول له لماذا. فـEnter يُرسل، وShift+Enter ينزل سطرًا لمن
     أراد أن يفصل جملتين. */
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    form.requestSubmit();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = input.value;
    input.value = '';
    baseH();
    turn(t);
  });
  submitBtn.addEventListener('click', submitOrder);

  /* المناطق لا تُنتظَر: إن تأخّر ردّها سُئل الزبون نصًّا لا بالأزرار */
  fetch(`${API}/api/public/areas`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d && Array.isArray(d.governorates)) GOVS = d.governorates; })
    .catch(() => { /* بلا القائمة يُسأل نصًّا كما كان */ });

  greet();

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
