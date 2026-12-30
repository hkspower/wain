// The four tabs (23 December, «make one page app for wain»): الأماكن, الخريطة,
// شوق and سالم, as the site's bar has them, and «طلباتي» on a device that holds
// an order. The home, every place and the search were three tabs over three
// lists of the same places until then; they are one tab now, and their
// addresses did not change.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:wain/app/deep_link.dart';
import 'package:wain/app/shell.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/explore_screen.dart';
import 'package:wain/screens/find_screen.dart';
import 'package:wain/screens/home_screen.dart';
import 'package:wain/screens/map_screen.dart';
import 'package:wain/screens/place_detail_screen.dart';
import 'package:wain/screens/salem_screen.dart';
import 'package:wain/screens/search_screen.dart';
import 'package:wain/theme/colors.dart';
import 'package:wain/widgets/svg.dart';

import 'app_smoke_test.dart' show pumpAt, settleSteps, tab;

const _labels = ['الأماكن', 'الخريطة', 'شوق', 'سالم'];

/// The labels of the tabs whose sun is lit.
List<String> _lit(WidgetTester t) => [
  for (final l in [..._labels, 'طلباتي'])
    for (final w in t.widgetList<AnimatedContainer>(
      find.byKey(ValueKey('tab-sun-$l')),
    ))
      if ((w.decoration! as BoxDecoration).color == WainColors.sun300) l,
];

GoRouter _router(WidgetTester t) =>
    GoRouter.of(t.element(find.byType(AppShell, skipOffstage: false)));

/// Which tabs draw their icon solid.
List<String> _solid(WidgetTester t) => [
  for (final l in _labels)
    for (final w in t.widgetList<WainSvg>(
      find.descendant(
        of: find.byKey(ValueKey('tab-sun-$l')),
        matching: find.byType(WainSvg),
      ),
    ))
      if (w.asset.endsWith('solid.svg')) l,
];

final _back = find.byKey(const ValueKey('back-fab'));

