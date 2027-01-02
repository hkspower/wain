// The app's layout as the owner chose it: places high in Explore (22 December),
// and since 23 December the search box over the home's picture and one row with
// the way back and the logo on every page that is opened. In real type — the
// test font's square glyphs measure rows longer.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart';
import 'package:wain/theme/colors.dart';
import 'package:wain/widgets/art.dart';
import 'package:wain/widgets/category_chip.dart';
import 'package:wain/widgets/place_card.dart';
import 'package:wain/widgets/place_header.dart';
import 'package:wain/widgets/svg.dart';

import 'app_smoke_test.dart' show pumpAt;

const _top = 47.0;

/// The clock's and battery's own look under the point where they are drawn.
SystemUiOverlayStyle? _chrome(WidgetTester t) => t
    .binding
    .renderViews
    .first
    .debugLayer!
    .find<SystemUiOverlayStyle>(const Offset(390, 40));

void main() {
  setUpAll(() async {
    final loader = FontLoader(kFontFamily);
    for (final w in const ['Regular', 'SemiBold', 'Bold']) {
      loader.addFont(rootBundle.load('assets/fonts/Rubik-$w.ttf'));
    }
    await loader.load();
  });
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  Future<void> open(WidgetTester t, String at) async {
    t.view.padding = const FakeViewPadding(top: _top * 2, bottom: 34 * 2);
    await pumpAt(t, at);
    await t.pump(const Duration(milliseconds: 400));
  }

  testWidgets('Explore: one row of categories, and a place by a third of the '
      'screen', (t) async {
    await open(t, '/explore');
    final chips = find.byType(CategoryChip);
    expect(chips, findsNWidgets(9));
    final rows = {
      for (final e in chips.evaluate())
        t.getCenter(find.byWidget(e.widget)).dy.round(),
    };
    expect(rows, hasLength(1));
    expect(t.getTopLeft(find.byType(PlaceCard).first).dy, lessThan(844 * 0.36));
  });

  testWidgets('Explore: a category that arrives chosen is in view', (t) async {
    await open(t, '/explore?category=family');
    await t.pump(const Duration(milliseconds: 400));
    final chosen = find.byWidgetPredicate((w) => w is CategoryChip && w.active);
    final box = t.getRect(chosen);
    expect(box.left, greaterThanOrEqualTo(0));
    expect(box.right, lessThanOrEqualTo(390));
    // The page itself did not move to show it.
    expect(t.getTopLeft(find.text('أماكن الكويت')).dy, greaterThan(_top));
    expect(t.takeException(), isNull);
  });

  // The picture reached the top edge for a day (22 December). The search box
  // stands over it since the four tabs, and stays there as the page scrolls.
  testWidgets('Home: the search box under the clock, the picture under it, and '
      'the box stays as the page goes', (t) async {
    await open(t, '/');
    final box = find.byKey(const ValueKey('home-search'));
    final picture = find.byWidgetPredicate(
      (w) => w is Image && w.fit == BoxFit.fill,
    );
    final at = t.getRect(box);
    expect(at.top, greaterThan(_top));
    expect(at.height, greaterThanOrEqualTo(48));
    expect(t.getTopLeft(picture).dy, greaterThanOrEqualTo(at.bottom));
    // The sun is what the page is for: on the first screen, whole.
    expect(
      t.getRect(find.byKey(const ValueKey('home-sun'))).bottom,
      lessThan(844 - 34 - 64),
    );
    await t.drag(find.byType(ListView).first, const Offset(0, -300));
    await t.pump(const Duration(milliseconds: 300));
    expect(t.getRect(box), at);
    await t.tap(box);
    await t.pump(const Duration(milliseconds: 500));
    await t.pump(const Duration(milliseconds: 500));
    // It opens the search with the box ready to type in.
    final field = find.byKey(const ValueKey('search-input'));
    expect(field, findsOneWidget);
    expect(
      t.widget<TextField>(field).focusNode?.hasFocus ??
          t.testTextInput.isVisible,
      isTrue,
    );
    await t.pumpWidget(const SizedBox());
  });

  // A tablet's screen is wide and its cards may not be: سالم's are 168 there too,
  // and the category's name left «مدينة الكويت» three letters of the row.
  testWidgets('on a tablet a card names its category only where its area is '
      'read whole beside it', (t) async {
    t.view.physicalSize = const Size(800, 1280) * 2;
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    for (final (width, named) in const [(164.0, false), (250.0, true)]) {
      for (final place in kPlaces) {
        await t.pumpWidget(
          MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: Builder(
                builder: (context) => Center(
                  child: SizedBox(
                    width: width,
                    height: placeCardExtent(context),
                    child: PlaceCard(place: place),
                  ),
                ),
              ),
            ),
          ),
        );
        final what = '${place.slug} at $width';
        expect(t.takeException(), isNull, reason: what);
        final area = find.text(place.areaAr, findRichText: true).last;
        expect(
          t.renderObject<RenderParagraph>(area).didExceedMaxLines,
          isFalse,
          reason: what,
        );
        expect(
          find.text(getCategory(place.category)!.ar),
          named ? findsOneWidget : findsNothing,
          reason: what,
        );
      }
    }
  });

  testWidgets('Explore and Search still start under the clock', (t) async {
    await open(t, '/explore');
    expect(t.getTopLeft(find.text('أماكن الكويت')).dy, greaterThan(_top));
    await t.pumpWidget(const SizedBox());
    await open(t, '/search');
    expect(t.getTopLeft(find.text('دوّر بدليل وين')).dy, greaterThan(_top));
  });

  // No screen is dark any more, so none has to be drawn up to the edge.
  testWidgets('شوق and سالم start under the clock, on the page\'s cream', (
    t,
  ) async {
    for (final (at, first) in [
      ('/callcenter', find.byKey(const ValueKey('find-call'))),
      ('/salem', find.byKey(const ValueKey('back-fab'))),
    ]) {
      await open(t, at);
      expect(t.getTopLeft(first).dy, greaterThan(_top), reason: at);
      expect(_chrome(t)!.statusBarIconBrightness, Brightness.dark, reason: at);
      await t.pumpWidget(const SizedBox());
    }
  });

  testWidgets('every place stands on the one pale sun, in its own colours (no '
      'colour per category)', (t) async {
    await open(t, '/explore');
    final marks = find.byType(PlaceMark);
    // The rest of the first screen's cards carry a landmark's picture.
    expect(marks.evaluate().length, greaterThan(3));
    final tiles = {
      for (final c in t.widgetList<Container>(
        find.descendant(of: marks, matching: find.byType(Container)),
      ))
        c.color,
    };
    final tints = {
      for (final m in t.widgetList<WainSvg>(
        find.descendant(of: marks, matching: find.byType(WainSvg)),
      ))
        m.color,
    };
    expect(tiles, {WainColors.sun100});
    // Black lines on every one; the sun and the sea are in the drawing itself
    // (place_header_test reads them there).
    expect(tints, {WainColors.ink900});
  });

  // On the place's picture for a day (22 December). In a row of its own with
  // the logo since the look he picked after it, on every page that is opened.
  testWidgets('a page that is opened: back at the start, the logo at the end, '
      'and both stay as it scrolls', (t) async {
    for (final at in ['/places/kuwait-towers', '/explore', '/about']) {
      await open(t, at);
      final top = t.getRect(find.byKey(const ValueKey('page-top')));
      final back = t.getRect(find.byKey(const ValueKey('back-fab')));
      final logo = t.getRect(find.byKey(const ValueKey('home-logo')));
      expect(top.top, _top, reason: at);
      expect(top.contains(back.topLeft), isTrue, reason: at);
      expect(top.contains(back.bottomRight), isTrue, reason: at);
      expect(back.right, greaterThan(390 - 16), reason: at);
      expect(logo.left, lessThan(16), reason: at);
      expect(logo.center.dy, closeTo(back.center.dy, 1), reason: at);
      final page = find
          .byType(Scrollable)
          .evaluate()
          .firstWhere(
            (e) =>
                axisDirectionToAxis((e.widget as Scrollable).axisDirection) ==
                Axis.vertical,
          );
      await t.drag(find.byWidget(page.widget), const Offset(0, -200));
      await t.pump(const Duration(milliseconds: 300));
      expect(
        t.getRect(find.byKey(const ValueKey('back-fab'))),
        back,
        reason: at,
      );
      await t.pumpWidget(const SizedBox());
    }
    // Clear of the place's own box, name and drawing.
    await open(t, '/places/kuwait-towers');
    expect(
      t.getRect(find.byType(PlaceHeader)).top,
      greaterThanOrEqualTo(
        t.getRect(find.byKey(const ValueKey('back-fab'))).bottom,
      ),
    );
    await t.tap(find.byKey(const ValueKey('home-logo')));
    await t.pump(const Duration(milliseconds: 500));
    await t.pump(const Duration(milliseconds: 500));
    expect(find.byKey(const ValueKey('home-sun')), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}
