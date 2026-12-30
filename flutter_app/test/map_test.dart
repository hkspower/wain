// The map (map/wain_map.dart): that every place is on it and where it is, what a
// finger on one does, that a callout and a name are whole, and that a new set of
// results is framed. What a mark looks like is pins_test's; which place gets a
// pin is map_marks_test's. No tile is requested — debugTileUrl is ''.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/places.g.dart';
import 'package:latlong2/latlong.dart';
import 'package:wain/map/map_marks.dart';
import 'package:wain/map/pins.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;
import 'package:wain/theme/colors.dart';

import 'support.dart' show MapSeen, tapPlace;

Place _p(String slug) => kPlaces.firstWhere((p) => p.slug == slug);

/// Where a place's pin points: the tip of the drawing, or the middle of an
/// approximate one, as it is on screen — grown, when it is the chosen one.
Offset _points(WidgetTester t, Place p) {
  final drawn = t.getRect(
    find.byWidgetPredicate((w) => w is PinShape && w.place.slug == p.slug),
  );
  return drawn.topLeft +
      PinShape.pointOf(p, kPinPx) *
          (drawn.width / PinShape.boxOf(p, kPinPx).width);
}

/// Where the camera says a place is.
Offset _spot(WidgetTester t, MapController ctl, Place p) =>
    t.getTopLeft(find.byType(FlutterMap)) +
    ctl.camera.latLngToScreenOffset(LatLng(p.lat, p.lng));

/// A place among the ones nearest to it, as a search or its own page shows it.
List<Place> _among(Place p, int others) => [
  p,
  ...([
    for (final o in kPlaces)
      if (o.slug != p.slug) o,
  ]..sort((a, b) => _far(a, p).compareTo(_far(b, p)))).take(others),
];

double _far(Place a, Place b) {
  final dy = a.lat - b.lat, dx = (a.lng - b.lng) * 0.87;
  return dy * dy + dx * dx;
}

Widget _host(Widget map) => MaterialApp(
  home: Directionality(
    textDirection: TextDirection.rtl,
    child: Scaffold(
      body: Center(child: SizedBox(width: 360, child: map)),
    ),
  ),
);

