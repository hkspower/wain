import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sporta/src/bits.dart';
import 'package:sporta/src/home.dart';
import 'package:sporta/src/listing.dart';
import 'package:sporta/src/more.dart';
import 'package:sporta/src/orders.dart';
import 'package:sporta/src/orders_screen.dart';
import 'package:sporta/src/product_screen.dart';

import 'fake_shop.dart';

Future<void> tab(WidgetTester t, Pattern name) async {
  await t.tap(spoken(name));
  await t.pumpAndSettle();
}

void main() {
  setUpAll(loadFonts);

  // ---------------------------------------------------------------- home

  testWidgets('home shows the owner’s slides, the categories, what is on sale, the brands and what the shop promises', (t) async {
    await open(t, FakeShop());
    expect(find.text('Delivery within 24 hours'), findsOneWidget); // the announcement
    expect(find.text('Train hard'), findsOneWidget);
    expect(spoken('Slide 1 of 2'), findsOneWidget);
    for (final text in ['Women', 'On sale', 'Sporta picks', 'Not sure what to pick?', 'Our brands', 'NBA', 'Delivery in Kuwait within 24 hours · KWD 1.000', 'Free delivery from KWD 20.000', 'Returns within 2 days of delivery']) {
      await reach(t, find.text(text));
      expect(find.text(text), findsWidgets, reason: text);
    }
    expect(find.text('New in'), findsNothing); // one new product is not a row
  });

  testWidgets('a slide, a category and the announcement lead where they say', (t) async {
    await open(t, FakeShop());
    await t.tap(find.text('Shop women'));
    await t.pumpAndSettle();
    expect(find.widgetWithText(AppBar, 'Women'), findsOneWidget);
    expect(find.text('4 products').hitTestable(), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.text('Delivery within 24 hours'));
    expect(find.text('6 products').hitTestable(), findsOneWidget); // the shop tab, all of it
    await t.binding.handlePopRoute(); // Android's back leaves a tab for the home screen first
    await t.pumpAndSettle();
    expect(find.text('Train hard').hitTestable(), findsOneWidget);
  });

  testWidgets('links of the shop open their page in the app, the rest open the website', (t) async {
    final opened = <String>[];
    await open(t, FakeShop(), to: (u) async => opened.add(u));
    final home = t.element(find.byType(HomeScreen));
    for (final (href, title) in [('/shop?brand=nba', 'NBA'), ('https://www.sporta.com.kw/shop?category=men', 'Men'), ('/shop/women', 'Women'), ('/shop?sale=1', 'On sale')]) {
      follow(home, href);
      await t.pumpAndSettle();
      expect(find.widgetWithText(AppBar, title), findsOneWidget, reason: href);
      await t.pageBack();
      await t.pumpAndSettle();
    }
    follow(home, '/product/nba-cap');
    await t.pumpAndSettle();
    expect(find.byType(ProductScreen), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    for (final href in ['/returns', '/product/not-here', 'https://example.com/shop']) {
      follow(home, href);
    }
    expect(opened, ['https://shop.test/returns', 'https://shop.test/product/not-here', 'https://example.com/shop']);
  });

  testWidgets('slides move by themselves only when the owner switched it on, and not with reduced motion', (t) async {
    final shop = FakeShop();
    (shop.routes['slides'] as Map)['hero'] = {'speed_ms': 5000, 'autoplay': true};
    await open(t, shop);
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    expect(spoken('Slide 2 of 2'), findsOneWidget);
    t.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await t.pumpWidget(const SizedBox());
    await open(t, shop);
    await t.pump(const Duration(seconds: 12));
    expect(spoken('Slide 1 of 2'), findsOneWidget);
  });

  // ---------------------------------------------------------------- the shop, and without a connection

  testWidgets('no connection on the first start says so and tries again; afterwards the last shop is there', (t) async {
    final shop = FakeShop()..networkError = Exception('offline');
    final kept = await open(t, shop);
    expect(find.text('No connection'), findsOneWidget);
    shop.networkError = null;
    await tap(t, find.text('Try again'));
    expect(find.text('Train hard'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await open(t, FakeShop()..networkError = Exception('offline'), kept: kept);
    expect(find.text('Train hard'), findsOneWidget);
    expect(find.text('No connection. This is what was loaded last.'), findsOneWidget);
  });

  testWidgets('one broken route does not take the shop down', (t) async {
    await open(t, FakeShop()..broken.addAll(['slides', 'brands', 'catalogue', 'shipping', 'content']));
    expect(find.text('Built by iron.'), findsOneWidget); // the app's own first slide
    await tab(t, 'Shop');
    expect(find.text('6 products'), findsOneWidget);
  });

  testWidgets('search, categories and filters narrow the same list, and nothing found leads to the assistant', (t) async {
    final shop = FakeShop();
    await open(t, shop);
    await tab(t, 'Shop');
    final box = find.byType(TextField).hitTestable();
    await t.enterText(box, 'ليقنز');
    await t.pumpAndSettle();
    expect(find.text('2 products'), findsOneWidget);
    await t.tap(find.byTooltip('Clear the search'));
    await t.pumpAndSettle();
    await t.tap(find.widgetWithText(Choice, 'Men'));
    await t.pumpAndSettle();
    expect(find.text('1 product'), findsOneWidget);
    await t.tap(find.widgetWithText(Choice, 'All'));
    await t.pumpAndSettle();
    await t.tap(find.text('Filter'));
    await t.pumpAndSettle();
    await tap(t, find.widgetWithText(Choice, 'NBA'));
    expect(find.text('Show 1 product'), findsOneWidget);
    await tap(t, find.text('Clear'));
    await tap(t, find.widgetWithText(Choice, 'Price: low to high'));
    await tap(t, find.text('Only what is in stock'));
    await tap(t, find.text('Show 5 products'));
    expect(find.text('Filter · 1'), findsOneWidget);
    expect(t.widgetList<ProductTile>(find.byType(ProductTile)).first.p.slug, 'tekno-shorts');
    await t.enterText(box, 'spacesuit');
    await t.pumpAndSettle();
    expect(find.text('Nothing matches'), findsOneWidget);
    await t.tap(find.text('Ask Sporta AI').hitTestable());
    await t.pump();
    await t.pump(const Duration(seconds: 5));
    await t.pumpAndSettle();
    expect(shop.asked.single['message'], 'spacesuit');
  });

  testWidgets('the plus of a tile: one size goes straight in, several ask, the maker and the price stand on the tile and nothing on the photo', (t) async {
    await open(t, FakeShop());
    await tab(t, 'Shop');
    await tap(t, find.byTooltip('Add Denver Cap — Navy to the bag').hitTestable());
    expect(spoken('Bag, 1 item'), findsOneWidget);
    expect(find.text('Added to your bag'), findsOneWidget);
    await tap(t, find.byTooltip('Add Sculpt Jacket — Onyx Black to the bag').hitTestable());
    expect(find.text('Choose a size'), findsOneWidget);
    await t.tap(find.widgetWithText(Choice, 'S'), warnIfMissed: false); // gone: cannot be chosen
    await t.pumpAndSettle();
    expect(find.text('Choose a size'), findsOneWidget);
    await t.tap(find.widgetWithText(Choice, 'L'));
    await t.pumpAndSettle();
    expect(spoken('Bag, 2 items'), findsOneWidget);
    expect(find.byTooltip('Add Sculpt Top — Grey to the bag'), findsNothing); // sold out
    final tile = find.byType(ProductTile).first;
    expect(find.descendant(of: find.descendant(of: tile, matching: find.byType(Hero)), matching: find.byType(Text)), findsNothing);
  });

  // ---------------------------------------------------------------- a product

  Future<void> product(WidgetTester t, FakeShop shop, String slug, {String lang = 'en', KeptNowhere? kept, Open? to, Future<void> Function(String, Rect?)? share, Size size = const Size(390, 844)}) async {
    await open(t, shop, lang: lang, kept: kept, to: to, share: share, size: size);
    follow(t.element(find.byType(HomeScreen)), '/product/$slug');
    await t.pumpAndSettle();
  }

  testWidgets('a size must be chosen, the page goes back to the sizes from its foot, the last pieces are said, and the bag gets the garment’s own cut', (t) async {
    final kept = KeptNowhere();
    await product(t, FakeShop(), 'sculpt-jacket-black', kept: kept);
    await reach(t, find.text('Complete the look')); // from the foot of the page
    expect(find.widgetWithText(Choice, 'M').hitTestable(), findsNothing);
    await t.tap(find.text('Add to bag · KWD 10.000'));
    await t.pumpAndSettle();
    expect(find.text('Choose a size').hitTestable(), findsOneWidget);
    expect(find.widgetWithText(Choice, 'M').hitTestable(), findsOneWidget);
    expect(kept.values['bag'], isNull);
    await tap(t, find.widgetWithText(Choice, 'L'));
    expect(find.text('Only 2 left'), findsOneWidget);
    await t.tap(find.text('Add to bag · KWD 10.000'));
    await t.pumpAndSettle();
    expect((jsonDecode(kept.values['bag']!) as List).single, containsPair('fit', 'normal'));
    await t.tap(find.text('View bag'));
    await t.pumpAndSettle();
    expect(find.text('Bag · 1 item'), findsOneWidget);
  });

  testWidgets('another colour changes the page in place, and the size stays when that colour has it', (t) async {
    await product(t, FakeShop(), 'sculpt-leggings-black');
    await tap(t, find.widgetWithText(Choice, 'M'));
    await tap(t, spoken('Navy'));
    await reach(t, find.text('Sculpt Leggings — Navy'));
    expect(find.text('KWD 6.000'), findsWidgets);
    expect(spoken('was KWD 8.000, now KWD 6.000'), findsWidgets);
    expect(find.text('−25%'), findsOneWidget);
    await reach(t, find.widgetWithText(Choice, 'M'));
    expect(t.widget<Choice>(find.widgetWithText(Choice, 'M')).selected, isTrue);
    await t.tap(find.text('Add to bag · KWD 6.000'));
    await t.pumpAndSettle();
    expect(find.text('Added to your bag'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.byType(ProductScreen), findsNothing); // Back is where the shopper came from, not the first colour
  });

  testWidgets('what it is made of, the size guide, sharing, WhatsApp and the heart', (t) async {
    final opened = <String>[], shared = <String>[];
    final kept = KeptNowhere();
    await product(t, FakeShop(), 'tekno-shorts', kept: kept, to: (u) async => opened.add(u), share: (text, _) async => shared.add(text));
    await reach(t, find.text('Polyester 90%, Elastane 10%'));
    await tap(t, find.text('Size guide'));
    expect(find.text('Chest'), findsOneWidget);
    await t.tapAt(const Offset(20, 60));
    await t.pumpAndSettle();
    await t.tap(find.byTooltip('Share'));
    expect(shared, ['Tekno Shorts — Black\nhttps://shop.test/product/tekno-shorts?lang=en']);
    await t.tap(find.byTooltip('Save'));
    await t.pumpAndSettle();
    expect(find.byTooltip('Saved'), findsOneWidget);
    expect(kept.values['saved'], 'tekno-shorts');
    await reach(t, find.text('Ask on WhatsApp'));
    await tap(t, find.text('Ask on WhatsApp'));
    expect(Uri.parse(opened.single).queryParameters['text'], contains('Tekno Shorts — Black\nhttps://shop.test/product/tekno-shorts'));
  });

  testWidgets('a sold-out product cannot be added; sizes that did not load can be asked for again', (t) async {
    await product(t, FakeShop(), 'sculpt-top-grey');
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Sold out')).onPressed, isNull);
    await t.pumpWidget(const SizedBox());
    final shop = FakeShop()..broken.add('stock');
    await product(t, shop, 'tekno-shorts');
    expect(find.text('The sizes could not be loaded.'), findsOneWidget);
    shop.broken.clear();
    await tap(t, find.text('Try again'));
    expect(find.widgetWithText(Choice, '2XL'), findsOneWidget);
  });

  testWidgets('the photographs open over the whole screen and close again', (t) async {
    final shop = FakeShop();
    (shop.routes['products'] as List).add(row('two', 'Two Photos', 'صورتان', 5, images: ['/images/products/a.jpg', '/images/products/b.jpg']));
    await product(t, shop, 'two');
    await t.drag(find.byType(PageView).last, const Offset(-300, 0));
    await t.pumpAndSettle();
    await t.tap(find.byType(PageView).last);
    await t.pumpAndSettle();
    expect(find.text('2 / 3'), findsOneWidget); // its own photograph first, then the two
    await t.tap(find.byTooltip('Close'));
    await t.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing);
  });

  // ---------------------------------------------------------------- orders and the rest

  testWidgets('any order can be followed by its number; a wrong number is said; one taken off the list can be put back', (t) async {
    final shop = FakeShop()..states['SP1A2B3C4D5E'] = {'payment_status': 'pending', 'payment_method': 'cod', 'fulfilment_status': 'shipped', 'amount': 9, 'events': [{'status': 'unfulfilled', 'occurred_at': '2026-12-23 08:00:00'}, {'status': 'shipped', 'occurred_at': '2026-12-23 10:00:00'}]};
    final kept = await open(t, shop);
    await tab(t, 'More');
    await tap(t, find.text('My orders'));
    expect(find.text('No orders on this phone yet'), findsOneWidget);
    await typeIn(t, 'f-track', 'SP99999999');
    await tap(t, find.text('Follow'));
    expect(find.text('No order has that number.'), findsOneWidget);
    await typeIn(t, 'f-track', 'sp1a 2b3c-4d5e');
    await tap(t, find.text('Follow'));
    expect(find.byType(OrderScreen), findsOneWidget);
    expect(find.text('On its way'), findsOneWidget);
    expect(find.text('23 Dec, 1:00 pm'), findsOneWidget);
    await t.tap(find.byTooltip('Remove from this list'));
    await t.pumpAndSettle();
    expect(find.text('No orders on this phone yet'), findsOneWidget);
    await tap(t, find.text('Undo'));
    expect(find.text('SP1A2B3C4D5E'), findsOneWidget);
    expect((jsonDecode(kept.values['orders']!) as List).length, 1);
  });

  testWidgets('More: the language, the sounds, saved items and the ways to a person', (t) async {
    final opened = <String>[];
    final kept = KeptNowhere()..values['saved'] = 'nba-cap\ngone-thing';
    await open(t, FakeShop(), kept: kept, to: (u) async => opened.add(u));
    await tab(t, 'More');
    await tap(t, find.text('Saved items'));
    expect(find.text('Denver Cap — Navy'), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tap(t, find.byType(Switch));
    expect(kept.values['sounds'], 'off');
    await tap(t, find.text('Ask us on WhatsApp'));
    await tap(t, find.text('Call us'));
    await tap(t, find.text('Privacy'));
    expect(opened, ['https://wa.me/96522091914', 'tel:+96522091914', 'https://shop.test/privacy?lang=en']);
    await tap(t, find.text('Language'));
    expect(find.text('المزيد'), findsWidgets);
    expect(Directionality.of(t.element(find.byType(MoreScreen))), TextDirection.rtl);
    expect(kept.values['lang'], 'ar');
  });

  testWidgets('the owner’s own contact details are used when they are set', (t) async {
    final shop = FakeShop();
    (shop.routes['content'] as Map)['contact'] = {'whatsapp': '+965 5551 0000', 'phone': '22220000', 'email': 'help@shop.test', 'instagram': ''};
    final opened = <String>[];
    await open(t, shop, to: (u) async => opened.add(u));
    await tab(t, 'More');
    for (final text in ['Ask us on WhatsApp', 'Call us', 'Email us']) {
      await tap(t, find.text(text));
    }
    expect(opened, ['https://wa.me/96555510000', 'tel:+96522220000', 'mailto:help@shop.test']);
  });

  // The owner types a number the way people write one. Eight digits are a number of Kuwait and get its 965; what is not a number
  // of Kuwait is not passed on to WhatsApp as it stands: the shop's own number is used.
  for (final (typed, number) in [('5551 0000', '96555510000'), ('965-5551-0000', '96555510000'), ('5551', '96522091914'), ('+1 202 555 0100', '96522091914')]) {
    testWidgets('the WhatsApp number the owner typed as "$typed" opens $number', (t) async {
      final shop = FakeShop();
      (shop.routes['content'] as Map)['contact'] = {'whatsapp': typed, 'phone': typed};
      final opened = <String>[];
      await open(t, shop, to: (u) async => opened.add(u));
      await tab(t, 'More');
      await tap(t, find.text('Ask us on WhatsApp'));
      await tap(t, find.text('Call us'));
      expect(opened, ['https://wa.me/$number', 'tel:+$number']);
    });
  }

  // ---------------------------------------------------------------- phones, languages, readers

  for (final (name, size, scale, lang) in [('a small phone, Arabic, large text', const Size(320, 568), 1.35, 'ar'), ('a large phone, English', const Size(430, 932), 1.0, 'en'), ('a small phone, English, large text', const Size(320, 568), 1.35, 'en')]) {
    testWidgets('every screen fits: $name', (t) async {
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      final kept = KeptNowhere()
        ..values['orders'] = jsonEncode([SavedOrder(track: 'SP1A2B3C4D5E', at: DateTime.utc(2026, 12, 23), amount: 9, method: 'cod', pieces: 3).toJson()])
        ..values['saved'] = 'nba-cap'
        ..values['seen'] = 'nba-cap\ntekno-shorts';
      final shop = FakeShop()..states['SP1A2B3C4D5E'] = {'payment_status': 'pending', 'payment_method': 'cod', 'fulfilment_status': 'packed', 'amount': 9, 'events': []};
      await open(t, shop, lang: lang, size: size, kept: kept);
      final all = find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down);
      Future<void> through() async {
        for (var i = 0; i < 14; i++) {
          await t.drag(all.hitTestable().last, const Offset(0, -280), warnIfMissed: false);
          await t.pump(const Duration(milliseconds: 60));
        }
        await t.pumpAndSettle();
      }

      await through();
      for (final name in lang == 'ar' ? ['المتجر', 'سبورتا AI', 'السلة', 'المزيد'] : ['Shop', 'Sporta AI', 'Bag', 'More']) {
        await tab(t, name);
        await through();
      }
      final more = t.element(find.byType(MoreScreen));
      for (final w in [const OrdersScreen(), const OrderScreen(track: 'SP1A2B3C4D5E'), const SavedScreen(), const ProductScreen(slug: 'sculpt-leggings-navy'), const ProductScreen(slug: 'tekno-shorts')]) {
        Navigator.of(more, rootNavigator: true).push(MaterialPageRoute<void>(builder: (_) => w));
        await t.pumpAndSettle();
        await through();
        Navigator.of(more, rootNavigator: true).pop();
        await t.pumpAndSettle();
      }
      // a line that does not fit is an error the test reports by itself
    });
  }

  testWidgets('everything that can be tapped is large enough and has a name', (t) async {
    final handle = t.ensureSemantics();
    final shop = FakeShop();
    await open(t, shop, kept: KeptNowhere()..values['bag'] = jsonEncode([{'slug': 'nba-cap', 'name': 'Cap', 'price': 12.3, 'size': 'ONE', 'qty': 1}]));
    for (final name in ['Home', 'Shop', 'Sporta AI', RegExp('^Bag'), 'More']) {
      await tab(t, name);
      await expectLater(t, meetsGuideline(labeledTapTargetGuideline), reason: '$name');
      await expectLater(t, meetsGuideline(const MinimumTapTargetGuideline(size: Size(40, 40), link: 'the bag’s steppers are 40')), reason: '$name');
    }
    follow(t.element(find.byType(MoreScreen)), '/product/sculpt-jacket-black');
    await t.pumpAndSettle();
    await expectLater(t, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(t, meetsGuideline(const MinimumTapTargetGuideline(size: Size(40, 40), link: '')));
    handle.dispose();
  });
}
