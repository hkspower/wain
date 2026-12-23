import 'kuwait.dart';
import 'strings.dart';

/// The words of the shop's screens. They follow the website's (sporta-web/src/i18n/translations.js), so the app and the site say the
/// same things. The Arabic that is new here has not been read by a native speaker.
extension ShopWords on S {
  String _(String english, String arabic) => ar ? arabic : english;
  String number(int n) => ar ? arabicDigits(n) : '$n';

  /// Counting in Arabic has its own forms: one, two, three to ten, eleven and more.
  String _count(int n, String one, String two, String few, String many) {
    final r = n % 100;
    return n == 1 ? one : (n == 2 ? two : '${number(n)} ${r >= 3 && r <= 10 ? few : many}');
  }

  // Tabs
  String get home => _('Home', 'الرئيسية');
  String get shop => _('Shop', 'المتجر');
  String get bag => _('Bag', 'السلة');
  String get moreTab => _('More', 'المزيد');

  // Home
  String get search => _('Search the shop', 'ابحث في المتجر');
  String get categoriesTitle => _('Shop by category', 'تسوّق حسب الفئة');
  String get brandsTitle => _('Our brands', 'الماركات');
  String get onSale => _('On sale', 'عليها خصم');
  String get newIn => _('New in', 'وصل حديثًا');
  String get picks => _('Sporta picks', 'مختارات سبورتا');
  String get seenTitle => _('Recently viewed', 'شاهدتها مؤخرًا');
  String get viewAll => _('View all', 'عرض الكل');
  String get askTitle => _('Not sure what to pick?', 'محتار شنو تختار؟');
  String get askText => _('Sporta AI knows every piece in the shop: sizes, materials and what suits your sport.', 'سبورتا AI يعرف كل قطعة في المتجر: المقاسات والخامات وما يناسب رياضتك.');
  String get askButton => _('Ask Sporta AI', 'اسأل سبورتا AI');
  String slide(int i, int n) => _('Slide $i of $n', 'شريحة ${number(i)} من ${number(n)}');

  // What the shop promises, from the owner's own settings
  String deliveryLine(String fee) => _('Delivery in Kuwait within 24 hours · $fee', 'توصيل داخل الكويت خلال ٢٤ ساعة · $fee');
  String freeFrom(String amount) => _('Free delivery from $amount', 'توصيل مجاني من $amount');
  String returnsLine(int days) => _('Returns within ${days == 1 ? 'one day' : '$days days'} of delivery', 'إرجاع خلال ${_count(days, 'يوم واحد', 'يومين', 'أيام', 'يومًا')} من الاستلام');
  String get cashLine => _('Cash on delivery', 'الدفع نقدًا عند الاستلام');
  String get knetLine => _('KNET or cash on delivery', 'كي نت أو نقدًا عند الاستلام');
  String get authentic => _('Authentic, sold by Sporta', 'أصلي، يُباع من سبورتا');

  // Shop
  String get all => _('All', 'الكل');
  String pieces(int n) => n == 0 ? _('No products', 'لا توجد منتجات') : (ar ? _count(n, 'منتج واحد', 'منتجان', 'منتجات', 'منتجًا') : (n == 1 ? '1 product' : '$n products'));
  String items(int n) => ar ? _count(n, 'قطعة واحدة', 'قطعتان', 'قطع', 'قطعة') : (n == 1 ? '1 item' : '$n items');
  String get filter => _('Filter', 'تصفية');
  String get sortTitle => _('Sort by', 'الترتيب');
  String get sortShop => _('Our order', 'ترتيب المتجر');
  String get sortUp => _('Price: low to high', 'السعر: من الأقل إلى الأعلى');
  String get sortDown => _('Price: high to low', 'السعر: من الأعلى إلى الأقل');
  String get brandTitle => _('Brand', 'الماركة');
  String get inStockOnly => _('Only what is in stock', 'المتوفر فقط');
  String get saleOnly => _('Only what is on sale', 'عليه خصم فقط');
  String get clearAll => _('Clear', 'مسح');
  String show(int n) => n == 0 ? pieces(0) : _('Show ${pieces(n)}', 'اعرض ${pieces(n)}');
  String get nothingFound => _('Nothing matches', 'لا توجد نتائج');
  String get nothingFoundText => _('Try another word or fewer filters, or ask Sporta AI.', 'جرّب كلمة أخرى أو قلّل التصفية، أو اسأل سبورتا AI.');
  String get clearSearch => _('Clear the search', 'امسح البحث');
  String get newItem => _('New', 'جديد');
  String percentOff(int p) => ar ? '−${number(p)}٪' : '−$p%';
  String priceWas(String was, String now) => _('was $was, now $now', 'كان $was والآن $now');
  String addNamed(String name) => _('Add $name to the bag', 'أضف $name إلى السلة');

