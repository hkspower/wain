import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'facts.dart';
import 'kuwait.dart';
import 'order.dart';

double _number(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
bool _yes(Object? v) => v == true || v == 1 || v == '1';
String _text(Object? v) => v is String ? v.trim() : '';

/// One size of a product and whether it can be had.
class SizeStock {
  const SizeStock(this.size, {required this.inStock, this.left, this.sku});
  final String size;
  final bool inStock;

  /// How many are left. Null when the shop did not say.
  final int? left;
  final String? sku;
}

/// One product of the shop, from api.php?r=products joined with r=stock (the sizes) and r=catalogue (the small photograph).
class ShopProduct {
  ShopProduct._({
    required this.slug,
    required this.nameEn,
    required this.nameAr,
    required this.descEn,
    required this.descAr,
    required this.price,
    required this.listPrice,
    required this.onSale,
    required this.isNew,
    required this.featured,
    required this.featuredSort,
    required this.noExchange,
    required this.category,
    required this.brandSlug,
    required this.brandEn,
    required this.brandAr,
    required this.images,
    required this.smallImage,
    required this.fabric,
    required this.fitCut,
    required this.sizes,
    required this.stockKnown,
  });

  final String slug, nameEn, nameAr, descEn, descAr, category, brandSlug, brandEn, brandAr;
  final double price, listPrice;
  final bool onSale, isNew, featured, noExchange;
  final int featuredSort;
  final List<String> images;
  final String? smallImage;
  final List<({String material, int? percent})> fabric;
  final String? fitCut;

  /// The sizes on the shelf, small to large. Empty for a product that has none, or when the stock could not be read.
  final List<SizeStock> sizes;
  final bool stockKnown;

  static ShopProduct? read(Object? row, {required List<SizeStock>? sizes, String? small, required List<String> ladder}) {
    if (row is! Map) return null;
    final slug = _text(row['slug']), en = _text(row['name_en']), ar = _text(row['name_ar']);
    final price = _number(row['price']);
    if (slug.isEmpty || (en.isEmpty && ar.isEmpty) || price <= 0) return null;
    final list = _number(row['list_price']);
    final images = [for (final i in (row['images'] is List ? row['images'] as List : const [])) if (_text(i).isNotEmpty) _text(i)];
    final main = _text(row['image']);
    if (main.isNotEmpty) {
      images
        ..remove(main)
        ..insert(0, main);
    }
    int rank(String s) {
      final i = ladder.indexOf(s);
      return i < 0 ? 99 : i;
    }

    return ShopProduct._(
      slug: slug,
      nameEn: en.isEmpty ? ar : en,
      nameAr: ar.isEmpty ? en : ar,
      descEn: _text(row['desc_en']),
      descAr: _text(row['desc_ar']),
      price: price,
      listPrice: list > price ? list : price,
      onSale: _yes(row['on_sale']) && list > price,
      isNew: _yes(row['is_new']),
      featured: _yes(row['featured']),
      featuredSort: _number(row['featured_sort']).toInt(),
      noExchange: _yes(row['no_exchange']),
      category: _text(row['category']),
      brandSlug: _text(row['brand_slug']),
      brandEn: _text(row['brand_name_en']),
      brandAr: _text(row['brand_name_ar']),
      images: images,
      smallImage: small,
      fabric: [
        for (final f in (row['fabric'] is List ? row['fabric'] as List : const []))
          if (f is Map) (material: _text(f['material']), percent: f['percent'] is num ? (f['percent'] as num).toInt() : null)
      ],
      fitCut: row['fit_cut'] as String?,
      sizes: [...?sizes]..sort((a, b) => rank(a.size) - rank(b.size)),
      stockKnown: sizes != null,
    );
  }

  String name(bool ar) => ar ? nameAr : nameEn;
  String desc(bool ar) => ar ? (descAr.isEmpty ? descEn : descAr) : (descEn.isEmpty ? descAr : descEn);
  String brand(bool ar) => ar && brandAr.isNotEmpty ? brandAr : brandEn;
  String? get image => images.isEmpty ? null : images.first;

  /// The picture a card draws.
  String? get card => smallImage ?? image;

  bool get soldOut => sizes.isNotEmpty && sizes.every((s) => !s.inStock);

  /// The whole percent the price was cut by; null when it was not.
  int? get percentOff => onSale ? ((listPrice - price) / listPrice * 100).round() : null;

  SizeStock? size(String? s) {
    for (final x in sizes) {
      if (x.size == s) return x;
    }
    return null;
  }

  /// Which sizes can be put in the bag.
  List<SizeStock> get open => [for (final s in sizes) if (s.inStock) s];

  /// The piece without its colour: "Cloudsoft Leggings — Army Green" is a Cloudsoft Leggings. The same piece in another colour is
  /// another product of the shop, with its own photographs, price and stock.
  String get piece => '$brandSlug|${nameEn.split(RegExp(' [—–-] ')).first.toLowerCase()}';

  /// The colour, as the name has it after its dash.
  String? colour(bool ar) {
    final parts = name(ar).split(RegExp(' [—–-] '));
    return parts.length > 1 ? parts.last.trim() : null;
  }

  CartLine line({String? size, String? fit}) => CartLine(slug: slug, name: nameEn, nameAr: nameAr, price: price, size: size, fit: fit, image: card);
}

class ShopCategory {
  ShopCategory(this.slug, this.nameEn, this.nameAr);
  final String slug, nameEn, nameAr;
  String name(bool ar) => ar && nameAr.isNotEmpty ? nameAr : nameEn;
}

class ShopBrand {
  ShopBrand(this.slug, this.nameEn, this.nameAr, this.logo);
  final String slug, nameEn, nameAr;
  final String? logo;
  String name(bool ar) => ar && nameAr.isNotEmpty ? nameAr : nameEn;
}

/// One picture at the top of the home screen, as the owner set it in /backends -> Slides.
class Slide {
  Slide(Map<String, dynamic> j)
      : _title = (en: _text(j['title_en']), ar: _text(j['title_ar'])),
        _sub = (en: _text(j['subtitle_en']), ar: _text(j['subtitle_ar'])),
        _cta = (en: _text(j['cta_label_en']), ar: _text(j['cta_label_ar'])),
        href = _text(j['cta_href']),
        image = '/api/${_text(j['image'])}',
        focalX = _number(j['focal_x'] ?? 50) / 100,
        focalY = _number(j['focal_y'] ?? 50) / 100;
  final Two _title, _sub, _cta;
  final String href, image;

  /// Where the person in the picture is, 0 to 1: that point stays in view however the picture is cut.
  final double focalX, focalY;

  String title(bool ar) => ar ? _title.ar : _title.en;
  String sub(bool ar) => ar ? _sub.ar : _sub.en;
  String cta(bool ar) => ar ? _cta.ar : _cta.en;
}

/// Delivery: the fee, when it is free, and what the owner wrote about the time.
class Delivery {
  Delivery(Map<String, dynamic>? j)
      : feeFils = _number(j?['base_fee_fils'] ?? 1000).toInt(),
        freeOverFils = _number(j?['free_over_fils']).toInt(),
        zones = {
          for (final e in ((j?['zones'] as Map?) ?? const {}).entries)
            if (e.value is Map) '${e.key}': (open: (e.value as Map)['enabled'] != false, fils: _number((e.value as Map)['fee_fils']).toInt(), en: _text((e.value as Map)['time_en']), ar: _text((e.value as Map)['time_ar']))
        };
  final int feeFils, freeOverFils;
  final Map<String, ({bool open, int fils, String en, String ar})> zones;
}

/// Everything the shop told the app, read together. [Shop] keeps one and swaps it whole, so a screen never draws half of an update.
class ShopData {
  ShopData._({required this.products, required this.categories, required this.brands, required this.slides, required this.autoplay, required this.slideSeconds,
      required this.notice, required this.delivery, required this.contact, required this.returnDays, required this.returnsOpen});

  final List<ShopProduct> products;
  final List<ShopCategory> categories;
  final List<ShopBrand> brands;
  final List<Slide> slides;
  final bool autoplay;
  final double slideSeconds;

  /// The owner's announcement line, when it is switched on.
  final ({Two text, String href})? notice;
  final Delivery delivery;
  final Map<String, String> contact;
  final int returnDays;
  final bool returnsOpen;

  late final Map<String, ShopProduct> _bySlug = {for (final p in products) p.slug: p};
  ShopProduct? operator [](String? slug) => _bySlug[slug];

  ShopBrand? brand(String? slug) {
    for (final b in brands) {
      if (b.slug == slug) return b;
    }
    return null;
  }

  ShopCategory? category(String? slug) {
    for (final c in categories) {
      if (c.slug == slug) return c;
    }
    return null;
  }

  /// Puts the shop's answers together. [routes] holds each answer by its route name; one that did not come is left out, and what it
  /// would have told is simply not shown. Null when the products themselves are missing.
  static ShopData? read(Map<String, Object?> routes, Facts facts) {
    final rows = routes['products'];
    if (rows is! List) return null;
    Map<String, List<SizeStock>>? stock;
    if (routes['stock'] is List) {
      stock = {};
      for (final r in routes['stock'] as List) {
        if (r is! Map) continue;
        final left = r['stock'] is num ? (r['stock'] as num).toInt() : null;
        (stock[_text(r['slug'])] ??= []).add(SizeStock(_text(r['size']), inStock: _yes(r['in_stock']) || (left ?? 0) > 0, left: left, sku: r['sku'] as String?));
      }
    }
    final small = <String, String>{};
    final catalogue = routes['catalogue'];
    if (catalogue is Map && catalogue['products'] is List) {
      for (final p in catalogue['products'] as List) {
        if (p is Map && _text(p['image_small']).isNotEmpty) small[_text(p['slug'])] = _text(p['image_small']);
      }
    }
    final products = [
      for (final r in rows) ShopProduct.read(r, sizes: stock == null ? null : (stock[r is Map ? r['slug'] : null] ?? const []), small: r is Map ? small[r['slug']] : null, ladder: facts.sizes)
    ].nonNulls.toList();
    final content = routes['content'] is Map ? routes['content'] as Map : const {};
    final present = {for (final p in products) p.category};
    final categories = [
      for (final c in (content['categories'] as List? ?? const []))
        if (c is Map && c['hidden'] != true && present.contains(c['slug'])) ShopCategory(_text(c['slug']), _text(c['name_en']), _text(c['name_ar']))
    ];
    final slides = routes['slides'] is Map ? routes['slides'] as Map : const {};
    final hero = slides['hero'] is Map ? slides['hero'] as Map : const {};
    final bar = slides['promo_bar'];
    final brandsWithProducts = {for (final p in products) p.brandSlug};
    return ShopData._(
      products: products,
      categories: categories,
      brands: [
        for (final b in (routes['brands'] is List ? routes['brands'] as List : const []))
          if (b is Map && brandsWithProducts.contains(b['slug']))
            ShopBrand(_text(b['slug']), _text(b['name_en']), _text(b['name_ar']),
                _yes(b['has_logo']) ? '/api/api.php?r=brand_logo&slug=${Uri.encodeComponent(_text(b['slug']))}&v=${Uri.encodeComponent(_text(b['logo_v']))}' : null)
      ],
      slides: [for (final s in (slides['slides'] as List? ?? const [])) if (s is Map<String, dynamic> && _text(s['image']).isNotEmpty) Slide(s)],
      autoplay: hero['autoplay'] == true,
      slideSeconds: (_number(hero['speed_ms'] ?? 6500) / 1000).clamp(3, 20).toDouble(),
      notice: bar is Map && bar['live'] == true && (_text(bar['text_en']).isNotEmpty || _text(bar['text_ar']).isNotEmpty)
          ? (text: (en: _text(bar['text_en']), ar: _text(bar['text_ar'])), href: _text(bar['href']))
          : null,
      delivery: Delivery(routes['shipping'] is Map<String, dynamic> ? routes['shipping'] as Map<String, dynamic> : null),
      contact: {for (final e in ((content['contact'] as Map?) ?? const {}).entries) if (_text(e.value).isNotEmpty) '${e.key}': _text(e.value)},
      returnDays: _number((content['returns'] as Map?)?['window_days'] ?? 2).toInt(),
      returnsOpen: (content['returns'] as Map?)?['allow_return'] != false,
    );
  }

  /// The same piece in its other colours, this one included. One alone is not a choice, so it comes back empty.
  List<ShopProduct> colours(ShopProduct p) {
    final all = [for (final x in products) if (x.piece == p.piece) x];
    return all.length > 1 ? all : const [];
  }

  /// What goes with a product: the rest of its set in the same colour, then its set, then its category; what is sold out comes last.
  List<ShopProduct> goesWith(ShopProduct p, Facts facts, {int most = 8}) {
    final mine = facts.products[p.slug];
    int rank(ShopProduct o) {
      final its = facts.products[o.slug];
      final sameSet = mine != null && its != null && its.collection == mine.collection;
      final r = sameSet && its.garment != mine.garment && its.colour?.en == mine.colour?.en
          ? 0
          : sameSet && its.garment != mine.garment
              ? 1
              : o.category == p.category
                  ? 2
                  : 3;
      return r + (o.soldOut ? 10 : 0);
    }

    final others = [for (final o in products) if (o.slug != p.slug && o.piece != p.piece) (rank(o), o)];
    // a stable sort: products of one rank keep the shop's own order
    final order = {for (final (i, e) in others.indexed) e.$2.slug: i};
    others.sort((a, b) => a.$1 != b.$1 ? a.$1 - b.$1 : order[a.$2.slug]! - order[b.$2.slug]!);
    return [for (final (_, o) in others.take(most)) o];
  }
}

/// How a list of products is narrowed and ordered.
enum Sort { shop, priceUp, priceDown }

class Filter {
  const Filter({this.query = '', this.category, this.brand, this.sizes = const {}, this.sale = false, this.inStock = false, this.sort = Sort.shop});
  final String query;
  final String? category, brand;
  final Set<String> sizes;
  final bool sale, inStock;
  final Sort sort;

  Filter copyWith({String? query, String? Function()? category, String? Function()? brand, Set<String>? sizes, bool? sale, bool? inStock, Sort? sort}) => Filter(
      query: query ?? this.query,
      category: category == null ? this.category : category(),
      brand: brand == null ? this.brand : brand(),
      sizes: sizes ?? this.sizes,
      sale: sale ?? this.sale,
      inStock: inStock ?? this.inStock,
      sort: sort ?? this.sort);

  /// How many of the choices in the filter sheet are on.
  int get chosen => (brand == null ? 0 : 1) + sizes.length + (sale ? 1 : 0) + (inStock ? 1 : 0);

  List<ShopProduct> of(ShopData data, Facts facts) {
    final words = searchWords(query);
    final found = [
      for (final p in data.products)
        if ((category == null || p.category == category) &&
            (brand == null || p.brandSlug == brand) &&
            (!sale || p.onSale) &&
            (!inStock || !p.soldOut) &&
            (sizes.isEmpty || p.sizes.any((s) => s.inStock && sizes.contains(s.size))) &&
            words.every((w) => _haystack(p, data, facts).contains(w)))
          p
    ];
    // The shop's own order, with what the owner put forward first and what is sold out last; the price order keeps to it for equals.
    final order = {for (final (i, p) in found.indexed) p.slug: i};
    int own(ShopProduct a, ShopProduct b) {
      final c = (a.soldOut ? 1 : 0) - (b.soldOut ? 1 : 0);
      if (c != 0) return c;
      final f = (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      if (f != 0) return f;
      final n = a.featured ? a.featuredSort - b.featuredSort : 0;
      return n != 0 ? n : order[a.slug]! - order[b.slug]!;
    }

    return found
      ..sort((a, b) {
        final c = sort == Sort.priceUp ? a.price.compareTo(b.price) : (sort == Sort.priceDown ? b.price.compareTo(a.price) : 0);
        return c != 0 ? c : own(a, b);
      });
  }
}

final _hay = Expando<String>();

/// The words a product is found by, in both languages, whatever language the app is in.
String _haystack(ShopProduct p, ShopData data, Facts facts) => _hay[p] ??= () {
      final piece = facts.products[p.slug];
      final set = facts.collections[piece?.collection];
      final cat = data.category(p.category);
      final words = [p.nameEn, p.nameAr, p.brandEn, p.brandAr, p.category, cat?.nameEn, cat?.nameAr, set?.name.en, set?.name.ar, piece?.colour?.en, piece?.colour?.ar, piece?.garment, p.descEn, p.descAr];
      return ' ${foldText(words.nonNulls.join(' '))} ';
    }();

/// The spellings people use for the shop's own words.
const _same = {
  'ليجنز': 'ليقنز', 'ليجن': 'ليقنز', 'ليقنس': 'ليقنز', 'هودي': 'هوديز', 'هودى': 'هوديز', 'جاكت': 'جاكيت', 'جكيت': 'جاكيت', 'كاب': 'cap', 'قبعه': 'cap', 'طاقيه': 'cap',
  'شنطه': 'حقيبه', 'تيشرت': 'تيشيرت', 'تشيرت': 'تيشيرت', 'بلوزه': 'توب', 'اهيد': 'ahed', 'tshirt': 't shirt', 'tee': 't shirt', 'tights': 'leggings', 'legging': 'leggings', 'hoodies': 'hoodie',
  'cream': 'taupe', 'burgundy': 'cherry', 'red': 'red', 'maroon': 'cherry', 'عنابي': 'كرزي', 'زيتي': 'عسكري', 'زيتوني': 'عسكري',
};

List<String> searchWords(String query) => [
      for (var w in foldText(query).split(' '))
        if (w.isNotEmpty) foldText(_same[w = w.length > 4 && w.startsWith('ال') ? w.substring(2) : w] ?? w)
    ];

/// The shop as the app has it: what was kept from last time at once, then the newest from the server.
class Shop extends ChangeNotifier {
  Shop(this.api, this.facts, {String? saved, this.save}) {
    if (saved == null) return;
    try {
      final kept = jsonDecode(saved);
      if (kept is Map<String, dynamic>) data = ShopData.read(_routes = kept, facts);
    } catch (_) {}
  }

  final SportaApi api;
  final Facts facts;
  final void Function(String json)? save;

  /// Null until the shop has answered for the first time on this phone.
  ShopData? data;
  bool loading = false;

  /// The last read did not reach the shop. What is shown is then what was kept.
  bool failed = false;
  DateTime? readAt;
  Future<void>? _now;
  Map<String, Object?> _routes = const {};

  /// Reads the shop. Calls that come while one is running share it.
  Future<void> load() => _now ??= _load().whenComplete(() => _now = null);

  /// Reads it again when the last answer is older than [age] (the app came back to the front, a tab was opened).
  Future<void> freshen([Duration age = const Duration(minutes: 5)]) async {
    final at = readAt;
    if (at == null || DateTime.now().difference(at) > age) await load();
  }

  Future<void> _load() async {
    loading = true;
    notifyListeners();
    try {
      // An answer that did not come this time keeps the one from before: yesterday's sizes are better than none.
      final routes = {..._routes, ...await api.shop()};
      final read = ShopData.read(routes, facts);
      if (read == null) throw ShopException('failed');
      data = read;
      _routes = routes;
      failed = false;
      readAt = DateTime.now();
      save?.call(jsonEncode(routes));
    } catch (_) {
      failed = true;
    }
    loading = false;
    notifyListeners();
  }
}
