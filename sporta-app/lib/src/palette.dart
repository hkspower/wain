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

/// The box of a text field: filled, with its name inside at the top and a whole line around it when it is chosen or wrong.
/// (The library's outlined box puts the name on the line, half outside a filled box.)
class FieldBox extends OutlineInputBorder {
  const FieldBox({super.borderSide = BorderSide.none, super.borderRadius = const BorderRadius.all(Radius.circular(14))});

  @override
  bool get isOutline => false;

  @override
  FieldBox copyWith({BorderSide? borderSide, BorderRadius? borderRadius, double? gapPadding}) => FieldBox(borderSide: borderSide ?? this.borderSide, borderRadius: borderRadius ?? this.borderRadius);

  @override
  FieldBox scale(double t) => FieldBox(borderSide: borderSide.scale(t), borderRadius: borderRadius * t);

  @override
  ShapeBorder? lerpFrom(ShapeBorder? a, double t) => a is FieldBox ? FieldBox(borderSide: BorderSide.lerp(a.borderSide, borderSide, t), borderRadius: borderRadius) : super.lerpFrom(a, t);

  @override
  ShapeBorder? lerpTo(ShapeBorder? b, double t) => b is FieldBox ? FieldBox(borderSide: BorderSide.lerp(borderSide, b.borderSide, t), borderRadius: borderRadius) : super.lerpTo(b, t);

  @override
  void paint(Canvas canvas, Rect rect, {double? gapStart, double gapExtent = 0, double gapPercentage = 0, TextDirection? textDirection}) => super.paint(canvas, rect, textDirection: textDirection);
}

/// How every text field of the app looks.
InputDecoration fieldLook({String? label, String? hint, String? error, Widget? before, Widget? after, Color fill = surface}) => InputDecoration(
      labelText: label,
      hintText: hint,
      errorText: error,
      errorMaxLines: 2,
      counterText: '',
      filled: true,
      fillColor: fill,
      labelStyle: const TextStyle(color: muted),
      floatingLabelStyle: WidgetStateTextStyle.resolveWith((s) => TextStyle(color: s.contains(WidgetState.error) ? problem : (s.contains(WidgetState.focused) ? orange : muted), fontWeight: FontWeight.w600)),
      hintStyle: const TextStyle(color: muted, fontWeight: FontWeight.w400),
      contentPadding: label == null ? const EdgeInsets.symmetric(horizontal: 14, vertical: 15) : const EdgeInsets.fromLTRB(14, 9, 14, 9),
      prefixIcon: before == null ? null : Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: before),
      prefixIconConstraints: const BoxConstraints(minWidth: 44),
      suffixIcon: after,
      border: const FieldBox(),
      enabledBorder: const FieldBox(),
      focusedBorder: const FieldBox(borderSide: BorderSide(color: orange, width: 1.5)),
      errorBorder: const FieldBox(borderSide: BorderSide(color: problem)),
      focusedErrorBorder: const FieldBox(borderSide: BorderSide(color: problem, width: 1.5)),
    );

/// Running text, for a place that would otherwise take a heading's face (the title of a bar).
TextStyle bodyText(double size, {Color color = Colors.white, FontWeight weight = FontWeight.w400}) =>
    TextStyle(fontFamily: _family(_body), fontSize: size, height: 1.4, fontWeight: weight, color: color, letterSpacing: 0);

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
  // No letter-spacing anywhere: it pulls the joined letters of Arabic apart. Each style carries its own zero, and that wins over the
  // spacing in the library's table of sizes. The table itself is not merged in here: its styles do not inherit, so merged over the
  // white ones they throw the colour away, and every word without a colour of its own was drawn black on the charcoal.
  final white = Typography.material2021(platform: TargetPlatform.iOS, colorScheme: scheme).white.apply(fontFamily: _family(_body));
  TextStyle? flat(TextStyle? t) => t?.copyWith(letterSpacing: 0);
  final words = white.copyWith(
    displayLarge: flat(white.displayLarge),
    displayMedium: flat(white.displayMedium),
    displaySmall: flat(white.displaySmall),
    headlineLarge: flat(white.headlineLarge),
    headlineMedium: flat(white.headlineMedium),
    headlineSmall: flat(white.headlineSmall),
    titleLarge: flat(white.titleLarge),
    titleMedium: flat(white.titleMedium),
    titleSmall: flat(white.titleSmall),
    bodyLarge: flat(white.bodyLarge),
    bodyMedium: flat(white.bodyMedium),
    bodySmall: flat(white.bodySmall),
    labelLarge: flat(white.labelLarge),
    labelMedium: flat(white.labelMedium),
    labelSmall: flat(white.labelSmall),
  );
  return ThemeData(
    textTheme: words,
    brightness: Brightness.dark,
    colorScheme: scheme,
    scaffoldBackgroundColor: charcoal,
    fontFamily: _family(_body),
    // An iPhone app answers a touch with a change of shade, not a ripple.
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.white10,
    dividerTheme: const DividerThemeData(color: hairline, thickness: 1, space: 1),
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
