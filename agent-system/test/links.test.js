'use strict';
/**
 * اختبارات رابط المهمّة: موافقة الموقع، الملاحظة الصوتية، بلاغ النتيجة،
 * وتقرير البريد الذي يُرسل بعدها **بلا التسجيل الصوتي**.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mawsool-links-'));
process.env.MAWSOOL_DATA_DIR = TMP;
process.env.MAWSOOL_DB = path.join(TMP, 'test.db');
process.env.MAWSOOL_MAIL_TO = 'ops@example.test';
process.env.MAWSOOL_SITE_ORIGINS = 'https://site.test';

const { db } = require('../server/db');
const { hashPassword } = require('../server/auth');
const LK = require('../server/links');
const M = require('../server/mailer');
const { server } = require('../server/index');

let base;
const cookies = new Map();

async function call(as, method, p, body, extra) {
  const o = extra || {};
  const headers = Object.assign({}, o.headers);
  if (body && !o.raw) headers['Content-Type'] = 'application/json';
  if (as && cookies.has(as)) headers.Cookie = cookies.get(as);
  const res = await fetch(base + p, {
    method, headers, body: o.raw ? o.raw : (body ? JSON.stringify(body) : undefined),
  });
  for (const c of res.headers.getSetCookie?.() || []) if (as) cookies.set(as, c.split(';')[0]);
  const type = res.headers.get('content-type') || '';
  let data = {};
  if (type.includes('json')) { try { data = await res.json(); } catch { /* بلا جسم */ } }
  else data = { __bytes: Buffer.from(await res.arrayBuffer()), __type: type };
  return { status: res.status, data };
}

const agentId = (u) => db.prepare('SELECT id FROM agents WHERE username=?').get(u).id;

test.before(async () => {
  db.exec(`DELETE FROM events; DELETE FROM agent_events; DELETE FROM setting_events;
           DELETE FROM settings; DELETE FROM emails; DELETE FROM voice_notes;
           DELETE FROM delivery_links; DELETE FROM transfers; DELETE FROM orders;
           DELETE FROM sessions; DELETE FROM agents;`);
  const ins = db.prepare(
    `INSERT INTO agents (name, username, phone, password_hash, role, vehicle, governorate,
                         availability, active, approval, created_at)
     VALUES (?, ?, '+96590000000', ?, ?, 'sedan', 'العاصمة', 'available', 1, 'approved', datetime('now'))`
  );
  ins.run('المدير', 'admin', hashPassword('pass1234'), 'admin');
  ins.run('كابتن أول', 'cap', hashPassword('pass1234'), 'agent');
  ins.run('كابتن ثانٍ', 'cap2', hashPassword('pass1234'), 'agent');

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await call('admin', 'POST', '/api/auth/login', { username: 'admin', password: 'pass1234' });
});

test.after(() => {
  server.close();
  db.close();
  fs.rmSync(TMP, { recursive: true, force: true });
});

async function makeOrder(assignTo = 'cap') {
  const { data } = await call('admin', 'POST', '/api/orders', {
    customer_name: 'عميل', customer_phone: '+96599000000',
    pickup_address: 'العاصمة، قطعة ١', dropoff_address: 'حولي، قطعة ٢',
    governorate: 'العاصمة', vehicle: 'sedan', delivery_fee: 2,
    agent_id: assignTo ? agentId(assignTo) : undefined,
  });
  return data.order;
}

const newLink = async (order) => (await call('admin', 'POST', `/api/orders/${order.id}/link`)).data.link;
const tokenOf = (url) => url.split('/l/')[1];

/* ---------------------------- إنشاء الرابط ---------------------------- */

test('رابط المهمّة يحمل موقع الزبون إن شاركه', async () => {
  const order = await makeOrder();
  db.prepare('UPDATE orders SET dropoff_lat = 29.31, dropoff_lng = 48.05 WHERE id = ?').run(order.id);
  const link = await newLink(order);
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.order.dropoff_lat, r.data.order.dropoff_lng, r.data.order.pickup_lat], [29.31, 48.05, null]);
});

