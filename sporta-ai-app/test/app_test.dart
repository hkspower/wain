import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sporta_ai/main.dart';
import 'package:sporta_ai/src/api.dart';
import 'package:sporta_ai/src/sounds.dart';
import 'package:sporta_ai/src/typing.dart';

/// A stand-in for api.php. Each route is answered from the fields below, and every request is recorded.
class FakeShop {
  final asked = <Map<String, dynamic>>[];
  final votes = <Map<String, dynamic>>[];
  final quotes = <Map<String, dynamic>>[];
  final orders = <Map<String, dynamic>>[];
  int status = 200;
  Map<String, dynamic> answer = {'intent': 'delivery', 'reply': 'Delivery is within 24 hours.', 'data': null};

  /// The total the quote answers, in fils, and whether delivery is open.
  int quoteFils = 9000;
  bool deliveryAvailable = true;
  int quoteStatus = 200;

  /// The payment methods the shop answers with, and whether that read fails.
  List<String> methods = ['cod', 'knet'];
  bool configFails = false;

  /// The order route: its status and body, and a network failure when set.
  int orderStatus = 200;
  Map<String, dynamic>? orderBody;
  Object? networkError;
  Completer<void>? orderGate;

  /// Every order route answer is the same shop: the order number is the one the app sent.
  SportaApi get api => SportaApi(base: 'https://shop.test', client: MockClient(_handle));

  Future<http.Response> _handle(http.Request req) async {
    if (networkError != null) throw networkError!;
    final route = req.url.queryParameters['r'];
    switch (route) {
      case 'assistant':
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        asked.add(body);
        return http.Response.bytes(utf8.encode(jsonEncode(answer)), status, headers: {'content-type': 'application/json'});
      case 'assistant_feedback':
        votes.add(jsonDecode(req.body) as Map<String, dynamic>);
        return http.Response('{"ok":true}', 200);
      case 'discount':
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        quotes.add(body);
        if (quoteStatus != 200) return http.Response('{"error":"failed"}', quoteStatus);
        return _json({
          'subtotal': 8.0,
          'discount': 0,
          'delivery': 1.0,
          'total': quoteFils / 1000,
          'total_fils': quoteFils,
          'delivery_available': deliveryAvailable,
          'delivery_free': false,
        });
      case 'checkout_config':
        if (configFails) return http.Response('{"error":"failed"}', 500);
        return _json({'methods': methods, 'delivery_fee': 1.0, 'default_method': 'cod'});
      case 'order':
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        if (orderGate != null) await orderGate!.future;
        orders.add(body);
        if (orderStatus != 200) {
          return http.Response(jsonEncode(orderBody ?? {'error': 'failed'}), orderStatus, headers: {'content-type': 'application/json'});
        }
        return _json({
          'order_id': orders.length,
          'track_id': body['track_id'],
          'amount': (body['expected_total_fils'] as int) / 1000,
          'payment_method': body['payment_method'],
        });
    }
    return http.Response('{"error":"not_found"}', 404);
  }

  http.Response _json(Map<String, dynamic> body) =>
      http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: {'content-type': 'application/json'});
}

Map<String, dynamic> hoodie({List<String> sizes = const ['M', 'L']}) => {
      'slug': 'hoodie',
      'name': 'Sporta Hoodie',
      'price_kwd': '8.000',
      'sale': true,
      'list_price_kwd': '10.000',
      'sizes': sizes,
      'url': '/product/hoodie',
      'buyable': true,
    };

/// Types into a field by its key, scrolling it into view first.
Future<void> typeIn(WidgetTester t, String key, String text) async {
  await t.ensureVisible(find.byKey(ValueKey(key)));
  await t.enterText(find.byKey(ValueKey(key)), text);
  await t.pumpAndSettle();
}

/// Scrolls the sheet until [finder] is on screen: the sheet is a lazy list, so a row far down is not built until it is reached.
Future<void> reach(WidgetTester t, Finder finder) async {
  await t.scrollUntilVisible(finder, 120, scrollable: find.byType(Scrollable).first);
  await t.pumpAndSettle();
}