void main() {
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  for (final size in const [Size(390, 844), Size(320, 568), Size(800, 1280)]) {
    testWidgets('${size.width.toInt()}px: four, in the site\'s order, each a '
        'finger\'s size', (t) async {
      await pumpAt(t, '/', size: size);
      final at = [for (final l in _labels) t.getRect(tab(l))];
      for (var i = 1; i < at.length; i++) {
        expect(at[i].center.dx, lessThan(at[i - 1].center.dx), reason: 'RTL');
      }
      final buttons = find.ancestor(
        of: find.byWidgetPredicate(
          (w) =>
              w.key is ValueKey<String> &&
              (w.key! as ValueKey<String>).value.startsWith('tab-sun-'),
        ),
        matching: find.byType(InkWell),
      );
      expect(buttons, findsNWidgets(4));
      for (final e in buttons.evaluate()) {
        expect(e.size!.width, greaterThanOrEqualTo(48));
        expect(e.size!.height, greaterThanOrEqualTo(48));
      }
      // One bar in the middle of a tablet, not four words a hand apart.
      final span = at.first.center.dx - at.last.center.dx;
      expect(span, lessThanOrEqualTo(448));
      expect(
        (at.first.center.dx + at.last.center.dx) / 2,
        closeTo(size.width / 2, 2),
      );
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('each opens its own screen, and only its sun is lit and its icon '
      'solid', (t) async {
    await pumpAt(t, '/');
    expect(_lit(t), ['الأماكن']);
    expect(_solid(t), ['الأماكن']);
    for (final (label, screen) in [
      ('الخريطة', MapScreen),
      ('شوق', FindScreen),
      ('سالم', SalemScreen),
      ('الأماكن', HomeScreen),
    ]) {
      await t.tap(tab(label));
      await settleSteps(t);
      expect(find.byType(screen), findsOneWidget, reason: label);
      expect(_lit(t), [label]);
      expect(_solid(t), [label]);
      expect(t.takeException(), isNull, reason: label);
    }
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('every address opens in its tab, the old ones too', (t) async {
    for (final (at, label, screen) in [
      ('/', 'الأماكن', HomeScreen),
      ('/explore', 'الأماكن', ExploreScreen),
      ('/explore?category=coffee', 'الأماكن', ExploreScreen),
      ('/search', 'الأماكن', SearchScreen),
      ('/search?q=قهوة', 'الأماكن', SearchScreen),
      ('/map', 'الخريطة', MapScreen),
      ('/callcenter', 'شوق', FindScreen),
      ('/find', 'شوق', FindScreen),
      ('/salem', 'سالم', SalemScreen),
    ]) {
      await t.pumpWidget(const SizedBox());
      await pumpAt(t, at);
      expect(find.byType(screen), findsOneWidget, reason: at);
      expect(_lit(t), [label], reason: at);
    }
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a link to a tab is that tab, not a page over another', (
    t,
  ) async {
    await pumpAt(t, '/');
    for (final (link, label) in [
      ('https://www.wainkw.com/salem/', 'سالم'),
      ('https://www.wainkw.com/map/?category=coffee', 'الخريطة'),
      ('https://www.wainkw.com/find/', 'شوق'),
      ('https://www.wainkw.com/search/?q=قهوة', 'الأماكن'),
    ]) {
      openLink(_router(t), Uri.parse(link));
      await settleSteps(t);
      expect(_lit(t), [label], reason: link);
    }
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a tab keeps its state: the search survives a trip to the map', (
    t,
  ) async {
    await pumpAt(t, '/search');
    await t.enterText(find.byKey(const ValueKey('search-input')), 'قهوة');
    await settleSteps(t);
    await t.tap(tab('الخريطة'));
    await settleSteps(t);
    expect(find.byType(MapScreen), findsOneWidget);
    await t.tap(tab('الأماكن'));
    await settleSteps(t);
    final field = t.widget<TextField>(
      find.byKey(const ValueKey('search-input')),
    );
    expect(field.controller?.text, 'قهوة');
  });

  testWidgets(
    'Android back: from another tab to the first as it was left, then '
    'out of what is open in it',
    (t) async {
      await pumpAt(t, '/');
      await t.tap(find.byKey(const ValueKey('home-search')));
      await settleSteps(t);
      expect(find.byType(SearchScreen), findsOneWidget);
      await t.tap(tab('الخريطة'));
      await settleSteps(t);
      await t.binding.handlePopRoute();
      await settleSteps(t);
      expect(find.byType(SearchScreen), findsOneWidget);
      expect(_lit(t), ['الأماكن']);
      await t.binding.handlePopRoute();
      await settleSteps(t);
      expect(find.byType(SearchScreen), findsNothing);
      expect(find.text('إلى وين؟'), findsOneWidget);
    },
  );

  testWidgets('the tab you are on, tapped again: out of what is open in it, '
      'then to the top', (t) async {
    await pumpAt(t, '/explore');
    await t.tap(tab('الأماكن'));
    await settleSteps(t);
    expect(find.byType(ExploreScreen), findsNothing);
    expect(find.byType(HomeScreen), findsOneWidget);

    final page = find.descendant(
      of: find.byType(HomeScreen),
      matching: find.byType(ListView),
    );
    await t.drag(page, const Offset(0, -900));
    await settleSteps(t);
    final scroll = t.state<ScrollableState>(
      find.descendant(of: page, matching: find.byType(Scrollable)).first,
    );
    expect(scroll.position.pixels, greaterThan(500));
    await t.tap(tab('الأماكن'));
    await settleSteps(t);
    expect(scroll.position.pixels, 0);
  });

  // سالم was a page pushed over whatever asked for him, and back returned to
  // it. A tab has nothing under it.
  group('from a place to سالم and back', () {
    const invite = '/places/kuwait-towers?when=tonight-8';

    Future<void> ask(WidgetTester t) async {
      await pumpAt(t, '/');
      _router(t).push(invite);
      await settleSteps(t);
      final link = find.byKey(const ValueKey('invite-salem'));
      await t.ensureVisible(link);
      await t.pump();
      await t.tap(link);
      await settleSteps(t);
      expect(find.byType(SalemScreen), findsOneWidget);
      expect(find.byType(PlaceDetailScreen), findsNothing);
      expect(_lit(t), ['سالم']);
      // The question went with it, as the visitor's own words.
      expect(find.text('معالم الكويت مدينة الكويت'), findsOneWidget);
    }

    for (final way in ['his button', 'Android\'s']) {
      testWidgets('$way back is that place again, once', (t) async {
        await ask(t);
        if (way == 'his button') {
          await t.tap(_back);
        } else {
          await t.binding.handlePopRoute();
        }
        await settleSteps(t);
        expect(find.byType(PlaceDetailScreen), findsOneWidget);
        expect(find.byKey(const ValueKey('invite-banner')), findsOneWidget);
        await t.binding.handlePopRoute();
        await settleSteps(t);
        expect(
          find.byType(PlaceDetailScreen, skipOffstage: false),
          findsNothing,
        );
        expect(find.byType(HomeScreen), findsOneWidget);
        // Once: the next tab the visitor comes back from has nothing over it.
        _router(t).go('/callcenter');
        await settleSteps(t);
        await t.binding.handlePopRoute();
        await settleSteps(t);
        expect(find.byType(HomeScreen), findsOneWidget);
        expect(
          find.byType(PlaceDetailScreen, skipOffstage: false),
          findsNothing,
        );
        await t.pumpWidget(const SizedBox());
      });
    }

    testWidgets('another tab chosen by hand is not followed by the place', (
      t,
    ) async {
      await ask(t);
      await t.tap(tab('الخريطة'));
      await settleSteps(t);
      await t.binding.handlePopRoute();
      await settleSteps(t);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.byType(PlaceDetailScreen, skipOffstage: false), findsNothing);
      await t.pumpWidget(const SizedBox());
    });
  });

  testWidgets('the same chat takes a second question, and the same one twice', (
    t,
  ) async {
    await pumpAt(t, '/');
    Future<void> hand(String location) async {
      openTab(_router(t), location);
      await settleSteps(t);
      await t.pump(const Duration(milliseconds: 600));
    }

    await hand('/salem?q=بحر&from=shouq');
    expect(
      find.text('من جواب شوق: «بحر»', skipOffstage: false),
      findsOneWidget,
    );
    // Asked, so it is out of the address.
    expect(_router(t).state.uri.toString(), '/salem');
    await t.tap(tab('الأماكن'));
    await settleSteps(t);
    await hand('/salem?q=قهوة&from=shouq');
    expect(find.byType(SalemScreen, skipOffstage: false), findsOneWidget);
    final state = t.state(find.byType(SalemScreen));
    await hand('/salem?q=قهوة&from=shouq');
    expect(t.state(find.byType(SalemScreen)), same(state));
    await t.drag(find.byType(ListView).first, const Offset(0, 4000));
    await settleSteps(t);
    await t.pumpWidget(const SizedBox());
  });
}
