/// What stands on a map, as `layMarks` decided (map_marks.dart): the pin, the
/// dot and the name (`MapPin.tsx`, `MapMarks.tsx`).
///
/// Drawings and nothing else. A finger is answered by `markAt`, from where it
/// landed (wain_map.dart).
library;

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../data/models.dart';
import '../theme/app_theme.dart';
import '../theme/art_index.g.dart';
import '../theme/colors.dart';
import '../widgets/art.dart';
import '../widgets/svg.dart';
import 'map_marks.dart';

/// What a pin looks like, for a head [size] across: the pin in the logo, the و
/// of «وين», in the logo's red, with the place's drawing where the logo has its
/// eye (the owner's pick, 23 December).
///
/// A place whose coordinates are only the right area is drawn as what it is: a
/// round head over the area, dashed, with no tip: a pointed pin claims a door.
class PinShape extends StatelessWidget {
  final Place place;
  final double size;
  const PinShape({super.key, required this.place, this.size = kPinPx});

  /// The box it is drawn in, and where in that box the place itself is.
  static Size boxOf(Place place, double size) => place.coordsUnverified
      ? Size.square(size)
      : const Size(kPinBoxW, kPinBoxH) * (size / kPinHead);

  static Offset pointOf(Place place, double size) => place.coordsUnverified
      ? Offset(size / 2, size / 2)
      : pinTip(size) + headIn(place, size).topLeft;

  /// The head, in that box.
  static Rect headIn(Place place, double size) => place.coordsUnverified
      ? Offset.zero & Size.square(size)
      : const Offset(-kPinBoxX, -kPinBoxY) * (size / kPinHead) &
            Size.square(size);

  @override
  Widget build(BuildContext context) {
    final box = boxOf(place, size);
    final icon = size >= 40 ? 24.0 : (size >= 32 ? 20.0 : 16.0);
    return SizedBox.fromSize(
      size: box,
      child: Stack(
        children: [
          Positioned.fill(
            child: place.coordsUnverified
                ? const CustomPaint(painter: _ApproxHead())
                : WainSvg(
                    'assets/art/map-pin.svg',
                    width: box.width,
                    height: box.height,
                  ),
          ),
          Positioned.fromRect(
            rect: headIn(place, size),
            child: Center(
              child: PlacePinMark(place: place, size: icon),
            ),
          ),
        ],
      ),
    );
  }
}

/// A red disc in a dashed white ring. The red stops at the ring: run on under
/// the dashes it showed through their gaps, and the pin read as a broken cog.
class _ApproxHead extends CustomPainter {
  const _ApproxHead();

  static const _ring = 2.0;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    canvas.drawCircle(c, r - _ring, Paint()..color = WainColors.coral600);
    final n = (2 * math.pi * r / 7).round();
    final paint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = _ring;
    for (var i = 0; i < n; i++) {
      canvas.drawArc(
        Rect.fromCircle(center: c, radius: r - _ring / 2),
        2 * math.pi * i / n,
        2 * math.pi / n * 0.6,
        false,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_ApproxHead old) => false;
}

/// A place with no room for a pin at this size of map: a red dot, where it is.
class PlaceDot extends StatelessWidget {
  const PlaceDot({super.key});

  @override
  Widget build(BuildContext context) => const SizedBox.square(
    dimension: kDotPx,
    child: CustomPaint(painter: _Dot()),
  );
}

/// Two circles and not a border on a red box, whose red showed as a hair round
/// the white.
class _Dot extends CustomPainter {
  const _Dot();

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    canvas.drawCircle(
      c + const Offset(0, 0.5),
      r + 0.5,
      Paint()..color = WainColors.ink900.withValues(alpha: 0.16),
    );
    canvas.drawCircle(c, r, Paint()..color = Colors.white);
    canvas.drawCircle(c, r - 2, Paint()..color = WainColors.coral600);
  }

  @override
  bool shouldRepaint(_Dot old) => false;
}

/// 11px, the app's smallest: two lines at the most, no wider than this. Both
/// grow with the phone's text, up to [kNameMaxScale].
const double _namePx = 11;
const double _nameLine = 13;
const double _nameWidth = 104;

/// The names on a map stop growing here. Each is also on a card or in a list
/// beside the map, where it grows all the way; at twice the size three of them
/// were the whole map.
const double kNameMaxScale = 1.6;

TextStyle _nameStyle(double scale) => TextStyle(
  fontFamily: kFontFamily,
  fontSize: _namePx * scale,
  height: _nameLine / _namePx,
  leadingDistribution: TextLeadingDistribution.even,
  fontWeight: FontWeight.w600,
);

final _sizes = <(String, double), Size>{};

/// The room a name takes, measured in the type it is drawn in, once per name
/// and text size.
Size nameSize(String name, [double scale = 1]) =>
    _sizes[(name, scale)] ??= () {
      final text = TextPainter(
        text: TextSpan(text: name, style: _nameStyle(scale)),
        textDirection: TextDirection.rtl,
        textAlign: TextAlign.center,
        textWidthBasis: TextWidthBasis.longestLine,
        maxLines: 2,
        ellipsis: '…',
      )..layout(maxWidth: _nameWidth * scale);
      // Two pixels over, so the box drawn does not break the line again.
      final size = Size(text.width.ceilToDouble() + 2, text.height);
      text.dispose();
      return size;
    }();

