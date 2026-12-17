import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta_admin/main.dart';
import 'package:sporta_admin/src/api.dart';
import 'package:sporta_admin/src/state.dart';

/// A fake of the shop's admin API: the routes the app calls, a session that starts signed out, and a log of every request.
class FakeShop {
  bool signedIn = false;
  final List<http.Request> log = [];
  String fulfilment = 'unfulfilled';
  int stockVersion = 4;
  // The server knows product shapes only after the API release: then every products_all row carries a fit_cut key (null = automatic).
  bool withFit = false;

  http.Response _json(Object? body, {int status = 200, Map<String, String> headers = const {}}) =>
      http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json', ...headers});

  Future<http.Response> handle(http.Request req) async {
    log.add(req);
    final route = req.url.queryParameters['r'];
    if (route == 'me') return _json(signedIn ? {'email': 'owner@example.com'} : null);
    if (route == 'login') {
      final body = jsonDecode(req.body) as Map;
      if (body['password'] != 'right') return _json({'error': 'invalid_credentials'}, status: 401);
      signedIn = true;
      return _json({'email': 'owner@example.com'}, headers: {'set-cookie': 'sporta_admin=sess1; path=/; HttpOnly'});
    }
    if (!signedIn || req.headers['Cookie'] != 'sporta_admin=sess1') return _json({'error': 'unauthorized'}, status: 401);
    switch (route) {
      case 'stats':
        return _json({
          'paid_count': 12, 'paid_revenue': 340.5, 'pending_count': 2, 'review_count': 0, 'failed_count': 1,
          'unfulfilled_count': 3, 'paid_today': 2, 'revenue_today': 55.25, 'paid_7d': 9, 'revenue_7d': 210,
          'cod_awaiting_count': 1, 'cod_awaiting_amount': 18,
        });
      case 'revenue':
        return _json([
          {'day': '2026-12-15', 'revenue': 20}, {'day': '2026-12-16', 'revenue': 40}, {'day': '2026-12-17', 'revenue': 10},
        ]);
      case 'orders':
        return _json([
          {
            'id': 41, 'track_id': 'SP41', 'amount': 18, 'subtotal': 16, 'discount_amount': 0, 'delivery_fee': 2,
            'payment_status': 'pending', 'payment_method': 'cod', 'fulfilment_status': fulfilment,
            'created_at': '2026-12-17 10:00:00', 'customer_name': 'Sara Ali', 'customer_phone': '+96599887766',
            'customer_area': 'Salmiya', 'customer_governorate': 'Hawalli', 'customer_block': '4',
          },
        ]);
      case 'items':
        return _json([
          {'id': 1, 'qty': 2, 'unit_price': 8, 'size': 'M', 'fit': null, 'products': {'slug': 'x', 'name_en': 'Cloudsoft Top', 'name_ar': 'توب'}},
        ]);
      case 'fulfilment':
        fulfilment = (jsonDecode(req.body) as Map)['status'] as String;
        return _json({'ok': true});
      case 'cod_paid':
        return _json({'ok': true});
      case 'products_all':
        return _json([
          {
            'id': 5, 'slug': 'cloudsoft-top', 'name_en': 'Cloudsoft Top', 'name_ar': 'توب', 'desc_en': 'Soft top', 'desc_ar': 'توب ناعم',
            'price': 8, 'sale_price': null, 'sale_starts_at': null, 'sale_ends_at': null, 'featured': 1, 'featured_sort': 3,
            'category': 'women', 'brand_slug': 'vanquish', 'image': '/images/products/cloudsoft-top.jpg', 'images': '/images/products/b.jpg',
            'active': 1, 'listed': true,
            if (withFit) 'fit_cut': null,
          },
        ]);
      case 'product_save':
        return _json({'id': 5});
      case 'variants_create':
        return _json({'ok': true});
      case 'product_active':
        return _json({'id': 5, 'slug': 'cloudsoft-top', 'active': 0});
      case 'variants':
        return _json([
          {'sku': 'A-CT-M', 'slug': 'cloudsoft-top', 'name_en': 'Cloudsoft Top', 'name_ar': 'توب', 'size': 'M', 'stock': 0, 'low_stock_threshold': 2, 'inventory_version': stockVersion, 'sold_qty': 3},
          {'sku': 'A-CT-L', 'slug': 'cloudsoft-top', 'name_en': 'Cloudsoft Top', 'name_ar': 'توب', 'size': 'L', 'stock': 9, 'low_stock_threshold': 2, 'inventory_version': 1, 'sold_qty': 0},
        ]);
      case 'inventory_adjust':
        return _json({'ok': true});
      case 'logout':
        signedIn = false;
        return _json({'ok': true});
    }
    return _json({'error': 'unknown_route'}, status: 404);
  }
}

