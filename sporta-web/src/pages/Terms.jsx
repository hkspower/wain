import LegalPage from '../components/LegalPage'

// Every statement here restates something the site already commits to
// elsewhere — same-day delivery and the accepted cards on /about, the 14-day
// window on /returns, the contact details on /contact — so the terms cannot
// drift away from what the shop actually does. Nothing was invented to fill a
// heading: where a fact is not already published (company registration number,
// a registered address), the section simply does not claim one.
const UPDATED = '2026-07-26'  // payment section updated when cash on delivery was added

const INTRO = {
  en: 'These terms cover buying from sporta.com.kw. Placing an order means you accept them.',
  ar: 'تنظّم هذه الشروط الشراء من موقع sporta.com.kw، وبإتمامك الطلب فإنك توافق عليها.',
}

const SECTIONS = [
  {
    h: { en: '1. Who we are', ar: '١. من نحن' },
    p: [{
      en: 'Sporta (سبورتا) is a sportswear retailer in Kuwait, selling online at www.sporta.com.kw. You can reach us on WhatsApp at +965 2209 1914 or by email at cs@sporta.com.kw.',
      ar: 'سبورتا متجر ملابس رياضية في الكويت، يبيع عبر الإنترنت على www.sporta.com.kw. يمكنك التواصل معنا عبر واتساب ‎+965 2209 1914 أو بالبريد الإلكتروني cs@sporta.com.kw.',
    }],
  },
  {
    h: { en: '2. Orders and prices', ar: '٢. الطلبات والأسعار' },
    p: [{
      en: 'All prices are in Kuwaiti Dinar (KWD) and include any applicable taxes. The price charged is always the price held in our system at the moment you order — your browser never sets it, so a price shown on a stale page cannot be used to pay less or be charged more.',
      ar: 'جميع الأسعار بالدينار الكويتي وتشمل أي ضرائب مستحقة. السعر المُحتسب هو السعر المسجّل في نظامنا لحظة الطلب، ولا يُحدَّد من المتصفح إطلاقًا، فلا يمكن لصفحة قديمة أن تُغيّر المبلغ زيادةً أو نقصانًا.',
    }, {
      en: 'An order is confirmed once payment is captured. If an item turns out to be unavailable after you order, we will contact you and refund that item in full.',
      ar: 'يُعدّ الطلب مؤكدًا بعد اكتمال الدفع. وإذا تبيّن بعد الطلب أن صنفًا غير متوفر، سنتواصل معك ونعيد قيمته كاملة.',
    }],
  },
  {
    h: { en: '3. Payment', ar: '٣. الدفع' },
    p: [{
      en: 'You can pay online with KNET (Kuwaiti debit card), through CBK T-Pay, or in cash to the driver when your order arrives. Online payment is processed by the Commercial Bank of Kuwait’s payment gateway: your card and KNET details are entered on the bank’s own page and are never seen, handled or stored by Sporta.',
      ar: 'يمكنك الدفع إلكترونيًا بكي نت (بطاقة السحب الكويتية) أو عبر تي-باي من البنك التجاري، أو نقدًا للمندوب عند وصول طلبك. وتتم معالجة الدفع الإلكتروني عبر بوابة الدفع لدى البنك التجاري الكويتي، فتُدخل بيانات بطاقتك أو كي نت في صفحة البنك نفسه، ولا تطّلع عليها سبورتا ولا تخزّنها إطلاقًا.',
    }, {
      en: 'Cash on delivery is for orders inside Kuwait. Please have the amount ready — drivers do not always carry change. If your payment is taken but your order does not appear, contact us with your tracking number and we will resolve it.',
      ar: 'الدفع عند الاستلام متاح للطلبات داخل الكويت، ويُفضّل تجهيز المبلغ لأن المندوب قد لا يحمل فكة. وإذا خُصم المبلغ ولم يظهر طلبك، تواصل معنا مع رقم التتبّع وسنعالج الأمر.',
    }],
  },
  {
    id: 'delivery',
    h: { en: '4. Delivery', ar: '٤. التوصيل' },
    p: [{
      callout: true,
      en: 'Orders inside Kuwait are delivered the same day, with updates sent on WhatsApp. Delivery depends on the address details you give us — governorate, area, block, street and building — so please check them before paying.',
      ar: 'الطلبات داخل الكويت تُوصَّل خلال ٢٤ ساعة، ورسوم التوصيل ١ د.ك لجميع مناطق الكويت، مع إرسال التحديثات عبر واتساب. ويعتمد التوصيل على بيانات العنوان التي تزوّدنا بها — المحافظة والمنطقة والقطعة والشارع والبناية — لذا تأكد منها قبل الدفع.',
    }, {
      en: 'Online checkout covers Kuwait. For GCC and Middle East orders, message us on WhatsApp and we will arrange delivery and confirm the cost with you first.',
      ar: 'الدفع عبر الموقع متاح داخل الكويت. ولطلبات دول الخليج والشرق الأوسط راسلنا على واتساب لترتيب الشحن وتأكيد التكلفة معك مسبقًا.',
    }],
  },
  {
    id: 'returns',
    h: { en: '5. Returns and exchange', ar: '٥. الإرجاع والاستبدال' },
    p: [{
      callout: true,
      en: 'Exchange and return are free within 14 days of delivery. Items should be unworn, unwashed and in their original condition with tags attached. Start a request on our Returns page or message us on WhatsApp.',
      ar: 'الاستبدال والإرجاع مجانيان خلال ١٤ يومًا من الاستلام. ويجب أن تكون القطعة غير ملبوسة وغير مغسولة وبحالتها الأصلية مع بقاء البطاقات. ابدأ الطلب من صفحة الإرجاع أو راسلنا على واتساب.',
    }, {
      en: 'Refunds are returned to the card or KNET account used to pay. For hygiene reasons, items such as socks cannot be returned once opened.',
      ar: 'تُعاد المبالغ إلى البطاقة نفسها أو حساب كي نت المستخدم في الدفع. ولأسباب صحية لا تُقبل إعادة أصناف مثل الجوارب بعد فتحها.',
    }],
  },
  {
    h: { en: '6. Using this site', ar: '٦. استخدام الموقع' },
    p: [{
      en: 'Product photographs, text, the Sporta name and the Sporta logo belong to us or to the brands we stock, and may not be copied for commercial use. Brand names are the property of their respective owners.',
      ar: 'صور المنتجات والنصوص واسم سبورتا وشعارها ملك لنا أو للماركات التي نوفرها، ولا يجوز نسخها لأغراض تجارية. وأسماء الماركات ملك لأصحابها.',
    }, {
      en: 'Please do not attempt to disrupt the site, place fraudulent orders, or access accounts and data that are not yours.',
      ar: 'يُرجى عدم محاولة تعطيل الموقع أو تقديم طلبات احتيالية أو الوصول إلى حسابات وبيانات لا تخصّك.',
    }],
  },
  {
    h: { en: '7. Changes and governing law', ar: '٧. التعديلات والقانون الواجب التطبيق' },
    p: [{
      en: 'We may update these terms; the date at the top shows when the wording last changed. The terms in force are the ones published when you place your order.',
      ar: 'قد نُحدّث هذه الشروط، ويوضّح التاريخ أعلاه آخر تعديل على الصياغة. والشروط السارية هي المنشورة وقت تقديمك للطلب.',
    }, {
      en: 'These terms are governed by the laws of the State of Kuwait, and the courts of Kuwait have jurisdiction over any dispute.',
      ar: 'تخضع هذه الشروط لقوانين دولة الكويت، وتختص محاكم الكويت بالنظر في أي نزاع.',
    }],
  },
]

export default function Terms() {
  return (
    <LegalPage
      path="/terms"
      titleKey={{ en: 'Terms & conditions', ar: 'الشروط والأحكام' }}
      updated={UPDATED}
      intro={INTRO}
      sections={SECTIONS}
    />
  )
}
