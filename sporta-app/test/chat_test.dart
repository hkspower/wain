import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sporta/src/bits.dart';
import 'package:sporta/src/orders_screen.dart';
import 'package:sporta/src/product_screen.dart';
import 'package:sporta/src/sounds.dart';
import 'package:sporta/src/typing.dart';

import 'fake_shop.dart';

/// A piece as the assistant sends it: one the shop's list has.
Map<String, dynamic> jacket({List<String> sizes = const ['M', 'L']}) => {
      'slug': 'sculpt-jacket-black', 'name': 'Sculpt Jacket — Onyx Black', 'price_kwd': '8.000', 'sale': true, 'list_price_kwd': '10.000',
      'sizes': sizes, 'url': '/product/sculpt-jacket-black', 'buyable': true,
    };

Map<String, dynamic> found(List<Map<String, dynamic>> items, {String reply = 'Here is what I found:'}) => {
      'reply': reply,
      'data': {'kind': 'products', 'items': items},
    };

/// An answer takes its time: the thinking row, then the words coming in. Past both, to a screen that stands still.
Future<void> answered(WidgetTester t) async {
  await t.pump();
  await t.pump(const Duration(milliseconds: 1500));
  await t.pump();
  await t.pump(const Duration(seconds: 3));
  await t.pumpAndSettle();
}

Future<void> ask(WidgetTester t, String text, {String send = 'Send'}) async {
  await t.enterText(find.byType(TextField), text);
  await t.tap(find.byTooltip(send));
}

/// The small Sporta AI app: the chat is the whole app.
Future<KeptNowhere> chat(WidgetTester t, FakeShop shop, {String lang = 'en', Sounds? sounds, Open? to}) => open(t, shop, lang: lang, chatOnly: true, sounds: sounds, to: to);

