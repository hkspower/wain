import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';

/// The most of one line a shopper can take in the app. The server has its own limits; this keeps the stepper sane.
const maxQty = 10;

double _kwd(Object? v) => double.tryParse('${v ?? ''}') ?? 0;

/// One line of the bag. The price is for display only: the shop prices the order itself.
class CartLine {
  CartLine({required this.slug, required this.name, this.nameAr, required this.price, this.size, this.fit, this.image, this.qty = 1});

  final String slug;
  final String name;

  /// The Arabic name, when the app knows both.
  final String? nameAr;
  final double price;
  final String? size;

  /// How the garment is cut (`slim`, `oversize`), sent with the order the way the website sends it.
  final String? fit;
  final String? image;
  int qty;

  String title(bool ar) => ar ? (nameAr ?? name) : name;

  /// The same product in the same size and cut is one line; another size is another line.
  String get key => '$slug|${size ?? ''}|${fit ?? ''}';

  /// What api.php?r=discount and r=order read for a line: slug, quantity, size and cut, nothing that sets a price.
  Map<String, dynamic> toItem() {
    final s = size, f = fit;
    return {'slug': slug, 'qty': qty, if (s != null && s.isNotEmpty) 'size': s, if (f != null && f.isNotEmpty) 'fit': f};
  }

  CartLine copyWith({String? name, String? nameAr, double? price, String? image}) => CartLine(
      slug: slug, name: name ?? this.name, nameAr: nameAr ?? this.nameAr, price: price ?? this.price, size: size, fit: fit, image: image ?? this.image, qty: qty);

  Map<String, dynamic> toJson() => {'slug': slug, 'name': name, 'nameAr': nameAr, 'price': price, 'size': size, 'fit': fit, 'image': image, 'qty': qty};

  static CartLine? fromJson(Object? j) {
    if (j is! Map || j['slug'] is! String || j['name'] is! String) return null;
    final qty = j['qty'];
    return CartLine(
      slug: j['slug'] as String,
      name: j['name'] as String,
      nameAr: j['nameAr'] as String?,
      price: _kwd(j['price']),
      size: j['size'] as String?,
      fit: j['fit'] as String?,
      image: j['image'] as String?,
      qty: qty is int ? qty.clamp(1, maxQty) : 1,
    );
  }
}

/// The bag: what the shopper is about to order. Kept on the phone, so closing the app does not empty it.
class Bag extends ChangeNotifier {
  Bag({String? saved, this.save}) : lines = _decode(saved);

  final List<CartLine> lines;
  final void Function(String json)? save;

  int get count => lines.fold(0, (n, l) => n + l.qty);
  bool get isEmpty => lines.isEmpty;
  bool get isNotEmpty => lines.isNotEmpty;

  /// The goods at the prices the app last read. The total that counts is the shop's own quote.
  double get subtotal => lines.fold(0, (n, l) => n + l.price * l.qty);

  int inBag(String slug) => lines.where((l) => l.slug == slug).fold(0, (n, l) => n + l.qty);

  /// Adds a line, or adds to the one that is already there. False when that line is full.
  bool add(CartLine line) {
    final i = lines.indexWhere((l) => l.key == line.key);
    if (i < 0) {
      lines.add(line);
    } else if (lines[i].qty >= maxQty) {
      return false;
    } else {
      lines[i].qty = min(maxQty, lines[i].qty + line.qty);
    }
    changed();
    return true;
  }

  void setQty(int i, int qty) {
    lines[i].qty = qty.clamp(1, maxQty);
    changed();
  }

  CartLine removeAt(int i) {
    final line = lines.removeAt(i);
    changed();
    return line;
  }

  void insert(int i, CartLine line) {
    lines.insert(min(i, lines.length), line);
    changed();
  }

  void clear() {
    lines.clear();
    changed();
  }

  /// Newer names, prices and pictures from the shop, for lines that were put in the bag earlier.
  void refresh(CartLine? Function(CartLine line) newer) {
    var moved = false;
    for (var i = 0; i < lines.length; i++) {
      final n = newer(lines[i]);
      if (n == null || (n.price == lines[i].price && n.name == lines[i].name && n.nameAr == lines[i].nameAr && n.image == lines[i].image)) continue;
      lines[i] = n;
      moved = true;
    }
    if (moved) changed();
  }

  void changed() {
    save?.call(jsonEncode([for (final l in lines) l.toJson()]));
    notifyListeners();
  }

  static List<CartLine> _decode(String? json) {
    if (json == null) return [];
    try {
      return [for (final j in jsonDecode(json) as List) CartLine.fromJson(j)].nonNulls.toList();
    } catch (_) {
      return []; // written by an older version, or damaged: an empty bag, never an app that does not start
    }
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
        deliveryFree = j['delivery_free'] == true,
        applied = [
          for (final a in (j['applied'] as List? ?? const []))
            if (a is Map) (label: '${a['label'] ?? ''}', code: a['code'] as String?)
        ];

  final int totalFils;
  final double subtotal;
  final double discount;
  final double delivery;
  final bool deliveryAvailable;
  final bool deliveryFree;

  /// The offers that made the discount: the shop's own, and the typed code.
  final List<({String label, String? code})> applied;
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
        paymentMethod = '${j['payment_method'] ?? ''}',
        invoiceKey = j['invoice_key'] is String ? j['invoice_key'] as String : null;

  final String trackId;
  final double amount;
  final String paymentMethod;

  /// Opens the full invoice (name and address) for the phone that placed the order.
  final String? invoiceKey;
}

/// A refusal or a failure from the shop. [token] is the machine word the server sent (`quote_changed`, `out_of_stock_…`).
class ShopException implements Exception {
  ShopException(this.token, {this.status = 0, this.totalFils, this.retryAfter});

  final String token;
  final int status;
  final int? totalFils;

  /// Seconds to wait, when the server said so.
  final int? retryAfter;

  @override
  String toString() => 'ShopException($token, $status)';
}

final _rng = Random.secure();

/// A new order number in the shape the shop's own checkout makes: "SP" and two random base-36 numbers, upper case.
/// The server accepts 10 to 30 letters and digits.
String newTrackId() {
  // the number, not `1 << 32`: in a browser that shift is 0
  String part() => _rng.nextInt(4294967296).toRadixString(36);
  var id = 'SP${part()}${part()}'.toUpperCase();
  while (id.length < 12) {
    id += _rng.nextInt(36).toRadixString(36).toUpperCase();
  }
  return id;
}