void main() {
  // What fits on a map is measured in the type it is drawn in. The test font is
  // twice as wide, and the credit alone was two lines in it.
  setUpAll(() async {
    final type = FontLoader(kFontFamily);
    for (final weight in const ['Regular', 'SemiBold']) {
      type.addFont(rootBundle.load('assets/fonts/Rubik-$weight.ttf'));
    }
    await type.load();
  });
  setUp(() => debugTileUrl = '');

  testWidgets('a place answers on its pin and its name, and the ground beside '
      'it does not', (t) async {
    final taps = <String?>[];
    final towers = _p('kuwait-towers');
    await t.pumpWidget(
      _host(WainMap(places: [towers], onActive: taps.add, height: 300)),
    );
    await t.pump();
    final seen = MapSeen(t);
    final head = seen.middle('kuwait-towers');
    final tip = seen.at('kuwait-towers');
    // Over it, beside it, and under its name: once inside the pin's own box,
    // which was opaque and selected it from anywhere in it.
    for (final at in [
      head + const Offset(0, -50),
      head + const Offset(60, 0),
      tip + const Offset(0, 40),
    ]) {
      await t.tapAt(at);
      // flutter_map waits 250ms to tell a tap from a double tap.
      await t.pump(const Duration(milliseconds: 300));
      expect(taps.where((s) => s != null), isEmpty, reason: 'at $at: $taps');
    }
    for (final at in [
      head,
      tip - const Offset(0, 4),
      tip + const Offset(6, 11),
    ]) {
      taps.clear();
      await t.tapAt(at);
      await t.pump(const Duration(milliseconds: 300));
      expect(taps, ['kuwait-towers'], reason: 'at $at');
    }
  });

  // Every dot stood 56px south of its place from 1 October (the box's own
  // alignment with its sign turned round): 1.9km on a search of the city. And
  // the callout's box did not grow with the phone's text. The pin's own tip is
  // what stands on the place now, with one approximate place in the second set.
  for (final scale in const [1.0, 1.3, 2.0]) {
    testWidgets('text ×$scale: each pin points at its place, and the callout '
        'is whole and inside the map', (t) async {
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      for (final slugs in const [
        ['kuwait-towers'],
        ['kuwait-towers', 'souq-al-mubarakiya', 'marina-mall'],
      ]) {
        final places = [for (final s in slugs) _p(s)];
        // The northernmost is the one selected: its callout has the least room.
        final top = places.reduce((a, b) => a.lat > b.lat ? a : b);
        final ctl = MapController();
        await t.pumpWidget(const SizedBox());
        await t.pumpWidget(
          _host(
            WainMap(
              places: places,
              activeSlug: top.slug,
              controller: ctl,
              height: 300,
            ),
          ),
        );
        await t.pump();
        expect(t.takeException(), isNull, reason: '$slugs');
        final map = t.getRect(find.byType(FlutterMap));
        for (final p in places) {
          expect(
            (_points(t, p) - _spot(t, ctl, p)).distance,
            lessThan(0.5),
            reason: p.slug,
          );
        }
        final name = t.getRect(find.text(top.nameAr));
        expect(map.contains(name.topLeft), isTrue, reason: '$slugs: $name');
        expect(map.contains(name.bottomRight), isTrue, reason: '$slugs');
      }
    });
  }

  // «شاطئ المسيلة» was read through the four dots standing on it, and a name at
  // the side of the map was cut by its edge.
  for (final size in const [Size(358, 300), Size(320, 240), Size(720, 420)]) {
    testWidgets(
      '${size.width.toInt()}px: any place\'s callout is whole, on top '
      'of the other pins, and clear of the button',
      (t) async {
        final faults = <String>[];
        String? opened;
        for (final p in kPlaces) {
          await t.pumpWidget(const SizedBox());
          await t.pumpWidget(
            MaterialApp(
              home: Directionality(
                textDirection: TextDirection.rtl,
                child: Scaffold(
                  body: Center(
                    child: SizedBox(
                      width: size.width,
                      child: WainMap(
                        places: _among(p, 7),
                        activeSlug: p.slug,
                        onOpen: (o) => opened = o.slug,
                        height: size.height,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
          await t.pump();
          final map = t.getRect(find.byType(FlutterMap));
          final box = t.getRect(find.byKey(const ValueKey('map-callout')));
          if (!map.contains(box.topLeft) || !map.contains(box.bottomRight)) {
            faults.add('${p.slug}: cut by the map ($box in $map)');
          }
          final button = t.getRect(find.byKey(const ValueKey('map-move')));
          if (box.overlaps(button)) faults.add('${p.slug}: under the button');
          for (final at in [box.topLeft, box.center, box.bottomRight]) {
            opened = null;
            await t.tapAt(Offset.lerp(at, box.center, 0.2)!);
            await t.pump(const Duration(milliseconds: 300));
            if (opened != p.slug) faults.add('${p.slug}: covered at $at');
          }
        }
        expect(faults, isEmpty, reason: '${faults.length}');
      },
    );
  }

  // «٢٥» stood over the whole of Kuwait City, and no place said where it was
  // until the disc was opened. Every one is on the map now.
  testWidgets('all 52 are on the map, each where it is: a pin where there is '
      'room, and a dot where there is not', (t) async {
    final ctl = MapController();
    Future<void> map({String? active}) async {
      await t.pumpWidget(
        _host(
          WainMap(
            places: kPlaces,
            controller: ctl,
            activeSlug: active,
            height: 300,
          ),
        ),
      );
      await t.pump(const Duration(milliseconds: 300));
    }

    await map();
    final seen = MapSeen(t);
    expect(seen.pins, isNotEmpty);
    expect(seen.dots, isNotEmpty);
    for (final p in kPlaces) {
      final at = seen.pins.contains(p.slug)
          ? _points(t, p)
          : t.getCenter(find.byKey(ValueKey('map-dot-${p.slug}')));
      expect(
        (at - _spot(t, ctl, p)).distance,
        lessThan(0.5),
        reason: '${p.slug} is not where it is',
      );
    }
    // The first answer is a pin whoever stands beside it.
    expect(seen.pins, contains(kPlaces.first.slug));
    // And so is the place being looked at, which was a dot.
    final hidden = seen.dots.first;
    await map(active: hidden);
    expect(MapSeen(t).pins, contains(hidden));
  });

  testWidgets('three dots under one finger are not a choice: the map comes '
      'closer. One is', (t) async {
    final ctl = MapController();
    final chosen = <String?>[];
    await t.pumpWidget(
      _host(
        WainMap(
          places: kPlaces,
          controller: ctl,
          onActive: chosen.add,
          height: 300,
        ),
      ),
    );
    await t.pump();
    // The dots within a finger's reach of a dot, as markAt has it; none where a
    // pin or a name stands over it.
    int under(MapSeen seen, String slug) => markAt(
      seen.marks.spots,
      seen.marks.marks,
      seen.at(slug) - seen.corner,
    )!.crowd.length;
    var seen = MapSeen(t);
    // One dot, or one of two: the nearest is what was meant.
    final alone = seen.dots.firstWhere(
      (slug) => const [1, 2].contains(under(seen, slug)),
    );
    await t.tapAt(seen.at(alone));
    await t.pump(const Duration(milliseconds: 300));
    expect(chosen, [alone]);
    chosen.clear();

    final crowd = seen.dots.reduce(
      (a, b) => under(seen, a) >= under(seen, b) ? a : b,
    );
    final many = under(seen, crowd);
    expect(many, greaterThan(2));
    final before = ctl.camera.zoom;
    await t.tapAt(seen.at(crowd));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    // On its way there, and not in one jump.
    expect(ctl.camera.zoom, greaterThan(before));
    await t.pump(const Duration(milliseconds: 300));
    expect(ctl.camera.zoom, greaterThanOrEqualTo(before + 1));
    expect(chosen, isEmpty, reason: 'nothing was chosen for the visitor');
    seen = MapSeen(t);
    expect(
      seen.pins.contains(crowd) || under(seen, crowd) < many,
      isTrue,
      reason: '$many were under one finger and still are',
    );
    // And from there a visitor can get back out: the map is theirs to move.
    expect(find.text('ثبّت الخريطة'), findsOneWidget);
  });

  // The marks are one picture that a drag slides (wain_map.dart). Slid by the
  // wrong amount they would stand beside their places until the next zoom.
  testWidgets('a drag carries every place with the map, and changes none', (
    t,
  ) async {
    final ctl = MapController();
    await t.pumpWidget(
      _host(WainMap(places: kPlaces, controller: ctl, height: 500, live: true)),
    );
    await t.pump();
    final was = MapSeen(t);
    final centre = ctl.camera.center;
    final finger = await t.startGesture(
      t.getTopLeft(find.byType(FlutterMap)) + const Offset(40, 60),
    );
    for (var i = 0; i < 6; i++) {
      await finger.moveBy(const Offset(14, 9));
      await t.pump(const Duration(milliseconds: 16));
      if (i < 2) continue;
      expect(ctl.camera.center, isNot(centre), reason: 'the map moved');
      final now = MapSeen(t);
      for (final p in kPlaces) {
        expect(
          (now.at(p.slug) - _spot(t, ctl, p)).distance,
          lessThan(0.5),
          reason: '${p.slug}, mid-drag',
        );
      }
      expect(now.pins, was.pins);
      expect(now.named, was.named);
    }
    await finger.up();
    await t.pumpAndSettle();
  });

  // The strip that names OpenStreetMap lay on the name of whatever stood lowest,
  // and at large text it ran off a small phone.
  for (final (width, height, scale) in const [
    (366.0, 293.0, 1.0),
    (296.0, 237.0, 1.0),
    (296.0, 237.0, 1.3),
    (296.0, 237.0, 2.0),
  ]) {
    testWidgets('${width.toInt()}px, text ×$scale: on any place\'s own map its '
        'name is whole, and no name is under the credit', (t) async {
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      final faults = <String>[];
      for (final p in kPlaces) {
        await t.pumpWidget(const SizedBox());
        await t.pumpWidget(
          MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: Scaffold(
                body: Center(
                  child: SizedBox(
                    width: width,
                    child: WainMap(
                      places: _among(p, 4),
                      activeSlug: p.slug,
                      about: p.slug,
                      height: height,
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await t.pump(const Duration(milliseconds: 300));
        final map = t.getRect(find.byType(FlutterMap));
        final credit = t.getRect(find.textContaining('OpenStreetMap'));
        if (!map.contains(credit.topLeft) ||
            !map.contains(credit.bottomRight)) {
          faults.add('${p.slug}: the credit is cut ($credit in $map)');
        }
        for (final e in find.byType(PlaceName).evaluate()) {
          final name = e.widget as PlaceName;
          final box = t.getRect(find.byWidget(name));
          final whole = name.on ? box.inflate(3) : box;
          if (!map.contains(whole.topLeft) ||
              !map.contains(whole.bottomRight)) {
            faults.add('${p.slug}: «${name.name}» is cut ($whole in $map)');
          }
          if (whole.overlaps(credit)) {
            faults.add('${p.slug}: «${name.name}» is under the credit');
          }
        }
        // Its own is always there, whatever else had room.
        if (!MapSeen(t).named.contains(p.slug)) {
          faults.add('${p.slug}: not named');
        }
      }
      expect(faults, isEmpty, reason: '${faults.length}');
    });
  }

  // The chat's «وين بالضبط؟» map is 200 tall. The room kept for the button, the
  // name and the credit was more than that in large text, and a map with no room
  // left showed the whole Gulf.
  for (final scale in const [1.0, 1.15, 1.3, 2.0, 3.1]) {
    testWidgets('one place on a short map, text ×$scale: at street height, '
        'whole, and clear of the button', (t) async {
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      final faults = <String>[];
      for (final p in kPlaces) {
        final ctl = MapController();
        await t.pumpWidget(const SizedBox());
        await t.pumpWidget(
          _host(
            WainMap(
              places: [p],
              about: p.slug,
              activeSlug: p.slug,
              controller: ctl,
              height: 200,
            ),
          ),
        );
        await t.pump(const Duration(milliseconds: 300));
        if (ctl.camera.zoom != 14) faults.add('${p.slug}: ${ctl.camera.zoom}');
        final map = t.getRect(find.byType(FlutterMap));
        final pin = t.getRect(find.byType(PinShape));
        final name = t.getRect(find.byType(PlaceName)).inflate(3);
        if (!map.contains(pin.topLeft) || !map.contains(name.bottomRight)) {
          faults.add('${p.slug}: cut ($pin, $name in $map)');
        }
        if (pin.overlaps(t.getRect(find.byKey(const ValueKey('map-move'))))) {
          faults.add('${p.slug}: under the button');
        }
      }
      expect(faults, isEmpty, reason: '${faults.length}');
    });
  }

  testWidgets(
    'a place\'s own pin leads nowhere; the one beside it says what it '
    'is, and then opens',
    (t) async {
      final towers = _p('kuwait-towers');
      final near = _among(towers, 4);
      String? chosen = towers.slug;
      final opened = <String>[];
      await t.pumpWidget(
        StatefulBuilder(
          builder: (_, set) => _host(
            WainMap(
              places: near,
              activeSlug: chosen,
              about: towers.slug,
              onActive: (s) => set(() => chosen = s ?? towers.slug),
              onOpen: (p) => opened.add(p.slug),
              height: 300,
            ),
          ),
        ),
      );
      await t.pump(const Duration(milliseconds: 300));
      expect(find.byKey(const ValueKey('map-callout')), findsNothing);
      await tapPlace(t, towers.slug);
      await t.pump(const Duration(milliseconds: 300));
      expect(opened, isEmpty);
      final beside = MapSeen(t).pins.firstWhere((s) => s != towers.slug);
      await tapPlace(t, beside);
      await t.pump(const Duration(milliseconds: 300));
      expect(chosen, beside);
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('map-callout')),
          matching: find.text(_p(beside).nameAr),
        ),
        findsOneWidget,
      );
      await tapPlace(t, beside);
      await t.pump(const Duration(milliseconds: 300));
      expect(opened, [beside]);
    },
  );

  // The marks are a picture and the hands over them are one: a screen reader is
  // given each pin by name instead.
  testWidgets('a screen reader can choose a place on a map in a page', (
    t,
  ) async {
    final handle = t.ensureSemantics();
    final chosen = <String?>[];
    await t.pumpWidget(
      _host(
        WainMap(
          places: _among(_p('kuwait-towers'), 4),
          activeSlug: 'kuwait-towers',
          about: 'kuwait-towers',
          onActive: chosen.add,
          height: 300,
        ),
      ),
    );
    await t.pump(const Duration(milliseconds: 300));
    final beside = MapSeen(t).pins.firstWhere((s) => s != 'kuwait-towers');
    final node = t.getSemantics(find.byKey(ValueKey('map-pin-$beside')));
    expect(
      node,
      isSemantics(label: _p(beside).nameAr, isButton: true, hasTapAction: true),
    );
    t.semantics.tap(find.semantics.byLabel(_p(beside).nameAr));
    await t.pump();
    expect(chosen, [beside]);
    // The page's own place is said, and is no button.
    expect(
      t.getSemantics(find.byKey(const ValueKey('map-pin-kuwait-towers'))),
      isSemantics(
        label: '${_p('kuwait-towers').nameAr} هني',
        isButton: false,
        hasTapAction: false,
      ),
    );
    handle.dispose();
  });

  testWidgets('the place chosen on a map in a page stands on a ring of sun: '
      'round its point, or round the head of one that is only an area', (
    t,
  ) async {
    for (final p in [
      _p('kuwait-towers'),
      kPlaces.firstWhere((p) => p.coordsUnverified),
    ]) {
      await t.pumpWidget(const SizedBox());
      await t.pumpWidget(
        _host(
          WainMap(
            places: _among(p, 2),
            activeSlug: p.slug,
            onActive: (_) {},
            height: 300,
          ),
        ),
      );
      await t.pumpAndSettle();
      final ring = find.byKey(const ValueKey('map-ring'));
      expect(ring, findsOneWidget, reason: p.slug);
      final at = t.getRect(ring);
      expect((at.center - _points(t, p)).distance, lessThan(1), reason: p.slug);
      final head = t.getSize(
        find.byWidgetPredicate((w) => w is PinShape && w.place.slug == p.slug),
      );
      expect(
        at.width,
        p.coordsUnverified ? greaterThan(head.width + 8) : lessThan(head.width),
        reason: p.slug,
      );
      final sun = t
          .widgetList<DecoratedBox>(
            find.descendant(of: ring, matching: find.byType(DecoratedBox)),
          )
          .map((b) => (b.decoration as BoxDecoration).border?.top.color);
      expect(sun, contains(WainColors.sun300));
    }
  });

  testWidgets('a new set of results is framed, not left where the last was', (
    t,
  ) async {
    final ctl = MapController();
    // The old town, then the far south: a camera left on the first set would
    // show none of the second.
    final first = [_p('souq-al-mubarakiya'), _p('kuwait-towers')];
    final second = [_p('khiran'), _p('al-shaab-beach')];
    Widget map(List<Place> ps) => _host(
      WainMap(
        key: const ValueKey('search-map'),
        places: ps,
        controller: ctl,
        height: 300,
      ),
    );
    await t.pumpWidget(map(first));
    await t.pump();
    final before = ctl.camera.center;
    await t.pumpWidget(map(second));
    await t.pump();
    await t.pump();
    final bounds = ctl.camera.visibleBounds;
    for (final p in second) {
      expect(
        bounds.contains(LatLng(p.lat, p.lng)),
        isTrue,
        reason:
            '${p.slug} in view (center was $before, now ${ctl.camera.center})',
      );
    }
  });
}
