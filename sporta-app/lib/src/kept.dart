/// What the phone keeps between two starts of the app: the language, the bag, the orders, the address, the last answer of the shop.
abstract class Kept {
  String? text(String key);
  void setText(String key, String value);
}

/// Kept in memory only (the tests).
class KeptNowhere extends Kept {
  final values = <String, String>{};
  @override
  String? text(String key) => values[key];
  @override
  void setText(String key, String value) => values[key] = value;
}
