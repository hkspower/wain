// The box at the top of a place's page (22 December, the owner's pick): its own
// drawing beside its name, the facts in words, directions and share. And the
// faults found on the same page: a hole in «أماكن مشابهة», and an area cut
// short beside a distance. In real type, as the other layout tests.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart';
import 'package:wain/widgets/art.dart';
import 'package:wain/widgets/place_card.dart';
import 'package:wain/widgets/place_header.dart';
import 'package:wain/widgets/svg.dart';

import 'app_smoke_test.dart' show pumpAt;

/// The longest names, the most chips, and a drawing that stands in the sea.
const _hard = [
  'abdullah-al-salem-cultural-centre',
  'kuwait-fairground',
  'souq-al-mubarakiya',
  'marina-crescent',
];

/// Headings and buttons that hold other stops. Flutter joins text with no stop
/// of its own to whatever is around it, so «أبرز ما فيه» made a heading of the
/// whole page, and «حرّك الخريطة» one switch of it.
List<String> _swallowers() {
  final found = <String>[];
  void walk(SemanticsNode node, List<(String, List<String>)> over) {
    final data = node.getSemanticsData();
    final flags = data.flagsCollection;
    for (final (label, inside) in over) {
      if (data.label.isNotEmpty && data.label != label) inside.add(data.label);
    }
    final mine = (data.label, <String>[]);
    final counts = data.label.isNotEmpty && (flags.isHeader || flags.isButton);
    node.visitChildren((child) {
      walk(child, [...over, if (counts) mine]);
      return true;
    });
    if (mine.$2.isNotEmpty) {
      found.add('«${mine.$1}» holds ${mine.$2.length} other stops');
    }
  }

  walk(
    RendererBinding
        .instance
        .renderViews
        .first
        .owner!
        .semanticsOwner!
        .rootSemanticsNode!,
    const [],
  );
  return found;
}