  // The shop could not be read
  String get offlineTitle => _('No connection', 'لا يوجد اتصال');
  String get offlineText => _('The shop could not be reached. Check your connection and try again.', 'تعذّر الوصول إلى المتجر. تأكد من الاتصال ثم حاول مرة أخرى.');
  String get offlineBar => _('No connection. This is what was loaded last.', 'لا يوجد اتصال. هذا آخر ما تم تحميله.');
  String get tryAgain => _('Try again', 'حاول مرة أخرى');

  // Product
  String get size => _('Size', 'المقاس');
  String get chooseSize => _('Choose a size', 'اختر المقاس');
  String get sizeGuide => _('Size guide', 'دليل المقاسات');
  String get sizeGuideNote => _('Body measurements in centimetres. Between two sizes, take the larger one.', 'القياسات بالسنتيمتر. إذا كنت بين مقاسين، ننصح بالمقاس الأكبر.');
  String get chest => _('Chest', 'الصدر');
  String get waist => _('Waist', 'الخصر');
  String get length => _('Length', 'الطول');
  String get fit => _('Fit', 'القَصّة');
  String get colour => _('Colour', 'اللون');
  String get lastOne => _('Last one', 'آخر قطعة');
  String onlyLeft(int n) => ar ? 'بقي ${_count(n, 'قطعة واحدة', 'قطعتان', 'قطع', 'قطعة')}' : 'Only $n left';
  String get addToBag => _('Add to bag', 'أضف إلى السلة');
  String get added => _('Added to your bag', 'أُضيفت إلى سلتك');
  String get bagFull => _('That is the most of one item in an order.', 'هذا الحد الأقصى من القطعة الواحدة في الطلب.');
  String get viewBag => _('View bag', 'عرض السلة');
  String get noSizesYet => _('The sizes could not be loaded.', 'تعذّر تحميل المقاسات.');
  String get details => _('Details', 'التفاصيل');
  String get material => _('Material', 'الخامة');
  String get weight => _('Weight', 'الوزن');
  String grams(int n) => _('$n g', '${number(n)} غرام');
  String get care => _('Care', 'العناية');
  String get careText => _('Cold machine wash, do not tumble dry, do not iron', 'غسل بماء بارد، بدون مجفّف، بدون كي');
  String get noExchange => _('This item can be returned but not exchanged.', 'هذه القطعة يمكن إرجاعها ولا يمكن استبدالها.');
  String get goesWith => _('Complete the look', 'أكمل إطلالتك');
  String moreFrom(String brand) => _('More from $brand', 'المزيد من $brand');
  String get save => _('Save', 'حفظ في المفضلة');
  String get saved => _('Saved', 'محفوظ في المفضلة');
  String get share => _('Share', 'مشاركة');
  String get askShop => _('Ask on WhatsApp', 'اسأل على واتساب');
  String aboutProduct(String name) => _('Hello Sporta, I have a question about this product: $name', 'مرحبًا سبورتا، عندي سؤال عن هذا المنتج: $name');
  String get productGone => _('This product is no longer in the shop.', 'لم يعد هذا المنتج في المتجر.');
  String photo(int i, int n) => _('Photo $i of $n', 'صورة ${number(i)} من ${number(n)}');
  String get openPhoto => _('Look closer', 'تكبير الصورة');
  String get closeWord => _('Close', 'إغلاق');

