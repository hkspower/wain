// شوق's tab offers two ways — call her, write to سالم — and a phone's first
// screen shows both (22 December), over the tab bar it has under it since the
// 23rd. In a file of its own because it loads the real font: the test font draws
// every glyph a full square, so the greeting wraps to twice its lines and the
// page measures taller than any phone draws it.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/call_button.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart';

import 'app_smoke_test.dart' show pumpAt;

void main() {
  setUpAll(() async {
    final loader = FontLoader(kFontFamily);
    for (final w in const ['Regular', 'SemiBold', 'Bold']) {
      loader.addFont(rootBundle.load('assets/fonts/Rubik-$w.ttf'));
    }
    await loader.load();
  });
  setUp(() => debugTileUrl = '');
  tearDown(() => debugTileUrl = null);

  // An iPhone's own insets: the status bar above, the home bar below.
  for (final (size, top, bottom) in const [
    (Size(390, 844), 47.0, 34.0),
    (Size(375, 812), 50.0, 34.0),
  ]) {
    testWidgets('${size.width.toInt()}×${size.height.toInt()}: both ways are '
        'on the first screen', (t) async {
      t.view.padding = FakeViewPadding(top: top * 2, bottom: bottom * 2);
      await pumpAt(t, '/callcenter', size: size);
      final call = t.getRect(find.byType(ShouqCallButton));
      final type = t.getRect(find.byKey(const ValueKey('find-type-action')));
      expect(call.width, greaterThanOrEqualTo(88));
      final bar = t.getRect(find.byKey(const ValueKey('tab-sun-شوق')));
      expect(type.bottom, lessThan(bar.top));
      expect(t.takeException(), isNull);
    });
  }
}