Future<(AppState, FakeShop)> boot(WidgetTester tester, {bool signedIn = false, void Function(FakeShop)? configure}) async {
  final shop = FakeShop()..signedIn = signedIn;
  configure?.call(shop);
  final store = MemoryCookieStore();
  if (signedIn) store.value = 'sporta_admin=sess1';
  final api = AdminApi(client: MockClient((r) => shop.handle(r)), store: store);
  final state = AppState(api: api, lang: 'en');
  await tester.runAsync(state.restore);
  await tester.pumpWidget(SportaAdmin(state: state));
  await tester.pump();
  return (state, shop);
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A tall phone screen, so a long form is built whole (a ListView only builds what is on screen).
void tall(WidgetTester t) {
  t.view.physicalSize = const Size(800, 3000);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  testWidgets('signed out: the sign-in screen; a wrong password shows the refusal; the right one opens the app', (tester) async {
    final (state, shop) = await boot(tester);
    expect(find.text('Sign in'), findsWidgets);
    await tester.enterText(find.byType(TextField).at(0), 'owner@example.com');
    await tester.enterText(find.byType(TextField).at(1), 'wrong');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await settle(tester);
    expect(find.text('Wrong e-mail or password.'), findsOneWidget);
    expect(state.signedIn, isFalse);

    await tester.enterText(find.byType(TextField).at(1), 'right');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await settle(tester);
    expect(state.signedIn, isTrue);
    expect(find.text('Overview'), findsWidgets);
    expect(shop.log.where((r) => r.url.queryParameters['r'] == 'stats'), isNotEmpty);
  });

  testWidgets('a saved session opens straight on the overview with the day\'s figures', (tester) async {
    await boot(tester, signedIn: true);
    await settle(tester);
    expect(find.text('55.250 KWD'), findsOneWidget); // revenue today
    expect(find.text('210.000 KWD'), findsOneWidget); // revenue 7 days
    expect(find.text('3'), findsWidgets); // to pack
  });

  testWidgets('orders: open one, see its items, mark it shipped after confirming; the app sends exactly that', (tester) async {
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Orders').last);
    await settle(tester);
    expect(find.text('#41  Sara Ali'), findsOneWidget);
    await tester.tap(find.text('#41  Sara Ali'));
    await settle(tester);
    expect(find.text('Cloudsoft Top'), findsOneWidget);
    expect(find.text('2 × 8.000 KWD'), findsOneWidget);
    expect(find.text('Salmiya, Hawalli, Block 4'), findsOneWidget);

    // two 'Shipped' chips exist (the list's filter behind, and this order's): the last one belongs to the order screen on top
    await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Shipped').last);
    await tester.pump();
    await tester.tap(find.widgetWithText(ChoiceChip, 'Shipped').last);
    await settle(tester);
    expect(find.textContaining('Change this order to'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'fulfilment');
    expect(jsonDecode(call.body), {'order_id': 41, 'status': 'shipped'});
    expect(call.headers['X-Sporta-Admin'], '1');
  });

  testWidgets('a cash order that waits for cash can be marked collected, only after a confirmation', (tester) async {
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Orders').last);
    await settle(tester);
    await tester.tap(find.text('#41  Sara Ali'));
    await settle(tester);
    await tester.ensureVisible(find.text('Mark cash collected'));
    await tester.pump();
    await tester.tap(find.text('Mark cash collected'));
    await settle(tester);
    expect(shop.log.where((r) => r.url.queryParameters['r'] == 'cod_paid'), isEmpty); // not yet: the dialog is open
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'cod_paid');
    expect(jsonDecode(call.body), {'order_id': 41, 'paid': true});
  });

  testWidgets('products: the switch hides a product with the exact request the website sends', (tester) async {
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.byType(Switch));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'product_active');
    expect(jsonDecode(call.body), {'id': 5, 'active': false});
  });

  testWidgets('stock: the sold-out size comes first and an adjustment carries the row version and a reason', (tester) async {
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Stock').last);
    await settle(tester);
    expect(find.text('Out'), findsOneWidget);
    await tester.tap(find.textContaining('Cloudsoft Top · M'));
    await settle(tester);
    await tester.enterText(find.widgetWithText(TextField, 'Quantity'), '5');
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await settle(tester);
    expect(find.text('Write a reason of at least 3 letters.'), findsOneWidget);
    expect(shop.log.where((r) => r.url.queryParameters['r'] == 'inventory_adjust'), isEmpty);
    await tester.enterText(find.widgetWithText(TextField, 'Reason (3 letters or more)'), 'New delivery');
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'inventory_adjust');
    expect(jsonDecode(call.body), {'sku': 'A-CT-M', 'type': 'receive', 'quantity': 5, 'expected_version': 4, 'note': 'New delivery'});
  });

  testWidgets('a session that ended on the server sends the app back to sign-in', (tester) async {
    final (state, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    shop.signedIn = false; // the server forgot us
    await tester.tap(find.text('Orders').last);
    await settle(tester);
    await tester.tap(find.widgetWithText(ChoiceChip, 'Shipped')); // any new read hits the 401
    await settle(tester);
    expect(state.signedIn, isFalse);
    expect(find.widgetWithText(FilledButton, 'Sign in'), findsOneWidget);
  });

  testWidgets('Arabic is a right-to-left app with Arabic labels', (tester) async {
    final (state, _) = await boot(tester, signedIn: true);
    await tester.runAsync(() => state.setLang('ar'));
    await settle(tester);
    expect(find.text('الرئيسية'), findsWidgets);
    final dir = Directionality.of(tester.element(find.byType(Scaffold).first));
    expect(dir, TextDirection.rtl);
  });
  testWidgets('edit a product: the save sends the whole row, with only the edited fields changed (photos, brand, featured order kept)', (tester) async {
    tall(tester);
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.text('Cloudsoft Top'));
    await settle(tester);
    expect(find.text('Edit product'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Price (KWD)'), '9.5');
    await tester.enterText(find.widgetWithText(TextField, 'Name (English)'), 'Cloudsoft Top Pro');
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'product_save');
    expect(jsonDecode(call.body), {
      'id': 5, 'slug': 'cloudsoft-top', 'name_en': 'Cloudsoft Top Pro', 'name_ar': 'توب', 'desc_en': 'Soft top', 'desc_ar': 'توب ناعم',
      'price': '9.500', 'sale_price': '', 'sale_starts_at': '', 'sale_ends_at': '', 'featured': true, 'featured_sort': 3,
      'brand_slug': 'vanquish', 'category': 'women', 'image': '/images/products/cloudsoft-top.jpg', 'images': '/images/products/b.jpg', 'active': true,
    });
  });

  testWidgets('shape: a server that does not know shapes shows no Shape choice and the save carries no fit_cut', (tester) async {
    tall(tester);
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.text('Cloudsoft Top'));
    await settle(tester);
    expect(find.text('Shape (cut)'), findsNothing);
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'product_save');
    expect((jsonDecode(call.body) as Map).containsKey('fit_cut'), isFalse);
  });
  testWidgets('shape: a server that knows shapes offers them, and the chosen cut is saved as fit_cut', (tester) async {
    tall(tester);
    final (_, shop) = await boot(tester, signedIn: true, configure: (s) => s.withFit = true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.text('Cloudsoft Top'));
    await settle(tester);
    expect(find.text('Shape (cut)'), findsOneWidget);
    await tester.ensureVisible(find.text('Shape (cut)'));
    await tester.pump();
    await tester.tap(find.text('Shape (cut)'));
    await settle(tester);
    await tester.tap(find.text('Slim').last);
    await settle(tester);
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'product_save');
    expect((jsonDecode(call.body) as Map)['fit_cut'], 'slim');
  });
  testWidgets('edit a product: a sale price at or above the price, or no Arabic name, is refused on the phone and nothing is sent', (tester) async {
    tall(tester);
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.text('Cloudsoft Top'));
    await settle(tester);
    await tester.enterText(find.widgetWithText(TextField, 'Sale price (KWD, optional)'), '8');
    await tester.enterText(find.widgetWithText(TextField, 'Name (Arabic)'), '');
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await settle(tester);
    expect(find.text('The sale price must be above zero and below the price, or empty.'), findsOneWidget);
    expect(find.text('Type the Arabic name (160 letters at most).'), findsOneWidget);
    expect(shop.log.where((r) => r.url.queryParameters['r'] == 'product_save'), isEmpty);
  });

  testWidgets('sizes: the product shows its sizes with their item codes; adding XL sends the size, pieces and the typed code upper-cased', (tester) async {
    tall(tester);
    final (_, shop) = await boot(tester, signedIn: true);
    await settle(tester);
    await tester.tap(find.text('Products').last);
    await settle(tester);
    await tester.tap(find.text('Cloudsoft Top'));
    await settle(tester);
    expect(find.text('A-CT-M'), findsOneWidget);
    expect(find.text('A-CT-L'), findsOneWidget);
    await tester.ensureVisible(find.text('Add sizes'));
    await tester.pump();
    await tester.tap(find.text('Add sizes'));
    await settle(tester);
    expect(find.widgetWithText(FilterChip, 'M'), findsNothing); // already exists
    await tester.tap(find.widgetWithText(FilterChip, 'XL'));
    await settle(tester);
    await tester.enterText(find.widgetWithText(TextField, 'Pieces · XL'), '4');
    await tester.enterText(find.widgetWithText(TextField, 'Item code · XL'), 'ct-xl');
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await settle(tester);
    final call = shop.log.lastWhere((r) => r.url.queryParameters['r'] == 'variants_create');
    expect(jsonDecode(call.body), {'slug': 'cloudsoft-top', 'sizes': [{'size': 'XL', 'stock': 4, 'sku': 'CT-XL'}]});
  });
}
