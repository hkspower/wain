/// The Material theme, built from the generated tokens so the native app reads
/// as the same brand as the site. One job each (theme.css): black is what is
/// written and what is pressed, sun is what is chosen, sea is water and the one
/// big box on a page, red is the logo, the map pins and what went wrong, green
/// is a call. Weight carries hierarchy (one family).
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'colors.dart';

const String kFontFamily = 'Rubik';

/// The status and navigation bars. The app is light by decision (it follows
/// the site's cream, not the phone's dark mode), and since 23 December no
/// screen of it is dark. With no AppBar anywhere to set them implicitly, an
/// iPhone in dark mode drew white status text on the cream, so they are said.
///
/// iOS reads `statusBarBrightness` (the BACKGROUND's brightness); Android reads
/// `statusBarIconBrightness` (the ICONS'). They are opposite words for the same
/// thing, so both are set every time.
const SystemUiOverlayStyle kChromeOnLight = SystemUiOverlayStyle(
  statusBarColor: Colors.transparent,
  statusBarBrightness: Brightness.light,
  statusBarIconBrightness: Brightness.dark,
  // The tab bar's own cream, which is what sits above it.
  systemNavigationBarColor: WainColors.sand50,
  systemNavigationBarIconBrightness: Brightness.dark,
);

/// Line height per Tailwind step, from `--text-*--line-height` in theme.css:
/// looser as the type gets smaller, because that is where Arabic's dots and
/// descenders have the least room.
double leadingFor(double size) {
  if (size <= 11) return WainText.leading['s2xs']!;
  if (size <= 12) return WainText.leading['xs']!;
  if (size <= 14) return WainText.leading['sm']!;
  if (size <= 16) return WainText.leading['base']!;
  if (size <= 18) return WainText.leading['lg']!;
  if (size <= 20) return WainText.leading['xl']!;
  if (size <= 22) return WainText.leading['s2xl']!;
  if (size <= 26) return WainText.leading['s3xl']!;
  if (size <= 30) return WainText.leading['s4xl']!;
  return WainText.leading['s5xl']!;
}

/// A text style at a theme size. Sizes are the site's own (11, 12, 14, 16, 18,
/// 20, 22, 26, 30, 38, 46) — nothing below 11, where Arabic's dots go first.
TextStyle wainText(
  double size, {
  FontWeight weight = FontWeight.w400,
  Color color = WainColors.ink700,
  double? height,
}) => TextStyle(
  fontFamily: kFontFamily,
  fontSize: size,
  fontWeight: weight,
  color: color,
  height: height ?? leadingFor(size),
  // Half the spare height above the words and half under them, as a browser
  // does it. Flutter's own way follows the font's ascent, and Rubik's is tall:
  // every word sat low in its button.
  leadingDistribution: TextLeadingDistribution.even,
);

ThemeData buildWainTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: WainColors.sun300,
    primary: WainColors.ink900,
    onPrimary: Colors.white,
    secondary: WainColors.sun300,
    onSecondary: WainColors.ink900,
    tertiary: WainColors.sea400,
    onTertiary: WainColors.ink900,
    surface: Colors.white,
    onSurface: WainColors.ink800,
    // A dialog and a bottom sheet take these two, which Material tints with
    // the seed: a yellowish grey beside the page's cream.
    surfaceContainerLow: WainColors.sand50,
    surfaceContainerHigh: Colors.white,
    error: WainColors.coral600,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    fontFamily: kFontFamily,
    scaffoldBackgroundColor: WainColors.sand50,
    dividerColor: WainColors.line,
    splashFactory: InkRipple.splashFactory,
    textSelectionTheme: const TextSelectionThemeData(
      cursorColor: WainColors.ink900,
      selectionColor: WainColors.sun200,
      selectionHandleColor: WainColors.ink900,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: WainColors.sand50,
      foregroundColor: WainColors.ink900,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: Colors.white,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(WainRadius.s3xl),
        side: const BorderSide(color: WainColors.line),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(WainRadius.xl),
        borderSide: const BorderSide(color: WainColors.lineControl),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(WainRadius.xl),
        borderSide: const BorderSide(color: WainColors.lineControl),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(WainRadius.xl),
        borderSide: const BorderSide(color: WainColors.ink900, width: 2),
      ),
      hintStyle: wainText(WainText.base, color: WainColors.ink400),
    ),
    textTheme: TextTheme(
      bodyLarge: wainText(WainText.base),
      bodyMedium: wainText(WainText.sm),
      bodySmall: wainText(WainText.xs, color: WainColors.ink500),
      titleLarge: wainText(
        WainText.s2xl,
        weight: FontWeight.w700,
        color: WainColors.ink900,
      ),
      titleMedium: wainText(
        WainText.lg,
        weight: FontWeight.w600,
        color: WainColors.ink900,
      ),
      labelLarge: wainText(WainText.sm, weight: FontWeight.w600),
    ),
  );
}