test('إلغاء الزبون: ما لم يُسند يُلغى، وما أُسند يُطلب ولا تتبدّل حالته', async () => {
  const make = async () => (await call(null, 'POST', '/api/public/order',
    { customer_name: 'دلال', customer_phone: '99112233', pickup_area: 'حولي', dropoff_area: 'بيان' })).data.order;
  const row = (code) => db.prepare('SELECT * FROM orders WHERE code = ?').get(code);
  const cancel = (o, track = o.track) => call(null, 'POST', '/api/public/order/cancel', { code: o.code, track });

  const since = (await call('admin', 'GET', '/api/pulse')).data;
  const fresh = await make();
  assert.equal((await cancel(fresh, 'ليس رمزه')).status, 404);
  assert.equal(row(fresh.code).status, 'new');
  assert.deepEqual((await cancel(fresh)).data, { stage: 'cancelled' });
  assert.equal(row(fresh.code).status, 'cancelled');

  const out = await make();
  const { id } = row(out.code);
  await call('admin', 'POST', `/api/orders/${id}/assign`, { agent_id: agentId('cap') });
  assert.deepEqual((await cancel(out)).data, { stage: 'captain', requested: true });
  await cancel(out);
  assert.equal(row(out.code).status, 'assigned');
  assert.ok(row(out.code).cancel_requested_at);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE order_id = ? AND type = 'cancel_request'").get(id).n, 1);
  const link = await newLink(row(out.code));
  assert.equal((await call(null, 'GET', `/api/link/${tokenOf(link.url)}`)).data.order.cancel_requested, true);
  const heard = (await call('admin', 'GET', `/api/pulse?after=${since.latest}&event=${since.event}`)).data.cancels;
  assert.deepEqual(heard.map((c) => [c.code, c.type]), [[fresh.code, 'status'], [out.code, 'cancel_request']]);
});

test('رابط المهمّة يقول للكابتن كيف يدفع الزبون', async () => {
  const order = await makeOrder();
  const pay = async () => (await call(null, 'GET', `/api/link/${tokenOf((await newLink(order)).url)}`)).data.order.pay;
  assert.equal(await pay(), '');
  db.prepare("UPDATE orders SET pay_method = 'knet' WHERE id = ?").run(order.id);
  assert.equal(await pay(), 'رابط كي نت');
});

test('المدير ينشئ رابط مهمّة بعنوان كامل', async () => {
  const order = await makeOrder();
  const r = await call('admin', 'POST', `/api/orders/${order.id}/link`);
  assert.equal(r.status, 200);
  assert.match(r.data.link.url, /\/l\/[A-Za-z0-9_-]{20,}$/);
  assert.equal(r.data.link.active, true);
  assert.equal(r.data.link.opened_at, null);
});

test('المندوب لا ينشئ روابط', async () => {
  const order = await makeOrder();
  await call('cap', 'POST', '/api/auth/login', { username: 'cap', password: 'pass1234' });
  assert.equal((await call('cap', 'POST', `/api/orders/${order.id}/link`)).status, 403);
});

test('لا رابط لطلب غير مُسند', async () => {
  const order = await makeOrder(null);
  const r = await call('admin', 'POST', `/api/orders/${order.id}/link`);
  assert.equal(r.status, 409);
  assert.match(r.data.error, /غير مُسند/);
});

test('إنشاء رابط جديد يُلغي السابق', async () => {
  const order = await makeOrder();
  const first = await newLink(order);
  const second = await newLink(order);
  assert.notEqual(first.url, second.url);

  assert.equal((await call(null, 'GET', `/api/link/${tokenOf(first.url)}`)).status, 403);
  assert.equal((await call(null, 'GET', `/api/link/${tokenOf(second.url)}`)).status, 200);
});

/* ---------------------------- فتح الرابط ---------------------------- */

test('الرابط يفتح بلا تسجيل دخول ويعرض ما يحتاجه الكابتن فقط', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);

  assert.equal(r.status, 200);
  assert.equal(r.data.order.code, order.code);
  assert.equal(r.data.agent.name, 'كابتن أول');
  assert.equal(r.data.order.agent_earning, 1.6, 'يرى مستحقّه');
  assert.equal(r.data.order.commission_amount, undefined, 'ولا يرى عمولة المنصّة');
  assert.deepEqual(Object.keys(r.data.outcomes), ['delivered', 'not_yet', 'failed']);
});

test('فتح الرابط يُسجَّل للمدير', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  const list = (await call('admin', 'GET', `/api/orders/${order.id}/links`)).data.links;
  assert.ok(list[0].opened_at, 'وقت الفتح مسجّل');
});

