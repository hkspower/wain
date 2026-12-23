import 'package:flutter/material.dart';

/// The package the pictures, fonts and sounds are in. Null in the Sporta app itself; the small Sporta AI app, which takes its code
/// and files from this one, sets it to `sporta`.
String? assetPackage;

String assetPath(String name) => assetPackage == null ? 'assets/$name' : 'packages/$assetPackage/assets/$name';

/// The shop's colours: one orange (the logo's), charcoal for the page, one surface for cards and bubbles.
const orange = Color(0xFFFF7B17);
const charcoal = Color(0xFF171A1E);
const surface = Color(0xFF222630);
const surfaceHigh = Color(0xFF2C323E);
const hairline = Color(0x1FFFFFFF);

/// What stands behind a photograph until it is there: the light grey of the studio backdrops, not a dark hole.
const plate = Color(0xFFE9EAEC);

/// Text that must read on a dark ground (the greys the screens use for secondary words).
const muted = Color(0xFFC3CAD5);

/// Errors on the dark ground: a light orange, not red (the shop has one orange).
const problem = Color(0xFFFFB38A);

const _display = 'Alexandria';
const _body = 'PlexArabic';
String _family(String f) => assetPackage == null ? f : 'packages/$assetPackage/$f';

/// A heading in the shop's display face. Arabic needs the taller line: its marks and tails are cut by a tight one.
TextStyle heading(double size, {bool ar = false, Color color = Colors.white, FontWeight weight = FontWeight.w800}) =>
    TextStyle(fontFamily: _family(_display), fontSize: size, height: ar ? 1.45 : 1.2, fontWeight: weight, color: color, letterSpacing: 0);

/// The app's look: the shop is dark only.
ThemeData sportaTheme({required bool ar}) {
  const scheme = ColorScheme.dark(
    primary: orange,
    onPrimary: charcoal,
    secondary: orange,
    onSecondary: charcoal,
    surface: charcoal,
    onSurface: Colors.white,
    surfaceContainerHighest: surfaceHigh,
    error: problem,
    onError: charcoal,
    outline: Colors.white24,
  );
  final button = WidgetStatePropertyAll(TextStyle(fontFamily: _family(_body), fontSize: 15, fontWeight: FontWeight.w700, height: 1.3));
  final shape = WidgetStatePropertyAll<OutlinedBorder>(RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)));
  return ThemeData(
    brightness: Brightness.dark,
    colorScheme: scheme,
    scaffoldBackgroundColor: charcoal,
    fontFamily: _family(_body),
    // An iPhone app answers a touch with a change of shade, not a ripple.
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.white10,
    dividerColor: hairline,
    appBarTheme: AppBarTheme(
      backgroundColor: charcoal,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
      titleTextStyle: heading(17, ar: ar),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(
        shape: shape,
        textStyle: button,
        minimumSize: const WidgetStatePropertyAll(Size(44, 48)),
        backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.disabled) ? surfaceHigh : orange),
        foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.disabled) ? Colors.white60 : charcoal),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: ButtonStyle(
        shape: shape,
        textStyle: button,
        minimumSize: const WidgetStatePropertyAll(Size(44, 48)),
        foregroundColor: const WidgetStatePropertyAll(Colors.white),
        side: const WidgetStatePropertyAll(BorderSide(color: Colors.white24)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: ButtonStyle(shape: shape, textStyle: button, minimumSize: const WidgetStatePropertyAll(Size(44, 44)), foregroundColor: const WidgetStatePropertyAll(orange)),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: surfaceHigh,
      behavior: SnackBarBehavior.floating,
      actionTextColor: orange,
      contentTextStyle: TextStyle(fontFamily: _family(_body), color: Colors.white, fontWeight: FontWeight.w600, height: 1.4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: Colors.white24,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
  );
}
