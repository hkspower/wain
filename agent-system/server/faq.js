'use strict';
/**
 * معرفة وكيل موصول — أسئلة الزبائن وأجوبتها.
 *
 * ── لماذا وُجدت ─────────────────────────────────────────────────────
 * وكيل الصفحة كان يجمع حقول الطلب ولا يفعل غير ذلك. فمن سأل «كم السعر؟»
 * أو «توصلون الجهراء؟» لم يُجَب — وأسوأ من ألّا يُجاب: كان سؤاله **يُبتلع
 * طلبًا**. قِيس ذلك: سؤالان لا طلب فيهما أنتجا بطاقة اسمها «توصلون
 * الجهراء» واستلامها الجهراء. أي أنّ سؤالًا عن التغطية كان يوشك أن يُرسل
 * كابتنًا إلى عنوانٍ لم يطلبه أحد.
 *
 * ── لماذا في القاعدة لا في ملفّ ─────────────────────────────────────
 * كانت الأجوبة مثبّتة في `website/assistant.js`، فتصحيح جوابٍ واحد يحتاج
 * نشر الموقع كلّه. والمكتب هو من يعرف ما يُسأل عنه فعلًا، لا من ينشر.
 * فصارت هنا: يحرّرها المكتب من اللوحة وتسري في الحال، ويبقى سجلٌّ لكل
 * تعديل. والمحتوى الأوّل مبذور من تلك القائمة نفسها فلا يبدأ فارغًا.
 *
 * ── لا يخمّن ────────────────────────────────────────────────────────
 * لا مطابقة تقريبية تُخرج جوابًا «قريبًا». دون عتبةٍ واضحة يقول الوكيل إنه
 * لا يعرف ويعطي طريق الإنسان، ويُسجَّل السؤال في «أسئلة بلا جواب» ليصير
 * مدخلة. جوابٌ خاطئ بثقة أسوأ من لا جواب.
 */
const ar = require('arabic-kit');
const { db, now } = require('./db');
const { badRequest, notFound } = require('./lib/http');
const { GOVERNORATES } = require('./areas');

/* ------------------------------ التطبيع ------------------------------ */

/**
 * التطبيع العربي من حزمة اللغة، وما يخصّ المطابقة وحدها يُبنى فوقها.
 * (النسخة نفسها التي يستعملها مساعد الموقع — تعريفان للتطبيع لا يستقيمان:
 * من يكتب «مومنه» تفهمه الحزمة ولا تفهمه نسخةٌ محلّية تخالفها في حرفين.)
 */
