/// The app's words, in the same voice as the website's assistant and checkout (src/i18n/translations.js).
/// The Arabic added for the order screens has not been read by a native speaker.
class S {
  const S._(this.ar);
  final bool ar;
  static const en = S._(false);
  static const arabic = S._(true);
  static S of(String lang) => lang == 'en' ? en : arabic;

  String get lang => ar ? 'ar' : 'en';
  String get title => 'سبورتا AI';
  String get welcome => ar ? 'كيف أقدر أساعدك؟' : 'How can I help?';
  String get subtitle => ar ? 'المنتجات والطلبات والتوصيل' : 'Pieces, orders and delivery';
  String get greeting => ar
      ? 'أهلًا بك. أقدر ألقى لك شي للجيم أو للحر أو هدية، وأخبرك عن الماركات والخامات، وأتابع طلبك والتوصيل والإرجاع.'
      : 'Hello. I can find pieces for the gym, the heat or a gift, tell you about brands and materials, and check an order, delivery or a return.';
  List<String> get starters => ar
      ? const ['شي للجيم', 'شنو الماركات عندكم؟', 'وين طلبي؟', 'أقدر أرجّع قطعة؟']
      : const ['Something for the gym', 'What brands do you have?', 'Where is my order?', 'Can I return an item?'];
  String get hint => ar ? 'اسأل عن طلبك' : 'Ask about an order';
  String get send => ar ? 'إرسال' : 'Send';
  String get thinking => ar ? 'جارٍ التفكير' : 'Thinking';
  String get stillThinking => ar ? 'ما زال التفكير جاريًا' : 'Still thinking';

  /// The second step of the thinking row, named after what the shop really looked at.
  String step(String kind) => switch (kind) {
        'products' => ar ? 'أبحث في المتجر' : 'Looking in the shop',
        'order' => ar ? 'أتحقق من طلبك' : 'Checking your order',
        _ => ar ? 'أراجع معلومات المتجر' : 'Checking the shop\u2019s details',
      };
  String get typing => ar ? 'يكتب الآن' : 'Typing';
  String get soundOn => ar ? 'شغّل المؤثرات الصوتية' : 'Turn sounds on';
  String get soundOff => ar ? 'أوقف المؤثرات الصوتية' : 'Turn sounds off';

  /// Under the first answer that is not in the app's language, written in the answer's.
  String get showIn => ar ? 'اعرض التطبيق كله بالعربي' : 'Show the whole app in English';
  String get retry => ar ? 'حاول مرة أخرى' : 'Try again';
  String get switchLanguage => ar ? 'English' : 'العربية';
  String get helpfulAsk => ar ? 'هل أفادك الرد؟' : 'Was this helpful?';
  String get helpful => ar ? 'مفيد' : 'Helpful';
  String get notHelpful => ar ? 'غير مفيد' : 'Not helpful';
  String get thanks => ar ? 'شكرًا على تقييمك.' : 'Thank you for telling us.';
  String get whatsapp => ar ? 'راسلنا على واتساب' : 'Ask us on WhatsApp';
  String get sizes => ar ? 'المقاسات' : 'Sizes';
  String get soldOut => ar ? 'نفدت الكمية' : 'Sold out';
  String get total => ar ? 'الإجمالي' : 'Total';
  String get payment => ar ? 'طريقة الدفع' : 'Payment';
  String get paid => ar ? 'مدفوعة' : 'Paid';
  String get unpaid => ar ? 'بانتظار الدفع' : 'Not paid';
  String get stageLabel => ar ? 'المرحلة' : 'Stage';
  String get openOrder => ar ? 'انسخ الرقم وتتبّع الطلب' : 'Copy number and track';
  String get copyNumber => ar ? 'انسخ الرقم' : 'Copy number';
  String get trackOrder => ar ? 'تتبّع الطلب' : 'Track order';

  // Product cards
  String get viewOnShop => ar ? 'شوف المنتج في المتجر' : 'View on the shop';
  String get addToOrder => ar ? 'أضف إلى طلبي' : 'Add to my order';
  String get pickSize => ar ? 'اختر المقاس' : 'Pick a size';
  String get oneSize => ar ? 'مقاس واحد' : 'One size';
  String get inOrderBadge => ar ? 'في طلبك' : 'In your order';
  String get addedToOrder => ar ? 'أُضيفت إلى طلبك' : 'Added to your order';

