/// The catalogue as the screens use it: lookup, featured, the related places
/// on a place page, and one shared search index (building it tokenises every
/// document, so it is built once and kept).
library;

import 'categories.g.dart';
import 'models.dart';
import 'places.g.dart';
import 'search.dart';
import 'text_kit.dart';

Place? getPlace(String slug) {
  for (final p in kPlaces) {
    if (p.slug == slug) return p;
  }
  return null;
}

Category? getCategory(String id) {
  for (final c in kCategories) {
    if (c.id == id) return c;
  }
  return null;
}

/// The places there is something to go to. One that has closed is found by its
/// name and offered nowhere: not in a list, on the map, as a pick or beside
/// another place (models.dart has the rule).
final List<Place> openPlaces = [
  for (final p in kPlaces)
    if (p.closed == null) p,
];

List<Place> featuredPlaces() => openPlaces.where((p) => p.featured).toList();

SearchIndex? _index;
SearchIndex get searchIndex => _index ??= SearchIndex.build();

/// «أماكن مشابهة»: the same category nearest first, then the nearest of
/// anything else, four in all — two rows of two on a phone, where three left a
/// hole — in the order `places/[slug]/page.tsx` uses.
List<Place> relatedPlaces(Place place) {
  double d(Place p) =>
      distanceKm((lat: place.lat, lng: place.lng), (lat: p.lat, lng: p.lng));
  final same =
      openPlaces
          .where((p) => p.category == place.category && p.slug != place.slug)
          .toList()
        ..sort((a, b) => d(a).compareTo(d(b)));
  final other =
      openPlaces
          .where((p) => p.slug != place.slug && p.category != place.category)
          .toList()
        ..sort((a, b) => d(a).compareTo(d(b)));
  return [...same, ...other].take(4).toList();
}

double awayKm(Place from, Place to) =>
    distanceKm((lat: from.lat, lng: from.lng), (lat: to.lat, lng: to.lng));

/// The explore screen's own filter: a forgiving substring match over the same
/// five fields `ExploreClient.tsx` joins, after the same light folding. (The
/// /search screen is the ranked engine; this is a list filter.)
String _fold(String v) => v
    .toLowerCase()
    .replaceAll(RegExp('[ً-ٰٞ]'), '')
    .replaceAll(RegExp('[أإآٱ]'), 'ا')
    .replaceAll('ى', 'ي')
    .replaceAll('ة', 'ه')
    .replaceAll('ـ', '')
    .trim();

List<Place> filterPlaces(
  List<Place> all, {
  String? category,
  String query = '',
}) {
  final q = _fold(query);
  return all.where((p) {
    if (category != null && p.category != category) return false;
    if (p.closed != null) {
      return q.isNotEmpty && _fold('${p.nameAr} ${p.name}').contains(q);
    }
    if (q.isEmpty) return true;
    final hay = _fold(
      '${p.nameAr} ${p.name} ${p.areaAr} ${p.area} ${p.taglineAr}',
    );
    return hay.contains(q);
  }).toList();
}