function norm(s) {
  return ar.normalize(String(s || ''))
    .replace(/چ/g, 'ج')
    .replace(/[^ء-يa-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * تجريد أداة التعريف وواو العطف لأجل المطابقة وحدها.
 *
 * بغيره تسقط أكثر الصيغ الطبيعية: مفتاح «السعر» لا يصيب «كم سعر التوصيل»،
 * ومفتاح «كم السعر» لا يصيب الجملة نفسها — لأن «ال» في أحد الطرفين دون
 * الآخر. قِيست الحالتان قبل هذا التجريد فسقطتا معًا.
 *
 * والتجريد مشروط بأن يبقى للكلمة جذعٌ ذو معنى (ثلاثة أحرف فأكثر)، وإلّا
 * صارت «الله» ← «له». ويُطبَّق على الطرفين معًا فلا يميل لأحدهما.
 */
function stem(word) {
  let w = word;
  /* أدوات تسبق التعريف: «للسعودية» «بالسالمية» «كالسابق» «فالسعر» «والسعر».
     تُقشَّر حين تلي «ال» وحدها، فالتركيب حينئذٍ لا يلتبس — أمّا تقشير «ك»
     من «كويت» أو «ب» من «بيت» فيُتلف الكلمة، ولذلك لا يُقشَّر حرفٌ مفرد
     إلّا واو العطف. قِيست الحاجة: «توصلون للسعودية؟» لم تكن تصيب مفتاح
     «السعودية» لأن «لل» في أحد الطرفين دون الآخر. */
  if (w.length > 4 && w.startsWith('لل')) w = w.slice(2);
  else if (w.length > 5 && /^[بكف]ال/.test(w)) w = w.slice(3);
  else if (w.length > 3 && w.startsWith('و')) w = w.slice(1);
  if (w.length > 4 && w.startsWith('ال')) w = w.slice(2);
  return w;
}
const stemmed = (s) => norm(s).split(' ').map(stem).join(' ');

/* ------------------------------ المطابقة ------------------------------ */

const splitKeys = (s) => String(s || '').split('\n').map((k) => k.trim()).filter(Boolean);

/**
 * تجهيز مدخلة للمطابقة. سؤالها المعروض يُضاف إلى مفاتيحها تلقائيًّا: هو
 * بالتعريف صياغةٌ صحيحة له، فلا يُترك تكرارُه لذاكرة من يحرّر.
 */
function prep(row) {
  const keys = splitKeys(row.keys).concat([row.question]).map(stemmed).filter(Boolean);
  return {
    row,
    phrases: keys.filter((k) => k.includes(' ')),
    words: keys.filter((k) => !k.includes(' ') && k.length >= 3),
  };
}

/** عتبة الثقة: عبارة كاملة (١٠) أو كلمة دالّة كاملة (٥). دونها لا يُجاب. */
const THRESHOLD = 5;

/**
 * المدخلات مجهّزةً للمطابقة، محفوظةً بين الرسائل.
 *
 * كان كلّ ما يقوله الزبون — سؤالًا كان أو وصفَ طلب — يُعيد قراءة الجدول من
 * القاعدة ويُعيد تجذير كل مفتاحٍ في كل مدخلة: نحو مئة عملية تطبيعٍ وتجذير
 * في كلّ رسالة، وكلُّها على محتوًى لم يتغيّر. وقيس أثر ذلك: جوابُ المعرفة
 * ‏٢٨٠ جزءًا من المليون من الثانية، خمسةَ أضعاف قراءةِ الطلب كلّه.
 *
 * فتُجهَّز مرّةً وتُبطَل عند كل تعديل. والإبطال في مكانٍ واحد (`touch`)
 * تستدعيه كلُّ كتابة: ذاكرةٌ تُملأ ولا تُبطَل تجعل المكتب يعدّل جوابًا في
 * اللوحة فلا يتغيّر شيء عند الزبون — وهو عطبٌ لا يُرى إلّا بعد فوات وقته.
 */
let PREPPED = null;
const touch = () => { PREPPED = null; };
const prepared = () => (PREPPED || (PREPPED = active().map(prep)));

/**
 * أفضل مدخلة تطابق كلام الزبون، أو `null`.
 *
 * المطابقة **بالكلمة كاملةً لا بجزئها**: «موظف» داخل «موظفيكم» ليست
 * الكلمة، وكانت المطابقة الجزئية تردّ على «كم عدد موظفيكم» بجواب التواصل.
 */
function match(text, rows) {
  const q = stemmed(text);
  if (q.length < 3) return null;
  const toks = q.split(' ');
  /* المدخلات المعطاة صراحةً (تجربةُ اللوحة) لا تُخزَّن: قد تكون مسوّدةً
     لم تُحفظ بعد، وحفظُها في الذاكرة يجعلها تجيب زبونًا لم تُعتمد له. */
  const list = rows ? rows.map(prep) : prepared();

  let best = null;
  let bestScore = 0;
  for (const p of list) {
    let score = 0;
    for (const k of p.phrases) if (q.includes(k)) score += 10;
    for (const w of p.words) if (toks.includes(w)) score += 5;
    if (score > bestScore) { bestScore = score; best = p.row; }
  }
  return bestScore >= THRESHOLD ? { entry: best, score: bestScore } : null;
}

/* ------------------------------ القراءة ------------------------------ */

const shape = (r) => ({
  id: r.id,
  question: r.question,
  answer: r.answer,
  keys: splitKeys(r.keys),
  handoff: !!r.handoff,
  active: !!r.active,
  seeded: !!r.seed_id,
  updated_at: r.updated_at,
  updated_by_name: r.updated_by_name || '',
});

const active = () => db.prepare('SELECT * FROM faq WHERE active = 1 ORDER BY id').all();

function list() {
  /* ويُحمل مع كلّ جوابٍ عددُ من شكا منه: الشكوى تُرى **على الجواب نفسه**
     لا في قائمةٍ جانبية وحدها — فمن يقرأ أجوبته يرى أيّها يخذل. */
  return db.prepare(
    `SELECT f.*, a.name AS updated_by_name,
            (SELECT COALESCE(SUM(m.hits), 0) FROM faq_misses m
              WHERE m.faq_id = f.id AND m.kind = 'unhelpful' AND m.answered_at IS NULL)
              AS complaints
       FROM faq f
       LEFT JOIN agents a ON a.id = f.updated_by
      ORDER BY f.active DESC, f.id`
  ).all().map((r) => ({ ...shape(r), complaints: r.complaints }));
}

function get(id) {
  const row = db.prepare('SELECT * FROM faq WHERE id = ?').get(id);
  if (!row) throw notFound('السؤال غير موجود');
  return row;
}

function history(limit = 60) {
  return db.prepare(
    `SELECT e.*, a.name AS actor_name, f.question FROM faq_events e
       LEFT JOIN agents a ON a.id = e.actor_id
       LEFT JOIN faq f ON f.id = e.faq_id
      ORDER BY e.id DESC LIMIT ?`
  ).all(limit);
}

/* --------------------------- التحقّق والكتابة --------------------------- */

const DIGITS = /[0-9٠-٩۰-۹]/;

function readFields({ question, answer, keys, handoff, active: isActive }, previous) {
  const q = question === undefined ? previous.question : String(question).trim();
  const a = answer === undefined ? previous.answer : String(answer).trim();
  if (q.length < 3) throw badRequest('السؤال قصير');
  if (q.length > 200) throw badRequest('السؤال طويل — اجعله سطرًا واحدًا');
  if (a.length < 3) throw badRequest('الجواب قصير');
  if (a.length > 1200) throw badRequest('الجواب طويل — اختصره');

  const rawKeys = keys === undefined ? splitKeys(previous.keys)
    : (Array.isArray(keys) ? keys : String(keys).split('\n'));
  const list_ = [...new Set(rawKeys.map((k) => String(k).trim()).filter(Boolean))];
  if (list_.some((k) => k.length > 120)) throw badRequest('صيغة سؤال أطول من اللازم');

  return {
    question: q,
    answer: a,
    keys: list_.join('\n'),
    handoff: handoff === undefined ? previous.handoff : (handoff ? 1 : 0),
    active: isActive === undefined ? previous.active : (isActive ? 1 : 0),
  };
}

/**
 * هل في الجواب رقم؟ **تحذير لا منع.**
 *
 * الأرقام التجارية في الموقع تقديرية، ووكيلٌ يقتبسها يحوّل التقدير إلى وعد.
 * لكنّ المكتب هو صاحب القرار: قد يعرف رقمًا مؤكّدًا يريد قوله. فيُقال له ما
 * يترتّب على ذلك ويُترك له الاختيار — ويُسجَّل في السجل أنّ الجواب فيه رقم.
 */
const hasNumber = (answer) => DIGITS.test(String(answer || ''));

function logFaq(faqId, actor, type, from = '', to = '') {
  db.prepare(
    `INSERT INTO faq_events (faq_id, actor_id, type, from_value, to_value, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(faqId, actor?.id ?? null, type, String(from), String(to), now());
}

function create(actor, body) {
  const f = readFields(body, { question: '', answer: '', keys: '', handoff: 0, active: 1 });
  if (db.prepare('SELECT 1 FROM faq WHERE question = ?').get(f.question)) {
    throw badRequest('يوجد سؤال بهذا النصّ');
  }
  const t = now();
  const run = db.transaction(() => {
    const info = db.prepare(
      `INSERT INTO faq (question, answer, keys, handoff, active, created_at, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(f.question, f.answer, f.keys, f.handoff, f.active, t, t, actor?.id ?? null);
    logFaq(info.lastInsertRowid, actor, 'created', '', f.question);
    /* السؤال الذي أُضيف يُعلَّم في «بلا جواب» فلا يبقى مطالبًا بما صار موجودًا */
    resolveMisses();
    return info.lastInsertRowid;
  });
  const id = run();
  touch();
  return shape(get(id));
}

function update(actor, id, body) {
  const before = get(id);
  const f = readFields(body, before);
  if (db.prepare('SELECT 1 FROM faq WHERE question = ? AND id <> ?').get(f.question, id)) {
    throw badRequest('يوجد سؤال بهذا النصّ');
  }
  const run = db.transaction(() => {
    db.prepare(
      `UPDATE faq SET question=?, answer=?, keys=?, handoff=?, active=?, updated_at=?, updated_by=?
        WHERE id=?`
    ).run(f.question, f.answer, f.keys, f.handoff, f.active, now(), actor?.id ?? null, id);
    if (before.active !== f.active) {
      logFaq(id, actor, f.active ? 'enabled' : 'disabled', before.question, f.question);
    } else if (before.answer !== f.answer) {
      logFaq(id, actor, 'answer', before.answer, f.answer);
    } else {
      logFaq(id, actor, 'edited', before.question, f.question);
    }
    resolveMisses();
    /* والشكوى من هذا الجواب تُغلق بتعديله: المكتب رآها وفعل. ولو بقيت
       مفتوحةً لبقيت القائمة تطالب بما أُنجز — وقائمةٌ تطالب بالمنجَز
       يتوقّف المرء عن قراءتها. */
    resolveComplaints(id);
  });
  run();
  touch();
  return shape(get(id));
}

function remove(actor, id) {
  const row = get(id);
  const run = db.transaction(() => {
    db.prepare('DELETE FROM faq WHERE id = ?').run(id);
    logFaq(null, actor, 'deleted', row.question, '');
  });
  run();
  touch();
  return { deleted: true };
}

/* -------------------------- أسئلة بلا جواب -------------------------- */

/** يُسجَّل ما لم يُفهم مرّةً واحدة بعدّاد، لا سطرًا لكل تكرار */
function recordMiss(text) {
  const n = norm(text);
  if (n.length < 3 || n.split(' ').length > 25) return;
  const t = now();
  /* والصنف يُكتب صراحةً عند التعارض: سؤالٌ شُكي من جوابه ثمّ صار لا
     يطابق شيئًا (حُذف جوابه مثلًا) يعود «بلا جواب» لا يبقى «شكوى». */
  db.prepare(
    `INSERT INTO faq_misses (norm, text, hits, first_at, last_at, kind, faq_id)
     VALUES (?, ?, 1, ?, ?, 'unanswered', NULL)
     ON CONFLICT(norm) DO UPDATE SET hits = hits + 1, last_at = excluded.last_at,
       answered_at = NULL, kind = 'unanswered', faq_id = NULL`
  ).run(n, String(text).trim().slice(0, 300), t, t);
}

/**
 * **شكوى من جوابٍ أُعطي.** الزبون سأل، وأجابه الوكيل، ولم ينفعه الجواب.
 *
 * وهذا أثمن ما يصل المكتبَ عن وكيله: «بلا جواب» يقول إنّ في المعرفة
 * ثغرة، وهذه تقول إنّ في المعرفة **خطأً** — جوابٌ قائمٌ يخذل من يقرؤه،
 * ولا يظهر في أيّ عدّاد لأنّ الوكيل يحسب نفسه أجاب.
 *
 * ويُشترط أن يكون الجواب قائمًا: شكوى على جوابٍ محذوف لا تُصلح شيئًا.
 */
function recordUnhelpful(text, faqId) {
  const n = norm(text);
  if (n.length < 3 || n.split(' ').length > 25) return false;
  const row = db.prepare('SELECT id FROM faq WHERE id = ?').get(faqId);
  if (!row) return false;
  const t = now();
  db.prepare(
    `INSERT INTO faq_misses (norm, text, hits, first_at, last_at, kind, faq_id)
     VALUES (?, ?, 1, ?, ?, 'unhelpful', ?)
     ON CONFLICT(norm) DO UPDATE SET hits = hits + 1, last_at = excluded.last_at,
       answered_at = NULL, kind = 'unhelpful', faq_id = excluded.faq_id`
  ).run(n, String(text).trim().slice(0, 300), t, t, faqId);
  return true;
}

/**
 * ما صار له جوابٌ الآن يُعلَّم، فلا تبقى القائمة تطالب بما أُنجز.
 *
 * و**الشكاوى لا تُمسّ هنا**: صاحبها وجد جوابًا أصلًا، فلو قيست بالمطابقة
 * لأُغلقت في اللحظة نفسها التي تُفتح فيها. تُغلق حين يُعدَّل الجواب
 * المشكوّ منه (انظر `update`) أو حين يُهملها المكتب صراحةً.
 */
function resolveMisses() {
  const rows = active();
  const open = db.prepare(
    "SELECT id, text FROM faq_misses WHERE answered_at IS NULL AND kind = 'unanswered'"
  ).all();
  const stamp = now();
  const mark = db.prepare('UPDATE faq_misses SET answered_at = ? WHERE id = ?');
  for (const m of open) if (match(m.text, rows)) mark.run(stamp, m.id);
}

/** شكاوى جوابٍ بعينه تُغلق حين يُعدَّل — فالمكتب أجاب عنها بفعله */
function resolveComplaints(faqId) {
  db.prepare(
    "UPDATE faq_misses SET answered_at = ? WHERE answered_at IS NULL AND kind = 'unhelpful' AND faq_id = ?"
  ).run(now(), faqId);
}

function misses(limit = 40) {
  return db.prepare(
    `SELECT m.id, m.text, m.hits, m.first_at, m.last_at, m.kind, m.faq_id,
            f.question AS faq_question, f.answer AS faq_answer
       FROM faq_misses m
       LEFT JOIN faq f ON f.id = m.faq_id
      WHERE m.answered_at IS NULL
      ORDER BY m.hits DESC, m.id DESC LIMIT ?`
  ).all(limit);
}

function dismissMiss(id) {
  const r = db.prepare('UPDATE faq_misses SET answered_at = ? WHERE id = ?').run(now(), id);
  if (!r.changes) throw notFound('السؤال غير موجود');
  return { dismissed: true };
}

/* ------------------------------ الجواب ------------------------------ */

/**
 * جواب الوكيل لكلام الزبون. `null` إن لم يبلغ الثقة — ويُسجَّل حينها في
 * «بلا جواب» إن بدا سؤالًا (`asking`) لا إملاءَ طلب.
 */
function answer(text, { record = true } = {}) {
  const hit = match(text);
  if (!hit) {
    if (record && looksLikeQuestion(text)) recordMiss(text);
    return null;
  }
  return {
    id: hit.entry.id,
    question: hit.entry.question,
    answer: hit.entry.answer,
    handoff: !!hit.entry.handoff,
  };
}

/**
 * أهذا سؤالٌ أم إملاءُ طلب؟
 *
 * التمييز يلزم لأن الأمرين يتنازعان الجملة نفسها: «توصلون الجهراء؟» سؤالُ
 * تغطية، و«من الجهراء إلى السالمية» عنوانا طلب. ولا يُحسم بوجود «؟» وحدها
 * — أكثر الناس لا يكتبونها، والصوت لا ينطقها أصلًا. فتُقرأ أدوات الاستفهام
 * والصيغ الدارجة معها.
 */
const ASK_WORDS = [
  'كم', 'كيف', 'شنو', 'شنهي', 'وش', 'ايش', 'ليش', 'وين', 'متى', 'هل', 'ايمتى',
  'منو', 'من هو', 'ما هي', 'ما هو', 'اقدر', 'ممكن', 'تقدرون', 'عندكم', 'فيه',
  'تشتغلون', 'تفتحون', 'توصلون', 'تغطون', 'تقبلون', 'تشترون', 'تاخذون',
];
function looksLikeQuestion(text) {
  const raw = String(text || '');
  if (/[?؟]/.test(raw)) return true;
  const toks = norm(raw).split(' ');
  return ASK_WORDS.some((w) => (w.includes(' ') ? norm(raw).includes(w) : toks.includes(w)));
}

/* ------------------------------ البذرة ------------------------------ */

/*
 * المحتوى الأوّل. منقول عن `website/assistant.js` حرفًا بحرف حتى لا يختلف
 * ما يقوله الوكيل على الصفحتين يوم التشغيل الأوّل، و`test/faq.test.js`
 * يقارن القائمتين فيكشف انحرافهما لاحقًا.
 *
 * ولا يُعاد بذرُ ما حُذف: `seed_id` يجعل البذر يقع مرّة واحدة لكل مدخلة،
 * فمن حذف جوابًا لا يجده عاد إليه بعد أوّل إقلاع.
 */
const SEED = [
  /* لا مفتاحَ من كلمةٍ واحدة شائعة في كلام الطلب. «الخدمه» كانت هنا فأجابت
     «عندكم خدمة نقل أثاث؟» بتعريف موصول، و«كابتن» كانت في الانضمام فأجابت
     «ابغى كابتن يوصل أغراضي» بشرح كيف يصير الزبونُ سائقًا. جوابٌ واثق في
     غير موضعه أسوأ من لا جواب — وهو ما يكشفه «جرّب سؤالًا» في اللوحة. */
  { id: 'what', q: 'ما موصول؟', keys: ['ايش موصول', 'وش موصول', 'شنو موصول', 'شنهي موصول', 'ما هي موصول', 'من انتم', 'وش تسوون', 'شنو تسوون', 'ايش تقدمون', 'وش خدماتكم'],
    a: 'موصول وسيط بين الزبون والكابتن: نربطك بكابتن معتمد يملك سيارته الخاصة ليوصّل طلبك داخل الكويت. لا نملك أسطولًا ولا نوظّف سائقين.' },
  /* **أقدرُ سؤالٍ على جوابه كان يُحال إلى إنسان.**
     قِيس حوارٌ واقعيّ: سأل الزبون «شنو تبي مني؟» — وهو سؤالٌ عن الوكيل
     نفسه لا عن الشركة — فردّ «ما عندي جواب موثوق عن هذا». والوكيل يعرف
     جوابه بالضبط: أربعة حقول لا غير. والإحالة هنا تقول للزبون إنّ الآلة
     لا تعرف نفسها، فينصرف.
     ولا `handoff` فيه: هذا ما يُكمَل هنا لا ما يُسأل عنه إنسان. */
  { id: 'howto', q: 'كيف أطلب؟ وماذا تحتاج منّي؟',
    keys: ['شنو تبي', 'وش تبي', 'ايش تبي', 'شنو تحتاج', 'وش تحتاج', 'شنو تبي مني',
      'كيف اطلب', 'شلون اطلب', 'كيف اسوي طلب', 'شلون اسوي', 'كيف تشتغلون',
      'شنو الخطوات', 'وش اسوي', 'شنو اسوي', 'ساعدني', 'كيف يشتغل'],
    /* بلا أرقام — ولا رقم هاتفٍ في المثال: حارسُ البذرة يمنع كلّ رقم،
       وأمسك أوّل صياغةٍ لهذا الجواب. والمثال المرقَّم موضعه قوالب السؤال
       في الصفحة («قل مثلًا: رقمي…») حيث يُرى عند الحاجة إليه. */
    a: 'أحتاج أربعة لا غير: من أين نستلم، وإلى أين نوصّل، واسمك، ورقم هاتفك. '
      + 'قلها بجملةٍ واحدة أو واحدةً واحدة، وأسألك عمّا بقي. '
      + 'ثم يراجع المكتب طلبك ويتّصل بك للتأكيد والتسعير قبل أن يتحرّك الكابتن.' },

  /* ومدنُ الخارج مفاتيحُ هنا عمدًا: من قال «ودّي اطرش للرياض» لم يسأل سؤالًا
     فلا يُسجَّل في «بلا جواب»، وكلامه يُقرأ كلامَ طلبٍ فلا يُملأ منه شيء —
     فيُسأل عن منطقةٍ لن يجدها. والحدّ ليس سياسةً نخترعها: النظام لا يقبل
     إلّا مناطق الكويت أصلًا. و«الدوحة» ليست منها: هي منطقةٌ كويتية. */
  { id: 'coverage', q: 'إلى أين تصلون؟',
    keys: ['وين توصلون', 'المناطق', 'التغطيه', 'تغطون', 'توصلون', 'المحافظات', 'توصلون منطقتي',
      'خارج الكويت', 'دبي', 'ابوظبي', 'الشارقه', 'الامارات', 'الرياض', 'الدمام', 'الخبر',
      'السعوديه', 'البحرين', 'المنامه', 'قطر', 'مسقط', 'بغداد', 'القاهره'],
    /* المحافظات من ملفّ المناطق نفسه لا تُكتب يدويًّا: ما يقوله الوكيل عن
       تغطيته هو ما يعرفه فعلًا في الطلب. وبلا أرقام: حارس البذرة يمنعها. */
    a: 'نوصّل داخل الكويت وحدها، في محافظاتها الست: ' + GOVERNORATES.join('، ')
      + '. ولا نخرج من حدودها. اذكر منطقة الاستلام ومنطقة التسليم وسنرتّب طلبك.' },
  { id: 'price', q: 'كم تكلفة التوصيل؟', keys: ['كم السعر', 'السعر', 'الاسعار', 'كم يكلف', 'التكلفه', 'الرسوم', 'كم عليه', 'كم تاخذون'],
    a: 'السعر يختلف حسب المحافظة ونوع السيارة وحجم الشحنة. أكمل طلبك هنا ويتّصل بك المكتب بالسعر الدقيق قبل أن يتحرّك الكابتن.', handoff: true },
  { id: 'time', q: 'كم يستغرق التوصيل؟', keys: ['كم ياخذ', 'الوقت', 'متى يوصل', 'كم مده', 'سرعه التوصيل', 'كم يستغرق', 'وقت التوصيل'],
    a: 'الوقت يعتمد على المسافة بين الاستلام والتسليم وحركة المرور وقت الطلب. اذكر العنوانين ويعطيك المكتب الوقت المتوقّع عند التأكيد.', handoff: true },
  { id: 'pay', q: 'ما طرق الدفع؟', keys: ['الدفع', 'ادفع', 'كي نت', 'كاش', 'نقدا', 'طرق الدفع', 'تحويل بنكي', 'فيزا'],
    a: 'نقبل الدفع نقدًا، أو برابط كي نت يرسله لك المكتب، والتحويل البنكي للشركات والمتاجر ذات العقود الشهرية.' },
  { id: 'buyforme', q: 'هل يشتري الكابتن الطلب نيابةً عني؟', keys: ['اشتري لي', 'تشترون', 'شراء الطلب', 'يشتري السائق', 'تشتري عني'],
    a: 'نعم، خدمة «اشترِ لي» متاحة: يدفع الكابتن قيمة المشتريات وتسدّدها له عند التسليم مع رسوم خدمة. اذكرها في طلبك ويؤكّدها لك المكتب.', handoff: true },
  { id: 'insurance', q: 'هل الشحنات مؤمَّنة؟', keys: ['التامين', 'مؤمنه', 'مؤمن', 'ضمان', 'لو انكسر', 'لو ضاع', 'تلف الشحنه'],
    a: 'نعم، الشحنات مؤمَّنة، وللشحنات ذات القيمة العالية يمكن طلب تغطية إضافية عند تأكيد الطلب. يوضّح لك المكتب حدود التغطية.', handoff: true },
  { id: 'absent', q: 'ماذا لو لم يكن المستلم موجودًا؟', keys: ['ما احد موجود', 'المستلم مو موجود', 'ما رد', 'لو ما كان موجود', 'ما استلم'],
    a: 'ينتظر الكابتن مدّةً قصيرة ثم يتواصل معك لتحديد الإجراء. وإن تعذّر التسليم تُعاد الشحنة إلى نقطة الاستلام مقابل رسوم.', handoff: true },
  { id: 'store', q: 'كيف أربط متجري بموصول؟', keys: ['متجري', 'المتجر', 'ربط', 'api', 'واجهه برمجيه', 'شوبيفاي', 'سله', 'زد'],
    a: 'نوفّر واجهة برمجية وإضافات لمنصّات المتاجر الشائعة. اترك رقمك ويتّصل بك المكتب لبدء الربط.', handoff: true },
  { id: 'cold', q: 'هل يوجد توصيل مبرّد؟', keys: ['مبرد', 'تبريد', 'ثلاجه', 'مواد غذاءيه', 'ادويه', 'حلويات'],
    a: 'نعم، لدينا خيار السيارة المبرّدة للمواد الغذائية الطازجة والحلويات والأدوية التي تحتاج إلى سلسلة تبريد. اذكر أنك تريد سيارة مبرّدة في طلبك.' },
  { id: 'track', q: 'كيف أتابع طلبي؟', keys: ['اتابع', 'التتبع', 'وين طلبي', 'اين طلبي', 'رابط التتبع', 'اتتبع'],
    a: 'يصلك رمز الطلب فور إرساله، وتتغيّر حالته أمامك ما دامت صفحة طلبك مفتوحة. وإن أغلقتها فأرسل الرمز على واتساب أو اتصل بنا.' },
  { id: 'join', q: 'كيف أنضمّ كابتنًا؟', keys: ['ابغى اشتغل', 'ابي اشتغل', 'اشتغل معكم', 'اشتغل كابتن', 'انضم', 'انضم لكم', 'وظيفه', 'التسجيل كساءق', 'ابغى اصير كابتن'],
    a: 'يُشترط للانضمام أن تملك سيارتك الخاصة وأن تكون حديثة الموديل، وأن تجتاز مقابلة شخصية قبل الاعتماد. اترك رقمك ويتواصل معك المكتب.', handoff: true },
  { id: 'hours', q: 'ما أوقات العمل؟', keys: ['متى تشتغلون', 'الدوام', 'اوقات العمل', 'تشتغلون الجمعه', 'تفتحون'],
    a: 'نعمل يوميًا. إن كان طلبك خارج أوقات الدوام فأرسله على أيّ حال ويتواصل معك المكتب.', handoff: true },
  /* ------------------------- ما بعد الطلب -------------------------
     ثلاثُ نوايا يقولها الزبون **خبرًا لا سؤالًا** («ابغى الغي الطلب»،
     «الكابتن تاخر»، «الشحنه انكسرت»)، فلا `looksLikeQuestion` تعدّها
     سؤالًا ولا شيء يجيبها — فتُقرأ كلامَ طلبٍ جديد، ويُسأل صاحب الطلب
     القائم «من أين نستلم؟». قِيس على اثنتين وعشرين نيّةً واقعية فسقطت
     تسعٌ في هذه الحفرة.
     وهي معرفةٌ لا شيفرة: تُكتب هنا فيحرّرها المكتب كما يحرّر غيرها. */

  { id: 'cancel', q: 'أريد إلغاء طلبي أو تعديله', keys: ['الغي الطلب', 'الغاء الطلب', 'ابغى الغي', 'ابي الغي', 'ما ابي التوصيل', 'ما ابغى الطلب', 'تراجعت', 'اعدل الطلب', 'اعدل العنوان', 'غير العنوان', 'تغيير العنوان', 'وقف الطلب'],
    a: 'زرّ «إلغاء الطلب» أسفل الصفحة يلغيه، وإن كان له كابتن أكّد المكتب الإلغاء. وإن أغلقت صفحة طلبك، أو أردت تعديله، فأرسل رمزه على واتساب أو اتصل بنا.', handoff: true },

  { id: 'late', q: 'تأخّر الكابتن ولم يصل', keys: ['الكابتن تاخر', 'تاخر الكابتن', 'ما وصل الكابتن', 'الكابتن ما جا', 'الطلب متاخر', 'وين الكابتن', 'متى يجي الكابتن'],
    a: 'أخبرنا برمز طلبك على واتساب أو بالاتصال، ويتابع المكتب الكابتن معك في حينها.', handoff: true },

  { id: 'problem', q: 'الشحنة تضرّرت أو ضاعت', keys: ['انكسرت', 'الشحنه انكسرت', 'تضررت', 'ضاعت الشحنه', 'الشحنه ناقصه', 'مكسور', 'تلفت', 'ابغى اشتكي', 'اشتكي', 'شكوه'],
    a: 'نأسف لذلك. أرسل رمز طلبك ووصفًا لما حدث على واتساب أو اتصل بالمكتب، فيُفتح لك بلاغ ويُرَدّ عليك.', handoff: true },

  { id: 'contact', q: 'كيف أتواصل معكم؟', keys: ['ابغى اكلم', 'موظف', 'رقمكم', 'اتصال', 'تواصل', 'خدمه العملاء', 'شكوى', 'ابي احد'],
    a: 'أسرع طريق هو واتساب أو الاتصال على رقم المكتب — تجد الرابطين أعلى الصفحة، ويردّ عليك فريق خدمة العملاء.', handoff: true },
];

/** ما يُقال لمن لم يُعرف جوابه. لا يخمّن ولا يعتذر طويلًا: يدلّ على إنسان. */
const FALLBACK =
  'ما عندي جواب موثوق عن هذا، ولا أحبّ أن أخمّن. '
  + 'أكمل طلبك هنا ويتّصل بك المكتب، أو راسلنا على واتساب.';

function ensureSeed() {
  const t = now();
  const ins = db.prepare(
    `INSERT INTO faq (question, answer, keys, handoff, active, seed_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
  );
  const mark = db.prepare('INSERT OR IGNORE INTO faq_seeds (seed_id, at) VALUES (?, ?)');
  const done = db.prepare('SELECT 1 FROM faq_seeds WHERE seed_id = ?');

  /**
   * تحديث المبذور الذي **لم يمسسه المكتب**.
   *
   * البذر كان يقع مرّةً ثمّ يتجمّد النصّ إلى الأبد. فخطأٌ لغويّ في جوابٍ
   * مبذور لا يصل تصحيحُه أحدًا: نصلحه في الشيفرة، وتبقى القاعدة القائمة
   * على خطئها — والزبون يقرأ الخطأ لا التصحيح. صُحّحت هنا أخطاء نحوٍ
   * وإملاء («يُشترط للانضمام» بدل «الانضمام يشترط»، و«تحتاج إلى» بدل
   * «تحتاج»)، ولولا هذا لما رآها إلّا من نصّب النظام اليوم.
   *
   * وما حرّره المكتب لا يُمسّ: تحريرُه يضع `updated_by` ويحرّك `updated_at`
   * عن `created_at`، فالصفّ البِكر يُعرف بهما. وإتلاف كلمةٍ كتبها المكتب
   * أسوأ من إبقاء خطأٍ كتبناه نحن.
   */
  const refresh = db.prepare(
    `UPDATE faq SET question = ?, answer = ?, keys = ?, handoff = ?
      WHERE seed_id = ? AND updated_by IS NULL AND updated_at = created_at`
  );
  const run = db.transaction(() => {
    /* قاعدةٌ بُذرت قبل وجود السجلّ: صفوفها المبذورة أثرُ بذرٍ وقع، فتُقيَّد
       أولًا. وبغير ذلك يحاول البذر إدراجها ثانيةً فيسقط على قيد التفرّد
       ولا يقلع الخادم أصلًا. */
    for (const r of db.prepare('SELECT seed_id, created_at FROM faq WHERE seed_id IS NOT NULL').all()) {
      mark.run(r.seed_id, r.created_at || t);
    }
    for (const s of SEED) {
      /* الشرط على **أثر البذر** لا على وجود الصفّ: من حذف جوابًا مبذورًا
         لا يجده عاد إليه بعد أوّل إقلاع. قِيس ذلك فرجع المحذوف. */
      if (done.get(s.id)) { refresh.run(s.q, s.a, s.keys.join('\n'), s.handoff ? 1 : 0, s.id); continue; }
      ins.run(s.q, s.a, s.keys.join('\n'), s.handoff ? 1 : 0, s.id, t, t);
      mark.run(s.id, t);
    }
  });
  run();
  touch();
}

module.exports = {
  norm, match, answer, looksLikeQuestion, hasNumber, FALLBACK, SEED, THRESHOLD,
  list, get, create, update, remove, history,
  recordMiss, recordUnhelpful, resolveMisses, resolveComplaints, misses, dismissMiss, ensureSeed,
};
