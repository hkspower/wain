import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

import 'palette.dart';

typedef Two = ({String en, String ar});

Two _two(Object? v) => (en: '${(v as List)[0]}', ar: '${v[1]}');

/// The six governorates the shop delivers to and the areas in each.
class Governorate {
  Governorate._(Map<String, dynamic> j)
      : id = j['id'] as String,
        name = _two(j['name']),
        areas = [for (final a in j['areas'] as List) _two(a)];
  final String id;
  final Two name;
  final List<Two> areas;
}

class AhedPiece {
  AhedPiece._(Map<String, dynamic> j)
      : collection = j['collection'] as String,
        garment = j['garment'] as String,
        grams = j['grams'] as int?,
        colour = j['colour'] == null ? null : _two((j['colour'] as Map)['name']);
  final String collection;
  final String garment;
  final int? grams;
  final Two? colour;
}

class AhedCollection {
  AhedCollection._(Map<String, dynamic> j)
      : name = _two(j['name']),
        fabric = _two(j['fabric']),
        features = {for (final e in (j['garments'] as Map).entries) '${e.key}': [for (final f in e.value as List) _two(f)]};
  final Two name;
  final Two fabric;
  final Map<String, List<Two>> features;
}

/// What the app and the website both know and the server does not send: written into `assets/facts.json` from the website's own files
/// by sporta-web/scripts/generate-app-facts.mjs.
class Facts {
  Facts(Map<String, dynamic> j)
      : governorates = [for (final g in j['governorates'] as List) Governorate._(g as Map<String, dynamic>)],
        sizes = [for (final s in j['sizes'] as List) '$s'],
        sizeGuide = [for (final r in j['sizeGuide'] as List) {for (final e in (r as Map).entries) '${e.key}': '${e.value}'}],
        materials = {for (final e in (j['materials'] as Map).entries) '${e.key}': _two(e.value)},
        fits = {for (final e in (j['fits'] as Map).entries) '${e.key}': _two(e.value)},
        _fitBy = {for (final e in (j['fitBy'] as Map).entries) '${e.key}': (ids: [for (final i in (e.value as Map)['ids'] as List) '$i'], standard: '${(e.value as Map)['default']}')},
        collections = {for (final e in (j['collections'] as Map).entries) '${e.key}': AhedCollection._(e.value as Map<String, dynamic>)},
        products = {for (final e in (j['products'] as Map).entries) '${e.key}': AhedPiece._(e.value as Map<String, dynamic>)};

  final List<Governorate> governorates;
  final List<String> sizes;
  final List<Map<String, String>> sizeGuide;
  final Map<String, Two> materials;
  final Map<String, Two> fits;
  final Map<String, ({List<String> ids, String standard})> _fitBy;
  final Map<String, AhedCollection> collections;
  final Map<String, AhedPiece> products;

  static Future<Facts> load() async => Facts(jsonDecode(await rootBundle.loadString(assetPath('facts.json'))) as Map<String, dynamic>);

  Governorate? governorate(String? id) {
    for (final g in governorates) {
      if (g.id == id) return g;
    }
    return null;
  }

  /// The cuts a garment can be ordered in and the one it is designed as: the website's rule (src/lib/options.js). Null for a piece
  /// that has no cut, such as a cap. [ownerCut] is the cut the owner set for the product; it is always offered, and stands chosen.
  ({List<String> ids, String standard})? fitsFor({required String slug, required String category, required String nameEn, String? ownerCut}) {
    if (category == 'accessories') return null;
    final n = nameEn.toLowerCase();
    final garment = products[slug]?.garment ??
        (RegExp('legging|tight').hasMatch(n)
            ? 'leggings'
            : RegExp(r't-?shirt|tee\b').hasMatch(n)
                ? 't-shirt'
                : RegExp('sweatshirt|hoodie').hasMatch(n)
                    ? 'sweatshirt'
                    : n.contains('jacket')
                        ? 'jacket'
                        : RegExp(r'\btop\b|bra\b').hasMatch(n)
                            ? 'top'
                            : 'other');
    final of = _fitBy[garment] ?? _fitBy['other']!;
    final cut = fits.containsKey(ownerCut) ? ownerCut : null;
    if (cut == null) return of;
    return (ids: of.ids.contains(cut) ? of.ids : [...of.ids, cut], standard: cut);
  }
}
