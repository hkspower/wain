import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'order.dart';

/// A time from the shop: "YYYY-MM-DD HH:MM:SS" in UTC.
DateTime? _time(Object? v) => v is String && v.isNotEmpty ? DateTime.tryParse('${v.replaceFirst(' ', 'T')}Z') : null;
double _kwd(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;

/// The steps of a delivery, in order.
const orderSteps = ['unfulfilled', 'packed', 'shipped', 'delivered'];

/// Where an order is (api.php?r=status).
class OrderState {
  OrderState(this.track, Map<String, dynamic> j)
      : payment = '${j['payment_status'] ?? ''}',
        method = '${j['payment_method'] ?? ''}',
        stage = '${j['fulfilment_status'] ?? 'unfulfilled'}',
        amount = _kwd(j['amount']),
        when = {
          for (final e in (j['events'] as List? ?? const []).reversed)
            if (e is Map && _time(e['occurred_at']) != null) '${e['status']}': _time(e['occurred_at'])!
        };

  final String track, payment, method, stage;
  final double amount;

  /// When each step was reached.
  final Map<String, DateTime> when;

  bool get paid => payment == 'paid';
  bool get cancelled => stage == 'cancelled';

  /// Which of [orderSteps] it has reached; -1 when it is none of them.
  int get step => orderSteps.indexOf(stage);

  /// Nothing more will happen to it.
  bool get done => cancelled || stage == 'delivered';
}

/// What was ordered and what it cost (api.php?r=invoice).
class Invoice {
  Invoice(Map<String, dynamic> j)
      : placedAt = _time(j['placed_at']),
        amount = _kwd(j['amount']),
        subtotal = _kwd(j['subtotal']),
        discount = _kwd(j['discount_amount']),
        discountLabel = j['discount_label'] as String?,
        delivery = _kwd(j['delivery_fee']),
        area = (j['address'] as Map?)?['area'] as String?,
        governorate = (j['address'] as Map?)?['governorate'] as String?,
        lines = [
          for (final l in (j['items'] as List? ?? const []))
            if (l is Map) (en: '${l['name_en'] ?? ''}', ar: '${l['name_ar'] ?? l['name_en'] ?? ''}', qty: _kwd(l['qty']).toInt(), size: l['size'] as String?, total: _kwd(l['line_total']))
        ];

  final DateTime? placedAt;
  final double amount, subtotal, discount, delivery;
  final String? discountLabel, area, governorate;
  final List<({String en, String ar, int qty, String? size, double total})> lines;
}

/// An order this phone placed or was asked to follow.
class SavedOrder {
  SavedOrder({required this.track, required this.at, required this.amount, required this.method, this.key, this.pieces = 0, this.image, this.mine = true});

  final String track, method;
  final DateTime at;
  final double amount;

  /// Opens the whole invoice; only the phone that placed the order has it.
  final String? key;
  final int pieces;
  final String? image;

  /// Placed on this phone, not typed in to be followed.
  final bool mine;

  Map<String, dynamic> toJson() =>
      {'track': track, 'at': at.toUtc().toIso8601String(), 'amount': amount, 'method': method, 'key': key, 'pieces': pieces, 'image': image, 'mine': mine};

  static SavedOrder? fromJson(Object? j) {
    if (j is! Map || j['track'] is! String) return null;
    return SavedOrder(
      track: j['track'] as String,
      at: DateTime.tryParse('${j['at']}') ?? DateTime.now(),
      amount: _kwd(j['amount']),
      method: '${j['method'] ?? ''}',
      key: j['key'] as String?,
      pieces: _kwd(j['pieces']).toInt(),
      image: j['image'] as String?,
      mine: j['mine'] != false,
    );
  }
}

/// The orders of this phone. The app has no accounts: an order belongs to whoever holds its number, and the phone remembers it.
class MyOrders extends ChangeNotifier {
  MyOrders(this.api, {String? saved, this.save}) : list = _decode(saved);

  final SportaApi api;
  final List<SavedOrder> list; // newest first
  final void Function(String json)? save;
  final states = <String, OrderState>{};
  static const most = 30;

  void add(SavedOrder order) {
    list
      ..removeWhere((o) => o.track == order.track)
      ..insert(0, order);
    if (list.length > most) list.removeRange(most, list.length);
    _changed();
  }

  /// Takes an order off the list. What it gives back puts the order in its place again.
  void Function() remove(String track) {
    final at = list.indexWhere((o) => o.track == track);
    if (at < 0) return () {};
    final gone = list.removeAt(at);
    _changed();
    return () {
      list.insert(at.clamp(0, list.length), gone);
      _changed();
    };
  }

  void _changed() {
    save?.call(jsonEncode([for (final o in list) o.toJson()]));
    notifyListeners();
  }

  /// Asks where one order is and remembers the answer. Null for a number the shop does not have.
  Future<OrderState?> read(String track) async {
    final state = await api.orderState(track);
    if (state != null) {
      states[track] = state;
      notifyListeners();
    }
    return state;
  }

  /// Asks again about the newest orders that are still on their way.
  Future<void> refresh({int most = 6}) async {
    for (final o in [...list].where((o) => states[o.track]?.done != true).take(most)) {
      try {
        await read(o.track);
      } on ShopException {
        return; // offline or too fast: what is known stays
      }
    }
  }

  static List<SavedOrder> _decode(String? json) {
    if (json == null) return [];
    try {
      return [for (final j in jsonDecode(json) as List) SavedOrder.fromJson(j)].nonNulls.toList();
    } catch (_) {
      return [];
    }
  }
}

/// The products the shopper saved, and the ones they looked at last. Kept on the phone.
class Shelf extends ChangeNotifier {
  Shelf({List<String>? saved, List<String>? seen, this.saveSaved, this.saveSeen})
      : saved = [...?saved],
        seen = [...?seen];

  final List<String> saved; // newest first
  final List<String> seen; // newest first
  final void Function(List<String> slugs)? saveSaved, saveSeen;
  static const mostSeen = 12;

  bool has(String slug) => saved.contains(slug);

  void toggle(String slug) {
    if (!saved.remove(slug)) saved.insert(0, slug);
    saveSaved?.call(saved);
    notifyListeners();
  }

  void look(String slug) {
    seen
      ..remove(slug)
      ..insert(0, slug);
    if (seen.length > mostSeen) seen.removeRange(mostSeen, seen.length);
    saveSeen?.call(seen);
    notifyListeners();
  }
}