test('رمز مجهول يُرفض برمز واضح', async () => {
  const r = await call(null, 'GET', '/api/link/not-a-real-token');
  assert.equal(r.status, 404);
  assert.equal(r.data.code, 'link_unknown');
});

test('الرابط المنتهي يُرفض', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  db.prepare('UPDATE delivery_links SET expires_at=? WHERE id=?')
    .run(new Date(Date.now() - 60_000).toISOString(), link.id);
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'link_expired');
});

test('نقل الطلب لكابتن آخر يُبطل الرابط', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  await call('admin', 'POST', `/api/orders/${order.id}/assign`, { agent_id: agentId('cap2') });
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'link_reassigned');
});

test('نقل الطلب يُلغي الرابط في القاعدة لا عند القراءة فقط', async () => {
  const order = await makeOrder();
  const link = await newLink(order);

  const before = db.prepare('SELECT revoked_at FROM delivery_links WHERE id=?').get(link.id);
  assert.equal(before.revoked_at, null);

  await call('admin', 'POST', `/api/orders/${order.id}/assign`, { agent_id: agentId('cap2') });

  // لو بقي غير ملغى لعرضته اللوحة للمدير كرابط سارٍ فينسخه ويرسله وهو ميّت
  const after = db.prepare('SELECT revoked_at FROM delivery_links WHERE id=?').get(link.id);
  assert.ok(after.revoked_at, 'الرابط أُلغي فعليًا عند نقل الطلب');

  const shown = (await call('admin', 'GET', `/api/orders/${order.id}/links`)).data.links;
  assert.ok(shown.every((l) => !l.active), 'لا رابط سارٍ معروض للمدير');
});

test('قبول التحويل يُلغي رابط الكابتن السابق', async () => {
  const order = await makeOrder();
  const link = await newLink(order);

  const t = await call('cap', 'POST', `/api/orders/${order.id}/transfer`, {
    to_agent_id: agentId('cap2'), reason: 'العنوان أقرب لك',
  });
  const transferId = t.data.order.transfers.find((x) => x.status === 'pending').id;
  await call('admin', 'POST', `/api/transfers/${transferId}/accept`, {});

  const after = db.prepare('SELECT revoked_at FROM delivery_links WHERE id=?').get(link.id);
  assert.ok(after.revoked_at, 'الرابط أُلغي عند انتقال الطلب بالتحويل');
});

test('المدير يُلغي الرابط يدويًا', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  assert.equal((await call('admin', 'DELETE', `/api/links/${link.id}`)).status, 200);
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  assert.equal(r.data.code, 'link_revoked');
});

/* --------------------------- موافقة الموقع --------------------------- */

test('الكابتن يمنح الموافقة ويوقفها ويسحبها من الرابط', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);

  const grant = await call(null, 'POST', `/api/link/${t}/consent`, { granted: true });
  assert.equal(grant.status, 200);
  assert.equal(grant.data.consent.consent, true);
  assert.equal(grant.data.consent.sharing, true);

  const pause = await call(null, 'PATCH', `/api/link/${t}/sharing`, { sharing: false });
  assert.equal(pause.data.consent.sharing, false);

  const revoke = await call(null, 'POST', `/api/link/${t}/consent`, { granted: false });
  assert.equal(revoke.data.consent.consent, false);
});

test('الموافقة يجب أن تكون صريحة', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  assert.equal((await call(null, 'POST', `/api/link/${t}/consent`, { granted: 'yes' })).status, 400);
});

