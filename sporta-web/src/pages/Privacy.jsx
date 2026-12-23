import LegalPage from '../components/LegalPage'

// The list of collected data is taken from what the checkout form and the cart
// actually store, not from a template. If a field is added to checkout, it
// belongs in section 1 here — a privacy policy that under-declares is worse
// than none, because it is a specific false statement rather than a silence.
const UPDATED = '2026-12-23'

const INTRO = {
  en: 'This explains what Sporta collects when you shop with us, why, and what we never collect.',
  ar: 'توضّح هذه الصفحة ما تجمعه سبورتا عند الشراء منّا، ولماذا، وما لا نجمعه إطلاقًا.',
}

const SECTIONS = [
  {
    h: { en: '1. What we collect', ar: '١. ما الذي نجمعه' },
    p: [{
      en: 'To deliver an order we ask only for what a driver needs to reach you:',
      ar: 'لتوصيل الطلب نطلب فقط ما يحتاجه المندوب للوصول إليك:',
    }],
    list: [
      { en: 'Your name and mobile number', ar: 'الاسم ورقم الهاتف' },
      { en: 'Your delivery address — governorate, area, block, street and building', ar: 'عنوان التوصيل — المحافظة والمنطقة والقطعة والشارع والبناية' },
      { en: 'What you ordered, the amount paid, and the payment reference the bank returns', ar: 'محتوى الطلب والمبلغ المدفوع والرقم المرجعي الذي يعيده البنك' },
    ],
  },
  {
    h: { en: '2. What we never collect', ar: '٢. ما لا نجمعه إطلاقًا' },
    p: [{
      callout: true,
      en: 'We never see or store your card number, KNET PIN, CVV or expiry date. Those are entered on the Commercial Bank of Kuwait’s own payment page. What comes back to us is a payment reference and whether the payment succeeded — nothing that could be used to charge your card again.',
      ar: 'لا نطّلع على رقم بطاقتك أو الرقم السري لكي نت أو رمز CVV أو تاريخ الانتهاء، ولا نخزّنها. فهذه تُدخل في صفحة الدفع لدى البنك التجاري الكويتي، وكل ما يصلنا هو رقم مرجعي ونتيجة العملية — ولا شيء يمكن استخدامه لخصم مبلغ آخر من بطاقتك.',
    }, {
      en: 'We do not sell or rent your data to anyone, and the site loads no third-party analytics. Advertising pixels from Meta (Facebook) and TikTok are loaded only if you accept them when the site asks you; if you decline, they are not loaded. Section 5 says what they set.',
      ar: 'لا نبيع بياناتك ولا نؤجّرها لأي جهة، ولا يحمّل الموقع أدوات تحليلات من أطراف خارجية. وتُحمَّل بكسلات الإعلانات من ميتا (فيسبوك) وتيك توك فقط إذا وافقت عليها عندما يسألك الموقع؛ وإذا رفضتها فلن تُحمَّل. ويذكر القسم ٥ ما تضعه.',
    }],
  },
  {
    h: { en: '3. Why we hold it', ar: '٣. لماذا نحتفظ بها' },
    p: [{
      en: 'Your details are used to fulfil and deliver your order, to handle a return or exchange, and to answer you if you contact us about it. We keep order records as long as we need them for accounting and for the returns period.',
      ar: 'تُستخدم بياناتك لتجهيز طلبك وتوصيله، ولمعالجة الإرجاع أو الاستبدال، وللرد عليك عند تواصلك بشأنه. ونحتفظ بسجلات الطلبات بالمدة اللازمة للأغراض المحاسبية ولفترة الإرجاع.',
    }],
  },
  {
    h: { en: '4. Who else sees it', ar: '٤. من يطّلع عليها أيضًا' },
    p: [{
      en: 'Only those who have to: the delivery driver bringing your order, and our payment provider, which receives the amount and a reference so the transaction can be processed. We may also disclose information where the law requires it.',
      ar: 'فقط من يلزم اطّلاعه: مندوب التوصيل الذي يوصل طلبك، ومزوّد خدمة الدفع الذي يستلم المبلغ والرقم المرجعي لإتمام العملية. وقد نُفصح عن معلومات عندما يوجب القانون ذلك.',
    }, {
      // The Sporta AI chat is a data flow of its own, and a customer with a failed payment is the one likely to
      // paste a card into it. The server removes card numbers, security codes and expiry dates before anything is
      // handed on (assistant_redact in dropin/php-store/assistant.php); this says so, and says where the text goes.
      en: 'If you use the Sporta AI chat, what you type is read by an automated assistant on our server. When a question needs a person — a payment problem, a cancellation, a complaint — the text of your message is passed by our automation service to our customer-service mailbox. Card numbers, security codes, expiry dates and one-time codes are removed before anything is passed on, and you should never type them into the chat. If you mark an answer as not helpful, we keep that question and answer, without your name, to improve the answers; card numbers, codes, e-mail addresses, order numbers and phone numbers are removed first. The same assistant may answer you when you message us on WhatsApp; if you ask for a person there, your message and number are sent to our customer-service mailbox.',
      ar: 'وإذا استخدمت محادثة سبورتا AI فإن ما تكتبه يقرؤه مساعد آلي على خادمنا. وعندما يحتاج سؤالك إلى موظف — كمشكلة في الدفع أو طلب إلغاء أو شكوى — تنقل خدمة الأتمتة لدينا نص رسالتك إلى بريد خدمة العملاء. نحذف أرقام البطاقات ورموز الأمان وتواريخ الانتهاء ورموز التحقق قبل نقل أي شيء، ولا ينبغي أن تكتبها في المحادثة أصلًا. وإذا قيّمت ردًّا بأنه غير مفيد نحتفظ بالسؤال والرد، دون اسمك، لتحسين الإجابات، بعد حذف أرقام البطاقات والرموز والبريد الإلكتروني وأرقام الطلبات والهواتف. وقد يرد عليك المساعد نفسه عندما تراسلنا على واتساب، وإذا طلبت التحدث مع موظف هناك تصل رسالتك ورقمك إلى بريد خدمة العملاء.',
    }],
  },
  {
    h: { en: '5. Cookies, and what stays in your own browser', ar: '٥. الكوكيز وما يبقى داخل متصفحك أنت' },
    p: [{
      // Checked against the code on 2026-12-18 (and on 2026-12-23 for the orders of this device: src/lib/orders.js
      // `sporta.orders`, src/lib/attempt.js `sporta.checkout.sent`), not written from a template: the account session cookie
      // (dropin/php-store/customer-auth.php: __Host-sporta_customer, HttpOnly, SameSite=Strict, a session cookie, idle
      // 8 h and absolute 7 days); the staff session (dropin/php-store/store.php, admin only); the pixel cookies, which
      // exist only after the shopper accepts the notice (public/sporta-features.js, PIXELS-1203); and the campaign tag
      // (src/lib/attribution.js, sessionStorage). If a cookie or a stored key is added, this section must change with it.
      en: 'The site sets cookies only in the cases below. Everything else stays in your own browser, as explained after them.',
      ar: 'لا يضع الموقع كوكيز إلا في الحالات الموضحة أدناه. وما عدا ذلك يبقى داخل متصفحك، كما هو موضح بعدها.',
    }, {
      en: 'Your account. If you sign in to a Sporta account, the shop sets one cookie that keeps you signed in. It is a session cookie, which browsers discard when the browsing session ends, and page scripts cannot read it. The account signs out after eight hours without activity, and in any case after seven days.',
      ar: 'حسابك. إذا سجّلت الدخول إلى حساب في سبورتا، يضع المتجر كوكي واحدًا يُبقيك مسجّل الدخول. وهو كوكي جلسة تتخلّص منه المتصفحات عند انتهاء جلسة التصفح، ولا تستطيع نصوص الصفحة قراءته. ويُسجَّل خروج الحساب بعد ثماني ساعات بلا نشاط، وفي كل الأحوال بعد سبعة أيام.',
    }, {
      en: 'Shop staff. The people who run the shop use a sign-in cookie for the back office. Shoppers never receive it.',
      ar: 'موظفو المتجر. يستخدم من يدير المتجر كوكي تسجيل دخول خاصًا بلوحة الإدارة. لا يحصل عليه المتسوقون أبدًا.',
    }, {
      en: 'Advertising pixels, only if you accept them. Meta and TikTok may then set their own cookies on this site, such as _fbp and _ttp. If you decline, neither sets anything.',
      ar: 'بكسلات الإعلانات، فقط إذا وافقت عليها. عندئذٍ قد تضع ميتا وتيك توك كوكيز خاصة بهما على هذا الموقع، مثل _fbp و_ttp. وإذا رفضت، فلن تضع أي منهما شيئًا.',
    }, {
      en: 'Your orders on this device. The numbers of your last five orders are kept in your browser for up to 60 days, so the order tracking page can offer them; you can remove each one there. The pieces of the order you have just placed are kept for up to a day, only to take them out of your bag when the order is confirmed, or to offer them again if the payment does not go through. After a card payment, the key that opens the payment details is kept until you close the tab. None of this is sent to us by itself.',
      ar: 'طلباتك على هذا الجهاز. تُحفظ أرقام آخر خمسة طلبات لك في متصفحك مدة تصل إلى ٦٠ يومًا لتعرضها صفحة تتبّع الطلب، ويمكنك إزالة أي رقم منها هناك. وتُحفظ قطع الطلب الذي أرسلته للتو مدة تصل إلى يوم، فقط لإزالتها من سلتك عند تأكيد الطلب، أو لعرضها عليك من جديد إذا لم تنجح عملية الدفع. وبعد الدفع بالبطاقة يُحفظ المفتاح الذي يعرض تفاصيل الدفع حتى تغلق الصفحة. ولا يُرسَل شيء من ذلك إلينا من تلقاء نفسه.',
    }, {
      en: 'Campaign tags, for this visit only. If you arrive from an advertising link, the campaign name is kept in your browser until you close the tab, and saved with your order so we know which campaign brought it. Your Sporta AI order draft is kept the same way. Nothing of this remains after the tab closes.',
      ar: 'وسوم الحملات، لهذه الزيارة فقط. إذا وصلت من رابط إعلان، يُحفظ اسم الحملة في متصفحك حتى تغلق الصفحة، ويُحفظ مع طلبك لنعرف أي حملة جلبته. ومسودة طلبك في محادثة سبورتا AI تُحفظ بالطريقة نفسها. ولا يبقى شيء من ذلك بعد إغلاق الصفحة.',
    }, {
      en: 'Everything else stays in your own browser: your shopping bag, your wish list, your language, your light or dark setting, your checkout choices and your answer to the advertising question. A page sends to our server only what it needs to work, for example to price your bag or check stock, and your details reach us with your order. At checkout, “Remember these details on this device” is ticked by default: your name, phone number and address are then kept in your browser, so your next order is quicker. Untick it at any time; unticking removes what was kept. Clearing your browser data removes all of it.',
      ar: 'وتبقى باقي البيانات داخل متصفحك: سلة التسوق والمفضلة واللغة وإعداد العرض الفاتح أو الداكن وخيارات الدفع وجوابك عن سؤال الإعلانات. ولا تُرسل صفحة إلينا إلا ما تحتاجه لتعمل، مثل حساب سعر سلتك أو التحقق من المخزون، وتصلنا بياناتك مع الطلب عند تأكيده. وفي الدفع يكون خيار «تذكّر هذه البيانات على هذا الجهاز» مفعّلًا افتراضيًا، فيُحفظ اسمك ورقم هاتفك وعنوانك في متصفحك لتكون طلبتك التالية أسرع. يمكنك إلغاء التحديد في أي وقت، وعندها تُحذف البيانات المحفوظة. ويزيل مسح بيانات المتصفح كل ذلك.',
    }],
  },
  {
    h: { en: '6. Your choices', ar: '٦. خياراتك' },
    p: [{
      en: 'You can ask us what we hold about you, ask for it to be corrected, or ask us to delete it where we are not required to keep it. Message us on WhatsApp at +965 2209 1914 or email cs@sporta.com.kw and we will respond.',
      ar: 'يمكنك أن تسألنا عمّا نحتفظ به عنك، أو تطلب تصحيحه، أو حذفه إن لم يكن الاحتفاظ به مُلزمًا لنا. راسلنا على واتساب ‎+965 2209 1914 أو بالبريد cs@sporta.com.kw وسنرد عليك.',
    }],
  },
  {
    h: { en: '7. Security', ar: '٧. الأمان' },
    p: [{
      en: 'The whole site is served over HTTPS, so what you send is encrypted in transit. Order data is held in an access-controlled database, and payment credentials are held by the bank rather than by us.',
      ar: 'يُقدَّم الموقع بالكامل عبر HTTPS، فتكون بياناتك مشفّرة أثناء الإرسال. وتُحفظ بيانات الطلبات في قاعدة بيانات محكومة الصلاحيات، أما بيانات الدفع فهي لدى البنك لا لدينا.',
    }, {
      en: 'No system is perfect. If we ever become aware of a breach affecting your data, we will tell you.',
      ar: 'ولا يوجد نظام آمن بالكامل. وإذا علمنا بأي اختراق يمسّ بياناتك فسنُبلغك بذلك.',
    }],
  },
]

export default function Privacy() {
  return (
    <LegalPage
      path="/privacy"
      titleKey={{ en: 'Privacy policy', ar: 'سياسة الخصوصية' }}
      updated={UPDATED}
      intro={INTRO}
      sections={SECTIONS}
    />
  )
}
