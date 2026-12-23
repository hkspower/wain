import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'order.dart';
import 'orders.dart';

/// Where the shop lives. `--dart-define=SPORTA_BASE=http://10.0.2.2:8096` points the app at the local test rig.
const shopBase = String.fromEnvironment('SPORTA_BASE', defaultValue: 'https://www.sporta.com.kw');

/// One product the assistant found (assistant.php, `assistant_products_payload`).
class Product {
  Product.fromJson(Map<String, dynamic> j)
      : slug = '${j['slug'] ?? ''}',
        name = '${j['name'] ?? ''}',
        price = double.tryParse('${j['price_kwd'] ?? j['price'] ?? ''}') ?? 0,
        listPrice = j['sale'] == true ? double.tryParse('${j['list_price_kwd'] ?? ''}') : null,
        image = j['image'] as String?,
        url = (j['url'] as String?) ?? '/product/${j['slug']}',
        desc = j['desc'] as String?,
        brand = j['brand'] as String?,
        sizes = [for (final s in (j['sizes'] as List? ?? const [])) '$s'],
        soldOut = j['buyable'] == false;

  final String slug;
  final String name;
  final double price;
  final double? listPrice;
  final String? image;
  final String url;
  final String? desc;
  final String? brand;
  final List<String> sizes;
  final bool soldOut;
}

/// The status of one order (the lookup the assistant does for an order number).
class OrderStatus {
  OrderStatus.fromJson(Map<String, dynamic> j)
      : track = '${j['track'] ?? ''}',
        amount = double.tryParse('${j['amount'] ?? ''}') ?? 0,
        paid = j['paid'] == true,
        stage = '${j['stage'] ?? ''}';

  final String track;
  final double amount;
  final bool paid;
  final String stage;
}

class Reply {
  Reply({required this.text, this.products = const [], this.order, this.lang, this.next = const [], this.about = const {'g': 1}, this.whatsapp});
  final String text;
  final List<Product> products;
  final OrderStatus? order;

  /// The language it is written in: the one the question was written in, which may not be the app's.
  final String? lang;

  /// Questions that usually come next, each one the shopper could have typed.
  final List<String> next;

  /// What it was about, as the shop wrote it down. Handed back with the next question, so "in black?" and "the second one" are read
  /// together with it. The shop keeps no conversation: this note is all there is of one.
  final Map<String, dynamic> about;

  /// The digits of the shop's WhatsApp, when the answer sends the shopper to a person.
  final String? whatsapp;
}

/// Why a question got no answer. The screen says each in its own words.
enum AskFailure { offline, tooFast, serverBusy, failed }

class AskException implements Exception {
  AskException(this.why);
  final AskFailure why;
}

class SportaApi {
  SportaApi({http.Client? client, this.base = shopBase}) : _client = client ?? http.Client();

  final http.Client _client;
  final String base;

  Uri _api(String route) => Uri.parse('$base/api/api.php?r=$route');

  /// [about] is the note of the last answer; `{'g': 1}` before the first, which says that a welcome is on the screen already.
  Future<Reply> ask(String message, String lang, {Map<String, dynamic> about = const {'g': 1}}) async {
    final http.Response res;
    try {
      res = await _client
          .post(_api('assistant'),
              headers: {'Content-Type': 'application/json'}, body: jsonEncode({'message': message, 'lang': lang, 'about': about}))
          .timeout(const Duration(seconds: 25));
    } on TimeoutException {
      throw AskException(AskFailure.failed);
    } catch (_) {
      throw AskException(AskFailure.offline);
    }
    if (res.statusCode == 429) throw AskException(AskFailure.tooFast);
    if (res.statusCode >= 500) throw AskException(AskFailure.serverBusy);
    final Object? body;
    try {
      body = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      throw AskException(AskFailure.failed);
    }
    if (body is! Map<String, dynamic> || body['reply'] is! String) throw AskException(AskFailure.failed);
    final data = body['data'];
    var products = const <Product>[];
    OrderStatus? order;
    if (data is Map<String, dynamic> && data['kind'] == 'products') {
      products = [for (final p in (data['items'] as List? ?? const [])) Product.fromJson(p as Map<String, dynamic>)];
    } else if (data is Map<String, dynamic> && data['kind'] == 'order') {
      order = OrderStatus.fromJson(data);
    }
    final text = body['reply'] as String;
    final person = body['intent'] == 'contact' || body['intent'] == 'cancel' ? RegExp(r'\+?965[\s-]?\d{4}[\s-]?\d{4}').firstMatch(text) : null;
    return Reply(
      text: text,
      products: products,
      order: order,
      lang: body['lang'] == 'ar' || body['lang'] == 'en' ? body['lang'] as String : null,
      next: [
        for (final q in (body['next'] is List ? body['next'] as List : const []))
          if (q is String && q.trim().isNotEmpty && q.length <= 80) q
      ].take(4).toList(),
      about: body['about'] is Map<String, dynamic> ? body['about'] as Map<String, dynamic> : const {'g': 1},
      whatsapp: person?.group(0)!.replaceAll(RegExp(r'\D'), ''),
    );
  }

