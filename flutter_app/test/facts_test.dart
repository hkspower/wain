// What a visitor checks before leaving the house, on a place's page, and the
// rows under an answer: the cafés and what is on (PlaceFacts.tsx, Told.tsx).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/facts.dart';
import 'package:wain/data/facts.g.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/text_kit.dart';
import 'package:wain/data/told.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;
import 'package:wain/widgets/facts.dart';

import 'app_smoke_test.dart' show pumpAt, settleSteps;

/// What the phone was asked to open, in order.
List<String> _opens(WidgetTester t) {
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
  return opened;
}

Future<void> _show(WidgetTester t, Widget child, {double text = 1}) async {
  t.view.physicalSize = const Size(320, 1600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(
    MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MediaQuery(
          data: MediaQueryData(
            size: const Size(320, 1600),
            textScaler: TextScaler.linear(text),
          ),
          child: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(10),
              child: child,
            ),
          ),
        ),
      ),
    ),
  );
  await t.pump();
}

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

  testWidgets(
    'a place\'s page says when it opens, what it costs and who to ring',
    (t) async {
      final opened = _opens(t);
      await pumpAt(t, '/places/kuwait-towers', size: const Size(390, 4200));
      await settleSteps(t);
      final f = placeFacts('kuwait-towers')!;
      final box = find.byKey(const ValueKey('place-facts'));
      expect(box, findsOneWidget);
      for (final said in ['قبل لا تطلع', 'الأوقات', 'الدخول', f.entryAr!]) {
        expect(
          find.descendant(of: box, matching: find.text(said)),
          findsOneWidget,
          reason: said,
        );
      }
      // The hours, with each time held together («٨ ص» on one line).
      expect(
        find.descendant(of: box, matching: find.textContaining('٨')),
        findsWidgets,
      );
      await t.tap(find.byKey(const ValueKey('fact-phone')));
      await t.pump();
      expect(opened, ['tel:+965${f.number}']);
      // «فاتح» is what every other place is, so it is not said.
      expect(
        find.descendant(of: box, matching: find.text('فاتح')),
        findsNothing,
      );
    },
  );

  testWidgets('a place nobody could prove anything about has no box, and one '
      'that is not simply open says what it is', (t) async {
    for (final p in openPlaces) {
      final f = placeFacts(p.slug);
      await _show(t, PlaceFactsBox(place: p));
      final has =
          f != null &&
          (f.hoursAr ??
                  f.entryAr ??
                  f.noteAr ??
                  f.number ??
                  f.instagram ??
                  f.website) !=
              null;
      expect(
        find.byKey(const ValueKey('place-facts')),
        has ? findsOneWidget : findsNothing,
        reason: p.slug,
      );
      if (has && f.status != 'open') {
        expect(find.text(kStatusAr[f.status]!), findsOneWidget, reason: p.slug);
      }
      expect(t.takeException(), isNull, reason: p.slug);
    }
    for (final p in kPlaces.where((p) => p.closed != null)) {
      await _show(t, PlaceFactsBox(place: p));
      expect(find.byKey(const ValueKey('place-facts')), findsNothing);
    }
  });

  testWidgets('every place\'s box holds at 320 with the words twice as big', (
    t,
  ) async {
    for (final p in openPlaces) {
      await _show(t, PlaceFactsBox(place: p), text: 2);
      expect(t.takeException(), isNull, reason: p.slug);
    }
  });

  testWidgets('the cafés: five, then the rest, and each opens on the map', (
    t,
  ) async {
    final opened = _opens(t);
    await _show(t, CafeRows(title: 'كافيهات الكويت', list: kCafes));
    int rows() => find
        .byWidgetPredicate(
          (w) =>
              w.key is ValueKey<String> &&
              (w.key! as ValueKey<String>).value.startsWith('cafe-'),
        )
        .evaluate()
        .length;
    expect(rows(), 5);
    final first = kCafes.first;
    await t.tap(find.bySemanticsLabel(RegExp('خرائط قوقل')).first);
    await t.pump();
    expect(opened.single, cafeMapsUrl(first));
    await t.ensureVisible(find.byKey(const ValueKey('rows-more')));
    await t.tap(find.byKey(const ValueKey('rows-more')));
    await t.pump();
    expect(rows(), kCafes.length);
    expect(find.byKey(const ValueKey('rows-more')), findsNothing);
    expect(t.takeException(), isNull);
  });

  testWidgets(
    'what is on: its day on a page of a calendar, «الحين» once it has '
    'started, and a place of ours is a way to it',
    (t) async {
      final dated = kTrends.firstWhere((x) => x.from != null);
      final asked = <String>[];
      final placed = kTrends.firstWhere((x) => x.placeSlug != null);
      await _show(
        t,
        TrendRows(
          title: 'صاير بالكويت',
          list: [dated, if (placed != dated) placed],
          today: '2000-01-01',
          onPlace: asked.add,
        ),
      );
      final day = int.parse(dated.from!.split('-')[2]);
      expect(find.text(toArabicDigits(day)), findsWidgets);
      await t.tap(find.byKey(ValueKey('trend-place-${placed.id}')));
      expect(asked, [placed.placeSlug]);
      await _show(
        t,
        TrendRows(title: 'صاير بالكويت', list: [dated], today: '2999-01-01'),
      );
      expect(find.text('الحين'), findsOneWidget);
    },
  );

  testWidgets('the rows hold at 320 with the words twice as big', (t) async {
    await _show(
      t,
      Column(
        children: [
          CafeRows(title: 'كافيهات الكويت', list: kCafes, first: 99),
          TrendRows(title: 'صاير بالكويت', list: kTrends, first: 99),
        ],
      ),
      text: 2,
    );
    expect(t.takeException(), isNull);
  });
}
