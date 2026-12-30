// سالم's chips have to be read against what is really painted behind them. Their
// words were white and their ground named as a 10% white over the page's navy,
// and a chip paints its colour on a sheet of its own first — an opaque white
// one — so on a phone every suggestion was a blank white pill (22 December). A
// colour read off the widget says 10% white either way; only the painted pixels
// tell the two apart. Black words on white since 23 December, held the same way.
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/map/wain_map.dart';

import 'app_smoke_test.dart' show pumpAt;

/// The painted colour just inside the chip's leading edge, clear of its words.
Future<Color> _painted(WidgetTester t, Finder chip) async {
  final box = t.getRect(find.descendant(of: chip, matching: find.byType(Ink)));
  final at = Offset(box.right - 7, box.center.dy) * t.view.devicePixelRatio;
  return (await t.runAsync(() async {
    final layer =
        RendererBinding.instance.renderViews.first.debugLayer! as OffsetLayer;
    final image = await layer.toImage(Offset.zero & t.view.physicalSize);
    final data = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
    final i = (at.dy.round() * image.width + at.dx.round()) * 4;
    return Color.fromARGB(
      255,
      data!.getUint8(i),
      data.getUint8(i + 1),
      data.getUint8(i + 2),
    );
  }))!;
}

/// The contrast of the chip's own words against what is painted behind them.
Future<double> _contrast(WidgetTester t, Finder chip) async {
  final words = t
      .widget<Text>(find.descendant(of: chip, matching: find.byType(Text)))
      .style!
      .color!;
  final a = words.computeLuminance() + 0.05;
  final b = (await _painted(t, chip)).computeLuminance() + 0.05;
  return a > b ? a / b : b / a;
}

void main() {
  setUp(() {
    debugTileUrl = '';
    // Reading pixels needs real time, in which the network watcher's missing
    // plugin would answer with an error.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockStreamHandler(
          const EventChannel('dev.fluttercommunity.plus/connectivity_status'),
          MockStreamHandler.inline(onListen: (_, _) {}),
        );
  });
  tearDown(() => debugTileUrl = null);

  testWidgets('a starter can be read', (t) async {
    await pumpAt(t, '/salem');
    await t.pump(const Duration(seconds: 1));
    final chip = find.descendant(
      of: find.byKey(const ValueKey('chat-starters')),
      matching: find.byType(ActionChip),
    );
    expect(chip, findsWidgets);
    expect(await _contrast(t, chip.first), greaterThan(4.5));
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a follow-up can be read', (t) async {
    await pumpAt(t, '/salem?q=بحر', size: const Size(390, 2400));
    await t.pump(const Duration(seconds: 2));
    final chip = find.byKey(const ValueKey('chat-chip-غيره'));
    await t.ensureVisible(chip);
    await t.pump(const Duration(seconds: 1));
    expect(await _contrast(t, chip), greaterThan(4.5));
    await t.pumpWidget(const SizedBox());
  });
}
