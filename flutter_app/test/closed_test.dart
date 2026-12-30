// A place that has closed is found by its name and offered nowhere: the site's
// rule since 23 December, on every screen here. Six of the guide's had, one of
// them in 2016, and each still had its directions and «رسّلها للربع».
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/text_kit.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/share/invite_banner.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;
import 'package:wain/widgets/closed_pill.dart';
import 'package:wain/widgets/place_card.dart';

import 'app_smoke_test.dart' show pumpAt, settleSteps;
import 'support.dart' show MapSeen, brokenWords, cutNames;

final _shut = [
  for (final p in kPlaces)
    if (p.closed != null) p,
];

/// Tall enough that the whole of a page is built.
Future<void> _open(WidgetTester t, String at, {double tall = 4200}) async {
  await t.pumpWidget(const SizedBox());
  await pumpAt(t, at, size: Size(390, tall));
  await settleSteps(t);
}

String _ask(String path, Place p) =>
    Uri(path: path, queryParameters: {'q': p.nameAr}).toString();

/// What sends somebody to a place, or asks the group to come.
int _ways() => [
  find.text('الاتجاهات'),
  find.byTooltip('الاتجاهات'),
  find.textContaining('للربع'),
  find.byKey(const ValueKey('hangout-send')),
  find.byKey(const ValueKey('card-share')),
  find.byKey(const ValueKey('chat-directions')),
  find.byType(InviteBanner),
].fold(0, (n, f) => n + f.evaluate().length);

void main() {
  setUpAll(() async {
    final type = FontLoader(kFontFamily);
    for (final weight in const ['Regular', 'SemiBold', 'Bold']) {
      type.addFont(rootBundle.load('assets/fonts/Rubik-$weight.ttf'));
    }
    await type.load();
  });
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  test('there are some, and they are none of the places offered', () {
    expect(_shut, isNotEmpty);
    expect(openPlaces, hasLength(kPlaces.length - _shut.length));
    final offered = {
      ...openPlaces,
      ...featuredPlaces(),
      for (final p in kPlaces) ...relatedPlaces(p),
    };
    expect(offered.where((p) => p.closed != null), isEmpty);
    // «أماكن ثانية» is still four, two rows of two.
    for (final p in kPlaces) {
      expect(relatedPlaces(p), hasLength(4), reason: p.slug);
    }
  });

  testWidgets('its page says so and since when, and sends nobody there', (
    t,
  ) async {
    for (final p in _shut) {
      await _open(t, '/places/${p.slug}?when=tonight-8');
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('place-closed')),
          matching: find.text(p.closed!),
        ),
        findsOneWidget,
        reason: p.slug,
      );
      expect(_ways(), 0, reason: p.slug);
    }
    // And one that is open has all of it.
    await _open(t, '/places/kuwait-towers?when=tonight-8');
    expect(find.byKey(const ValueKey('place-closed')), findsNothing);
    expect(find.byType(InviteBanner), findsOneWidget);
    expect(_ways(), greaterThan(4));
  });

  testWidgets('Explore and the map open without them', (t) async {
    await _open(t, '/explore', tall: 6200);
    expect(find.byType(PlaceCard), findsNWidgets(openPlaces.length));
    expect(find.byType(ClosedPill), findsNothing);
    expect(
      find.textContaining(countAr(openPlaces.length, kPlacesCount)),
      findsWidgets,
    );
    await _open(t, '/map', tall: 844);
    final map = MapSeen(t);
    expect(map.pins.union(map.dots), {for (final p in openPlaces) p.slug});
  });

  testWidgets('asked for by name it is found, says it has closed, and there is '
      'no way there', (t) async {
    var panels = 0;
    for (final p in _shut) {
      await _open(t, '/explore');
      await t.enterText(find.byType(TextField).first, p.nameAr);
      await settleSteps(t);
      final card = find.byWidgetPredicate(
        (w) => w is PlaceCard && w.place.slug == p.slug,
      );
      expect(card, findsOneWidget, reason: 'Explore ${p.slug}');
      Finder inCard(Finder what) => find.descendant(of: card, matching: what);
      expect(inCard(find.byType(ClosedPill)), findsOneWidget);
      expect(inCard(find.byKey(const ValueKey('card-share'))), findsNothing);

      await _open(t, _ask('/map', p), tall: 844);
      final onMap = find.byKey(ValueKey('map-card-${p.slug}'));
      expect(onMap, findsOneWidget, reason: 'map ${p.slug}');
      expect(
        find.descendant(of: onMap, matching: find.byType(ClosedPill)),
        findsOneWidget,
      );
      expect(find.byKey(ValueKey('map-directions-${p.slug}')), findsNothing);

      await _open(t, _ask('/search', p));
      final row = find.byKey(ValueKey('result-place:${p.slug}'));
      expect(row, findsOneWidget, reason: 'search ${p.slug}');
      expect(
        find.descendant(of: row, matching: find.byType(ClosedPill)),
        findsOneWidget,
      );
      // The panel under them is about the next answer, never this one.
      final panel = find.byKey(const ValueKey('search-hangout'));
      Finder inPanel(Finder what) => find.descendant(of: panel, matching: what);
      expect(inPanel(find.text(p.nameAr)), findsNothing, reason: p.slug);
      panels += inPanel(find.byKey(const ValueKey('hangout-send')))
          .evaluate()
          .length;
    }
    expect(panels, greaterThan(0));
  });

  testWidgets('in large text on a small phone it is still read whole', (
    t,
  ) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    for (final p in _shut) {
      for (final at in [
        '/places/${p.slug}',
        _ask('/map', p),
        _ask('/search', p),
        _ask('/salem', p),
      ]) {
        await t.pumpWidget(const SizedBox());
        await pumpAt(t, at, size: const Size(320, 568));
        await settleSteps(t);
        expect(t.takeException(), isNull, reason: at);
        expect(brokenWords(t), isEmpty, reason: at);
        // A long name on the map's card may end in «…» at this size, open or
        // closed: the whole of it is written at the pin.
        if (!at.startsWith('/map')) {
          expect(cutNames(t), isNot(contains(p.nameAr)), reason: at);
        }
      }
    }
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  });

  testWidgets('سالم: its card says so, and there is nothing to send', (
    t,
  ) async {
    final p = _shut.first;
    await _open(t, _ask('/salem', p));
    await t.enterText(find.byKey(const ValueKey('chat-input')), 'الأول');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settleSteps(t);
    final picked = find.byKey(const ValueKey('chat-picked'));
    expect(
      t
          .widget<PlaceCard>(
            find.descendant(of: picked, matching: find.byType(PlaceCard)),
          )
          .place
          .slug,
      p.slug,
    );
    expect(
      find.descendant(of: picked, matching: find.byType(ClosedPill)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: picked, matching: find.textContaining('للربع')),
      findsNothing,
    );
    await t.enterText(find.byKey(const ValueKey('chat-input')), 'وين بالضبط؟');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settleSteps(t);
    expect(find.byKey(const ValueKey('chat-where')), findsOneWidget);
    expect(find.byKey(const ValueKey('chat-directions')), findsNothing);
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  });
}