/// A place's name on the map, in the box [nameSize] gave it: a halo rather than
/// a box of its own, so the street under it still reads. The place being pointed
/// at gets the box.
class PlaceName extends StatelessWidget {
  final String name;
  final double scale;
  final bool on;
  const PlaceName(this.name, {super.key, this.scale = 1, this.on = false});

  @override
  Widget build(BuildContext context) {
    Widget text(TextStyle style) => Text(
      name,
      textAlign: TextAlign.center,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      // Its size is already in the style, as it was measured.
      textScaler: TextScaler.noScaling,
      style: style,
    );
    final style = _nameStyle(scale);
    if (on) {
      return Stack(
        clipBehavior: Clip.none,
        children: [
          const Positioned(
            left: -7,
            right: -7,
            top: -3,
            bottom: -3,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: WainColors.ink900,
                borderRadius: BorderRadius.all(Radius.circular(7)),
              ),
            ),
          ),
          Center(child: text(style.copyWith(color: Colors.white))),
        ],
      );
    }
    return Stack(
      children: [
        Center(
          child: text(
            style.copyWith(
              foreground: Paint()
                ..style = PaintingStyle.stroke
                ..strokeWidth = 3 * scale
                ..strokeJoin = StrokeJoin.round
                ..color = Colors.white,
            ),
          ),
        ),
        Center(child: text(style.copyWith(color: WainColors.ink900))),
      ],
    );
  }
}

/// The places of a map, drawn as [layMarks] decided.
class MapMarks extends StatelessWidget {
  final List<Place> places;
  final List<Spot> spots;
  final List<Mark> marks;

  /// The place being pointed at, by its position in [places]; -1 for none. It is
  /// drawn [grown] times the size, on top of the others.
  final int active;
  final double grown;

  /// The size of the names (see [kNameMaxScale]).
  final double textScale;

  /// Each pin as a button for a screen reader. Without it the marks are only a
  /// picture: the same places are in the row beside the map, and would be read
  /// twice.
  final ValueChanged<int>? onPress;

  /// The place the page is about, which is no button while it is the chosen one.
  final int about;

  const MapMarks({
    super.key,
    required this.places,
    required this.spots,
    required this.marks,
    required this.active,
    this.grown = kPinGrown,
    this.textScale = 1,
    this.onPress,
    this.about = -1,
  });

  @override
  Widget build(BuildContext context) {
    final calm = MediaQuery.disableAnimationsOf(context);
    final dots = <Widget>[], pins = <Widget>[], chosen = <Widget>[];
    for (final (i, p) in places.indexed) {
      final s = spots[i];
      if (!marks[i].pin) {
        dots.add(
          Positioned(
            key: ValueKey('map-dot-${p.slug}'),
            left: s.at.dx - kDotPx / 2,
            top: s.at.dy - kDotPx / 2,
            child: const PlaceDot(),
          ),
        );
        continue;
      }
      (i == active ? chosen : pins).add(_pin(i, p, s, calm));
    }
    // The chosen one over everything.
    final all = Stack(
      clipBehavior: Clip.none,
      children: [...dots, ...pins, ...chosen],
    );
    return onPress == null ? ExcludeSemantics(child: all) : all;
  }

  Widget _pin(int i, Place p, Spot s, bool calm) {
    final on = i == active;
    final here = on && i == about;
    final box = PinShape.boxOf(p, kPinPx);
    final point = PinShape.pointOf(p, kPinPx);
    final name = marks[i].name ? nameBox(s, on ? grown : 1) : null;
    // A finger's 48 round the head and down to the tip, for a screen reader's
    // own finger.
    final head = headOf(s);
    return Positioned(
      key: ValueKey('map-mark-${p.slug}'),
      left: s.at.dx,
      top: s.at.dy,
      width: 0,
      height: 0,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            left: -point.dx,
            top: -point.dy,
            width: box.width,
            height: box.height,
            child: AnimatedScale(
              scale: on ? grown : 1,
              // From the tip, so growing does not slide the point it names.
              alignment: Alignment(
                point.dx / box.width * 2 - 1,
                point.dy / box.height * 2 - 1,
              ),
              duration: calm
                  ? Duration.zero
                  : const Duration(milliseconds: 200),
              curve: Curves.easeOut,
              child: PinShape(place: p),
            ),
          ),
          if (name != null)
            Positioned.fromRect(
              rect: name.shift(-s.at),
              child: ExcludeSemantics(
                child: PlaceName(p.nameAr, scale: textScale, on: on),
              ),
            ),
          if (onPress != null)
            Positioned.fromRect(
              rect: Rect.fromLTRB(
                head.at.dx - 24,
                head.at.dy - 24,
                head.at.dx + 24,
                math.max(head.at.dy + 24, s.at.dy),
              ).shift(-s.at),
              child: Semantics(
                key: ValueKey('map-pin-${p.slug}'),
                container: true,
                button: !here,
                selected: on,
                label: here ? '${p.nameAr} هني' : p.nameAr,
                onTap: here ? null : () => onPress!(i),
                child: const SizedBox.expand(),
              ),
            ),
        ],
      ),
    );
  }
}