test('لا يُسجَّل موقع قبل الموافقة', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/location`, { lat: 29.37, lng: 47.97 });
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'consent_required');
});

test('يُسجَّل الموقع بعد الموافقة', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  await call(null, 'POST', `/api/link/${t}/consent`, { granted: true });
  const r = await call(null, 'POST', `/api/link/${t}/location`, {
    lat: 29.3759, lng: 47.9774, accuracy: 12,
  });
  assert.equal(r.status, 200);
  await call(null, 'POST', `/api/link/${t}/consent`, { granted: false });
});

/* -------------------------- الملاحظة الصوتية -------------------------- */

const fakeAudio = (bytes = 2048) => Buffer.alloc(bytes, 7);

test('الكابتن يرسل ملاحظة صوتية', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(), headers: { 'Content-Type': 'audio/webm', 'X-Voice-Seconds': '12' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.voice_note.seconds, 12);
  assert.equal(r.data.voice_note.bytes, 2048);
});

test('صيغة صوت غير مدعومة تُرفض', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(), headers: { 'Content-Type': 'application/zip' },
  });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'voice_mime');
});

test('أسماءٌ موروثة في الكائنات ليست صيغَ صوت', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  for (const type of ['constructor', '__proto__']) {
    const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
      raw: fakeAudio(), headers: { 'Content-Type': type },
    });
    assert.equal(r.status, 400, type);
    assert.equal(r.data.code, 'voice_mime', type);
  }
});

test('ملفّ الصوت يُقدَّم بسياسةٍ تمنع التنفيذ وبلا تخمين نوع', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const up = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(256), headers: { 'Content-Type': 'audio/webm' },
  });
  const r = await fetch(`${base}/api/voice/${up.data.voice_note.id}`, { headers: { Cookie: cookies.get('admin') } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'audio/webm');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('التسجيل الفارغ يُرفض', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: Buffer.alloc(0), headers: { 'Content-Type': 'audio/webm' },
  });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'voice_empty');
});

test('التسجيل الأكبر من الحد يُرفض بلا تعطيل الخادم', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: Buffer.alloc(LK.VOICE_MAX_BYTES + 4096, 3),
    headers: { 'Content-Type': 'audio/webm' },
  });
  assert.equal(r.status, 413);
});

test('المدير يسمع الملاحظة والمندوب الآخر لا', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const up = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(512), headers: { 'Content-Type': 'audio/webm', 'X-Voice-Seconds': '5' },
  });
  const vid = up.data.voice_note.id;

  const asAdmin = await call('admin', 'GET', `/api/voice/${vid}`);
  assert.equal(asAdmin.status, 200);
  assert.equal(asAdmin.data.__type, 'audio/webm');
  assert.equal(asAdmin.data.__bytes.length, 512);

  await call('cap2', 'POST', '/api/auth/login', { username: 'cap2', password: 'pass1234' });
  assert.equal((await call('cap2', 'GET', `/api/voice/${vid}`)).status, 403);
});

/* ---------------------------- بلاغ النتيجة ---------------------------- */

test('«تم التسليم» ينقل الحالة ويُبطل الرابط', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'delivered' });

  assert.equal(r.status, 200);
  assert.equal(r.data.changed_status, true);
  assert.equal(r.data.status, 'delivered');

  // بعد التسليم يجب أن يقرأ الكابتن «انتهت المهمّة» لا «أُلغي من الإدارة»:
  // الرابط يُلغى تلقائيًا عند الإنهاء، ونسبة الإلغاء للإدارة تخالف ما حدث.
  const after = await call(null, 'GET', `/api/link/${t}`);
  assert.equal(after.status, 403);
  assert.equal(after.data.code, 'link_finished');
  assert.match(after.data.error, /انتهت هذه المهمّة/);
});

test('الرابط الملغى من الإدارة يبقى متمايزًا عن المنتهي', async () => {
  const order = await makeOrder();
  const link = await newLink(order);
  await call('admin', 'DELETE', `/api/links/${link.id}`);
  const r = await call(null, 'GET', `/api/link/${tokenOf(link.url)}`);
  assert.equal(r.data.code, 'link_revoked', 'الطلب ما زال نشطًا فالسبب هو الإلغاء');
});

test('«لم يُسلَّم بعد» لا يغيّر الحالة ويبقي الرابط عاملًا', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const before = (await call('admin', 'GET', `/api/orders/${order.id}`)).data.order.status;

  const r = await call(null, 'POST', `/api/link/${t}/outcome`, {
    outcome: 'not_yet', note: 'زحمة في الطريق الدائري',
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed_status, false);
  assert.equal(r.data.status, before, 'الحالة كما هي');
  assert.equal((await call(null, 'GET', `/api/link/${t}`)).status, 200, 'الرابط ما زال يعمل');

  const events = (await call('admin', 'GET', `/api/orders/${order.id}`)).data.order.events;
  const progress = events.find((e) => e.type === 'progress');
  assert.ok(progress, 'سُجّل التحديث');
  assert.equal(progress.note, 'زحمة في الطريق الدائري');
});

test('«لم يُسلَّم بعد» يشترط سببًا', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'not_yet' });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'note_required');
});

test('«تعذّر التسليم» يشترط سببًا ثم يغيّر الحالة', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);

  assert.equal((await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'failed' })).status, 400);

  const r = await call(null, 'POST', `/api/link/${t}/outcome`, {
    outcome: 'failed', note: 'العميل لم يردّ بعد انتظار ١٥ دقيقة',
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'failed');
});

test('نتيجة غير معروفة تُرفض', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  assert.equal((await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'maybe' })).status, 400);
});

/* ------------------------------ التقرير ------------------------------ */

test('التقرير يحوي بيانات الطلب والمبالغ والسجل', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'delivered' });

  const { subject, body } = M.buildOrderReport(order.id);
  assert.match(subject, new RegExp(order.code));
  assert.match(body, /مستحقّ الكابتن/);
  assert.match(body, /عمولة موصول/);
  assert.match(body, /سجل الطلب/);
  assert.match(body, /كابتن أول/);
});

test('التقرير يذكر الملاحظة الصوتية ولا يرفقها', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(), headers: { 'Content-Type': 'audio/webm', 'X-Voice-Seconds': '9' },
  });
  await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'delivered' });

  const { body } = M.buildOrderReport(order.id);
  assert.match(body, /الملاحظات الصوتية/);
  assert.match(body, /٩ ثوانٍ|٩ ثانية/, 'تُذكر مدّتها');
  assert.match(body, /غير مرفقة/, 'ويُصرَّح أنها غير مرفقة');

  const row = db.prepare('SELECT body FROM emails WHERE order_id=? ORDER BY id DESC').get(order.id);
  assert.ok(row, 'أُدرجت الرسالة في الصندوق');
  assert.ok(!/base64|audio\/webm/.test(row.body), 'لا أثر لملف صوتي في جسم الرسالة');
});

test('الرسالة تبقى في الصندوق عند غياب SMTP بدل أن تضيع', async () => {
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/outcome`, { outcome: 'delivered' });

  assert.equal(r.data.mail.configured, false, 'SMTP غير مضبوط في الاختبار');
  assert.equal(r.data.mail.status, 'pending');

  const box = (await call('admin', 'GET', '/api/emails')).data;
  assert.equal(box.configured, false);
  const mine = box.emails.find((e) => e.order_code === order.code);
  assert.ok(mine, 'الرسالة ظاهرة للمدير');
  assert.equal(mine.status, 'pending');
});

