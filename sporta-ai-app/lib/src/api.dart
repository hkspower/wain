import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'order.dart';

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
  Reply({required this.text, this.products = const [], this.order});
  final String text;
  final List<Product> products;
  final OrderStatus? order;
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

  Future<Reply> ask(String message, String lang) async {
    final http.Response res;
    try {
      res = await _client
          .post(_api('assistant'),
              headers: {'Content-Type': 'application/json'}, body: jsonEncode({'message': message, 'lang': lang}))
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
    return Reply(text: body['reply'] as String, products: products, order: order);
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
      throw ShopException(token, status: res.statusCode, totalFils: (map['total_fils'] as num?)?.toInt());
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

  /// The shop's own total for these lines and this governorate (the order route prices the same way).
  Future<Quote> quote(List<CartLine> lines, {String? governorate}) async {
    final body = await _post('discount', {
      'items': [for (final l in lines) l.toItem()],
      'code': '',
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
  }) async {
    final body = await _post('order', {
      'track_id': trackId,
      'items': [for (final l in lines) l.toItem()],
      'customer': customer,
      'payment_method': paymentMethod,
      'discount_code': '',
      'lang': lang,
      'expected_total_fils': expectedTotalFils,
    });
    return PlacedOrder.fromJson(body);
  }

  /// An absolute address for a path the shop sends (`/product/...`, `/images/...`).
  String absolute(String path) => path.startsWith('http') ? path : '$base$path';
}
