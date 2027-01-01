'use strict';
/**
 * قاعدة البيانات — SQLite
 * ملف واحد على القرص، بلا خادم قاعدة بيانات منفصل.
 */
const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.MAWSOOL_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_FILE = process.env.MAWSOOL_DB || path.join(DATA_DIR, 'mawsool.db');
const db = new Database(DB_FILE);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS agents (
  id            INTEGER PRIMARY KEY,
  name          TEXT    NOT NULL,
  username      TEXT    NOT NULL UNIQUE,
  phone         TEXT    NOT NULL DEFAULT '',
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('admin', 'agent')),
  vehicle       TEXT    NOT NULL DEFAULT 'sedan'
                        CHECK (vehicle IN ('sedan', 'suv', 'van', 'reefer', 'bike')),
  governorate   TEXT    NOT NULL DEFAULT '',
  availability  TEXT    NOT NULL DEFAULT 'offline'
                        CHECK (availability IN ('available', 'busy', 'offline')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT    PRIMARY KEY,
  agent_id   INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sessions_agent ON sessions(agent_id);

CREATE TABLE IF NOT EXISTS orders (
  id              INTEGER PRIMARY KEY,
  code            TEXT    NOT NULL UNIQUE,
  customer_name   TEXT    NOT NULL,
  customer_phone  TEXT    NOT NULL,
  pickup_address  TEXT    NOT NULL,
  dropoff_address TEXT    NOT NULL,
  governorate     TEXT    NOT NULL DEFAULT '',
  vehicle         TEXT    NOT NULL DEFAULT 'sedan'
                          CHECK (vehicle IN ('sedan', 'suv', 'van', 'reefer', 'bike')),
  cod_amount      REAL    NOT NULL DEFAULT 0,
  delivery_fee    REAL    NOT NULL DEFAULT 0,
  priority        TEXT    NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  notes           TEXT    NOT NULL DEFAULT '',
  status          TEXT    NOT NULL CHECK (status IN
                    ('new','assigned','accepted','picked_up','on_the_way',
                     'delivered','failed','returned','cancelled')),
  agent_id        INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  created_by      INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  failure_reason  TEXT    NOT NULL DEFAULT '',
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  delivered_at    TEXT
);
CREATE INDEX IF NOT EXISTS ix_orders_agent  ON orders(agent_id);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS transfers (
  id            INTEGER PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  to_agent_id   INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  reason        TEXT    NOT NULL DEFAULT '',
  status        TEXT    NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  response_note TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL,
  resolved_at   TEXT
);
CREATE INDEX IF NOT EXISTS ix_transfers_to   ON transfers(to_agent_id, status);
CREATE INDEX IF NOT EXISTS ix_transfers_from ON transfers(from_agent_id, status);
/* طلب تحويل معلّق واحد فقط لكل طلب في أي لحظة */
CREATE UNIQUE INDEX IF NOT EXISTS ux_transfers_one_pending
  ON transfers(order_id) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_id   INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  type       TEXT    NOT NULL,
  from_value TEXT    NOT NULL DEFAULT '',
  to_value   TEXT    NOT NULL DEFAULT '',
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_events_order ON events(order_id);

CREATE TABLE IF NOT EXISTS locations (
  id          INTEGER PRIMARY KEY,
  agent_id    INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  lat         REAL    NOT NULL,
  lng         REAL    NOT NULL,
  accuracy    REAL,
  speed       REAL,
  heading     REAL,
  order_id    INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  recorded_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_locations_agent ON locations(agent_id, recorded_at DESC);

/* سجل من اطّلع على موقع أي مندوب — الشفافية شرط للثقة */
CREATE TABLE IF NOT EXISTS location_views (
  id        INTEGER PRIMARY KEY,
  viewer_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  agent_id  INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  viewed_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_location_views_agent ON location_views(agent_id, viewed_at DESC);

/* سجل قرارات الاعتماد على الحسابات — منفصل عن events لأن تلك مرتبطة بطلب */
CREATE TABLE IF NOT EXISTS agent_events (
  id         INTEGER PRIMARY KEY,
  agent_id   INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  actor_id   INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  type       TEXT    NOT NULL,
  from_value TEXT    NOT NULL DEFAULT '',
  to_value   TEXT    NOT NULL DEFAULT '',
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_agent_events_agent ON agent_events(agent_id, id DESC);

/* إعدادات تشغيلية يضبطها المدير من لوحة التحكم بدل تثبيتها في الكود */
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES agents(id) ON DELETE SET NULL
);

/* سجل تغييرات الإعدادات — العمولة تمسّ مستحقّات الكباتن فلا تتغيّر بلا أثر */
CREATE TABLE IF NOT EXISTS setting_events (
  id         INTEGER PRIMARY KEY,
  key        TEXT    NOT NULL,
  actor_id   INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  from_value TEXT    NOT NULL DEFAULT '',
  to_value   TEXT    NOT NULL DEFAULT '',
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_setting_events_key ON setting_events(key, id DESC);

/* رابط مهمّة يُرسل للكابتن على واتساب: يفتح صفحة بلا تسجيل دخول يمنح فيها
   موافقة الموقع، ويسجّل ملاحظة صوتية، ويبلّغ نتيجة التسليم. */
CREATE TABLE IF NOT EXISTS delivery_links (
  id          INTEGER PRIMARY KEY,
  token       TEXT    NOT NULL UNIQUE,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  agent_id    INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  created_by  INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL,
  expires_at  TEXT    NOT NULL,
  opened_at   TEXT,
  revoked_at  TEXT,
  last_seen_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_delivery_links_order ON delivery_links(order_id, id DESC);

/* ملاحظة صوتية من الكابتن إلى الإدارة. الملف على القرص لا في القاعدة. */
CREATE TABLE IF NOT EXISTS voice_notes (
  id          INTEGER PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  agent_id    INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  link_id     INTEGER REFERENCES delivery_links(id) ON DELETE SET NULL,
  filename    TEXT    NOT NULL,
  mime        TEXT    NOT NULL,
  bytes       INTEGER NOT NULL,
  seconds     REAL    NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_voice_notes_order ON voice_notes(order_id, id DESC);

/* رسالةٌ صوتية يسجّلها **الزبون** مع طلبه: واحدةٌ للطلب، وملفُّها على القرص */
CREATE TABLE IF NOT EXISTS customer_voice (
  order_id    INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  filename    TEXT    NOT NULL,
  mime        TEXT    NOT NULL,
  bytes       INTEGER NOT NULL,
  seconds     REAL    NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL
);

/* صندوق صادر البريد. يُكتب أولًا ثم يُرسل، فلا تضيع رسالة لو تعذّر SMTP. */
CREATE TABLE IF NOT EXISTS emails (
  id          INTEGER PRIMARY KEY,
  to_address  TEXT    NOT NULL,
  subject     TEXT    NOT NULL,
  body        TEXT    NOT NULL,
  order_id    INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  status      TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'sent', 'failed')),
  error       TEXT    NOT NULL DEFAULT '',
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  sent_at     TEXT
);
CREATE INDEX IF NOT EXISTS ix_emails_status ON emails(status, id DESC);

/* صندوق صادر الأحداث إلى الخارج (n8n مثلًا). يُكتب أولًا ثم يُرسل، بنفس منطق
   البريد: حدثٌ لم يصل يبقى ظاهرًا بسببه ويُعاد إرساله، ولا يضيع بصمت. */
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id          INTEGER PRIMARY KEY,
  event       TEXT    NOT NULL,
  payload     TEXT    NOT NULL,
  order_id    INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  url         TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'sent', 'failed')),
  http_status INTEGER,
  error       TEXT    NOT NULL DEFAULT '',
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  sent_at     TEXT
);
CREATE INDEX IF NOT EXISTS ix_hooks_status ON webhook_deliveries(status, id DESC);

/* ما يجيب به وكيل موصول زبائنَه. كان مثبّتًا في ملف على الموقع، فكل تصحيح
   لجواب يحتاج نشرًا؛ وصار هنا يحرّره المكتب من اللوحة ويسري في الحال. */
CREATE TABLE IF NOT EXISTS faq (
  id         INTEGER PRIMARY KEY,
  question   TEXT    NOT NULL,
  answer     TEXT    NOT NULL,
  keys       TEXT    NOT NULL DEFAULT '',
  handoff    INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  seed_id    TEXT,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  updated_by INTEGER REFERENCES agents(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_faq_seed ON faq(seed_id) WHERE seed_id IS NOT NULL;

/* أثرُ البذر، لا الصفوف المبذورة. لو قِيس البذر بوجود الصفّ لعاد كلُّ جوابٍ
   حذفه المكتب عند أوّل إقلاع — يحذفه فيعود، ولا يفهم لماذا. */
CREATE TABLE IF NOT EXISTS faq_seeds (
  seed_id TEXT PRIMARY KEY,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faq_events (
  id         INTEGER PRIMARY KEY,
  faq_id     INTEGER REFERENCES faq(id) ON DELETE SET NULL,
  actor_id   INTEGER REFERENCES agents(id) ON DELETE SET NULL,
  type       TEXT    NOT NULL,
  from_value TEXT    NOT NULL DEFAULT '',
  to_value   TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_faq_events ON faq_events(id DESC);

/* ما سأله الزبائن ولم يجد الوكيل جوابه. بلا هذا السجل يبقى نقص المعرفة
   غير مرئيّ: الزبون يسأل ولا يُجاب، وينصرف، ولا يعلم المكتب أن سؤالًا
   بعينه يتكرّر كل يوم. */
CREATE TABLE IF NOT EXISTS faq_misses (
  id       INTEGER PRIMARY KEY,
  norm     TEXT    NOT NULL UNIQUE,
  text     TEXT    NOT NULL,
  hits     INTEGER NOT NULL DEFAULT 1,
  first_at TEXT    NOT NULL,
  last_at  TEXT    NOT NULL,
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_faq_misses ON faq_misses(answered_at, hits DESC);
`);

/* شكوى الزبون من **جوابٍ أُعطي**. كان الجدول يسجّل ما لا جواب له وحده،
   فالسؤال الذي يجد جوابًا لا ينفع يمضي بلا أثر: الوكيل يحسبه أجاب،
   والزبون ينصرف، والمكتب لا يعلم أنّ في معرفته جوابًا يخذل.
   والصنفان في جدولٍ واحد لأنّهما شيء واحد عند المكتب — «معرفةٌ ناقصة» —
   ويفترقان في العلاج: الأوّل يُضاف جوابه، والثاني يُصحَّح جوابه. */
const missCols = db.prepare('PRAGMA table_info(faq_misses)').all().map((c) => c.name);
const addMissColumn = (name, ddl) => {
  if (!missCols.includes(name)) db.exec(`ALTER TABLE faq_misses ADD COLUMN ${name} ${ddl}`);
};
addMissColumn('kind', "TEXT NOT NULL DEFAULT 'unanswered'");
addMissColumn('faq_id', 'INTEGER REFERENCES faq(id) ON DELETE SET NULL');

/*
 * مجموعات الصلاحيات.
 *
 * كان في النظام دورَان فقط: مدير عمليات يملك **كل شيء**، ومندوب لا يملك
 * شيئًا من الإدارة. فمن أراد موظّف إسناد يوزّع الطلبات ولا يمسّ العمولة ولا
 * يفتح الحسابات، لم يكن أمامه إلّا أن يجعله مديرًا كاملًا.
 *
 * المجموعة تحمل قائمة صلاحيات، والحساب ينتمي إلى مجموعة. ومجموعتان
 * **مدمجتان** لا تُعدَّلان ولا تُحذفان تحفظان السلوك القديم كما هو:
 * «مدير عمليات» بكل الصلاحيات، و«كابتن» بلا صلاحية إدارية.
 */
db.exec(`
CREATE TABLE IF NOT EXISTS groups (
  id         INTEGER PRIMARY KEY,
  key        TEXT    NOT NULL UNIQUE,
  name       TEXT    NOT NULL,
  builtin    INTEGER NOT NULL DEFAULT 0,
  perms      TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL
);
`);

/* ---- ترحيلات: أعمدة تُضاف للقواعد القائمة ---- */
const agentCols = db.prepare('PRAGMA table_info(agents)').all().map((c) => c.name);
const addColumn = (name, ddl) => {
  if (!agentCols.includes(name)) db.exec(`ALTER TABLE agents ADD COLUMN ${name} ${ddl}`);
};
addColumn('group_id', 'INTEGER REFERENCES groups(id) ON DELETE SET NULL');
addColumn('location_consent',    'INTEGER NOT NULL DEFAULT 0');
addColumn('location_consent_at', 'TEXT');
addColumn('location_sharing',    'INTEGER NOT NULL DEFAULT 0');

/* حالة اعتماد الحساب. `active` صار مشتقًّا منها لا مستقلًّا عنها، فلا يوجد
   مفتاحان متعارضان: الحسابات المعتمدة وتحت التجربة تعمل، والمرفوضة والمحظورة لا.
   الترحيل يُسقط الحالة القديمة على الجديدة: مفعّل ← معتمد، معطّل ← محظور. */
const isNewApprovalColumn = !agentCols.includes('approval');
addColumn('approval',     "TEXT NOT NULL DEFAULT 'under_test'");
addColumn('approval_note', 'TEXT NOT NULL DEFAULT \'\'');
addColumn('approval_at',   'TEXT');
addColumn('approval_by',   'INTEGER REFERENCES agents(id) ON DELETE SET NULL');
if (isNewApprovalColumn) {
  db.exec(`UPDATE agents SET approval = CASE WHEN active = 1 THEN 'approved' ELSE 'blocked' END`);
}

/* لقطة العمولة على الطلب. تُحفظ وقت الإنشاء ولا تتغيّر بعده: تغيير العمولة في
   لوحة التحكم يجب ألّا يعيد حساب مستحقّات طلبات سابقة اتُّفق عليها. */
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
const addOrderColumn = (name, ddl) => {
  if (!orderCols.includes(name)) db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${ddl}`);
};
addOrderColumn('commission_type',   "TEXT NOT NULL DEFAULT 'percent'");
addOrderColumn('commission_rate',   'REAL NOT NULL DEFAULT 0');
addOrderColumn('commission_amount', 'REAL NOT NULL DEFAULT 0');
addOrderColumn('agent_earning',     'REAL NOT NULL DEFAULT 0');
/* موقع الزبون عند التسليم إن شاركه من الموقع. دبّوس الاستلام (`pickup_lat`)
   سبقه: به يُرتَّب أقرب كابتن. */
addOrderColumn('dropoff_lat',       'REAL');
addOrderColumn('dropoff_lng',       'REAL');

/* مصدر الطلب: من اللوحة (`panel`) أم من بوّابة الزبون على الموقع
   (`public_ai`). الطلب القادم من الموقع لم تمرّ عليه عينُ موظّف، فيجب أن
   يُرى ذلك في اللوحة قبل الإسناد — والافتراض `panel` يُبقي القائم صحيحًا. */
addOrderColumn('source', "TEXT NOT NULL DEFAULT 'panel'");

/* دبّوس موقع الزبون. اختياري: الطلب يُنشأ ويُسند بلا دبّوس كما كان، والدبّوس
   يفتح اقتراح الأقرب وحده. القيمة NULL تعني «لم يُلتقط» لا «الصفر». */
/* العنوان المهيكل: المنطقة والقطعة تُختاران من قائمة، والشارع يبقى حرًّا.
   النصّ الكامل يبقى في pickup_address كما كان، فلا تنكسر الطلبات القديمة. */
addOrderColumn('pickup_area',        'TEXT');
addOrderColumn('pickup_block',       'TEXT');
addOrderColumn('dropoff_governorate','TEXT');
addOrderColumn('dropoff_area',       'TEXT');
addOrderColumn('dropoff_block',      'TEXT');

addOrderColumn('pickup_lat', 'REAL');
addOrderColumn('pickup_lng', 'REAL');

/* كلام الزبون كما قاله. الوكيل يملأ ما يعرف حقولَه — منطقةً وقطعةً واسمًا
   ورقمًا — وما عدا ذلك كان يسقط بلا أثر: «شارع ٥ منزل ١٢»، «قبل الساعة ٥»،
   «اتصل قبل ما توصل»، «الشحنة كيك لا تقلبها». قِيست أربع رسائل واقعية فسقط
   من كلٍّ منها ما يحتاجه من يوصّل فعلًا.
   والعلاج ليس تخمينَ حقولٍ أكثر — حقلٌ يُملأ خطأً أسوأ من حقلٍ فارغ — بل
   حفظُ النصّ كما هو ليقرأه الموظّف قبل أن يتّصل. */
addOrderColumn('transcript', "TEXT NOT NULL DEFAULT ''");

/* بصمةُ رمز المتابعة الذي يُعطى لصاحب الطلب من الموقع مرّةً واحدة. تُحفظ
   البصمة لا الرمز: صفُّ الطلب يُقرأ في اللوحة كاملًا، ومن قرأه لا يحتاج رمزًا.
   والفارغة تعني طلبًا لا يُتابَع من الموقع. */
addOrderColumn('track_hash', "TEXT NOT NULL DEFAULT ''");

/* بصمةُ مفتاح الإرسال من الموقع: من أعاد الإرسال به — لأنّ ردّ الأوّل ضاع —
   يعود له طلبُه الأوّل لا طلبٌ ثانٍ. */
addOrderColumn('send_hash', "TEXT NOT NULL DEFAULT ''");

/* طريقةُ الدفع التي اختارها الزبون (`cash` أو `knet`)، والفارغةُ لم تُذكر */
addOrderColumn('pay_method', "TEXT NOT NULL DEFAULT ''");

/* وقتُ طلبِ الزبون إلغاءَ طلبٍ أُسند: المكتب يقرّر، فلا تتبدّل حالته وحدها */
addOrderColumn('cancel_requested_at', 'TEXT');

/* **الجيب (SUV)** نوعٌ أُضيف بعد أن قامت القاعدة، وقيدُ `CHECK` لا يُعدَّل في
   SQLite: يُعاد بناءُ الجدولين بنصّهما الحاليّ (بكلّ ما أُضيف من أعمدة) وقد
   وُسّع القيد. تُحفظ نسخةٌ من القاعدة قبله، وكلُّه في معاملةٍ واحدة.
   ويأتي بعد كلّ `ADD COLUMN`. */
function widenVehicles() {
  const OLD = "('sedan', 'van', 'reefer', 'bike')";
  const stale = db.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type='table' AND name IN ('agents','orders') AND instr(sql, ?) > 0"
  ).all(OLD);
  if (!stale.length) return;
  const backup = `${DB_FILE}.before-suv`;
  if (!fs.existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);
  /* وإلّا حذف `DROP TABLE` ما يتبع صفوفَه (الأحداث، الروابط…) */
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      const before = db.pragma('foreign_key_check').length;
      for (const { name, sql } of stale) {
        const indexes = db.prepare(
          "SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL").all(name);
        db.exec(sql.replace(OLD, "('sedan', 'suv', 'van', 'reefer', 'bike')")
          .replace(/^CREATE TABLE\s+"?\w+"?/, `CREATE TABLE ${name}_new`));
        db.exec(`INSERT INTO ${name}_new SELECT * FROM ${name};
                 DROP TABLE ${name};
                 ALTER TABLE ${name}_new RENAME TO ${name};`);
        for (const i of indexes) db.exec(i.sql);
      }
      if (db.pragma('foreign_key_check').length > before) {
        throw new Error('تعذّرت إضافة نوع السيارة: انقطعت روابطُ بين الجداول');
      }
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
widenVehicles();

/** الوقت الحالي بصيغة ISO — كل الطوابع الزمنية مخزّنة بتوقيت UTC */
const now = () => new Date().toISOString();

/** توليد رمز طلب فريد بصيغة MW-XXXX */
function nextOrderCode() {
  const row = db.prepare("SELECT code FROM orders ORDER BY id DESC LIMIT 1").get();
  const last = row ? parseInt(String(row.code).replace(/\D/g, ''), 10) : 4000;
  return 'MW-' + (Number.isFinite(last) ? last + 1 : 4001);
}

function logEvent({ orderId, actorId, type, from = '', to = '', note = '' }) {
  db.prepare(
    `INSERT INTO events (order_id, actor_id, type, from_value, to_value, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(orderId, actorId ?? null, type, String(from ?? ''), String(to ?? ''), String(note ?? ''), now());
}

/** سجل قرار على حساب (اعتماد، حظر، رفض…) — سجل غير قابل للتعديل */
function logAgentEvent({ agentId, actorId, type, from = '', to = '', note = '' }) {
  db.prepare(
    `INSERT INTO agent_events (agent_id, actor_id, type, from_value, to_value, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(agentId, actorId ?? null, type, String(from ?? ''), String(to ?? ''), String(note ?? ''), now());
}

module.exports = { db, now, nextOrderCode, logEvent, logAgentEvent, DB_FILE, DATA_DIR };