test('صندوق البريد للمدير فقط', async () => {
  assert.equal((await call('cap', 'GET', '/api/emails')).status, 403);
});

test('المدير يرسل تقريرًا يدويًا لأي طلب', async () => {
  const order = await makeOrder();
  const r = await call('admin', 'POST', `/api/orders/${order.id}/report`, {});
  assert.equal(r.status, 200);
  assert.ok(['pending', 'sent', 'failed'].includes(r.data.mail.status));
});

/* نقطة رفع الصوت مفتوحة بلا جلسة، وحدّها كان يحكم حجم الرسالة الواحدة لا
   عددها: من يملك الرابط يرفع بحجم الحدّ بلا عدد حتى يمتلئ القرص الذي تجلس
   عليه قاعدة البيانات. */
test('الملاحظات الصوتية محدودة العدد على الطلب الواحد', async () => {
  const LK = require('../server/links');
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);

  const send = () => call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(1024), headers: { 'Content-Type': 'audio/webm', 'X-Voice-Seconds': '3' },
  });

  for (let i = 0; i < LK.VOICE_MAX_PER_ORDER; i++) {
    assert.equal((await send()).status, 200, `الملاحظة رقم ${i + 1} رُفضت قبل بلوغ السقف`);
  }
  const over = await send();
  assert.equal(over.status, 400);
  assert.equal(over.data.code, 'voice_quota');
});

test('نوع الصوت يُخزَّن مطبَّعًا لا كما وصل في الترويسة', async () => {
  const { db } = require('../server/db');
  const order = await makeOrder();
  const t = tokenOf((await newLink(order)).url);
  const r = await call(null, 'POST', `/api/link/${t}/voice`, null, {
    raw: fakeAudio(512),
    headers: { 'Content-Type': 'audio/webm; codecs=opus; ' + 'x'.repeat(400), 'X-Voice-Seconds': '2' },
  });
  assert.equal(r.status, 200);
  const row = db.prepare('SELECT mime FROM voice_notes WHERE id=?').get(r.data.voice_note.id);
  assert.equal(row.mime, 'audio/webm');
});

/* ------------------------- رسالة الزبون الصوتية ------------------------- */

