// The search map (map/wain_map.dart): where a pin can be tapped, and that a
// new set of results is framed. No tile is requested — debugTileUrl is ''.
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/places.g.dart';
import 'package:latlong2/latlong.dart';
import 'package:wain/map/wain_map.dart';

Place _p(String slug) => kPlaces.firstWhere((p) => p.slug == slug);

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
  setUp(() => debugTileUrl = '');

  testWidgets('only the pin answers a tap, not the empty box around it', (
    t,
  ) async {
    final taps = <String?>[];
    final towers = _p('kuwait-towers');
    await t.pumpWidget(
      _host(WainMap(places: [towers], onActive: taps.add, height: 300)),
    );
    await t.pump();
    final dot = t.getCenter(
      find.byKey(const ValueKey('map-pin-kuwait-towers')),
    );
    // 50px above the dot: inside the 160×96 marker box, which used to be
    // opaque and selected the pin from anywhere in it.
    await t.tapAt(dot - const Offset(0, 50));
    // flutter_map waits 250ms to tell a tap from a double tap.
    await t.pump(const Duration(milliseconds: 300));
    expect(taps.where((s) => s != null), isEmpty, reason: 'empty box: $taps');
    await t.tapAt(dot);
    await t.pump(const Duration(milliseconds: 300));
    expect(taps.last, 'kuwait-towers');
  });

  // Every dot stood 56px south of its place from 1 October (the box's own
  // alignment with its sign turned round): 1.9km on a search of the city. And
  // the callout's box did not grow with the phone's text.
  for (final scale in const [1.0, 1.3, 2.0]) {
    testWidgets('text ×$scale: each dot is on its place, and the callout is '
        'whole and inside the map', (t) async {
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
          final spot =
              map.topLeft +
              ctl.camera.latLngToScreenOffset(LatLng(p.lat, p.lng));
          final dot = t.getCenter(find.byKey(ValueKey('map-pin-${p.slug}')));
          expect((dot - spot).distance, lessThan(0.5), reason: p.slug);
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
          // As a search would show it: itself among the places nearest to it.
          final near = [
            for (final o in kPlaces)
              if (o.slug != p.slug) o,
          ]..sort((a, b) => _far(a, p).compareTo(_far(b, p)));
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
                        places: [p, ...near.take(7)],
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