  // The order in progress, above the question box
  String orderTray(int n) => ar ? 'طلبك · $n' : 'Your order · $n';
  String get reviewOrder => ar ? 'راجع الطلب' : 'Review order';

  // The order sheet
  String get orderTitle => ar ? 'طلبك' : 'Your order';
  String get emptyOrder => ar ? 'طلبك فارغ. أضف قطعة من المحادثة.' : 'Your order is empty. Add an item from the chat.';
  String get sizeWord => ar ? 'المقاس' : 'Size';
  String get less => ar ? 'أقل' : 'Less';
  String get more => ar ? 'أكثر' : 'More';
  String get removeLine => ar ? 'احذف من الطلب' : 'Remove from order';
  String get deliveryDetails => ar ? 'بيانات التوصيل' : 'Delivery details';
  String get governorate => ar ? 'المحافظة' : 'Governorate';
  String fieldLabel(String k) => switch (k) {
        'name' => ar ? 'الاسم الكامل' : 'Full name',
        'phone' => ar ? 'رقم الهاتف' : 'Phone number',
        'area' => ar ? 'المنطقة' : 'Area',
        'block' => ar ? 'القطعة' : 'Block',
        'street' => ar ? 'الشارع' : 'Street',
        'building' => ar ? 'المبنى' : 'Building',
        'floor' => ar ? 'الدور (اختياري)' : 'Floor (optional)',
        'flat' => ar ? 'الشقة (اختياري)' : 'Flat (optional)',
        _ => ar ? 'ملاحظة للمندوب (اختياري)' : 'Note for the driver (optional)',
      };
  /// The same field in a narrow box, beside others.
  String shortLabel(String k) => switch (k) {
        'floor' => ar ? 'الدور' : 'Floor',
        'flat' => ar ? 'الشقة' : 'Flat',
        _ => fieldLabel(k),
      };
  String fieldError(String k) => switch (k) {
        'name' => ar ? 'اكتب اسمك' : 'Enter your name',
        'phone' => ar ? 'اكتب رقم هاتف كويتي من ٨ أرقام' : 'Enter a Kuwaiti phone number of 8 digits',
        'governorate' => ar ? 'اختر المحافظة' : 'Choose the governorate',
        'area' => ar ? 'اختر المنطقة' : 'Choose your area',
        'block' => ar ? 'اكتب رقم القطعة' : 'Enter the block number',
        'street' => ar ? 'اكتب اسم الشارع' : 'Enter the street',
        'building' => ar ? 'اكتب رقم المبنى' : 'Enter the building',
        _ => ar ? 'النص طويل جدًا' : 'This is too long',
      };
  String get remember => ar ? 'احفظ بياناتي على هذا الهاتف' : 'Remember these details on this phone';
  String methodLabel(String m) => m == 'cod'
      ? (ar ? 'الدفع نقدًا عند الاستلام' : 'Cash on delivery')
      : (ar ? 'كي نت (بطاقة الخصم)' : 'KNET (debit card)');
  String get methodsFailed => ar ? 'تعذّر تحميل طرق الدفع.' : 'Could not load the payment methods.';
  String get noMethods => ar ? 'لا توجد طريقة دفع متاحة الآن.' : 'No payment method is open right now.';
  String get chooseMethod => ar ? 'اختر طريقة الدفع.' : 'Choose a payment method.';
  String get loading => ar ? 'جارٍ التحميل…' : 'Loading…';
  String get subtotal => ar ? 'المجموع الفرعي' : 'Subtotal';
  String get discount => ar ? 'الخصم' : 'Discount';
  String get delivery => ar ? 'التوصيل' : 'Delivery';
  String get free => ar ? 'مجانًا' : 'Free';
  String get chooseArea => ar ? 'اختر منطقتك' : 'Choose your area';
  String get notDelivering => ar ? 'لا نوصل إلى هذه المحافظة الآن.' : 'We do not deliver to this governorate right now.';
  String get quoting => ar ? 'جارٍ حساب المجموع…' : 'Working out the total…';
  String get quoteFailed => ar ? 'تعذّر حساب المجموع. حاول مرة أخرى.' : 'Could not work out the total. Try again.';
  String get placeOrder => ar ? 'أكّد الطلب' : 'Place order';
  String get placing => ar ? 'جارٍ إرسال الطلب…' : 'Placing your order…';
  String get needDetails => ar ? 'راجع الحقول المعلَّمة.' : 'Check the fields marked below.';
  String placedTitle(String track) => ar ? 'تم تسجيل طلبك. رقمه: $track' : 'Your order is in. Number: $track';

