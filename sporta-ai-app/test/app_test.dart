import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta/sporta.dart';
import 'package:sporta_ai/main.dart' as app;

/// This app is the Sporta app opened as the chat alone (lib/main.dart). Everything the chat does is tested there, in
/// ../sporta-app/test. What is checked here is what only this app can get wrong: that the chat really is the whole app, that it
/// starts in Arabic, and that the words, pictures and fonts are found inside the `sporta` package.

const _welcome = 'كيف أقدر أساعدك؟';

/// The tabs of the Sporta app. None of them belongs on the screen of this one.
const _tabs = ['الرئيسية', 'المتجر', 'السلة', 'المزيد'];

void _phone(WidgetTester t) {
  t.view
    ..devicePixelRatio = 2
    ..physicalSize = const Size(390, 844) * 2;
  addTearDown(t.view.reset);
  addTearDown(() => assetPackage = null);
}

Future<void> _alone(WidgetTester t) async {
  expect(find.text(_welcome), findsOneWidget);
  // Arabic is the default, as on the website, and it reads right to left.
  expect(Directionality.of(t.element(find.text(_welcome))), TextDirection.rtl);
  // The chat is the whole app: one box to write in, and none of the shop's tabs.
  expect(find.byType(TextField), findsOneWidget);
  for (final tab in _tabs) {
    expect(find.text(tab), findsNothing,
        reason: 'a tab of the Sporta app is on the screen: $tab');
  }
  // The S of the welcome is a picture of the sporta package, and it is really there.
  final mark = find.byWidgetPredicate((w) =>
      w is Image &&
      w.image is AssetImage &&
      (w.image as AssetImage).assetName == 'packages/sporta/assets/mark.png');
  expect(mark, findsWidgets);
  await t.runAsync(() => precacheImage(
      (t.widget(mark.first) as Image).image, t.element(mark.first)));
  expect(t.takeException(), isNull,
      reason: 'the picture was not found in the package');
}

void main() {
  testWidgets(
      'the real start (lib/main.dart): the chat alone, in Arabic, with what it needs from the Sporta package',
      (t) async {
    _phone(t);
    // The start reads a file of the package and asks the phone for what it keeps: real waiting, so it runs outside the test's clock.
    // No shop answers here (a test has no network), and the chat opens all the same.
    await t.runAsync(() async {
      await app.main();
      await Future<void>.delayed(const Duration(milliseconds: 200));
    });
    await t.pumpAndSettle();
    expect(assetPackage, 'sporta');
    await _alone(t);
  });

  testWidgets('a question in Arabic goes to the shop and its answer is shown',
      (t) async {
    _phone(t);
    assetPackage = 'sporta';
    final asked = <Map<String, dynamic>>[];
    final shop = MockClient((req) async {
      Object? body;
      switch (req.url.queryParameters['r']) {
        case 'assistant':
          asked.add(jsonDecode(req.body) as Map<String, dynamic>);
          body = {
            'intent': 'delivery',
            'reply': 'التوصيل خلال ٢٤ ساعة.',
            'lang': 'ar',
            'data': null
          };
        case 'products' || 'stock' || 'brands':
          body = <Object>[];
        default:
          return http.Response('{"error":"not_found"}', 404,
              headers: {'content-type': 'application/json'});
      }
      return http.Response.bytes(utf8.encode(jsonEncode(body)), 200,
          headers: {'content-type': 'application/json'});
    });
    final facts = (await t.runAsync(Facts.load))!;
    await t.pumpWidget(SportaApp(
        api: SportaApi(base: 'https://shop.test', client: shop),
        facts: facts,
        kept: KeptNowhere(),
        open: (_) async {},
        chatOnly: true));
    await t.pumpAndSettle();
    await _alone(t);

    await t.enterText(find.byType(TextField), 'متى يوصل الطلب؟');
    await t.testTextInput.receiveAction(TextInputAction.send);
    for (var i = 0;
        i < 200 && find.textContaining('التوصيل خلال').evaluate().isEmpty;
        i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    await t.pumpAndSettle();
    expect(asked.single['message'], 'متى يوصل الطلب؟');
    expect(asked.single['lang'], 'ar');
    expect(find.textContaining('التوصيل خلال'), findsWidgets);
    expect(t.takeException(), isNull);
  });
}