void main() {
  setUpAll(() async {
    final loader = FontLoader(kFontFamily);
    for (final w in const ['Regular', 'SemiBold', 'Bold']) {
      loader.addFont(rootBundle.load('assets/fonts/IBMPlexSansArabic-$w.ttf'));
    }
    await loader.load();
  });
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  Finder inHeader(Finder f) =>
      find.descendant(of: find.byType(PlaceHeader), matching: f);

  for (final size in const [
    Size(320, 640),
    Size(390, 844),
    Size(800, 1280),
    Size(1280, 800),
  ]) {
    for (final scale in const [1.0, 1.3, 2.0]) {
      testWidgets('${size.width.toInt()}px, text ×$scale: the drawing is whole '
          'and nothing lies on it', (t) async {
        t.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
        for (final slug in _hard) {
          await t.pumpWidget(const SizedBox());
          await pumpAt(t, '/places/$slug', size: size);
          final place = getPlace(slug)!;
          final box = t.getRect(find.byType(PlaceHeader));
          final drawing = t.getRect(find.byType(PlaceDrawing));
          expect(drawing.height, greaterThanOrEqualTo(112), reason: slug);
          expect(box.contains(drawing.topLeft), isTrue, reason: slug);
          expect(box.contains(drawing.bottomRight), isTrue, reason: slug);
          final back = t.getRect(find.byKey(const ValueKey('back-fab')));
          expect(back.overlaps(drawing), isFalse, reason: slug);
          for (final f in [
            inHeader(find.text(place.nameAr)),
            inHeader(find.text(place.name)),
            inHeader(find.text(place.areaAr)),
            find.byKey(const ValueKey('directions')),
            find.byKey(const ValueKey('header-share')),
          ]) {
            final r = t.getRect(f);
            expect(r.overlaps(drawing), isFalse, reason: '$slug $f');
            expect(r.overlaps(back), isFalse, reason: '$slug $f, back');
            expect(box.contains(r.topLeft), isTrue, reason: '$slug $f');
            expect(box.contains(r.bottomRight), isTrue, reason: '$slug $f');
          }
          // At 2× the narrowest cards under it overflow their area row, with
          // or without this box: landmark_picture_test has the measurement.
          final e = t.takeException();
          if (e != null) {
            expect(scale, 2.0, reason: '$slug: $e');
            expect('$e', contains('RenderFlex overflowed'));
          }
        }
      });
    }
  }

  testWidgets('every one of the 52 opens on its own drawing, not another\'s', (
    t,
  ) async {
    await t.pumpWidget(
      MaterialApp(
        home: SingleChildScrollView(
          child: Column(
            children: [
              for (final p in kPlaces)
                Directionality(
                  textDirection: TextDirection.rtl,
                  child: PlaceHeader(
                    key: ValueKey(p.slug),
                    place: p,
                    onShare: () {},
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    for (final p in kPlaces) {
      final svg = t.widget<WainSvg>(
        find.descendant(
          of: find.descendant(
            of: find.byKey(ValueKey(p.slug)),
            matching: find.byType(PlaceDrawing),
          ),
          matching: find.byType(WainSvg),
        ),
      );
      expect(svg.asset, 'assets/art/drawing/${p.slug}.svg');
      expect(svg.color, Colors.white);
    }
  });

  testWidgets('its facts are in words, and the two buttons are a pair', (
    t,
  ) async {
    await pumpAt(t, '/places/souq-al-mubarakiya');
    for (final fact in ['تسوّق', 'اقتصادي', 'داخلي وبرا', 'فيه شيشة']) {
      expect(inHeader(find.text(fact)), findsOneWidget, reason: fact);
    }
    // Read out in one go, each saying what it is, and not joined to the rest of
    // the page's text.
    expect(
      find.bySemanticsLabel(
        RegExp(
          r'^[^ء-ي]*التقييم ٤٫٨ من ٥[^ء-ي]+تسوّق[^ء-ي]+مستوى الأسعار: اقتصادي'
          r'[^ء-ي]+داخلي وبرا[^ء-ي]+فيه شيشة[^ء-ي]*$',
        ),
      ),
      findsOneWidget,
    );
    final go = t.getRect(find.byKey(const ValueKey('directions')));
    final send = t.getRect(find.byKey(const ValueKey('header-share')));
    expect(go.top, send.top);
    expect(go.size, send.size);
    expect(go.height, closeTo(48, 0.01));
    // Said once: the facts under the header are the two it does not carry.
    expect(find.text('أحسن وقت'), findsOneWidget);
    expect(find.text('الموسم'), findsOneWidget);
    expect(find.text('مستوى الأسعار'), findsNothing);
  });

  testWidgets('a screen reader meets the page in stops, not as one text', (
    t,
  ) async {
    await pumpAt(t, '/places/souq-al-mubarakiya');
    final place = getPlace('souq-al-mubarakiya')!;
    final heading = t.getSemantics(
      find.descendant(
        of: find.byType(PlaceHeader),
        matching: find.text(place.nameAr),
      ),
    );
    expect(heading.flagsCollection.isHeader, isTrue);
    expect(heading.label, contains(place.areaAr));
    expect(heading.label, isNot(contains('اقتصادي')));
    // An exact label is a stop with nothing joined to it.
    for (final alone in [place.descriptionAr, 'أبرز ما فيه', 'الطريق']) {
      expect(find.bySemanticsLabel(alone), findsOneWidget, reason: alone);
    }
    expect(_swallowers(), isEmpty);
    await t.scrollUntilVisible(
      find.byKey(const ValueKey('map-move')),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await t.pump();
    expect(find.bySemanticsLabel('حرّك الخريطة'), findsOneWidget);
    expect(_swallowers(), isEmpty);
  });

  testWidgets('«رسّلها للربع» brings the share panel up', (t) async {
    await pumpAt(t, '/places/souq-al-mubarakiya');
    await t.tap(find.byKey(const ValueKey('header-share')));
    await t.pump();
    await t.pump(const Duration(milliseconds: 400));
    await t.pump(const Duration(milliseconds: 100));
    // The panel's own title, now in the upper part of the screen.
    final title = find.text('رسّلها للربع').last;
    expect(t.getRect(title).top, inInclusiveRange(0, 844 * 0.4));
  });

  for (final width in const [320.0, 390.0, 800.0]) {
    testWidgets(
      '${width.toInt()}px: «أماكن مشابهة» leaves no hole, and no area '
      'is cut short',
      (t) async {
        // The longest area there is, on places a distance apart.
        await pumpAt(t, '/places/al-fanar-mall', size: Size(width, 900));
        await t.scrollUntilVisible(
          find.byType(PlaceCard).first,
          300,
          scrollable: find.byType(Scrollable).first,
        );
        await t.pump();
        final cards = find.byType(PlaceCard);
        expect(cards, findsNWidgets(4));
        final rows = <double, int>{};
        for (var i = 0; i < 4; i++) {
          rows.update(
            t.getRect(cards.at(i)).top,
            (n) => n + 1,
            ifAbsent: () => 1,
          );
        }
        expect(rows.values.toSet(), {width >= 760 ? 4 : 2});
        for (var i = 0; i < 4; i++) {
          final place = t.widget<PlaceCard>(cards.at(i)).place;
          final line = t.renderObject<RenderParagraph>(
            find.descendant(
              of: cards.at(i),
              matching: find.textContaining(place.areaAr, findRichText: true),
            ),
          );
          final said = line.text.toPlainText();
          expect(said, startsWith('${place.areaAr} '), reason: 'a distance');
          expect(line.didExceedMaxLines, isFalse, reason: said);
        }
      },
    );
  }
}