/// Fills the delivery details that the order sheet asks for, with a Kuwaiti phone.
Future<void> fillDelivery(WidgetTester t) async {
  await typeIn(t, 'f-name', 'Sara Ali');
  await typeIn(t, 'f-phone', '55512345');
  await t.ensureVisible(find.byKey(const ValueKey('gov-capital')));
  await t.tap(find.byKey(const ValueKey('gov-capital')));
  await t.pumpAndSettle();
  await typeIn(t, 'f-area', 'Sharq');
  await typeIn(t, 'f-block', '4');
  await typeIn(t, 'f-street', '12');
  await typeIn(t, 'f-building', '5');
}

/// An answer takes its time: the thinking row, then the words coming in. Past both, to a screen that stands still.
Future<void> answered(WidgetTester t) async {
  await t.pump();
  await t.pump(const Duration(milliseconds: 1500));
  await t.pump();
  await t.pump(const Duration(seconds: 3));
  await t.pumpAndSettle();
}

/// The sounds that were asked for, instead of played.
class Heard extends Sounds {
  final names = <String>[];
  @override
  void emit(String name) => names.add(name);
}

/// Asks for hoodies so a product card with its size chips is on screen, then opens the order sheet with one line in it.
Future<void> addHoodie(WidgetTester t, SportaAiApp app, {String size = 'L'}) async {
  await t.pumpWidget(app);
  await t.tap(find.text('Something for the gym'));
  await answered(t);
  await t.ensureVisible(find.widgetWithText(OutlinedButton, size));
  await t.tap(find.widgetWithText(OutlinedButton, size));
  await t.pumpAndSettle();
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('opens in Arabic, right to left, with starters', (t) async {
    await t.pumpWidget(SportaAiApp(api: FakeShop().api));
    await t.pumpAndSettle();
    expect(find.text('كيف أقدر أساعدك؟'), findsOneWidget);
    expect(find.text('وين طلبي؟'), findsOneWidget);
    expect(Directionality.of(t.element(find.text('وين طلبي؟'))), TextDirection.rtl);
  });

  testWidgets('switching to English is saved', (t) async {
    final saved = <String>[];
    await t.pumpWidget(SportaAiApp(api: FakeShop().api, save: saved.add));
    await t.tap(find.text('English'));
    await t.pumpAndSettle();
    expect(find.text('How can I help?'), findsOneWidget);
    expect(saved, ['en']);
  });

  testWidgets('a question gets an answer, and a thumbs down is sent with a person offered', (t) async {
    final shop = FakeShop();
    final opened = <String>[];
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.enterText(find.byType(TextField), 'how long is delivery');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(shop.asked, [
      {'message': 'how long is delivery', 'lang': 'en', 'about': {'g': 1}}
    ]);
    expect(find.text('Delivery is within 24 hours.'), findsOneWidget);
    await t.tap(find.byTooltip('Not helpful'));
    await t.pumpAndSettle();
    expect(shop.votes.single['helpful'], false);
    expect(shop.votes.single['question'], 'how long is delivery');
    await t.tap(find.text('Ask us on WhatsApp'));
    expect(opened, ['https://wa.me/96522091914?text=how%20long%20is%20delivery']);
  });

  testWidgets('product cards show price, size chips and the shop link', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Here is what I found:',
        'data': {
          'kind': 'products',
          'items': [
            hoodie(),
            {'slug': 'cap', 'name': 'Cap', 'price_kwd': '4.000', 'sizes': [], 'buyable': false},
          ],
        },
      };
    final opened = <String>[];
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    expect(find.text('KWD 8.000'), findsOneWidget);
    expect(find.text('KWD 10.000'), findsOneWidget);
    expect(find.text('Pick a size'), findsOneWidget);
    expect(find.widgetWithText(OutlinedButton, 'M'), findsOneWidget);
    expect(find.widgetWithText(OutlinedButton, 'L'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Sold out'), 100, scrollable: find.byType(Scrollable).first);
    expect(find.text('Sold out'), findsOneWidget);
    expect(find.text('View on the shop'), findsWidgets);
    await t.tap(find.text('View on the shop').first);
    expect(opened.single, 'https://shop.test/product/hoodie');
  });

  testWidgets('a one-size product adds with one button', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie(sizes: ['ONE'])]},
      };
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    expect(find.text('Pick a size'), findsNothing);
    await t.tap(find.text('Add to my order'));
    await t.pumpAndSettle();
    expect(find.text('Your order · 1'), findsOneWidget);
    expect(find.text('In your order'), findsOneWidget);
  });

  testWidgets('the same size again adds one to the quantity; another size is another line', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    await t.tap(find.widgetWithText(OutlinedButton, 'M'));
    await t.pumpAndSettle();
    await t.tap(find.widgetWithText(OutlinedButton, 'M'));
    await t.pumpAndSettle();
    expect(find.text('Your order · 2'), findsOneWidget);
    await t.tap(find.widgetWithText(OutlinedButton, 'L'));
    await t.pumpAndSettle();
    expect(find.text('Your order · 3'), findsOneWidget);
  });

  testWidgets('an order card shows its stage', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'حالة طلبك:',
        'data': {'kind': 'order', 'track': 'SP1ABC', 'amount': '9.000', 'paid': false, 'stage': 'shipped'},
      };
    final opened = <String>[];
    final copied = <String>[];
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
      return null;
    });
    await t.pumpWidget(SportaAiApp(api: shop.api, open: (u) async => opened.add(u)));
    await t.enterText(find.byType(TextField), 'SP1ABC');
    await t.tap(find.byTooltip('إرسال'));
    await answered(t);
    expect(find.text('SP1ABC'), findsWidgets);
    expect(find.text('مع المندوب'), findsOneWidget);
    expect(find.text('9.000 د.ك.'), findsOneWidget);
    await t.tap(find.text('انسخ الرقم وتتبّع الطلب'));
    await t.pumpAndSettle();
    expect(copied, ['SP1ABC']);
    expect(opened, ['https://shop.test/track']);
  });

  testWidgets('a busy shop says so and lets the question be asked again', (t) async {
    final shop = FakeShop()..status = 503;
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.enterText(find.byType(TextField), 'hi');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(find.textContaining('busy at the moment'), findsOneWidget);
    expect(find.byTooltip('Not helpful'), findsNothing);
    shop.status = 200;
    await t.tap(find.text('Try again'));
    await answered(t);
    expect(find.text('Delivery is within 24 hours.'), findsOneWidget);
    expect(find.textContaining('busy at the moment'), findsNothing);
    expect(shop.asked.length, 2);
  });

  testWidgets('an order placed in the app goes through the shop, cash opens the result page, and the number is kept in the chat', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    final opened = <String>[];
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    expect(find.text('Your order · 1'), findsOneWidget);

    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    expect(shop.quotes.last['items'], [
      {'slug': 'hoodie', 'qty': 1, 'size': 'L'},
    ]);
    await fillDelivery(t);
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();

    expect(shop.orders.single['items'], [
      {'slug': 'hoodie', 'qty': 1, 'size': 'L'},
    ]);
    expect(shop.orders.single['customer']['phone'], '96555512345');
    expect(shop.orders.single['customer']['governorate'], 'capital');
    expect(shop.orders.single['expected_total_fils'], 9000);
    expect(shop.orders.single['payment_method'], 'cod');
    expect(shop.orders.single['discount_code'], '');
    final track = shop.orders.single['track_id'] as String;
    expect(track, matches(RegExp(r'^SP[0-9A-Z]{2,28}$')));
    expect(opened.single, 'https://shop.test/payment/result?status=cod&trackid=$track&lang=en');
    expect(find.textContaining('Your order is in.'), findsOneWidget);
    expect(find.text('Copy number'), findsOneWidget);
    expect(find.text('Your order · 1'), findsNothing);
  });

  testWidgets('KNET opens the bank page with the same number', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    final opened = <String>[];
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    await reach(t, find.text('KNET (debit card)'));
    await t.tap(find.text('KNET (debit card)'));
    await t.pumpAndSettle();
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    final track = shop.orders.single['track_id'];
    expect(shop.orders.single['payment_method'], 'knet');
    expect(opened.single, 'https://shop.test/knet/pay.php?trackid=$track&lang=en');
  });

  testWidgets('a total that moved is named, and the order is not sent with the old figure', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    shop
      ..orderStatus = 409
      ..orderBody = {'error': 'quote_changed', 'total_fils': 9500};
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(find.textContaining('The total changed since you saw it.'), findsOneWidget);
    expect(shop.orders.length, 1);
    expect(find.text('Your order · 1'), findsNothing);
  });

  testWidgets('a failed order keeps its number, so the retry is the same attempt', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    final opened = <String>[];
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    shop.orderStatus = 503;
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(find.textContaining('The order did not go through.'), findsOneWidget);
    shop.orderStatus = 200;
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(shop.orders.length, 2);
    expect(shop.orders[0]['track_id'], shop.orders[1]['track_id']);
    expect(opened.length, 1);
  });

  testWidgets('a dropped connection is named as not sent', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    shop.networkError = Exception('no network');
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(find.text('You seem to be offline. The order was not sent.'), findsOneWidget);
    expect(shop.orders, isEmpty);
  });

  testWidgets('a second tap while the order is going does not send it twice', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    final gate = Completer<void>();
    shop.orderGate = gate;
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pump();
    expect(find.text('Placing your order…'), findsOneWidget);
    await t.tap(find.text('Placing your order…'));
    await t.pump();
    gate.complete();
    await t.pumpAndSettle();
    expect(shop.orders.length, 1);
  });

  testWidgets('empty details are named in their fields and nothing is sent', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(find.text('Check the fields marked below.'), findsOneWidget);
    expect(find.text('Enter your name'), findsOneWidget);
    await reach(t, find.text('Choose the governorate'));
    expect(find.text('Choose the governorate'), findsOneWidget);
    expect(shop.orders, isEmpty);
  });

  testWidgets('a failed read of the payment methods can be retried', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      }
      ..configFails = true;
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await reach(t, find.text('Could not load the payment methods.'));
    expect(find.text('Could not load the payment methods.'), findsOneWidget);
    shop.configFails = false;
    await reach(t, find.text('Try again'));
    await t.tap(find.text('Try again'));
    await t.pumpAndSettle();
    await reach(t, find.text('Cash on delivery'));
    expect(find.text('Cash on delivery'), findsOneWidget);
    expect(find.text('KNET (debit card)'), findsOneWidget);
  });

  testWidgets('an area the shop does not deliver to says so before the order', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      }
      ..deliveryAvailable = false;
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await reach(t, find.byKey(const ValueKey('gov-jahra')));
    await t.tap(find.byKey(const ValueKey('gov-jahra')));
    await t.pumpAndSettle();
    // The totals are at the top of the sheet: scroll back up to them.
    await t.scrollUntilVisible(find.text('We do not deliver to this governorate right now. Choose another.'), -120, scrollable: find.byType(Scrollable).first);
    expect(find.text('We do not deliver to this governorate right now. Choose another.'), findsOneWidget);
    await fillDelivery(t);
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    expect(shop.orders, isEmpty);
  });

  testWidgets('the sheet changes quantities and removes lines, and the tray follows', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await t.tap(find.byTooltip('More'));
    await t.pumpAndSettle();
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.text('Your order · 2'), findsOneWidget);
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await t.tap(find.byTooltip('Remove from order'));
    await t.pumpAndSettle();
    expect(find.text('Your order is empty. Add an item from the chat.'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.text('Your order · 2'), findsNothing);
  });

  testWidgets('the delivery details are kept on this phone when asked, and come back next time', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Found it.',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await addHoodie(t, SportaAiApp(api: shop.api, lang: 'en'));
    await t.tap(find.text('Review order'));
    await t.pumpAndSettle();
    await fillDelivery(t);
    await t.tap(find.text('Place order · KWD 9.000'));
    await t.pumpAndSettle();
    final prefs = await SharedPreferences.getInstance();
    final saved = jsonDecode(prefs.getString('delivery')!) as Map<String, dynamic>;
    expect(saved['name'], 'Sara Ali');
    expect(saved['phone'], '96555512345');
    expect(saved['governorate'], 'capital');
  });

  // ---------------------------------------------------------------- how an answer arrives

  const long = 'Delivery inside Kuwait is within 24 hours for confirmed orders, and it costs 1 KWD to every area.';

  testWidgets('it thinks in two steps, then types, and what stands under the answer waits for the last word', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': long,
        'data': {'kind': 'products', 'items': [hoodie()]},
        'next': ['Show me more'],
      };
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.enterText(find.byType(TextField), 'hoodies');
    await t.tap(find.byTooltip('Send'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    expect(find.text('Thinking'), findsOneWidget);
    expect(find.text('Thinking…'), findsOneWidget); // under the name, in the bar
    expect(find.byType(Dots), findsOneWidget);
    await t.pump(const Duration(milliseconds: 600));
    await t.pump();
    expect(find.text('Looking in the shop'), findsOneWidget);
    expect(find.text(long), findsNothing);
    await t.pump(const Duration(milliseconds: 800));
    await t.pump();
    expect(find.byType(ThinkingRow), findsNothing);
    expect(find.byType(TypedText), findsOneWidget);
    expect(find.text('Typing…'), findsOneWidget);
    double under() => t.widget<AnimatedOpacity>(find.ancestor(of: find.text('Sporta Hoodie'), matching: find.byType(AnimatedOpacity)).first).opacity;
    expect(under(), 0);
    final size = t.getSize(find.byType(TypedText));
    await t.pump(const Duration(milliseconds: 900));
    expect(t.getSize(find.byType(TypedText)), size, reason: 'the bubble has its final size from the first word');
    await t.pump(const Duration(seconds: 2));
    await t.pumpAndSettle();
    expect(find.byType(TypedText), findsNothing);
    expect(find.text(long), findsOneWidget);
    expect(under(), 1);
    expect(find.text('Pieces, orders and delivery'), findsOneWidget);
  });

  testWidgets('a tap on the answer shows all of it', (t) async {
    final shop = FakeShop()..answer = {'reply': long, 'data': null};
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.enterText(find.byType(TextField), 'delivery');
    await t.tap(find.byTooltip('Send'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 1500));
    await t.pump();
    expect(find.byType(TypedText), findsOneWidget);
    await t.tap(find.byType(TypedText));
    await t.pump();
    expect(find.byType(TypedText), findsNothing);
    expect(find.text(long), findsOneWidget);
    await t.pumpAndSettle();
  });

  testWidgets('with reduced motion nothing is typed', (t) async {
    final shop = FakeShop()..answer = {'reply': long, 'data': null};
    t.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.enterText(find.byType(TextField), 'delivery');
    await t.tap(find.byTooltip('Send'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 750));
    await t.pump();
    expect(find.byType(TypedText), findsNothing);
    expect(find.text(long), findsOneWidget);
    await t.pumpAndSettle();
  });

  testWidgets('sounds: a note when a question goes out, taps while it types, two notes at the end, and one tap turns them off', (t) async {
    final heard = Heard();
    final saved = <bool>[];
    final shop = FakeShop()..answer = {'reply': long, 'data': null};
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en', sounds: heard, saveSound: saved.add));
    await t.enterText(find.byType(TextField), 'delivery');
    await t.tap(find.byTooltip('Send'));
    await t.pump();
    expect(heard.names, ['sent']);
    await answered(t);
    expect(heard.names.first, 'sent');
    expect(heard.names.last, 'answer');
    expect(heard.names.where((n) => n == 'tick').length, inInclusiveRange(8, 30));
    await t.tap(find.byTooltip('Turn sounds off'));
    await t.pump();
    expect(saved, [false]);
    heard.names.clear();
    await t.enterText(find.byType(TextField), 'delivery again');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(heard.names, isEmpty);
    shop.status = 503;
    await t.tap(find.byTooltip('Turn sounds on'));
    heard.names.clear();
    await t.enterText(find.byType(TextField), 'delivery');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(heard.names, ['sent', 'failed']);
  });

  // ---------------------------------------------------------------- the talk

  testWidgets('the note of one answer goes with the next question, and what it offers is asked with a tap', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Here is what I found:',
        'data': {'kind': 'products', 'items': [hoodie()]},
        'about': {'i': 'hoodies', 'n': 4, 'p': 4, 't': '', 'l': 'i', 'm': 0, 'g': 2, 'v': '', 'w': ''},
        'next': ['Show me more', 'Anything cheaper?', 'When will it arrive?', 'What goes with it?', 'one too many', 7],
      };
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en'));
    await t.enterText(find.byType(TextField), 'hoodies');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(find.text('one too many'), findsNothing);
    await t.ensureVisible(find.text('Anything cheaper?'));
    await t.tap(find.text('Anything cheaper?'));
    await answered(t);
    expect(shop.asked.last['message'], 'Anything cheaper?');
    expect(shop.asked.last['about']['i'], 'hoodies');
    // only under the latest answer
    expect(find.widgetWithText(OutlinedButton, 'Show me more'), findsOneWidget);
  });

  testWidgets('an answer in the other language reads in its own direction, its card too, and the app can follow', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Here is what I found:',
        'lang': 'en',
        'data': {'kind': 'products', 'items': [hoodie()]},
      };
    await t.pumpWidget(SportaAiApp(api: shop.api));
    await t.enterText(find.byType(TextField), 'show me hoodies');
    await t.tap(find.byTooltip('إرسال'));
    await answered(t);
    expect(t.widget<SelectableText>(find.widgetWithText(SelectableText, 'Here is what I found:')).textDirection, TextDirection.ltr);
    expect(find.text('Pick a size'), findsOneWidget);
    expect(find.text('KWD 8.000'), findsOneWidget);
    expect(Directionality.of(t.element(find.text('Pick a size'))), TextDirection.ltr);
    expect(find.text('هل أفادك الرد؟'), findsOneWidget); // the app itself is still Arabic
    await t.ensureVisible(find.text('Show the whole app in English'));
    await t.tap(find.text('Show the whole app in English'));
    await t.pumpAndSettle();
    expect(find.text('Was this helpful?'), findsOneWidget);
    expect(find.text('Show the whole app in English'), findsNothing);
  });

  testWidgets('an answer that ends with a person has WhatsApp under it, with the question written', (t) async {
    final shop = FakeShop()..answer = {'intent': 'contact', 'reply': 'I am sorry about this. WhatsApp us on +965 6555 1234 and someone will help you.', 'data': null};
    final opened = <String>[];
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.enterText(find.byType(TextField), 'you are useless');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    await t.tap(find.widgetWithText(FilledButton, 'Ask us on WhatsApp'));
    expect(opened, ['https://wa.me/96565551234?text=you%20are%20useless']);
    shop.answer = {'intent': 'delivery', 'reply': 'Ask us on WhatsApp +965 22091914 before you order.', 'data': null};
    await t.enterText(find.byType(TextField), 'delivery');
    await t.tap(find.byTooltip('Send'));
    await answered(t);
    expect(find.widgetWithText(FilledButton, 'Ask us on WhatsApp'), findsOneWidget); // the first answer's
  });

  group('the pieces an answer is typed in', () {
    test('are the answer, cut at white space only', () {
      const ar = 'التوصيل خلال ٢٤ ساعة.\nراسلنا على \u200E+965 22091914 الحين، المقاسات S, M, L متوفرة.';
      for (final (text, rtl) in [(ar, true), (long, false), ('  two  spaces ', false)]) {
        expect(unitsOf(text, rtl: rtl).join(), text);
      }
      expect(unitsOf(ar, rtl: true), contains('\u200E+965 22091914 '));
      expect(unitsOf(ar, rtl: true), contains('S, M, L '));
      expect(unitsOf('word ' * 400, rtl: false).length, lessThanOrEqualTo(maxUnits));
    });
    test('start in order and end in good time', () {
      final p = revealPlan(unitsOf(long, rtl: false));
      expect(p.delays.first, 0);
      expect([...p.delays]..sort(), p.delays);
      expect(p.total, lessThanOrEqualTo(revealMax + wordFade));
      expect(revealPlan(unitsOf('word ' * 400, rtl: false)).total, lessThanOrEqualTo(revealMax + wordFade));
      final ticks = ticksOf(p.delays);
      for (var i = 1; i < ticks.length; i++) {
        expect(ticks[i] - ticks[i - 1], greaterThanOrEqualTo(tickGap));
      }
    });
  });
}
