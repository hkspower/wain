// Every control a finger can reach is at least 48×48 and has a name: the
// Android accessibility guideline, measured by the framework's own matchers.
// It found every chip at 32, the hangout times at 36, the call button at 36,
// the breadcrumb at 33 and the map pins at 40 — all now grown around the same
// drawing (HitArea in widgets/layout.dart).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/main.dart';
import 'package:wain/map/wain_map.dart';

import 'support.dart' show MapSeen;

void main() {
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  const routes = [
    '/',
    '/explore',
    '/search',
    '/search?q=صيدلية',
    '/about',
    '/privacy',
    '/add',
    '/callcenter',
    '/salem',
    '/map',
    '/map?q=ياباني',
    '/orders',
    '/pick?p=kuwait-towers,souq-al-mubarakiya,marina-beach',
    '/places/kuwait-towers',
    '/places/marina-beach?when=tonight-8',
  ];
  // A pin is 32 across on purpose: where it is, is what it says. The finger is
  // answered by the ground round it instead (map_marks.dart), and a screen
  // reader's own by a box a finger's size; the guideline cannot measure either
  // where the map's edge clips one.
  testWidgets('every pin answers a finger that lands beside its head, and is a '
      'finger\'s size to a screen reader', (t) async {
    t.view.physicalSize = const Size(390 * 3, 844 * 3);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(
      WainApp(state: AppState.ephemeral(), initialLocation: '/search?q=قهوة'),
    );
    await t.pump(const Duration(milliseconds: 500));
    await t.tap(find.byKey(const ValueKey('search-map-bar')));
    await t.pump(const Duration(milliseconds: 300));
    Scrollable.ensureVisible(t.element(find.byType(WainMap)), alignment: 0.5);
    await t.pump();
    final pins = MapSeen(t).pins;
    expect(pins.length, greaterThan(1));
    for (final slug in pins) {
      final size = t.getSize(find.byKey(ValueKey('map-pin-$slug')));
      // Worked out from where the place is, so 48 to a rounding.
      expect(size.width, closeTo(48, 0.01));
      expect(size.height, greaterThan(47.99));
    }
    // On the side away from the callout of the one chosen before it: 20 from
    // the middle of a head that is 16 across to its edge.
    for (var i = 0; i < 2; i++) {
      final seen = MapSeen(t);
      final callout = t.getRect(find.byKey(const ValueKey('map-callout')));
      final slug = pins.firstWhere(
        (s) =>
            s != seen.chosen && !callout.inflate(24).contains(seen.middle(s)),
      );
      await t.tapAt(seen.middle(slug) + const Offset(14, -14));
      await t.pump(const Duration(milliseconds: 100));
      expect(MapSeen(t).chosen, slug);
    }
  });

  for (final width in const [390.0, 320.0]) {
    for (final r in routes) {
      testWidgets('$r at ${width.toInt()}px', (t) async {
        t.view.physicalSize = Size(width * 3, 844 * 3);
        t.view.devicePixelRatio = 3;
        addTearDown(t.view.reset);
        final semantics = t.ensureSemantics();
        await t.pumpWidget(
          WainApp(state: AppState.ephemeral(), initialLocation: r),
        );
        await t.pump(const Duration(milliseconds: 500));
        await expectLater(t, meetsGuideline(androidTapTargetGuideline));
        await expectLater(t, meetsGuideline(labeledTapTargetGuideline));
        semantics.dispose();
      });
    }
  }
}
