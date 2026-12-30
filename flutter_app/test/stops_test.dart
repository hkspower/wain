// Every page, for a screen reader and for large text.
//
// Flutter joins loose words to whatever stands beside them. Until 23 December
// شوق's half of her tab was read as one button, the search box as the voice
// switch, and the heading of «شنو «وين»؟» was the whole page; and three buttons
// that carry a name of their own (a card's «رسّلها», a vote, the voice switch) had
// lost their tap with it, so a double tap on them did nothing.
import 'dart:ui' show ImageByteFormat, PictureRecorder, Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/catalogue.dart' show getPlace;
import 'package:wain/map/wain_map.dart';
import 'package:wain/screens/place_detail_screen.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;
import 'package:wain/widgets/place_card.dart';

import 'app_smoke_test.dart' show pumpAt, settleSteps;
import 'support.dart'
    show brokenWords, cutNames, kEveryPage, semanticsNodes, swallowers;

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

  for (final page in kEveryPage) {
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
  // visitor it is words cut off. A word broken in two and a name that ends in «…»
  // are worse, and no error at all: «المباركي|ة» was a page's title, and every
  // search result «مقاهي المبار…», until 23 December.
  for (final scale in const [1.3, 2.0]) {
    for (final size in const [Size(320, 568), Size(390, 844)]) {
      testWidgets('${size.width.toInt()}px, text ×$scale: nothing runs off any '
          'page', (t) async {
        t.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
        for (final page in kEveryPage) {
          await t.pumpWidget(const SizedBox());
          await pumpAt(t, page, size: size);
          await settleSteps(t);
          void whole() {
            expect(t.takeException(), isNull, reason: page);
            expect(brokenWords(t), isEmpty, reason: page);
            expect(cutNames(t), isEmpty, reason: page);
          }

          whole();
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
            whole();
          }
        }
        await t.pumpWidget(const SizedBox());
        await t.pump(const Duration(seconds: 1));
      });
    }
  }

  // The rail's cards grew with the words and the card of the one picked did not:
  // its name ended in «…».
  testWidgets('a place picked in the chat is read whole in large text', (
    t,
  ) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    final name = getPlace('amricani-cultural-centre')!.nameAr;
    await pumpAt(
      t,
      Uri(path: '/salem', queryParameters: {'q': name}).toString(),
    );
    await settleSteps(t);
    await t.enterText(find.byKey(const ValueKey('chat-input')), 'الأول');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settleSteps(t);
    final card = find.descendant(
      of: find.byKey(const ValueKey('chat-picked')),
      matching: find.byType(PlaceCard),
    );
    expect(t.widget<PlaceCard>(card).place.nameAr, name);
    expect(brokenWords(t), isEmpty);
    expect(cutNames(t), isEmpty);
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  });

  // The dots of a last «ي» hang under the line they are in, on whatever stands
  // close below: the search box was drawn over them at twice the size, and they
  // stood on a place's English name at any.
  for (final scale in const [1.0, 2.0]) {
    testWidgets('text ×$scale: the dots under a last «ي» stand on nothing', (
      t,
    ) async {
      // Painting takes real time, in which the network watcher's missing plugin
      // would answer with an error.
      t.binding.defaultBinaryMessenger.setMockStreamHandler(
        const EventChannel('dev.fluttercommunity.plus/connectivity_status'),
        MockStreamHandler.inline(onListen: (_, _) {}),
      );
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      final box = find.byKey(const ValueKey('search-input'));
      await pumpAt(t, '/search');
      await settleSteps(t);
      final (_, dots) = await _ink(t, find.text('دوّر بدليل وين'));
      expect(dots, lessThan(t.getRect(box).top - 1));
      for (final slug in const [
        'kuwait-fairground',
        'kuwait-science-centre',
        'kuwait-national-museum',
      ]) {
        final place = getPlace(slug)!;
        await t.pumpWidget(const SizedBox());
        await pumpAt(t, '/places/$slug');
        await settleSteps(t);
        final (_, dots) = await _ink(t, find.text(place.nameAr).first);
        final (english, _) = await _ink(t, find.text(place.name).first);
        expect(dots, lessThan(english - 1), reason: slug);
      }
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });
  }
}

/// The top and the foot of a text's own ink on the screen: painted alone, so
/// that nothing near it counts. Its box ends above the lowest dots.
Future<(double, double)> _ink(WidgetTester t, Finder text) async {
  final line = t.renderObject<RenderParagraph>(
    find.descendant(of: text, matching: find.byType(RichText)),
  );
  const over = 60.0;
  final painter = TextPainter(
    text: line.text,
    textDirection: line.textDirection,
    textScaler: line.textScaler,
    textAlign: line.textAlign,
  )..layout(maxWidth: line.constraints.maxWidth);
  final wide = painter.width.ceil(), tall = (painter.height + over * 2).ceil();
  final recorder = PictureRecorder();
  painter.paint(Canvas(recorder), const Offset(0, over));
  final data = await t.runAsync(() async {
    final image = await recorder.endRecording().toImage(wide, tall);
    return image.toByteData(format: ImageByteFormat.rawRgba);
  });
  painter.dispose();
  bool inked(int y) =>
      [for (var x = 0; x < wide; x++) data!.getUint8((y * wide + x) * 4 + 3)]
          .any((alpha) => alpha > 90);
  final rows = [
    for (var y = 0; y < tall; y++)
      if (inked(y)) y,
  ];
  final top = t.getRect(text).top - over;
  return (top + rows.first, top + rows.last + 1);
}
