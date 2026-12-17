import 'package:flutter/material.dart';

/// The shop's colours: charcoal and the logo orange (#FF7B17). Text on a light ground uses the deeper orange (#B34D00, 5.3:1);
/// the logo orange is for fills, with near-black text on it.
class Brand {
  static const ink = Color(0xFF171A1E);
  static const orange = Color(0xFFFF7B17);
  static const orangeDeep = Color(0xFFB34D00);
  static const canvas = Color(0xFFF4F1EA);
  static const good = Color(0xFF1B7F4B);
  static const bad = Color(0xFFB42318);
  static const muted = Color(0xFF5B6570);
}

ThemeData adminTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: Brand.orange,
    brightness: Brightness.light,
  ).copyWith(
    primary: Brand.orangeDeep,
    onPrimary: Colors.white,
    secondary: Brand.ink,
    surface: Colors.white,
    error: Brand.bad,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: Brand.canvas,
    appBarTheme: const AppBarTheme(
      backgroundColor: Brand.ink,
      foregroundColor: Colors.white,
      centerTitle: false,
      elevation: 0,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Brand.ink,
      indicatorColor: Brand.orange,
      labelTextStyle: WidgetStateProperty.all(const TextStyle(color: Colors.white, fontSize: 12)),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(color: states.contains(WidgetState.selected) ? Brand.ink : Colors.white),
      ),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.black.withValues(alpha: .08))),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Brand.orange,
        foregroundColor: Brand.ink,
        minimumSize: const Size(44, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}