void main() {
  setUpAll(loadFonts);

  testWidgets('opens in Arabic, right to left, with starters', (t) async {
    final kept = await open(t, FakeShop(), lang: '', chatOnly: true);
    expect(find.text('كيف أقدر أساعدك؟'), findsOneWidget);
    expect(find.text('وين طلبي؟'), findsOneWidget);
    expect(Directionality.of(t.element(find.text('وين طلبي؟'))), TextDirection.rtl);
    await t.tap(find.text('English'));
    await t.pumpAndSettle();
    expect(find.text('How can I help?'), findsOneWidget);
    expect(kept.values['lang'], 'en');
  });

  testWidgets('a question that arrives from another screen is cut at 500 characters, like one typed in the box', (t) async {
    // The chat's own box takes no more than 500 characters and the shop refuses a longer question. The search box has no limit, and
    // what was searched for and not found is handed to the chat as it stands.
    final shop = FakeShop();
    await open(t, shop);
    await t.tap(spoken('Shop'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField).hitTestable(), 'spacesuit ' * 62);
    await t.pumpAndSettle();
    await t.tap(find.text('Ask Sporta AI').hitTestable());
    await answered(t);
    final sent = '${shop.asked.single['message']}';
    expect(sent.length, 500);
    expect(sent, startsWith('spacesuit spacesuit'));
    expect(find.text('Delivery is within 24 hours.'), findsOneWidget, reason: 'and the shop answered it');
  });

  testWidgets('a question gets an answer, and a thumbs down is sent with a person offered', (t) async {
    final shop = FakeShop();
    final opened = <String>[];
    await chat(t, shop, to: (u) async => opened.add(u));
    await ask(t, 'how long is delivery');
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

  // ---------------------------------------------------------------- what the answer shows

  testWidgets('a piece has its price, its sizes and the way to its page; one that is gone says so', (t) async {
    final shop = FakeShop()
      ..answer = found([
        jacket(),
        {'slug': 'cap', 'name': 'Cap', 'price_kwd': '4.000', 'sizes': [], 'buyable': false, 'url': '/product/cap'},
      ]);
    final opened = <String>[];
    await chat(t, shop, to: (u) async => opened.add(u));
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    expect(find.text('KWD 8.000'), findsOneWidget);
    expect(find.text('KWD 10.000'), findsOneWidget);
    expect(find.text('Pick a size'), findsOneWidget);
    expect([for (final c in t.widgetList<Choice>(find.byType(Choice))) c.label], ['M', 'L']);
    await reach(t, find.text('Sold out'));
    // a piece the shop's list does not have is on the website
    await tap(t, find.text('Cap'));
    expect(opened, ['https://shop.test/product/cap']);
    // one it has opens in the app
    await tap(t, find.text('Sculpt Jacket — Onyx Black'));
    expect(find.byType(ProductScreen), findsOneWidget);
    expect(opened.length, 1);
  });

  testWidgets('one size goes into the bag with one button; the same size again is one more, another size another line', (t) async {
    final shop = FakeShop()..answer = found([jacket(sizes: ['ONE'])]);
    await chat(t, shop);
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    expect(find.text('Pick a size'), findsNothing);
    await tap(t, find.text('Add to bag'));
    expect(find.text('Your bag · 1'), findsOneWidget);
    expect(find.text('In your bag'), findsOneWidget);
    shop.answer = found([jacket()]);
    await ask(t, 'jackets');
    await answered(t);
    for (final (size, count) in [('M', 2), ('M', 3), ('L', 4)]) {
      await tap(t, find.widgetWithText(Choice, size));
      expect(find.text('Your bag · $count'), findsOneWidget);
    }
  });

  testWidgets('from the chat to a placed order: the bag, the checkout, and back to the conversation', (t) async {
    final shop = FakeShop()..answer = found([jacket()]);
    final kept = await chat(t, shop);
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    await tap(t, find.widgetWithText(Choice, 'L'));
    await tap(t, find.widgetWithText(FilledButton, 'View bag'));
    expect(find.text('Size L · Normal'), findsOneWidget);
    await tap(t, find.text('Checkout'));
    await fillDelivery(t);
    await tap(t, find.text('Place order · KWD 9.000'));
    expect(shop.orders.single['items'], [{'slug': 'sculpt-jacket-black', 'qty': 1, 'size': 'L', 'fit': 'normal'}]);
    expect(find.text('Your order is in'), findsOneWidget);
    await reach(t, find.text('Keep shopping'));
    await tap(t, find.text('Keep shopping'));
    expect(find.text('Here is what I found:'), findsOneWidget); // the conversation is still there
    expect(find.textContaining('Your bag ·'), findsNothing);
    await tap(t, find.byTooltip('My orders')); // the way to the order, now that there is one
    expect(find.text('${shop.orders.single['track_id']}'), findsOneWidget);
    expect(kept.values['orders'], contains('${shop.orders.single['track_id']}'));
  });

  testWidgets('an order card shows its stage and opens the order', (t) async {
    final shop = FakeShop()
      ..answer = {
        'reply': 'حالة طلبك:',
        'data': {'kind': 'order', 'track': 'SP1ABC', 'amount': '9.000', 'paid': false, 'stage': 'shipped'},
      }
      ..states['SP1ABC'] = {'payment_status': 'pending', 'payment_method': 'cod', 'fulfilment_status': 'shipped', 'amount': 9, 'events': []};
    await chat(t, shop, lang: 'ar');
    await ask(t, 'SP1ABC', send: 'إرسال');
    await answered(t);
    expect(find.text('SP1ABC'), findsWidgets);
    expect(find.text('مع المندوب'), findsOneWidget);
    expect(find.text('9.000 د.ك.'), findsOneWidget);
    await tap(t, find.text('تابع الطلب'));
    expect(find.byType(OrderScreen), findsOneWidget);
    expect(find.text('في الطريق'), findsOneWidget);
  });

  testWidgets('a busy shop says so and lets the question be asked again', (t) async {
    final shop = FakeShop()..status = 503;
    await chat(t, shop);
    await ask(t, 'hi');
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

  // ---------------------------------------------------------------- how an answer arrives

  const long = 'Delivery inside Kuwait is within 24 hours for confirmed orders, and it costs 1 KWD to every area.';

  testWidgets('it thinks in two steps, then types, and what stands under the answer waits for the last word', (t) async {
    final shop = FakeShop()..answer = {...found([jacket()], reply: long), 'next': ['Show me more']};
    await chat(t, shop);
    await ask(t, 'jackets');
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
    double under() => t.widget<AnimatedOpacity>(find.ancestor(of: find.text('Sculpt Jacket — Onyx Black'), matching: find.byType(AnimatedOpacity)).last).opacity;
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
    await chat(t, shop);
    await ask(t, 'delivery');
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
    await chat(t, shop);
    await ask(t, 'delivery');
    await t.pump();
    await t.pump(const Duration(milliseconds: 750));
    await t.pump();
    expect(find.byType(TypedText), findsNothing);
    expect(find.text(long), findsOneWidget);
    await t.pumpAndSettle();
  });

  testWidgets('sounds: a note when a question goes out, taps while it types, two notes at the end, and one tap turns them off', (t) async {
    final heard = Heard();
    final shop = FakeShop()..answer = {'reply': long, 'data': null};
    final kept = await open(t, shop, chatOnly: true, sounds: heard);
    await ask(t, 'delivery');
    await t.pump();
    expect(heard.names, ['sent']);
    await answered(t);
    expect(heard.names.first, 'sent');
    expect(heard.names.last, 'answer');
    expect(heard.names.where((n) => n == 'tick').length, inInclusiveRange(8, 30));
    await t.tap(find.byTooltip('Turn sounds off'));
    await t.pump();
    expect(kept.values['sounds'], 'off');
    heard.names.clear();
    await ask(t, 'delivery again');
    await answered(t);
    expect(heard.names, isEmpty);
    shop.status = 503;
    await t.tap(find.byTooltip('Turn sounds on'));
    expect(kept.values['sounds'], 'on');
    heard.names.clear();
    await ask(t, 'delivery');
    await answered(t);
    expect(heard.names, ['sent', 'failed']);
  });

  // ---------------------------------------------------------------- the talk

  testWidgets('the note of one answer goes with the next question, and what it offers is asked with a tap', (t) async {
    final shop = FakeShop()
      ..answer = {
        ...found([jacket()]),
        'about': {'i': 'jackets', 'n': 4, 'p': 4, 't': '', 'l': 'i', 'm': 0, 'g': 2, 'v': '', 'w': ''},
        'next': ['Show me more', 'Anything cheaper?', 'When will it arrive?', 'What goes with it?', 'one too many', 7],
      };
    await chat(t, shop);
    await ask(t, 'jackets');
    await answered(t);
    expect(find.text('one too many'), findsNothing);
    await tap(t, find.text('Anything cheaper?'));
    await answered(t);
    expect(shop.asked.last['message'], 'Anything cheaper?');
    expect(shop.asked.last['about']['i'], 'jackets');
    // only under the latest answer
    expect(find.widgetWithText(OutlinedButton, 'Show me more'), findsOneWidget);
  });

  testWidgets('an answer in the other language reads in its own direction, its card too, and the app can follow', (t) async {
    final shop = FakeShop()..answer = {...found([jacket()]), 'lang': 'en'};
    await chat(t, shop, lang: 'ar');
    await ask(t, 'show me jackets', send: 'إرسال');
    await answered(t);
    expect(t.widget<SelectableText>(find.widgetWithText(SelectableText, 'Here is what I found:')).textDirection, TextDirection.ltr);
    expect(find.text('Pick a size'), findsOneWidget);
    expect(find.text('KWD 8.000'), findsOneWidget);
    expect(Directionality.of(t.element(find.text('Pick a size'))), TextDirection.ltr);
    expect(find.text('هل أفادك الرد؟'), findsOneWidget); // the app itself is still Arabic
    await tap(t, find.text('Show the whole app in English'));
    expect(find.text('Was this helpful?'), findsOneWidget);
    expect(find.text('Show the whole app in English'), findsNothing);
  });

  testWidgets('an answer that ends with a person has WhatsApp under it, with the question written', (t) async {
    final shop = FakeShop()..answer = {'intent': 'contact', 'reply': 'I am sorry about this. WhatsApp us on +965 6555 1234 and someone will help you.', 'data': null};
    final opened = <String>[];
    await chat(t, shop, to: (u) async => opened.add(u));
    await ask(t, 'you are useless');
    await answered(t);
    await t.tap(find.widgetWithText(FilledButton, 'Ask us on WhatsApp'));
    expect(opened, ['https://wa.me/96565551234?text=you%20are%20useless']);
    shop.answer = {'intent': 'delivery', 'reply': 'Ask us on WhatsApp +965 22091914 before you order.', 'data': null};
    await ask(t, 'delivery');
    await answered(t);
    expect(find.widgetWithText(FilledButton, 'Ask us on WhatsApp'), findsOneWidget); // the first answer's
  });

  testWidgets('in the shop app the chat is a tab: a question from the home screen is asked there, and the bag is the tab beside it', (t) async {
    final shop = FakeShop()..answer = found([jacket()]);
    await open(t, shop);
    await reach(t, find.text('Something for the gym'));
    await t.tap(find.text('Something for the gym'));
    await answered(t);
    expect(shop.asked.single['message'], 'Something for the gym');
    await tap(t, find.widgetWithText(Choice, 'M'));
    expect(find.textContaining('Your bag ·'), findsNothing); // the tab says it
    expect(spoken('Bag, 1 item'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing); // it would lie over the question box
    await t.tap(spoken('Bag, 1 item'));
    await t.pumpAndSettle();
    expect(find.text('Bag · 1 item'), findsOneWidget);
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
