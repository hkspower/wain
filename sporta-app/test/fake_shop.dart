import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta/src/api.dart';
import 'package:sporta/src/app.dart';
import 'package:sporta/src/app_scope.dart';
import 'package:sporta/src/facts.dart';
import 'package:sporta/src/kept.dart';
import 'package:sporta/src/photo.dart';
import 'package:sporta/src/sounds.dart';

export 'package:sporta/src/app_scope.dart' show Open;
export 'package:sporta/src/kept.dart' show KeptNowhere;
export 'package:sporta/src/sounds.dart' show Sounds;

final facts = Facts(jsonDecode(File('assets/facts.json').readAsStringSync()) as Map<String, dynamic>);

/// A product as api.php?r=products sends it.
Map<String, dynamic> row(String slug, String en, String ar, num price,
        {num? list, bool sale = false, bool isNew = false, bool featured = false, int sort = 0, String category = 'women', String? brand = 'ahed', bool noExchange = false, List<String>? images, Object? fabric, String? cut}) =>
    {
      'slug': slug, 'name_en': en, 'name_ar': ar, 'desc_en': '$en, described.', 'desc_ar': 'وصف $ar.', 'price': price, 'list_price': list ?? price, 'on_sale': sale, 'is_new': isNew,
      'featured': featured, 'featured_sort': sort, 'category': category, 'image': '/images/products/$slug.jpg', 'images': images ?? ['/images/products/$slug.jpg'], 'no_exchange': noExchange,
      'brand_slug': brand, 'brand_name_en': brand?.toUpperCase(), 'brand_name_ar': brand == null ? null : 'ماركة $brand', 'fabric': fabric, 'fit_cut': cut,
    };

/// A stand-in for api.php. Each route is answered from the fields below, and every request is recorded.
class FakeShop {
  final asked = <Map<String, dynamic>>[];
  final votes = <Map<String, dynamic>>[];
  final quotes = <Map<String, dynamic>>[];
  final orders = <Map<String, dynamic>>[];
  final read = <String>[];

  int status = 200;
  Map<String, dynamic> answer = {'intent': 'delivery', 'reply': 'Delivery is within 24 hours.', 'data': null};

  Map<String, Object?> routes = {
    'products': [
      row('sculpt-jacket-black', 'Sculpt Jacket — Onyx Black', 'جاكيت سكالبت — أسود', 10, noExchange: true),
      row('sculpt-leggings-black', 'Sculpt Leggings — Onyx Black', 'ليقنز سكالبت — أسود', 8),
      row('sculpt-leggings-navy', 'Sculpt Leggings — Navy', 'ليقنز سكالبت — كحلي', 6, list: 8, sale: true),
      row('sculpt-top-grey', 'Sculpt Top — Grey', 'توب سكالبت — رمادي', 7),
      row('nba-cap', 'Denver Cap — Navy', 'كاب دنفر — كحلي', 12.3, category: 'accessories', brand: 'nba'),
      row('tekno-shorts', 'Tekno Shorts — Black', 'شورت تكنو — أسود', 3, category: 'men', brand: 'eye', isNew: true, fabric: [{'material': 'polyester', 'percent': 90}, {'material': 'elastane', 'percent': 10}]),
    ],
    'stock': [
      for (final (slug, size, left) in [
        ('sculpt-jacket-black', 'M', 5), ('sculpt-jacket-black', 'L', 2), ('sculpt-jacket-black', 'S', 0),
        ('sculpt-leggings-black', 'M', 4), ('sculpt-leggings-navy', 'M', 9), ('sculpt-leggings-navy', 'L', 1),
        ('sculpt-top-grey', 'M', 0), ('nba-cap', 'ONE', 20), ('tekno-shorts', '2XL', 10), ('tekno-shorts', 'S', 10),
      ])
        {'slug': slug, 'size': size, 'sku': '$slug-$size', 'stock': left, 'in_stock': left > 0}
    ],
    'catalogue': {
      'products': [
        for (final s in ['sculpt-jacket-black', 'sculpt-leggings-black']) {'slug': s, 'image_small': '/images/products/responsive/$s-640.webp'}
      ]
    },
    'brands': [
      {'slug': 'ahed', 'name_en': 'AHED', 'name_ar': 'AHED', 'has_logo': 1, 'logo_v': 'abc', 'products': 4},
      {'slug': 'nba', 'name_en': 'NBA', 'name_ar': 'إن بي إيه', 'has_logo': 0, 'logo_v': '', 'products': 1},
      {'slug': 'gone', 'name_en': 'Gone', 'name_ar': 'راحت', 'has_logo': 0, 'logo_v': '', 'products': 1},
    ],
    'slides': {
      'slides': [
        {'id': 1, 'title_en': 'Train hard', 'title_ar': 'تدرّب بجد', 'subtitle_en': 'Sub', 'subtitle_ar': 'سطر', 'cta_label_en': 'Shop women', 'cta_label_ar': 'تسوّق النساء', 'cta_href': '/shop?category=women', 'focal_x': 60, 'focal_y': 20, 'image': 'api.php?r=slide_image&id=1&v=x'},
        {'id': 2, 'title_en': 'Second', 'title_ar': 'الثانية', 'subtitle_en': '', 'subtitle_ar': '', 'cta_label_en': 'Go', 'cta_label_ar': 'اذهب', 'cta_href': '/product/nba-cap', 'focal_x': 50, 'focal_y': 50, 'image': 'api.php?r=slide_image&id=2&v=x'},
      ],
      'hero': {'speed_ms': 5000, 'autoplay': false},
      'promo_bar': {'live': true, 'text_en': 'Delivery within 24 hours', 'text_ar': 'توصيل خلال ٢٤ ساعة', 'href': '/shop'},
    },
    'content': {
      'categories': [
        {'slug': 'women', 'name_en': 'Women', 'name_ar': 'نساء', 'hidden': false},
        {'slug': 'men', 'name_en': 'Men', 'name_ar': 'رجال', 'hidden': false},
        {'slug': 'accessories', 'name_en': 'Accessories', 'name_ar': 'إكسسوارات', 'hidden': true},
        {'slug': 'kids', 'name_en': 'Kids', 'name_ar': 'أطفال', 'hidden': false},
      ],
      'contact': {'phone': '', 'whatsapp': '', 'instagram': 'https://www.instagram.com/x'},
      'returns': {'window_days': 2, 'allow_return': true},
    },
    'shipping': {
      'base_fee_fils': 1000,
      'free_over_fils': 20000,
      'zones': {
        for (final g in ['capital', 'hawalli', 'farwaniya', 'mubarak-al-kabeer', 'ahmadi', 'jahra']) g: {'enabled': g != 'jahra', 'fee_fils': 1000, 'time_en': '', 'time_ar': ''}
      },
    },
  };