  // Order refusals and failures, each in its own words
  String get quoteChanged => ar
      ? 'تغيّر المجموع منذ عرضه عليك. راجع المجموع الجديد ثم أكّد الطلب.'
      : 'The total changed since you saw it. Check the new total, then place the order again.';
  String get cooldown => ar ? 'طلبت قبل قليل. انتظر دقيقة ثم أكّد الطلب.' : 'You placed an order a moment ago. Wait a minute, then place it again.';
  String get timeoutOrder => ar
      ? 'انقطع الاتصال قبل أن يرد المتجر. إن كان الطلب قد سُجّل فلن يُسجّل مرتين. تحقق من الاتصال ثم اضغط أكّد الطلب مرة أخرى.'
      : 'The connection dropped before the shop answered. If the order went through, it will not be placed twice. Check your connection and press Place order again.';
  String get orderOffline => ar ? 'يبدو أنك غير متصل. لم يُرسل الطلب.' : 'You seem to be offline. The order was not sent.';
  String get orderFailed => ar
      ? 'تعذّر إرسال الطلب. حاول مرة أخرى، أو اتصل بنا على ‎+965 22091914.'
      : 'The order did not go through. Try again, or call us on +965 22091914.';
  String soldOutOne(String name, String size) => ar
      ? 'نفدت كمية «$name»${size.isEmpty ? '' : ' بالمقاس $size'} منذ قليل.'
      : '“$name”${size.isEmpty ? '' : ' in size $size'} just sold out.';
  String unavailableOne(String name) => ar ? 'لم يعد «$name» متاحًا.' : '“$name” is no longer available.';
  String needSizeOne(String name) => ar ? 'اختر مقاس «$name».' : 'Choose a size for “$name”.';
  String get methodUnavailable => ar ? 'طريقة الدفع هذه غير متاحة الآن. اختر طريقة أخرى.' : 'That payment method is not available now. Choose another.';

  // Failures of the assistant itself
  String get retryAsk => ar ? 'حاول مرة أخرى' : 'Try again';
  String failure(String why) => switch (why) {
        'offline' => ar ? 'يبدو أنك غير متصل. تأكد من الاتصال وأرسل سؤالك مرة أخرى.' : 'You seem to be offline. Check your connection and send your question again.',
        'tooFast' => ar ? 'أسئلة كثيرة مرة واحدة — لحظة وأعد السؤال.' : 'That was a lot of questions at once — give me a moment and ask again.',
        'serverBusy' => ar ? 'المساعد مشغول الآن. حاول بعد دقيقة أو اتصل بنا على ‎+965 22091914.' : 'The assistant is busy at the moment. Please try again in a minute, or call us on +965 22091914.',
        _ => ar ? 'ما قدرت أوصل للمتجر الآن. حاول مرة أخرى أو اتصل بنا على ‎+965 22091914.' : 'I could not reach the shop just now. Please try again, or call us on +965 22091914.',
      };

  // The order card
  String stage(String code) {
    const en = {
      'unfulfilled': 'Being prepared', 'packed': 'Packed', 'shipped': 'With the courier',
      'dispatched': 'With the courier', 'delivered': 'Delivered', 'cancelled': 'Cancelled',
    };
    const arabicNames = {
      'unfulfilled': 'قيد التجهيز', 'packed': 'تم التغليف', 'shipped': 'مع المندوب',
      'dispatched': 'مع المندوب', 'delivered': 'تم التسليم', 'cancelled': 'ملغى',
    };
    return (ar ? arabicNames : en)[code] ?? code;
  }

  String money(double v) => ar ? '${v.toStringAsFixed(3)} د.ك.' : 'KWD ${v.toStringAsFixed(3)}';
}
