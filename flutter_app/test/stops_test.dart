// Every page, for a screen reader and for large text.
//
// Flutter joins loose words to whatever stands beside them. Until 23 December
// شوق's half of her tab was read as one button, the search box as the voice
// switch, and the heading of «وين؟ شنو هذا» was the whole page; and three buttons
// that carry a name of their own (a card's «رسّلها», a vote, the voice switch) had
// lost their tap with it, so a double tap on them did nothing.
import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/place_detail_screen.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;

import 'app_smoke_test.dart' show pumpAt, settleSteps;
import 'support.dart' show semanticsNodes, swallowers;

const _pages = [
  '/',
  '/explore',
  '/search',
  '/search?q=قهوة',
  '/search?q=صيدلية',
  '/map',
  '/map?q=ياباني',
  '/callcenter',
  '/salem',
  '/about',
  '/privacy',
  '/add',
  '/orders',
  '/pick?p=kuwait-towers,souq-al-mubarakiya,marina-beach',
  '/pick',
  '/places/souq-al-mubarakiya?when=tonight-8',
  '/nowhere',
];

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

  // A tall screen, so that the whole of a page is built.
  const tall = Size(390, 2600);

  for (final page in _pages) {
    testWidgets('$page: a heading or a button is only itself, and a button '
        'answers', (t) async {
      final handle = t.ensureSemantics();
      await pumpAt(t, page, size: tall);
      await settleSteps(t);
      expect(swallowers(), isEmpty);
      var headings = 0;
      final faults = <String>[];
      for (final data in semanticsNodes()) {
        final flags = data.flagsCollection;
        final label = data.label;
        if (flags.isHeader) headings++;
        if (flags.isHeader && flags.isButton)
          faults.add('heading+button $label');
        if (flags.isTextField && flags.isButton)
          faults.add('box+button $label');
        // A field says its own hint and nothing else.
        if (flags.isTextField && label.contains('\n')) faults.add('box $label');
        final off = flags.isEnabled == Tristate.isFalse;
        if (flags.isButton && !off && !data.hasAction(SemanticsAction.tap)) {
          faults.add('no tap: $label');
        }
        final name = '$label${data.tooltip}${data.value}';
        if (flags.isButton && name.trim().isEmpty) faults.add('unnamed button');
      }
      expect(faults, isEmpty);
      // What the page is, said as a heading. The map's says it as a map.
      if (!page.startsWith('/map')) {
        expect(headings, greaterThan(0), reason: 'no heading');
      }
      handle.dispose();
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });
  }

  testWidgets('the parts of her tab are read one by one', (t) async {
    final handle = t.ensureSemantics();
    await pumpAt(t, '/callcenter', size: tall);
    for (final (label, button) in [
      ('كلّم شوق', true),
      ('ابدأ الكتابة', true),
    ]) {
      expect(
        semanticsNodes().where(
          (d) => d.label == label && d.flagsCollection.isButton == button,
        ),
        hasLength(1),
        reason: label,
      );
    }
    handle.dispose();
  });

  testWidgets('a screen reader can press the three buttons that had a name and '
      'no tap', (t) async {
    final handle = t.ensureSemantics();
    void tap(String label) =>
        t.semantics.tap(find.semantics.byLabel(label).first);

    await pumpAt(t, '/');
    await t.scrollUntilVisible(
      find.text('شوف الكل'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await t.drag(find.byType(Scrollable).first, const Offset(0, -200));
    await settleSteps(t);
    tap('رسّل أبراج الكويت للربع');
    await settleSteps(t);
    expect(
      t.widget<PlaceDetailScreen>(find.byType(PlaceDetailScreen)).share,
      isTrue,
    );

    await t.pumpWidget(const SizedBox());
    await pumpAt(t, '/search');
    expect(find.semantics.byLabel('تشغيل الصوت'), findsOne);
    tap('تشغيل الصوت');
    await settleSteps(t);
    expect(find.semantics.byLabel('إيقاف الصوت'), findsOne);
    handle.dispose();
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  });

  // Overflow is an exception in a test and yellow stripes in a debug build; to a
  // visitor it is words cut off.
  for (final scale in const [1.3, 2.0]) {
    for (final size in const [Size(320, 568), Size(390, 844)]) {
      testWidgets('${size.width.toInt()}px, text ×$scale: nothing runs off any '
          'page', (t) async {
        t.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
        for (final page in _pages) {
          await t.pumpWidget(const SizedBox());
          await pumpAt(t, page, size: size);
          await settleSteps(t);
          expect(t.takeException(), isNull, reason: page);
          // To the foot of it, a screen at a time.
          final down = find.byWidgetPredicate(
            (w) =>
                w is Scrollable &&
                axisDirectionToAxis(w.axisDirection) == Axis.vertical,
          );
          for (var i = 0; i < 14 && down.evaluate().isNotEmpty; i++) {
            await t.dragFrom(
              Offset(size.width / 2, size.height * 0.7),
              Offset(0, -size.height * 0.5),
            );
            await t.pump(const Duration(milliseconds: 200));
            expect(t.takeException(), isNull, reason: '$page, scrolled');
          }
        }
        await t.pumpWidget(const SizedBox());
        await t.pump(const Duration(seconds: 1));
      });
    }
  }
}
