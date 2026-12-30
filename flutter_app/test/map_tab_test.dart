// «الخريطة» (screens/map_screen.dart): the map that fills the screen and the row
// of cards at its foot are one selection. Something is always picked, a card
// swiped to brings its pin into view, a pin tapped brings its card, and the way
// there is one tap from either. The rest of the map is map_test's.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:wain/data/answer_order.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/search.dart';
import 'package:wain/map/map_marks.dart' show kDotPx;
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/map_screen.dart';
import 'package:wain/screens/place_detail_screen.dart';

import 'app_smoke_test.dart' show pumpAt, settleSteps;
import 'support.dart' show MapSeen, tapPlace;

final _row = find.byKey(const ValueKey('map-cards'));
Finder _card(String slug) => find.byKey(ValueKey('map-card-$slug'));

/// The next card, as a thumb brings it: the page runs right to left.
Future<void> _swipe(WidgetTester t) async {
  await t.drag(_row, const Offset(300, 0));
  await settleSteps(t);
}

/// The map the visitor can see: over the cards.
Rect _open(WidgetTester t) {
  final map = t.getRect(find.byType(FlutterMap));
  return Rect.fromLTRB(map.left, map.top, map.right, t.getRect(_row).top);
}

/// The card in the middle of the row is [slug]'s, and it is the picked one, on
/// the map as well.
void _expectPicked(WidgetTester t, String slug) {
  final seen = MapSeen(t);
  expect(seen.chosen, slug, reason: 'on the map');
  final screen = t.getRect(find.byType(FlutterMap));
  expect(
    t.getCenter(_card(slug)).dx,
    closeTo(screen.center.dx, 1),
    reason: '$slug\'s card is in the middle',
  );
  final open = _open(t);
  for (final (what, at) in [
    ('its pin', seen.middle(slug)),
    ('its place', seen.at(slug)),
    ('its name', seen.at(slug) + const Offset(0, 20)),
  ]) {
    expect(open.contains(at), isTrue, reason: '$slug: $what, $at in $open');
  }
}

