/// Where an answer ends, and what cuts it smaller: the port of the web's
/// src/lib/narrow.ts («improve search», 23 December).
library;

import 'categories.g.dart';
import 'models.dart';
import 'search.dart';

/// A place this far under the best match shares a word with the question and
/// is not what was asked.
const double kClose = 0.35;

/// The first few are always shown: the season and the price asked for reorder
/// what the words scored.
const _always = 3;

({List<SearchHit> close, List<SearchHit> rest}) closeHits(
  List<SearchHit> hits,
) {
  var best = 0.0;
  for (final h in hits) {
    if (h.doc.kind == 'place' && h.score > best) best = h.score;
  }
  bool near(int i) => i < _always || hits[i].score >= best * kClose;
  return (
    close: [
      for (var i = 0; i < hits.length; i++)
        if (near(i)) hits[i],
    ],
    rest: [
      for (var i = 0; i < hits.length; i++)
        if (!near(i)) hits[i],
    ],
  );
}

class Narrowing {
  final String id;
  final String label;

  /// An area is drawn with a pin (`pin`), a kind of place with its own icon.
  final String? icon;
  final bool Function(Place) test;

  /// How many places it leaves.
  final int n;
  Narrowing._(this.id, this.label, this.icon, this.test, List<Place> places)
    : n = places.where(test).length;
}

/// The most that fits a row a thumb swipes once.
const _max = 7;

/// The cuts worth offering: each leaves two places or more, and fewer than
/// there are.
List<Narrowing> narrowings(List<Place> places) {
  Narrowing cut(
    String id,
    String label,
    bool Function(Place) test, [
    String? icon,
  ]) => Narrowing._(id, label, icon, test, places);
  List<Narrowing> most(List<Narrowing> list) {
    stableSort(list, (a, b) => b.n.compareTo(a.n));
    return list.take(3).toList();
  }

  return [
    cut('cheap', 'مو غالي', (p) => p.priceLevel == 1),
    cut('indoor', 'مكيّف', (p) => p.setting == 'indoor'),
    ...most([
      for (final a in {for (final p in places) p.areaAr})
        cut('area:$a', a, (p) => p.areaAr == a, 'pin'),
    ]),
    ...most([
      for (final c in kCategories)
        cut(c.id, c.ar, (p) => p.category == c.id, c.icon),
    ]),
  ].where((c) => c.n > 1 && c.n < places.length).take(_max).toList();
}