  // Bag
  String get bagEmpty => _('Your bag is empty', 'سلتك فارغة');
  String get bagEmptyText => _('What you add stays here, also after you close the app.', 'ما تضيفه يبقى هنا حتى بعد إغلاق التطبيق.');
  String get startShopping => _('Start shopping', 'ابدأ التسوّق');
  String freeIn(String amount) => _('$amount more and delivery is free', 'أضف $amount ليصبح التوصيل مجانيًا');
  String get freeReached => _('Delivery is free for this bag', 'التوصيل مجاني لهذه السلة');
  String get goods => _('Items', 'المنتجات');
  String get deliveryLater => _('Delivery and any discount are worked out at checkout.', 'يُحتسب التوصيل وأي خصم عند إتمام الطلب.');
  String get checkout => _('Checkout', 'إتمام الطلب');
  String get removed => _('Removed from your bag', 'حُذفت من السلة');
  String get undo => _('Undo', 'تراجع');
  String get removeFromBag => _('Remove', 'حذف');
  String get lineGone => _('No longer in the shop. Remove it to go on.', 'لم تعد في المتجر. احذفها للمتابعة.');
  String get lineSoldOut => _('This size is sold out. Remove it to go on.', 'نفد هذا المقاس. احذف القطعة للمتابعة.');
  String lineLeft(int n) => _('Only $n left in this size', 'بقي ${number(n)} فقط من هذا المقاس');
  String get fixBag => _('Remove what cannot be ordered first.', 'احذف ما لا يمكن طلبه أولًا.');

  // Checkout
  String get you => _('Your details', 'بياناتك');
  String get address => _('Delivery address', 'عنوان التوصيل');
  String get chooseYourArea => _('Choose your area', 'اختر منطقتك');
  String get searchArea => _('Search for your area', 'ابحث عن منطقتك');
  String useTyped(String area) => _('Use “$area”', 'استخدم «$area»');
  String get whichGovernorate => _('Which governorate is it in?', 'في أي محافظة؟');
  String get haveCode => _('I have a discount code', 'لدي كود خصم');
  String get code => _('Discount code', 'كود الخصم');
  String get apply => _('Apply', 'تطبيق');
  String get removeCode => _('Remove code', 'إزالة الكود');
  String codeOn(String code) => _('Code $code is on', 'كود $code مُفعّل');
  String get summary => _('Your order', 'طلبك');
  String get cashHint => _('Pay the driver when your order arrives.', 'ادفع للمندوب عند وصول طلبك.');
  String get knetHint => _('Pay on the bank’s secure page.', 'ادفع عبر صفحة البنك الآمنة.');
  String get keepNote => _('The address stays on this phone only.', 'العنوان يبقى على هذا الهاتف فقط.');
  String get privacyNote => _('We use your name, phone and address to deliver this order.', 'نستخدم اسمك ورقمك وعنوانك لتوصيل هذا الطلب.');