  /// Routes that answer with a failure.
  final broken = <String>{};

  /// The total the quote answers, in fils, and whether delivery is open.
  int quoteFils = 9000;
  bool deliveryAvailable = true;
  int quoteStatus = 200;
  Map<String, String> codes = {}; // code -> the refusal, or '' when it is good

  /// The payment methods the shop answers with, and whether that read fails.
  List<String> methods = ['cod', 'knet'];
  bool configFails = false;

  /// The order route: its status and body, and a network failure when set.
  int orderStatus = 200;
  Map<String, dynamic>? orderBody;
  Object? networkError;
  Completer<void>? orderGate;

  /// What r=status answers for a known number; an unknown one gets null.
  final states = <String, Map<String, dynamic>>{};

  SportaApi get api => SportaApi(base: 'https://shop.test', client: MockClient(_handle));

  Future<http.Response> _handle(http.Request req) async {
    if (networkError != null) throw networkError!;
    final route = req.url.queryParameters['r'];
    if (req.method == 'GET') read.add(route ?? '');
    if (broken.contains(route)) return http.Response('{"error":"failed"}', 500);
    if (routes.containsKey(route)) return _json(routes[route]);
    switch (route) {
      case 'assistant':
        asked.add(jsonDecode(req.body) as Map<String, dynamic>);
        return _json(answer, status);
      case 'assistant_feedback':
        votes.add(jsonDecode(req.body) as Map<String, dynamic>);
        return _json({'ok': true});
      case 'discount':
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        quotes.add(body);
        if (quoteStatus != 200) return _json({'error': 'failed'}, quoteStatus);
        final code = body['code'] as String;
        final refusal = code.isEmpty ? '' : (codes[code] ?? 'discount_unknown');
        if (refusal.isNotEmpty) return _json({'error': refusal}, 400);
        final off = code.isEmpty ? 0 : 1000;
        return _json({
          'subtotal': 8.0, 'discount': off / 1000, 'delivery': 1.0, 'total': (quoteFils - off) / 1000, 'total_fils': quoteFils - off, 'delivery_available': deliveryAvailable, 'delivery_free': false,
          'applied': [if (off > 0) {'label': 'Ten off', 'code': code, 'amount': 1.0}],
        });
      case 'checkout_config':
        if (configFails) return _json({'error': 'failed'}, 500);
        return _json({'methods': methods, 'delivery_fee': 1.0, 'default_method': 'cod'});
      case 'order':
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        if (orderGate != null) await orderGate!.future;
        orders.add(body);
        if (orderStatus != 200) return _json(orderBody ?? {'error': 'failed'}, orderStatus);
        states['${body['track_id']}'] = {'payment_status': 'pending', 'payment_method': body['payment_method'], 'fulfilment_status': 'unfulfilled', 'amount': (body['expected_total_fils'] as int) / 1000, 'events': [{'status': 'unfulfilled', 'occurred_at': '2026-12-23 08:00:00'}]};
        return _json({'order_id': orders.length, 'track_id': body['track_id'], 'invoice_key': 'k1', 'amount': (body['expected_total_fils'] as int) / 1000, 'payment_method': body['payment_method']});
      case 'status':
        return _json(states[req.url.queryParameters['id']]);
      case 'invoice':
        if (!states.containsKey(req.url.queryParameters['id'])) return _json(null);
        return _json({
          'placed_at': '2026-12-23 08:00:00', 'amount': 9.0, 'subtotal': 8.0, 'discount_amount': 0, 'delivery_fee': 1.0, 'address': {'area': 'Sharq', 'governorate': 'capital'},
          'items': [{'name_en': 'Sculpt Leggings — Onyx Black', 'name_ar': 'ليقنز سكالبت — أسود', 'qty': 1, 'size': 'M', 'line_total': 8.0}],
        });
    }
    return _json({'error': 'not_found'}, 404);
  }