const order = async () => (await call(null, 'POST', '/api/public/order',
  { customer_name: 'منيرة', customer_phone: '99223344', pickup_area: 'حولي', dropoff_area: 'بيان' })).data.order;
/* رأسُ ملفّ webm ثمّ بايتاتٌ: يكفي ليُقرأ نوعه */
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(60, 7)]);
const upload = (o, { body = WEBM, type = 'audio/webm;codecs=opus', track = o.track, seconds = '12' } = {}) =>
  call(null, 'POST', '/api/public/order/voice', null, {
    raw: body,
    headers: { 'Content-Type': type, 'X-Order-Code': o.code, 'X-Order-Track': track, 'X-Voice-Seconds': seconds },
  });
const idOf = (o) => db.prepare('SELECT id FROM orders WHERE code = ?').get(o.code).id;

test('رسالة الزبون تُرفع برمز طلبه، ويسمعها المكتب لا الكابتن', async () => {
  const o = await order();
  assert.equal((await upload(o, { track: 'wrong' })).status, 404);
  assert.deepEqual((await upload(o)).data, { voice: { seconds: 12 } });
  /* ومن أعاد لأنّ الردّ ضاع لا تتضاعف ولا يُرفض */
  assert.deepEqual((await upload(o, { seconds: '30' })).data, { voice: { seconds: 12 } });

  const id = idOf(o);
  const seen = (await call('admin', 'GET', `/api/orders/${id}`)).data.order;
  assert.equal(seen.customer_voice.seconds, 12);
  assert.equal(seen.events.filter((e) => e.type === 'customer_voice').length, 1);

  const heard = await call('admin', 'GET', `/api/orders/${id}/customer-voice`);
  assert.equal(heard.status, 200);
  assert.equal(heard.data.__type, 'audio/webm');
  assert.deepEqual(heard.data.__bytes, WEBM);

  await call('cap', 'POST', '/api/auth/login', { username: 'cap', password: 'pass1234' });
  assert.equal((await call('cap', 'GET', `/api/orders/${id}/customer-voice`)).status, 403);
  assert.equal((await call(null, 'GET', `/api/orders/${id}/customer-voice`)).status, 401);
});

test('والمشغّل يطلب أجزاءً من الملفّ فيُجاب', async () => {
  const o = await order();
  await upload(o);
  const url = `/api/orders/${idOf(o)}/customer-voice`;
  const part = await call('admin', 'GET', url, null, { headers: { Range: 'bytes=4-9' } });
  assert.equal(part.status, 206);
  assert.deepEqual(part.data.__bytes, WEBM.subarray(4, 10));
  const tail = await call('admin', 'GET', url, null, { headers: { Range: 'bytes=-5' } });
  assert.deepEqual(tail.data.__bytes, WEBM.subarray(WEBM.length - 5));
  assert.equal((await call('admin', 'GET', url, null, { headers: { Range: 'bytes=900-' } })).status, 416);
});

test('ويُرفض ما ليس صوتًا، وما كبر، وما جاء متأخّرًا', async () => {
  const o = await order();
  assert.equal((await upload(o, { type: 'text/html' })).status, 400);
  assert.equal((await upload(o, { body: Buffer.from('<script>alert(1)</script>') })).status, 400);
  assert.equal((await upload(o, { body: Buffer.concat([WEBM, Buffer.alloc(LK.CUSTOMER_VOICE_MAX_BYTES)]) })).status, 413);

  db.prepare('UPDATE orders SET created_at = ? WHERE code = ?')
    .run(new Date(Date.now() - 2 * 3600_000).toISOString(), o.code);
  assert.equal((await upload(o)).status, 400);

  const done = await order();
  await call(null, 'POST', '/api/public/order/cancel', { code: done.code, track: done.track });
  assert.equal((await upload(done)).status, 400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM customer_voice WHERE order_id IN (?, ?)')
    .get(idOf(o), idOf(done)).n, 0);
});

test('الموقعُ على أصلٍ آخر يُسمح له بترويسات الرفع', async () => {
  const res = await fetch(`${base}/api/public/order/voice`,
    { method: 'OPTIONS', headers: { Origin: 'https://site.test' } });
  assert.equal(res.status, 204);
  const allowed = res.headers.get('access-control-allow-headers');
  for (const name of ['X-Order-Code', 'X-Order-Track', 'X-Voice-Seconds']) assert.ok(allowed.includes(name), name);
});

