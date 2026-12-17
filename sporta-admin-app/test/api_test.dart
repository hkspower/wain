import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sporta_admin/src/api.dart';
import 'package:sporta_admin/src/models.dart';

http.Response json(Object body, {int status = 200, Map<String, String> headers = const {}}) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8', ...headers});

void main() {
  group('AdminApi', () {
    test('every request carries the CSRF header and the route in ?r=', () async {
      late http.Request seen;
      final api = AdminApi(client: MockClient((req) async {
        seen = req;
        return json([]);
      }));
      await api.get('orders', {'limit': '5'});
      expect(seen.url.queryParameters['r'], 'orders');
      expect(seen.url.queryParameters['limit'], '5');
      expect(seen.headers['X-Sporta-Admin'], '1');
    });

    test('keeps the session cookie from Set-Cookie and sends it back, even with an Expires date in the header', () async {
      final seenCookies = <String?>[];
      var n = 0;
      final api = AdminApi(client: MockClient((req) async {
        seenCookies.add(req.headers['Cookie']);
        n++;
        if (n == 1) {
          return json({'email': 'a@b.c'}, headers: {
            'set-cookie': '__Host-sporta_admin=abc123; expires=Wed, 21 Oct 2026 07:28:00 GMT; Max-Age=3600; path=/; HttpOnly; Secure, '
                'sporta_device=dev1; Max-Age=100; path=/',
          });
        }
        return json([]);
      }));
      await api.login('a@b.c', 'pw');
      await api.get('stats');
      expect(seenCookies[0], isNull);
      expect(seenCookies[1], '__Host-sporta_admin=abc123; sporta_device=dev1');
    });

    test('the cookie survives a restart through the store, and logout wipes it', () async {
      final store = MemoryCookieStore()..value = 'sporta_admin=saved';
      String? sent;
      final api = AdminApi(client: MockClient((req) async {
        sent = req.headers['Cookie'];
        return json({'ok': true});
      }), store: store);
      await api.get('me');
      expect(sent, 'sporta_admin=saved');
      await api.logout();
      expect(await store.read(), isNull);
      await api.get('me');
      expect(sent, isNull);
    });

    test('401 is AuthRequired; another refusal is an ApiException with the server token and status', () async {
      var code = 401;
      final api = AdminApi(client: MockClient((req) async => json({'error': code == 401 ? 'unauthorized' : 'insufficient_stock'}, status: code)));
      await expectLater(api.get('stats'), throwsA(isA<AuthRequired>()));
      code = 409;
      await expectLater(
        api.post('inventory_adjust', {}),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'insufficient_stock').having((e) => e.status, 'status', 409)),
      );
    });

    test('a dead network and a non-JSON answer are told apart', () async {
      final down = AdminApi(client: MockClient((req) async => throw Exception('offline')));
      await expectLater(down.get('stats'), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'network')));
      final junk = AdminApi(client: MockClient((req) async => http.Response('<html>', 200)));
      await expectLater(junk.get('stats'), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'bad_response')));
    });

    test('sign-in answers: signed in, MFA code, forced password change, signed out', () async {
      SignIn r(Object? body, int status) => SignIn.from(ApiResponse(status, body));
      expect(r({'email': 'a@b.c'}, 200).step, SignInStep.signedIn);
      expect(r({'need_code': true}, 202).step, SignInStep.needCode);
      expect(r({'email': 'a@b.c', 'need_password_change': true}, 202).step, SignInStep.needPasswordChange);
      expect(r(null, 200).step, SignInStep.signedOut);
    });

    test('post sends a JSON body', () async {
      late http.Request seen;
      final api = AdminApi(client: MockClient((req) async {
        seen = req;
        return json({'ok': true});
      }));
      await api.post('fulfilment', {'order_id': 7, 'status': 'shipped'});
      expect(seen.method, 'POST');
      expect(jsonDecode(seen.body), {'order_id': 7, 'status': 'shipped'});
      expect(seen.headers['Content-Type'], contains('application/json'));
    });
  });

  group('models', () {
    test('KWD has three decimals', () {
      expect(kwd(12.5), '12.500 KWD');
      expect(kwd(0), '0.000 KWD');
    });

    test('an order reads numbers sent as text and skips empty address parts', () {
      final o = Order.fromJson({
        'id': '41',
        'track_id': 'SP1',
        'amount': '12.500',
        'subtotal': 10,
        'discount_amount': 0,
        'delivery_fee': 2.5,
        'payment_status': 'pending',
        'payment_method': 'cod',
        'fulfilment_status': 'unfulfilled',
        'created_at': '2026-12-01 10:00:00',
        'customer_name': 'Ali',
        'customer_phone': '+96599887766',
        'customer_area': 'Salmiya',
        'customer_block': '4',
        'customer_street': '',
      });
      expect(o.id, 41);
      expect(o.amount, 12.5);
      expect(o.cashWaiting, isTrue);
      expect(o.address, 'Salmiya, Block 4');
    });

    test('a cancelled cash order is not waiting for cash', () {
      final o = Order.fromJson({
        'id': 1,
        'payment_status': 'pending',
        'payment_method': 'cod',
        'fulfilment_status': 'cancelled',
      });
      expect(o.cashWaiting, isFalse);
    });

    test('a variant is low at or under its threshold and out at zero', () {
      Variant v(int stock) => Variant.fromJson({'sku': 'A', 'stock': stock, 'low_stock_threshold': 3, 'inventory_version': 2});
      expect(v(0).isOut, isTrue);
      expect(v(0).isLow, isFalse);
      expect(v(3).isLow, isTrue);
      expect(v(4).isLow, isFalse);
      expect(v(4).version, 2);
    });

    test('a product reads its listed flag and hidden reasons', () {
      final p = Product.fromJson({'id': 5, 'slug': 'x', 'price': 6, 'active': 1, 'listed': false, 'hidden_reasons': ['photo'], 'sale_price': null});
      expect(p.active, isTrue);
      expect(p.listed, isFalse);
      expect(p.hiddenReasons, ['photo']);
      expect(p.salePrice, isNull);
    });
  });
}
