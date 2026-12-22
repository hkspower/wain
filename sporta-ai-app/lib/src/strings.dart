/// The app's words, in the same voice as the website's assistant (src/i18n/translations.js).
class S {
  const S._(this.ar);
  final bool ar;
  static const en = S._(false);
  static const arabic = S._(true);
  static S of(String lang) => lang == 'en' ? en : arabic;

  String get lang => ar ? 'ar' : 'en';
  String get title => 'سبورتا AI';
  String get welcome => ar ? 'كيف أقدر أساعدك؟' : 'How can I help?';
  String get greeting => ar
      ? 'أهلًا بك. أقدر أتحقق من طلبك، أو أشرح لك التوصيل والإرجاع، أو أساعدك في اختيار المقاس.'
      : 'Hello. I can check an order, explain delivery and returns, or help you find a size.';
  List<String> get starters => ar
      ? const ['وين طلبي؟', 'متى يوصل؟', 'أقدر أرجّع قطعة؟', 'كيف أدفع؟']
      : const ['Where is my order?', 'When will it arrive?', 'Can I return an item?', 'How can I pay?'];
  String get hint => ar ? 'اسأل عن طلبك' : 'Ask about an order';
  String get send => ar ? 'إرسال' : 'Send';
  String get thinking => ar ? 'جارٍ التفكير' : 'Thinking';
  String get retry => ar ? 'حاول مرة أخرى' : 'Try again';
  String get switchLanguage => ar ? 'English' : 'العربية';
  String get helpfulAsk => ar ? 'هل أفادك الرد؟' : 'Was this helpful?';
  String get helpful => ar ? 'مفيد' : 'Helpful';
  String get notHelpful => ar ? 'غير مفيد' : 'Not helpful';
  String get thanks => ar ? 'شكرًا على تقييمك.' : 'Thank you for telling us.';
  String get whatsapp => ar ? 'راسلنا على واتساب' : 'Ask us on WhatsApp';
  String get viewProduct => ar ? 'اطلبها من المتجر' : 'Order on the shop';
  String get viewSoldOut => ar ? 'شوفها في المتجر' : 'View on the shop';
  String get soldOut => ar ? 'نفدت الكمية' : 'Sold out';
  String get sizes => ar ? 'المقاسات' : 'Sizes';
  String get total => ar ? 'الإجمالي' : 'Total';
  String get payment => ar ? 'طريقة الدفع' : 'Payment';
  String get paid => ar ? 'مدفوعة' : 'Paid';
  String get unpaid => ar ? 'بانتظار الدفع' : 'Not paid';
  String get stageLabel => ar ? 'المرحلة' : 'Stage';
  String get openOrder => ar ? 'انسخ الرقم وتتبّع الطلب' : 'Copy number and track';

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

  String failure(String why) => switch (why) {
        'offline' => ar ? 'يبدو أنك غير متصل. تأكد من الاتصال وأرسل سؤالك مرة أخرى.' : 'You seem to be offline. Check your connection and send your question again.',
        'tooFast' => ar ? 'أسئلة كثيرة مرة واحدة — لحظة وأعد السؤال.' : 'That was a lot of questions at once — give me a moment and ask again.',
        'serverBusy' => ar ? 'المساعد مشغول الآن. حاول بعد دقيقة أو اتصل بنا على ‎+965 22091914.' : 'The assistant is busy at the moment. Please try again in a minute, or call us on +965 22091914.',
        _ => ar ? 'ما قدرت أوصل للمتجر الآن. حاول مرة أخرى أو اتصل بنا على ‎+965 22091914.' : 'I could not reach the shop just now. Please try again, or call us on +965 22091914.',
      };
}