  // After the order
  String get orderIn => _('Your order is in', 'تم تسجيل طلبك');
  String get orderNumber => _('Order number', 'رقم الطلب');
  String get copied => _('Copied', 'تم النسخ');
  String get whatNext => _('What happens next', 'ماذا يحدث الآن');
  String get next1 => _('We prepare your order and deliver it within 24 hours in Kuwait.', 'نجهّز طلبك ونوصله داخل الكويت خلال ٢٤ ساعة.');
  String nextCash(String amount) => _('Have $amount ready for the driver, exact if you can: drivers do not always carry change.', 'جهّز $amount للمندوب، ويفضّل المبلغ بالضبط فقد لا يحمل فكة.');
  String get next3 => _('Follow it any time under More, My orders.', 'تابعه في أي وقت من المزيد ثم طلباتي.');
  String get followOrder => _('Follow the order', 'تابع الطلب');
  String get keepShopping => _('Keep shopping', 'تابع التسوّق');
  String get payTitle => _('Pay with KNET', 'الدفع بكي نت');
  String get payText => _('Your order is kept for you. Finish the payment on the bank’s page, then come back here.', 'طلبك محفوظ. أكمل الدفع في صفحة البنك ثم ارجع إلى هنا.');
  String get payOpen => _('Open the bank’s page', 'افتح صفحة البنك');
  String get payChecking => _('Checking the payment…', 'جارٍ التحقق من الدفع…');
  String get payDone => _('Payment received', 'تم استلام الدفع');
  String get payNot => _('Not paid yet', 'لم يتم الدفع بعد');
  String get payFailed => _('The payment did not go through', 'لم تتم عملية الدفع');
  String get payFailedText => _('You were not charged. Your items are back in the shop: order them again to try another way.', 'لم يُخصم منك شيء. عادت القطع إلى المتجر، ويمكنك طلبها مرة أخرى.');

  // Orders
  String get myOrders => _('My orders', 'طلباتي');
  String get noOrders => _('No orders on this phone yet', 'لا توجد طلبات على هذا الهاتف بعد');
  String get noOrdersText => _('Orders you place in the app are kept here. You can also follow an order by its number.', 'الطلبات التي ترسلها من التطبيق تبقى هنا. يمكنك أيضًا متابعة أي طلب برقمه.');
  String get followByNumber => _('Follow an order by its number', 'تابع طلبًا برقمه');
  String get numberHint => _('For example SP1A2B3C4D5E', 'مثال: SP1A2B3C4D5E');
  String get follow => _('Follow', 'متابعة');
  String get notFound => _('No order has that number.', 'لا يوجد طلب بهذا الرقم.');
  String get couldNotCheck => _('Could not check right now. Try again.', 'تعذّر التحقق الآن. حاول مرة أخرى.');
  String stepName(String s) => switch (s) {
        'unfulfilled' => _('Order received', 'استلمنا الطلب'),
        'packed' => _('Packed', 'تم التجهيز'),
        'shipped' => _('On its way', 'في الطريق'),
        'delivered' => _('Delivered', 'تم التسليم'),
        _ => _('Cancelled', 'ملغى'),
      };
  String get orderCancelled => _('This order was cancelled.', 'أُلغي هذا الطلب.');
  String get paidWord => _('Paid', 'مدفوع');
  String payState(String s, String method) => switch (s) {
        'paid' => paidWord,
        'failed' => _('Payment failed', 'فشل الدفع'),
        'refunded' => _('Refunded', 'تم رد المبلغ'),
        'voided' => _('Payment cancelled', 'أُلغي الدفع'),
        'review' => _('Being confirmed', 'قيد التأكيد'),
        _ => method == 'cod' ? _('Pay on delivery', 'الدفع عند الاستلام') : _('Waiting for payment', 'بانتظار الدفع'),
      };
  String get returnOrExchange => _('Return or exchange', 'إرجاع أو استبدال');
  String get invoiceWord => _('Invoice', 'الفاتورة');
  String get helpOrder => _('Ask about this order', 'اسأل عن هذا الطلب');
  String aboutOrder(String track) => _('Hello Sporta, I have a question about order $track', 'مرحبًا سبورتا، عندي سؤال عن الطلب $track');
  String get forgetOrder => _('Remove from this list', 'إزالة من القائمة');
  String get orderForgotten => _('Removed from the list. The order itself does not change.', 'أُزيل من القائمة. الطلب نفسه لا يتغيّر.');
  String deliveringTo(String place) => _('Delivering to $place', 'التوصيل إلى $place');

