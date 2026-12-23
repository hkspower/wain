import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sporta/src/palette.dart';

import 'fake_shop.dart';

/// How far a colour is from black: 0 is black, 1 is white (the luminance contrast formulas use).
double _light(Color c) => c.computeLuminance();

/// The contrast of two colours, 1 (the same) to 21 (black on white).
double contrast(Color a, Color b) {
  final hi = _light(a) > _light(b) ? _light(a) : _light(b),
      lo = _light(a) > _light(b) ? _light(b) : _light(a);
  return (hi + 0.05) / (lo + 0.05);
}

/// The colour some words are really drawn in.
Color inkOf(WidgetTester t, Finder words) =>
    t.renderObject<RenderParagraph>(words.first).text.style!.color!;

void main() {
  setUpAll(loadFonts);

  // The app is dark only. A word with no colour of its own takes the theme's, and that must be a light one: for one build the
  // theme's styles had lost their colour, and the names of the products and every row of More were black on charcoal.
  for (final lang in ['en', 'ar']) {
    testWidgets(
        'words without a colour of their own are white on the dark ground, with no letter-spacing ($lang)',
        (t) async {
      await open(t, FakeShop(), lang: lang);
      final theme = Theme.of(t.element(find.byType(Scaffold).first)).textTheme;
      final styles = {
        'displayLarge': theme.displayLarge,
        'displayMedium': theme.displayMedium,
        'displaySmall': theme.displaySmall,
        'headlineLarge': theme.headlineLarge,
        'headlineMedium': theme.headlineMedium,
        'headlineSmall': theme.headlineSmall,
        'titleLarge': theme.titleLarge,
        'titleMedium': theme.titleMedium,
        'titleSmall': theme.titleSmall,
        'bodyLarge': theme.bodyLarge,
        'bodyMedium': theme.bodyMedium,
        'bodySmall': theme.bodySmall,
        'labelLarge': theme.labelLarge,
        'labelMedium': theme.labelMedium,
        'labelSmall': theme.labelSmall,
      };
      for (final MapEntry(key: name, value: style) in styles.entries) {
        expect(style?.color, Colors.white, reason: '$name has no light colour');
        // joined Arabic letters are pulled apart by any spacing
        expect(style?.letterSpacing, 0, reason: '$name spaces its letters');
        expect(style?.fontFamily, 'PlexArabic',
            reason: '$name is not in the shop\u2019s face');
        expect(style?.fontSize, isNotNull, reason: '$name lost its size');
      }
    });
  }

  testWidgets(
      'what is read on the dark ground can be read: the announcement, a product\u2019s name, the rows of More',
      (t) async {
    await open(t, FakeShop());
    // the announcement on its bar
    expect(contrast(inkOf(t, find.text('Delivery within 24 hours')), surface),
        greaterThan(7));
    // a product's name on the page
    await t.tap(spoken('Shop'));
    await t.pumpAndSettle();
    expect(
        contrast(
            inkOf(t, find.text('Sculpt Jacket \u2014 Onyx Black')), charcoal),
        greaterThan(7));
    // More: every row's own words on its card
    await t.tap(spoken('More'));
    await t.pumpAndSettle();
    for (final row in [
      'My orders',
      'Saved items',
      'Language',
      'Sporta AI sounds'
    ]) {
      expect(contrast(inkOf(t, find.text(row)), surface), greaterThan(7),
          reason: row);
    }
  });

  testWidgets('no word on a screen is too dark for the ground it stands on',
      (t) async {
    // Every piece of text on the five tabs: either it is light enough for the darkest ground of the app (4.5 to 1 on the raised
    // surface), or it is the dark ink of an orange or a light button. Nothing in between, and never black on charcoal.
    await open(t, FakeShop());
    for (final tabName in ['Home', 'Shop', 'Sporta AI', 'Bag', 'More']) {
      await t.tap(spoken(tabName));
      await t.pumpAndSettle();
      for (final e in find.byType(RichText).hitTestable().evaluate()) {
        final p = e.renderObject! as RenderParagraph;
        final words = p.text.toPlainText().trim();
        if (words.isEmpty) continue;
        // no colour at all is drawn black
        final ink = p.text.style?.color ?? Colors.black;
        final onDark = contrast(ink, surfaceHigh) >= 4.5;
        final onLight =
            contrast(ink, orange) >= 4.5 || contrast(ink, plate) >= 4.5;
        expect(onDark || onLight, isTrue,
            reason: '$tabName: "$words" is drawn in $ink');
        if (!onDark) {
          // dark ink is only right on a light ground: it must sit inside something painted orange or light
          var lightGround = false;
          e.visitAncestorElements((a) {
            final w = a.widget;
            final c = switch (w) {
              ColoredBox(:final color) => color,
              Container(:final color?) => color,
              DecoratedBox(decoration: BoxDecoration(:final color?)) => color,
              Material(:final color?) => color,
              _ => null,
            };
            if (c != null && c.a > 0.5) {
              lightGround = _light(c) > 0.25;
              return false;
            }
            return true;
          });
          expect(lightGround, isTrue,
              reason: '$tabName: "$words" is dark ($ink) on a dark ground');
        }
      }
    }
  });

  // Words follow the text size the phone is set to, so they can be read without glasses; past 1.35 times a price no longer fits
  // its line, so the app stops there.
  testWidgets(
      'the words grow with the phone\u2019s text size, and stop at 1.35 times',
      (t) async {
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    t.platformDispatcher.textScaleFactorTestValue = 1.2;
    await open(t, FakeShop());
    double ten() => MediaQuery.textScalerOf(
            t.element(find.text('Delivery within 24 hours')))
        .scale(10);
    expect(ten(), closeTo(12, 0.01));
    t.platformDispatcher.textScaleFactorTestValue = 2;
    await t.pumpAndSettle();
    expect(ten(), closeTo(13.5, 0.01));
    t.platformDispatcher.textScaleFactorTestValue = 0.8;
    await t.pumpAndSettle();
    expect(ten(), closeTo(8, 0.01),
        reason: 'smaller text is the shopper\u2019s choice too');
  });
}
