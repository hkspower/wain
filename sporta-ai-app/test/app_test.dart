import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta_ai/main.dart';
import 'package:sporta_ai/src/api.dart';

/// A stand-in for api.php: answers the assistant and counts votes.
class FakeShop {
  final asked = <Map<String, dynamic>>[];
  final votes = <Map<String, dynamic>>[];
  int status = 200;
  Map<String, dynamic> answer = {'intent': 'delivery', 'reply': 'Delivery is within 24 hours.', 'data': null};

  SportaApi get api => SportaApi(base: 'https://shop.test', client: MockClient((req) async {
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        expect(req.headers['Content-Type'], startsWith('application/json'));
        if (req.url.query == 'r=assistant_feedback') {
          votes.add(body);
          return http.Response('{"ok":true}', 200);
        }
        expect(req.url.toString(), 'https://shop.test/api/api.php?r=assistant');
        asked.add(body);
        return http.Response.bytes(utf8.encode(jsonEncode(answer)), status, headers: {'content-type': 'application/json'});
      }));
}

void main() {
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
    await t.pumpAndSettle();
    expect(shop.asked, [{'message': 'how long is delivery', 'lang': 'en'}]);
    expect(find.text('Delivery is within 24 hours.'), findsOneWidget);
    await t.tap(find.byTooltip('Not helpful'));
    await t.pumpAndSettle();
    expect(shop.votes.single['helpful'], false);
    expect(shop.votes.single['question'], 'how long is delivery');
    await t.tap(find.text('Ask us on WhatsApp'));
    expect(opened, ['https://wa.me/96522091914']);
  });

  testWidgets('product cards show price and sizes and open the shop', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'Here is what I found:',
        'data': {
          'kind': 'products',
          'items': [
            {'slug': 'hoodie', 'name': 'Sporta Hoodie', 'price_kwd': '8.000', 'sale': true, 'list_price_kwd': '10.000', 'sizes': ['M', 'L'], 'url': '/product/hoodie', 'buyable': true},
            {'slug': 'cap', 'name': 'Cap', 'price_kwd': '4.000', 'sizes': [], 'buyable': false},
          ],
        },
      };
    final opened = <String>[];
    await t.pumpWidget(SportaAiApp(api: shop.api, lang: 'en', open: (u) async => opened.add(u)));
    await t.tap(find.text('How can I pay?'));
    await t.pumpAndSettle();
    expect(find.text('KWD 8.000'), findsOneWidget);
    expect(find.text('KWD 10.000'), findsOneWidget);
    expect(find.text('Sizes: M · L'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Sold out'), 100, scrollable: find.byType(Scrollable).first);
    expect(find.text('Sold out'), findsOneWidget);
    expect(find.text('View on the shop'), findsOneWidget);
    await t.ensureVisible(find.text('Order on the shop').first);
    await t.tap(find.text('Order on the shop').first);
    expect(opened.single, 'https://shop.test/product/hoodie');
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
    await t.pumpAndSettle();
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
    await t.pumpAndSettle();
    expect(find.textContaining('busy at the moment'), findsOneWidget);
    expect(find.byTooltip('Not helpful'), findsNothing);
    shop.status = 200;
    await t.tap(find.text('Try again'));
    await t.pumpAndSettle();
    expect(find.text('Delivery is within 24 hours.'), findsOneWidget);
    expect(find.textContaining('busy at the moment'), findsNothing);
    expect(shop.asked.length, 2);
  });
}
