import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sporta/src/bag_screen.dart';
import 'package:sporta/src/checkout.dart';
import 'package:sporta/src/order.dart';
import 'package:sporta/src/placed.dart';

import 'fake_shop.dart';

/// A bag as the phone keeps it.
String bagOf(List<(String, String?, int)> lines) => jsonEncode([
      for (final (slug, size, qty) in lines) CartLine(slug: slug, name: slug, price: 1, size: size, fit: size == null ? null : 'slim', qty: qty).toJson(),
    ]);

const oneLeggings = [('sculpt-leggings-black', 'M', 1)];

/// The app opened on a phone that already has these in its bag, at the bag.
Future<KeptNowhere> atBag(WidgetTester t, FakeShop shop, {List<(String, String?, int)> lines = oneLeggings, String lang = 'en', Open? to, KeptNowhere? kept, Size size = const Size(390, 844)}) async {
  final k = kept ?? KeptNowhere();
  k.values['bag'] = bagOf(lines);
  await open(t, shop, kept: k, lang: lang, to: to, size: size);
  await t.tap(spoken(RegExp(lang == 'ar' ? '^السلة' : '^Bag, ')));
  await t.pumpAndSettle();
  return k;
}

Future<KeptNowhere> atCheckout(WidgetTester t, FakeShop shop, {List<(String, String?, int)> lines = oneLeggings, Open? to, KeptNowhere? kept}) async {
  final k = await atBag(t, shop, lines: lines, to: to, kept: kept);
  await tap(t, find.text('Checkout'));
  return k;
}

Finder get place => find.textContaining('Place order');

