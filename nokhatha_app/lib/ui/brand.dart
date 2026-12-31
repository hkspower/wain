/// The Almuhallab identity, carried into Flutter unchanged.
///
/// The colours are the web build's own tokens, solved there against WCAG
/// targets; they are not picked again here. Black is the bar. Amber is what is
/// pressed: solid, with black on it, and never a word or a line on white,
/// where it is 1.9:1. Everything else is white. There is no dark theme, on any
/// device, by decision.
library;

import 'package:material_ui/material_ui.dart';

class Brand {
  static const black = Color(0xFF000000); // the masthead bar
  static const amber = Color(0xFFF2B24A);
  static const text = Color(0xFF111317);
  static const muted = Color(0xFF45494F);
  static const bg = Color(0xFFFFFFFF);
  static const grey = Color(0xFFF4F5F7);
  static const border = Color(0xFFDFE2E6);
  static const field = Color(0xFF80858C); // round what is filled in
  static const good = Color(0xFF02783D);
  static const danger = Color(0xFFCE1925);

  /// Zero is neither a gain nor a loss, and takes no colour.
  static Color? sign(int fils) =>
      fils == 0 ? null : (fils < 0 ? danger : good);

  /// The spacing scale. One scale across the whole product — the web build
  /// carried 27 distinct values before this was imposed.
  static const s4 = 4.0, s8 = 8.0, s12 = 12.0, s16 = 16.0;
  static const s20 = 20.0, s24 = 24.0, s32 = 32.0;

  /// What is pressed is a pill, what is filled in is a field, and what belongs
  /// together stands in a card: the three shapes of the web build.
  static ThemeData theme() {
    const words = TextStyle(
        fontFamily: 'Alexandria',
        fontFamilyFallback: ['Alexandria Latin'],
        fontSize: 14,
        fontWeight: FontWeight.w700);
    return ThemeData(
      useMaterial3: true,
      fontFamily: words.fontFamily,
      fontFamilyFallback: words.fontFamilyFallback,
      scaffoldBackgroundColor: bg,
      // Every role is named: Material fills the ones left out with its own
      // violet, and a dialog opened on a lilac ground.
      colorScheme: const ColorScheme.light(
        primary: text,
        onPrimary: bg,
        secondary: amber,
        onSecondary: black,
        surface: bg,
        onSurface: text,
        onSurfaceVariant: muted,
        outline: field,
        outlineVariant: border,
        error: danger,
        onError: bg,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: black,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
      ),
      cardTheme: CardThemeData(
        color: bg,
        elevation: 0,
        shape: RoundedRectangleBorder(
          side: const BorderSide(color: border),
          borderRadius: BorderRadius.circular(24),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: amber,
          foregroundColor: black,
          textStyle: words,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          side: const BorderSide(color: field, width: 1.5),
          textStyle: words,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
          style: TextButton.styleFrom(textStyle: words)),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: amber,
        foregroundColor: black,
        elevation: 0,
        highlightElevation: 0,
        shape: StadiumBorder(),
        extendedTextStyle: words,
      ),
      inputDecorationTheme: InputDecorationTheme(
        border: _field(field, 1.5),
        enabledBorder: _field(field, 1.5),
        focusedBorder: _field(text, 2),
        errorBorder: _field(danger, 1.5),
        focusedErrorBorder: _field(danger, 2),
      ),
      navigationBarTheme: const NavigationBarThemeData(
          backgroundColor: bg, indicatorColor: amber),
      navigationRailTheme: const NavigationRailThemeData(
          backgroundColor: grey, indicatorColor: amber),
    );
  }

  static OutlineInputBorder _field(Color c, double w) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: c, width: w));
}
