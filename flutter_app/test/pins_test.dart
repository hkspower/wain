// What stands on the map (map/pins.dart): the logo's red pin with the place's
// drawing in its eye, whose tip is the place; the round head over a place that is
// only an area; the dot of a place with no room for a pin; and the names. And
// the quieter street picture under them. Read off the painted pixels: the app's
// dots once stood 56px from their places, and nothing that asked a widget where
// it was could have said so.
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/categories.g.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/map/map_marks.dart';
import 'package:wain/map/pins.dart';
import 'package:wain/map/wain_map.dart' show kMapTone;
import 'package:wain/theme/app_theme.dart' show kFontFamily;
import 'package:wain/theme/colors.dart';

Place _p(String slug) => kPlaces.firstWhere((p) => p.slug == slug);

const _ratio = 8.0;
const _room = 100.0;

Widget _square(GlobalKey key, Widget w) => Directionality(
  textDirection: TextDirection.rtl,
  child: Center(
    child: RepaintBoundary(
      key: key,
      child: ColoredBox(
        color: Colors.white,
        child: SizedBox.square(
          dimension: _room,
          child: Center(child: w),
        ),
      ),
    ),
  ),
);

Future<ui.Image> _shot(GlobalKey key) =>
    (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(
      pixelRatio: _ratio,
    );

/// [w] as it is painted, in the middle of a white [_room] square: which of its
/// pixels are [ink], in logical pixels from the square's corner.
Future<List<Offset>> _painted(WidgetTester t, Widget w, Color ink) async {
  final key = GlobalKey();
  await t.pumpWidget(_square(key, w));
  // The drawing is read from a file, in real time.
  for (var i = 0; i < 40; i++) {
    await t.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 25)),
    );
    await t.pump();
    final hits = (await t.runAsync(() async {
      final image = await _shot(key);
      final data = (await image.toByteData(
        format: ui.ImageByteFormat.rawRgba,
      ))!;
      bool near(int at, double v) => (data.getUint8(at) - v * 255).abs() < 12;
      return [
        for (var y = 0; y < image.height; y++)
          for (var x = 0; x < image.width; x++)
            if (near((y * image.width + x) * 4, ink.r) &&
                near((y * image.width + x) * 4 + 1, ink.g) &&
                near((y * image.width + x) * 4 + 2, ink.b))
              Offset(x + 0.5, y + 0.5) / _ratio,
      ];
    }))!;
    if (hits.isNotEmpty) return hits;
  }
  fail('nothing painted in $ink');
}

Rect _round(List<Offset> at) => at.fold(
  Rect.fromCircle(center: at.first, radius: 0),
  (r, p) => r.expandToInclude(Rect.fromCircle(center: p, radius: 0)),
);

