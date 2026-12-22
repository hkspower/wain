// The app's layout as the owner chose it on 22 December: places higher in
// Explore, the pictures up to the top edge, and the back button on the box at
// the top of a place. In real type — the test font's square glyphs measure rows longer.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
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

double _shown(WidgetTester t, String key) =>
    t.widget<AnimatedOpacity>(find.byKey(ValueKey(key))).opacity;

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
      loader.addFont(rootBundle.load('assets/fonts/IBMPlexSansArabic-$w.ttf'));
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
    expect(t.getTopLeft(find.text('استكشف الكويت')).dy, greaterThan(_top));
    expect(t.takeException(), isNull);
  });

  testWidgets('Home: the picture starts at the top edge, and what scrolls '
      'under the clock gets a ground', (t) async {
    await open(t, '/');
    final picture = find.byWidgetPredicate(
      (w) => w is Image && w.fit == BoxFit.fill,
    );
    expect(t.getTopLeft(picture).dy, 0);
    expect(_shown(t, 'home-status-ground'), 0);
    await t.drag(find.byType(ListView).first, const Offset(0, -300));
    await t.pump(const Duration(milliseconds: 300));
    expect(_shown(t, 'home-status-ground'), 1);
    expect(
      t.getSize(find.byKey(const ValueKey('home-status-ground'))).height,
      _top,
    );
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('Explore and Search still start under the clock', (t) async {
    await open(t, '/explore');
    expect(t.getTopLeft(find.text('استكشف الكويت')).dy, greaterThan(_top));
    await t.pumpWidget(const SizedBox());
    await open(t, '/search');
    expect(t.getTopLeft(find.text('دوّر في وين')).dy, greaterThan(_top));
  });

  testWidgets('/find and /salem fill the screen', (t) async {
    await open(t, '/find');
    expect(t.getTopLeft(find.byKey(const ValueKey('find-call'))).dy, 0);
    expect(_chrome(t)!.statusBarIconBrightness, Brightness.dark);
    await t.pumpWidget(const SizedBox());
    await open(t, '/salem');
    // Light icons, so what is behind them has to be his dark page.
    expect(_chrome(t)!.statusBarIconBrightness, Brightness.light);
    final page = find.byWidgetPredicate(
      (w) => w is Scaffold && w.backgroundColor != null,
    );
    expect(t.getRect(page), const Rect.fromLTWH(0, 0, 390, 844));
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('every place has the one blue (22 December: no rainbow)', (
    t,
  ) async {
    await open(t, '/explore');
    final marks = find.byType(PlaceMark);
    expect(marks.evaluate().length, greaterThan(5));
    final tiles = {
      for (final c in t.widgetList<Container>(
        find.descendant(of: marks, matching: find.byType(Container)),
      ))
        c.color,
    };
    final inks = {
      for (final m in t.widgetList<WainSvg>(
        find.descendant(of: marks, matching: find.byType(WainSvg)),
      ))
        m.color,
    };
    expect(tiles, {WainColors.sea100});
    expect(inks, {WainColors.sea700});
  });

  testWidgets('a place: back sits on its header, clear of the name, and on '
      'a band once the header has gone', (t) async {
    await open(t, '/places/kuwait-towers');
    final back = find.byKey(const ValueKey('back-fab'));
    final header = t.getRect(find.byType(PlaceHeader));
    expect(header.contains(t.getRect(back).topLeft), isTrue);
    expect(header.contains(t.getRect(back).bottomRight), isTrue);
    for (final words in ['أبراج الكويت', '٤٫٧']) {
      expect(
        t.getRect(back).overlaps(t.getRect(find.text(words).first)),
        isFalse,
        reason: words,
      );
    }
    expect(_shown(t, 'back-band'), 0);
    await t.drag(find.byType(ListView).first, const Offset(0, -500));
    await t.pump(const Duration(milliseconds: 300));
    await t.pump(const Duration(milliseconds: 300));
    expect(_shown(t, 'back-band'), 1);
    final band = t.getRect(find.byKey(const ValueKey('back-band')));
    expect(band.contains(t.getRect(back).topLeft), isTrue);
    expect(band.contains(t.getRect(back).bottomRight), isTrue);
  });
}