  // More
  String get savedItems => _('Saved items', 'المفضلة');
  String get noSaved => _('Nothing saved yet', 'لم تحفظ شيئًا بعد');
  String get noSavedText => _('Tap the heart on a product to find it here.', 'اضغط القلب في صفحة المنتج لتجده هنا.');
  String get language => _('Language', 'اللغة');
  String get soundsWord => _('Sporta AI sounds', 'أصوات سبورتا AI');
  String get help => _('Help', 'المساعدة');
  String get callUs => _('Call us', 'اتصل بنا');
  String get emailUs => _('Email us', 'راسلنا بالبريد');
  String get about => _('About Sporta', 'عن سبورتا');
  String get returnsPolicy => _('Returns and exchange', 'الإرجاع والاستبدال');
  String get terms => _('Terms', 'الشروط والأحكام');
  String get privacy => _('Privacy', 'الخصوصية');
  String get website => _('Open the website', 'افتح الموقع');
  String version(String v) => _('Version $v', 'الإصدار $v');
  String get licences => _('Licences', 'التراخيص');

  /// A day and a time in Kuwait, short.
  String when(DateTime utc) {
    final t = utc.toUtc().add(const Duration(hours: 3));
    const en = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const arabicMonths = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    final h = t.hour % 12 == 0 ? 12 : t.hour % 12, m = t.minute.toString().padLeft(2, '0');
    return ar ? '${number(t.day)} ${arabicMonths[t.month - 1]}، ${arabicDigits('$h:$m')} ${t.hour < 12 ? 'ص' : 'م'}' : '${t.day} ${en[t.month - 1]}, $h:$m ${t.hour < 12 ? 'am' : 'pm'}';
  }

  /// Why the shop refused a code or an order, in the website's words. Null for a token this app has no sentence for.
  String? refusal(String token) => switch (token) {
        'discount_unknown' => _('We do not recognise that code.', 'كود الخصم غير صحيح.'),
        'discount_expired' => _('That code has expired.', 'انتهت صلاحية كود الخصم.'),
        'discount_inactive' => _('That code is no longer active.', 'كود الخصم لم يعد فعّالًا.'),
        'discount_used_up' => _('That code has been used the most times it can be.', 'وصل كود الخصم إلى الحد الأقصى من الاستخدام.'),
        'discount_min_order' => _('Your bag is below the minimum for that code.', 'قيمة سلتك أقل من الحد الأدنى لهذا الكود.'),
        'discount_not_applicable' => _('That code does not apply to anything in your bag.', 'هذا الكود لا ينطبق على المنتجات في سلتك.'),
        'too_many_attempts' || 'too_fast' => _('That was a lot of tries. Wait a few minutes, then try again.', 'محاولات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.'),
        'cart_too_large' => _('One order can hold up to 20 pieces. Please split it into two orders.', 'الحد الأقصى للطلب الواحد ٢٠ قطعة. يرجى تقسيمه على طلبين.'),
        'too_many_open_cod' => _('You already have orders waiting for delivery. Please receive those first.', 'لديك طلبات بانتظار التوصيل. يرجى استلامها أولًا.'),
        'cod_blocked' => _('Cash on delivery is not available for this number. Message us on WhatsApp and we will help.', 'الدفع عند الاستلام غير متاح لهذا الرقم. راسلنا على واتساب وسنساعدك.'),
        'customer_blocked' => _('We cannot take this order. Message us on WhatsApp and we will help.', 'لا يمكننا استقبال هذا الطلب. راسلنا على واتساب وسنساعدك.'),
        'governorate_unavailable' => notDelivering,
        'order_not_pending' => _('This order was already handled. Look under More, My orders.', 'تمت معالجة هذا الطلب سابقًا. راجعه من المزيد ثم طلباتي.'),
        _ => null,
      };
}

extension TwoWords on S {
  /// A pair of words from the facts, in this language.
  String two(({String en, String ar}) w) => ar ? w.ar : w.en;
}