void main() {
  // The names are measured, so they need the type they are drawn in.
  setUpAll(() async {
    final type = FontLoader(kFontFamily)
      ..addFont(rootBundle.load('assets/fonts/Rubik-SemiBold.ttf'));
    await type.load();
  });
  setUp(() {
    // Reading pixels needs real time, in which the network watcher's missing
    // plugin would answer with an error.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockStreamHandler(
          const EventChannel('dev.fluttercommunity.plus/connectivity_status'),
          MockStreamHandler.inline(onListen: (_, _) {}),
        );
  });

  final surveyed = _p('kuwait-towers');
  final area = kPlaces.firstWhere((p) => p.coordsUnverified);

  for (final size in const [24.0, kPinPx, 44.0]) {
    testWidgets(
      'a pin $size across: its lowest red point is where the app says '
      'the place is',
      (t) async {
        final red = await _painted(
          t,
          PinShape(place: surveyed, size: size),
          WainColors.coral600,
        );
        final box = PinShape.boxOf(surveyed, size);
        final corner = Offset(_room - box.width, _room - box.height) / 2;
        final says = corner + PinShape.pointOf(surveyed, size);
        final low = red.reduce((a, b) => b.dy > a.dy ? b : a);
        expect((low - says).distance, lessThan(0.8), reason: '$low, not $says');
        // And it is down and to the left of its head, as the logo's is.
        final head = PinShape.headIn(surveyed, size).shift(corner);
        expect(says.dy, greaterThan(head.bottom));
        expect(says.dx, lessThan(head.center.dx));
        for (final at in red) {
          expect(at.dy <= head.bottom || at.dx < head.right, isTrue);
        }
      },
    );
  }

  testWidgets(
    'a place that is only an area has no tip: a round head, over it',
    (t) async {
      final red = await _painted(t, PinShape(place: area), WainColors.coral600);
      final says =
          const Offset(_room - kPinPx, _room - kPinPx) / 2 +
          PinShape.pointOf(area, kPinPx);
      final box = _round(red);
      expect((box.center - says).distance, lessThan(0.3));
      expect(box.width, closeTo(box.height, 0.3));
      expect(box.width, lessThan(kPinPx));
    },
  );

  testWidgets('every category\'s pin is the one red', (t) async {
    for (final c in kCategories) {
      final p = kPlaces.firstWhere(
        (p) => p.category == c.id && !p.coordsUnverified,
      );
      final red = await _painted(t, PinShape(place: p), WainColors.coral600);
      // The tail, which no drawing covers.
      final box = PinShape.boxOf(p, kPinPx);
      final tail =
          Offset(_room - box.width, _room - box.height) / 2 +
          PinShape.pointOf(p, kPinPx) +
          const Offset(1.5, -6);
      expect(red.any((at) => (at - tail).distance < 0.5), isTrue, reason: c.id);
    }
  });

  // The place being pointed at is a bigger pin. Grown about its middle, its tip
  // would leave the place it names.
  testWidgets('a pin grows from its tip, and an area\'s from its middle', (
    t,
  ) async {
    // The tip near the foot of the picture, the area in the middle of it.
    Offset at(Place p) =>
        p.coordsUnverified ? const Offset(50, 50) : const Offset(45, 82);
    Future<Rect> red(Place p, {required bool on}) async => _round(
      await _painted(
        t,
        SizedBox.square(
          dimension: _room,
          child: MapMarks(
            key: ValueKey('${p.slug} $on'),
            places: [p],
            spots: [Spot(at(p), approx: p.coordsUnverified)],
            marks: const [Mark(pin: true, name: false)],
            active: on ? 0 : -1,
          ),
        ),
        WainColors.coral600,
      ),
    );
    for (final on in const [false, true]) {
      expect((await red(surveyed, on: on)).bottom, closeTo(at(surveyed).dy, 1));
      expect(
        ((await red(area, on: on)).center - at(area)).distance,
        lessThan(0.4),
      );
    }
    final small = await red(surveyed, on: false);
    final big = await red(surveyed, on: true);
    expect(big.height / small.height, closeTo(kPinGrown, 0.03));
  });

  testWidgets('a dot is red in a white ring, on the place', (t) async {
    const middle = Offset(_room / 2, _room / 2);
    final red = _round(
      await _painted(
        t,
        const ColoredBox(
          color: WainColors.sea400,
          child: SizedBox.square(
            dimension: 40,
            child: Center(child: PlaceDot()),
          ),
        ),
        WainColors.coral600,
      ),
    );
    expect((red.center - middle).distance, lessThan(0.1));
    expect(red.width, closeTo(kDotPx - 4, 0.3));
    expect(red.height, closeTo(kDotPx - 4, 0.3));
  });

  group('names', () {
    // A name is drawn in the room layMarks was told it takes: a wrong size is a
    // cut name, or one lying on the pin beside it.
    test('every place\'s is measured whole, in two lines at the most', () {
      for (final scale in const [1.0, 1.3, kNameMaxScale]) {
        for (final p in kPlaces) {
          final size = nameSize(p.nameAr, scale);
          final text = TextPainter(
            text: TextSpan(
              text: p.nameAr,
              style: TextStyle(
                fontFamily: kFontFamily,
                fontSize: 11 * scale,
                height: 13 / 11,
                fontWeight: FontWeight.w600,
              ),
            ),
            textDirection: TextDirection.rtl,
          )..layout(maxWidth: size.width);
          final lines = text.computeLineMetrics().length;
          expect(lines, lessThanOrEqualTo(2), reason: '${p.slug} ×$scale');
          expect(
            size.height,
            closeTo(13 * scale * lines, 1),
            reason: '${p.slug} ×$scale',
          );
          text.dispose();
        }
      }
    });

    testWidgets('one is ink in a white halo; the one pointed at is white on '
        'black', (t) async {
      final p = kPlaces.firstWhere((p) => nameSize(p.nameAr).height > 20);
      final size = nameSize(p.nameAr);
      Widget name({required bool on}) => ColoredBox(
        color: WainColors.sea400,
        child: SizedBox.square(
          dimension: _room,
          child: Center(
            child: SizedBox.fromSize(
              size: size,
              child: PlaceName(p.nameAr, on: on),
            ),
          ),
        ),
      );
      final room = const Offset(_room, _room) / 2 - size.center(Offset.zero);
      final box = room & size;
      // Every letter is in the width the marks were laid out with. A line is 13
      // tall and the feet of some letters go past it, by less than the 3 the
      // black box has over and under the words.
      final ink = _round(await _painted(t, name(on: false), WainColors.ink900));
      expect(ink.left, greaterThan(box.left - 0.5));
      expect(ink.right, lessThan(box.right + 0.5));
      expect(ink.top, greaterThan(box.top - 3));
      expect(ink.bottom, lessThan(box.bottom + 3));
      expect(ink.width, greaterThan(size.width * 0.8));
      final halo = _round(await _painted(t, name(on: false), Colors.white));
      expect(halo.left, lessThan(ink.left - 0.5));
      expect(halo.right, greaterThan(ink.right + 0.5));
      // Black reaches past the letters on every side.
      final black = _round(
        await _painted(t, name(on: true), WainColors.ink900),
      );
      expect(black.width, closeTo(size.width + 14, 0.5));
      expect(black.height, closeTo(size.height + 6, 0.5));
      expect(await _painted(t, name(on: true), Colors.white), isNotEmpty);
    });
  });

  // What a browser paints for `.map-tone` (saturate .55, contrast .94,
  // brightness 1.05), over OpenStreetMap's own colours for a motorway, a trunk
  // road, the sea, the ground, a park, and the ends of the scale. Recorded from
  // Chromium on 23 December.
  testWidgets('the street picture is the site\'s, a step quieter than '
      'OpenStreetMap draws it', (t) async {
    const said = {
      0xffe892a2: 0xffcfa1a9,
      0xfff9b29c: 0xffe4beb2,
      0xffaad3df: 0xffbfd5db,
      0xfff2efe9: 0xfff6f4f1,
      0xffc8facc: 0xffddf9e0,
      0xffd9d0c9: 0xffdbd6d2,
      0xff808080: 0xff868686,
      0xffffffff: 0xffffffff,
      0xff000000: 0xff080808,
    };
    for (final MapEntry(key: from, value: to) in said.entries) {
      final key = GlobalKey();
      await t.pumpWidget(
        _square(
          key,
          ColorFiltered(
            colorFilter: kMapTone,
            child: ColoredBox(
              color: Color(from),
              child: const SizedBox.square(dimension: _room),
            ),
          ),
        ),
      );
      final got = (await t.runAsync(() async {
        final data = (await (await _shot(key))
            .toByteData(format: ui.ImageByteFormat.rawRgba))!;
        return [for (var i = 0; i < 3; i++) data.getUint8(4 * 1000 + i)];
      }))!;
      final want = [(to >> 16) & 0xff, (to >> 8) & 0xff, to & 0xff];
      for (var i = 0; i < 3; i++) {
        expect(
          got[i],
          closeTo(want[i], 1),
          reason: '${from.toRadixString(16)}: $got, not $want',
        );
      }
    }
  });
}
