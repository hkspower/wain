import 'dart:math';

/// The most of one line a shopper can take in the app. The server has its own limits; this keeps the stepper sane.
const maxQty = 10;

double _kwd(Object? v) => double.tryParse('${v ?? ''}') ?? 0;

/// One line of the order being taken in the app. The price is for display only: the shop prices the order itself.
class CartLine {
  CartLine({required this.slug, required this.name, required this.price, this.size, this.image, this.qty = 1});

  final String slug;
  final String name;
  final double price;
  final String? size;
  final String? image;
  int qty;

  /// The same product in the same size is one line; another size is another line.
  String get key => '$slug|${size ?? ''}';

  /// What api.php?r=discount and r=order read for a line: slug, quantity and size, nothing that sets a price.
  Map<String, dynamic> toItem() {
    final s = size;
    return {'slug': slug, 'qty': qty, if (s != null && s.isNotEmpty) 'size': s};
  }
}

/// The shop's own total for the order, from api.php?r=discount (the same code the order route uses).
class Quote {
  Quote.fromJson(Map<String, dynamic> j)
      : totalFils = (j['total_fils'] as num?)?.toInt() ?? 0,
        subtotal = _kwd(j['subtotal']),
        discount = _kwd(j['discount']),
        delivery = _kwd(j['delivery']),
        deliveryAvailable = j['delivery_available'] != false,
        deliveryFree = j['delivery_free'] == true;

  final int totalFils;
  final double subtotal;
  final double discount;
  final double delivery;
  final bool deliveryAvailable;
  final bool deliveryFree;
}

/// The payment methods the shop is taking now (api.php?r=checkout_config).
class CheckoutMethods {
  CheckoutMethods.fromJson(Map<String, dynamic> j) : methods = [for (final m in (j['methods'] as List? ?? const [])) '$m'];

  final List<String> methods;
}

/// What api.php?r=order answers when the order is placed.
class PlacedOrder {
  PlacedOrder.fromJson(Map<String, dynamic> j)
      : trackId = '${j['track_id'] ?? ''}',
        amount = _kwd(j['amount']),
        paymentMethod = '${j['payment_method'] ?? ''}';

  final String trackId;
  final double amount;
  final String paymentMethod;
}

/// A refusal or a failure from the shop. [token] is the machine word the server sent (`quote_changed`, `out_of_stock_…`).
class ShopException implements Exception {
  ShopException(this.token, {this.status = 0, this.totalFils});

  final String token;
  final int status;
  final int? totalFils;

  @override
  String toString() => 'ShopException($token, $status)';
}

final _rng = Random.secure();

/// A new order number in the shape the shop's own checkout makes: "SP" and two random base-36 numbers, upper case.
/// The server accepts 10 to 30 letters and digits.
String newTrackId() {
  final a = _rng.nextInt(1 << 32).toRadixString(36);
  final b = _rng.nextInt(1 << 32).toRadixString(36);
  return 'SP$a$b'.toUpperCase();
}