void main() {
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  final first = openPlaces.first.slug;

  testWidgets(
    'a place is picked from the start, and the ground does not let go '
    'of it',
    (t) async {
      await pumpAt(t, '/map');
      _expectPicked(t, first);
      // The corner of the sea, where nothing stands.
      final at = t.getRect(find.byType(FlutterMap)).topRight;
      await t.tapAt(at + const Offset(-20, 20));
      await settleSteps(t);
      _expectPicked(t, first);
    },
  );

  testWidgets('each card swiped to is the picked place, in view', (t) async {
    await pumpAt(t, '/map');
    for (var i = 1; i < 14; i++) {
      await _swipe(t);
      _expectPicked(t, openPlaces[i].slug);
    }
    expect(t.takeException(), isNull);
  });

  testWidgets('a pin brings its card, the next one or one far along the row; a '
      'second tap opens the place', (t) async {
    await pumpAt(t, '/map');
    // The pins in reach, by how many cards away each one is.
    int away(MapSeen seen, String slug) =>
        (openPlaces.indexWhere((p) => p.slug == slug) -
                openPlaces.indexWhere((p) => p.slug == seen.chosen))
            .abs();
    List<String> pins(MapSeen seen) {
      final open = _open(t).deflate(30);
      return [
        for (final s in seen.pins)
          if (s != seen.chosen && open.contains(seen.middle(s))) s,
      ]..sort((a, b) => away(seen, a).compareTo(away(seen, b)));
    }

    // From a place with another a card or two to either side. In the old town
    // most are dots, so which place that is moves with who gets a pin.
    for (var i = 0; i < 20; i++) {
      await _swipe(t);
      final seen = MapSeen(t);
      if (pins(seen).any((s) => away(seen, s) <= 3)) break;
    }
    final near = pins(MapSeen(t)).first;
    expect(away(MapSeen(t), near), lessThanOrEqualTo(3));
    await tapPlace(t, near);
    await settleSteps(t);
    _expectPicked(t, near);
    final far = pins(MapSeen(t)).last;
    expect(away(MapSeen(t), far), greaterThan(3));
    await tapPlace(t, far);
    await settleSteps(t);
    _expectPicked(t, far);

    final picked = MapSeen(t).chosen!;
    await tapPlace(t, picked);
    await settleSteps(t);
    expect(
      t.widget<PlaceDetailScreen>(find.byType(PlaceDetailScreen)).place.slug,
      picked,
    );
  });

  testWidgets('the card opens the place, and «الاتجاهات» on it hands the place '
      'to the phone\'s maps', (t) async {
    final opened = <String>[];
    const launcher = MethodChannel('plugins.flutter.io/url_launcher');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(launcher, (call) async {
      if (call.method == 'launch') {
        opened.add((call.arguments as Map)['url'] as String);
      }
      return true;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(launcher, null));
    await pumpAt(t, '/map');
    await _swipe(t);
    final place = openPlaces[1];
    await t.tap(find.byKey(ValueKey('map-directions-${place.slug}')));
    await settleSteps(t);
    expect(opened, hasLength(1));
    expect(opened.single, contains('${place.lat},${place.lng}'));
    expect(find.byType(PlaceDetailScreen), findsNothing);
    await t.tap(_card(place.slug));
    await settleSteps(t);
    expect(find.byType(PlaceDetailScreen), findsOneWidget);
    expect(opened, hasLength(1));
  });

  testWidgets('«+» and «−» take the map a step in and out, round the picked '
      'place, and stop at the end', (t) async {
    await pumpAt(t, '/map');
    double zoom() =>
        MapCamera.of(t.element(find.byKey(const ValueKey('map-places')))).zoom;
    final closer = find.byKey(const ValueKey('map-zoom-in'));
    final wider = find.byKey(const ValueKey('map-zoom-out'));
    final was = zoom();
    final dots = MapSeen(t).dots.length;
    await t.tap(closer);
    await settleSteps(t);
    expect(zoom(), (was + 1).roundToDouble());
    _expectPicked(t, first);
    await t.tap(closer);
    await settleSteps(t);
    _expectPicked(t, first);
    expect(
      MapSeen(t).dots.length,
      lessThan(dots),
      reason: 'closer, there is room for more pins',
    );
    await t.tap(wider);
    await settleSteps(t);
    expect(zoom(), (was + 1).roundToDouble());
    for (var i = 0; i < 12 && zoom() > kMinZoom; i++) {
      await t.tap(wider);
      await settleSteps(t);
    }
    expect(zoom(), kMinZoom);
    final handle = t.ensureSemantics();
    expect(
      t.getSemantics(find.bySemanticsLabel('تصغير الخريطة')),
      isSemantics(isButton: true, isEnabled: false, hasTapAction: false),
    );
    expect(
      t.getSemantics(find.bySemanticsLabel('تكبير الخريطة')),
      isSemantics(isButton: true, isEnabled: true, hasTapAction: true),
    );
    handle.dispose();
  });

  testWidgets('a category is its own places, all in view; the picked one stays '
      'if it is one of them', (t) async {
    await pumpAt(t, '/map');
    final landmarks = [
      for (final p in openPlaces)
        if (p.category == 'landmarks') p.slug,
    ];
    Future<void> only(String key) async {
      final chip = find.byKey(ValueKey('map-category-$key'));
      await t.ensureVisible(chip);
      await t.pump();
      await t.tap(chip);
      await settleSteps(t);
    }

    // The third of them, by its card.
    for (var i = 0; i < 52 && MapSeen(t).chosen != landmarks[2]; i++) {
      await _swipe(t);
    }
    await only('landmarks');
    expect([for (final p in MapSeen(t).marks.places) p.slug], landmarks);
    _expectPicked(t, landmarks[2]);

    await only('coffee');
    final coffee = MapSeen(t);
    expect({for (final p in coffee.marks.places) p.category}, {'coffee'});
    final open = _open(t).inflate(kDotPx);
    for (final p in coffee.marks.places) {
      expect(open.contains(coffee.at(p.slug)), isTrue, reason: p.slug);
    }
    _expectPicked(t, coffee.marks.places.first.slug);

    await only('all');
    expect(MapSeen(t).marks.places, hasLength(openPlaces.length));
  });

  testWidgets(
    'a question\'s places, in the order of her answer, until its word '
    'is taken off',
    (t) async {
      await pumpAt(t, '/map?q=${Uri.encodeQueryComponent('قهوة')}');
      final answer = answerOrder(
        'قهوة',
        search('قهوة', searchIndex, limit: 40),
        searchIndex,
        kPlaces,
        kuwaitClock(),
      );
      expect(
        [for (final p in MapSeen(t).marks.places) p.slug],
        [
          for (final h in answer.hits)
            if (h.doc.kind == 'place') h.doc.id.substring(6),
        ],
      );
      _expectPicked(t, MapSeen(t).marks.places.first.slug);
      await t.tap(find.byKey(const ValueKey('map-query')));
      await settleSteps(t);
      expect(MapSeen(t).marks.places, hasLength(openPlaces.length));
      expect(find.byKey(const ValueKey('map-query')), findsNothing);
    },
  );

  testWidgets('a word with no place says so, and leads to her answer', (
    t,
  ) async {
    await pumpAt(t, '/map?q=${Uri.encodeQueryComponent('ياباني')}');
    expect(find.text('ما فيه مكان على الخريطة لهالكلمة'), findsOneWidget);
    expect(_row, findsNothing);
    await t.tap(find.text('شوف جواب شوق'));
    await settleSteps(t);
    expect(find.byType(MapScreen), findsNothing);
    expect(
      GoRouter.of(t.element(find.byKey(const ValueKey('search-input'))))
          .state
          .uri
          .queryParameters['q'],
      'ياباني',
    );
  });

  testWidgets('with less motion, the map and the row are there at once', (
    t,
  ) async {
    t.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await pumpAt(t, '/map');
    final seen = MapSeen(t);
    final open = _open(t).deflate(30);
    final slug = seen.pins.firstWhere(
      (s) => s != seen.chosen && open.contains(seen.middle(s)),
    );
    await tapPlace(t, slug);
    // The next frame, and not a quarter of a second later.
    await t.pump();
    _expectPicked(t, slug);
  });

  testWidgets('a small phone in the largest text: whole cards, and a map over '
      'them', (t) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await pumpAt(t, '/map', size: const Size(320, 568));
    expect(t.takeException(), isNull);
    final card = t.getRect(_card(first));
    final screen = t.getRect(find.byType(FlutterMap));
    expect(card.left, greaterThanOrEqualTo(screen.left));
    expect(card.right, lessThanOrEqualTo(screen.right));
    expect(_open(t).height, greaterThan(150));
    await _swipe(t);
    expect(t.takeException(), isNull);
    expect(MapSeen(t).chosen, openPlaces[1].slug);
  });

  // The same places are the pins and the cards: a screen reader is given the
  // cards, which say more, and not both.
  testWidgets('a screen reader meets each place once, by its card', (t) async {
    final handle = t.ensureSemantics();
    await pumpAt(t, '/map');
    final p = openPlaces.first;
    final node = t.getSemantics(_card(p.slug));
    expect(node.label, startsWith('${p.nameAr} — ${p.areaAr}'));
    expect(node, isSemantics(isButton: true, isSelected: true));
    expect(find.bySemanticsLabel(RegExp('^${p.nameAr}')), findsOneWidget);
    expect(find.bySemanticsLabel(p.nameAr), findsNothing);
    expect(find.bySemanticsLabel('الاتجاهات إلى ${p.nameAr}'), findsOneWidget);
    handle.dispose();
  });
}