void main() {
  setUpAll(loadFonts);

  // ---------------------------------------------------------------- the bag

  testWidgets('the bag takes the shop’s newest names and prices, counts, removes and puts back', (t) async {
    final shop = FakeShop();
    final kept = await atBag(t, shop, lines: [('sculpt-leggings-navy', 'M', 2), ('nba-cap', 'ONE', 1)]);
    expect(find.text('Bag · 3 items'), findsOneWidget);
    expect(find.text('Sculpt Leggings — Navy'), findsOneWidget); // kept under another name
    expect(find.text('Size M · Slim fit'), findsOneWidget);
    expect(find.text('One size · Slim fit'), findsOneWidget);
    expect(find.text('KWD 12.000'), findsOneWidget);
    expect(find.text('KWD 24.300'), findsOneWidget); // 2 × 6 + 12.3
    expect(find.text('Delivery is free for this bag'), findsOneWidget);
    await tap(t, find.byTooltip('Remove: Denver Cap — Navy'));
    expect(find.text('Bag · 2 items'), findsOneWidget);
    expect(find.text('KWD 8.000 more and delivery is free'), findsOneWidget);
    await tap(t, find.text('Undo'));
    expect(find.text('Bag · 3 items'), findsOneWidget);
    expect((jsonDecode(kept.values['bag']!) as List).length, 2);
    await tap(t, find.byTooltip('Less').first);
    expect(find.text('Bag · 2 items'), findsOneWidget);
  });

  testWidgets('the quantity stops at what is left, and a line that asks for more says so', (t) async {
    await atBag(t, FakeShop(), lines: [('sculpt-jacket-black', 'L', 3)]);
    expect(find.text('Only 2 left in this size'), findsOneWidget);
    expect(t.widget<QtyStepper>(find.byType(QtyStepper)).most, 2);
    await tap(t, find.byTooltip('Less'));
    expect(find.text('Only 2 left in this size'), findsNothing);
    await tap(t, find.byTooltip('More'));
    expect(t.widget<QtyStepper>(find.byType(QtyStepper)).qty, 2);
  });

  testWidgets('what is sold out or gone stops the checkout until it is removed', (t) async {
    await atBag(t, FakeShop(), lines: [('sculpt-jacket-black', 'S', 1), ('no-such-thing', 'M', 1), ...oneLeggings]);
    expect(find.text('This size is sold out. Remove it to go on.'), findsOneWidget);
    expect(find.text('No longer in the shop. Remove it to go on.'), findsOneWidget);
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Checkout')).onPressed, isNull);
    await tap(t, find.byTooltip('Remove: Sculpt Jacket — Onyx Black'));
    await tap(t, find.byTooltip('Remove: no-such-thing'));
    expect(find.text('Remove what cannot be ordered first.'), findsNothing);
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Checkout')).onPressed, isNotNull);
  });

  testWidgets('an empty bag leads to the shop', (t) async {
    await open(t, FakeShop());
    await t.tap(spoken('Bag'));
    await t.pumpAndSettle();
    expect(find.text('Your bag is empty'), findsOneWidget);
    await tap(t, find.text('Start shopping'));
    expect(find.text('6 products').hitTestable(), findsOneWidget);
  });

  // ---------------------------------------------------------------- the order

  testWidgets('a cash order: priced by the shop, sent once with what was seen, remembered on the phone', (t) async {
    final shop = FakeShop();
    final kept = await atCheckout(t, shop);
    expect(find.text('Choose your area'), findsWidgets); // no delivery fee is named before the area is known
    await fillDelivery(t);
    await typeIn(t, 'f-note', 'Ring twice');
    expect(shop.quotes.last['governorate'], 'capital');
    expect(shop.quotes.last['items'], [{'slug': 'sculpt-leggings-black', 'qty': 1, 'size': 'M', 'fit': 'slim'}]);
    await tap(t, find.text('Place order · KWD 9.000'));

    final sent = shop.orders.single;
    expect(sent['customer'], {'name': 'Sara Ali', 'phone': '96555512345', 'governorate': 'capital', 'area': 'Sharq', 'block': '4', 'street': '12', 'building': '5', 'floor': '', 'flat': '', 'note': 'Ring twice'});
    expect([sent['payment_method'], sent['expected_total_fils'], sent['discount_code'], sent['lang']], ['cod', 9000, '', 'en']);
    expect(jsonEncode(sent['items']), isNot(contains('price')));
    final track = '${sent['track_id']}';
    expect(find.byType(PlacedScreen), findsOneWidget);
    expect(find.text('Your order is in'), findsOneWidget);
    expect(find.text(track), findsOneWidget);
    expect(find.textContaining('Have KWD 9.000 ready for the driver'), findsOneWidget);
    expect(kept.values['bag'], '[]');
    final order = (jsonDecode(kept.values['orders']!) as List).single as Map;
    expect([order['track'], order['key'], order['pieces']], [track, 'k1', 1]);
    final address = jsonDecode(kept.values['delivery']!) as Map;
    expect([address['name'], address['governorate'], address['note']], ['Sara Ali', 'capital', '']); // a note is about one delivery

    // back is the shop, not the checkout with an empty bag
    await t.binding.handlePopRoute();
    await t.pumpAndSettle();
    expect(find.byType(Checkout), findsNothing);
    expect(find.text('Your bag is empty'), findsOneWidget);
  });

  // The owner's reports name where an order came from. The website sends the advertisement it was opened from; the app says "the app".
  for (final (platform, word) in [(TargetPlatform.iOS, 'ios'), (TargetPlatform.android, 'android')]) {
    testWidgets('an order says it came from the app, and from which kind of phone ($word)', (t) async {
      debugDefaultTargetPlatformOverride = platform;
      try {
        final shop = FakeShop();
        await atCheckout(t, shop);
        await fillDelivery(t);
        await tap(t, place);
        expect(shop.orders.single['attribution'], {'utm_source': 'sporta-app', 'utm_medium': word});
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });
  }

  testWidgets('the number is copied, and the order is followed from there', (t) async {
    final shop = FakeShop();
    final copied = <String>[];
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied.add('${(call.arguments as Map)['text']}');
      return null;
    });
    await atCheckout(t, shop);
    await fillDelivery(t);
    await tap(t, place);
    await tap(t, find.text('Copy number'));
    expect(copied, ['${shop.orders.single['track_id']}']);
    expect(find.text('Copied'), findsOneWidget);
    await t.pump(const Duration(seconds: 3));
    expect(find.text('Copied'), findsNothing);
    await reach(t, find.text('Follow the order'));
    await tap(t, find.text('Follow the order'));
    expect(find.text('Order received'), findsOneWidget);
    expect(find.text('23 Dec, 11:00 am'), findsOneWidget); // 08:00 UTC, in Kuwait
    expect(find.text('Sculpt Leggings — Onyx Black'), findsOneWidget);
    expect(find.text('Delivering to Sharq, Capital'), findsOneWidget);
  });

  testWidgets('the address comes back next time, and is let go when the shopper says so', (t) async {
    final kept = KeptNowhere()
      ..values['delivery'] = jsonEncode({'name': 'Sara Ali', 'phone': '96555512345', 'area': 'Sharq', 'governorate': 'capital', 'block': '4', 'street': '12', 'building': '5', 'floor': '2', 'flat': '', 'note': ''});
    final shop = FakeShop();
    await atCheckout(t, shop, kept: kept);
    expect(shop.quotes.length, 1); // one total, with the governorate already in it
    expect(shop.quotes.single['governorate'], 'capital');
    await reach(t, find.text('Remember these details on this phone'));
    await tap(t, find.text('Remember these details on this phone'));
    await tap(t, place);
    expect(shop.orders.single['customer']['floor'], '2');
    expect(kept.values['delivery'], '');
    for (final damaged in ['x', '[]', '{"name":5}']) {
      kept.values['delivery'] = damaged;
      kept.values['bag'] = bagOf(oneLeggings);
      await t.pumpWidget(const SizedBox());
      await atCheckout(t, FakeShop(), kept: kept);
      expect(find.byKey(const ValueKey('f-name')), findsOneWidget, reason: damaged);
    }
  });

  testWidgets('KNET opens the bank’s page and this page waits for the shop to say how it went', (t) async {
    final shop = FakeShop();
    final opened = <String>[];
    await atCheckout(t, shop, to: (u) async => opened.add(u));
    await fillDelivery(t);
    await reach(t, spoken(RegExp('^KNET')));
    await tap(t, spoken(RegExp('^KNET')));
    await t.tap(place);
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    final track = '${shop.orders.single['track_id']}';
    expect(shop.orders.single['payment_method'], 'knet');
    expect(opened, ['https://shop.test/knet/pay.php?trackid=$track&lang=en']);
    expect(find.text('Pay with KNET'), findsOneWidget);
    expect(find.text('Not paid yet'), findsOneWidget);
    shop.states[track]!['payment_status'] = 'paid';
    await t.pump(const Duration(seconds: 4));
    await t.pumpAndSettle();
    expect(find.text('Payment received'), findsOneWidget);
    expect(find.textContaining('ready for the driver'), findsNothing);
    final asked = shop.read.where((r) => r == 'status').length;
    await t.pump(const Duration(seconds: 30));
    expect(shop.read.where((r) => r == 'status').length, asked, reason: 'nothing more to ask');
  });

  testWidgets('a KNET payment that failed says so and that nothing was taken', (t) async {
    final shop = FakeShop();
    await atCheckout(t, shop);
    await fillDelivery(t);
    await reach(t, spoken(RegExp('^KNET')));
    await tap(t, spoken(RegExp('^KNET')));
    await t.tap(place);
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    shop.states['${shop.orders.single['track_id']}']!['payment_status'] = 'failed';
    await t.pump(const Duration(seconds: 4));
    await t.pumpAndSettle();
    expect(find.text('The payment did not go through'), findsOneWidget);
    expect(find.textContaining('You were not charged'), findsOneWidget);
    expect(find.text('Open the bank’s page'), findsNothing);
  });

  testWidgets('only the methods the shop takes are offered, and a failed read of them can be asked again', (t) async {
    final shop = FakeShop()..methods = ['cod', 'tpay'];
    await atCheckout(t, shop);
    await reach(t, spoken(RegExp('^Cash on delivery')));
    expect(spoken(RegExp('^KNET')), findsNothing);
    final again = FakeShop()..configFails = true;
    await t.pumpWidget(const SizedBox());
    await atCheckout(t, again);
    await reach(t, find.text('Could not load the payment methods.'));
    again.configFails = false;
    await tap(t, find.text('Try again'));
    expect(spoken(RegExp('^KNET')), findsOneWidget);
  });

  // ---------------------------------------------------------------- what can go wrong

  testWidgets('empty fields are named where they are, and nothing is sent', (t) async {
    final shop = FakeShop();
    await atCheckout(t, shop);
    await reach(t, find.textContaining('We use your name, phone and address')); // from the foot of the form
    expect(find.byKey(const ValueKey('f-name')).hitTestable(), findsNothing);
    await tap(t, place);
    expect(find.text('Check the fields marked below.'), findsOneWidget);
    expect(find.text('Enter your name').hitTestable(), findsOneWidget);
    await typeIn(t, 'f-name', 'Sara Ali');
    expect(find.text('Enter your name'), findsNothing);
    await typeIn(t, 'f-phone', '1234');
    expect(find.text('Enter a Kuwaiti phone number of 8 digits'), findsOneWidget);
    expect(find.text('Enter the building'), findsOneWidget);
    expect(shop.orders, isEmpty);
  });

  testWidgets('every refusal is said in words, where the shopper is, and the bag stays', (t) async {
    final shop = FakeShop();
    final kept = await atCheckout(t, shop);
    await fillDelivery(t);
    for (final (token, words) in [
      ('quote_changed', 'The total changed since you saw it.'),
      ('previous_order_pending', 'You placed an order a moment ago.'),
      ('out_of_stock_sculpt-leggings-black_M_0', '“Sculpt Leggings — Onyx Black” in size M just sold out.'),
      ('unavailable_sculpt-leggings-black', '“Sculpt Leggings — Onyx Black” is no longer available.'),
      ('size_required_sculpt-leggings-black', 'Choose a size for “Sculpt Leggings — Onyx Black”.'),
      ('payment_method_unavailable', 'That payment method is not available now.'),
      ('too_many_open_cod', 'You already have orders waiting for delivery.'),
      ('cart_too_large', 'One order can hold up to 20 pieces.'),
      ('governorate_unavailable', 'We do not deliver to this governorate right now.'),
      ('invalid_phone', 'Check the fields marked below.'),
      ('something_new', 'The order did not go through.'),
    ]) {
      shop
        ..orderStatus = 409
        ..orderBody = {'error': token};
      await tap(t, place);
      expect(find.textContaining(words), findsWidgets, reason: token);
      expect(find.byType(Checkout), findsOneWidget, reason: token);
      if (token == 'invalid_phone') expect(find.text('Enter a Kuwaiti phone number of 8 digits'), findsOneWidget); // under its field
    }
    expect(kept.values['bag'], isNot('[]'));
    expect(kept.values['orders'], isNull);
  });

  testWidgets('a retry is the same attempt; a changed order is another one', (t) async {
    final shop = FakeShop()..orderStatus = 503;
    await atCheckout(t, shop);
    await fillDelivery(t);
    await tap(t, place);
    await tap(t, place);
    await typeIn(t, 'f-street', '13');
    await tap(t, place);
    final ids = [for (final o in shop.orders) o['track_id']];
    expect(ids[0], ids[1]);
    expect(ids[2], isNot(ids[1]));
  });

  testWidgets('offline is said as not sent, and two taps are one order', (t) async {
    final shop = FakeShop();
    await atCheckout(t, shop);
    await fillDelivery(t);
    shop.networkError = Exception('no network');
    await tap(t, place);
    expect(find.text('You seem to be offline. The order was not sent.'), findsOneWidget);
    shop
      ..networkError = null
      ..orderGate = Completer<void>();
    await t.tap(place);
    await t.pump();
    expect(find.text('Placing your order…'), findsOneWidget);
    await t.tap(find.text('Placing your order…'), warnIfMissed: false);
    await t.pump();
    shop.orderGate!.complete();
    await t.pumpAndSettle();
    expect(shop.orders.length, 1);
  });

  testWidgets('a discount code: a good one lowers the total and goes with the order, a bad one says why', (t) async {
    final shop = FakeShop()..codes = {'TEN': '', 'OLD': 'discount_expired'};
    await atCheckout(t, shop);
    await fillDelivery(t);
    await reach(t, find.text('I have a discount code'));
    await tap(t, find.text('I have a discount code'));
    await typeIn(t, 'f-code', 'OLD');
    await tap(t, find.text('Apply'));
    expect(find.text('That code has expired.'), findsOneWidget);
    expect(find.text('Place order · KWD 9.000'), findsOneWidget);
    await typeIn(t, 'f-code', 'TEN');
    expect(find.text('That code has expired.'), findsNothing);
    await tap(t, find.text('Apply'));
    expect(find.text('Code TEN is on'), findsOneWidget);
    await reach(t, find.text('Ten off'));
    expect(find.text('− KWD 1.000'), findsOneWidget);
    await tap(t, find.text('Place order · KWD 8.000'));
    expect(shop.orders.single['discount_code'], 'TEN');
    expect(shop.orders.single['expected_total_fils'], 8000);
  });

  testWidgets('a code the shop stops taking is dropped, said, and the order can go on without it', (t) async {
    final shop = FakeShop()..codes = {'TEN': ''};
    await atCheckout(t, shop);
    await fillDelivery(t);
    await reach(t, find.text('I have a discount code'));
    await tap(t, find.text('I have a discount code'));
    await typeIn(t, 'f-code', 'TEN');
    await tap(t, find.text('Apply'));
    shop
      ..codes = {'TEN': 'discount_used_up'}
      ..orderStatus = 409
      ..orderBody = {'error': 'discount_used_up'};
    await tap(t, place);
    expect(find.text('That code has been used the most times it can be.'), findsWidgets);
    expect(find.text('Place order · KWD 9.000'), findsOneWidget);
    shop.orderStatus = 200;
    await tap(t, place);
    expect(shop.orders.last['discount_code'], '');
  });

  // ---------------------------------------------------------------- where it goes

  testWidgets('the area list: found in either language, a closed governorate says so, an area that is not listed can be typed', (t) async {
    final shop = FakeShop();
    await atCheckout(t, shop);
    await reach(t, spoken('Choose your area'));
    await t.tap(spoken('Choose your area').first);
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('area-search')), 'السالميه');
    await t.pumpAndSettle();
    expect(find.text('Salmiya'), findsOneWidget);
    await t.enterText(find.byKey(const ValueKey('area-search')), 'jahra');
    await t.pumpAndSettle();
    expect(find.text('We do not deliver to this governorate right now.'), findsOneWidget);
    await t.enterText(find.byKey(const ValueKey('area-search')), 'New Town');
    await t.pumpAndSettle();
    await t.tap(find.text('Use “New Town”'));
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('gov-jahra')), findsNothing);
    await t.tap(find.byKey(const ValueKey('gov-ahmadi')));
    await t.pumpAndSettle();
    expect(spoken('Area: New Town, Ahmadi'), findsOneWidget);
    expect(shop.quotes.last['governorate'], 'ahmadi');
  });

  testWidgets('an area the shop has closed since says so before the order', (t) async {
    final shop = FakeShop()..deliveryAvailable = false;
    await atCheckout(t, shop);
    await fillDelivery(t);
    await reach(t, find.text('We do not deliver to this governorate right now.'));
    await tap(t, place);
    expect(shop.orders, isEmpty);
  });

  testWidgets('in Arabic, on a small phone, with large text: the whole way without a line that does not fit', (t) async {
    t.platformDispatcher.textScaleFactorTestValue = 1.35;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    final shop = FakeShop();
    await atBag(t, shop, lang: 'ar', size: const Size(320, 568), lines: [('sculpt-jacket-black', 'M', 2), ('nba-cap', 'ONE', 1)]);
    await tap(t, find.text('إتمام الطلب'));
    await typeIn(t, 'f-name', 'سارة');
    await typeIn(t, 'f-phone', '٥٥٥١٢٣٤٥');
    await reach(t, spoken('اختر منطقتك'));
    await t.tap(spoken('اختر منطقتك').first);
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('area-search')), 'شرق');
    await t.pumpAndSettle();
    await t.tap(find.text('شرق').last);
    await t.pumpAndSettle();
    for (final f in ['f-block', 'f-street', 'f-building']) {
      await typeIn(t, f, '٤');
    }
    await tap(t, find.textContaining('أكّد الطلب'));
    expect(shop.orders.single['customer']['phone'], '96555512345');
    expect(shop.orders.single['lang'], 'ar');
    expect(find.text('تم تسجيل طلبك'), findsOneWidget);
  });
}
