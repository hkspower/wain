import 'dart:math';

import 'package:flutter/material.dart';

import 'icon_shapes.dart';

export 'icon_shapes.dart' show SIcon;

/// One of the shop's own icons (the website's set), drawn as lines on a 24 by 24 grid.
class SportaIcon extends StatelessWidget {
  const SportaIcon(this.icon, {super.key, this.size = 22, this.color, this.label, this.mirror = false});

  final SIcon icon;
  final double size;
  final Color? color;

  /// Read by a screen reader. Null for an icon that stands beside its own word.
  final String? label;

  /// Turn it round in Arabic: for an arrow that points the way the reading goes.
  final bool mirror;

  @override
  Widget build(BuildContext context) {
    final flip = mirror && Directionality.of(context) == TextDirection.rtl;
    Widget child = CustomPaint(size: Size.square(size), painter: _IconPainter(icon, color ?? IconTheme.of(context).color ?? Colors.white, flip));
    if (label != null) child = Semantics(label: label, image: true, child: child);
    return SizedBox.square(dimension: size, child: child);
  }
}

class _IconPainter extends CustomPainter {
  _IconPainter(this.icon, this.color, this.flip);
  final SIcon icon;
  final Color color;
  final bool flip;

  static final _paths = <SIcon, List<({Path path, bool fill, bool stroke})>>{};

  @override
  void paint(Canvas canvas, Size size) {
    final shapes = _paths[icon] ??= [for (final s in iconShapes[icon]!) (path: svgPath(s.d), fill: s.fill, stroke: s.stroke)];
    canvas.save();
    if (flip) {
      canvas.translate(size.width, 0);
      canvas.scale(-1, 1);
    }
    canvas.scale(size.width / 24);
    // The website's rule: the line is 1.5 on the screen at 16, 1.6 at 20, 1.75 at 24, so small and large icons look equally heavy.
    final weight = (1.5 + (max(14, size.width) - 16) * 0.032) * 24 / size.width;
    final line = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = weight
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final solid = Paint()..color = color;
    for (final s in shapes) {
      if (s.fill) canvas.drawPath(s.path, solid);
      if (s.stroke) canvas.drawPath(s.path, line);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_IconPainter old) => old.icon != icon || old.color != color || old.flip != flip;
}

/// An SVG path's `d` as a [Path]. Covers what the icon set uses: M L H V C S Q A Z, absolute and relative.
Path svgPath(String d) {
  final path = Path();
  var i = 0;
  var x = 0.0, y = 0.0, startX = 0.0, startY = 0.0, lastCx = 0.0, lastCy = 0.0;
  var command = '', before = '';

  bool space(String c) => c == ' ' || c == ',' || c == '\n' || c == '\t';
  void skip() {
    while (i < d.length && space(d[i])) {
      i++;
    }
  }

  final numeral = RegExp(r'[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?', caseSensitive: false);
  double number() {
    skip();
    final m = numeral.matchAsPrefix(d, i);
    if (m == null) throw FormatException('a number was expected in the path', d, i);
    i = m.end;
    return double.parse(m[0]!);
  }

  // An arc's two flags are one digit each and may touch the next number ("a2 2 0 01.5 1").
  bool flag() {
    skip();
    return d[i++] == '1';
  }

  while (true) {
    skip();
    if (i >= d.length) break;
    if (RegExp('[A-Za-z]').hasMatch(d[i])) command = d[i++];
    final rel = command == command.toLowerCase();
    final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
    switch (command.toUpperCase()) {
      case 'M':
        x = ox + number();
        y = oy + number();
        path.moveTo(x, y);
        startX = x;
        startY = y;
        command = rel ? 'l' : 'L'; // further pairs after a move are lines
      case 'L':
        x = ox + number();
        y = oy + number();
        path.lineTo(x, y);
      case 'H':
        x = ox + number();
        path.lineTo(x, y);
      case 'V':
        y = oy + number();
        path.lineTo(x, y);
      case 'C':
        final x1 = ox + number(), y1 = oy + number();
        lastCx = ox + number();
        lastCy = oy + number();
        x = ox + number();
        y = oy + number();
        path.cubicTo(x1, y1, lastCx, lastCy, x, y);
      case 'S':
        final smooth = 'CS'.contains(before) && before.isNotEmpty;
        final x1 = smooth ? 2 * x - lastCx : x, y1 = smooth ? 2 * y - lastCy : y;
        lastCx = ox + number();
        lastCy = oy + number();
        x = ox + number();
        y = oy + number();
        path.cubicTo(x1, y1, lastCx, lastCy, x, y);
      case 'Q':
        final x1 = ox + number(), y1 = oy + number();
        x = ox + number();
        y = oy + number();
        path.quadraticBezierTo(x1, y1, x, y);
      case 'A':
        final rx = number(), ry = number(), turn = number();
        final large = flag(), sweep = flag();
        x = ox + number();
        y = oy + number();
        path.arcToPoint(Offset(x, y), radius: Radius.elliptical(rx, ry), rotation: turn, largeArc: large, clockwise: sweep);
      case 'Z':
        path.close();
        x = startX;
        y = startY;
      default:
        throw FormatException('unknown command "$command"', d, i);
    }
    before = command.toUpperCase();
  }
  return path;
}
