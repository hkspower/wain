/* Sporta customer account page (standalone, no React build needed).
   Talks only to /api/customer.php, the same API the old React page used.
   Builds every element with textContent, never innerHTML, so nothing a
   customer or the server sends can run as code. */
(function () {
  'use strict';

  var API = '/api/customer.php?r=';
  var RETURN_OK = ['/checkout', '/cart', '/shop'];

  var COPY = {
    en: {
      bar: 'Delivered in Kuwait within 24 hours',
      shop: 'Shop', langBtn: 'العربية', terms_f: 'Terms', privacy_f: 'Privacy policy', contact_f: 'Contact us',
      pageTitle: 'Your Sporta account',
      title: 'Your Sporta account', register: 'Quick registration', login: 'Sign in',
      intro: 'Three details and you’re ready. Guest checkout is always available.',
      loginIntro: 'Welcome back. Sign in with your email and password.',
      name: 'Full name', email: 'Email address', phone: 'Kuwait mobile number',
      phoneHint: 'Optional. Enter eight digits after +965.', password: 'Password',
      passwordHint: 'At least 12 characters. You can paste a password from your password manager.',
      show: 'Show', hide: 'Hide', create: 'Create account', working: 'Please wait…',
      guest: 'Continue as a guest', have: 'Already have an account?', newHere: 'New to Sporta?',
      termsLead: 'By creating an account, you agree to our', terms: 'Terms', and: 'and', privacy: 'Privacy policy',
      welcome: 'Welcome,', success: 'Your account is ready and you’re signed in.', signedIn: 'You’re signed in securely.',
      cont: 'Continue shopping', checkout: 'Back to checkout', logout: 'Sign out',
      nameError: 'Enter your name using 2–80 characters.', emailError: 'Enter a valid email address.',
      phoneError: 'Enter a Kuwait mobile number starting with 5, 6 or 9.',
      passwordError: 'Use at least 12 characters for your password.',
      credentialsError: 'The email or password is incorrect. Please try again.',
      existingError: 'We couldn’t create this account. If you registered before, try signing in.',
      maybeExisting: 'You may already have an account with this email. Sign in, or choose “Forgot password?” below.',
      busyError: 'Too many attempts. Please wait a while and try again.', busyFor: 'Too many attempts. Please try again in {wait}.',
      unavailable: 'Accounts are temporarily unavailable. Please try again or continue as a guest.',
      support: 'Need help signing in? Contact Sporta', loading: 'Checking your session…',
      overview: 'Account overview', profile: 'Your details', profileHint: 'Keep your name current for future orders.',
      saveProfile: 'Save details', profileSaved: 'Your details were saved.',
      orders: 'Your orders', ordersHint: 'Orders placed while signed in appear here. Guest orders can be tracked with their order number.',
      ordersLoading: 'Loading your orders…', ordersError: 'We couldn’t load your orders.', retry: 'Try again',
      noOrders: 'No account orders yet.', moreOrders: 'Load more orders', trackOrder: 'Track order',
      viewInvoice: 'View invoice', returnOrder: 'Return or exchange', guestTrack: 'Track a guest order', items: 'Items',
      security: 'Password and security', currentPassword: 'Current password', newPassword: 'New password',
      confirmPassword: 'Confirm new password', changePassword: 'Change password',
      passwordChanged: 'Password changed. Please sign in again.', passwordMatch: 'The new passwords do not match.',
      forgotLink: 'Forgot password?', forgotTitle: 'Reset your password',
      forgotIntro: 'Enter your account email. If it matches an account, we’ll send a one-time reset link.',
      sendReset: 'Email reset link',
      resetSent: 'If this address has a Sporta account, a reset link has been requested. Check your inbox and spam folder.',
      resetTitle: 'Choose a new password', resetIntro: 'Use a new password of at least 12 characters.',
      resetButton: 'Save new password', resetDone: 'Password saved. Sign in with your new password.',
      resetInvalid: 'This reset link has expired or has already been used. Request a new one.',
      backLogin: 'Back to sign in', sessionExpired: 'Your sign-in has expired. Please sign in again.',
      verifiedOk: 'Thank you. Your email address is confirmed.',
      verifiedBad: 'This confirmation link has expired or was already used. Sign in to get a new one.',
      verifyNeeded: 'Please confirm your email address. We sent you a link when you registered.',
      verifyResend: 'Send the link again', verifySent: 'A new confirmation link is on its way. Check your inbox and spam folder.',
      verifyAlready: 'Your email address is already confirmed.',
      pay: { paid: 'Paid', pending: 'Pending payment', failed: 'Failed', review: 'Being confirmed', cashDue: 'Cash on delivery' },
      ful: { new: 'Received', pending: 'Received', processing: 'Being prepared', packed: 'Packed', ready: 'Ready',
        shipped: 'On the way', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
        canceled: 'Cancelled', returned: 'Returned', unfulfilled: 'Being prepared', fulfilled: 'Delivered' }
    },
    ar: {
      bar: 'توصيل داخل الكويت خلال ٢٤ ساعة',
      shop: 'المتجر', langBtn: 'English', terms_f: 'الشروط والأحكام', privacy_f: 'سياسة الخصوصية', contact_f: 'تواصل معنا',
      pageTitle: 'حسابك في سبورتا',
      title: 'حسابك في سبورتا', register: 'تسجيل سريع', login: 'تسجيل الدخول',
      intro: 'ثلاث بيانات وتكون جاهزًا. يمكنك دائمًا إتمام الشراء كزائر.',
      loginIntro: 'أهلًا بعودتك. سجّل الدخول ببريدك الإلكتروني وكلمة المرور.',
      name: 'الاسم الكامل', email: 'البريد الإلكتروني', phone: 'رقم الهاتف الكويتي',
      phoneHint: 'اختياري. أدخل ٨ أرقام بعد ‎+965.', password: 'كلمة المرور',
      passwordHint: '١٢ حرفًا على الأقل. يمكنك لصق كلمة المرور من مدير كلمات المرور.',
      show: 'إظهار', hide: 'إخفاء', create: 'إنشاء حساب', working: 'يرجى الانتظار…',
      guest: 'المتابعة كزائر', have: 'لديك حساب بالفعل؟', newHere: 'جديد في سبورتا؟',
      termsLead: 'بإنشاء الحساب، فإنك توافق على', terms: 'الشروط والأحكام', and: 'و', privacy: 'سياسة الخصوصية',
      welcome: 'أهلًا،', success: 'حسابك جاهز وتم تسجيل دخولك.', signedIn: 'أنت مسجّل الدخول بأمان.',
      cont: 'متابعة التسوق', checkout: 'العودة لإتمام الشراء', logout: 'تسجيل الخروج',
      nameError: 'أدخل اسمك من حرفين إلى ٨٠ حرفًا.', emailError: 'أدخل بريدًا إلكترونيًا صحيحًا.',
      phoneError: 'أدخل رقم هاتف كويتي يبدأ بالرقم ٥ أو ٦ أو ٩.',
      passwordError: 'استخدم ١٢ حرفًا على الأقل لكلمة المرور.',
      credentialsError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة. حاول مرة أخرى.',
      existingError: 'تعذّر إنشاء الحساب. إذا سجّلت من قبل، جرّب تسجيل الدخول.',
      maybeExisting: 'قد يكون لديك حساب بهذا البريد. سجّل الدخول، أو اختر «نسيت كلمة المرور؟» في الأسفل.',
      busyError: 'محاولات كثيرة. يرجى الانتظار قليلًا ثم المحاولة مجددًا.', busyFor: 'محاولات كثيرة. حاول مجددًا بعد {wait}.',
      unavailable: 'الحسابات غير متاحة مؤقتًا. حاول مجددًا أو تابع كزائر.',
      support: 'تحتاج مساعدة في الدخول؟ تواصل مع سبورتا', loading: 'جارٍ التحقق من جلستك…',
      overview: 'نظرة عامة على حسابك', profile: 'بياناتك', profileHint: 'حافظ على تحديث اسمك للطلبات القادمة.',
      saveProfile: 'حفظ البيانات', profileSaved: 'تم حفظ بياناتك.',
      orders: 'طلباتك', ordersHint: 'تظهر هنا الطلبات التي أُجريت أثناء تسجيل الدخول. يمكنك متابعة طلبات الزائر باستخدام رقم الطلب.',
      ordersLoading: 'جارٍ تحميل طلباتك…', ordersError: 'تعذّر تحميل طلباتك.', retry: 'إعادة المحاولة',
      noOrders: 'لا توجد طلبات مرتبطة بحسابك بعد.', moreOrders: 'تحميل المزيد من الطلبات', trackOrder: 'متابعة الطلب',
      viewInvoice: 'عرض الفاتورة', returnOrder: 'إرجاع أو استبدال', guestTrack: 'متابعة طلب زائر', items: 'المنتجات',
      security: 'كلمة المرور والأمان', currentPassword: 'كلمة المرور الحالية', newPassword: 'كلمة المرور الجديدة',
      confirmPassword: 'تأكيد كلمة المرور الجديدة', changePassword: 'تغيير كلمة المرور',
      passwordChanged: 'تم تغيير كلمة المرور. سجّل الدخول مرة أخرى.', passwordMatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
      forgotLink: 'نسيت كلمة المرور؟', forgotTitle: 'إعادة تعيين كلمة المرور',
      forgotIntro: 'أدخل بريد حسابك. إذا كان مرتبطًا بحساب، سنرسل رابطًا صالحًا لمرة واحدة.',
      sendReset: 'إرسال رابط الاستعادة',
      resetSent: 'إذا كان لهذا البريد حساب في سبورتا، فقد طُلب رابط الاستعادة. تحقّق من صندوق الوارد والبريد غير المرغوب.',
      resetTitle: 'اختر كلمة مرور جديدة', resetIntro: 'استخدم كلمة مرور جديدة من ١٢ حرفًا على الأقل.',
      resetButton: 'حفظ كلمة المرور الجديدة', resetDone: 'تم حفظ كلمة المرور. سجّل الدخول بكلمتك الجديدة.',
      resetInvalid: 'انتهت صلاحية رابط الاستعادة أو استُخدم بالفعل. اطلب رابطًا جديدًا.',
      backLogin: 'العودة لتسجيل الدخول', sessionExpired: 'انتهت صلاحية تسجيل دخولك. سجّل الدخول مرة أخرى.',
      verifiedOk: 'شكرًا لك. تم تأكيد بريدك الإلكتروني.',
      verifiedBad: 'انتهت صلاحية رابط التأكيد أو استُخدم من قبل. سجّل الدخول لطلب رابط جديد.',
      verifyNeeded: 'يرجى تأكيد بريدك الإلكتروني. أرسلنا لك رابطًا عند التسجيل.',
      verifyResend: 'إرسال الرابط مرة أخرى', verifySent: 'تم إرسال رابط تأكيد جديد. تحقّق من صندوق الوارد والبريد غير المرغوب.',
      verifyAlready: 'بريدك الإلكتروني مؤكد بالفعل.',
      pay: { paid: 'مدفوع', pending: 'بانتظار الدفع', failed: 'فشل', review: 'قيد التأكيد', cashDue: 'الدفع عند الاستلام' },
      ful: { new: 'تم الاستلام', pending: 'تم الاستلام', processing: 'قيد التجهيز', packed: 'تم التغليف', ready: 'جاهز',
        shipped: 'في الطريق', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التوصيل', cancelled: 'ملغي',
        canceled: 'ملغي', returned: 'مُرجع', unfulfilled: 'قيد التجهيز', fulfilled: 'تم التوصيل' }
    }
  };

  /* ---------- language ---------- */
  function pickLang() {
    var q = new URLSearchParams(location.search).get('lang');
    if (q === 'ar' || q === 'en') { try { localStorage.setItem('lang', q); } catch (e) {} return q; }
    var s = null;
    try { s = localStorage.getItem('lang'); } catch (e) {}
    return s === 'en' ? 'en' : 'ar';
  }
  var lang = pickLang();
  function T() { return COPY[lang]; }

  /* ---------- state ---------- */
  var params = new URLSearchParams(location.search);
  var mode = ['login', 'forgot', 'reset'].indexOf(params.get('mode')) >= 0 ? params.get('mode') : 'register';
  var returnTo = RETURN_OK.indexOf(params.get('returnTo')) >= 0 ? params.get('returnTo') : '/shop';
  var verified = params.get('verified');
  var resetToken = '';
  try { resetToken = new URLSearchParams(location.hash.slice(1)).get('token') || ''; } catch (e) {}
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);

  var S = {
    loading: true, user: null, created: false, busy: false, showPw: false,
    error: '', message: '', fieldErr: {},
    form: { name: '', email: '', password: '' },
    pw: { current: '', next: '', confirm: '' },
    profName: '', profPhone: '',
    orders: { status: 'idle', rows: [], page: 0, hasMore: false },
    verifyMsg: '', wait: 0
  };
  if (verified === '1') S.message = 'verifiedOk';
  if (verified === '0') S.error = 'verifiedBad';

  /* ---------- helpers ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') el.textContent = v;
      else if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      else el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }
  var emailOk = function (e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()); };
  var pwOk = function (p) { return Array.from(p).length >= 12 && p.length <= 128; };
  function digits(v) {
    return String(v || '').replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }
  function phoneNorm(v) {
    var t = digits(v).replace(/\D/g, '');
    if (t.indexOf('00965') === 0) t = t.slice(5); else if (t.length > 8 && t.indexOf('965') === 0) t = t.slice(3);
    return t.slice(0, 8);
  }
  var phoneOk = function (p) { return /^[569]\d{7}$/.test(p); };
  function money(n) {
    try {
      return new Intl.NumberFormat(lang === 'ar' ? 'ar-KW' : 'en-KW',
        { style: 'currency', currency: 'KWD', minimumFractionDigits: 3, maximumFractionDigits: 3, numberingSystem: 'latn' }).format(n);
    } catch (e) { return Number(n).toFixed(3) + ' KWD'; }
  }
  function date(s) {
    var d = new Date(String(s || '').replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-KW' : 'en-KW', { dateStyle: 'medium' }).format(d); } catch (e) { return ''; }
  }
  /* "15 minutes", "ساعتين": the wait the server named, in the page's language */
  function waitText(seconds) {
    var n = Math.max(1, Math.ceil(seconds / 60)), hours = n > 60;
    if (hours) n = Math.ceil(n / 60);
    if (lang === 'en') return n + (hours ? ' hour' : ' minute') + (n === 1 ? '' : 's');
    var w = hours ? ['ساعة واحدة', 'ساعتين', 'ساعات', 'ساعة'] : ['دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة'];
    if (n <= 2) return w[n - 1];
    return String(n).replace(/\d/g, function (d) { return String.fromCharCode(0x0660 + Number(d)); }) + ' ' + (n <= 10 ? w[2] : w[3]);
  }
  function msgFor(token) {
    var t = T();
    if (token === 'too_many_attempts' && S.wait > 0) return t.busyFor.replace('{wait}', waitText(S.wait));
    var map = {
      invalid_name: t.nameError, invalid_email: t.emailError, invalid_phone: t.phoneError,
      invalid_password: t.passwordError, invalid_credentials: t.credentialsError,
      account_not_created: t.existingError, too_many_attempts: t.busyError,
      invalid_token: t.resetInvalid, expired_token: t.resetInvalid, invalid_reset_token: t.resetInvalid,
      session_expired: t.sessionExpired, verifiedBad: t.verifiedBad, maybe_existing: t.maybeExisting
    };
    return map[token] || t.unavailable;
  }

  /* ---------- API ---------- */
  function api(route, body) {
    var opts = {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Sporta-Customer': '1' }
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    if (ctrl) { opts.signal = ctrl.signal; setTimeout(function () { ctrl.abort(); }, 20000); }
    return fetch(API + route, opts).then(function (res) {
      var ct = res.headers.get('content-type') || '';
      if (ct.indexOf('application/json') < 0) { var e0 = new Error('unavailable'); e0.token = 'unavailable'; throw e0; }
      return res.json().then(function (data) {
        if (!res.ok || (data && data.error)) {
          var e = new Error((data && data.error) || 'unavailable'); e.token = (data && data.error) || 'unavailable';
          e.wait = Number(data && data.retry_after) || 0; throw e;
        }
        return data;
      }, function () { var e2 = new Error('unavailable'); e2.token = 'unavailable'; throw e2; });
    }, function () { var e3 = new Error('unavailable'); e3.token = 'unavailable'; throw e3; });
  }
  function isUser(u) { return u && typeof u.name === 'string' && typeof u.email === 'string'; }

  /* ---------- navigation inside the page ---------- */
  function setMode(m) {
    mode = m;
    var q = new URLSearchParams();
    if (m !== 'register') q.set('mode', m);
    if (returnTo !== '/shop') q.set('returnTo', returnTo);
    var qs = q.toString();
    history.replaceState(history.state, '', location.pathname + (qs ? '?' + qs : ''));
    S.form.password = ''; S.pw = { current: '', next: '', confirm: '' };
    S.showPw = false; S.fieldErr = {}; S.error = ''; S.message = '';
    render();
    focusHeading();
  }
  function focusHeading() {
    var h1 = document.getElementById('acc-title');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: false }); }
  }
  function focusField(id) { var el = document.getElementById(id); if (el) el.focus(); }

  /* ---------- actions ---------- */
  function run(fn) {
    if (S.busy) return;
    S.busy = true; S.error = ''; S.message = ''; render();
    Promise.resolve().then(fn).catch(function (e) {
      S.error = (e && e.token) || 'unavailable'; S.wait = (e && e.wait) || 0;
    }).then(function () { S.busy = false; render(); });
  }

  function submitAuth(ev) {
    ev.preventDefault();
    var t = T(), f = S.form, err = {};
    if (mode === 'register' && (f.name.trim().length < 2 || f.name.trim().length > 80)) err.name = 'nameError';
    if (!emailOk(f.email)) err.email = 'emailError';
    if (mode === 'register' ? !pwOk(f.password) : !f.password) err.password = 'passwordError';
    S.fieldErr = err;
    var keys = Object.keys(err);
    if (keys.length) { render(); focusField('acc-' + keys[0]); return; }
    run(function () {
      var body = { email: f.email.trim().toLowerCase(), password: f.password };
      if (mode === 'register') body.name = f.name.trim();
      return api(mode === 'register' ? 'register' : 'login', body).then(function (u) {
        if (!isUser(u)) { var e = new Error('unavailable'); e.token = 'unavailable'; throw e; }
        var done = function () {
          S.created = mode === 'register'; S.form = { name: '', email: '', password: '' }; S.showPw = false;
          setUser(u);
        };
        if (mode !== 'register') return done();
        // The server answers an address that already has an account exactly like a new one, but signs nobody in (and
        // emails the owner). So ask who is signed in before saying welcome: nobody means "sign in instead".
        // Only a `me` that answers with THIS address shows the account as signed in. A failed answer or another address is the
        // "maybe existing" case: nothing is shown as signed in, and the address is kept.
        return api('me').then(function (me) { return isUser(me) && String(me.email).toLowerCase() === String(u.email).toLowerCase() ? me : null; }, function () { return null; }).then(function (me) {
          if (me) return done();
          setMode('login'); S.error = 'maybe_existing';
        });
      }, function (e) { S.form.password = ''; throw e; });
    });
  }

  function submitForgot(ev) {
    ev.preventDefault();
    if (!emailOk(S.form.email)) { S.fieldErr = { email: 'emailError' }; render(); focusField('acc-email'); return; }
    run(function () {
      return api('forgot_password', { email: S.form.email.trim().toLowerCase() }).then(function () { S.message = 'resetSent'; });
    });
  }

  function submitReset(ev) {
    ev.preventDefault();
    var t = T();
    if (!resetToken) { S.error = 'invalid_token'; render(); return; }
    if (!pwOk(S.pw.next)) { S.fieldErr = { next: 'passwordError' }; render(); focusField('acc-new'); return; }
    if (S.pw.next !== S.pw.confirm) { S.fieldErr = { confirm: 'passwordMatch' }; render(); focusField('acc-confirm'); return; }
    run(function () {
      return api('reset_password', { token: resetToken, password: S.pw.next }).then(function () {
        resetToken = ''; S.user = null; S.pw = { current: '', next: '', confirm: '' };
        mode = 'login'; setMode('login'); S.message = 'resetDone';
      });
    });
  }

  function submitProfile(ev) {
    ev.preventDefault();
    var name = S.profName.trim();
    if (name.length < 2 || name.length > 80) { S.error = 'invalid_name'; render(); return; }
    if (S.profPhone && !phoneOk(S.profPhone)) { S.error = 'invalid_phone'; render(); return; }
    run(function () {
      return api('profile', { name: name, phone: S.profPhone }).then(function (u) {
        if (isUser(u)) { S.user = Object.assign({}, S.user, u); S.profName = u.name; S.profPhone = phoneNorm(u.phone); }
        S.message = 'profileSaved';
      }, function (e) { if (e.token === 'not_authenticated') { S.user = null; e.token = 'session_expired'; } throw e; });
    });
  }

  function submitChange(ev) {
    ev.preventDefault();
    var t = T();
    if (!S.pw.current) { S.fieldErr = { current: 'credentialsError' }; render(); focusField('acc-current'); return; }
    if (!pwOk(S.pw.next)) { S.fieldErr = { next: 'passwordError' }; render(); focusField('acc-new'); return; }
    if (S.pw.next !== S.pw.confirm) { S.fieldErr = { confirm: 'passwordMatch' }; render(); focusField('acc-confirm'); return; }
    run(function () {
      return api('change_password', { current_password: S.pw.current, new_password: S.pw.next }).then(function () {
        S.user = null; S.pw = { current: '', next: '', confirm: '' };
        setMode('login'); S.message = 'passwordChanged';
      }, function (e) { S.pw.current = ''; throw e; });
    });
  }

  function logout() {
    run(function () {
      return api('logout', {}).then(function () {
        S.user = null; S.created = false; S.orders = { status: 'idle', rows: [], page: 0, hasMore: false };
        setMode('login');
      });
    });
  }

  function resendVerify() {
    run(function () {
      return api('verify_resend', {}).then(function (r) {
        if (r && r.already) { S.user.email_verified = true; S.verifyMsg = 'verifyAlready'; }
        else S.verifyMsg = 'verifySent';
      }, function (e) { if (e.token === 'not_authenticated') { S.user = null; e.token = 'session_expired'; } throw e; });
    });
  }

  function setUser(u) {
    S.user = u; S.profName = u.name || ''; S.profPhone = phoneNorm(u.phone || '');
    loadOrders(1);
  }

  function loadOrders(page) {
    if (!S.user) return;
    S.orders.status = page === 1 ? 'loading' : 'more';
    if (page === 1) S.orders.rows = [];
    render();
    api('orders' + (page > 1 ? '&page=' + page : '')).then(function (d) {
      if (!d || !Array.isArray(d.orders)) throw new Error('unavailable');
      S.orders = { status: 'ready', rows: page === 1 ? d.orders : S.orders.rows.concat(d.orders), page: d.page, hasMore: !!d.has_more };
    }).catch(function (e) {
      if (e && e.token === 'not_authenticated') { S.user = null; S.error = 'session_expired'; mode = mode === 'register' ? 'login' : mode; }
      else S.orders.status = page === 1 ? 'error' : 'more-error';
    }).then(render);
  }

  /* ---------- view pieces ---------- */
  function field(id, label, input, errKey, hint) {
    var err = S.fieldErr[errKey];
    if (err) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id + '-err'); }
    else if (hint) input.setAttribute('aria-describedby', id + '-hint');
    return h('div', { class: 'field' },
      h('label', { for: id, text: label }), input,
      err ? h('p', { class: 'ferr', id: id + '-err', text: T()[err] || err }) : (hint ? h('p', { class: 'hint', id: id + '-hint', text: hint }) : null));
  }
  function bindText(obj, key, clearKey) {
    return function (e) { obj[key] = e.target.value; if (clearKey) S.fieldErr[clearKey] = ''; S.error = ''; S.message = ''; clearAlerts(); };
  }
  function clearAlerts() {
    var a = document.querySelectorAll('#acc-root .alert'); for (var i = 0; i < a.length; i++) a[i].remove();
  }
  function emailInput(id) {
    return h('input', { id: id, name: 'email', type: 'email', dir: 'ltr', autocomplete: 'email', inputmode: 'email',
      autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', required: true, maxlength: '254',
      value: S.form.email, oninput: bindText(S.form, 'email', 'email') });
  }
  function newPwFields() {
    var t = T();
    return [
      field('acc-new', t.newPassword, h('input', { id: 'acc-new', type: 'password', autocomplete: 'new-password', required: true,
        minlength: '12', maxlength: '128', value: S.pw.next, oninput: bindText(S.pw, 'next', 'next') }), 'next', t.passwordHint),
      field('acc-confirm', t.confirmPassword, h('input', { id: 'acc-confirm', type: 'password', autocomplete: 'new-password', required: true,
        minlength: '12', maxlength: '128', value: S.pw.confirm, oninput: bindText(S.pw, 'confirm', 'confirm') }), 'confirm')
    ];
  }
  function alerts() {
    var out = [];
    if (S.error) out.push(h('p', { class: 'alert err', role: 'alert', text: msgFor(S.error) }));
    if (S.message) out.push(h('p', { class: 'alert ok', role: 'status', text: T()[S.message] || '' }));
    return out;
  }
  function submitBtn(label) {
    return h('button', { type: 'submit', class: 'btn btn-primary', text: S.busy ? T().working : label });
  }

  function viewAuth() {
    var t = T(), f = S.form, reg = mode === 'register';
    var pwInput = h('input', { id: 'acc-password', name: 'password', type: S.showPw ? 'text' : 'password',
      autocomplete: reg ? 'new-password' : 'current-password', required: true, maxlength: '128',
      value: f.password, oninput: bindText(f, 'password', 'password') });
    var pwErr = S.fieldErr.password;
    if (pwErr) { pwInput.setAttribute('aria-invalid', 'true'); pwInput.setAttribute('aria-describedby', 'acc-password-err'); }
    else if (reg) pwInput.setAttribute('aria-describedby', 'acc-password-hint');
    var form = h('form', { novalidate: true, onsubmit: submitAuth, 'aria-busy': S.busy ? 'true' : 'false' },
      h('fieldset', { disabled: S.busy },
        reg ? field('acc-name', t.name, h('input', { id: 'acc-name', name: 'name', autocomplete: 'name', required: true,
          maxlength: '80', value: f.name, oninput: bindText(f, 'name', 'name') }), 'name') : null,
        field('acc-email', t.email, emailInput('acc-email'), 'email'),
        h('div', { class: 'field' },
          h('label', { for: 'acc-password', text: t.password }),
          h('div', { class: 'pw' }, pwInput,
            h('button', { type: 'button', class: 'btn btn-ghost', 'aria-pressed': S.showPw ? 'true' : 'false',
              onmousedown: function (e) { e.preventDefault(); },
              onclick: function () { S.showPw = !S.showPw; var p = document.getElementById('acc-password'); p.type = S.showPw ? 'text' : 'password'; this.textContent = S.showPw ? t.hide : t.show; this.setAttribute('aria-pressed', S.showPw ? 'true' : 'false'); p.focus(); },
              text: S.showPw ? t.hide : t.show })),
          pwErr ? h('p', { class: 'ferr', id: 'acc-password-err', text: T()[pwErr] || pwErr }) : (reg ? h('p', { class: 'hint', id: 'acc-password-hint', text: t.passwordHint }) : null)),
        reg ? h('p', { class: 'terms' }, t.termsLead + ' ', h('a', { href: '/terms', text: t.terms }), ' ' + t.and + ' ',
          h('a', { href: '/privacy', text: t.privacy }), '.') : null,
        submitBtn(reg ? t.create : t.login)));
    return [
      h('p', { class: 'intro', text: reg ? t.intro : t.loginIntro }),
      form,
      h('div', { class: 'links' },
        mode === 'login' ? h('button', { type: 'button', class: 'linkbtn', onclick: function () { setMode('forgot'); }, text: t.forgotLink }) : null,
        h('p', { class: 'switch' }, (reg ? t.have : t.newHere) + ' ',
          h('button', { type: 'button', class: 'linkbtn', disabled: S.busy, onclick: function () { setMode(reg ? 'login' : 'register'); }, text: reg ? t.login : t.register })),
        h('a', { href: returnTo, text: t.guest }),
        h('a', { href: '/contact', text: t.support }))
    ];
  }

  function viewForgot() {
    var t = T();
    return [
      h('p', { class: 'intro', text: t.forgotIntro }),
      h('form', { novalidate: true, onsubmit: submitForgot },
        h('fieldset', { disabled: S.busy }, field('acc-email', t.email, emailInput('acc-email'), 'email'), submitBtn(t.sendReset))),
      h('div', { class: 'links' }, h('button', { type: 'button', class: 'linkbtn', onclick: function () { setMode('login'); }, text: t.backLogin }))
    ];
  }

  function viewReset() {
    var t = T();
    return [
      h('p', { class: 'intro', text: t.resetIntro }),
      resetToken
        ? h('form', { novalidate: true, onsubmit: submitReset }, h('fieldset', { disabled: S.busy }, newPwFields(), submitBtn(t.resetButton)))
        : (S.error ? null : h('p', { class: 'alert err', role: 'alert', text: t.resetInvalid })),
      h('div', { class: 'links' }, h('button', { type: 'button', class: 'linkbtn', onclick: function () { setMode('forgot'); }, text: t.forgotLink }))
    ];
  }

  function viewOrders() {
    var t = T(), o = S.orders, kids = [];
    if (o.status === 'loading') kids.push(h('p', { role: 'status', text: t.ordersLoading }));
    if (o.status === 'error') kids.push(h('div', { role: 'alert' }, h('p', { text: t.ordersError }),
      h('button', { type: 'button', class: 'linkbtn', onclick: function () { loadOrders(1); }, text: t.retry })));
    if (o.status === 'ready' && !o.rows.length) kids.push(h('p', { class: 'muted', text: t.noOrders }));
    if (o.rows.length) {
      kids.push(h('ol', { class: 'orders' }, o.rows.map(function (r) {
        var id = String(r.track_id || ''), enc = encodeURIComponent(id);
        var payKey = r.payment_status === 'pending' && r.payment_method === 'cod' ? 'cashDue' : r.payment_status;
        var items = Array.isArray(r.items) ? r.items.map(function (it) {
          var nm = lang === 'ar' ? (it.name_ar || it.name_en) : (it.name_en || it.name_ar);
          return (it.qty || 1) + ' × ' + (nm || '');
        }).join(' · ') : '';
        return h('li', null,
          h('div', { class: 'o-head' },
            h('div', null, h('strong', { class: 'o-id', dir: 'ltr', text: id }), h('span', { text: date(r.created_at) })),
            h('strong', { text: money(Number(r.amount || 0)) })),
          h('div', { class: 'chips' },
            h('span', { text: t.pay[payKey] || String(r.payment_status || '').replace(/_/g, ' ') }),
            r.fulfilment_status ? h('span', { text: t.ful[r.fulfilment_status] || String(r.fulfilment_status).replace(/_/g, ' ') }) : null),
          items ? h('p', { class: 'o-items', text: t.items + ': ' + items }) : null,
          h('div', { class: 'o-links' },
            h('a', { href: '/track?trackid=' + enc, text: t.trackOrder }),
            h('a', { href: '/invoice/' + enc, text: t.viewInvoice }),
            h('a', { href: '/returns?trackid=' + enc, text: t.returnOrder })));
      })));
    }
    if (o.status === 'more-error') kids.push(h('p', { role: 'alert', text: t.ordersError }));
    if (o.hasMore && ['ready', 'more', 'more-error'].indexOf(o.status) >= 0) {
      kids.push(h('button', { type: 'button', class: 'btn btn-ghost', disabled: o.status === 'more',
        onclick: function () { loadOrders(o.page + 1); }, text: o.status === 'more' ? t.ordersLoading : t.moreOrders }));
    }
    return h('section', { class: 'panel', 'aria-labelledby': 'acc-orders-title' },
      h('div', { class: 'sec-head' }, h('h2', { id: 'acc-orders-title', text: t.orders }), h('a', { href: '/track', text: t.guestTrack })),
      h('p', { class: 'muted', text: t.ordersHint }), kids);
  }

  function viewDashboard() {
    var t = T(), u = S.user;
    var phoneInput = h('input', { id: 'acc-phone', dir: 'ltr', inputmode: 'tel', autocomplete: 'tel-national', maxlength: '20',
      value: S.profPhone, 'aria-describedby': 'acc-phone-hint',
      oninput: function (e) { S.profPhone = phoneNorm(e.target.value); e.target.value = S.profPhone; S.error = ''; S.message = ''; clearAlerts(); } });
    var verifyBox = null;
    if (u.email_verified === false || S.verifyMsg) {
      verifyBox = h('div', { class: 'verify' },
        h('p', { text: S.verifyMsg ? t[S.verifyMsg] : t.verifyNeeded }),
        !S.verifyMsg ? h('button', { type: 'button', class: 'btn btn-ghost', disabled: S.busy, onclick: resendVerify, text: S.busy ? t.working : t.verifyResend }) : null);
    }
    return [
      h('div', { class: 'dash-head' },
        h('div', null, h('p', { text: S.created ? t.success : t.signedIn }), h('p', { class: 'email', dir: 'ltr', text: u.email })),
        h('div', { class: 'dash-actions' },
          h('a', { class: 'btn btn-primary', href: returnTo, text: returnTo === '/checkout' ? t.checkout : t.cont }),
          h('button', { type: 'button', class: 'linkbtn', disabled: S.busy, onclick: logout, text: S.busy ? t.working : t.logout }))),
      verifyBox,
      h('div', { class: 'grid' },
        viewOrders(),
        h('div', { class: 'side' },
          h('section', { class: 'panel', 'aria-labelledby': 'acc-profile-title' },
            h('h2', { id: 'acc-profile-title', text: t.profile }),
            h('p', { class: 'muted', text: t.profileHint }),
            h('form', { novalidate: true, onsubmit: submitProfile },
              h('fieldset', { disabled: S.busy },
                field('acc-pname', t.name, h('input', { id: 'acc-pname', autocomplete: 'name', maxlength: '80', required: true,
                  value: S.profName, oninput: bindText(S, 'profName') })),
                h('div', { class: 'field' }, h('span', { class: 'label', text: t.email }), h('p', { class: 'ro', dir: 'ltr', text: u.email })),
                h('div', { class: 'field' },
                  h('label', { for: 'acc-phone', text: t.phone }),
                  h('div', { class: 'phone' }, h('span', { 'aria-hidden': 'true', text: '+965' }), phoneInput),
                  h('p', { class: 'hint', id: 'acc-phone-hint', text: t.phoneHint })),
                submitBtn(t.saveProfile)))),
          h('section', { class: 'panel', 'aria-labelledby': 'acc-sec-title' },
            h('h2', { id: 'acc-sec-title', text: t.security }),
            h('form', { novalidate: true, onsubmit: submitChange },
              h('fieldset', { disabled: S.busy },
                field('acc-current', t.currentPassword, h('input', { id: 'acc-current', type: 'password', autocomplete: 'current-password',
                  required: true, value: S.pw.current, oninput: bindText(S.pw, 'current', 'current') }), 'current'),
                newPwFields(),
                submitBtn(t.changePassword))))))
    ];
  }

  /* ---------- render ---------- */
  function chrome() {
    var t = T();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t.pageTitle + ' — Sporta';
    var set = function (id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt; };
    set('acc-bar', t.bar); set('acc-shop', t.shop); set('acc-f-terms', t.terms_f);
    set('acc-f-privacy', t.privacy_f); set('acc-f-contact', t.contact_f);
    var lb = document.getElementById('acc-lang');
    if (lb) { lb.textContent = t.langBtn; lb.setAttribute('lang', lang === 'ar' ? 'en' : 'ar'); }
  }

  function render() {
    chrome();
    var t = T(), root = document.getElementById('acc-root');
    if (!root) return;
    var active = document.activeElement && document.activeElement.id;
    var dash = !!S.user && mode !== 'forgot' && mode !== 'reset';
    var heading = dash ? t.welcome + ' ' + S.user.name
      : mode === 'forgot' ? t.forgotTitle : mode === 'reset' ? t.resetTitle : mode === 'register' ? t.register : t.login;
    var body = S.loading ? [h('p', { role: 'status', text: t.loading })]
      : dash ? viewDashboard() : mode === 'forgot' ? viewForgot() : mode === 'reset' ? viewReset() : viewAuth();
    var card = h('section', { class: 'card' + (dash ? ' wide' : ''), 'aria-labelledby': 'acc-title' },
      h('p', { class: 'brand', text: 'SPORTA / ' + (dash ? t.overview : t.title) }),
      h('h1', { id: 'acc-title', text: heading }),
      alerts(), body);
    root.replaceChildren(card);
    if (active) { var el = document.getElementById(active); if (el && el.focus) el.focus(); }
  }

  /* ---------- start ---------- */
  document.getElementById('acc-lang').addEventListener('click', function () {
    lang = lang === 'ar' ? 'en' : 'ar';
    try { localStorage.setItem('lang', lang); } catch (e) {}
    render();
  });

  render();
  api('me').then(function (u) {
    if (isUser(u)) setUser(u);
  }).catch(function () {
    if (!S.error) S.error = 'unavailable';
  }).then(function () {
    S.loading = false;
    if (S.error === 'verifiedBad' && !S.user && mode === 'register') mode = 'login';
    render();
  });
})();