  http.Response _json(Object? body, [int status = 200]) => http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json'});
}

/// The sounds that were asked for, instead of played.
class Heard extends Sounds {
  final names = <String>[];
  @override
  void emit(String name) => names.add(name);
}

/// Opens the app on a phone of this size, with the shop's own fonts, and waits until the shop is read.
Future<KeptNowhere> open(WidgetTester t, FakeShop shop, {String lang = 'en', bool chatOnly = false, Size size = const Size(390, 844), Sounds? sounds, Open? to, KeptNowhere? kept, Future<void> Function(String, Rect?)? share}) async {
  t.view
    ..devicePixelRatio = 2
    ..physicalSize = size * 2;
  addTearDown(t.view.reset);
  ShopImage.store = PhotoStore(client: MockClient((r) async => http.Response('', 404)), folder: () async => null);
  final k = kept ?? KeptNowhere();
  if (lang.isNotEmpty) k.values.putIfAbsent('lang', () => lang);
  await t.pumpWidget(SportaApp(api: shop.api, facts: facts, kept: k, sounds: sounds, open: to ?? (_) async {}, share: share, chatOnly: chatOnly));
  await t.pumpAndSettle();
  return k;
}

/// The fonts the app ships, so the words take the room they take on a phone.
Future<void> loadFonts() async {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final (family, files) in [
    ('Alexandria', ['Alexandria-SemiBold', 'Alexandria-ExtraBold']),
    ('PlexArabic', ['PlexSansArabic-Regular', 'PlexSansArabic-SemiBold', 'PlexSansArabic-Bold']),
  ]) {
    final loader = FontLoader(family);
    for (final f in files) {
      loader.addFont(Future.value(ByteData.sublistView(File('assets/fonts/$f.ttf').readAsBytesSync())));
    }
    await loader.load();
  }
}

/// A button or a chip by the words a screen reader says.
Finder spoken(Pattern label) => find.bySemanticsLabel(label);

/// Taps what a screen reader calls [label], bringing it on to the screen first.
Future<void> tap(WidgetTester t, Finder f) async {
  if (f.hitTestable().evaluate().isEmpty) await reach(t, f);
  await t.tap(f);
  await t.pumpAndSettle();
}

/// Types into a field by its key, scrolling it into view first.
Future<void> typeIn(WidgetTester t, String key, String text) async {
  await reach(t, find.byKey(ValueKey(key)));
  await t.enterText(find.byKey(ValueKey(key)), text);
  await t.pumpAndSettle();
}

/// Scrolls the front page until [finder] is on it: the pages are lazy lists, so a row far down is not built until it is reached.
Future<void> reach(WidgetTester t, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    final lists = find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down).hitTestable();
    for (final by in [160.0, -160.0]) {
      for (var i = 0; i < 40 && finder.evaluate().isEmpty; i++) {
        await t.drag(lists.last, Offset(0, -by), warnIfMissed: false);
        await t.pump(const Duration(milliseconds: 40));
      }
      if (finder.evaluate().isNotEmpty) break;
    }
  }
  await t.ensureVisible(finder.first);
  await t.pumpAndSettle();
}

/// Fills in who and where, with a Kuwaiti phone and an area from the list.
Future<void> fillDelivery(WidgetTester t, {String area = 'Sharq'}) async {
  await typeIn(t, 'f-name', 'Sara Ali');
  await typeIn(t, 'f-phone', '55512345');
  await reach(t, spoken(RegExp('^Choose your area|^Area: ')));
  await t.tap(spoken(RegExp('^Choose your area|^Area: ')).first); // the total's delivery line says it too
  await t.pumpAndSettle();
  await t.enterText(find.byKey(const ValueKey('area-search')), area);
  await t.pumpAndSettle();
  await t.tap(find.text(area).last);
  await t.pumpAndSettle();
  await typeIn(t, 'f-block', '4');
  await typeIn(t, 'f-street', '12');
  await typeIn(t, 'f-building', '5');
}
