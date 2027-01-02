/* =========================================================================
   نظام موصول — واجهة المستخدم (بدون أطر عمل، بلا خطوة بناء)
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------ الحالة ------------------------------ */
  const state = {
    me: null,
    meta: null,
    agents: [],
    stats: null,
    perms: [],
    group: null,
    ordersFilter: { scope: 'active', q: '', status: '', governorate: '', agent_id: '' },
    loc: null,
  };

  const el = {
    login: document.getElementById('loginScreen'),
    loginForm: document.getElementById('loginForm'),
    loginMsg: document.getElementById('loginMsg'),
    app: document.getElementById('app'),
    view: document.getElementById('view'),
    nav: document.getElementById('mainNav'),
    tabbar: document.getElementById('tabbar'),
    whoName: document.getElementById('whoName'),
    whoRole: document.getElementById('whoRole'),
    availWrap: document.getElementById('availabilityWrap'),
    availSelect: document.getElementById('availabilitySelect'),
    logout: document.getElementById('logoutBtn'),
    modal: document.getElementById('modal'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody'),
    toasts: document.getElementById('toasts'),
    geoBar: document.getElementById('geoBar'),
    soundBtn: document.getElementById('soundBtn'),
    newBar: document.getElementById('newBar'),
    newBarText: document.getElementById('newBarText'),
    newBarHint: document.getElementById('newBarHint'),
    newBarOpen: document.getElementById('newBarOpen'),
    newBarClose: document.getElementById('newBarClose'),
    geoBarText: document.getElementById('geoBarText'),
    geoStop: document.getElementById('geoStop'),
  };

  /* ------------------------------ أدوات ------------------------------ */

  /* حزمة اللغة العربية — تتولّى الأرقام وتمييز العدد والوقت.
     تُحمَّل من vendor/arabic-kit.js قبل هذا الملف. */
  const AR = window.arabicKit;

  const ar = AR.digits;
  const money = (v) => AR.number(Number(v || 0), 3);
  const int = (v) => AR.number(Number(v || 0));

  /** عدد + اسمه بالصيغة الصحيحة: ٥ دقائق، طلبان، لا طلبات… */
  const count = (n, noun) => AR.plural(n, noun);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* موقعُ الطلب على الخريطة: ما شاركه الزبون، أو دبّوسٌ ألصقه المكتب */
  const onMap = (lat, lng) => (lat == null || lng == null ? '' :
    ` · <a href="https://www.google.com/maps?q=${Number(lat)},${Number(lng)}" target="_blank" rel="noopener">على الخريطة</a>`);

  const fmtDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('ar-KW', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
        hour12: true, timeZone: 'Asia/Kuwait',
      }).format(new Date(iso));
    } catch { return iso; }
  };

  const relTime = (iso) => (iso ? AR.since(iso) : '');

  function toast(message, kind = '') {
    const node = document.createElement('div');
    node.className = 'toast' + (kind ? ` toast--${kind}` : '');
    node.textContent = message;
    el.toasts.appendChild(node);
    setTimeout(() => node.remove(), 4200);
  }

  /* ------------------------------- الشبكة ------------------------------- */

  /* **لا يُنتظر ردٌّ بلا حدّ**، وخطأُ المتصفّح بالإنجليزيّة لا يُعرض (كما في
     `link.js`). */
  async function api(path, { method = 'GET', body } = {}) {
    const read = method === 'GET';
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), read ? 30000 : 60000);
    let res, data = {};
    try {
      res = await fetch('/api' + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'same-origin',
        signal: stop.signal,
      });
      data = await res.json();
    } catch {
      /* ردٌّ بالخطأ بلا جسم يُقال كما كان. وما يكتب ثمّ انقضت مهلتُه قد يكون وصل */
      if (!res || res.ok) {
        throw new Error(stop.signal.aborted && !read ? 'لم يصل ردّ — تحقّق قبل أن تعيد' : 'تعذّر الاتصال — أعد المحاولة');
      }
    } finally { clearTimeout(timer); }

    if (res.status === 401 && state.me) { logout(true); throw new Error(data.error || 'انتهت الجلسة'); }
    if (!res.ok) throw Object.assign(new Error(data.error || 'تعذّر تنفيذ الطلب'), { status: res.status });
    return data;
  }

  /* ------------------------------- النافذة ------------------------------- */

  /* `showModal()` تتكفّل بحبس التنقّل وتعطيل ما خلفها وإغلاقها بـEsc، فلا
     يبقى لنا إلّا المحتوى. وكان ذلك كلّه مكتوبًا بيدنا — ناقصًا حبسَ التنقّل.

     و`<dialog>` لم تصل سفاري قبل ١٥٫٤. لولا احتياطٍ لكان `showModal` غيرَ
     معرَّف فترمي الدالّة، **فلا يقع شيء عند الضغط**: لا اعتماد ولا إسناد ولا
     رابط — وبلا رسالة. الاحتياط يفتحها بالسمة `open`، وقاعدة
     `.modal:not([open])` تكفّلت أصلًا بإخفائها قبل ذلك، فتظهر طبقةً ثابتة
     تعمل. ينقصها حبسُ التنقّل والظهر المعتم — وذلك أهون من شاشة لا تستجيب. */
  const NATIVE_DIALOG = typeof HTMLDialogElement === 'function'
    && typeof el.modal.showModal === 'function';

  function openModal(title, html, onMount) {
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = html;
    if (NATIVE_DIALOG) el.modal.showModal();
    else { el.modal.setAttribute('open', ''); document.body.classList.add('is-modal'); }
    if (onMount) onMount(el.modalBody);
    const first = el.modalBody.querySelector('input, select, textarea, button');
    if (first) first.focus();
  }

  function closeModal() {
    if (NATIVE_DIALOG) { if (el.modal.open) el.modal.close(); return; }
    if (!el.modal.hasAttribute('open')) return;
    el.modal.removeAttribute('open');
    document.body.classList.remove('is-modal');
    el.modal.dispatchEvent(new Event('close'));
  }

  /* Esc يغلق النافذة الأصيلة من المتصفّح؛ وفي الاحتياط نغلقها بأنفسنا */
  if (!NATIVE_DIALOG) {
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }

  /* التنظيف على `close` لا في `closeModal`: النافذة تُغلق بـEsc أيضًا وبضغطة
     خارجها، وكلاهما لا يمرّ بدالّتنا. */
  el.modal.addEventListener('close', () => { el.modalBody.innerHTML = ''; });
  el.modal.addEventListener('click', (e) => {
    /* الضغط على ظهر النافذة: الحدث يقع على `<dialog>` نفسها لأن البطاقة
       تغطّي ما عداه. */
    if (e.target === el.modal || e.target.closest('[data-close]')) closeModal();
  });

  /* ------------------------------ مكوّنات ------------------------------ */

  const statusBadge = (s) =>
    `<span class="badge badge--${esc(s)}">${esc(state.meta.statuses[s] || s)}</span>`;

  const vehicleName = (v) => state.meta.vehicles[v] || v;

  function orderCard(o) {
    const urgent = o.priority === 'urgent';
    return `
      <article class="order${urgent ? ' is-urgent' : ''}" data-order="${o.id}">
        <div class="order__top">
          <a class="order__code num" href="#/orders/${o.id}">${esc(o.code)}</a>
          ${statusBadge(o.status)}
          ${urgent ? '<span class="badge badge--urgent">عاجل</span>' : ''}
          ${o.source === 'public_ai' ? '<span class="badge badge--public">من الموقع</span>' : ''}
          ${o.has_pending_transfer ? '<span class="badge badge--transfer">تحويل معلّق</span>' : ''}
          ${o.cancel_requested_at && !state.meta.final_statuses.includes(o.status) ? '<span class="badge badge--transfer">طلب إلغاء</span>' : ''}
          <time class="order__time" datetime="${esc(o.updated_at || '')}">${esc(relTime(o.updated_at))}</time>
        </div>
        <div class="order__customer">${esc(o.customer_name)}</div>
        <div class="order__route">
          من <b>${esc(o.pickup_address)}</b><br>
          إلى <b>${esc(o.dropoff_address)}</b>
        </div>
        <div class="order__meta">
          <span>${esc(o.governorate)}</span>
          <span>${esc(vehicleName(o.vehicle))}</span>
          ${o.cod_amount > 0 ? `<span>تحصيل <b class="num">${money(o.cod_amount)}</b> د.ك</span>` : ''}
          ${o.agent_name ? `<span>المندوب: ${esc(o.agent_name)}</span>` : '<span>غير مُسند</span>'}
        </div>
      </article>`;
  }

  /* يرسم ما تغيّر وحده، ويبقي التركيز على الرابط الذي كان عليه */
  function repaint(node, html) {
    if (!node || node.painted === html) return false;
    const held = node.contains(document.activeElement) && document.activeElement.getAttribute('href');
    node.innerHTML = html;
    node.painted = html;
    if (held) node.querySelector(`[href="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    return true;
  }

  /* قائمةُ طلبات: وما جدّ أو تبدّلت حالته أو كابتنه يومض، فيُلاحَظ */
  function paintOrders(node, orders, empty) {
    if (!node) return;
    const before = node.marks;
    const marks = new Map(orders.map((o) =>
      [String(o.id), [o.status, o.agent_id, o.has_pending_transfer, o.cancel_requested_at].join('|')]));
    const drawn = repaint(node, orders.length ? `<div class="orders">${orders.map(orderCard).join('')}</div>` : empty);
    node.marks = marks;
    if (!drawn || !before) return;
    for (const [id, mark] of marks) {
      if (before.get(id) !== mark) node.querySelector(`[data-order="${CSS.escape(id)}"]`)?.classList.add('is-fresh');
    }
  }

  const emptyState = (title, sub) => `
    <div class="empty">
      <img src="assets/mawsool-mark.png" alt="">
      <b>${esc(title)}</b>
      <span>${esc(sub || '')}</span>
    </div>`;

  const skeleton = (n = 3) =>
    `<div class="skeleton">${'<div></div>'.repeat(n)}</div>`;

  /* ------------------------------ التوجيه ------------------------------ */

  const routes = {
    '': renderDashboard,
    'orders': renderOrders,
    'transfers': renderTransfers,
    'agents': renderAgents,
    'new': renderNewOrder,
    'location': renderLocation,
    'live': renderLive,
    'settings': renderSettings,
    'faq': renderFaq,
  };

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [head, ...rest] = raw.split('/');
    return { head, rest };
  }

  /*
   * الصفحة التي غودرت لا ترسم. كان ردُّها المتأخّر يصل فيرسمها فوق التي انتقل
   * إليها المستخدم — قِيس: لسانُ «الطلبات» مضيء والشاشةُ شاشةُ الرئيسية.
   * فكلّ رسمٍ له رقم، وما تنتظره الصفحة قبل الرسم يمرّ بـ`forScreen`.
   */
  let screen = 0;
  const LEFT = Symbol('left');
  function forScreen(work) {
    const mine = screen;
    return work.finally(() => { if (mine !== screen) throw LEFT; });
  }

  async function router() {
    if (!state.me) return;
    const mine = ++screen;
    const { head, rest } = parseHash();
    highlightNav(head);
    state.reload = null;                  // الصفحة التالية تضع ما يُحدَّث فيها

    try {
      if (head === 'orders' && rest[0]) {
        seen(rest[0]);
        return await renderOrderDetail(rest[0]);
      }
      const fn = routes[head];
      if (!fn) { location.hash = '#/'; return; }
      await fn();
    } catch (err) {
      if (mine !== screen) return;
      el.view.innerHTML = `<div class="card"><div class="card__body">${emptyState('تعذّر تحميل الصفحة', err.message)}</div></div>`;
    }
    if (mine !== screen) return;
    el.view.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function navItems() {
    const inbox = state.stats?.pending_transfers_in || 0;
    const items = [
      { href: '#/', key: '', label: 'الرئيسية' },
      { href: '#/orders', key: 'orders', label: 'الطلبات' },
      { href: '#/transfers', key: 'transfers', label: 'التحويلات', pill: inbox },
    ];
    if (has('locations.view')) items.push({ href: '#/live', key: 'live', label: 'المباشر' });
    if (has('accounts.manage')) items.push({ href: '#/agents', key: 'agents', label: 'المندوبون' });
    if (state.me.role === 'admin') {
      /* «طلب جديد» فعلٌ لا مكان. سبعة عناصر لا تسع شاشة ٣٢٠، وكان هذا هو
         الذي يُعصر إلى ٣٤ بكسلًا على سطرين. يبقى في الشريط العلوي وزرًّا
         بارزًا في أعلى الرئيسية والطلبات، ويغيب عن شريط التنقّل السفلي. */
      if (has('orders.create')) items.push({ href: '#/new', key: 'new', label: 'طلب جديد', topOnly: true });
      /* شاشة يزورها المكتب حين يتغيّر جوابٌ لا كل يوم: في الشريط العلوي
         لا في شريط الجوال السفلي — سبعة عناصر لا تسع شاشة ٣٢٠. */
      if (has('faq.manage')) items.push({ href: '#/faq', key: 'faq', label: 'أسئلة الوكيل', topOnly: true });
      if (has('settings.manage') || has('groups.manage')) {
        items.push({ href: '#/settings', key: 'settings', label: 'الإعدادات' });
      }
    } else {
      items.push({ href: '#/location', key: 'location', label: 'موقعي' });
    }
    return items;
  }

  function renderNav() {
    const link = (i) =>
      `<a href="${i.href}" data-key="${i.key}">${esc(i.label)}${i.pill ? `<span class="pill num">${ar(i.pill)}</span>` : ''}</a>`;
    const items = navItems();
    el.nav.innerHTML = items.map(link).join('');
    el.tabbar.innerHTML = items.filter((i) => !i.topOnly).map(link).join('');
    highlightNav(parseHash().head);
  }

  function highlightNav(key) {
    document.querySelectorAll('#mainNav a, #tabbar a').forEach((a) => {
      a.classList.toggle('is-active', a.dataset.key === key);
    });
  }

  /* ------------------------------ الصفحات ------------------------------ */

  /*
   * الواجهة تسأل عن صلاحياتها ولا تستنتجها من الدور. وهذا **للعرض لا
   * للحراسة**: الحراسة في الخادم عند كل مسار، وإخفاء زرٍّ ليس منعًا —
   * لكنّ إظهار زرٍّ يردّ ٤٠٣ عند ضغطه إهانةٌ للمستخدم لا حماية.
   */
  const has = (perm) => !!(state.perms && state.perms.includes(perm));

  /*
   * تنقية ما يُكتب مع **حفظ موضع المؤشّر**.
   *
   * كانت النسخة السابقة تُعيد المؤشّر إلى موضعه الرقميّ قبل التنقية. وهذا
   * يصحّ ما دام الطول لم يتغيّر (الرقم العربيّ يصير لاتينيًّا حرفًا بحرف)،
   * ويخطئ متى حُذف شيء: «12» ومؤشّرٌ بين الرقمين، يكتب الموظّف حرفًا
   * مرفوضًا فيُحذف، ويبقى المؤشّر عند ٢ — أي **بعد الرقم التالي**. فالحرف
   * الذي يكتبه بعده يقع في غير موضعه. قِيس: المتوقّع ١ والواقع ٢.
   *
   * الصواب أن يُعدّ ما بقي من الأحرف **قبل** المؤشّر لا أن يُنقل رقمه.
   */
  function normalise(box, clean) {
    const raw = box.value;
    const at = box.selectionStart ?? raw.length;
    const out = clean(AR.toLatin(raw));
    if (out === raw) return;

    // كم حرفًا نجا ممّا كان قبل المؤشّر؟ هناك يقع المؤشّر الجديد.
    const kept = clean(AR.toLatin(raw.slice(0, at))).length;
    box.value = out;
    try { box.setSelectionRange(kept, kept); } catch { /* حقل لا يدعم التحديد */ }
  }

  async function refreshPerms() {
    try {
      const r = await api('/me/permissions');
      state.perms = r.perms || [];
      state.group = r.group || null;
    } catch { state.perms = []; state.group = null; }
  }

  async function refreshShared() {
    const [stats, agents] = await Promise.all([api('/stats'), api('/agents')]);
    state.stats = stats;
    state.agents = agents.agents;
    renderNav();
  }

  /* ---- الرئيسية ---- */

  async function renderDashboard() {
    el.view.innerHTML = `<div class="page-head"><div><h1>لوحة المتابعة</h1></div></div>${skeleton(2)}`;
    await forScreen(refreshShared());

    const isAdmin = has('orders.view_all');
    const statTiles = () => {
      const s = state.stats;
      return `
        <div class="stat"><b class="num">${ar(s.active)}</b><span>طلبات نشطة</span></div>
        <div class="stat"><b class="num">${ar(s.delivered_today)}</b><span>سُلّمت اليوم</span></div>
        <div class="stat stat--accent"><b class="num">${money(s.cod_today)}</b><span>تحصيل اليوم (د.ك)</span></div>
        ${isAdmin
          ? `<div class="stat"><b class="num">${money(s.commission_today)}</b><span>عمولتنا اليوم (د.ك)</span></div>
             <div class="stat"><b class="num">${money(s.agent_earning_today)}</b><span>مستحقّ الكباتن اليوم (د.ك)</span></div>`
          : ''}
        ${isAdmin
          ? `<div class="stat"><b class="num">${ar(s.counts.new)}</b><span>بانتظار الإسناد</span></div>
             <div class="stat stat--dark"><b class="num">${ar(s.agents_online)}</b><span>مندوب متاح الآن</span></div>
             <a class="stat${s.agents_under_test > 0 ? ' stat--warn' : ''}" href="#/agents">
               <b class="num">${ar(s.agents_under_test)}</b><span>تحت التجربة</span></a>`
          : `<div class="stat stat--dark"><b class="num">${ar(s.pending_transfers_in)}</b><span>تحويلات بانتظار ردّك</span></div>`}`;
    };
    const noActive = () =>
      emptyState('لا توجد طلبات نشطة', isAdmin ? 'كل الطلبات مكتملة حاليًا.' : 'ستظهر هنا الطلبات المسندة إليك.');
    const inbox = (list) => (list.length ? `
      <div class="card">
        <div class="card__head">
          <h2>تحويلات بانتظار ردّك</h2>
          <a class="btn btn--ghost btn--sm" href="#/transfers">عرض الكل</a>
        </div>
        <div class="card__body">${list.slice(0, 3).map(transferCard).join('')}</div>
      </div>` : '');

    const [active, transfersIn] = await forScreen(Promise.all([
      api('/orders?scope=active&limit=8'),
      api('/transfers?box=inbox&status=pending'),
    ]));

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>أهلًا ${esc(state.me.name.split(' ')[0])}</h1>
          <p>${isAdmin ? 'ملخّص عمليات اليوم عبر كل المندوبين.' : 'هذه طلباتك النشطة وما يخصّك اليوم.'}</p>
        </div>
        ${has('orders.create') ? '<a class="btn btn--accent" href="#/new">+ طلب جديد</a>' : ''}
      </div>

      <div class="card ask">
        <div class="card__body">
          <form class="ask__bar" id="askForm">
            <input id="askText" autocomplete="off" enterkeyhint="search"
                   placeholder="اسأل موصول أو ألصق طلبًا…">
            <button type="button" class="btn btn--quiet ask__mic" id="askMic" hidden
                    aria-label="تكلّم بالسؤال" title="تكلّم بالسؤال">
              <!-- رسمة لا حرفًا: خطوط الموقع عربية ولا تحمل الرموز التعبيرية،
                   فالحرف يسقط إلى مربّع فارغ على أجهزة كثيرة. -->
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false">
                <path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"/>
                <path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                      d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>
              </svg>
            </button>
            <button type="submit" class="btn btn--primary">اسأل</button>
          </form>
          <div class="ask__chips" id="askChips"></div>
          <div id="askOut" aria-live="polite"></div>
        </div>
      </div>

      <div class="stat-grid" id="dashStats"></div>

      <div class="passthrough" id="dashTransfers"></div>

      <div class="card">
        <div class="card__head">
          <h2>${isAdmin ? 'أحدث الطلبات النشطة' : 'طلباتي النشطة'}</h2>
          <a class="btn btn--ghost btn--sm" href="#/orders">كل الطلبات</a>
        </div>
        <div class="card__body" id="dashActive"></div>
      </div>`;

    const paint = (orders, transfers) => {
      repaint(document.getElementById('dashStats'), statTiles());
      const box = document.getElementById('dashTransfers');
      if (repaint(box, inbox(transfers))) bindTransferActions(box);
      paintOrders(document.getElementById('dashActive'), orders, noActive());
    };
    paint(active.orders, transfersIn.transfers);
    bindAsk();

    const mine = screen;
    state.reload = async () => {
      await refreshShared();
      const [now, waiting] = await Promise.all([
        api('/orders?scope=active&limit=8'),
        api('/transfers?box=inbox&status=pending'),
      ]);
      if (mine !== screen) return false;
      paint(now.orders, waiting.transfers);
    };
  }

  /* ---- وكيل موصول على الصفحة الرئيسية ---- */

  /**
   * الوكيل **يقرأ ويقترح ولا يكتب**. الجواب يظهر فوق اللوحة، واللوحة تبقى
   * تحته: من لم يسأل شيئًا يرى ما كان يراه، ولا تُبدَّل شاشةٌ تعمل بمربّع
   * فارغ.
   */
  function bindAsk() {
    const form = document.getElementById('askForm');
    const box = document.getElementById('askText');
    const out = document.getElementById('askOut');
    const chips = document.getElementById('askChips');
    if (!form) return;

    const EXAMPLES = state.me.role === 'admin'
      ? ['كم سلّمنا هذا الأسبوع؟', 'مين متاح الآن؟', 'الطلبات بانتظار الإسناد',
         'كم العمولة؟', 'شنو شروط الكابتن؟']
      : ['طلباتي النشطة', 'كم سلّمت هذا الأسبوع؟', 'دورة الصرف', 'التحويلات'];
    chips.innerHTML = EXAMPLES.map((e) => `<button type="button" class="chip" data-ask="${esc(e)}">${esc(e)}</button>`).join('');
    chips.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ask]');
      if (!b) return;
      box.value = b.dataset.ask;
      form.requestSubmit();
    });

    function answerHTML(r) {
      const d = r.data || {};
      const body = [];

      /* السياسة تُعرض بمصدرها وبما إذا كان النظام يفرضها.
         «مفروض» يعني أن النظام يحرسه، و«غير مفروض» يعني أن حراسته على
         الموظّف — ولو خُلط الاثنان ترك الحراسة ظنًّا أنها مكفولة. */
      if (d.policy) {
        body.push(`<div class="ask__pol">
          ${d.policy.enforced
            ? '<span class="ask__pol-on">النظام يفرض هذا</span>'
            : `<span class="ask__pol-off">النظام لا يفرض هذا</span>
               <p>${esc(d.policy.why_not || '')}</p>`}
          <small>المصدر: ${esc(d.policy.source)}</small>
        </div>`);
      }
      if (d.audited) {
        body.push('<p class="ask__audit">سُجِّل اطّلاعك على أرقام هذا الكابتن في سجلّ حسابه.</p>');
      }
      if (d.rows) {
        body.push(`<dl class="ask__stats">${d.rows
          .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`);
      }
      if (d.orders?.length) body.push(`<div class="orders">${d.orders.map(orderCard).join('')}</div>`);
      if (d.agents?.length) {
        body.push(`<ul class="ask__agents">${d.agents.map((a) =>
          `<li><b>${esc(a.name)}</b><span>${esc(a.vehicle_label)} · ${esc(a.governorate)}</span></li>`).join('')}</ul>`);
      }
      if (d.parsed?.heard?.length) {
        body.push(`<ul class="ask__heard">${d.parsed.heard.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`);
      }
      /* الاقتراح سؤال يُضغط، لا قيمة طُبّقت — فيُعرض زرًّا بارزًا يسبق الأمثلة */
      if (d.suggest) {
        body.push(`<div class="ask__chips"><button type="button" class="chip chip--yes"
          data-ask="${esc(d.suggest)}">${esc(d.suggestLabel || d.suggest)}</button></div>`);
      }
      if (d.examples?.length) {
        body.push(`<div class="ask__chips">${d.examples
          .map((e) => `<button type="button" class="chip" data-ask="${esc(e)}">${esc(e)}</button>`).join('')}</div>`);
      }

      const acts = (r.actions || []).map((a) => `<a class="btn btn--sm ${a.primary ? 'btn--primary' : 'btn--ghost'}"
        href="${esc(a.href)}"${a.carry ? ` data-carry="${esc(a.carry)}"` : ''}>${esc(a.label)}</a>`).join('');

      /* السؤال يبقى فوق جوابه: بعد ضغط اقتراح أو رقاقة يتغيّر السؤال بلا أن
         يكتبه أحد، فلولا عرضُه لقرأ الموظّف جوابًا لا يعرف عمّ هو. */
      return `<div class="ask__answer${r.understood ? '' : ' is-unknown'}">
        <p class="ask__q">${esc(r.asked || '')}</p>
        <p class="ask__say">${esc(r.say)}</p>
        ${body.join('')}
        ${acts ? `<div class="ask__acts">${acts}</div>` : ''}
      </div>`;
    }

    async function run(text) {
      /* «…» في مكان الجواب تُقرأ جوابًا. الهيكل يقول «جارٍ» بلا كلمة */
      out.innerHTML = `<div class="ask__answer is-loading">
        <p class="ask__q">${esc(text)}</p><span class="ask__bar-skel"></span></div>`;
      try {
        const r = await api('/agent/ask', { method: 'POST', body: { text } });
        r.asked = text;
        out.innerHTML = answerHTML(r);
        /* صفّ رقائق واحد لا صفّان: رقائق الجواب أقرب إلى العين وأخصّ بالسياق */
        chips.hidden = !!out.querySelector('.ask__chips');
        /* «افتح النموذج مملوءًا» يحمل النصّ معه، فيُقرأ هناك ويُراجَع ويُنشأ
           بالمسار المعتاد — ولا يصير للإنشاء بابان. */
        const carry = out.querySelector('[data-carry]');
        if (carry) carry.addEventListener('click', () => { state.carryOrderText = carry.dataset.carry; });
        out.querySelectorAll('[data-ask]').forEach((b) =>
          b.addEventListener('click', () => { box.value = b.dataset.ask; form.requestSubmit(); }));
      } catch (err) {
        out.innerHTML = `<div class="ask__answer is-unknown"><p class="ask__say">${esc(err.message)}</p></div>`;
      }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = box.value.trim();
      if (text) run(text);
    });

    /* الصوت في المتصفّح نفسه — لا يغادر الجهاز، ولا مفتاح مدفوعًا */
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const mic = document.getElementById('askMic');
    if (!SR) return;
    mic.hidden = false;
    const rec = new SR();
    rec.lang = 'ar-KW';
    rec.interimResults = true;
    let live = false;
    rec.addEventListener('result', (e) => {
      let t = '';
      for (const r of e.results) t += r[0].transcript;
      box.value = t.trim();
    });
    rec.addEventListener('error', (e) => {
      live = false; mic.classList.remove('is-live');
      out.innerHTML = `<div class="ask__answer is-unknown"><p class="ask__say">${esc(
        e.error === 'not-allowed' ? 'المتصفّح منع الميكروفون — اسمح به أو اكتب سؤالك.'
        : e.error === 'no-speech' ? 'لم يصل كلام. حاول ثانيةً أو اكتب سؤالك.'
        : 'تعذّر التعرّف على الكلام. اكتب سؤالك.')}</p></div>`;
    });
    rec.addEventListener('end', () => {
      if (!live) return;
      live = false; mic.classList.remove('is-live');
      if (box.value.trim()) form.requestSubmit();
    });
    mic.addEventListener('click', () => {
      if (live) { live = false; rec.stop(); mic.classList.remove('is-live'); return; }
      box.value = ''; live = true; mic.classList.add('is-live');
      try { rec.start(); } catch { /* جارٍ أصلًا */ }
    });
  }

  /* ---- قائمة الطلبات ---- */

  async function renderOrders() {
    const f = state.ordersFilter;
    const isAdmin = has('orders.view_all');

    el.view.innerHTML = `
      <div class="page-head">
        <div><h1>الطلبات</h1><p>${isAdmin ? 'كل طلبات النظام مع إمكانية الإسناد والتحويل.' : 'الطلبات المسندة إليك.'}</p></div>
        ${isAdmin ? '<a class="btn btn--accent" href="#/new">+ طلب جديد</a>' : ''}
      </div>

      <search class="filters">
        <input id="fq" type="search" placeholder="ابحث برقم الطلب أو اسم العميل أو العنوان" value="${esc(f.q)}"
               enterkeyhint="search" autocapitalize="off" autocorrect="off" spellcheck="false">
        <select id="fgov">
          <option value="">كل المحافظات</option>
          ${state.meta.governorates.map((g) => `<option value="${esc(g)}"${f.governorate === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}
        </select>
        ${isAdmin ? `
        <select id="fagent">
          <option value="">كل المندوبين</option>
          ${state.agents.filter((a) => a.role === 'agent').map((a) =>
            `<option value="${a.id}"${String(f.agent_id) === String(a.id) ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}
        </select>` : ''}

      <div class="chips toolbar__chips" id="scopeChips">
        ${[
          ['active', 'نشطة'], ['done', 'منتهية'],
          ...(isAdmin ? [['unassigned', 'بانتظار الإسناد']] : []),
          ['', 'الكل'],
        ].map(([v, label]) =>
          `<button class="chip${f.scope === v ? ' is-on' : ''}" data-scope="${v}" type="button">${esc(label)}</button>`).join('')}
        </div>
      </search>

      <div id="ordersList">${skeleton(4)}</div>`;

    let turn = 0;
    const load = async (quiet = false) => {
      const mine = ++turn;
      const params = new URLSearchParams();
      if (f.scope) params.set('scope', f.scope);
      if (f.q) params.set('q', f.q);
      if (f.governorate) params.set('governorate', f.governorate);
      if (f.agent_id) params.set('agent_id', f.agent_id);
      const list = document.getElementById('ordersList');
      if (!list) return false;
      try {
        const { orders } = await api('/orders?' + params.toString());
        if (mine !== turn || !list.isConnected) return false;   // سبقه طلبٌ أحدث
        /* تصفيةٌ جديدة ليست خبرًا جدّ: لا يومض ما ظهر بها */
        if (!quiet) list.marks = null;
        paintOrders(list, orders, emptyState('لا توجد طلبات مطابقة', 'جرّب تغيير عوامل التصفية.'));
        return true;
      } catch (err) {
        /* تحديثٌ في الخلفيّة سقط: تبقى القائمة كما كانت لا رسالةُ خطأ مكانها */
        if (!quiet) { list.innerHTML = emptyState('تعذّر تحميل الطلبات', err.message); list.painted = list.marks = null; }
        return false;
      }
    };

    let timer;
    document.getElementById('fq').addEventListener('input', (e) => {
      f.q = e.target.value.trim();
      clearTimeout(timer);
      timer = setTimeout(load, 280);
    });
    document.getElementById('fgov').addEventListener('change', (e) => { f.governorate = e.target.value; load(); });
    const fagent = document.getElementById('fagent');
    if (fagent) fagent.addEventListener('change', (e) => { f.agent_id = e.target.value; load(); });

    document.getElementById('scopeChips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      f.scope = chip.dataset.scope;
      document.querySelectorAll('#scopeChips .chip').forEach((c) => c.classList.toggle('is-on', c === chip));
      load();
    });

    state.reload = async () => { await refreshShared(); return load(true); };
    await load();
  }

  /* ---- تفاصيل الطلب ---- */

  const EVENT_LABELS = {
    created: 'أُنشئ الطلب',
    assigned: 'إسناد لمندوب',
    status: 'تغيير الحالة',
    transfer_requested: 'طلب تحويل',
    transfer_accepted: 'قبول التحويل',
    transfer_rejected: 'رفض التحويل',
    transfer_cancelled: 'سحب التحويل',
    cancel_request: 'الزبون طلب الإلغاء',
    customer_voice: 'رسالة صوتية من الزبون',
    priced: 'تسعير الطلب',
  };

  function eventRow(ev) {
    /* سهم الانتقال: «←» ليس في مجموعة الخط المجتزأة فيسقط على خط النظام
       ويظهر بوزن مخالف لما حوله. «›» موجود في الخط، والمرآة الثنائية الاتجاه
       تقلبه في سياق عربي إلى يسار — فيشير من الحالة السابقة إلى التالية كما
       يقرأ العربي. (فُحص في المتصفّح: «‹» ينقلب إلى يمين، وهو عكس المقصود.) */
    const ARROW = '\u203A';
    const isTransfer = ev.type.startsWith('transfer');
    const bad = ev.type === 'transfer_rejected' || (ev.type === 'status' && ['failed', 'cancelled'].includes(ev.to_value));
    let detail = '';
    if (ev.type === 'status') {
      detail = `${esc(state.meta.statuses[ev.from_value] || ev.from_value || '—')} ${ARROW} ${esc(state.meta.statuses[ev.to_value] || ev.to_value)}`;
    } else if (ev.from_value || ev.to_value) {
      detail = `${esc(ev.from_value || '—')} ${ARROW} ${esc(ev.to_value || '—')}`;
    }
    return `
      <li class="tl${isTransfer ? ' tl--transfer' : ''}${bad ? ' tl--bad' : ''}">
        <span class="tl__dot"></span>
        <b>${esc(EVENT_LABELS[ev.type] || ev.type)}</b>
        ${detail ? `<em>${detail}</em>` : ''}
        ${ev.note ? `<em>«${esc(ev.note)}»</em>` : ''}
        <span>${esc(fmtDate(ev.created_at))}${ev.actor_name ? ' — ' + esc(ev.actor_name) : ''}</span>
      </li>`;
  }

  /* **`quiet`: تحديثٌ تحت يد من يقرأ.** بلا هيكلٍ رماديّ ولا قفزةٍ لأعلى، ولا
     يُرسم شيءٌ إن لم يتغيّر، ولا وهو يكتب أو يضغط. يردّ `false` إن أجّل. */
  async function renderOrderDetail(orderId, quiet = false) {
    if (!quiet) el.view.innerHTML = skeleton(2);
    const { order } = await forScreen(api('/orders/' + encodeURIComponent(orderId)));
    /* موقعُ الكابتن يتبدّل وهو يسير: لوحتُه وحدها تُرسم له */
    const mark = JSON.stringify({ ...order, driver_location: undefined });
    const was = el.view.shown;
    if (quiet) {
      repaint(document.getElementById('driverBox'), driverLocationBlock(order));
      const stamp = el.view.querySelector('.page-head time');
      if (stamp) stamp.textContent = `آخر تحديث ${relTime(order.updated_at)}`;
      if (was?.mark === mark) return true;
      if (busyHere()) return false;
    }
    const isAdmin = has('orders.view_all');
    const mine = order.agent_id === state.me.id;
    const pending = order.pending_transfer;

    const canAct = (isAdmin || mine) && order.allowed_next.length > 0;
    const canTransfer = (isAdmin || mine)
      && state.meta.active_statuses.includes(order.status)
      && order.agent_id && !pending;
    const unassigned = has('orders.assign') && !order.agent_id
      && !state.meta.final_statuses.includes(order.status);

    /* ما يبقى عبر التحديث الهادئ: موضعُ القراءة، والتركيز، والتسجيلُ المشغَّل،
       وقائمةُ المقترحين كي لا يتبدّل اسمٌ تحت الإصبع */
    const near = `${order.pickup_lat}|${order.pickup_lng}|${order.vehicle}|${order.governorate}`;
    const kept = quiet && {
      y: window.scrollY,
      held: el.view.contains(document.activeElement) && ['status', 'open', 'transfer']
        .map((k) => document.activeElement.dataset[k] && `[data-${k}="${document.activeElement.dataset[k]}"]`)
        .find(Boolean),
      players: [...el.view.querySelectorAll('audio')],
      suggest: was?.near === near && el.view.querySelector('#suggest'),
    };
    el.view.shown = { mark, near, status: order.status, agent: order.agent_id };

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>الطلب <span class="num">${esc(order.code)}</span></h1>
          <p>${statusBadge(order.status)}
             ${order.priority === 'urgent' ? '<span class="badge badge--urgent">عاجل</span>' : ''}
             ${order.source === 'public_ai' ? '<span class="badge badge--public">من الموقع — أكّد هاتفيًا قبل الإسناد</span>' : ''}
             <time class="muted" datetime="${esc(order.updated_at || '')}">آخر تحديث ${esc(relTime(order.updated_at))}</time></p>
        </div>
        <a class="btn btn--ghost btn--sm" href="#/orders">رجوع للقائمة</a>
      </div>

      ${pending ? `
        <div class="transfer-note">
          <b>طلب تحويل معلّق</b>
          <p>من <b>${esc(pending.from_name)}</b> إلى <b>${esc(pending.to_name)}</b> — «${esc(pending.reason)}»</p>
          <div class="btn-row">
            ${(isAdmin || pending.to_agent_id === state.me.id) ? `
              <button class="btn btn--primary btn--sm" data-transfer="accept" data-id="${pending.id}">قبول التحويل</button>
              <button class="btn btn--danger btn--sm" data-transfer="reject" data-id="${pending.id}">رفض</button>` : ''}
            ${(isAdmin || pending.from_agent_id === state.me.id) ? `
              <button class="btn btn--quiet btn--sm" data-transfer="cancel" data-id="${pending.id}">سحب الطلب</button>` : ''}
          </div>
        </div>` : ''}

      <div class="passthrough" id="driverBox"></div>

      <div class="detail">
        <div>
          <div class="card">
            <div class="card__head"><h2>بيانات الشحنة</h2></div>
            <div class="card__body">
              <dl class="kv">
                <dt>العميل</dt><dd>${esc(order.customer_name)}</dd>
                <dt>الهاتف</dt><dd><a href="tel:${esc(order.customer_phone)}" dir="ltr">${esc(order.customer_phone)}</a></dd>
                <dt>الاستلام</dt><dd>${esc(order.pickup_address)}${onMap(order.pickup_lat, order.pickup_lng)}</dd>
                <dt>التسليم</dt><dd>${esc(order.dropoff_address)}${onMap(order.dropoff_lat, order.dropoff_lng)}</dd>
                <dt>المحافظة</dt><dd>${esc(order.governorate)}</dd>
                <dt>المركبة</dt><dd>${esc(vehicleName(order.vehicle))}</dd>
                ${order.cancel_requested_at && !state.meta.final_statuses.includes(order.status)
                  ? `<dt>طلب إلغاء</dt><dd><strong>الزبون طلب الإلغاء · ${esc(fmtDate(order.cancel_requested_at))}</strong></dd>` : ''}
                ${order.pay_method ? `<dt>الدفع</dt><dd>${esc(state.meta.pays[order.pay_method])}</dd>` : ''}
                <dt>التحصيل</dt><dd class="num">${money(order.cod_amount)} د.ك</dd>
                <dt>رسوم التوصيل</dt><dd class="num">${money(order.delivery_fee)} د.ك</dd>
                ${isAdmin ? `
                  <dt>عمولة موصول</dt>
                  <dd class="num">${money(order.commission_amount)} د.ك
                    <small class="muted">${order.commission_type === 'percent'
                      ? `(${ar(order.commission_rate)}٪)` : '(مبلغ ثابت)'}</small></dd>` : ''}
                <dt>مستحقّ الكابتن</dt><dd class="num">${money(order.agent_earning)} د.ك</dd>
                <dt>المندوب</dt><dd>${order.agent_name ? esc(order.agent_name) : 'غير مُسند'}</dd>
                ${order.notes ? `<dt>ملاحظات</dt><dd>${esc(order.notes)}</dd>` : ''}
                ${order.failure_reason ? `<dt>سبب التعذّر</dt><dd>${esc(order.failure_reason)}</dd>` : ''}
                <dt>أُنشئ</dt><dd>${esc(fmtDate(order.created_at))}</dd>
                ${order.delivered_at ? `<dt>سُلّم</dt><dd>${esc(fmtDate(order.delivered_at))}</dd>` : ''}
              </dl>
            </div>
          </div>

          ${isAdmin && order.customer_voice ? `
          <div class="card">
            <div class="card__head"><h2>رسالة الزبون الصوتية</h2></div>
            <div class="card__body">
              <p class="muted">سجّلها مع طلبه — اسمعها قبل الاتصال.</p>
              <ul class="voice-list">
                <li>
                  <audio controls preload="none" src="/api/orders/${Number(order.id)}/customer-voice"></audio>
                  <span class="muted">${esc(count(Math.round(order.customer_voice.seconds), 'second'))}</span>
                </li>
              </ul>
            </div>
          </div>` : ''}

          ${order.transcript ? `
          <div class="card">
            <div class="card__head"><h2>كلام الزبون كما قاله</h2></div>
            <div class="card__body">
              <!-- الحقول أعلاه ما فهمه الوكيل، وهذا ما قيل. بينهما ما لا
                   حقل له: موعدٌ، رقم منزل، تنبيهٌ على الشحنة. يُقرأ قبل
                   المكالمة لا بعدها، فلا يُسأل الزبون عمّا قاله. -->
              <p class="muted">اقرأه قبل الاتصال — فيه ما لا حقل له في الأعلى.</p>
              <ul class="said">
                ${order.transcript.split('\n').filter(Boolean)
                  .map((line) => `<li><bdi>${esc(line)}</bdi></li>`).join('')}
              </ul>
            </div>
          </div>` : ''}

          ${unassigned ? `
          <div class="card">
            <div class="card__head"><h2>كباتن مقترحون</h2></div>
            <div class="card__body"><div class="near" id="suggest"></div></div>
          </div>` : ''}

          ${(canAct || canTransfer || isAdmin) ? `
          <div class="card">
            <div class="card__head"><h2>الإجراءات</h2></div>
            <div class="card__body">
              <div class="btn-row">
                ${order.allowed_next.map((s) =>
                  `<button class="btn ${['delivered'].includes(s) ? 'btn--primary' : ['failed', 'cancelled'].includes(s) ? 'btn--danger' : 'btn--ghost'} btn--sm"
                           data-status="${esc(s)}">${esc(state.meta.statuses[s])}</button>`).join('')}
                ${canTransfer ? '<button class="btn btn--accent btn--sm" data-open="transfer">تحويل لزميل</button>' : ''}
                ${has('orders.assign') ? '<button class="btn btn--quiet btn--sm" data-open="assign">إسناد لمندوب</button>' : ''}
                ${has('orders.create') && order.delivery_fee === 0 && ['new', 'assigned'].includes(order.status)
                  ? '<button class="btn btn--primary btn--sm" data-open="pricing">تسعير الطلب</button>' : ''}
                ${has('links.manage') && order.agent_id && !state.meta.final_statuses.includes(order.status)
                  ? '<button class="btn btn--ghost btn--sm" data-open="link">رابط للكابتن</button>' : ''}
                ${has('mail.view') ? '<button class="btn btn--quiet btn--sm" data-open="report">إرسال التقرير بريدًا</button>' : ''}
              </div>
              ${!canAct && !canTransfer && !isAdmin ? '<p style="margin:.6rem 0 0;color:var(--ink-soft)">لا توجد إجراءات متاحة على هذا الطلب.</p>' : ''}
            </div>
          </div>` : ''}

          ${isAdmin && order.voice_notes && order.voice_notes.length ? `
          <div class="card">
            <div class="card__head"><h2>ملاحظات صوتية من الكابتن</h2></div>
            <div class="card__body">
              <ul class="voice-list">
                ${order.voice_notes.map((v) => `
                  <li>
                    <audio controls preload="none" src="/api/voice/${v.id}"></audio>
                    <span class="muted">${esc(count(Math.round(v.seconds), 'second'))} — ${esc(relTime(v.created_at))}</span>
                  </li>`).join('')}
              </ul>
            </div>
          </div>` : ''}
        </div>

        <div class="card">
          <div class="card__head"><h2>سجل الطلب</h2></div>
          <div class="card__body">
            <ul class="timeline">${order.events.map(eventRow).join('')}</ul>
          </div>
        </div>
      </div>`;

    repaint(document.getElementById('driverBox'), driverLocationBlock(order));
    bindTransferActions(el.view);

    el.view.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => promptStatus(order, btn.dataset.status));
    });
    const tBtn = el.view.querySelector('[data-open="transfer"]');
    if (tBtn) tBtn.addEventListener('click', () => promptTransfer(order));
    const aBtn = el.view.querySelector('[data-open="assign"]');
    if (aBtn) aBtn.addEventListener('click', () => promptAssign(order));
    const lBtn = el.view.querySelector('[data-open="link"]');
    if (lBtn) lBtn.addEventListener('click', () => promptLink(order));
    const rBtn = el.view.querySelector('[data-open="report"]');
    if (rBtn) rBtn.addEventListener('click', () => sendReport(order));
    const pBtn = el.view.querySelector('[data-open="pricing"]');
    if (pBtn) pBtn.addEventListener('click', () => promptPricing(order));

    let suggest = el.view.querySelector('#suggest');
    if (suggest && kept?.suggest) { suggest.replaceWith(kept.suggest); suggest = null; }
    if (suggest) fillNearest(suggest, order, {
      action: 'إسناد',
      onPick: async (agentId) => {
        const buttons = suggest.querySelectorAll('.near__go');
        buttons.forEach((b) => { b.disabled = true; });          // ضغطةٌ واحدة تُسنِد مرّة
        try {
          await api(`/orders/${order.id}/assign`, { method: 'POST', body: { agent_id: agentId } });
          toast('تم إسناد الطلب', 'ok');
          await refreshShared();
          await router();
        } catch (err) {
          toast(err.message, 'error');
          buttons.forEach((b) => { b.disabled = false; });
        }
      },
      onPinned: () => router(),
    });

    state.reload = async () => {
      await refreshShared();
      return renderOrderDetail(orderId, true);
    };
    if (!quiet) return true;

    /* نقلُ المشغّل نفسه لا رسمُ غيره: ما يُسمع لا ينقطع */
    for (const old of kept.players) {
      el.view.querySelector(`audio[src="${old.getAttribute('src')}"]`)?.replaceWith(old);
    }
    window.scrollTo({ top: kept.y, behavior: 'instant' });
    if (kept.held) el.view.querySelector(kept.held)?.focus({ preventScroll: true });
    if (was && (was.status !== order.status || was.agent !== order.agent_id)) {
      el.view.querySelector('.page-head').classList.add('is-fresh');
      toast(`${order.code}: ${state.meta.statuses[order.status]}${order.agent_name ? ` — ${order.agent_name}` : ''}`, 'ok');
    }
    return true;
  }

  /* طلبات البوّابة تصل برسوم صفر — الزبون لا يسعّر. التسعير هنا يُعيد أخذ
     لقطة العمولة، والخادم يمنعه بعد قبول الكابتن. */
  function promptPricing(order) {
    openModal('تسعير الطلب', `
      <form id="pricingForm">
        <label class="field">
          <span>رسوم التوصيل (د.ك)</span>
          <input name="delivery_fee" type="text" inputmode="decimal" data-money required placeholder="2.500" dir="ltr">
        </label>
        <label class="field">
          <span>المبلغ المطلوب تحصيله (د.ك)</span>
          <input name="cod_amount" type="text" inputmode="decimal" data-money value="${order.cod_amount || ''}" placeholder="0" dir="ltr">
        </label>
        <p class="form-msg" id="pricingMsg"></p>
        <button class="btn btn--primary btn--block" type="submit">حفظ التسعير</button>
      </form>`, (body) => {
      body.querySelector('#pricingForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = body.querySelector('#pricingMsg');
        await submit(e.target, msg, async () => {
          await api(`/orders/${order.id}/pricing`, {
            method: 'PATCH',
            body: {
              delivery_fee: e.target.delivery_fee.value.trim(),
              ...(e.target.cod_amount.value.trim() !== '' ? { cod_amount: e.target.cod_amount.value.trim() } : {}),
            },
          });
          closeModal();
          toast('حُفظ التسعير وأُخذت لقطة العمولة', 'ok');
          await router();
        });
      });
    });
  }

  /* --------------------- رابط المهمّة للكابتن --------------------- */

  /** يعرض روابط الطلب، ويولّد رابطًا جديدًا جاهزًا للإرسال على واتساب */
  async function promptLink(order) {
    openModal('رابط المهمّة للكابتن', skeleton(2));

    async function paint() {
      let data;
      try {
        data = await api(`/orders/${order.id}/links`);
      } catch (err) {
        el.modalBody.innerHTML = `<p class="form-msg is-error">${esc(err.message)}</p>`;
        return;
      }
      const active = data.links.find((l) => l.active);

      el.modalBody.innerHTML = `
        <p class="hint">
          رابط واحد لهذه المهمّة يفتحه الكابتن بلا تسجيل دخول: يوافق على مشاركة
          موقعه، ويرسل ملاحظة صوتية، ويبلّغ النتيجة. إنشاء رابط جديد يُلغي السابق.
        </p>

        ${active ? `
          <label class="field">
            <span>الرابط — انسخه وأرسله على واتساب</span>
            <input id="lkUrl" dir="ltr" readonly value="${esc(active.url)}">
          </label>
          <div class="btn-row">
            <button class="btn btn--primary" id="lkCopy" type="button">نسخ الرابط</button>
            <a class="btn btn--accent" id="lkWa" target="_blank" rel="noopener"
               href="https://wa.me/?text=${encodeURIComponent(active.url)}">إرسال على واتساب</a>
            <button class="btn btn--danger btn--sm" id="lkRevoke" type="button">إلغاء الرابط</button>
          </div>
          <p class="lk-meta muted">
            ينتهي ${esc(AR.dateTime(active.expires_at))} ·
            ${active.opened_at ? `فُتح ${esc(relTime(active.opened_at))}` : 'لم يُفتح بعد'}
          </p>`
        : `<button class="btn btn--primary btn--block" id="lkNew" type="button">إنشاء رابط للكابتن</button>`}

        ${data.links.length > 1 || (data.links.length && !active) ? `
          <h4 class="approval__h">روابط سابقة</h4>
          <ol class="approval__log">
            ${data.links.filter((l) => !l.active).map((l) => `
              <li>
                <span class="muted">أُنشئ ${esc(relTime(l.created_at))}</span>
                ${l.opened_at ? `<span class="muted"> · فُتح</span>` : '<span class="muted"> · لم يُفتح</span>'}
                ${l.revoked_at ? '<span class="muted"> · ملغى</span>' : '<span class="muted"> · منتهٍ</span>'}
              </li>`).join('')}
          </ol>` : ''}`;

      const nBtn = document.getElementById('lkNew');
      if (nBtn) nBtn.addEventListener('click', async () => {
        nBtn.disabled = true;
        try {
          await api(`/orders/${order.id}/link`, { method: 'POST' });
          toast('أُنشئ الرابط', 'ok');
          await paint();
        } catch (err) { toast(err.message, 'error'); nBtn.disabled = false; }
      });

      const cBtn = document.getElementById('lkCopy');
      if (cBtn) cBtn.addEventListener('click', async () => {
        const input = document.getElementById('lkUrl');
        try {
          await navigator.clipboard.writeText(input.value);
          toast('نُسخ الرابط', 'ok');
        } catch {
          input.select();
          toast('اضغط نسخ من لوحة المفاتيح', '');
        }
      });

      const rvBtn = document.getElementById('lkRevoke');
      if (rvBtn) rvBtn.addEventListener('click', async () => {
        if (!confirm('سيتوقّف الرابط عن العمل فورًا. متأكّد؟')) return;
        try {
          await api(`/links/${active.id}`, { method: 'DELETE' });
          toast('أُلغي الرابط', 'ok');
          await paint();
        } catch (err) { toast(err.message, 'error'); }
      });
    }

    await paint();
  }

  /** يرسل تقرير المهمّة بريدًا يدويًا */
  async function sendReport(order) {
    try {
      const r = await api(`/orders/${order.id}/report`, { method: 'POST', body: {} });
      if (r.mail.status === 'sent') toast('أُرسل التقرير بريدًا', 'ok');
      else if (!r.configured) toast('لم يُضبط بريد الخادم — التقرير محفوظ في الصندوق', '');
      else toast('تعذّر الإرسال — التقرير محفوظ في الصندوق', 'error');
    } catch (err) { toast(err.message, 'error'); }
  }

/** موقع المندوب المسند — يوضّح سبب عدم التوفّر بدل تركه فارغًا */
  function driverLocationBlock(order) {
    const d = order.driver_location;
    if (!d || !order.agent_id) return '';
    if (!d.available) {
      const why = {
        no_consent: 'لم يمنح المندوب موافقته على مشاركة الموقع.',
        sharing_off: 'أوقف المندوب مشاركة الموقع مؤقتًا.',
        no_data: 'لم تصل أي قراءة موقع بعد.',
        stale: 'آخر قراءة موقع قديمة.',
      }[d.reason] || 'موقع المندوب غير متاح.';
      return `<div class="transfer-note transfer-note--off">
                <b>موقع المندوب غير متاح</b>
                <p style="margin-bottom:0">${esc(why)}</p>
              </div>`;
    }
    return `
      <div class="transfer-note transfer-note--live">
        <b>موقع المندوب الآن</b>
        <p>${esc(d.agent_name)} — آخر تحديث ${esc(relTime(d.recorded_at))}${
          d.accuracy ? ` (دقة ~${ar(Math.round(d.accuracy))} م)` : ''}</p>
        <div class="btn-row">
          <a class="btn btn--ghost btn--sm" target="_blank" rel="noopener"
             href="https://www.google.com/maps?q=${d.lat},${d.lng}">افتح في الخرائط</a>
        </div>
      </div>`;
  }

  function promptStatus(order, status) {
    const needsNote = status === 'failed';
    openModal(`تغيير الحالة إلى «${state.meta.statuses[status]}»`, `
      <form id="statusForm">
        <label class="field">
          <span>ملاحظة${needsNote ? ' (مطلوبة)' : ' (اختيارية)'}</span>
          <textarea name="note" placeholder="${needsNote ? 'اكتب سبب تعذّر التسليم' : 'أي تفاصيل تودّ تسجيلها'}"${needsNote ? ' required' : ''}></textarea>
        </label>
        <p class="form-msg" id="statusMsg"></p>
        <button class="btn btn--primary btn--block" type="submit">تأكيد</button>
      </form>`, (body) => {
      body.querySelector('#statusForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const note = e.target.note.value.trim();
        const msg = body.querySelector('#statusMsg');
        if (needsNote && !note) { msg.textContent = 'السبب مطلوب'; msg.className = 'form-msg is-bad'; return; }
        await submit(e.target, msg, async () => {
          await api(`/orders/${order.id}/status`, { method: 'PATCH', body: { status, note } });
          closeModal();
          toast('تم تحديث حالة الطلب', 'ok');
          await refreshShared();
          await router();
        });
      });
    });
  }

  function promptTransfer(order) {
    const others = assignableAgents(order.agent_id);
    openModal('تحويل الطلب إلى زميل', `
      <p style="color:var(--ink-soft);font-size:.88rem">
        لن ينتقل الطلب حتى يقبله الزميل. يمكنك سحب الطلب قبل ردّه.
      </p>
      <form id="transferForm">
        <label class="field">
          <span>المندوب المستلِم</span>
          <select name="to_agent_id" required>
            <option value="">اختر مندوبًا…</option>
            ${others.map((a) => `<option value="${a.id}">${esc(a.name)}${probationTag(a)} — ${esc(state.meta.availability[a.availability])} (${AR.describe(a.active_orders, 'order', 'active')})</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>سبب التحويل</span>
          <textarea name="reason" required placeholder="مثال: العنوان أقرب لمنطقتك، أو عندي طلب عاجل آخر"></textarea>
        </label>
        <p class="form-msg" id="transferMsg"></p>
        <button class="btn btn--accent btn--block" type="submit">إرسال طلب التحويل</button>
      </form>`, (body) => {
      body.querySelector('#transferForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = body.querySelector('#transferMsg');
        await submit(e.target, msg, async () => {
          await api(`/orders/${order.id}/transfer`, {
            method: 'POST',
            body: {
              to_agent_id: Number(e.target.to_agent_id.value),
              reason: e.target.reason.value.trim(),
            },
          });
          closeModal();
          toast('أُرسل طلب التحويل، بانتظار ردّ الزميل', 'ok');
          await refreshShared();
          await router();
        });
      });
    });
  }

  /* أسباب استبعاد الكابتن من الاقتراح، بنصّ يقرأه المدير */
  const NEAR_REASON = {
    no_consent: 'لم يوافق على مشاركة موقعه',
    sharing_off: 'أوقف المشاركة',
    no_data: 'لا توجد نقطة',
    stale: 'آخر نقطة قديمة',
    vehicle: 'مركبته لا تناسب',
    unavailable: 'غير متفرّغ',
    not_eligible: 'حسابه لا يستقبل طلبات',
    same_agent: 'الطلب لديه أصلًا',
  };

  /**
   * «من يأخذ هذا الطلب؟» — من يُعرف موقعه بالأقرب، ثمّ من يصلح ولا يُعرف
   * موقعه (المتاحون، ومحافظةُ الاستلام قبل غيرها)، فلا تخلو القائمة ما دام
   * كابتنٌ يصلح.
   * تُرسم على صفحة الطلب («إسناد» بضغطة) وفي نافذة الإسناد («اختيار» يملأ
   * القائمة أسفلها). `onPick` لما يفعله الزرّ، و`onPinned` بعد حفظ موقع الزبون.
   */
  async function fillNearest(box, order, { action, onPick, onPinned }) {
    box.innerHTML = '<p class="near__hint">جارٍ ترتيب الكباتن…</p>';
    let data;
    try {
      data = await api(`/orders/${order.id}/nearest`);
    } catch (err) {
      box.innerHTML = `<p class="form-msg is-bad">${esc(err.message)}</p>`;
      return;
    }

    const near = data.candidates;
    const rest = data.others.slice(0, Math.max(0, 5 - near.length));
    const row = (c, about) => `
      <li class="near__item">
        <b>${esc(c.agent_name)}</b>
        <button type="button" class="btn btn--primary btn--sm near__go" data-agent="${Number(c.agent_id)}">${action}</button>
        <span class="near__meta">${about} · ${AR.describe(c.active_orders, 'order', 'active')}</span>
      </li>`;
    const list = (title, rows) => (rows.length
      ? `<p class="near__hint">${title}</p><ul class="near__list">${rows.join('')}</ul>` : '');
    const seen = (m) => (m < 1 ? 'موقعه الآن' : `موقعه قبل ${AR.number(Math.round(m))} د`);

    const found = list('بالأقرب إلى موقع الزبون — مسافة مستقيمة لا مسافة سياقة:',
      near.map((c) => row(c, `<span class="near__km">${AR.number(c.straight_km, 1)} كم</span> · ${seen(c.age_minutes)}`)))
      /* بلا موقعٍ للزبون لا يُقال عنهم «بلا موقع»: قد يكون الكابتن يشاركه */
      + list(near.length ? 'وهؤلاء بلا موقعٍ حيّ:'
        : `${data.pickup ? 'لا يُعرف موقع أحدٍ منهم الآن — ' : ''}المتاحون أوّلًا، ومحافظةُ الاستلام قبل غيرها:`,
        rest.map((c) => row(c, `${esc(c.governorate || 'بلا منطقة')}${c.availability === 'available' ? ''
          : ` · <span class="near__off">${esc(state.meta.availability[c.availability] || c.availability)}</span>`}`)));

    const out = data.skipped.filter((c) => ['vehicle', 'not_eligible'].includes(c.reason));
    const why = out.slice(0, 4)
      .map((c) => `${esc(c.agent_name)}: ${esc(NEAR_REASON[c.reason] || c.reason_text || '')}`).join(' · ');
    const body = found
      ? `${found}${out.length ? `<p class="near__skipped">استُبعد ${AR.describe(out.length, 'agent')}</p>` : ''}`
      : `<p class="near__hint">لا كابتن يصلح لهذا الطلب الآن.</p>
         ${why ? `<p class="near__skipped">${why}</p>` : ''}`;

    const pin = order.pickup_lat != null || !has('orders.create') ? '' : `
      <p class="near__hint">لا موقع للزبون على الطلب. ألصقه (رابط خرائط أو إحداثيتين) ليُرتَّبوا بالمسافة:</p>
      <div class="near__pin">
        <input type="text" class="near__input" aria-label="موقع الزبون" placeholder="29.3759, 47.9774 أو رابط خرائط"
           autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
        <button type="button" class="btn btn--quiet btn--sm near__save">احفظ الموقع</button>
      </div>
      <p class="form-msg near__msg" role="status"></p>`;

    box.innerHTML = body + pin;

    box.querySelectorAll('.near__go').forEach((btn) => {
      btn.addEventListener('click', () => onPick(Number(btn.dataset.agent), btn));
    });
    const save = box.querySelector('.near__save');
    if (save) save.addEventListener('click', async () => {
      const msg = box.querySelector('.near__msg');
      const value = box.querySelector('.near__input').value.trim();
      if (!value) return;
      msg.textContent = 'جارٍ الحفظ…'; msg.className = 'form-msg near__msg';
      try {
        const res = await api(`/orders/${order.id}/pickup-pin`, { method: 'PUT', body: { pin: value } });
        await onPinned(res.order);
      } catch (err) {
        msg.textContent = err.message; msg.className = 'form-msg near__msg is-bad';
      }
    });
  }

  function promptAssign(order) {
    const options = assignableAgents(order.agent_id);
    openModal('إسناد الطلب لمندوب', `
      <div class="near" id="nearBox"></div>
      <form id="assignForm">
        <label class="field">
          <span>المندوب</span>
          <select name="agent_id" required>
            <option value="">اختر مندوبًا…</option>
            ${options.map((a) => `<option value="${a.id}">${esc(a.name)}${probationTag(a)} — ${esc(a.governorate || 'بلا منطقة')} (${AR.describe(a.active_orders, 'order', 'active')})</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>ملاحظة (اختيارية)</span>
          <textarea name="note" placeholder="سبب الإسناد أو إعادة التوزيع"></textarea>
        </label>
        <p class="form-msg" id="assignMsg"></p>
        <button class="btn btn--primary btn--block" type="submit">إسناد</button>
      </form>`, (body) => {
      const box = body.querySelector('#nearBox');
      const select = body.querySelector('[name="agent_id"]');
      const picking = {
        action: 'اختيار',
        onPick: (agentId, btn) => {
          select.value = String(agentId);
          box.querySelectorAll('.near__item').forEach((li) => li.classList.toggle('is-picked', li.contains(btn)));
        },
        onPinned: (fresh) => fillNearest(box, fresh, picking),
      };
      fillNearest(box, order, picking);
      body.querySelector('#assignForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = body.querySelector('#assignMsg');
        await submit(e.target, msg, async () => {
          await api(`/orders/${order.id}/assign`, {
            method: 'POST',
            body: { agent_id: Number(e.target.agent_id.value), note: e.target.note.value.trim() },
          });
          closeModal();
          toast('تم إسناد الطلب', 'ok');
          await refreshShared();
          await router();
        });
      });
    });
  }

  /* ---- التحويلات ---- */

  function transferCard(t) {
    const isIncoming = t.to_agent_id === state.me.id;
    const canRespond = t.status === 'pending' && (isIncoming || has('orders.view_all'));
    const canCancel = t.status === 'pending' && (t.from_agent_id === state.me.id || has('orders.view_all'));
    return `
      <div class="order" style="cursor:default">
        <div class="order__top">
          <a class="order__code num" href="#/orders/${t.order_id}">${esc(t.code)}</a>
          <span class="badge badge--${t.status === 'pending' ? 'pending' : t.status === 'accepted' ? 'delivered' : t.status === 'rejected' ? 'rejected' : 'offline'}">
            ${esc({ pending: 'بانتظار الردّ', accepted: 'مقبول', rejected: 'مرفوض', cancelled: 'مسحوب' }[t.status])}
          </span>
          ${t.priority === 'urgent' ? '<span class="badge badge--urgent">عاجل</span>' : ''}
        </div>
        <div class="order__customer">${esc(t.customer_name)}</div>
        <div class="order__route">
          ${isIncoming ? 'من' : 'إلى'} <b>${esc(isIncoming ? t.from_name : t.to_name)}</b>
          — «${esc(t.reason)}»
        </div>
        <div class="order__meta">
          <span>${esc(t.dropoff_address)}</span>
          <span>${esc(t.governorate)}</span>
          ${t.cod_amount > 0 ? `<span>تحصيل <b class="num">${money(t.cod_amount)}</b> د.ك</span>` : ''}
          <span>${esc(relTime(t.created_at))}</span>
        </div>
        ${t.response_note ? `<div class="order__route">الردّ: «${esc(t.response_note)}»</div>` : ''}
        ${(canRespond || canCancel) ? `
          <div class="btn-row" style="margin-top:.7rem">
            ${canRespond && isIncoming || (canRespond && has('orders.view_all')) ? `
              <button class="btn btn--primary btn--sm" data-transfer="accept" data-id="${t.id}">قبول</button>
              <button class="btn btn--danger btn--sm" data-transfer="reject" data-id="${t.id}">رفض</button>` : ''}
            ${canCancel ? `<button class="btn btn--quiet btn--sm" data-transfer="cancel" data-id="${t.id}">سحب</button>` : ''}
          </div>` : ''}
      </div>`;
  }

  async function renderTransfers() {
    el.view.innerHTML = `<div class="page-head"><div><h1>التحويلات</h1></div></div>${skeleton(3)}`;
    const [inbox, outbox] = await forScreen(Promise.all([
      api('/transfers?box=inbox'),
      api('/transfers?box=outbox'),
    ]));

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>التحويلات</h1>
          <p>الطلبات التي يريد زملاؤك تحويلها إليك، والطلبات التي حوّلتها أنت.</p>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2>محوّلة إليّ</h2></div>
        <div class="card__body">
          ${inbox.transfers.length
            ? `<div class="orders">${inbox.transfers.map(transferCard).join('')}</div>`
            : emptyState('لا توجد تحويلات واردة', 'ستظهر هنا الطلبات التي يحوّلها الزملاء إليك.')}
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2>حوّلتها أنا</h2></div>
        <div class="card__body">
          ${outbox.transfers.length
            ? `<div class="orders">${outbox.transfers.map(transferCard).join('')}</div>`
            : emptyState('لم تحوّل أي طلب بعد', 'افتح أي طلب مُسند إليك واضغط «تحويل لزميل».')}
        </div>
      </div>`;

    bindTransferActions(el.view);
  }

  function bindTransferActions(root) {
    root.querySelectorAll('[data-transfer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.transfer;
        const id = btn.dataset.id;
        const labels = { accept: 'قبول التحويل', reject: 'رفض التحويل', cancel: 'سحب طلب التحويل' };
        openModal(labels[action], `
          <form id="respForm">
            <label class="field">
              <span>ملاحظة (اختيارية)</span>
              <textarea name="note" placeholder="${action === 'reject' ? 'سبب الرفض' : 'أي ملاحظة للزميل'}"></textarea>
            </label>
            <p class="form-msg" id="respMsg"></p>
            <button class="btn ${action === 'accept' ? 'btn--primary' : action === 'reject' ? 'btn--danger' : 'btn--quiet'} btn--block" type="submit">
              تأكيد
            </button>
          </form>`, (body) => {
          body.querySelector('#respForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const msg = body.querySelector('#respMsg');
            await submit(e.target, msg, async () => {
              await api(`/transfers/${id}/${action}`, { method: 'POST', body: { note: e.target.note.value.trim() } });
              closeModal();
              toast({ accept: 'تم قبول التحويل، الطلب صار لك', reject: 'تم رفض التحويل', cancel: 'تم سحب طلب التحويل' }[action], 'ok');
              await refreshShared();
              await router();
            });
          });
        });
      });
    });
  }

  /* ---- المندوبون (للمدير) ---- */

  /** وسم حالة الاعتماد */
  const approvalBadge = (a) =>
    `<span class="badge badge--ap-${esc(a.approval)}">${esc(state.meta.approval[a.approval] || a.approval)}</span>`;

  /** هل يستطيع الحساب العمل واستلام الطلبات */
  const canWork = (a) => state.meta.working_approvals.includes(a.approval);

  /** هل بلغ المندوب تحت التجربة سقف طلباته النشطة */
  const atProbationCap = (a) =>
    a.approval === 'under_test' && state.meta.probation_max_orders > 0
      && a.active_orders >= state.meta.probation_max_orders;

  /**
   * المندوبون المؤهّلون لاستلام طلب. الخادم يفرض القاعدة نفسها؛ الفلترة هنا
   * حتى لا يختار المدير مندوبًا ثم تُرفض العملية.
   */
  const assignableAgents = (excludeId) => state.agents.filter((a) =>
    a.role === 'agent' && a.active && canWork(a) && !atProbationCap(a) && a.id !== excludeId);

  /* المجموعة صارت أدقّ من الدور: «موظّف إسناد» لا «مدير عمليات». والمدمجتان
     اسمهما اسم الدور نفسه، فلا يضيع شيء على من لا يدير المجموعات. */
  let groupNames = null;
  const groupName = (a) => (groupNames && groupNames.get(a.group_id))
    || state.meta.roles[a.role] || '';

  async function loadGroupNames() {
    if (!has('groups.manage')) { groupNames = null; return; }
    try {
      groupNames = new Map((await api('/groups')).groups.map((g) => [g.id, g.name]));
    } catch { groupNames = null; }
  }

  /** لاحقة توضّح أن المندوب تحت التجربة داخل القوائم المنسدلة */
  const probationTag = (a) => (a.approval === 'under_test' ? ' — تحت التجربة' : '');

  async function renderAgents() {
    if (!has('accounts.manage')) { location.hash = '#/'; return; }
    el.view.innerHTML = `<div class="page-head"><div><h1>المندوبون</h1></div></div>${skeleton(2)}`;
    await forScreen(Promise.all([refreshShared(), loadGroupNames()]));

    const filter = state.agentsFilter || '';
    const shown = filter ? state.agents.filter((a) => a.approval === filter) : state.agents;
    const countOf = (k) => state.agents.filter((a) => a.approval === k).length;

    const tabs = [{ key: '', label: 'الكل', n: state.agents.length }]
      .concat(Object.entries(state.meta.approval).map(([k, v]) => ({ key: k, label: v, n: countOf(k) })));

    const cap = state.meta.probation_max_orders;

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>المندوبون</h1>
          <p>اعتماد الحسابات وإدارة الأحمال الحالية.</p>
        </div>
        <button class="btn btn--accent" id="addAgent" type="button">+ حساب جديد</button>
      </div>

      <div class="filters" role="tablist" aria-label="تصفية حسب حالة الاعتماد">
        ${tabs.map((t) => `
          <button class="chip${filter === t.key ? ' is-on' : ''}" role="tab"
                  aria-selected="${filter === t.key}" data-approval="${t.key}" type="button">
            ${esc(t.label)} <span class="n">${ar(t.n)}</span>
          </button>`).join('')}
      </div>

      ${countOf('under_test') > 0 && !filter ? `
        <p class="notice notice--warn">
          ${count(countOf('under_test'), 'account')} تحت التجربة بانتظار قرارك.
          ${cap > 0 ? `سقف الطلبات النشطة للحساب الواحد ${count(cap, 'order')}.` : ''}
        </p>` : ''}

      <div class="card">
        <div class="card__body card__body--flush">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الاسم</th><th>الاعتماد</th><th>اسم المستخدم</th><th>المجموعة</th>
                  <th>المركبة</th><th>المنطقة</th><th>التوفّر</th><th>طلبات نشطة</th>
                  <th>الهاتف</th><th></th>
                </tr>
              </thead>
              <tbody>
                ${shown.length === 0 ? `
                  <tr><td colspan="10" class="td-empty">لا حسابات في هذه الحالة.</td></tr>` : ''}
                ${shown.map((a) => `
                  <tr${canWork(a) ? '' : ' class="row--muted"'}>
                    <td data-label="الاسم" class="cell--head">
                      <b>${esc(a.name)}</b>
                      ${a.approval_note ? `<small class="row__note">${esc(a.approval_note)}</small>` : ''}
                    </td>
                    <td data-label="الاعتماد">${approvalBadge(a)}</td>
                    <td data-label="اسم المستخدم"><span dir="ltr">${esc(a.username)}</span></td>
                    <td data-label="المجموعة">${esc(groupName(a))}</td>
                    <td data-label="المركبة">${esc(vehicleName(a.vehicle))}</td>
                    <td data-label="المنطقة">${esc(a.governorate || '—')}</td>
                    <td data-label="التوفّر">${canWork(a)
                      ? `<span class="badge badge--${esc(a.availability)}">${esc(state.meta.availability[a.availability])}</span>`
                      : '<span class="muted">—</span>'}</td>
                    <td data-label="طلبات نشطة" class="num">${ar(a.active_orders)}${
                      a.approval === 'under_test' && cap > 0 ? `<small class="muted"> / ${ar(cap)}</small>` : ''}</td>
                    <td data-label="الهاتف"><span dir="ltr">${esc(a.phone || '—')}</span></td>
                    <td class="row__actions">
                      <button class="btn btn--ghost btn--sm" data-approval-for="${a.id}" type="button">الاعتماد</button>
                      <button class="btn btn--ghost btn--sm" data-edit="${a.id}" type="button">تعديل</button>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    document.getElementById('addAgent').addEventListener('click', promptNewAgent);
    el.view.querySelectorAll('[data-approval]').forEach((b) =>
      b.addEventListener('click', () => { state.agentsFilter = b.dataset.approval; router(); }));
    el.view.querySelectorAll('[data-edit]').forEach((b) =>
      b.addEventListener('click', () => promptEditAgent(state.agents.find((a) => a.id === Number(b.dataset.edit)))));
    el.view.querySelectorAll('[data-approval-for]').forEach((b) =>
      b.addEventListener('click', () => promptApproval(state.agents.find((a) => a.id === Number(b.dataset.approvalFor)))));
  }

  /** شاشة قرار الاعتماد: الحالة الحالية، والحمل، والسجل، وتغيير الحالة بسبب */
  async function promptApproval(a) {
    if (!a) return;
    openModal(`اعتماد: ${a.name}`, skeleton(2));

    let info;
    try {
      info = await api('/agents/' + a.id + '/approval');
    } catch (err) {
      el.modalBody.innerHTML = `<p class="form-msg is-error">${esc(err.message)}</p>`;
      return;
    }

    const cur = info.agent.approval;
    const cap = state.meta.probation_max_orders;
    const options = Object.entries(state.meta.approval).filter(([k]) => k !== cur);

    el.modalBody.innerHTML = `
      <div class="approval">
        <div class="approval__now">
          <span>الحالة الحالية</span>
          ${approvalBadge(info.agent)}
          ${info.agent.approval_note ? `<p class="approval__note">${esc(info.agent.approval_note)}</p>` : ''}
        </div>

        <p class="approval__load">
          ${AR.describe(info.active_orders, 'order', 'active')} لدى هذا الحساب.
          ${info.active_orders > 0
            ? '<b>لا يمكن حظره أو رفضه قبل إعادة إسناد طلباته لمندوب آخر.</b>'
            : ''}
        </p>

        <form id="approvalForm">
          <label class="field">
            <span>الحالة الجديدة</span>
            <select name="approval" required>
              ${options.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
            </select>
          </label>
          <label class="field">
            <span>السبب <small class="muted">(إلزامي عند الرفض أو الحظر)</small></span>
            <textarea name="note" rows="2" maxlength="400"
                      placeholder="يُحفظ في سجل الحساب ويظهر للإدارة"></textarea>
          </label>
          <p class="form-msg" id="approvalMsg"></p>
          <button class="btn btn--primary btn--block" type="submit">حفظ القرار</button>
        </form>

        ${cap > 0 && cur === 'under_test'
          /* «سقف» مضاف، فما بعده مجرور والصفة تتبعه: «سقف طلبين نشطين» لا
             «سقف طلبان نشطة». وصفةٌ ثابتة تخطئ مع كلّ عددٍ سوى ٣–١٠، والسقف
             يُضبط من البيئة فيقع على غيرها. */
          ? `<p class="approval__hint">تحت التجربة: سقف ${AR.describe(cap, 'order', 'active', { case: 'oblique' })} في وقت واحد.</p>` : ''}

        <h4 class="approval__h">سجل القرارات</h4>
        <ol class="approval__log">
          ${info.history.length === 0 ? '<li class="muted">لا قرارات سابقة.</li>' : ''}
          ${info.history.map((h) => `
            <li>
              <b>${esc(state.meta.approval[h.to_value] || h.to_value)}</b>
              ${h.from_value ? `<span class="muted">من ${esc(state.meta.approval[h.from_value] || h.from_value)}</span>` : ''}
              <span class="muted">— ${esc(h.actor_name || 'النظام')}، ${esc(relTime(h.created_at))}</span>
              ${h.note ? `<p class="approval__note">${esc(h.note)}</p>` : ''}
            </li>`).join('')}
        </ol>
      </div>`;

    el.modalBody.querySelector('#approvalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = el.modalBody.querySelector('#approvalMsg');
      const fd = Object.fromEntries(new FormData(e.target));
      await submit(e.target, msg, async () => {
        await api('/agents/' + a.id + '/approval', { method: 'PATCH', body: fd });
        closeModal();
        toast('تم حفظ قرار الاعتماد', 'ok');
        await router();
      });
    });
  }

  function agentFormFields(a = {}) {
    return `
      <div class="form-grid">
        <label class="field"><span>الاسم الكامل</span><input name="name" required autocomplete="name" value="${esc(a.name || '')}"></label>
        <label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" value="${esc(a.phone || '')}"></label>
        <label class="field">
          <span>نوع المركبة</span>
          <select name="vehicle">
            ${Object.entries(state.meta.vehicles).map(([k, v]) =>
              `<option value="${k}"${a.vehicle === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>منطقة العمل</span>
          <select name="governorate">
            <option value="">بلا تحديد</option>
            ${state.meta.governorates.map((g) =>
              `<option value="${esc(g)}"${a.governorate === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}
          </select>
        </label>
      </div>`;
  }

  function promptNewAgent() {
    openModal('إضافة حساب جديد', `
      <form id="agentForm">
        ${agentFormFields()}
        <div class="form-grid">
          <label class="field">
            <span>اسم المستخدم</span>
            <input name="username" dir="ltr" required placeholder="ahmad" pattern="[a-z0-9._\\-]+"
                   autocapitalize="off" autocorrect="off" spellcheck="false">
            <small>حروف لاتينية صغيرة وأرقام فقط</small>
          </label>
          <label class="field"><span>كلمة المرور</span><input name="password" type="password" required minlength="6"></label>
          <label class="field field--full">
            <span>الدور</span>
            <select name="role">
              <option value="agent">مندوب توصيل</option>
              <option value="admin">مدير عمليات</option>
            </select>
          </label>
        </div>
        <p class="form-msg" id="agentMsg"></p>
        <button class="btn btn--primary btn--block" type="submit">إنشاء الحساب</button>
      </form>`, (body) => {
      body.querySelector('#agentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = body.querySelector('#agentMsg');
        const fd = Object.fromEntries(new FormData(e.target));
        await submit(e.target, msg, async () => {
          await api('/agents', { method: 'POST', body: fd });
          closeModal();
          toast('تم إنشاء الحساب', 'ok');
          await router();
        });
      });
    });
  }

  /* المجموعات الإدارية لحسابات المكتب وحدها: الكابتن تحكمه قواعد الاعتماد
     والتوفّر والموقع، وهي مبنيّة على دوره لا على صلاحياته. */
  async function groupOptions(a) {
    if (a.role !== 'admin' || !has('groups.manage')) return '';
    let groups = [];
    try { groups = (await api('/groups')).groups.filter((g) => g.key !== 'agent'); } catch { return ''; }
    return `<label class="field"><span>المجموعة</span>
      <select name="group_id">
        ${groups.map((g) => `<option value="${g.id}"${a.group_id === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}
      </select>
      <small>الصلاحيات تأتي من المجموعة، وتسري فورًا بلا إعادة دخول.</small></label>`;
  }

  async function promptEditAgent(a) {
    if (!a) return;
    const groupField = await groupOptions(a);
    openModal(`تعديل: ${a.name}`, `
      <form id="agentForm">
        ${agentFormFields(a)}
        ${groupField}
        <label class="field">
          <span>كلمة مرور جديدة (اتركها فارغة لعدم التغيير)</span>
          <input name="password" type="password" minlength="6" autocomplete="new-password">
        </label>
        <p class="hint">
          الحالة الحالية: ${esc(state.meta.approval[a.approval] || a.approval)}.
          تُغيَّر من زر «الاعتماد» لأنها تتطلّب سببًا وتُسجَّل في سجل الحساب.
        </p>
        <p class="form-msg" id="agentMsg"></p>
        <button class="btn btn--primary btn--block" type="submit">حفظ التعديلات</button>
      </form>`, (body) => {
      body.querySelector('#agentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = body.querySelector('#agentMsg');
        const fd = Object.fromEntries(new FormData(e.target));
        if (!fd.password) delete fd.password;
        if (fd.group_id) fd.group_id = Number(fd.group_id);
        await submit(e.target, msg, async () => {
          await api('/agents/' + a.id, { method: 'PATCH', body: fd });
          closeModal();
          toast('تم حفظ التعديلات', 'ok');
          /* لو غيّر المستخدم مجموعةَ نفسه، صلاحياته تتغيّر فورًا */
          if (a.id === state.me.id) { await refreshPerms(); renderNav(); }
          await router();
        });
      });
    });
  }

  /* ---- طلب جديد (للمدير) ---- */

  async function renderNewOrder() {
    if (!has('orders.create')) { location.hash = '#/'; return; }
    await forScreen(refreshShared());

    el.view.innerHTML = `
      <div class="page-head"><div><h1>طلب جديد</h1><p>سجّل شحنة جديدة وأسندها لمندوب مباشرةً أو اتركها بانتظار الإسناد.</p></div></div>

      <div class="card vo">
        <div class="card__body">
          <div class="vo__head">
            <h2>ألصق الطلب هنا</h2>
            <p>ألصق كلام الزبون كما وصلك — أو تكلّم به — فتُملأ الحقول تحت وحدها.
               <b>راجعها قبل الإنشاء</b>: الوكيل يقترح ولا ينشئ.</p>
          </div>
          <!-- عمودان على الشاشة العريضة: النصّ الملصوق يمينًا وما فُهم منه
               يسارَه. والمراجعة مقارنة بين الاثنين، فوضعُهما فوق بعض يجعل
               المراجع يصعد وينزل بينهما، ويدفع النموذج نفسه خارج الشاشة. -->
          <div class="vo__grid">
            <div class="vo__in">
              <label class="field field--full">
                <span>نصّ الطلب</span>
                <textarea id="voText" rows="5" placeholder="الاسم: منى الصباح
الهاتف: ٩٩٨٨٧٧٦٦
الاستلام: السالمية ق٤ ش سالم المبارك
التسليم: الفحيحيل ق٧
المبلغ: ١٢٫٥٠٠

— أو بلا عناوين: «من السالمية قطعة ٤ إلى الفحيحيل قطعة ٧»"></textarea>
              </label>
              <div class="vo__bar">
                <button type="button" class="btn btn--primary" id="voMic" hidden>
                  <span id="voMicLabel">تكلّم بالطلب</span>
                </button>
                <button type="button" class="btn btn--quiet" id="voClear">امسح</button>
                <span class="vo__auto" id="voAuto"></span>
              </div>
            </div>
            <div id="voOut" class="vo__out"></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card__body">
          <form id="orderForm">
            <div class="form-grid">
              <label class="field"><span>اسم العميل</span><input name="customer_name" required autocomplete="name" enterkeyhint="next"></label>
              <label class="field"><span>هاتف العميل</span><input name="customer_phone" type="tel" inputmode="tel" autocomplete="tel"
                dir="ltr" required placeholder="+965…" enterkeyhint="next"></label>
              <fieldset class="addr field--full">
                <legend>الاستلام</legend>
                <div class="addr__row">
                  <label class="field">
                    <span>المحافظة</span>
                    <select name="governorate" data-areas="pickup_area" required>
                      <option value="">اختر…</option>
                      ${state.meta.governorates.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="field">
                    <span>المنطقة</span>
                    <select name="pickup_area"><option value="">اختر المحافظة أولًا</option></select>
                  </label>
                  <label class="field">
                    <span>القطعة</span>
                    <input name="pickup_block" type="text" inputmode="numeric" data-block dir="ltr" placeholder="٤">
                  </label>
                </div>
                <label class="field field--full">
                  <span>الشارع والمبنى</span>
                  <input name="pickup_street" placeholder="شارع سالم المبارك، مبنى ١٢"
                         autocorrect="off" autocomplete="off">
                </label>
              </fieldset>

              <fieldset class="addr field--full">
                <legend>التسليم</legend>
                <div class="addr__row">
                  <label class="field">
                    <span>المحافظة</span>
                    <select name="dropoff_governorate" data-areas="dropoff_area">
                      <option value="">مثل الاستلام</option>
                      ${state.meta.governorates.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="field">
                    <span>المنطقة</span>
                    <select name="dropoff_area"><option value="">اختر المحافظة أولًا</option></select>
                  </label>
                  <label class="field">
                    <span>القطعة</span>
                    <input name="dropoff_block" type="text" inputmode="numeric" data-block dir="ltr" placeholder="٧">
                  </label>
                </div>
                <label class="field field--full">
                  <span>الشارع والمبنى</span>
                  <input name="dropoff_street" placeholder="شارع تونس، مبنى ٣"
                         autocorrect="off" autocomplete="off">
                </label>
              </fieldset>
              <label class="field">
                <span>نوع المركبة</span>
                <select name="vehicle">
                  ${Object.entries(state.meta.vehicles).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
                </select>
              </label>
              <label class="field">
                <span>طريقة الدفع</span>
                <select name="pay_method">
                  <option value="">لم تُحدَّد</option>
                  ${Object.entries(state.meta.pays).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
                </select>
              </label>
              <label class="field"><span>المبلغ المطلوب تحصيله (د.ك)</span><input name="cod_amount" type="text" inputmode="decimal" data-money value="0" dir="ltr"></label>
              <label class="field"><span>رسوم التوصيل (د.ك)</span><input name="delivery_fee" type="text" inputmode="decimal" data-money value="1.5" dir="ltr"></label>
              <label class="field">
                <span>الأولوية</span>
                <select name="priority">
                  <option value="normal">عادي</option>
                  <option value="urgent">عاجل</option>
                </select>
              </label>
              <label class="field">
                <span>إسناد لمندوب (اختياري)</span>
                <select name="agent_id">
                  <option value="">بانتظار الإسناد</option>
                  ${assignableAgents().map((a) =>
                    `<option value="${a.id}">${esc(a.name)}${probationTag(a)} — ${AR.describe(a.active_orders, 'order', 'active')}</option>`).join('')}
                </select>
              </label>
              <label class="field field--full"><span>ملاحظات للمندوب</span><textarea name="notes" placeholder="تفاصيل الشحنة، تعليمات التسليم…"></textarea></label>
            </div>
            <p class="form-msg" id="orderMsg"></p>
            <button class="btn btn--primary btn--lg" type="submit">إنشاء الطلب</button>
          </form>
        </div>
      </div>`;

    /* المنطقة تتبع المحافظة: اختيار محافظة يملأ قائمة مناطقها. وقائمة التسليم
       تتبع محافظة التسليم إن اختيرت، وإلّا فمحافظة الاستلام — كما يفترض
       الخادم تمامًا، فلا يعرض النموذج خيارًا يرفضه. */
    function fillAreas(gov, targetName) {
      const sel = document.querySelector(`[name="${targetName}"]`);
      if (!sel) return;
      const keep = sel.value;
      const list = (state.meta.areas || {})[gov] || [];
      sel.innerHTML = list.length
        ? '<option value="">بلا تحديد</option>' + list.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('')
        : '<option value="">اختر المحافظة أولًا</option>';
      if (keep && list.includes(keep)) sel.value = keep;
    }

    const govPick = document.querySelector('[name="governorate"]');
    const govDrop = document.querySelector('[name="dropoff_governorate"]');
    const syncDrop = () => fillAreas(govDrop.value || govPick.value, 'dropoff_area');
    govPick.addEventListener('change', () => { fillAreas(govPick.value, 'pickup_area'); syncDrop(); });
    govDrop.addEventListener('change', syncDrop);

    /* القطعة تُكتب بالعربية كما تُقرأ.
       كان الحقل `type=number`، والمتصفّح يرفض «٤» بصمت: يكتبها الموظّف على
       لوحة مفاتيح عربية فلا يظهر شيء ولا يقول له أحد لماذا. فصار نصًّا
       يقبل الرقمين ويحوّل العربيّ إلى لاتينيّ قبل الإرسال — والخادم يبقى
       هو الحكم على المدى. */
    /* التطبيع صار مفوَّضًا على المستند (انظر `MONEY_RE` أدنى الملفّ) فلا
       يحتاج ربطًا في كل شاشة — وهو ما نسي شاشةَ الإعدادات. */

    /* المبالغ كالقطعة: كانت `type=number` فتفتح على الجوال لوحةً بلا فاصلة
       عشرية في بعض اللغات، وتغيّر قيمتها إن مرّ الإصبع فوقها. وصارت نصًّا
       بلوحة أرقام عشرية (`inputmode=decimal`) تقبل «٢٫٥» و«2.5» سواءً —
       والخادم يبقى هو الحكم على المدى. */


    /* ---------------------- الطلب المنطوق ---------------------- */

    /* التعرّف على الكلام يجري في المتصفّح نفسه: لا يخرج صوت الزبون إلى خدمة
       خارجية، ولا يحتاج النظام مفتاحًا مدفوعًا ليعمل. وما لا يدعمه المتصفّح
       يُقال صراحةً ويبقى اللصق طريقًا كاملًا — لا زرٌّ ميّت بلا تفسير. */
    const voText = document.getElementById('voText');
    const voOut = document.getElementById('voOut');
    const voMic = document.getElementById('voMic');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

    function voFill(res) {
      /* الحقل الذي ملأه الوكيل يُعلَّم.
         ثلاثة عشر حقلًا تُملأ في لحظة، ومطالبةُ الموظّف بمراجعتها بلا دليل
         على أيّها تغيّر مطالبةٌ بلا معنى: يمرّ بعينه على النموذج فلا يعرف ما
         كتبه هو وما كتبه الوكيل. والعلامة تزول عند أول تعديل يدويّ — صار
         الحقل حينها حقلَه هو. */
      for (const f of document.querySelectorAll('#orderForm .is-filled')) f.classList.remove('is-filled');

      const set = (name, value) => {
        const f = document.querySelector(`#orderForm [name="${name}"]`);
        if (!f || value === undefined || value === null) return false;
        f.value = value;
        f.dispatchEvent(new Event('change', { bubbles: true }));
        f.classList.add('is-filled');
        f.addEventListener('input', () => f.classList.remove('is-filled'), { once: true });
        return true;
      };

      /* المحافظة قبل المنطقة: قائمة المناطق لا تُملأ إلّا بعد اختيار محافظتها */
      set('governorate', res.fields.governorate);
      set('dropoff_governorate', res.fields.dropoff_governorate);
      set('pay_method', res.fields.pay);
      for (const [k, v] of Object.entries(res.fields)) {
        if (k === 'governorate' || k === 'dropoff_governorate') continue;
        set(k, v);
      }

      voOut.innerHTML = `
        ${res.heard.length ? `<div class="vo__heard"><b>فُهم:</b><ul>${
          res.heard.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>` : ''}
        ${res.missing.length ? `<div class="vo__missing"><b>لم يُذكر — اسأل عنه:</b><ul>${
          res.missing.map((m) => `<li>${esc(m.why)}${m.hint
            ? ` <button type="button" class="chip chip--yes" data-fix="${esc(m.field)}"
                 data-val="${esc(m.hint)}" data-from="${esc(m.hintFrom || '')}">ضع «${esc(m.hint)}»</button>` : ''}</li>`).join('')}</ul></div>` : ''}
        ${!res.heard.length ? '<p class="vo__none">لم يُفهم شيء من هذا النصّ. اكتب الحقول بيدك.</p>' : ''}`;

      /* الاقتراح لا يُطبَّق إلّا بضغطة الموظّف. والمحافظة تُضبط قبل المنطقة،
         وإلّا كانت قائمة المناطق فارغةً فلا يقع الاختيار. */
      for (const b of voOut.querySelectorAll('[data-fix]')) {
        b.addEventListener('click', () => {
          /* المحافظة تُعكس من `meta.areas` الموجودة أصلًا، فلا تُضاف خريطة
             ثانية إلى الواجهة البرمجية تفترق عن الأولى يوم تُعدَّل. */
          const govName = Object.keys(state.meta.areas || {})
            .find((g) => state.meta.areas[g].includes(b.dataset.val));
          const isDrop = b.dataset.fix.startsWith('dropoff');
          if (govName) set(isDrop ? 'dropoff_governorate' : 'governorate', govName);
          set(b.dataset.fix, b.dataset.val);

          /* الكلمة المخطئة كانت قد سقطت في «الشارع» لأنها لم تُعرف منطقةً،
             فتخرج منه الآن — وإلّا صار العنوان «السالمية، السالمي». */
          const street = document.querySelector(`#orderForm [name="${isDrop ? 'dropoff' : 'pickup'}_street"]`);
          if (b.dataset.from && street) {
            const left = street.value.replace(b.dataset.from, '').replace(/\s+/g, ' ').trim();
            if (left !== street.value) set(`${isDrop ? 'dropoff' : 'pickup'}_street`, left);
          }
          b.closest('li').remove();
        });
      }
    }

    const voAuto = document.getElementById('voAuto');
    /* «حقل» ليس في قاموس الحزمة، وصيغه تُمرَّر كما تسمح الحزمة صراحةً */
    const VO_FIELD = {
      gender: 'm', human: false, zero: 'لا حقول', one: 'حقل واحد', two: 'حقلان',
      twoOblique: 'حقلين', few: 'حقول', many: 'حقلًا', other: 'حقل',
    };

    async function voParse() {
      const transcript = voText.value.trim();
      if (!transcript) { voOut.innerHTML = ''; voAuto.textContent = ''; return; }
      voAuto.textContent = 'يقرأ…';
      try {
        const res = await api('/voice-orders/parse', { method: 'POST', body: { transcript } });
        voFill(res);
        voAuto.textContent = res.heard.length
          ? 'مُلئ ' + AR.plural(Object.keys(res.fields).length, VO_FIELD)
          : '';
      } catch (err) {
        voAuto.textContent = '';
        voOut.innerHTML = `<p class="vo__none">${esc(err.message)}</p>`;
      }
    }

    /* اللصق يملأ وحده — لا زرّ بينهما.
       الزرّ خطوة يدوية بلا فائدة: من ألصق النصّ يريد قراءته، وإن نُسي الزرّ
       ظنّ أن الوكيل لا يعمل. والكتابة تُمهَل قليلًا حتى لا يُقرأ نصف سطر. */
    /* الصندوق يكبر بما فيه: من ألصق طلبًا كاملًا يريد أن يراه كلّه ليقارنه
       بما فُهم، لا أن يمرّره سطرين سطرين. وله سقف حتى لا يدفع النموذج بعيدًا. */
    const voGrow = () => {
      voText.style.height = 'auto';
      voText.style.height = Math.min(voText.scrollHeight + 2, 340) + 'px';
    };

    let voTimer = null;
    const voSoon = (ms) => {
      clearTimeout(voTimer);
      voTimer = setTimeout(voParse, ms);
    };
    voText.addEventListener('paste', () => { setTimeout(voGrow, 0); voSoon(60); });

    /* نصٌّ جاء من الوكيل في الصفحة الرئيسية: يُقرأ هنا ويُراجَع ويُنشأ
       بالمسار المعتاد. ويُمسح بعد أخذه فلا يعود على طلبٍ تالٍ. */
    if (state.carryOrderText) {
      voText.value = state.carryOrderText;
      state.carryOrderText = null;
      voGrow();
      voParse();
    }
    voText.addEventListener('input', () => { voGrow(); voSoon(700); });

    document.getElementById('voClear').addEventListener('click', () => {
      clearTimeout(voTimer);
      voText.value = ''; voOut.innerHTML = ''; voAuto.textContent = '';
      voText.style.height = '';
      voText.focus();
    });

    if (SR) {
      voMic.hidden = false;
      const rec = new SR();
      rec.lang = 'ar-KW';
      rec.interimResults = true;
      rec.continuous = true;
      let on = false;

      const label = (t) => { document.getElementById('voMicLabel').textContent = t; };
      rec.addEventListener('result', (e) => {
        let out = '';
        for (const r of e.results) out += r[0].transcript;
        voText.value = out.trim();
      });
      rec.addEventListener('error', (e) => {
        on = false; label('تكلّم بالطلب'); voMic.classList.remove('is-live');
        voOut.innerHTML = `<p class="vo__none">${esc(
          e.error === 'not-allowed' ? 'المتصفّح منع استعمال الميكروفون — اسمح به أو ألصق النصّ.'
          : e.error === 'no-speech' ? 'لم يصل كلام. حاول ثانيةً أو ألصق النصّ.'
          : 'تعذّر التعرّف على الكلام. ألصق النصّ.')}</p>`;
      });
      rec.addEventListener('end', () => {
        if (!on) return;
        on = false; label('تكلّم بالطلب'); voMic.classList.remove('is-live');
        voParse();
      });

      voMic.addEventListener('click', () => {
        if (on) { on = false; rec.stop(); label('تكلّم بالطلب'); voMic.classList.remove('is-live'); voParse(); return; }
        voText.value = ''; voOut.innerHTML = '';
        on = true; label('أنصت… اضغط للإيقاف'); voMic.classList.add('is-live');
        try { rec.start(); } catch { /* جارٍ أصلًا */ }
      });
    } else {
      voOut.innerHTML = '<p class="vo__none">هذا المتصفّح لا يدعم التعرّف على الكلام — ألصق نصّ الطلب واضغط «اقرأ النصّ».</p>';
    }

    document.getElementById('orderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('orderMsg');
      const fd = Object.fromEntries(new FormData(e.target));
      for (const k of Object.keys(fd)) if (fd[k] === '') delete fd[k];
      await submit(e.target, msg, async () => {
        const { order } = await api('/orders', { method: 'POST', body: fd });
        toast(`تم إنشاء الطلب ${order.code}`, 'ok');
        location.hash = '#/orders/' + order.id;
      });
    });
  }


  /* ========================= تتبّع الموقع ========================= */

  const geo = {
    watchId: null,
    lastSent: 0,
    /** آخر نقطة **قبلها الخادم** — لا آخر ما أُرسل */
    lastPoint: null,
    /** أقل فاصل بين إرسالين — يطابق الحدّ في الخادم */
    interval: 10000,
    /*
     * الخادم يُسقط النقطة التي لم يتحرّك صاحبها. لكنه يُسقطها **بعد** أن
     * يدفع الهاتف طلبًا عبر شبكة الجوال: على وردية عشر ساعات ٣٦٠٠ طلبٍ
     * أكثرها لا يُخزَّن. فالمرشّح نفسه هنا يوفّر بطارية الكابتن وباقته.
     * والقاعدة واحدة في الطرفين عمدًا، والمرجع آخرُ نقطة **قبلها الخادم**
     * لا آخر ما أُرسل — فلا ينزاح أحدهما عن الآخر.
     */
    minMoveM: 20,
    heartbeatMs: 3 * 60000,

    metres(a, b) {
      const R = 6371000;
      const rad = (d) => (d * Math.PI) / 180;
      const dLat = rad(b.lat - a.lat);
      const dLng = rad(b.lng - a.lng);
      const h = Math.sin(dLat / 2) ** 2
        + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    },

    supported() {
      return 'geolocation' in navigator;
    },
    /** المتصفحات تمنع تحديد الموقع خارج سياق آمن */
    secure() {
      return window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    },

    start() {
      if (this.watchId != null || !this.supported() || !this.secure()) return;
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this.onPosition(pos),
        (err) => this.onError(err),
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 25000 }
      );
    },

    stop() {
      if (this.watchId == null) return;
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.lastPoint = null;   // استئنافٌ بعد توقّف يبدأ بنقطة تُرسل
    },

    async onPosition(pos) {
      const now = Date.now();
      if (now - this.lastSent < this.interval) return;
      const c = pos.coords;

      if (this.lastPoint) {
        const moved = this.metres(this.lastPoint, { lat: c.latitude, lng: c.longitude });
        const noise = Math.max(this.minMoveM, Number.isFinite(c.accuracy) ? c.accuracy : 0);
        if (moved < noise && now - this.lastPoint.at < this.heartbeatMs) return;
      }

      this.lastSent = now;
      try {
        const r = await api('/me/location', {
          method: 'POST',
          body: {
            lat: c.latitude, lng: c.longitude,
            accuracy: c.accuracy, speed: c.speed, heading: c.heading,
          },
        });
        // ما رفضه الخادم لا يصير مرجعًا، وإلّا رشّحنا عن نقطةٍ لا يعرفها
        if (r && r.recorded) this.lastPoint = { lat: c.latitude, lng: c.longitude, at: now };
      } catch (err) {
        // الخادم قد يرفض إن سُحبت الموافقة من جهاز آخر — نوقف فورًا
        if (/موافقة|متوقفة/.test(err.message)) {
          this.stop();
          await refreshConsent();
          renderGeoBar();
        }
      }
    },

    onError(err) {
      const messages = {
        1: 'رفض المتصفح إذن الموقع. فعّله من إعدادات الموقع في المتصفح.',
        2: 'تعذّر تحديد موقعك حاليًا. تأكّد من تشغيل خدمة الموقع في جهازك.',
        3: 'انتهت مهلة تحديد الموقع.',
      };
      toast(messages[err.code] || 'تعذّر قراءة الموقع', 'bad');
      if (err.code === 1) { this.stop(); renderGeoBar(); }
    },
  };

  async function refreshConsent() {
    if (state.me.role !== 'agent') return null;
    state.loc = await api('/me/location-consent');
    return state.loc;
  }

  /** الشريط الدائم: المندوب يجب أن يرى أن موقعه يُشارَك، دائمًا */
  function renderGeoBar() {
    if (!state.me || state.me.role !== 'agent' || !state.loc) {
      el.geoBar.hidden = true;
      return;
    }
    const on = state.loc.consent && state.loc.sharing;
    el.geoBar.hidden = !state.loc.consent;
    el.geoBar.classList.toggle('geo-bar--off', !on);
    el.geoBarText.textContent = on
      ? 'مشاركة موقعك نشطة أثناء العمل'
      : 'مشاركة الموقع متوقفة';
    el.geoStop.textContent = on ? 'إيقاف المشاركة' : 'استئناف المشاركة';

    if (on) geo.start(); else geo.stop();
  }

  el.geoStop.addEventListener('click', async () => {
    try {
      state.loc = await api('/me/location-sharing', {
        method: 'PATCH',
        body: { sharing: !(state.loc && state.loc.sharing) },
      });
      renderGeoBar();
      toast(state.loc.sharing ? 'استُؤنفت مشاركة الموقع' : 'أُوقفت مشاركة الموقع', 'ok');
      if (parseHash().head === 'location') await router();
    } catch (err) { toast(err.message, 'bad'); }
  });

  /* ---- صفحة المندوب: الموافقة والتحكّم ---- */

  async function renderLocation() {
    if (state.me.role !== 'agent') { location.hash = '#/'; return; }
    el.view.innerHTML = skeleton(2);
    await forScreen(refreshConsent());
    const L = state.loc;
    const blocked = !geo.supported() || !geo.secure();

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>موقعي</h1>
          <p>أنت تتحكّم بمشاركة موقعك بالكامل — لا يُسجَّل شيء بدون موافقتك.</p>
        </div>
      </div>

      ${blocked ? `<div class="card"><div class="card__body">${emptyState(
        'تحديد الموقع غير متاح في هذا المتصفح',
        !geo.secure()
          ? 'يعمل تحديد الموقع على اتصال آمن (HTTPS) فقط. افتح النظام عبر رابط آمن.'
          : 'متصفحك لا يدعم تحديد الموقع.')}</div></div>` : ''}

      <div class="consent">
        <div class="consent__head">
          <h2>${L.consent ? 'مشاركة الموقع مفعّلة' : 'مشاركة الموقع أثناء العمل'}</h2>
          <p>${L.consent
            ? 'وافقت في ' + esc(fmtDate(L.consent_at)) + '. يمكنك السحب في أي وقت.'
            : 'اقرأ ما يلي قبل الموافقة.'}</p>
        </div>
        <div class="consent__body">
          <ul class="consent__list">
            <li>يُسجَّل موقعك <b>فقط حين تكون المشاركة مشغّلة</b>، وتوقفها بضغطة واحدة متى شئت.</li>
            <li>يراه <b>مدير العمليات فقط</b> لتوزيع الطلبات ومتابعة التسليم — ولا يراه أي مندوب آخر.</li>
            <li>تُحذف النقاط تلقائيًا بعد <b>${count(L.retention_hours, 'hour')}</b>.</li>
            <li>عند سحب الموافقة <b>يُمسح كل سجلّ مواقعك فورًا</b>.</li>
            <li>تُسجَّل كل مرة يطّلع فيها المدير على موقعك، وتظهر لك أدناه.</li>
          </ul>

          <p class="consent__note">
            الموافقة اختيارية وقابلة للسحب، ولا تُستخدم لأي غرض غير توزيع الطلبات ومتابعتها.
          </p>

          <div class="btn-row">
            ${L.consent ? `
              <button class="btn ${L.sharing ? 'btn--quiet' : 'btn--primary'}" id="toggleShare" type="button">
                ${L.sharing ? 'إيقاف المشاركة مؤقتًا' : 'استئناف المشاركة'}
              </button>
              <button class="btn btn--ghost" id="purgeHistory" type="button">مسح سجلّ مواقعي</button>
              <button class="btn btn--danger" id="revoke" type="button">سحب الموافقة ومسح البيانات</button>
            ` : `
              <button class="btn btn--primary btn--lg" id="grant" type="button" ${blocked ? 'disabled' : ''}>
                أوافق على مشاركة موقعي أثناء العمل
              </button>
            `}
          </div>
        </div>
      </div>

      ${L.consent ? `
      <div class="card" style="margin-top:1.1rem">
        <div class="card__head"><h2>ما هو مخزّن الآن</h2></div>
        <div class="card__body">
          <dl class="kv">
            <dt>حالة المشاركة</dt>
            <dd>${L.sharing ? '<span class="badge badge--available">نشطة</span>' : '<span class="badge badge--offline">متوقفة</span>'}</dd>
            <dt>عدد النقاط المحفوظة</dt><dd class="num">${ar(L.stored_points)}</dd>
            <dt>آخر نقطة</dt><dd>${L.last_point_at ? esc(fmtDate(L.last_point_at)) + ' — ' + esc(relTime(L.last_point_at)) : 'لا توجد'}</dd>
            <dt>مدة الاحتفاظ</dt><dd>${count(L.retention_hours, 'hour')}</dd>
          </dl>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h2>من اطّلع على موقعي</h2></div>
        <div class="card__body">
          ${L.recent_views.length
            ? `<ul class="timeline">${L.recent_views.map((v) => `
                <li class="tl"><span class="tl__dot"></span>
                  <b>${esc(v.viewer_name)}</b>
                  <span>${esc(fmtDate(v.viewed_at))} — ${esc(relTime(v.viewed_at))}</span>
                </li>`).join('')}</ul>`
            : emptyState('لم يطّلع أحد بعد', 'سيظهر هنا كل اطّلاع من الإدارة على موقعك.')}
        </div>
      </div>` : ''}`;

    const bind = (id, fn) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', fn);
    };

    bind('grant', async () => {
      // نطلب إذن المتصفح أولًا: لا معنى لتسجيل موافقة ثم يرفض الجهاز
      navigator.geolocation.getCurrentPosition(
        async () => {
          try {
            state.loc = await api('/me/location-consent', { method: 'POST', body: { granted: true } });
            toast('شكرًا — بدأت مشاركة موقعك أثناء العمل', 'ok');
            renderGeoBar();
            await router();
          } catch (err) { toast(err.message, 'bad'); }
        },
        (err) => geo.onError(err),
        { enableHighAccuracy: true, timeout: 20000 }
      );
    });

    bind('toggleShare', () => el.geoStop.click());

    bind('purgeHistory', () => {
      openModal('مسح سجلّ المواقع', `
        <p>سيُحذف كل ما سُجّل من نقاط موقعك حتى الآن. تبقى الموافقة فعّالة ويستمر التسجيل بعدها.</p>
        <div class="btn-row">
          <button class="btn btn--danger" id="confirmPurge" type="button">نعم، امسح السجل</button>
          <button class="btn btn--quiet" type="button" data-close>إلغاء</button>
        </div>`, (body) => {
        body.querySelector('#confirmPurge').addEventListener('click', async () => {
          try {
            const r = await api('/me/location-history', { method: 'DELETE' });
            state.loc = r;
            closeModal();
            /* «نقطة» ثابتةً تكسر مع كلّ عددٍ إلّا الواحد: «حُذفت ٥ نقطة».
               والصفر لا يُقال «لا نقاط» في سياق الإخبار بالحذف. */
            toast(r.deleted ? 'حُذفت ' + count(r.deleted, 'point') : 'لا نقاط لتُحذف', 'ok');
            await router();
          } catch (err) { toast(err.message, 'bad'); }
        });
      });
    });

    bind('revoke', () => {
      openModal('سحب الموافقة', `
        <p>سيتوقّف تسجيل موقعك فورًا، و<b>يُمسح كل سجلّ مواقعك</b> نهائيًا.
           يمكنك الموافقة مجددًا في أي وقت.</p>
        <div class="btn-row">
          <button class="btn btn--danger" id="confirmRevoke" type="button">نعم، اسحب الموافقة</button>
          <button class="btn btn--quiet" type="button" data-close>إلغاء</button>
        </div>`, (body) => {
        body.querySelector('#confirmRevoke').addEventListener('click', async () => {
          try {
            state.loc = await api('/me/location-consent', { method: 'POST', body: { granted: false } });
            geo.stop();
            closeModal();
            toast('سُحبت الموافقة ومُسحت البيانات', 'ok');
            renderGeoBar();
            await router();
          } catch (err) { toast(err.message, 'bad'); }
        });
      });
    });
  }

  /* ---- لوحة المدير المباشرة ---- */

  // حدود الكويت التقريبية لرسم مخطّط المواقع
  const KW = { minLat: 28.45, maxLat: 30.15, minLng: 46.5, maxLng: 48.5 };

  /* درجة الطول أقصر من درجة العرض بجيب تمام العرض. لو رُسمتا بالطول نفسه
     ظهرت المسافة شرقًا-غربًا أطول مما هي، فيبدو كابتنان متجاوران متباعدين.
     نحسب النسبة من الحدود نفسها لا برقم مكتوب، فلا تنحرف لو عُدّلت الحدود. */
  const KW_RATIO =
    ((KW.maxLng - KW.minLng) * Math.cos((((KW.minLat + KW.maxLat) / 2) * Math.PI) / 180))
    / (KW.maxLat - KW.minLat);

  const REASONS = {
    no_consent: 'لم يمنح الموافقة',
    sharing_off: 'أوقف المشاركة',
    no_data: 'لا توجد قراءة بعد',
    stale: 'آخر قراءة قديمة',
    coarse: 'موقع تقريبي',
  };

  /* عرض المخطّط بالأمتار على الأرض — يُحوّل نصف قطر الدقّة إلى نسبة منه.
     الحساب من الحدود نفسها فلا ينحرف لو عُدّلت. */
  const KW_SPAN_M = (KW.maxLng - KW.minLng) * 111320
    * Math.cos((((KW.minLat + KW.maxLat) / 2) * Math.PI) / 180);
  const projectKW = (lat, lng) => ({
    x: Math.min(Math.max((lng - KW.minLng) / (KW.maxLng - KW.minLng), 0.02), 0.98) * 100,
    y: Math.min(Math.max(1 - (lat - KW.minLat) / (KW.maxLat - KW.minLat), 0.02), 0.98) * 100,
  });

  /* ترتيب اللوحة بحسب ما يحتاجه المدير أولًا: من موقعه حيّ الآن، ثم من
     قراءته قديمة، ثم من لا قراءة له، ثم من أوقف المشاركة أو لم يوافق.
     الترتيب الأبجدي يدسّ من لم يوافق بين اثنين يتحرّكان الآن. */
  const LIVE_RANK = { null: 0, stale: 1, no_data: 2, sharing_off: 3, no_consent: 4 };
  const rankOf = (a) => (a.available ? 0 : (LIVE_RANK[a.reason] ?? 5));

  /* ------------------------- الإعدادات: العمولة ------------------------- */

  /* ---- مجموعات الصلاحيات ---- */

  /*
   * المجموعة صلاحياتٌ تُمنح، لا رتبةٌ تُفترض. والشاشة تُظهر ما لا يملكه
   * المحرّر **معطّلًا لا مخفيًّا**: إخفاؤه يجعله يظنّ الصلاحية غير موجودة،
   * وإظهاره معطّلًا يقول له «هذه موجودة ولا تملكها» — وهو الصدق.
   */
  async function paintGroups(host) {
    host.innerHTML = `<div class="card"><div class="card__head"><h2>مجموعات الصلاحيات</h2></div>
      <div class="card__body">${skeleton(1)}</div></div>`;
    let data;
    try { data = await api('/groups'); } catch (err) {
      host.innerHTML = `<div class="card"><div class="card__body">${emptyState('تعذّر تحميل المجموعات', err.message)}</div></div>`;
      return;
    }
    const PERMS = data.permissions;

    host.innerHTML = `
      <div class="card">
        <div class="card__head">
          <h2>مجموعات الصلاحيات</h2>
          <button class="btn btn--ghost btn--sm" id="newGroup" type="button">+ مجموعة</button>
        </div>
        <div class="card__body">
          <p class="hint">
            كل حساب في مجموعة، والمجموعة تحمل صلاحياتها. المجموعتان المدمجتان
            لا تُعدَّلان: «مدير عمليات» تملك كل شيء، و«كابتن» لا تملك شيئًا من
            الإدارة — بهما يبقى السلوك الأصلي كما هو.
          </p>
          <div class="groups">
            ${data.groups.map((g) => `
              <article class="group" data-group="${g.id}">
                <div class="group__top">
                  <b>${esc(g.name)}</b>
                  ${g.builtin ? '<span class="badge badge--offline">مدمجة</span>' : ''}
                  <span class="muted">${AR.plural(g.members, 'account')}</span>
                  ${g.builtin ? '' : `
                    <span class="group__acts">
                      <button class="btn btn--ghost btn--sm" data-edit-group="${g.id}" type="button">تعديل</button>
                      <button class="btn btn--danger btn--sm" data-del-group="${g.id}" type="button">حذف</button>
                    </span>`}
                </div>
                <p class="group__perms">${
                  g.perms.length
                    ? g.perms.map((p) => `<span class="badge badge--assigned">${esc(PERMS[p] ? PERMS[p].label : p)}</span>`).join(' ')
                    : '<span class="muted">لا صلاحية إدارية</span>'}</p>
              </article>`).join('')}
          </div>
        </div>
      </div>`;

    const permBoxes = (checked) => Object.entries(PERMS).map(([key, p]) => {
      const mine = has(key);
      return `<label class="perm${mine ? '' : ' perm--locked'}">
        <input type="checkbox" name="perms" value="${key}"
               ${checked.includes(key) ? 'checked' : ''} ${mine ? '' : 'disabled'}>
        <span><b>${esc(p.label)}</b><small>${esc(p.hint)}</small></span>
        ${mine ? '' : '<span class="perm__no">لا تملكها</span>'}
      </label>`;
    }).join('');

    const openForm = (g) => {
      openModal(g ? `تعديل: ${g.name}` : 'مجموعة جديدة', `
        <form id="groupForm" novalidate>
          <label class="field"><span>اسم المجموعة</span>
            <input name="name" value="${g ? esc(g.name) : ''}" required minlength="2" maxlength="40"
                   autocapitalize="off" autocorrect="off"></label>
          <div class="perms">${permBoxes(g ? g.perms : [])}</div>
          <p class="form-msg" id="groupMsg"></p>
          <button class="btn btn--primary btn--block" type="submit">${g ? 'حفظ' : 'إنشاء'}</button>
        </form>`, (body) => {
        body.querySelector('#groupForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const msg = body.querySelector('#groupMsg');
          const perms = [...body.querySelectorAll('input[name=perms]:checked')].map((i) => i.value);
          await submit(e.target, msg, async () => {
            const name = e.target.name.value.trim();
            if (g) await api('/groups/' + g.id, { method: 'PATCH', body: { name, perms } });
            else await api('/groups', { method: 'POST', body: { name, perms } });
            closeModal();
            toast(g ? 'حُفظت المجموعة' : 'أُنشئت المجموعة', 'ok');
            await paintGroups(host);
            await refreshPerms();
            renderNav();
          });
        });
      });
    };

    host.querySelector('#newGroup').addEventListener('click', () => openForm(null));
    for (const b of host.querySelectorAll('[data-edit-group]')) {
      b.addEventListener('click', () => openForm(data.groups.find((g) => g.id === Number(b.dataset.editGroup))));
    }
    for (const b of host.querySelectorAll('[data-del-group]')) {
      b.addEventListener('click', async () => {
        const g = data.groups.find((x) => x.id === Number(b.dataset.delGroup));
        if (!confirm(`حذف مجموعة «${g.name}»؟`)) return;
        try {
          await api('/groups/' + g.id, { method: 'DELETE' });
          toast('حُذفت المجموعة', 'ok');
          await paintGroups(host);
        } catch (err) { toast(err.message, 'bad'); }
      });
    }
  }

  /* ---------------------- أسئلة الوكيل وأجوبتها ---------------------- */

  /*
   * ما يجيب به وكيل موصول زبائنه على الموقع.
   *
   * كان الوكيل يجمع حقول الطلب ولا يفعل غير ذلك، فمن سأل «كم السعر؟» لم
   * يُجَب — وأسوأ: كان سؤاله يُبتلع طلبًا، فتصير البطاقة باسم «توصلون
   * الجهراء» واستلامها الجهراء. وصار السؤال يُجاب من هنا.
   *
   * وثلاثة أشياء في هذه الشاشة ليست زينة:
   *   • **جرّب سؤالًا** — المفاتيح تُكتب على الظنّ بلا مجرِّب: يضيف الموظّف
   *     صيغةً ويحسبها تعمل، ولا يعرف أنها لا تصيب إلّا من شكوى زبون.
   *   • **أسئلة بلا جواب** — نقص المعرفة لا يُصلَح ما دام غير مرئيّ.
   *   • **تنبيه الرقم** — الأرقام التجارية تقديرية، ووكيلٌ يقتبسها يحوّل
   *     التقدير إلى وعد. تنبيهٌ لا منع: المكتب صاحب القرار، لكن لا يقع
   *     في ذلك ساهيًا.
   */
  async function renderFaq() {
    if (!has('faq.manage')) { location.hash = '#/'; return; }
    el.view.innerHTML = `<div class="page-head"><div><h1>أسئلة الوكيل</h1></div></div>${skeleton(2)}`;

    let data;
    try { data = await forScreen(api('/faq')); } catch (err) {
      if (err === LEFT) return;
      el.view.innerHTML = `<div class="card"><div class="card__body">${emptyState('تعذّر تحميل الأسئلة', err.message)}</div></div>`;
      return;
    }

    const HAS_DIGIT = /[0-9٠-٩۰-۹]/;

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>أسئلة الوكيل</h1>
          <p>ما يجيب به وكيل موصول زبائنك على الموقع. التعديل يسري في الحال بلا نشر.</p>
        </div>
        <button class="btn btn--primary" id="faqNew" type="button">+ سؤال</button>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card__head"><h2>جرّب سؤالًا</h2></div>
          <div class="card__body">
            <p class="hint">اكتب ما قد يقوله زبون، وانظر ما سيردّ به الوكيل قبل أن يردّ به فعلًا.</p>
            <form id="faqTryForm" novalidate>
              <label class="field"><span class="sr-only">سؤال التجربة</span>
                <input name="text" id="faqTryInput" maxlength="200" autocomplete="off"
                       placeholder="مثال: توصلون الجهراء؟"></label>
              <button class="btn btn--ghost btn--block" type="submit">جرّب</button>
            </form>
            <div id="faqTryOut" class="faq-try" hidden></div>
          </div>
        </div>

        <div class="card">
          <!-- العنوان يجمع الصنفين: ثغرةٌ في المعرفة وخطأٌ فيها. وكان
               «أسئلة بلا جواب» وحده، فصارت الشكوى تقع تحت عنوانٍ ينفيها. -->
          <div class="card__head"><h2>ما يحتاج جوابًا أو تصحيحًا</h2></div>
          <div class="card__body" id="faqMisses"></div>
        </div>

        <div class="card detail__full">
          <div class="card__head">
            <h2>الأسئلة والأجوبة</h2>
            <span class="muted">${AR.digits(data.items.length)}</span>
          </div>
          <div class="card__body"><div class="groups" id="faqList"></div></div>
        </div>

        <div class="card detail__full">
          <div class="card__head"><h2>سجل التعديلات</h2></div>
          <div class="card__body">
            <ol class="approval__log">
              ${data.history.length === 0 ? '<li class="muted">لم يُعدَّل شيء بعد.</li>' : ''}
              ${data.history.map((h) => `
                <li>
                  <b>${esc(FAQ_EVENTS[h.type] || h.type)}</b>
                  <span class="muted">${esc(h.question || h.from_value || '')}</span>
                  <span class="muted">— ${esc(h.actor_name || 'النظام')}، ${esc(relTime(h.created_at))}</span>
                </li>`).join('')}
            </ol>
          </div>
        </div>
      </div>`;

    paintFaqList(data.items);
    paintFaqMisses(data.misses);

    document.getElementById('faqNew').addEventListener('click', () => openFaqForm(null));

    document.getElementById('faqTryForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = document.getElementById('faqTryInput').value.trim();
      const out = document.getElementById('faqTryOut');
      if (!text) { out.hidden = true; return; }
      out.hidden = false;
      out.innerHTML = skeleton(1);
      try {
        const r = await api('/faq/try', { method: 'POST', body: { text } });
        out.innerHTML = r.answer
          ? `<p class="faq-try__hit">يطابق: <b>${esc(r.answer.question)}</b></p>
             <blockquote class="faq-try__say">${esc(r.answer.answer)}</blockquote>
             ${r.answer.handoff ? '<p class="muted">ويُذيَّل بطريق واتساب.</p>' : ''}`
          : `<p class="faq-try__miss">لا يطابق شيئًا${r.is_question ? '' : '، ولا يبدو سؤالًا أصلًا — سيُقرأ كلامَ طلب'}.</p>
             ${r.is_question ? `<blockquote class="faq-try__say">${esc(r.fallback)}</blockquote>
               <button class="btn btn--ghost btn--sm" id="faqFromTry" type="button">أضفه سؤالًا</button>` : ''}`;
        const add = document.getElementById('faqFromTry');
        if (add) add.addEventListener('click', () => openFaqForm(null, text));
      } catch (err) {
        out.innerHTML = `<p class="form-msg is-bad">${esc(err.message)}</p>`;
      }
    });

    function paintFaqList(items) {
      const host = document.getElementById('faqList');
      host.innerHTML = items.map((it) => `
        <article class="group${it.active ? '' : ' group--off'}">
          <div class="group__top">
            <b>${esc(it.question)}</b>
            ${it.active ? '' : '<span class="badge badge--offline">معطّل</span>'}
            ${it.handoff ? '<span class="badge badge--assigned">يحيل لإنسان</span>' : ''}
            ${HAS_DIGIT.test(it.answer) ? '<span class="badge badge--warn">فيه رقم</span>' : ''}
            ${/* الشكوى تُرى على الجواب نفسه لا في قائمةٍ جانبية وحدها:
                  من يقرأ أجوبته يجب أن يرى أيّها يخذل قارئه. */''}
            ${it.complaints ? `<span class="badge badge--bad">شُكي منه ${esc(AR.plural(it.complaints, TIMES))}</span>` : ''}
            <span class="group__acts">
              <button class="btn btn--ghost btn--sm" data-faq-edit="${it.id}" type="button">تعديل</button>
              <button class="btn btn--danger btn--sm" data-faq-del="${it.id}" type="button">حذف</button>
            </span>
          </div>
          <p class="faq-answer">${esc(it.answer)}</p>
          <p class="group__perms">${
            it.keys.length
              ? it.keys.map((k) => `<span class="badge">${esc(k)}</span>`).join(' ')
              : '<span class="muted">بلا صيغ إضافية — يُطابَق بنصّ السؤال وحده</span>'}</p>
        </article>`).join('') || emptyState('لا أسئلة بعد', 'أضف أوّل سؤال ليجيب عنه الوكيل.');

      for (const b of host.querySelectorAll('[data-faq-edit]')) {
        b.addEventListener('click', () => openFaqForm(items.find((x) => x.id === Number(b.dataset.faqEdit))));
      }
      for (const b of host.querySelectorAll('[data-faq-del]')) {
        b.addEventListener('click', async () => {
          const it = items.find((x) => x.id === Number(b.dataset.faqDel));
          if (!confirm(`حذف «${it.question}»؟ لن يجيب عنه الوكيل بعدها.`)) return;
          try {
            await api('/faq/' + it.id, { method: 'DELETE' });
            toast('حُذف السؤال', 'ok');
            await router();
          } catch (err) { toast(err.message, 'bad'); }
        });
      }
    }

    /* نقصان المعرفة صنفان، وعلاجهما مختلف:
         **بلا جواب** — سؤالٌ لم يُفهم، يُضاف جوابه.
         **جوابٌ لم ينفع** — شكوى الزبون من جوابٍ أُعطي، يُصحَّح جوابه.
       والثاني أثقل: الأوّل يقول «لا نعرف»، والثاني يقول «نجيب خطأً» —
       والخطأ يمضي صامتًا لأنّ الوكيل يحسب نفسه أجاب. فيُقدَّم في العرض. */
    function paintFaqMisses(misses) {
      const host = document.getElementById('faqMisses');
      if (!misses.length) {
        host.innerHTML = '<p class="hint">لا سؤال بلا جواب، ولا شكوى من جواب.</p>';
        return;
      }
      const bad = misses.filter((m) => m.kind === 'unhelpful');
      const gaps = misses.filter((m) => m.kind !== 'unhelpful');

      const row = (m) => `
        <li>
          <span class="faq-misses__t">${esc(m.text)}</span>
          <span class="badge">${AR.plural(m.hits, TIMES)}</span>
          ${m.kind === 'unhelpful'
            ? `<button class="btn btn--ghost btn--sm" data-miss-fix="${m.faq_id}" type="button">صحّح الجواب</button>`
            : `<button class="btn btn--ghost btn--sm" data-miss-add="${m.id}" type="button">أضف جوابًا</button>`}
          <button class="btn btn--quiet btn--sm" data-miss-hide="${m.id}" type="button">أخفِ</button>
          ${m.kind === 'unhelpful' && m.faq_question
            ? `<small class="faq-misses__on">أُجيب بـ«${esc(m.faq_question)}»</small>` : ''}
        </li>`;

      host.innerHTML = `
        ${bad.length ? `
          <p class="hint"><b>شكا الزبائن من هذه الأجوبة</b> — سألوا، وأجابهم الوكيل، ولم ينفعهم جوابه.
             صحّح الجواب فتُغلق الشكوى من نفسها.</p>
          <ul class="faq-misses faq-misses--bad">${bad.map(row).join('')}</ul>` : ''}
        ${gaps.length ? `
          <p class="hint">سأل الزبائن هذا ولم يجد الوكيل جوابًا. أضف الجواب أو أخفِ السؤال.</p>
          <ul class="faq-misses">${gaps.map(row).join('')}</ul>` : ''}`;

      for (const b of host.querySelectorAll('[data-miss-fix]')) {
        b.addEventListener('click', () => {
          const it = data.items.find((x) => x.id === Number(b.dataset.missFix));
          if (it) openFaqForm(it);
          else toast('الجواب المشكوّ منه لم يعد موجودًا', 'bad');
        });
      }
      for (const b of host.querySelectorAll('[data-miss-add]')) {
        b.addEventListener('click', () =>
          openFaqForm(null, misses.find((m) => m.id === Number(b.dataset.missAdd)).text));
      }
      for (const b of host.querySelectorAll('[data-miss-hide]')) {
        b.addEventListener('click', async () => {
          try {
            await api('/faq/misses/' + b.dataset.missHide, { method: 'DELETE' });
            await router();
          } catch (err) { toast(err.message, 'bad'); }
        });
      }
    }

    function openFaqForm(it, prefillKey) {
      openModal(it ? 'تعديل سؤال' : 'سؤال جديد', `
        <form id="faqForm" novalidate>
          <label class="field"><span>السؤال كما يُعرض</span>
            <input name="question" maxlength="200" required minlength="3"
                   value="${it ? esc(it.question) : ''}"></label>
          <label class="field"><span>الجواب</span>
            <textarea name="answer" rows="4" maxlength="1200" required minlength="3"
              >${it ? esc(it.answer) : ''}</textarea></label>
          <p class="form-msg" id="faqDigit" hidden></p>
          <label class="field"><span>صيغ أخرى يقولها الزبون
            <small class="muted">(سطر لكل صيغة)</small></span>
            <textarea name="keys" rows="4" placeholder="وين توصلون&#10;تغطون منطقتي"
              >${esc(it ? it.keys.join('\n') : (prefillKey || ''))}</textarea></label>
          <p class="hint">
            صيغةٌ من كلمة واحدة تصيب أكثر ممّا تظنّ: «كابتن» وحدها كانت تجعل
            «ابغى كابتن يوصل أغراضي» يُجاب بشرح كيف تصير سائقًا. اكتب عبارة
            لا كلمة، و<b>جرّبها</b> قبل أن تعتمد عليها.
          </p>
          <div class="perms">
            <label class="perm"><input type="checkbox" name="handoff" ${it && it.handoff ? 'checked' : ''}>
              <span><b>يُحال إلى إنسان</b><small>يُذيَّل الجواب بطريق واتساب — لما لا يُحسم بجوابٍ عامّ</small></span></label>
            <label class="perm"><input type="checkbox" name="active" ${!it || it.active ? 'checked' : ''}>
              <span><b>مفعّل</b><small>يجيب به الوكيل. أطفئه لتعطيله بلا حذفه</small></span></label>
          </div>
          <p class="form-msg" id="faqMsg"></p>
          <button class="btn btn--primary btn--block" type="submit">${it ? 'حفظ' : 'إضافة'}</button>
        </form>`, (body) => {
        const form = body.querySelector('#faqForm');
        const warn = body.querySelector('#faqDigit');
        const answerBox = form.answer;

        /* الأرقام التجارية تقديرية؛ وكيلٌ يقتبسها يحوّل التقدير إلى وعد.
           تنبيهٌ يُرى قبل الحفظ، والقرار للمكتب. */
        const checkDigits = () => {
          const bad = HAS_DIGIT.test(answerBox.value);
          warn.hidden = !bad;
          if (bad) {
            warn.className = 'form-msg is-warn';
            warn.textContent = 'في الجواب رقم. الأرقام التجارية تقديرية، '
              + 'وما يقوله الوكيل يقرؤه الزبون وعدًا — تأكّد أنه رقمٌ تلتزم به.';
          }
        };
        answerBox.addEventListener('input', checkDigits);
        checkDigits();

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const msg = body.querySelector('#faqMsg');
          const payload = {
            question: form.question.value.trim(),
            answer: answerBox.value.trim(),
            keys: form.keys.value.split('\n'),
            handoff: form.handoff.checked,
            active: form.active.checked,
          };
          await submit(e.target, msg, async () => {
            if (it) await api('/faq/' + it.id, { method: 'PATCH', body: payload });
            else await api('/faq', { method: 'POST', body: payload });
            closeModal();
            toast(it ? 'حُفظ السؤال' : 'أُضيف السؤال', 'ok');
            await router();
          });
        });
      });
    }
  }

  /* «مرّة» ليست في قاموس الحزمة، فتُمرَّر صيغها كما تقبلها `plural` —
     أهون من إضافة اسمٍ للحزمة من أجل شاشة واحدة. */
  const TIMES = {
    gender: 'f', human: false, zero: 'لا مرّات', one: 'مرّة واحدة', two: 'مرّتان',
    twoOblique: 'مرّتين', few: 'مرّات', many: 'مرّة', other: 'مرّة',
  };

  const FAQ_EVENTS = {
    created: 'أُضيف', edited: 'عُدّل', answer: 'غُيّر الجواب',
    enabled: 'فُعّل', disabled: 'عُطّل', deleted: 'حُذف',
  };

  async function renderSettings() {
    if (!has('settings.manage') && !has('groups.manage')) { location.hash = '#/'; return; }
    el.view.innerHTML = `<div class="page-head"><div><h1>الإعدادات</h1></div></div>${skeleton(2)}`;

    /* من يملك «إدارة المجموعات» وحدها لا يُطلب له `/settings` أصلًا: طلبٌ
       يردّ ٤٠٣ ثم شاشةُ خطأ، بدل صفحةٍ فيها ما يملكه. */
    if (!has('settings.manage')) {
      el.view.innerHTML = `
        <div class="page-head"><div><h1>الإعدادات</h1>
          <p>ما تملك صلاحيته من الإعدادات.</p></div></div>
        <div id="groupsHost"></div>`;
      await paintGroups(document.getElementById('groupsHost'));
      return;
    }

    let data;
    try {
      data = await forScreen(api('/settings'));
    } catch (err) {
      if (err === LEFT) return;
      el.view.innerHTML = `<div class="card"><div class="card__body">${emptyState('تعذّر تحميل الإعدادات', err.message)}</div></div>`;
      return;
    }

    const s = data.settings;
    const isPercent = s.commission_type === 'percent';
    /* حقل النسبة كان `type=number`، وهو **يرفض «٢٥» بصمت**: يكتبها المدير
       على لوحة عربية فيفرغ الحقل ولا يقول له أحد لماذا. وهي العلّة نفسها
       التي صُحّحت في المال والقطعة وبقيت هنا. قِيست: القيمة بعد كتابة
       «٢٥» صارت فارغة. صار نصًّا بلوحة عشرية ومُطبِّعٍ كبقيّة المبالغ. */
    // مثال حيّ على رسوم شائعة حتى يرى المدير أثر العمولة قبل أن يحفظها
    const sample = 1.5;

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>الإعدادات</h1>
          <p>عمولة الوساطة وما يترتّب عليها من مستحقّات الكباتن.</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card__head"><h2>عمولة الوساطة</h2></div>
          <div class="card__body">
            <p class="hint">
              موصول وسيط بين الكابتن والزبون: العمولة دخل المنصّة، والباقي مستحقّ
              للكابتن. <b>تُلتقط على الطلب وقت إنشائه</b> — تغييرها هنا يسري على
              الطلبات الجديدة فقط ولا يمسّ طلبًا سابقًا.
            </p>

            <form id="settingsForm">
              <div class="form-grid">
                <label class="field">
                  <span>نوع العمولة</span>
                  <select name="commission_type" id="cType">
                    ${Object.entries(data.commission_types).map(([k, v]) =>
                      `<option value="${k}"${s.commission_type === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}
                  </select>
                </label>
                <label class="field">
                  <span id="cLabel">${isPercent ? 'النسبة (٪)' : 'المبلغ (د.ك)'}</span>
                  <input name="commission_rate" id="cRate" type="text" dir="ltr"
                         inputmode="decimal" data-money enterkeyhint="done"
                         value="${esc(s.commission_rate)}" required>
                </label>
                <label class="field field--full">
                  <span>سبب التغيير <small class="muted">(اختياري، يُحفظ في السجل)</small></span>
                  <input name="note" maxlength="300" placeholder="مثال: مراجعة أسعار الربع الأول">
                </label>
              </div>

              <div class="calc" id="calc"></div>

              <p class="form-msg" id="settingsMsg"></p>
              <button class="btn btn--primary btn--block" type="submit">حفظ العمولة</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card__head">
            <h2>صادر البريد</h2>
            <button class="btn btn--quiet btn--sm" id="mailRetry" type="button">إعادة المحاولة</button>
          </div>
          <div class="card__body" id="mailBox">${skeleton(1)}</div>
        </div>

        <div class="card detail__full">
          <div class="card__head"><h2>سجل تغييرات العمولة</h2></div>
          <div class="card__body">
            <ol class="approval__log">
              ${data.history.length === 0 ? '<li class="muted">لم تُغيَّر العمولة بعد.</li>' : ''}
              ${data.history.map((h) => `
                <li>
                  <b>${esc(h.to_value)}</b>
                  <span class="muted">من ${esc(h.from_value)}</span>
                  <span class="muted">— ${esc(h.actor_name || 'النظام')}، ${esc(relTime(h.created_at))}</span>
                  ${h.note ? `<p class="approval__note">${esc(h.note)}</p>` : ''}
                </li>`).join('')}
            </ol>
          </div>
        </div>
      </div>`;

    const form = document.getElementById('settingsForm');
    const typeSel = document.getElementById('cType');
    const rateInp = document.getElementById('cRate');
    const calcBox = document.getElementById('calc');

    /** يعرض أثر القيمة المكتوبة على رسوم نموذجية، بنفس حساب الخادم */
    function paint() {
      const percent = typeSel.value === 'percent';
      document.getElementById('cLabel').textContent = percent ? 'النسبة (٪)' : 'المبلغ (د.ك)';
      /* `step` لا معنى له على حقل نصّيّ — والخطوة كانت زينةً على أيّ حال:
         النسبة تُكتب ولا تُزحلق. */

      const rate = Math.min(100, Math.max(0, Number(AR.toLatin(rateInp.value)) || 0));
      const raw = percent ? sample * (rate / 100) : rate;
      const commission = Math.round(Math.min(sample, Math.max(0, raw)) * 1000) / 1000;
      const earning = Math.round((sample - commission) * 1000) / 1000;

      calcBox.innerHTML = `
        <span class="calc__t">على طلب رسومه ${money(sample)} د.ك</span>
        <div class="calc__row"><span>عمولة موصول</span><b>${money(commission)} د.ك</b></div>
        <div class="calc__row"><span>مستحقّ الكابتن</span><b>${money(earning)} د.ك</b></div>`;
    }

    typeSel.addEventListener('change', paint);
    rateInp.addEventListener('input', paint);
    paint();
    paintMailbox();

    if (has('groups.manage')) {
      const host = document.createElement('div');
      el.view.appendChild(host);
      await paintGroups(host);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('settingsMsg');
      const fd = Object.fromEntries(new FormData(e.target));
      await submit(e.target, msg, async () => {
        await api('/settings', { method: 'PATCH', body: fd });
        toast('تم حفظ العمولة', 'ok');
        await router();
      });
    });
  }

  const MAIL_STATUS = { pending: 'بانتظار الإرسال', sent: 'أُرسلت', failed: 'فشلت' };

  /** صادر البريد داخل شاشة الإعدادات */
  async function paintMailbox() {
    const box = document.getElementById('mailBox');
    if (!box) return;

    let data;
    try {
      data = await api('/emails');
    } catch (err) {
      box.innerHTML = `<p class="form-msg is-error">${esc(err.message)}</p>`;
      return;
    }

    box.innerHTML = `
      ${data.configured
        ? `<p class="hint">الإرسال مضبوط إلى <b dir="ltr">${esc(data.to)}</b>.</p>`
        : `<p class="notice notice--warn">
             <b>لم يُضبط بريد الخادم بعد.</b> التقارير تُحفظ هنا ولا تضيع، لكنها
             لا تصل أحدًا حتى تُضبط <code dir="ltr">MAWSOOL_SMTP_URL</code> و
             <code dir="ltr">MAWSOOL_MAIL_TO</code> ثم تضغط «إعادة المحاولة».
           </p>`}

      <ol class="approval__log">
        ${data.emails.length === 0 ? '<li class="muted">لا رسائل بعد.</li>' : ''}
        ${data.emails.map((m) => `
          <li>
            <b>${esc(m.order_code || 'تقرير')}</b>
            <span class="badge badge--${m.status === 'sent' ? 'delivered' : m.status === 'failed' ? 'failed' : 'assigned'}">
              ${esc(MAIL_STATUS[m.status] || m.status)}</span>
            <span class="muted">— ${esc(relTime(m.created_at))}</span>
            ${m.error ? `<p class="approval__note">${esc(m.error)}</p>` : ''}
          </li>`).join('')}
      </ol>`;

    const retry = document.getElementById('mailRetry');
    if (retry && !retry.dataset.bound) {
      retry.dataset.bound = '1';
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        try {
          const r = await api('/emails/retry', { method: 'POST', body: {} });
          const sent = r.results.filter((x) => x.sent).length;
          toast(sent ? `أُرسلت ${count(sent, 'message')}` : 'لم تُرسل أي رسالة', sent ? 'ok' : '');
        } catch (err) { toast(err.message, 'error'); }
        retry.disabled = false;
        await paintMailbox();
      });
    }
  }

  const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  /* معظم كباتننا في مدينة الكويت، وعشرون نقطة هناك تصير بقعة واحدة لا تُقرأ
     ولا يُعرف كم فيها. فالنقاط المتلاصقة تُجمع في دائرة تحمل عددها، وتبقى
     نقطة كل كابتن على موضعها الحقيقي تظهر وحدها حين يُضاء سطره. */
  const DOT_R = 7; // نصف قطر النقطة المفردة كما تُرسم

  function drawClusters(map, groups) {
    const box = map.getBoundingClientRect();
    for (const old of map.querySelectorAll('.cluster')) old.remove();
    for (const pin of map.querySelectorAll('.pin')) pin.classList.remove('pin--clustered');

    groups.forEach((g, i) => {
      if (g.members.length < 2) { g.members[0].pin.dataset.group = i; return; }
      for (const m of g.members) { m.pin.classList.add('pin--clustered'); m.pin.dataset.group = i; }
      const stale = g.members.every((m) => m.pin.classList.contains('pin--stale'));
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'cluster' + (stale ? ' cluster--stale' : '');
      node.dataset.members = g.members.map((m) => m.pin.dataset.agent).join(' ');
      node.dataset.group = i;
      node.style.insetInlineStart = `${(100 - (g.x / box.width) * 100).toFixed(2)}%`;
      node.style.top = `${((g.y / box.height) * 100).toFixed(2)}%`;
      node.textContent = AR.digits(g.members.length);
      node.setAttribute('aria-label', `${AR.plural(g.members.length, 'agent')} في هذا الموضع`);
      map.appendChild(node);
    });
  }

  /* دائرة التجمّع أعرض من النقطة، وتتّسع أكثر برقم من خانتين. لذلك لا يكفي
     حساب المسافة بين المراكز بأنصاف أقطار مقدَّرة — نرسم ثم نقيس المستطيلات
     الفعلية، فإن تلامس رسمان ضُمّا وأُعيد الرسم. التقدير هو ما أخفى تراكبين. */
  function separateMarks(map, groups) {
    for (let pass = 0; pass < 24; pass++) {
      drawClusters(map, groups);
      const marks = [...map.querySelectorAll('.cluster, .pin:not(.pin--clustered) .pin__dot')]
        .map((n) => {
          const r = n.getBoundingClientRect();
          const owner = n.closest('[data-group]');
          return { g: Number(owner.dataset.group),
                   left: r.left - 1, right: r.right + 1, top: r.top - 1, bottom: r.bottom + 1 };
        });

      /* نضمّ أقرب زوج متلامس لا أوّل زوج نصادفه: الأوّل يبني كرة ثلج تبتلع
         المخطّط كلّه لأن المركز ينزاح مع كل ضمّة، والأقرب يوزّع التجمّعات. */
      let pair = null;
      let best = Infinity;
      for (let i = 0; i < marks.length; i++) {
        for (let j = i + 1; j < marks.length; j++) {
          if (marks[i].g === marks[j].g || !hits(marks[i], marks[j])) continue;
          const dx = (marks[i].left + marks[i].right - marks[j].left - marks[j].right) / 2;
          const dy = (marks[i].top + marks[i].bottom - marks[j].top - marks[j].bottom) / 2;
          const d = Math.hypot(dx, dy);
          if (d < best) { best = d; pair = [marks[i].g, marks[j].g]; }
        }
      }
      if (!pair) return;

      const [a, b] = pair.sort((x, y) => x - y);
      groups[a].members.push(...groups[b].members);
      groups[a].x = groups[a].members.reduce((s, m) => s + m.x, 0) / groups[a].members.length;
      groups[a].y = groups[a].members.reduce((s, m) => s + m.y, 0) / groups[a].members.length;
      groups.splice(b, 1);
    }
  }

  function clusterPins(map) {
    const box = map.getBoundingClientRect();
    const pins = [...map.querySelectorAll('.pin')].map((pin) => {
      const d = pin.querySelector('.pin__dot').getBoundingClientRect();
      return { pin, x: d.left + d.width / 2 - box.left, y: d.top + d.height / 2 - box.top };
    });

    const groups = [];
    for (const p of pins) {
      const near = groups.find((g) => Math.hypot(g.x - p.x, g.y - p.y) <= DOT_R * 2);
      if (near) {
        near.members.push(p);
        near.x = near.members.reduce((s, m) => s + m.x, 0) / near.members.length;
        near.y = near.members.reduce((s, m) => s + m.y, 0) / near.members.length;
      } else {
        groups.push({ x: p.x, y: p.y, members: [p] });
      }
    }

    separateMarks(map, groups);
    return groups.filter((g) => g.members.length > 1).length;
  }

  /*
   * المسار: نقطةٌ واحدة تقول «أين هو»، والمسار يقول «إلى أين يتّجه» و«من
   * أين جاء» — وهو الفرق بين لوحةِ مواقع ولوحةِ تتبّع. الخادم يعطيه منذ
   * البداية (`/agents/:id/trail`) ولم تكن الواجهة تستدعيه إطلاقًا.
   *
   * يُرسم عند إضاءة سطر الكابتن، ويُخبَّأ فلا يُعاد طلبه مع كل مرور.
   */
  const trailCache = new Map();
  const TRAIL_MINUTES = 60;

  async function drawTrail(map, agentId) {
    if (!map || !map.isConnected) return;
    let pts = trailCache.get(agentId);
    if (!pts) {
      try {
        const r = await api(`/agents/${agentId}/trail?minutes=${TRAIL_MINUTES}`);
        pts = r.points || [];
      } catch { pts = []; }
      trailCache.set(agentId, pts);
    }
    if (!map.isConnected || map.dataset.trail !== String(agentId)) return;
    clearTrail(map);
    if (pts.length < 2) return;

    /* إحداثيات SVG تبدأ من اليسار دائمًا ولا تنقلب مع `direction: rtl`.
       النقاط تستعمل `inset-inline-start: 100 - x` فتُقلب مرّة، ولو قُلبت
       هنا مثلها لانقلبت مرّتين — فيقع المسار في الجهة المقابلة لصاحبه. */
    const d = pts.map((p, i) => {
      const { x, y } = projectKW(p.lat, p.lng);
      return `${i ? 'L' : 'M'}${x.toFixed(3)},${y.toFixed(3)}`;
    }).join(' ');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'trail');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<path d="${d}" />`;
    map.appendChild(svg);
  }

  /* قطر الحلقة = ضِعف الدقّة بالأمتار على مقياس المخطّط المقيس بالبكسل */
  function sizeHalos(map) {
    const w = map.getBoundingClientRect().width;
    if (!w) return;
    for (const h of map.querySelectorAll('.pin__halo')) {
      const px = (Number(h.dataset.m) / KW_SPAN_M) * 2 * w;
      h.style.setProperty('--r', `${Math.max(px, 14).toFixed(1)}px`);
    }
  }

  function clearTrail(map) {
    for (const n of map.querySelectorAll('.trail')) n.remove();
  }

  /* الاسم يوضع فوق النقطة، فإن زاحم اسمًا موضوعًا جُرّبت جهة أخرى. النقطة
     نفسها لا تتحرّك أبدًا: إزاحة النقطة كذبٌ على المدير، أمّا إزاحة الاسم
     فترتيب. ومن لم يجد لاسمه موضعًا يُخفى اسمه ويظهر عند المرور على سطره. */
  const TAG_SIDES = ['up', 'down', 'start', 'end'];

  function layoutPinTags(map) {
    const pins = [...map.querySelectorAll('.pin:not(.pin--clustered)')];
    const box = map.getBoundingClientRect();
    const taken = [...map.querySelectorAll('.pin__dot, .cluster')].map((n) => n.getBoundingClientRect());
    let hidden = 0;

    for (const pin of pins) {
      const tag = pin.querySelector('.pin__tag');
      let placed = false;
      for (const side of TAG_SIDES) {
        pin.dataset.side = side;
        const r = tag.getBoundingClientRect();
        const inside = r.left >= box.left && r.right <= box.right
                    && r.top >= box.top && r.bottom <= box.bottom;
        if (inside && !taken.some((t) => hits(r, t))) { taken.push(r); placed = true; break; }
      }
      if (!placed) { pin.classList.add('pin--crowded'); hidden++; }
    }
    return hidden;
  }

  function livePins(shown) {
    return shown.map((a) => {
      const { x: cx, y: cy } = projectKW(a.lat, a.lng);
      const first = a.agent_name.split(' ')[0];
      /* حلقة عدم اليقين: قراءةٌ دقّتها ثلاثة كيلومترات ليست نقطة، ورسمُها
         نقطةً ادّعاءُ دقّةٍ لا وجود لها. النقطة تبقى في المركز، وحولها
         الحلقة بقدرها الحقيقيّ على المخطّط. */
      /* نصف القطر يُقاس بالبكسل بعد التخطيط لا بنسبةٍ هنا: `.pin` عرضها
         صفر، والنسبة تُحسب من عرض أبيها — فتصير صفرًا ويشدّها `min-width`
         إلى ١٤ بكسلًا لكل دقّة مهما اختلفت. */
      const halo = a.coarse && a.accuracy
        ? `<span class="pin__halo" data-m="${Math.round(a.accuracy)}"></span>`
        : '';
      const state = a.reason === 'stale' ? 'آخر قراءة قديمة'
        : a.coarse ? `موقع تقريبي، دقّته نحو ${AR.digits(Math.round(a.accuracy))} مترًا`
        : 'موقع محدَّث';
      return `<button class="pin${a.reason === 'stale' ? ' pin--stale' : ''}${a.coarse ? ' pin--coarse' : ''}"
                      type="button" data-agent="${a.agent_id}" data-side="up"
                      style="inset-inline-start:${(100 - cx).toFixed(2)}%; top:${cy.toFixed(2)}%"
                      aria-label="${esc(a.agent_name)} — ${esc(state)}">
                ${halo}<span class="pin__dot"></span><span class="pin__tag">${esc(first)}</span>
              </button>`;
    }).join('');
  }

  function liveRows(agents) {
    return agents.map((a) => `
      <article class="live-row" data-agent="${a.agent_id}"${a.available ? ' tabindex="0"' : ''}>
        <div class="live-row__top">
          <b>${esc(a.agent_name)}</b>
          <span class="badge badge--${esc(a.availability)}">${esc(state.meta.availability[a.availability])}</span>
          ${a.available && !a.coarse
            ? '<span class="badge badge--delivered">موقع محدَّث</span>'
            : `<span class="badge badge--${a.coarse ? 'busy' : 'offline'}">${esc(REASONS[a.reason] || 'غير متاح')}</span>`}
        </div>
        <div class="live-row__meta">
          <span>${esc(vehicleName(a.vehicle))}</span>
          <span>${esc(a.governorate || 'بلا منطقة')}</span>
          <span>${AR.describe(a.active_orders, 'order', 'active')}</span>
          ${a.order_code ? `<span>يوصّل <a href="#/orders/${a.order_id}">${esc(a.order_code)}</a></span>` : ''}
          ${a.recorded_at ? `<span><time datetime="${esc(a.recorded_at)}">${esc(relTime(a.recorded_at))}</time></span>` : ''}
          ${a.accuracy != null ? `<span>دقّة ~${AR.digits(Math.round(a.accuracy))} م</span>` : ''}
          ${a.lat != null ? `<span><a href="https://www.google.com/maps?q=${a.lat},${a.lng}"
               target="_blank" rel="noopener">افتح في الخرائط</a></span>` : ''}
        </div>
      </article>`).join('');
  }

  /* رسم اللوحة وحدها دون رأس الصفحة، ليعيد التحديث الدوري رسمها
     بلا وميض في العنوان ولا قفزة في موضع التمرير. */
  function paintLiveBoard(host, agents) {
    host.mark = boardMark(agents);
    const sorted = [...agents].sort((x, y) => rankOf(x) - rankOf(y));
    const shown = sorted.filter((a) => a.available || a.reason === 'stale');
    const fresh = sorted.filter((a) => a.available).length;

    host.innerHTML = `
      <div class="live__map-col">
        <div class="map" style="aspect-ratio:${KW_RATIO.toFixed(4)}">
          ${livePins(shown)}
          <p class="map__scale">مخطّط تقريبي لحدود الكويت<span class="map__crowd"></span></p>
        </div>
        <p class="map__key">
          <span class="map__key-item"><i class="pin__dot"></i>موقع محدَّث (${AR.digits(fresh)})</span>
          <span class="map__key-item"><i class="pin__dot pin__dot--stale"></i>آخر قراءة قديمة (${AR.digits(shown.length - fresh)})</span>
          ${sorted.length > shown.length
            ? `<span class="map__key-note">${AR.plural(sorted.length - shown.length, 'agent')} بلا موقع، في القائمة وحدها</span>`
            : ''}
        </p>
      </div>
      <div class="live__list">${liveRows(sorted)}</div>`;

    const map = host.querySelector('.map');
    sizeHalos(map);
    const clusters = clusterPins(map);
    const crowded = layoutPinTags(map);
    /* عدد المخفيّ ليس معلومة يتصرّف بها المدير، أمّا طريقة إظهاره فنعم */
    if (clusters || crowded) {
      host.querySelector('.map__crowd').textContent =
        ` — ${clusters ? 'الرقم في الدائرة عدد من فيها. ' : ''}مرّر على سطر الكابتن ليظهر موضعه`;
    }

    /* ربط النقطة بسطرها في الاتجاهين: اللوحة نصفان لا يفيدان إلا معًا. */
    const light = (id, on) => {
      for (const n of host.querySelectorAll(`[data-agent="${id}"]`)) n.classList.toggle('is-lit', on);
      for (const c of host.querySelectorAll('.cluster')) {
        if (c.dataset.members.split(' ').includes(String(id))) c.classList.toggle('is-lit', on);
      }
      if (on) { map.dataset.trail = id; drawTrail(map, id); }
      else if (map.dataset.trail === String(id)) { delete map.dataset.trail; clearTrail(map); }
    };
    for (const row of host.querySelectorAll('.live-row')) {
      const id = row.dataset.agent;
      row.addEventListener('mouseenter', () => light(id, true));
      row.addEventListener('mouseleave', () => light(id, false));
      row.addEventListener('focusin', () => light(id, true));
      row.addEventListener('focusout', () => light(id, false));
    }
    const goToRow = (id) => {
      const row = host.querySelector(`.live-row[data-agent="${id}"]`);
      if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.focus(); }
    };
    for (const pin of host.querySelectorAll('.pin')) {
      const id = pin.dataset.agent;
      pin.addEventListener('mouseenter', () => light(id, true));
      pin.addEventListener('mouseleave', () => light(id, false));
      pin.addEventListener('click', () => goToRow(id));
    }
    /* التجمّع لا يُفرَد على المخطّط — تفريقه يضع الكباتن في غير مواضعهم.
       بدله يُضيء أسطرهم في القائمة، وهي الموضع الذي تُقرأ فيه الأسماء. */
    for (const cl of host.querySelectorAll('.cluster')) {
      const ids = cl.dataset.members.split(' ');
      const all = (on) => { for (const id of ids) light(id, on); };
      cl.addEventListener('mouseenter', () => all(true));
      cl.addEventListener('mouseleave', () => all(false));
      cl.addEventListener('click', () => goToRow(ids[0]));
    }
  }

  async function renderLive() {
    if (!has('locations.view')) { location.hash = '#/'; return; }
    el.view.innerHTML = `<div class="page-head"><div><h1>المواقع المباشرة</h1></div></div>${skeleton(3)}`;
    const { agents } = await forScreen(api('/locations/live'));

    el.view.innerHTML = `
      <div class="page-head">
        <div>
          <h1>المواقع المباشرة</h1>
          <p>يظهر هنا المندوبون الذين وافقوا على المشاركة وفعّلوها فقط.</p>
        </div>
        <div class="page-head__side">
          <span class="live__stamp" id="liveStamp"></span>
          <button class="btn btn--ghost btn--sm" id="refreshLive" type="button">تحديث</button>
        </div>
      </div>
      <div class="live" id="liveBoard"></div>`;

    paintLiveBoard(document.getElementById('liveBoard'), agents);
    stampLive();
    document.getElementById('refreshLive').addEventListener('click', router);
  }

  /* اللوحة تدّعي أنها «مباشرة»، فلا يصحّ أن تنتظر ضغطة زر. الخادم يسجّل
     اطّلاعًا واحدًا كل خمس دقائق لكل كابتن، فالتحديث الدوري لا يُغرق سجلّ
     الخصوصية الذي يراه الكابتن. */
  let liveAt = 0;

  function stampLive() {
    liveAt = Date.now();
    tickLiveStamp();
  }

  function tickLiveStamp() {
    const node = document.getElementById('liveStamp');
    if (!node || !liveAt) return;
    // `since` تحمل حرف الجر بنفسها: «الآن» أو «قبل دقيقتين»
    node.textContent = 'حُدِّثت ' + relTime(new Date(liveAt).toISOString());
  }

  /* ما يُرى على الخريطة والقائمة. وقتُ القراءة خارجه: يتبدّل والكابتن واقف */
  const boardMark = (agents) => JSON.stringify(agents.map(({ recorded_at, age_minutes, speed, ...seen }) => seen));

  async function refreshLiveBoard() {
    const { agents } = await api('/locations/live');
    const host = document.getElementById('liveBoard');
    if (!host) return;                        // غادر المستخدم الصفحة أثناء الطلب
    stampLive();
    if (host.mark === boardMark(agents) || justTouched()) {
      /* لم يتحرّك أحد: «قبل دقيقة» وحدها تُحدَّث في موضعها */
      for (const a of agents) {
        const time = host.querySelector(`.live-row[data-agent="${a.agent_id}"] time`);
        if (time && a.recorded_at) { time.dateTime = a.recorded_at; time.textContent = relTime(a.recorded_at); }
      }
      return;
    }
    const spot = (pin) => [pin.dataset.agent, { insetInlineStart: pin.style.insetInlineStart, top: pin.style.top }];
    const from = new Map([...host.querySelectorAll('.pin')].map(spot));
    const focused = host.contains(document.activeElement) && document.activeElement.dataset.agent;
    const kind = focused && document.activeElement.classList.contains('pin') ? '.pin' : '.live-row';
    const lit = host.querySelector('.live-row.is-lit')?.dataset.agent;

    paintLiveBoard(host, agents);

    if (focused) host.querySelector(`${kind}[data-agent="${focused}"]`)?.focus({ preventScroll: true });
    if (lit) host.querySelector(`.live-row[data-agent="${lit}"]`)?.dispatchEvent(new Event('mouseenter'));
    /* ومن تحرّك ينزلق من موضعه القديم، فتُتابع العين من أين إلى أين */
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const pin of host.querySelectorAll('.pin')) {
      const [id, to] = spot(pin);
      const was = from.get(id);
      if (was && (was.top !== to.top || was.insetInlineStart !== to.insetInlineStart)) {
        pin.animate([was, to], { duration: 900, easing: 'ease-in-out' });
      }
    }
  }

  /* --------------------------- إرسال النماذج --------------------------- */

  async function submit(form, msgNode, fn) {
    const button = form.querySelector('button[type=submit]');
    const original = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = 'جارٍ التنفيذ…'; }
    if (msgNode) { msgNode.textContent = ''; msgNode.className = 'form-msg'; }
    try {
      await fn();
    } catch (err) {
      if (msgNode) { msgNode.textContent = err.message; msgNode.className = 'form-msg is-bad'; }
      else toast(err.message, 'bad');
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  /* ------------------------ تنبيه الطلبات الجديدة ------------------------ */

  /* المكتب يتّصل بالزبون ليؤكّد، وكلُّ دقيقةٍ قبل أن يرى الطلب دقيقةٌ ينتظرها
     الزبون. وكان الطلب لا يظهر في القائمة حتى يتنقّل الموظّف بين الصفحات. */
  const SOUND_KEY = 'mawsool-alert-sound';
  const TITLE = document.title;
  const pulse = { run: 0, after: null, event: 0, fresh: [], cancels: [], clock: null, busy: false, audio: null, sound: true };
  try { pulse.sound = localStorage.getItem(SOUND_KEY) !== 'off'; } catch { /* تصفّحٌ خاصّ */ }

  function startPulse() {
    stopPulse();
    el.soundBtn.hidden = !has('orders.view_all');
    if (el.soundBtn.hidden) return;
    paintSound();
    pulse.clock = new Worker('tick.js');
    pulse.clock.onmessage = checkPulse;
    checkPulse();
  }

  function stopPulse() {
    pulse.run++;                          // ردٌّ في الطريق من جلسةٍ سابقة يُهمَل
    if (pulse.clock) pulse.clock.terminate();
    pulse.clock = null; pulse.after = null; pulse.busy = false;
    clearAlert();
    el.soundBtn.hidden = true;
  }

  async function checkPulse() {
    if (pulse.busy || !state.me) return;
    pulse.busy = true;
    const run = pulse.run;
    try {
      const r = await api('/pulse' + (pulse.after === null ? '' : `?after=${pulse.after}&event=${pulse.event}`));
      if (run !== pulse.run) return;
      /* الخادم يردّ عشرين في المرّة: ما زاد بعد انقطاعٍ طويل يُؤخذ في التالية */
      pulse.after = r.orders.length === 20 ? r.orders[19].id : r.latest;
      pulse.event = r.event;
      if (r.orders.length || r.cancels.length) await announce(r.orders, r.cancels);
    } catch { /* انقطاعٌ عابر: تُعاد في الدورة التالية من الرقم نفسه */ }
    finally { if (run === pulse.run) pulse.busy = false; }
  }

  async function announce(orders, cancels) {
    pulse.fresh.push(...orders);
    /* طلبٌ أُلغي لا يبقى يُنادى به «جديدًا» */
    const gone = new Set(cancels.filter((c) => c.type === 'status').map((c) => c.id));
    pulse.fresh = pulse.fresh.filter((o) => !gone.has(o.id));
    pulse.cancels.push(...cancels);
    paintAlert();
    chime();
    await (state.reload || refreshShared)();
  }

  function paintAlert() {
    const n = pulse.fresh.length, c = pulse.cancels.length;
    el.newBar.hidden = !(n + c);
    document.title = n + c ? `(${ar(n + c)}) ${TITLE}` : TITLE;
    if (!(n + c)) return;
    const said = [];
    if (c) {
      const x = pulse.cancels[c - 1];
      said.push((x.type === 'cancel_request' ? `الزبون يطلب إلغاء ${x.code}` : `ألغى الزبون ${x.code} من الموقع`)
        + (c > 1 ? ` (ومعه ${ar(c - 1)})` : ''));
    }
    if (n) {
      const last = pulse.fresh[n - 1];
      said.push(n === 1
        ? `طلب جديد من الموقع ${last.code}: من ${last.pickup_area} إلى ${last.dropoff_area}`
        : `وصل من الموقع ${AR.describe(n, 'order')}`);
    }
    el.newBarText.textContent = said.join(' — ');
    const only = n + c === 1 ? pulse.cancels[0] || pulse.fresh[0] : null;
    el.newBarOpen.setAttribute('href', only ? `#/orders/${only.id}` : '#/orders');
    el.newBarHint.hidden = !pulse.sound || pulse.audio?.state === 'running';
  }

  function clearAlert() { pulse.fresh = []; pulse.cancels = []; paintAlert(); }
  function seen(orderId) {
    pulse.fresh = pulse.fresh.filter((o) => String(o.id) !== String(orderId));
    pulse.cancels = pulse.cancels.filter((o) => String(o.id) !== String(orderId));
    paintAlert();
  }

  /* المتصفّح لا يشغّل صوتًا قبل أن يلمس المستخدم الصفحة، فيُفتح عند أوّل
     ضغطة — ومنها ضغطة «دخول». */
  function unlockSound() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !pulse.sound) return;
    if (!pulse.audio) pulse.audio = new Ctx();
    if (pulse.audio.state === 'suspended') {
      pulse.audio.resume().then(() => { el.newBarHint.hidden = true; }).catch(() => {});
    }
  }
  document.addEventListener('pointerup', unlockSound, true);
  document.addEventListener('keydown', unlockSound, true);

  function chime() {
    const a = pulse.audio;
    if (!pulse.sound || !a || a.state !== 'running') return;
    [880, 1320].forEach((hz, i) => {
      const at = a.currentTime + i * 0.2;
      const tone = a.createOscillator(), level = a.createGain();
      tone.frequency.value = hz;
      level.gain.setValueAtTime(0.0001, at);
      level.gain.exponentialRampToValueAtTime(0.3, at + 0.03);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
      tone.connect(level).connect(a.destination);
      tone.start(at);
      tone.stop(at + 0.42);
    });
  }

  function paintSound() {
    const text = pulse.sound ? 'صوت تنبيه الطلبات يعمل' : 'صوت تنبيه الطلبات متوقّف';
    el.soundBtn.setAttribute('aria-pressed', String(pulse.sound));
    el.soundBtn.setAttribute('aria-label', text);
    el.soundBtn.title = text;
  }

  el.soundBtn.addEventListener('click', () => {
    pulse.sound = !pulse.sound;
    try { localStorage.setItem(SOUND_KEY, pulse.sound ? 'on' : 'off'); } catch { /* لا يمنع التبديل */ }
    paintSound();
    paintAlert();
    toast(el.soundBtn.title);
    if (pulse.sound) { unlockSound(); setTimeout(chime, 100); }   // يسمع ما سيسمعه
  });
  /* ومن عاد إلى اللسان لا ينتظر الدورة التالية */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pulse.clock) checkPulse();
  });
  el.newBarOpen.addEventListener('click', clearAlert);
  el.newBarClose.addEventListener('click', clearAlert);

  /* ------------------------------ الجلسة ------------------------------ */

  function showLogin() {
    screen++;
    stopPulse();
    el.app.hidden = true;
    el.login.hidden = false;
    state.me = null;
  }

  async function showApp() {
    el.login.hidden = true;
    el.app.hidden = false;

    /* الصلاحيات **قبل** كل شيء: التنقّل والصفحات تُبنى عليها */
    await refreshPerms();

    el.whoName.textContent = state.me.name;
    /* اسم المجموعة أدقّ من اسم الدور: «موظّف إسناد» لا «مدير عمليات» */
    el.whoRole.textContent = (state.group && state.group.name) || state.meta.roles[state.me.role];

    const isAgent = state.me.role === 'agent';
    el.availWrap.hidden = !isAgent;
    if (isAgent) el.availSelect.value = state.me.availability;

    await refreshShared();
    if (state.me.role === 'agent') {
      try { await refreshConsent(); renderGeoBar(); } catch { /* غير حرج */ }
    }
    await router();
    startPulse();
  }

  async function logout(silent) {
    try { if (!silent) await api('/auth/logout', { method: 'POST' }); } catch { /* تجاهل */ }
    geo.stop();
    state.loc = null;
    el.geoBar.hidden = true;
    state.me = null;
    location.hash = '';
    showLogin();
    if (!silent) toast('تم تسجيل الخروج');
  }

  el.logout.addEventListener('click', () => logout(false));

  el.availSelect.addEventListener('change', async (e) => {
    try {
      const { agent } = await api('/me/availability', { method: 'PATCH', body: { availability: e.target.value } });
      state.me = agent;
      toast('تم تحديث حالتك إلى: ' + state.meta.availability[agent.availability], 'ok');
    } catch (err) {
      toast(err.message, 'bad');
      e.target.value = state.me.availability;
    }
  });

  el.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = el.loginMsg;
    await submit(e.target, msg, async () => {
      const { agent } = await api('/auth/login', {
        method: 'POST',
        body: { username: e.target.username.value.trim(), password: e.target.password.value },
      });
      state.me = agent;
      e.target.reset();
      await showApp();
    });
  });

  /* أثناء الكتابة يختفي الشريط السفلي (انظر app.css). الحدثان يصعدان من أي
     حقل مهما أُعيد رسم الصفحة، فلا يحتاج الأمر ربطًا في كل شاشة. */
  const TYPEABLE = /^(INPUT|TEXTAREA|SELECT)$/;

  /*
   * تطبيع الأرقام مفوَّضٌ على المستند لا مربوطٌ في كل شاشة.
   *
   * كان يُربط داخل «طلب جديد» وحدها، فحقل نسبة العمولة في الإعدادات يحمل
   * `data-money` **بلا مستمع**: تُكتب فيه «٢٥» فتبقى عربيةً كما هي. الربط
   * في مكان واحد يعني أن أي شاشة تُضاف غدًا تأخذه بلا أن يتذكّرها أحد.
   */
  const oneDot = (v) => {
    const at = v.indexOf('.');
    return at < 0 ? v : v.slice(0, at + 1) + v.slice(at + 1).replace(/\./g, '');
  };
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches) return;
    if (el.matches('[data-block]')) normalise(el, (v) => v.replace(/[^0-9]/g, ''));
    else if (el.matches('[data-money]')) normalise(el, (v) => oneDot(v.replace(/[^0-9.]/g, '')));
  });

  /*
   * الشريط يعود **بعد مهلة قصيرة** لا في اللحظة نفسها.
   *
   * كان يعود على `focusout` فورًا، و`focusout` تقع عند **ضغط** الزرّ لا عند
   * رفعه: فيظهر الشريط الثابت بين الضغطة والرفعة، فتقع الرفعة عليه هو لا
   * على الزرّ، ولا يُولَد حدث النقر أصلًا. أي أن الموظّف يكتب النسبة ثم
   * يلمس «حفظ» **فلا يقع شيء**. قِيس: `mousedown` و`focus` يصلان الزرّ،
   * ثم لا `mouseup` ولا `click`.
   *
   * والمهلة تُلغى إن انتقل التركيز إلى حقل آخر، فلا يرفّ الشريط بين حقلين.
   */
  /*
   * الحقل الرقميّ ذو القيمة الافتراضية يُحدَّد كلُّه عند أوّل لمسة.
   *
   * «رسوم التوصيل» تأتي بـ«1.5» و«التحصيل» بـ«0». يلمس الموظّف الحقل
   * ويكتب «٢٢٫٧٥» فتصير **«022.75»**، و«١٫٥» تصير **«1.515»** — رقمٌ
   * معقول المظهر يُرسل ولا يُنتبه له. والقيمة الافتراضية نافعة (١٫٥ هي
   * الشائعة) فلا تُحذف، لكن أوّلَ ما يُكتب يحلّ محلّها لا يلتصق بها.
   */
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el.matches || !el.matches('[data-money], [data-block]')) return;
    if (!el.value) return;
    const pick = () => { if (document.activeElement === el) try { el.select(); } catch { /* لا يدعم */ } };
    pick();          // للانتقال بلوحة المفاتيح: لا مؤشّر يُوضع بعده
    setTimeout(pick, 0);   // وللّمس: المتصفّح يضع المؤشّر عند موضع اللمسة بعد `focus`
  });

  let typingOff = null;
  document.addEventListener('focusin', (e) => {
    if (!TYPEABLE.test(e.target.tagName)) return;
    clearTimeout(typingOff);
    document.body.classList.add('is-typing');
    hintEnterKeys(e.target.form);
  });
  document.addEventListener('focusout', (e) => {
    if (!TYPEABLE.test(e.target.tagName)) return;
    clearTimeout(typingOff);
    typingOff = setTimeout(() => document.body.classList.remove('is-typing'), 320);
  });

  /*
   * مفتاح الإدخال على لوحة الجوال.
   *
   * كان سبعة عشر حقلًا في نموذج الطلب بلا `enterkeyhint` إلّا اثنين: مفتاحٌ
   * لا يقول ما يفعل، وضغطُه لا يفعل شيئًا. والوسم وحده **وعدٌ لا وفاء له**
   * إن لم ينتقل التركيز فعلًا، فيُكتب عليه «التالي» ولا تالي.
   *
   * فالوسم يُحسب من موضع الحقل في نموذجه — آخرُ حقلٍ «إرسال» وما قبله
   * «التالي» — والضغط ينفّذ ما يعد به.
   */
  const fieldsOf = (form) => [...form.elements].filter((e) =>
    TYPEABLE.test(e.tagName) && e.type !== 'hidden' && !e.disabled && !e.readOnly && e.offsetParent);

  function hintEnterKeys(form) {
    if (!form || form.dataset.enterHinted) return;
    form.dataset.enterHinted = '1';
    const fields = fieldsOf(form);
    fields.forEach((f, i) => {
      /* السطر الجديد داخل مربّع النصّ حقٌّ لكاتبه: لا يُختطف Enter منه */
      if (f.tagName === 'TEXTAREA') return;
      if (!f.hasAttribute('enterkeyhint')) {
        f.setAttribute('enterkeyhint', i === fields.length - 1 ? 'send' : 'next');
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const el = e.target;
    if (!TYPEABLE.test(el.tagName) || el.tagName === 'TEXTAREA') return;
    const form = el.form;
    if (!form) return;
    const fields = fieldsOf(form);
    const at = fields.indexOf(el);
    if (at < 0 || at === fields.length - 1) return;   // الأخير يُرسل كالعادة
    e.preventDefault();
    fields[at + 1].focus();
    if (fields[at + 1].select) try { fields[at + 1].select(); } catch { /* ليس نصًّا */ }
  });

  window.addEventListener('hashchange', router);

  /* ---------------------------- التحديث الحيّ ---------------------------- */

  /* من لمس الشاشة للتوّ قد تكون إصبعه في طريقها إلى زرّ */
  let touched = -1e9;
  document.addEventListener('pointerdown', () => { touched = performance.now(); }, true);
  const justTouched = () => performance.now() - touched < 1500;

  /** أيُعاد رسمُ الصفحة كلِّها الآن بلا أن يُفسد على صاحبها شيئًا؟ */
  function busyHere() {
    if (el.modal.open || justTouched()) return true;
    const at = document.activeElement;
    if (el.view.contains(at) && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return true;
    const marked = getSelection();                 // ينسخ رقمًا أو عنوانًا
    return !marked.isCollapsed && el.view.contains(marked.anchorNode);
  }

  /* صفحاتُ الطلبات تضع في `state.reload` ما يجدّدها. يُسأل الخادم أوّلًا
     «هل تغيّر شيء؟»، وكلّ رابع دورةٍ تُجلب على كلّ حال: موقعُ الكابتن و«قبل
     دقيقتين» يتغيّران بلا تغيّرٍ في الطلب. */
  const LIVE_EVERY = 8000;
  let stampSeen = '', quietTurns = 0, ticking = false;

  async function liveTick() {
    if (!state.me || !state.reload || document.hidden || ticking) return;
    ticking = true;
    const mine = screen;
    try {
      const { stamp } = await api('/stamp');
      if (mine === screen && state.reload && (stamp !== stampSeen || ++quietTurns >= 4)) {
        if (await state.reload() !== false) { stampSeen = stamp; quietTurns = 0; }
      }
    } catch (err) {
      /* طلبٌ حُوّل عنه وهو مفتوح: لا تبقى أزرارُه أمامه */
      if (mine === screen && (err.status === 403 || err.status === 404) && location.hash.startsWith('#/orders/')) {
        toast('هذا الطلب لم يعد متاحًا لك', 'error');
        location.hash = '#/orders';
      }
    } finally { ticking = false; }
  }
  setInterval(liveTick, LIVE_EVERY);

  /* شاراتُ الأقسام في كلّ الصفحات */
  setInterval(async () => {
    if (!state.me || document.hidden || el.modal.open) return;
    try { await refreshShared(); } catch { /* تجاهل */ }
  }, 45000);

  /* الخريطة أسرع: الكابتن يرسل موضعه كلّ عشر ثوانٍ ما دام يسير */
  const mapTick = async () => {
    if (!state.me || document.hidden || el.modal.open || location.hash !== '#/live') return;
    try { await refreshLiveBoard(); } catch { /* يُعاد في دوره، والعقرب يقول منذ متى */ }
  };
  setInterval(mapTick, 10000);

  document.addEventListener('visibilitychange', () => { if (!document.hidden) { liveTick(); mapTick(); } });

  /* عقرب «حُدِّثت قبل …» يتحرّك كل عشر ثوانٍ ولو لم تصل بيانات جديدة، فلا
     يظن المدير أن ما أمامه لحظيّ وقد مضى عليه دقائق. */
  setInterval(tickLiveStamp, 10000);

  /* ------------------------------ الإقلاع ------------------------------ */

  (async function boot() {
    try {
      state.meta = await api('/meta');
    } catch {
      document.body.innerHTML = '<p style="padding:2rem;text-align:center">تعذّر الاتصال بالخادم.</p>';
      return;
    }
    try {
      const { agent } = await api('/auth/me');
      state.me = agent;
      await showApp();
    } catch {
      showLogin();
    }
  })();
})();