  /// "Was this helpful?" Fire and forget: a vote that does not arrive is not worth an error in the chat.
  Future<void> vote({required bool helpful, required String question, required String answer, required String lang}) async {
    try {
      await _client
          .post(_api('assistant_feedback'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode({'helpful': helpful, 'question': question, 'answer': answer, 'lang': lang}))
          .timeout(const Duration(seconds: 10));
    } catch (_) {}
  }

  /// Reads an answer from the shop. Every refusal and failure becomes a [ShopException] with the server's own word.
  Map<String, dynamic> _decode(http.Response res) {
    Object? data;
    try {
      data = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      data = null;
    }
    final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
    if (res.statusCode >= 400 || map['error'] != null) {
      final err = map['error'];
      final token = err is String ? err : (res.statusCode == 429 ? 'too_fast' : 'failed');
      throw ShopException(token, status: res.statusCode, totalFils: (map['total_fils'] as num?)?.toInt(), retryAfter: (map['retry_after'] as num?)?.toInt());
    }
    return map;
  }

  Future<Map<String, dynamic>> _post(String route, Map<String, dynamic> body) async {
    final http.Response res;
    try {
      res = await _client
          .post(_api(route), headers: {'Content-Type': 'application/json'}, body: jsonEncode(body))
          .timeout(const Duration(seconds: 25));
    } on TimeoutException {
      throw ShopException('timeout');
    } catch (_) {
      throw ShopException('offline');
    }
    return _decode(res);
  }

  /// One of the shop's read-only answers. Null is an answer too (an order number nobody has).
  Future<Object?> _get(String route) async {
    final http.Response res;
    try {
      res = await _client.get(_api(route)).timeout(const Duration(seconds: 20));
    } on TimeoutException {
      throw ShopException('timeout');
    } catch (_) {
      throw ShopException('offline');
    }
    Object? body;
    try {
      body = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      throw ShopException('failed', status: res.statusCode);
    }
    if (res.statusCode >= 400) {
      final err = body is Map ? body['error'] : null;
      throw ShopException(err is String ? err : 'failed', status: res.statusCode, retryAfter: body is Map ? (body['retry_after'] as num?)?.toInt() : null);
    }
    return body;
  }

  /// What the app reads to show the shop. The products are the one answer it cannot do without.
  static const shopRoutes = ['products', 'stock', 'catalogue', 'brands', 'slides', 'content', 'shipping'];

  /// The shop's answers by route name, asked for together. One that fails is left out; without the products it throws.
  Future<Map<String, Object?>> shop() async {
    ShopException? why;
    final answers = await Future.wait([
      for (final r in shopRoutes)
        () async {
          try {
            return (r, await _get(r));
          } on ShopException catch (e) {
            if (r == 'products') why = e;
            return (r, null);
          }
        }()
    ]);
    if (why != null) throw why!;
    return {for (final (r, a) in answers) if (a != null) r: a};
  }

  /// Where an order is: the payment, the step it has reached and when. Null for a number the shop does not have.
  Future<OrderState?> orderState(String track) async {
    final body = await _get('status&id=${Uri.encodeQueryComponent(track)}');
    return body is Map<String, dynamic> ? OrderState(track, body) : null;
  }

  /// What was ordered and what it cost. [key] is what the shop gave the phone that placed the order: with it the name and the street
  /// come too, without it only the area.
  Future<Invoice?> invoice(String track, {String? key}) async {
    final body = await _get('invoice&id=${Uri.encodeQueryComponent(track)}${key == null ? '' : '&k=${Uri.encodeQueryComponent(key)}'}');
    return body is Map<String, dynamic> ? Invoice(body) : null;
  }

  /// The shop's own total for these lines, this governorate and this code (the order route prices the same way).
  Future<Quote> quote(List<CartLine> lines, {String? governorate, String code = ''}) async {
    final body = await _post('discount', {
      'items': [for (final l in lines) l.toItem()],
      'code': code,
      if (governorate != null && governorate.isNotEmpty) 'governorate': governorate,
    });
    return Quote.fromJson(body);
  }

  /// The payment methods the shop is taking right now.
  Future<CheckoutMethods> checkoutConfig() async {
    final http.Response res;
    try {
      res = await _client.get(_api('checkout_config')).timeout(const Duration(seconds: 15));
    } on TimeoutException {
      throw ShopException('timeout');
    } catch (_) {
      throw ShopException('offline');
    }
    return CheckoutMethods.fromJson(_decode(res));
  }

  /// Places the order. [trackId] is reused on a retry, so a retry after a dropped connection cannot create a second order.
  /// [expectedTotalFils] is the total the shopper saw; the shop refuses (`quote_changed`) if it has moved.
  Future<PlacedOrder> placeOrder({
    required String trackId,
    required List<CartLine> lines,
    required Map<String, String> customer,
    required String paymentMethod,
    required String lang,
    required int expectedTotalFils,
    String discountCode = '',
    String source = 'app',
  }) async {
    final body = await _post('order', {
      'track_id': trackId,
      'items': [for (final l in lines) l.toItem()],
      'customer': customer,
      'payment_method': paymentMethod,
      'discount_code': discountCode,
      'lang': lang,
      'expected_total_fils': expectedTotalFils,
      // The owner's reports name where an order came from; this one came from the app.
      'attribution': {'utm_source': 'sporta-app', 'utm_medium': source},
    });
    return PlacedOrder.fromJson(body);
  }

  /// An absolute address for a path the shop sends (`/product/...`, `/images/...`).
  String absolute(String path) => path.startsWith('http') ? path : '$base$path';
}
